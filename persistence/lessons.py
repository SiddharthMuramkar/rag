"""Relational persistence for lesson_progress, enrollments, and lesson_turns (§4.1, §10)."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from typing import Any, Literal
from uuid import uuid4

from pydantic import BaseModel, ConfigDict

from core.domain import (
    BeatId,
    Enrollment,
    LessonProgress,
    SessionId,
    SlugId,
    TrackId,
    TutorTurn,
    UserId,
)
from persistence.db import Connection, Database
from persistence.seed import ensure_user

UserTurnAction = Literal["start", "message", "answer_check", "confused", "continue", "jump_beat"]


class LessonTurnEntry(BaseModel):
    """One persisted learner-tutor exchange inside a Session, restored on resume and inspected in /dev/traces."""

    model_config = ConfigDict(extra="forbid")

    turn_id: SlugId
    session_id: SessionId
    beat_id: BeatId
    turn_index: int
    user_action: UserTurnAction
    user_message: str
    tutor_turn: TutorTurn
    remediation_path_id: SlugId | None = None
    model_call_id: SlugId | None = None
    client_turn_id: str | None = None
    created_at: datetime


_PROGRESS_COLS = (
    "user_id, session_id, current_beat_id, completed_beat_ids_json, widget_states_json, "
    "active_rung, visual_state_json, goal_evidence_json, updated_at"
)


def _progress_from_row(row: Any) -> LessonProgress:
    return LessonProgress(
        user_id=str(row["user_id"]),
        session_id=str(row["session_id"]),
        current_beat_id=str(row["current_beat_id"]),
        completed_beat_ids=json.loads(str(row["completed_beat_ids_json"])),
        widget_states=json.loads(str(row["widget_states_json"])),
        active_rung=int(row["active_rung"]) if row.get("active_rung") is not None else 1,
        visual_state=json.loads(str(row["visual_state_json"])) if row.get("visual_state_json") else {},
        goal_evidence=json.loads(str(row["goal_evidence_json"])) if row.get("goal_evidence_json") else {},
        updated_at=datetime.fromisoformat(str(row["updated_at"])),
    )


def get_lesson_progress(db: Database, *, user_id: UserId, session_id: SessionId) -> LessonProgress | None:
    """Fetch a learner's saved per-beat and widget-state checkpoint for one Session."""
    with db.transaction() as conn:
        row = conn.fetch_one(
            f"SELECT {_PROGRESS_COLS} FROM lesson_progress WHERE user_id = ? AND session_id = ?",
            (user_id, session_id),
        )
    return _progress_from_row(row) if row is not None else None


def list_lesson_progress_for_user(db: Database, *, user_id: UserId) -> dict[SessionId, LessonProgress]:
    """Return all saved LessonProgress checkpoints keyed by session_id for one learner."""
    with db.transaction() as conn:
        rows = conn.fetch_all(f"SELECT {_PROGRESS_COLS} FROM lesson_progress WHERE user_id = ?", (user_id,))
    return {prog.session_id: prog for prog in (_progress_from_row(row) for row in rows)}


def upsert_lesson_progress(db: Database, progress: LessonProgress, *, preserve_v2: bool = False) -> LessonProgress:
    """Save beat position and widget states, optionally preserving existing v2 rung/visual/goal columns."""
    ensure_user(db, progress.user_id)
    v2_updates = (
        ""
        if preserve_v2
        else (
            "active_rung = excluded.active_rung, visual_state_json = excluded.visual_state_json, "
            "goal_evidence_json = excluded.goal_evidence_json, "
        )
    )
    sql = (
        f"INSERT INTO lesson_progress ({_PROGRESS_COLS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) "
        "ON CONFLICT (user_id, session_id) DO UPDATE SET "
        "current_beat_id = excluded.current_beat_id, completed_beat_ids_json = excluded.completed_beat_ids_json, "
        f"widget_states_json = excluded.widget_states_json, {v2_updates}updated_at = excluded.updated_at"
    )
    params = (
        progress.user_id,
        progress.session_id,
        progress.current_beat_id,
        json.dumps(progress.completed_beat_ids),
        json.dumps(progress.widget_states),
        progress.active_rung,
        json.dumps(progress.visual_state),
        json.dumps(progress.goal_evidence),
        progress.updated_at.isoformat(),
    )
    with db.transaction() as conn:
        conn.execute(sql, params)
    return progress


def merge_widget_state_on(
    conn: Connection,
    *,
    user_id: UserId,
    session_id: SessionId,
    widget: str,
    control: str,
    new_value: Any,
    output_snapshot: dict[str, Any],
) -> None:
    """Atomically merge one widget control change into lesson_progress.widget_states inside an open transaction."""
    lock_clause = " FOR UPDATE" if conn.dialect == "postgres" else ""
    row = conn.fetch_one(
        f"SELECT widget_states_json FROM lesson_progress WHERE user_id = ? AND session_id = ?{lock_clause}",
        (user_id, session_id),
    )
    if row is None:
        return
    raw_states = json.loads(str(row["widget_states_json"]))
    states = {k: dict(v) for k, v in raw_states.items()}
    widget_state = {} if widget == "ValuationModel" and control == "preset_id" else dict(states.get(widget, {}))
    if widget == "StatementSorter":
        raw_placements = widget_state.get("initial_placements")
        placements = dict(raw_placements) if isinstance(raw_placements, dict) else {}
        if control == "reset":
            placements = {}
        elif control == "place_item" and isinstance(new_value, str) and ":" in new_value:
            item_id, bucket_id = new_value.split(":", 1)
            placements[item_id] = bucket_id
        widget_state["initial_placements"] = placements
    widget_state[control] = new_value
    widget_state["_last_snapshot"] = output_snapshot
    states[widget] = widget_state
    conn.execute(
        "UPDATE lesson_progress SET widget_states_json = ?, updated_at = ? WHERE user_id = ? AND session_id = ?",
        (json.dumps(states), datetime.now(UTC).isoformat(), user_id, session_id),
    )


