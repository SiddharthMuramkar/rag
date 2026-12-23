"""Hybrid two-stage retrieval service with confidence-tiered cascade and SQL call logging."""

from __future__ import annotations

import asyncio
import logging
import time
import uuid
from collections.abc import Callable, Sequence
from datetime import UTC, datetime

from core.domain import ConceptId, Hit, Query, RetrievalCallRecord, SessionId, SourceKind, TrackId
from persistence.db import Database
from retrieval.budget import Deadline
from retrieval.cascade import (
    CascadeTier,
    SearchTrace,
    SessionScopedRetrieval,
    filter_safe_candidates,
    log_retrieval_call,
    read_recent_calls,
    resolve_exclude_source_kinds,
    run_cascade_widening,
)
from retrieval.floors import DEFAULT_RELEVANCE_FLOOR, NEURAL_RELEVANCE_FLOOR, default_floors
from retrieval.ports import (
    PUBLIC_RETRIEVAL_ERROR_MESSAGE,
    EmbeddingPort,
    RerankerPort,
    RetrievalBackendError,
    SparseEmbeddingPort,
    VectorStorePort,
)
from retrieval.query_rewrite import QueryRewriteResult, expand_query_with_llm, rewrite_learner_query

_LOGGER = logging.getLogger(__name__)

DEFAULT_HYBRID_ALPHA = 0.7

__all__ = [
    "DEFAULT_HYBRID_ALPHA",
    "DEFAULT_RELEVANCE_FLOOR",
    "NEURAL_RELEVANCE_FLOOR",
    "RetrievalService",
    "SearchTrace",
    "SessionScopedRetrieval",
]


