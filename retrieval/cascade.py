"""Defense-in-depth candidate filtering, trace models, and confidence-tiered cascade widening."""

from __future__ import annotations

from collections.abc import Callable, Sequence
from typing import Literal, Protocol

from pydantic import BaseModel, ConfigDict, Field

from core.domain import ConceptId, Hit, Query, RetrievalCallRecord, SessionId, SourceKind, TrackId
from retrieval.budget import Deadline
from retrieval.call_log import SessionScopedRetrieval, log_retrieval_call, persist_retrieval_call, read_recent_calls
from retrieval.ports import ScoredRecord
from retrieval.query_rewrite import QueryRewriteResult, RewriteTier, expand_query_with_llm

CascadeTier = Literal["lesson", "class_widen", "tangent_preview", "direct"]
ServedBy = Literal["primary", "local_fallback"]
_LLM_REWRITE_LIMIT_S = 0.6
_LLM_REWRITE_MIN_S = 0.15

__all__ = [
    "CascadeTier",
    "SearchTrace",
    "SessionScopedRetrieval",
    "StageRunner",
    "filter_safe_candidates",
    "log_retrieval_call",
    "merge_reranked_hits",
    "persist_retrieval_call",
    "read_recent_calls",
    "resolve_exclude_source_kinds",
    "run_cascade_widening",
]


class StageRunner(Protocol):
    """Callable matching `RetrievalService._run_stage` for multi-stage cascade orchestration."""

    def __call__(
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
    ) -> tuple[list[Hit], list[Hit]]: ...


class SearchTrace(BaseModel):
    """Full diagnostic output for one retrieval call, returned to callers and /api/dev."""

    model_config = ConfigDict(extra="forbid")

    query: Query
    rewritten_query: str | None = None
    rewrite_tier: RewriteTier = "none"
    cascade_tier: CascadeTier = "direct"
    hybrid_used: bool = False
    llm_rewrite_used: bool = False
    llm_rewrite_ms: int = Field(default=0, ge=0)
    top_recall_score: float | None = None
    top_rerank_score: float | None = None
    lesson_top_score: float | None = None
    candidate_count: int = Field(ge=0)
    filtered_below_floor: int = Field(ge=0)
    relevance_floor: float = Field(ge=0.0)
    hits: list[Hit]
    reranked_hits: list[Hit] = Field(default_factory=list)
    call_record: RetrievalCallRecord
    served_by: ServedBy = "primary"


def resolve_exclude_source_kinds(
    source_kinds: Sequence[SourceKind] | None,
    preview_only: bool,
) -> tuple[SourceKind, ...] | None:
    """Exclude lab_guide from routine queries unless explicitly requested or preview_only=True."""
    if source_kinds is not None or preview_only:
        return None
    return ("lab_guide",)


def filter_safe_candidates(
    recalled: Sequence[ScoredRecord],
    *,
    concepts: Sequence[ConceptId] = (),
    session_ids: Sequence[SessionId] | None = None,
    tracks: Sequence[TrackId] | None = None,
    max_difficulty: int | None = None,
    source_kinds: Sequence[SourceKind] | None = None,
    exclude_source_kinds: Sequence[SourceKind] | None = None,
) -> list[Hit]:
    """Defense-in-depth metadata filter enforcement so no store adapter can ever let a wrong passage through."""
    concept_set = set(concepts) if concepts else None
    session_set = set(session_ids) if session_ids else None
    track_set = set(tracks) if tracks else None
    kind_set = set(source_kinds) if source_kinds else None
    excl_set = set(exclude_source_kinds) if exclude_source_kinds else None

    safe: list[Hit] = []
    for rec in recalled:
        chunk = rec.chunk
        if concept_set is not None and not concept_set.intersection(chunk.concept_ids):
            continue
        if session_set is not None and not session_set.intersection(chunk.session_ids):
            continue
        if track_set is not None and chunk.track_id not in track_set:
            continue
        if max_difficulty is not None and chunk.difficulty > max_difficulty:
            continue
        if kind_set is not None and chunk.source_kind not in kind_set:
            continue
        if excl_set is not None and chunk.source_kind in excl_set:
            continue
        safe.append(Hit(chunk=chunk, score=rec.score, stage="recall"))
    return safe