def merge_widget_state(
    db: Database,
    *,
    user_id: UserId,
    session_id: SessionId,
    widget: str,
    control: str,
    new_value: Any,
    output_snapshot: dict[str, Any],
) -> None:
    """Merge a live widget control change into existing lesson_progress.widget_states for instant tab-close resume."""
    with db.transaction() as conn:
        merge_widget_state_on(
            conn,
            user_id=user_id,
            session_id=session_id,
            widget=widget,
            control=control,
            new_value=new_value,
            output_snapshot=output_snapshot,
        )


def upsert_enrollment(
    db: Database, *, user_id: UserId, track_id: TrackId, session_id: SessionId, beat_id: BeatId
) -> Enrollment:
    """Update the learner's active track resume pointer in enrollments."""
    ensure_user(db, user_id)
    now = datetime.now(UTC)
    sql = (
        "INSERT INTO enrollments (user_id, track_id, current_session_id, current_beat_id, updated_at) "
        "VALUES (?, ?, ?, ?, ?) ON CONFLICT (user_id, track_id) DO UPDATE SET "
        "current_session_id = excluded.current_session_id, current_beat_id = excluded.current_beat_id, "
        "updated_at = excluded.updated_at"
    )
    with db.transaction() as conn:
        conn.execute(sql, (user_id, track_id, session_id, beat_id, now.isoformat()))
    return Enrollment(
        user_id=user_id, track_id=track_id, current_session_id=session_id, current_beat_id=beat_id, updated_at=now
    )


def has_client_turn_id(db: Database, *, user_id: UserId, session_id: SessionId, client_turn_id: str) -> bool:
    """Return True if a turn with this client_turn_id is already persisted for the session (B6)."""
    if not client_turn_id.strip():
        return False
    with db.transaction() as conn:
        row = conn.fetch_one(
            "SELECT 1 AS found FROM lesson_turns WHERE user_id = ? AND session_id = ? AND client_turn_id = ?",
            (user_id, session_id, client_turn_id),
        )
    return row is not None


def append_lesson_turn(
    db: Database,
    *,
    user_id: UserId,
    session_id: SessionId,
    beat_id: BeatId,
    user_action: UserTurnAction,
    user_message: str,
    tutor_turn: TutorTurn,
    remediation_path_id: SlugId | None = None,
    model_call_id: SlugId | None = None,
    client_turn_id: str | None = None,
) -> LessonTurnEntry:
    """Append one structured tutor turn to lesson_turns with monotonically increasing turn_index."""
    ensure_user(db, user_id)
    now = datetime.now(UTC)
    turn_id = f"lturn.{uuid4().hex[:16]}"
    normalized_client_id = client_turn_id.strip() if client_turn_id and client_turn_id.strip() else None
    with db.transaction() as conn:
        row = conn.fetch_one(
            "SELECT COALESCE(MAX(turn_index), 0) AS max_idx FROM lesson_turns WHERE user_id = ? AND session_id = ?",
            (user_id, session_id),
        )
        next_idx = int(row["max_idx"]) + 1 if row else 1
        conn.execute(
            """
            INSERT INTO lesson_turns (
                turn_id, user_id, session_id, beat_id, turn_index, user_action,
                user_message, tutor_turn_json, remediation_path_id, model_call_id, client_turn_id, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                turn_id,
                user_id,
                session_id,
                beat_id,
                next_idx,
                user_action,
                user_message,
                json.dumps(tutor_turn.model_dump(mode="json")),
                remediation_path_id,
                model_call_id,
                normalized_client_id,
                now.isoformat(),
            ),
        )
    return LessonTurnEntry(
        turn_id=turn_id,
        session_id=session_id,
        beat_id=beat_id,
        turn_index=next_idx,
        user_action=user_action,
        user_message=user_message,
        tutor_turn=tutor_turn,
        remediation_path_id=remediation_path_id,
        model_call_id=model_call_id,
        client_turn_id=normalized_client_id,
        created_at=now,
    )


def list_lesson_turns(db: Database, *, user_id: UserId, session_id: SessionId) -> list[LessonTurnEntry]:
    """Return every persisted structured tutor turn for a learner's Session in chronological order."""
    with db.transaction() as conn:
        rows = conn.fetch_all(
            "SELECT turn_id, session_id, beat_id, turn_index, user_action, user_message, "
            "tutor_turn_json, remediation_path_id, model_call_id, client_turn_id, created_at "
            "FROM lesson_turns WHERE user_id = ? AND session_id = ? ORDER BY turn_index ASC",
            (user_id, session_id),
        )
    return [
        LessonTurnEntry(
            turn_id=str(row["turn_id"]),
            session_id=str(row["session_id"]),
            beat_id=str(row["beat_id"]),
            turn_index=int(row["turn_index"]),
            user_action=row["user_action"],
            user_message=str(row["user_message"]),
            tutor_turn=TutorTurn.model_validate(json.loads(str(row["tutor_turn_json"]))),
            remediation_path_id=str(row["remediation_path_id"]) if row["remediation_path_id"] else None,
            model_call_id=str(row["model_call_id"]) if row["model_call_id"] else None,
            client_turn_id=str(row["client_turn_id"]) if row["client_turn_id"] else None,
            created_at=datetime.fromisoformat(str(row["created_at"])),
        )
        for row in rows
    ]
