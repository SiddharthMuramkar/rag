"""Defense-in-depth candidate filtering, trace models, cascade merging, and SQL call-log helpers (§7.4)."""

from __future__ import annotations

import json
from collections.abc import Sequence
from datetime import datetime
from typing import TYPE_CHECKING, Literal

from pydantic import BaseModel, ConfigDict, Field

from core.domain import ConceptId, Hit, Query, RetrievalCallRecord, SessionId, SourceKind, TrackId
from persistence.db import Database
from retrieval.ports import ScoredRecord
from retrieval.query_rewrite import RewriteTier

if TYPE_CHECKING:
    from retrieval.service import RetrievalService

CascadeTier = Literal["lesson", "class_widen", "tangent_preview", "direct"]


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
    """Defense-in-depth metadata filter enforcement so no store adapter can ever violate §7.3/§7.4."""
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


def persist_retrieval_call(db: Database, record: RetrievalCallRecord) -> None:
    """Insert one RetrievalCallRecord into the retrieval_calls observability table."""
    with db.transaction() as conn:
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


def read_recent_calls(
    db: Database,
    *,
    limit: int = 25,
    session_id: SessionId | None = None,
) -> list[RetrievalCallRecord]:
    """Read recent retrieval_calls rows from SQL for /dev/retrieval and per-session traces."""
    bounded = max(1, min(limit, 200))
    with db.transaction() as conn:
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

    def search_with_trace(
        self,
        q: Query,
        *,
        min_score: float | None = None,
        widen_tracks: Sequence[TrackId] | None = None,
        widen_concepts: Sequence[ConceptId] | None = None,
    ) -> SearchTrace:
        return self._inner.search_with_trace(
            q,
            session_id=self._session_id,
            min_score=min_score,
            widen_tracks=widen_tracks,
            widen_concepts=widen_concepts,
        )
