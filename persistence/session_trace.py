"""What one learner did in one lesson, for the people who look after the site.

Conversations and picture moves from earlier versions of the course are still in the database, so they are listed too,
straight from their rows.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Literal

from core.domain import SessionId, UserId
from persistence.db import Database

LearnerEventKind = Literal["question", "older_turn", "older_picture_move", "older_detour", "mastery_evidence"]
_MAX_ROWS = 100
_MAX_WORDS = 160


@dataclass(frozen=True)
class LearnerEvent:
    """One thing that happened, in one line."""

    at: datetime
    kind: LearnerEventKind
    ref_id: str
    summary: str


@dataclass(frozen=True)
class _Source:
    kind: LearnerEventKind
    sql: str  # selects ref_id, happened_at and whatever `describe` needs, newest first
    describe: Callable[[dict[str, Any]], str]


_IN_THIS_LESSON = "WHERE user_id = ? AND session_id = ?"
_SOURCES = (
    _Source(
        "question",
        f"SELECT turn_id AS ref_id, created_at AS happened_at, step, kind, question FROM classroom_turns {_IN_THIS_LESSON}",
        lambda row: f"Step {row['step']}, {row['kind']}: {row['question']}",
    ),
    _Source(
        "older_turn",
        "SELECT turn_id AS ref_id, created_at AS happened_at, user_action, beat_id, user_message "
        f"FROM lesson_turns {_IN_THIS_LESSON}",
        lambda row: f"{row['user_action']} on {row['beat_id']}: {row['user_message'] or 'nothing typed'}",
    ),
    _Source(
        "older_picture_move",
        "SELECT event_id AS ref_id, recorded_at AS happened_at, widget, control, old_value_json, new_value_json "
        f"FROM widget_events {_IN_THIS_LESSON}",
        lambda row: f"{row['widget']}.{row['control']}: {row['old_value_json']} -> {row['new_value_json']}",
    ),
    _Source(
        "older_detour",
        "SELECT path_id AS ref_id, created_at AS happened_at, frontier_concept_id, target_concept_id, reassembled "
        f"FROM remediation_paths {_IN_THIS_LESSON}",
        lambda row: (
            f"{row['frontier_concept_id']} -> {row['target_concept_id']}, "
            f"{'finished' if row['reassembled'] else 'left open'}"
        ),
    ),
)
_EVIDENCE = _Source(
    "mastery_evidence",
    "SELECT evidence_id AS ref_id, recorded_at AS happened_at, concept_id, from_level, to_level, kind "
    "FROM mastery_evidence WHERE user_id = ?",
    lambda row: f"{row['concept_id']}: {row['from_level']} -> {row['to_level']} ({row['kind']})",
)


def _event(source: _Source, row: dict[str, Any]) -> LearnerEvent:
    at = datetime.fromisoformat(str(row["happened_at"]))
    said = " ".join(source.describe(row).split())
    return LearnerEvent(
        at=at if at.tzinfo else at.replace(tzinfo=UTC),
        kind=source.kind,
        ref_id=str(row["ref_id"]),
        summary=said if len(said) <= _MAX_WORDS else f"{said[:_MAX_WORDS]}…",
    )


def list_learner_events(db: Database, *, user_id: UserId, session_id: SessionId) -> list[LearnerEvent]:
    """Everything this learner did in this lesson, and what their mastery record says, oldest first."""
    newest = f" ORDER BY 2 DESC LIMIT {_MAX_ROWS}"
    with db.transaction() as conn:
        events = [
            _event(source, row)
            for source in _SOURCES
            for row in conn.fetch_all(source.sql + newest, (user_id, session_id))
        ]
        events += [_event(_EVIDENCE, row) for row in conn.fetch_all(_EVIDENCE.sql + newest, (user_id,))]
    return sorted(events, key=lambda event: event.at)
