"""Read-only database & repository snapshot helpers for the Tier 3 benchmark runner."""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from eval.v2_tutor_benchmark.schemas import (
    GoalStatus,
    MisconceptionSnapshot,
    RetrievalCallSnapshot,
    StreamedTurnRecord,
    TelemetryCallSnapshot,
)
from persistence.lessons import get_lesson_progress
from persistence.model_calls import list_model_calls

__all__ = [
    "count_assessment_records",
    "enrich_turn_from_model_calls",
    "snapshot_misconceptions",
    "snapshot_new_model_calls",
    "snapshot_new_retrieval_calls",
    "snapshot_progress",
]


def count_assessment_records(db: Any, *, user_id: str, session_id: str) -> int:
    """Count Mastery Test assessments and attempts created for a learner + session."""
    with db.transaction() as conn:
        a_row = conn.fetch_one(
            "SELECT COUNT(*) AS n FROM assessments WHERE user_id = ? AND session_id = ?",
            (user_id, session_id),
        )
        t_row = conn.fetch_one(
            "SELECT COUNT(*) AS n FROM attempts WHERE user_id = ? AND session_id = ?",
            (user_id, session_id),
        )
    return (int(a_row["n"]) if a_row else 0) + (int(t_row["n"]) if t_row else 0)


def snapshot_progress(db: Any, *, user_id: str, session_id: str) -> tuple[int | None, dict[str, GoalStatus]]:
    """Return current (active_rung, goal_evidence) for a learner + session."""
    progress = get_lesson_progress(db, user_id=user_id, session_id=session_id)
    if progress is None:
        return None, {}
    return progress.active_rung, dict(progress.goal_evidence)


def snapshot_new_model_calls(
    db: Any,
    *,
    seen_ids: set[str],
    persona_id: str,
    expected_primary_model_id: str,
    turn_counter: dict[str, int] | None = None,
) -> list[TelemetryCallSnapshot]:
    """Capture newly persisted `model_calls` rows since the previous snapshot."""
    rows = list_model_calls(db, limit=200)
    fresh = [r for r in reversed(rows) if r.call_id not in seen_ids]
    snapshots: list[TelemetryCallSnapshot] = []
    counts = turn_counter if turn_counter is not None else {}
    for row in fresh:
        seen_ids.add(row.call_id)
        session_key = row.session_id or persona_id
        if row.call_site in ("tutor", "tutor_deep"):
            counts[session_key] = counts.get(session_key, 0) + 1
            turn_num = counts[session_key]
        else:
            turn_num = 1
        snapshots.append(
            TelemetryCallSnapshot(
                call_id=row.call_id,
                persona_id=persona_id,
                session_id=row.session_id,
                turn_number_in_session=turn_num,
                call_site=row.call_site,
                provider=row.provider,
                model_id=row.model_id,
                expected_primary_model_id=expected_primary_model_id,
                reasoning_effort=row.reasoning_effort,
                input_tokens=row.input_tokens,
                cached_input_tokens=row.cached_input_tokens,
                output_tokens=row.output_tokens,
                ttft_ms=row.ttft_ms,
                latency_ms=row.latency_ms,
                first_attempt_valid=row.first_attempt_valid,
                fallback_used=row.fallback_used,
                error=row.error,
                created_at=row.created_at,
            )
        )
    return snapshots


def enrich_turn_from_model_calls(
    rec: StreamedTurnRecord,
    turn_calls: Sequence[TelemetryCallSnapshot],
) -> StreamedTurnRecord:
    """Populate turn-scoped call_site and reasoning_effort from this turn's persisted model_calls."""
    if not turn_calls:
        return rec
    tutor_calls = [c for c in turn_calls if c.call_site in ("tutor", "tutor_deep")]
    chosen = tutor_calls[-1] if tutor_calls else turn_calls[-1]
    return rec.model_copy(update={"call_site": chosen.call_site, "reasoning_effort": chosen.reasoning_effort})


def snapshot_new_retrieval_calls(
    app: Any, *, seen_ids: set[str], persona_id: str, session_id: str | None
) -> list[RetrievalCallSnapshot]:
    """Capture newly recorded retrieval calls for Layer A tangent / grounding verification."""
    calls = app.state.retrieval.recent_calls(limit=100, session_id=session_id)
    snapshots: list[RetrievalCallSnapshot] = []
    for rc in reversed(calls):
        if rc.call_id in seen_ids:
            continue
        seen_ids.add(rc.call_id)
        snapshots.append(
            RetrievalCallSnapshot(
                call_id=rc.call_id,
                persona_id=persona_id,
                query_text=rc.query_text,
                preview_only=bool(getattr(rc, "preview_only", False)),
                hit_count=len(rc.hit_chunk_ids),
                max_difficulty=rc.max_difficulty,
                session_id=rc.session_id,
            )
        )
    return snapshots


def snapshot_misconceptions(app: Any, *, user_id: str) -> list[MisconceptionSnapshot]:
    """Capture persisted misconception ledger entries for a learner."""
    entries = app.state.misconception_repo.list_misconceptions(user_id=user_id, limit=50)
    return [
        MisconceptionSnapshot(
            misconception_id=e.misconception_id,
            concept_id=e.concept_id,
            source_kind=e.source_kind,
            source_id=e.source_id,
            summary=e.summary,
            state=e.state,
        )
        for e in entries
    ]
