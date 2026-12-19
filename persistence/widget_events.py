"""Relational persistence for typed learner WidgetEvent records (§6.5, §10)."""

from __future__ import annotations

import json
from datetime import datetime
from typing import Any

from core.domain import WidgetEvent
from persistence.db import Database
from persistence.lessons import merge_widget_state_on
from persistence.seed import ensure_user


class MissingSessionOrBeatError(LookupError):
    """Raised when a widget event references a session_id or beat_id not present in SQL."""


def record_widget_event(db: Database, event: WidgetEvent) -> WidgetEvent:
    """Persist a server-validated WidgetEvent to the widget_events table."""
    ensure_user(db, event.user_id)
    with db.transaction() as conn:
        beat_row = conn.fetch_one(
            "SELECT beat_id, session_id FROM beats WHERE beat_id = ?",
            (event.beat_id,),
        )
        if beat_row is None:
            raise MissingSessionOrBeatError(f"Unknown beat_id {event.beat_id!r}; cannot record widget event.")
        if str(beat_row["session_id"]) != event.session_id:
            raise MissingSessionOrBeatError(f"Beat {event.beat_id!r} does not belong to session {event.session_id!r}.")

        conn.execute(
            """
            INSERT INTO widget_events (
                event_id, user_id, session_id, beat_id, widget, control,
                old_value_json, new_value_json, output_snapshot_json, recorded_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                event.event_id,
                event.user_id,
                event.session_id,
                event.beat_id,
                event.widget,
                event.control,
                json.dumps(event.old_value),
                json.dumps(event.new_value),
                json.dumps(event.output_snapshot),
                event.recorded_at.isoformat(),
            ),
        )
        # Merge into lesson_progress in the same transaction so concurrent
        # events cannot interleave read-modify-write and roll back widget state.
        merge_widget_state_on(
            conn,
            user_id=event.user_id,
            session_id=event.session_id,
            widget=event.widget,
            control=event.control,
            new_value=event.new_value,
            output_snapshot=event.output_snapshot,
        )
    return event


def _row_to_event(row: dict[str, Any]) -> WidgetEvent:
    old_raw = row["old_value_json"]
    new_raw = row["new_value_json"]
    snap_raw = row["output_snapshot_json"] or "{}"
    return WidgetEvent(
        event_id=str(row["event_id"]),
        user_id=str(row["user_id"]),
        session_id=str(row["session_id"]),
        beat_id=str(row["beat_id"]),
        widget=str(row["widget"]),
        control=str(row["control"]),
        old_value=json.loads(old_raw) if old_raw is not None else None,
        new_value=json.loads(new_raw) if new_raw is not None else None,
        output_snapshot=json.loads(snap_raw),
        recorded_at=datetime.fromisoformat(str(row["recorded_at"])),
    )


def list_widget_events(
    db: Database,
    *,
    user_id: str | None = None,
    session_id: str | None = None,
    widget: str | None = None,
    limit: int = 25,
) -> list[WidgetEvent]:
    """Return recent persisted WidgetEvent rows filtered by optional user, session, or widget."""
    bounded_limit = max(1, min(limit, 100))
    clauses: list[str] = []
    params: list[Any] = []
    if user_id:
        clauses.append("user_id = ?")
        params.append(user_id)
    if session_id:
        clauses.append("session_id = ?")
        params.append(session_id)
    if widget:
        clauses.append("widget = ?")
        params.append(widget)

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    params.append(bounded_limit)
    sql = (
        "SELECT event_id, user_id, session_id, beat_id, widget, control, "
        "old_value_json, new_value_json, output_snapshot_json, recorded_at "
        f"FROM widget_events {where_sql} "
        "ORDER BY recorded_at DESC, event_id DESC LIMIT ?"
    )
    with db.transaction() as conn:
        rows = conn.fetch_all(sql, params)
    return [_row_to_event(row) for row in rows]
