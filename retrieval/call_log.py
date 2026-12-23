"""SQL observability helpers for `retrieval_calls` and session-scoped retrieval wrappers."""

from __future__ import annotations

import json
import logging
from collections.abc import Sequence
from datetime import datetime
from typing import TYPE_CHECKING

from core.domain import ConceptId, Hit, Query, RetrievalCallRecord, SessionId, TrackId
from persistence.db import Database

if TYPE_CHECKING:
    from retrieval.cascade import SearchTrace
    from retrieval.service import RetrievalService

_LOGGER = logging.getLogger(__name__)


def persist_retrieval_call(db: Database, record: RetrievalCallRecord) -> None:
    """Insert one RetrievalCallRecord into the retrieval_calls observability table."""
    with db.transaction() as conn:
        conn.execute(
            "INSERT INTO retrieval_calls ("
            "call_id, query_text, concept_filters_json, track_filters_json, max_difficulty, "
            "candidate_count, hit_chunk_ids_json, top_score, latency_ms, session_id, preview_only, created_at"
            ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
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
                1 if record.preview_only else 0,
                record.created_at.isoformat(),
            ),
        )


def log_retrieval_call(db: Database | None, record: RetrievalCallRecord) -> None:
    """Store a call for /dev/retrieval. A logging problem must never cost the learner an answer."""
    if db is None:
        return
    try:
        persist_retrieval_call(db, record)
    except Exception:
        _LOGGER.warning("Could not log retrieval call %s", record.call_id, exc_info=True)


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
                "candidate_count, hit_chunk_ids_json, top_score, latency_ms, session_id, preview_only, created_at "
                "FROM retrieval_calls WHERE session_id = ? ORDER BY created_at DESC LIMIT ?",
                (session_id, bounded),
            )
        else:
            rows = conn.fetch_all(
                "SELECT call_id, query_text, concept_filters_json, track_filters_json, max_difficulty, "
                "candidate_count, hit_chunk_ids_json, top_score, latency_ms, session_id, preview_only, created_at "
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
            preview_only=bool(row["preview_only"]),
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
