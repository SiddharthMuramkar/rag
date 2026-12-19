"""Hybrid two-stage retrieval service with confidence-tiered cascade and SQL call logging (§7.4)."""

from __future__ import annotations

import logging
import time
import uuid
from collections.abc import Callable, Sequence
from datetime import UTC, datetime

from core.domain import ConceptId, Hit, Query, RetrievalCallRecord, SessionId, SourceKind, TrackId
from persistence.db import Database
from retrieval.cascade import (
    CascadeTier,
    SearchTrace,
    SessionScopedRetrieval,
    filter_safe_candidates,
    merge_reranked_hits,
    persist_retrieval_call,
    read_recent_calls,
    resolve_exclude_source_kinds,
)
from retrieval.ports import (
    EmbeddingPort,
    RerankerPort,
    RetrievalBackendError,
    SparseEmbeddingPort,
    VectorStorePort,
)
from retrieval.query_rewrite import expand_query_with_llm, rewrite_learner_query

_LOGGER = logging.getLogger(__name__)

DEFAULT_RELEVANCE_FLOOR = 0.12
NEURAL_RELEVANCE_FLOOR = 0.15
DEFAULT_CASCADE_WIDEN_FLOOR = 0.16
NEURAL_CASCADE_WIDEN_FLOOR = 0.35
DEFAULT_HYBRID_ALPHA = 0.7

