"""Relational persistence for lesson_progress.visual_state_json checkpoints (SQLite + Postgres)."""

from __future__ import annotations

import json
from collections.abc import Mapping, Sequence
from datetime import UTC, datetime
from typing import Any

from core.domain import (
    Lesson,
    LessonProgress,
    Session,
    SessionId,
    UserId,
    VisualSurfaceSnapshot,
)
from persistence.db import Connection, Database
from persistence.lessons import _PROGRESS_COLS, _progress_from_row, get_lesson_progress
from persistence.turn_tx import acquire_session_turn_lock

MAX_VISUAL_HISTORY = 5
MAX_VISUAL_PAYLOAD_BYTES = 256_000


def extract_visual_state(
    visual_state: Mapping[str, Any],
) -> tuple[VisualSurfaceSnapshot | None, list[VisualSurfaceSnapshot]]:
    """Decode active VisualSurfaceSnapshot and compact surface history from lesson_progress.visual_state."""
    if not visual_state:
        return None, []
    if "active_surface" in visual_state:
        raw_active = visual_state.get("active_surface")
        active = VisualSurfaceSnapshot.model_validate(raw_active) if isinstance(raw_active, Mapping) else None
        raw_history = visual_state.get("history")
        history = (
            [VisualSurfaceSnapshot.model_validate(item) for item in raw_history if isinstance(item, Mapping)]
            if isinstance(raw_history, list)
            else []
        )
        return active, history
    if "surface_id" in visual_state:
        return VisualSurfaceSnapshot.model_validate(visual_state), []
    return None, []


def _merge_history(
    *,
    previous_active: VisualSurfaceSnapshot | None,
    previous_history: list[VisualSurfaceSnapshot],
    new_active: VisualSurfaceSnapshot,
    explicit_history: Sequence[VisualSurfaceSnapshot] | None,
) -> list[VisualSurfaceSnapshot]:
    if explicit_history is not None:
        return [item for item in explicit_history if item.surface_id != new_active.surface_id][-MAX_VISUAL_HISTORY:]
    merged = [item for item in previous_history if item.surface_id != new_active.surface_id]
    if previous_active is not None and previous_active.surface_id != new_active.surface_id:
        merged = [item for item in merged if item.surface_id != previous_active.surface_id]
        merged.append(previous_active)
    return merged[-MAX_VISUAL_HISTORY:]


def _resolve_initial_beat_id_on(conn: Connection, session: Session, lesson: Lesson) -> str:
    if lesson.beats:
        return lesson.beats[0].beat_id
    row = conn.fetch_one(
        "SELECT beat_id FROM beats WHERE session_id = ? ORDER BY sort_order ASC LIMIT 1",
        (session.session_id,),
    )
    if row is not None:
        return str(row["beat_id"])
    return f"beat.{session.session_id.removeprefix('session.')}.rung1"


def save_visual_state_checkpoint(
    db: Database,
    *,
    user_id: UserId,
    session: Session,
    lesson: Lesson,
    snapshot: VisualSurfaceSnapshot,
    active_rung: int | None = None,
    history: Sequence[VisualSurfaceSnapshot] | None = None,
    now: datetime | None = None,
) -> tuple[LessonProgress, list[VisualSurfaceSnapshot]]:
    """Atomically persist an active A2UI VisualSurfaceSnapshot into lesson_progress (zero LLM calls)."""
    timestamp = now or datetime.now(UTC)
    ts_iso = timestamp.isoformat()
    with db.transaction() as conn:
        acquire_session_turn_lock(conn, user_id=user_id, session_id=session.session_id, now_iso=ts_iso)
        row = conn.fetch_one(
            f"SELECT {_PROGRESS_COLS} FROM lesson_progress WHERE user_id = ? AND session_id = ?",
            (user_id, session.session_id),
        )
        existing = _progress_from_row(row) if row is not None else None
        prev_active, prev_history = extract_visual_state(existing.visual_state if existing else {})
        merged_history = _merge_history(
            previous_active=prev_active,
            previous_history=prev_history,
            new_active=snapshot,
            explicit_history=history,
        )
        existing_extra: dict[str, Any] = {}
        if existing and existing.visual_state:
            if "active_surface" in existing.visual_state or "surface_id" not in existing.visual_state:
                existing_extra = {
                    k: v for k, v in existing.visual_state.items() if k not in ("active_surface", "history")
                }
        visual_payload: dict[str, Any] = {
            **existing_extra,
            "active_surface": snapshot.model_dump(mode="json", by_alias=True),
            "history": [item.model_dump(mode="json", by_alias=True) for item in merged_history],
        }
        visual_json = json.dumps(visual_payload)
        if len(visual_json.encode("utf-8")) > MAX_VISUAL_PAYLOAD_BYTES:
            raise ValueError(f"visual state payload exceeds {MAX_VISUAL_PAYLOAD_BYTES} bytes limit")

        if existing is None:
            default_beat_id = _resolve_initial_beat_id_on(conn, session, lesson)
            progress = LessonProgress(
                user_id=user_id,
                session_id=session.session_id,
                current_beat_id=default_beat_id,
                completed_beat_ids=[],
                widget_states={},
                active_rung=active_rung if active_rung is not None else 1,
                visual_state=visual_payload,
                goal_evidence={},
                updated_at=timestamp,
            )
            conn.execute(
                f"INSERT INTO lesson_progress ({_PROGRESS_COLS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    progress.user_id,
                    progress.session_id,
                    progress.current_beat_id,
                    "[]",
                    "{}",
                    progress.active_rung,
                    visual_json,
                    "{}",
                    ts_iso,
                ),
            )
        else:
            next_rung = active_rung if active_rung is not None else existing.active_rung
            conn.execute(
                "UPDATE lesson_progress SET active_rung = ?, visual_state_json = ?, updated_at = ? "
                "WHERE user_id = ? AND session_id = ?",
                (next_rung, visual_json, ts_iso, user_id, session.session_id),
            )
            progress = existing.model_copy(
                update={
                    "active_rung": next_rung,
                    "visual_state": visual_payload,
                    "updated_at": timestamp,
                }
            )
    return progress, merged_history


def load_visual_state_checkpoint(
    db: Database,
    *,
    user_id: UserId,
    session_id: SessionId,
) -> tuple[VisualSurfaceSnapshot | None, list[VisualSurfaceSnapshot], LessonProgress | None]:
    """Load the saved A2UI VisualSurfaceSnapshot and surface history for a learner's Session."""
    progress = get_lesson_progress(db, user_id=user_id, session_id=session_id)
    if progress is None:
        return None, [], None
    active, history = extract_visual_state(progress.visual_state)
    return active, history, progress