class RetrievalService:
    """Implements RetrievalPort: filter -> hybrid dense+sparse recall -> rerank -> cascade -> floor -> SQL log."""

    def __init__(
        self,
        *,
        embeddings: EmbeddingPort,
        store: VectorStorePort,
        reranker: RerankerPort,
        sparse_embeddings: SparseEmbeddingPort | None = None,
        db: Database | None = None,
        relevance_floor: float | None = None,
        cascade_widen_floor: float | None = None,
        hybrid_alpha: float = DEFAULT_HYBRID_ALPHA,
        recall_multiplier: int = 6,
        llm_rewriter: Callable[[str], str | None] | None = None,
    ) -> None:
        self._embeddings = embeddings
        self._sparse_embeddings = sparse_embeddings
        self._store = store
        self._reranker = reranker
        self._db = db
        backend_relevance, backend_widen = default_floors(reranker.model_id)
        self._relevance_floor = backend_relevance if relevance_floor is None else relevance_floor
        self._cascade_widen_floor = backend_widen if cascade_widen_floor is None else cascade_widen_floor
        self._hybrid_alpha = hybrid_alpha
        self._recall_multiplier = max(2, recall_multiplier)
        self._llm_rewriter = llm_rewriter

    @property
    def store(self) -> VectorStorePort:
        return self._store

    @property
    def embeddings(self) -> EmbeddingPort:
        return self._embeddings

    @property
    def sparse_embeddings(self) -> SparseEmbeddingPort | None:
        return self._sparse_embeddings

    @property
    def reranker(self) -> RerankerPort:
        return self._reranker

    @property
    def llm_rewriter(self) -> Callable[[str], str | None] | None:
        return self._llm_rewriter

    @property
    def relevance_floor(self) -> float:
        return self._relevance_floor

    @property
    def cascade_widen_floor(self) -> float:
        return self._cascade_widen_floor

    @property
    def hybrid_enabled(self) -> bool:
        return self._sparse_embeddings is not None

    def search(self, q: Query) -> list[Hit]:
        """Run concept/session-filtered hybrid two-stage search and return hits above relevance floor."""
        return self.search_with_trace(q).hits

    async def asearch(self, q: Query) -> list[Hit]:
        """Search from async code without blocking the event loop."""
        return await asyncio.to_thread(self.search, q)

    def _rewrite(self, q: Query) -> QueryRewriteResult:
        return rewrite_learner_query(q.text, concepts=q.concepts)

    def _backend_error(self, what: str, exc: Exception) -> RetrievalBackendError:
        """Log a backend failure and wrap it; a service with a fallback logs once per outage instead."""
        _LOGGER.error("Retrieval %s failed", what, exc_info=exc)
        return RetrievalBackendError(PUBLIC_RETRIEVAL_ERROR_MESSAGE)

    def _run_stage(
        self,
        query_text: str,
        *,
        concepts: Sequence[ConceptId] = (),
        session_ids: Sequence[SessionId] | None = None,
        tracks: Sequence[TrackId] | None = None,
        max_difficulty: int | None = None,
        source_kinds: Sequence[SourceKind] | None = None,
        exclude_source_kinds: Sequence[SourceKind] | None = None,
        preview_only: bool = False,
        k: int = 5,
    ) -> tuple[list[Hit], list[Hit]]:
        recall_k = max(k * self._recall_multiplier, 20)
        step = f"recall from {self._store.store_id}"
        try:
            query_vec = self._embeddings.embed_query(query_text)
            sparse_vec = self._sparse_embeddings.embed_sparse_query(query_text) if self._sparse_embeddings else None
            recalled = self._store.query(
                query_vec,
                sparse_vector=sparse_vec,
                concepts=concepts,
                session_ids=session_ids,
                tracks=tracks,
                max_difficulty=max_difficulty,
                source_kinds=source_kinds,
                exclude_source_kinds=exclude_source_kinds,
                preview_only=preview_only,
                alpha=self._hybrid_alpha,
                top_k=recall_k,
            )
            safe = filter_safe_candidates(
                recalled,
                concepts=concepts,
                session_ids=session_ids,
                tracks=tracks,
                max_difficulty=max_difficulty,
                source_kinds=source_kinds,
                exclude_source_kinds=exclude_source_kinds,
            )
            step = f"reranking with {self._reranker.model_id}"
            return safe, self._reranker.rerank(query_text, safe, top_k=k)
        except (ValueError, RetrievalBackendError):
            raise
        except Exception as exc:
            raise self._backend_error(step, exc) from exc

    def search_with_trace(
        self,
        q: Query,
        *,
        session_id: SessionId | None = None,
        min_score: float | None = None,
        widen_tracks: Sequence[TrackId] | None = None,
        widen_concepts: Sequence[ConceptId] | None = None,
    ) -> SearchTrace:
        """Execute hybrid retrieval + confidence-tiered cascade, enforce hard invariants, log SQL, return trace."""
        trace = self._answer(
            q, session_id=session_id, min_score=min_score, widen_tracks=widen_tracks, widen_concepts=widen_concepts
        )
        log_retrieval_call(self._db, trace.call_record)
        return trace

    def _answer(
        self,
        q: Query,
        *,
        session_id: SessionId | None = None,
        min_score: float | None = None,
        widen_tracks: Sequence[TrackId] | None = None,
        widen_concepts: Sequence[ConceptId] | None = None,
        deadline: Deadline | None = None,
    ) -> SearchTrace:
        """Search without touching the database, so it can run in a worker thread and be abandoned."""
        t0 = time.perf_counter()
        floor = self._relevance_floor if min_score is None else min_score
        widen_floor = max(floor, self._cascade_widen_floor)
        exclude_kinds = resolve_exclude_source_kinds(q.source_kinds, q.preview_only)

        rewrite = self._rewrite(q)
        llm_ms = 0
        has_scope = bool(q.concepts or q.session_ids or q.tracks)
        lesson_top: float | None = None

        if q.preview_only and not has_scope:
            if self._llm_rewriter is not None:
                rewrite, llm_ms = expand_query_with_llm(q.text, llm_rewriter=self._llm_rewriter, base_result=rewrite)
            safe, reranked = self._run_stage(
                rewrite.rewritten_query,
                max_difficulty=q.max_difficulty,
                source_kinds=q.source_kinds,
                preview_only=True,
                k=min(q.k, 5),
            )
            cascade_tier: CascadeTier = "tangent_preview"
        else:
            safe, reranked = self._run_stage(
                rewrite.rewritten_query,
                concepts=q.concepts,
                session_ids=q.session_ids,
                tracks=q.tracks,
                max_difficulty=q.max_difficulty,
                source_kinds=q.source_kinds,
                exclude_source_kinds=exclude_kinds,
                preview_only=False,
                k=q.k,
            )
            cascade_tier = "lesson" if q.session_ids else "direct"
            lesson_top = reranked[0].score if reranked else None
            safe, reranked, cascade_tier, rewrite, llm_ms = run_cascade_widening(
                q=q,
                rewrite=rewrite,
                safe=safe,
                reranked=reranked,
                cascade_tier=cascade_tier,
                widen_floor=widen_floor,
                exclude_kinds=exclude_kinds,
                widen_tracks=widen_tracks,
                widen_concepts=widen_concepts,
                run_stage=self._run_stage,
                llm_rewriter=self._llm_rewriter,
                deadline=deadline,
            )

        passing = [hit for hit in reranked if hit.score >= floor]
        latency_ms = max(0, int((time.perf_counter() - t0) * 1000))
        record = RetrievalCallRecord(
            call_id=f"rcall.{uuid.uuid4().hex[:16]}",
            query_text=q.text,
            concept_filters=list(q.concepts),
            track_filters=list(widen_tracks if cascade_tier == "class_widen" and widen_tracks else (q.tracks or [])),
            max_difficulty=q.max_difficulty,
            candidate_count=len(safe),
            hit_chunk_ids=[h.chunk.chunk_id for h in passing],
            top_score=passing[0].score if passing else None,
            latency_ms=latency_ms,
            session_id=session_id,
            preview_only=q.preview_only,
            created_at=datetime.now(UTC),
        )
        return SearchTrace(
            query=q,
            rewritten_query=rewrite.rewritten_query if rewrite.rewritten_query != q.text else None,
            rewrite_tier=rewrite.rewrite_tier,
            cascade_tier=cascade_tier,
            hybrid_used=self._sparse_embeddings is not None,
            llm_rewrite_used=rewrite.used_llm,
            llm_rewrite_ms=llm_ms,
            top_recall_score=max((h.score for h in safe), default=None),
            top_rerank_score=reranked[0].score if reranked else None,
            lesson_top_score=lesson_top,
            candidate_count=len(safe),
            filtered_below_floor=len(reranked) - len(passing),
            relevance_floor=floor,
            hits=passing,
            reranked_hits=list(reranked),
            call_record=record,
        )

    def count_chunks(self) -> int:
        """Return indexed chunk count, translating backend transport/storage failures into RetrievalBackendError."""
        try:
            return self.store.count()
        except RetrievalBackendError:
            raise
        except Exception as exc:
            raise self._backend_error(f"count from {self.store.store_id}", exc) from exc

    def recent_calls(self, limit: int = 25, *, session_id: SessionId | None = None) -> list[RetrievalCallRecord]:
        """Read recent retrieval_calls rows from SQL for /dev/retrieval and per-session traces."""
        return [] if self._db is None else read_recent_calls(self._db, limit=limit, session_id=session_id)