__all__ = [
    "DEFAULT_CASCADE_WIDEN_FLOOR",
    "DEFAULT_HYBRID_ALPHA",
    "DEFAULT_RELEVANCE_FLOOR",
    "NEURAL_CASCADE_WIDEN_FLOOR",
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
        is_neural = reranker.model_id.startswith("pinecone:")
        self._relevance_floor = (
            relevance_floor if relevance_floor is not None else (NEURAL_RELEVANCE_FLOOR if is_neural else DEFAULT_RELEVANCE_FLOOR)
        )
        self._cascade_widen_floor = (
            cascade_widen_floor
            if cascade_widen_floor is not None
            else (NEURAL_CASCADE_WIDEN_FLOOR if is_neural else DEFAULT_CASCADE_WIDEN_FLOOR)
        )
        self._hybrid_alpha = hybrid_alpha
        self._recall_multiplier = max(2, recall_multiplier)
        self._llm_rewriter = llm_rewriter

    @property
    def store(self) -> VectorStorePort: return self._store
    @property
    def embeddings(self) -> EmbeddingPort: return self._embeddings
    @property
    def sparse_embeddings(self) -> SparseEmbeddingPort | None: return self._sparse_embeddings
    @property
    def reranker(self) -> RerankerPort: return self._reranker
    @property
    def llm_rewriter(self) -> Callable[[str], str | None] | None: return self._llm_rewriter
    @property
    def relevance_floor(self) -> float: return self._relevance_floor
    @property
    def cascade_widen_floor(self) -> float: return self._cascade_widen_floor
    @property
    def hybrid_enabled(self) -> bool: return self._sparse_embeddings is not None

    def search(self, q: Query) -> list[Hit]:
        """Run concept/session-filtered hybrid two-stage search and return hits above relevance floor."""
        return self.search_with_trace(q).hits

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
        try:
            query_vec = self._embeddings.embed_query(query_text)
            sparse_vec = (
                self._sparse_embeddings.embed_sparse_query(query_text) if self._sparse_embeddings else None
            )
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
        except (ValueError, RetrievalBackendError):
            raise
        except Exception as exc:
            _LOGGER.exception("Retrieval recall backend failed for store=%s", self._store.store_id)
            raise RetrievalBackendError("Course reference search is temporarily unavailable. Please try again.") from exc

        safe = filter_safe_candidates(
            recalled,
            concepts=concepts,
            session_ids=session_ids,
            tracks=tracks,
            max_difficulty=max_difficulty,
            source_kinds=source_kinds,
            exclude_source_kinds=exclude_source_kinds,
        )
        try:
            reranked = self._reranker.rerank(query_text, safe, top_k=k)
        except (ValueError, RetrievalBackendError):
            raise
        except Exception as exc:
            _LOGGER.exception("Retrieval reranker backend failed for model=%s", self._reranker.model_id)
            raise RetrievalBackendError("Course reference search is temporarily unavailable. Please try again.") from exc
        return safe, reranked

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
        t0 = time.perf_counter()
        floor = self._relevance_floor if min_score is None else min_score
        widen_floor = max(floor, self._cascade_widen_floor)
        exclude_kinds = resolve_exclude_source_kinds(q.source_kinds, q.preview_only)

        rewrite = rewrite_learner_query(q.text, concepts=q.concepts)
        llm_ms = 0
        has_scope = bool(q.concepts or q.session_ids or q.tracks)
        lesson_top: float | None = None

        if q.preview_only and not has_scope:
            if self._llm_rewriter is not None:
                rewrite, llm_ms = expand_query_with_llm(q.text, llm_rewriter=self._llm_rewriter, base_result=rewrite)
            safe, reranked = self._run_stage(
                rewrite.rewritten_query, max_difficulty=q.max_difficulty, source_kinds=q.source_kinds,
                preview_only=True, k=min(q.k, 5),
            )
            cascade_tier: CascadeTier = "tangent_preview"
        else:
            safe, reranked = self._run_stage(
                rewrite.rewritten_query, concepts=q.concepts, session_ids=q.session_ids, tracks=q.tracks,
                max_difficulty=q.max_difficulty, source_kinds=q.source_kinds,
                exclude_source_kinds=exclude_kinds, preview_only=False, k=q.k,
            )
            cascade_tier = "lesson" if q.session_ids else "direct"
            top_score = reranked[0].score if reranked else 0.0
            lesson_top = reranked[0].score if reranked else None
            tier1_ids = {h.chunk.chunk_id for h in reranked}
            if not reranked or top_score < widen_floor:
                if q.preview_only:
                    if self._llm_rewriter is not None:
                        rewrite, llm_ms = expand_query_with_llm(q.text, llm_rewriter=self._llm_rewriter, base_result=rewrite)
                    s2, r2 = self._run_stage(
                        rewrite.rewritten_query, max_difficulty=q.max_difficulty, source_kinds=q.source_kinds,
                        preview_only=True, k=min(q.k, 5),
                    )
                    merged = merge_reranked_hits(reranked, r2, top_k=min(q.k, 5))
                    if any(h.chunk.chunk_id not in tier1_ids for h in merged):
                        cascade_tier = "tangent_preview"
                    safe, reranked = [*safe, *s2], merged
                elif widen_tracks or widen_concepts:
                    s2, r2 = self._run_stage(
                        rewrite.rewritten_query, concepts=list(widen_concepts or ()),
                        tracks=list(widen_tracks) if widen_tracks else None, max_difficulty=q.max_difficulty,
                        source_kinds=q.source_kinds, exclude_source_kinds=exclude_kinds, preview_only=False, k=q.k,
                    )
                    merged = merge_reranked_hits(reranked, r2, top_k=q.k)
                    if any(h.chunk.chunk_id not in tier1_ids for h in merged):
                        cascade_tier = "class_widen"
                    safe, reranked = [*safe, *s2], merged
                    top_after = reranked[0].score if reranked else 0.0
                    if top_after < widen_floor and self._llm_rewriter is not None:
                        rewrite, llm_ms = expand_query_with_llm(q.text, llm_rewriter=self._llm_rewriter, base_result=rewrite)
                        if rewrite.used_llm:
                            s3, r3 = self._run_stage(
                                rewrite.rewritten_query, concepts=list(widen_concepts or ()),
                                tracks=list(widen_tracks) if widen_tracks else None, max_difficulty=q.max_difficulty,
                                source_kinds=q.source_kinds, exclude_source_kinds=exclude_kinds, preview_only=False, k=q.k,
                            )
                            merged3 = merge_reranked_hits(reranked, r3, top_k=q.k)
                            if any(h.chunk.chunk_id not in tier1_ids for h in merged3):
                                cascade_tier = "class_widen"
                            safe, reranked = [*safe, *s3], merged3
                elif self._llm_rewriter is not None:
                    rewrite, llm_ms = expand_query_with_llm(q.text, llm_rewriter=self._llm_rewriter, base_result=rewrite)
                    if rewrite.used_llm:
                        s2, r2 = self._run_stage(
                            rewrite.rewritten_query, concepts=q.concepts, session_ids=q.session_ids, tracks=q.tracks,
                            max_difficulty=q.max_difficulty, source_kinds=q.source_kinds,
                            exclude_source_kinds=exclude_kinds, preview_only=False, k=q.k,
                        )
                        safe, reranked = [*safe, *s2], merge_reranked_hits(reranked, r2, top_k=q.k)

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
            created_at=datetime.now(UTC),
        )
        if self._db is not None:
            persist_retrieval_call(self._db, record)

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
            _LOGGER.exception("Retrieval store count failed for store=%s", self.store.store_id)
            raise RetrievalBackendError("Vector store count failed") from exc

    def recent_calls(self, limit: int = 25, *, session_id: SessionId | None = None) -> list[RetrievalCallRecord]:
        """Read recent retrieval_calls rows from SQL for /dev/retrieval and per-session traces."""
        return [] if self._db is None else read_recent_calls(self._db, limit=limit, session_id=session_id)
