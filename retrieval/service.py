"""Two-stage concept-filtered retrieval service with difficulty ceiling and SQL call logging (§7.4)."""

import json
import logging
import time
import uuid
from collections.abc import Callable
from datetime import UTC, datetime

from pydantic import BaseModel, ConfigDict, Field

from core.domain import Hit, Query, RetrievalCallRecord, SessionId
from persistence.db import Database
from retrieval.ports import EmbeddingPort, RerankerPort, RetrievalBackendError, VectorStorePort
from retrieval.query_rewrite import rewrite_learner_query

_LOGGER = logging.getLogger(__name__)

DEFAULT_RELEVANCE_FLOOR = 0.12
NEURAL_RELEVANCE_FLOOR = 0.01


class SearchTrace(BaseModel):
    """Full diagnostic output for one retrieval call, returned to callers and /api/dev."""

    model_config = ConfigDict(extra="forbid")

    query: Query
    rewritten_query: str | None = None
    candidate_count: int = Field(ge=0)
    filtered_below_floor: int = Field(ge=0)
    relevance_floor: float = Field(ge=0.0)
    hits: list[Hit]
    call_record: RetrievalCallRecord


class RetrievalService:
    """Implements RetrievalPort: hard concept filter -> vector recall -> rerank -> floor -> SQL log."""

    def __init__(
        self,
        *,
        embeddings: EmbeddingPort,
        store: VectorStorePort,
        reranker: RerankerPort,
        db: Database | None = None,
        relevance_floor: float | None = None,
        recall_multiplier: int = 6,
        llm_rewriter: Callable[[str], str | None] | None = None,
    ) -> None:
        self._embeddings = embeddings
        self._store = store
        self._reranker = reranker
        self._db = db
        if relevance_floor is not None:
            self._relevance_floor = relevance_floor
        elif reranker.model_id.startswith("pinecone:"):
            self._relevance_floor = NEURAL_RELEVANCE_FLOOR
        else:
            self._relevance_floor = DEFAULT_RELEVANCE_FLOOR
        self._recall_multiplier = max(2, recall_multiplier)
        self._llm_rewriter = llm_rewriter

    @property
    def store(self) -> VectorStorePort:
        return self._store

    @property
    def embeddings(self) -> EmbeddingPort:
        return self._embeddings

    @property
    def reranker(self) -> RerankerPort:
        return self._reranker

    def search(self, q: Query) -> list[Hit]:
        """Run concept-filtered two-stage search and return hits above the relevance floor."""
        return self.search_with_trace(q).hits

    def search_with_trace(
        self,
        q: Query,
        *,
        session_id: SessionId | None = None,
        min_score: float | None = None,
    ) -> SearchTrace:
        """Execute two-stage retrieval, enforce hard constraints, log to retrieval_calls, and return trace."""
        t0 = time.perf_counter()
        floor = self._relevance_floor if min_score is None else min_score
        recall_k = max(q.k * self._recall_multiplier, 20)

        rewrite = rewrite_learner_query(q.text, concepts=q.concepts, llm_rewriter=self._llm_rewriter)
        effective_query = rewrite.rewritten_query

        try:
            query_vec = self._embeddings.embed_query(effective_query)
            recalled = self._store.query(
                query_vec,
                concepts=q.concepts,
                session_ids=q.session_ids,
                tracks=q.tracks,
                max_difficulty=q.max_difficulty,
                source_kinds=q.source_kinds,
                top_k=recall_k,
            )
        except (ValueError, RetrievalBackendError):
            raise
        except Exception as exc:
            _LOGGER.exception("Retrieval recall backend failed for store=%s", self._store.store_id)
            raise RetrievalBackendError(
                "Course reference search is temporarily unavailable. Please try again."
            ) from exc

        # Defense-in-depth enforcement so no adapter can ever violate §7.3 or §7.4 constraints.
        concept_set = set(q.concepts) if q.concepts else None
        session_set = set(q.session_ids) if q.session_ids else None
        track_set = set(q.tracks) if q.tracks else None
        kind_set = set(q.source_kinds) if q.source_kinds else None
        safe_candidates: list[Hit] = []
        for rec in recalled:
            chunk = rec.chunk
            if concept_set is not None and not concept_set.intersection(chunk.concept_ids):
                continue
            if session_set is not None and not session_set.intersection(chunk.session_ids):
                continue
            if track_set is not None and chunk.track_id not in track_set:
                continue
            if q.max_difficulty is not None and chunk.difficulty > q.max_difficulty:
                continue
            if kind_set is not None and chunk.source_kind not in kind_set:
                continue
            safe_candidates.append(Hit(chunk=chunk, score=rec.score, stage="recall"))

        try:
            reranked = self._reranker.rerank(effective_query, safe_candidates, top_k=q.k)
        except (ValueError, RetrievalBackendError):
            raise
        except Exception as exc:
            _LOGGER.exception("Retrieval reranker backend failed for model=%s", self._reranker.model_id)
            raise RetrievalBackendError(
                "Course reference search is temporarily unavailable. Please try again."
            ) from exc
        passing = [hit for hit in reranked if hit.score >= floor]
        below_floor = len(reranked) - len(passing)

        latency_ms = max(0, int((time.perf_counter() - t0) * 1000))
        record = RetrievalCallRecord(
            call_id=f"rcall.{uuid.uuid4().hex[:16]}",
            query_text=q.text,
            concept_filters=list(q.concepts),
            track_filters=list(q.tracks or []),
            max_difficulty=q.max_difficulty,
            candidate_count=len(safe_candidates),
            hit_chunk_ids=[h.chunk.chunk_id for h in passing],
            top_score=passing[0].score if passing else None,
            latency_ms=latency_ms,
            session_id=session_id,
            created_at=datetime.now(UTC),
        )
        if self._db is not None:
            self._persist_call(record)

        return SearchTrace(
            query=q,
            rewritten_query=effective_query if effective_query != q.text else None,
            candidate_count=len(safe_candidates),
            filtered_below_floor=below_floor,
            relevance_floor=floor,
            hits=passing,
            call_record=record,
        )

    def count_chunks(self) -> int:
        """Return indexed chunk count, translating backend transport/storage failures into RetrievalBackendError."""
        try:
            return self.store.count()
        except RetrievalBackendError:
            raise
        except Exception as exc:
            _LOGGER.exception("Retrieval store count failed for store=%s", self.store.store_id)
            raise RetrievalBackendError("Vector store count failed") from exc

    def _persist_call(self, record: RetrievalCallRecord) -> None:
        assert self._db is not None
        with self._db.transaction() as conn:
            conn.execute(
                "INSERT INTO retrieval_calls ("
                "call_id, query_text, concept_filters_json, track_filters_json, max_difficulty, "
                "candidate_count, hit_chunk_ids_json, top_score, latency_ms, session_id, created_at"
                ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    record.call_id,
                    record.query_text,
                    json.dumps(record.concept_filters),
                    json.dumps(record.track_filters),
                    record.max_difficulty,
                    record.candidate_count,
                    json.dumps(record.hit_chunk_ids),
                    record.top_score,
                    record.latency_ms,
                    record.session_id,
                    record.created_at.isoformat(),
                ),
            )

    def recent_calls(self, limit: int = 25, *, session_id: SessionId | None = None) -> list[RetrievalCallRecord]:
        """Read recent retrieval_calls rows from the database for /dev/retrieval and per-session traces."""
        if self._db is None:
            return []
        bounded = max(1, min(limit, 200))
        with self._db.transaction() as conn:
            if session_id is not None:
                rows = conn.fetch_all(
                    "SELECT call_id, query_text, concept_filters_json, track_filters_json, max_difficulty, "
                    "candidate_count, hit_chunk_ids_json, top_score, latency_ms, session_id, created_at "
                    "FROM retrieval_calls WHERE session_id = ? ORDER BY created_at DESC LIMIT ?",
                    (session_id, bounded),
                )
            else:
                rows = conn.fetch_all(
                    "SELECT call_id, query_text, concept_filters_json, track_filters_json, max_difficulty, "
                    "candidate_count, hit_chunk_ids_json, top_score, latency_ms, session_id, created_at "
                    "FROM retrieval_calls ORDER BY created_at DESC LIMIT ?",
                    (bounded,),
                )
        return [
            RetrievalCallRecord(
                call_id=row["call_id"],
                query_text=row["query_text"],
                concept_filters=json.loads(row["concept_filters_json"]),
                track_filters=json.loads(row["track_filters_json"]),
                max_difficulty=row["max_difficulty"],
                candidate_count=int(row["candidate_count"]),
                hit_chunk_ids=json.loads(row["hit_chunk_ids_json"]),
                top_score=row["top_score"],
                latency_ms=int(row["latency_ms"]),
                session_id=row["session_id"],
                created_at=datetime.fromisoformat(row["created_at"]),
            )
            for row in rows
        ]


class SessionScopedRetrieval:
    """Thin RetrievalPort adapter that stamps a SessionId onto every retrieval_calls observability row."""

    def __init__(self, inner: RetrievalService, session_id: SessionId) -> None:
        self._inner = inner
        self._session_id = session_id

    def search(self, q: Query) -> list[Hit]:
        return self._inner.search_with_trace(q, session_id=self._session_id).hits