def merge_reranked_hits(primary: Sequence[Hit], secondary: Sequence[Hit], *, top_k: int) -> list[Hit]:
    """Merge two reranked lists by chunk_id, retaining the higher score per chunk."""
    best: dict[str, Hit] = {}
    for hit in (*primary, *secondary):
        cid = hit.chunk.chunk_id
        prev = best.get(cid)
        if prev is None or hit.score > prev.score:
            best[cid] = hit
    merged = sorted(best.values(), key=lambda item: (-item.score, item.chunk.chunk_id))
    return merged[:top_k]


def run_cascade_widening(
    *,
    q: Query,
    rewrite: QueryRewriteResult,
    safe: list[Hit],
    reranked: list[Hit],
    cascade_tier: CascadeTier,
    widen_floor: float,
    exclude_kinds: tuple[SourceKind, ...] | None,
    widen_tracks: Sequence[TrackId] | None,
    widen_concepts: Sequence[ConceptId] | None,
    run_stage: StageRunner,
    llm_rewriter: Callable[[str], str | None] | None,
    deadline: Deadline | None = None,
) -> tuple[list[Hit], list[Hit], CascadeTier, QueryRewriteResult, int]:
    """Run confidence-tiered widening (`tangent_preview`, `class_widen`, or LLM rewrite retry) when tier 1 is weak.

    Every extra step is optional: when the time left would not cover another stage like the first one,
    the hits found so far are returned instead of losing them to the deadline.
    """
    top_score = reranked[0].score if reranked else 0.0
    if reranked and top_score >= widen_floor:
        return safe, reranked, cascade_tier, rewrite, 0

    clock = deadline or Deadline()
    stage_cost = clock.used()
    llm_ms = 0
    tier1_ids = {h.chunk.chunk_id for h in reranked}

    def ask_llm(base: QueryRewriteResult) -> tuple[QueryRewriteResult, int]:
        time_for_llm = min(_LLM_REWRITE_LIMIT_S, clock.left() - stage_cost)
        if llm_rewriter is None or time_for_llm < _LLM_REWRITE_MIN_S:
            return base, 0
        return expand_query_with_llm(q.text, llm_rewriter=llm_rewriter, base_result=base, timeout_s=time_for_llm)

    if q.preview_only:
        rewrite, llm_ms = ask_llm(rewrite)
        if clock.left() < stage_cost:
            return safe, reranked, cascade_tier, rewrite, llm_ms
        s2, r2 = run_stage(
            rewrite.rewritten_query,
            max_difficulty=q.max_difficulty,
            source_kinds=q.source_kinds,
            preview_only=True,
            k=min(q.k, 5),
        )
        merged = merge_reranked_hits(reranked, r2, top_k=min(q.k, 5))
        if any(h.chunk.chunk_id not in tier1_ids for h in merged):
            cascade_tier = "tangent_preview"
        return [*safe, *s2], merged, cascade_tier, rewrite, llm_ms

    if widen_tracks or widen_concepts:

        def widen(text: str) -> tuple[list[Hit], list[Hit]]:
            return run_stage(
                text,
                concepts=list(widen_concepts or ()),
                tracks=list(widen_tracks) if widen_tracks else None,
                max_difficulty=q.max_difficulty,
                source_kinds=q.source_kinds,
                exclude_source_kinds=exclude_kinds,
                preview_only=False,
                k=q.k,
            )

        if clock.left() < stage_cost:
            return safe, reranked, cascade_tier, rewrite, llm_ms
        s2, r2 = widen(rewrite.rewritten_query)
        safe, reranked = [*safe, *s2], merge_reranked_hits(reranked, r2, top_k=q.k)
        if (reranked[0].score if reranked else 0.0) < widen_floor:
            rewrite, llm_ms = ask_llm(rewrite)
            if rewrite.used_llm:
                s3, r3 = widen(rewrite.rewritten_query)
                safe, reranked = [*safe, *s3], merge_reranked_hits(reranked, r3, top_k=q.k)
        if any(h.chunk.chunk_id not in tier1_ids for h in reranked):
            cascade_tier = "class_widen"
        return safe, reranked, cascade_tier, rewrite, llm_ms

    rewrite, llm_ms = ask_llm(rewrite)
    if rewrite.used_llm:
        s2, r2 = run_stage(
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
        return [*safe, *s2], merge_reranked_hits(reranked, r2, top_k=q.k), cascade_tier, rewrite, llm_ms
    return safe, reranked, cascade_tier, rewrite, llm_ms
