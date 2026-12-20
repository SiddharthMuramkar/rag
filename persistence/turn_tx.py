"""Atomic, serialized single-transaction turn persistence with client_turn_id idempotency."""

from __future__ import annotations

import json
from collections.abc import Callable, Mapping
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

from core.domain import (
    BeatId,
    LessonProgress,
    RemediationPath,
    SessionId,
    SlugId,
    TrackId,
    TutorTurn,
    UserId,
)
from persistence.db import Connection, Database
from persistence.lessons import LessonTurnEntry, UserTurnAction


def acquire_session_turn_lock(conn: Connection, *, user_id: UserId, session_id: SessionId, now_iso: str) -> None:
    """Ensure user exists and serialize concurrent writes for (user_id, session_id)."""
    # Executing a write first acquires SQLite's RESERVED write lock (honoring busy_timeout) before any SELECT.
    conn.execute(
        "INSERT INTO users (user_id, email, display_name, created_at, updated_at) "
        "VALUES (?, NULL, ?, ?, ?) ON CONFLICT (user_id) DO NOTHING",
        (user_id, user_id, now_iso, now_iso),
    )
    if conn.dialect == "postgres":
        conn.execute("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", (f"lesson:{user_id}:{session_id}",))


_acquire_session_turn_lock = acquire_session_turn_lock


def _merge_goal_evidence(existing: Mapping[str, str], incoming: Mapping[str, str]) -> dict[str, str]:
    merged = dict(existing)
    for goal_id, status in incoming.items():
        if merged.get(goal_id) == "verified" and status != "verified":
            continue
        merged[goal_id] = status
    return merged


def _upsert_progress_on(
    conn: Connection,
    progress: LessonProgress,
    *,
    preserve_existing_surface: bool = False,
) -> None:
    existing = conn.fetch_one(
        "SELECT active_rung, visual_state_json, goal_evidence_json "
        "FROM lesson_progress WHERE user_id = ? AND session_id = ?",
        (progress.user_id, progress.session_id),
    )
    existing_rung = int(existing["active_rung"]) if existing and existing.get("active_rung") is not None else 1
    next_rung = (
        existing_rung
        if progress.active_rung == 1 and existing_rung > 1 and not progress.visual_state and not progress.goal_evidence
        else progress.active_rung
    )
    existing_visual: dict[str, Any] = (
        json.loads(str(existing["visual_state_json"])) if existing and existing.get("visual_state_json") else {}
    )
    existing_goals: dict[str, str] = (
        json.loads(str(existing["goal_evidence_json"])) if existing and existing.get("goal_evidence_json") else {}
    )
    merged_visual = {**existing_visual, **progress.visual_state}
    if preserve_existing_surface and existing_visual:
        for surface_key in ("active_surface", "history"):
            if surface_key in existing_visual:
                merged_visual[surface_key] = existing_visual[surface_key]
    merged_goals = _merge_goal_evidence(existing_goals, progress.goal_evidence)
    conn.execute(
        "INSERT INTO lesson_progress ("
        "user_id, session_id, current_beat_id, completed_beat_ids_json, widget_states_json, "
        "active_rung, visual_state_json, goal_evidence_json, updated_at"
        ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (user_id, session_id) DO UPDATE SET "
        "current_beat_id = excluded.current_beat_id, completed_beat_ids_json = excluded.completed_beat_ids_json, "
        "widget_states_json = excluded.widget_states_json, active_rung = excluded.active_rung, "
        "visual_state_json = excluded.visual_state_json, goal_evidence_json = excluded.goal_evidence_json, "
        "updated_at = excluded.updated_at",
        (
            progress.user_id,
            progress.session_id,
            progress.current_beat_id,
            json.dumps(progress.completed_beat_ids),
            json.dumps(progress.widget_states),
            next_rung,
            json.dumps(merged_visual),
            json.dumps(merged_goals),
            progress.updated_at.isoformat(),
        ),
    )


def _upsert_enrollment_on(
    conn: Connection, *, user_id: UserId, track_id: TrackId, session_id: SessionId, beat_id: BeatId, now_iso: str
) -> None:
    conn.execute(
        "INSERT INTO enrollments (user_id, track_id, current_session_id, current_beat_id, updated_at) "
        "VALUES (?, ?, ?, ?, ?) ON CONFLICT (user_id, track_id) DO UPDATE SET "
        "current_session_id = excluded.current_session_id, current_beat_id = excluded.current_beat_id, "
        "updated_at = excluded.updated_at",
        (user_id, track_id, session_id, beat_id, now_iso),
    )


def _upsert_remediation_on(conn: Connection, path: RemediationPath) -> None:
    conn.execute(
        "INSERT INTO remediation_paths "
        "(path_id, user_id, session_id, target_concept_id, frontier_concept_id, steps_json, reassembled, created_at) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (path_id) DO UPDATE SET "
        "steps_json = excluded.steps_json, reassembled = excluded.reassembled",
        (
            path.path_id,
            path.user_id,
            path.session_id,
            path.target_concept_id,
            path.frontier_concept_id,
            json.dumps([step.model_dump(mode="json") for step in path.steps]),
            1 if path.reassembled else 0,
            path.created_at.isoformat(),
        ),
    )


def persist_turn_atomically(
    db: Database,
    *,
    user_id: UserId,
    track_id: TrackId,
    session_id: SessionId,
    beat_id: BeatId,
    user_action: UserTurnAction,
    user_message: str,
    tutor_turn: TutorTurn,
    progress: LessonProgress,
    progress_changed: bool,
    enrollment_changed: bool,
    remediation_to_save: RemediationPath | None = None,
    remediation_path_id: SlugId | None = None,
    model_call_id: SlugId | None = None,
    client_turn_id: str | None = None,
    preserve_existing_surface: bool = False,
    on_turn_inserted: Callable[[Connection], None] | None = None,
) -> LessonTurnEntry | None:
    """Persist turn, progress, enrollment, remediation, and mastery in one serialized transaction.

    Returns ``None`` when ``client_turn_id`` was already committed by a concurrent winner so callers
    can idempotently reload authoritative state without double-recording mastery or crashing.
    """
    now = datetime.now(UTC)
    now_iso = now.isoformat()
    turn_id = f"lturn.{uuid4().hex[:16]}"
    normalized_client_id = client_turn_id.strip() if client_turn_id and client_turn_id.strip() else None

    with db.transaction() as conn:
        _acquire_session_turn_lock(conn, user_id=user_id, session_id=session_id, now_iso=now_iso)
        if normalized_client_id is not None:
            existing = conn.fetch_one(
                "SELECT 1 AS found FROM lesson_turns WHERE user_id = ? AND session_id = ? AND client_turn_id = ?",
                (user_id, session_id, normalized_client_id),
            )
            if existing is not None:
                return None

        if progress_changed:
            _upsert_progress_on(conn, progress, preserve_existing_surface=preserve_existing_surface)
        if enrollment_changed:
            _upsert_enrollment_on(
                conn, user_id=user_id, track_id=track_id, session_id=session_id, beat_id=beat_id, now_iso=now_iso
            )
        if remediation_to_save is not None:
            _upsert_remediation_on(conn, remediation_to_save)

        row = conn.fetch_one(
            "SELECT COALESCE(MAX(turn_index), 0) AS max_idx FROM lesson_turns WHERE user_id = ? AND session_id = ?",
            (user_id, session_id),
        )
        next_idx = int(row["max_idx"]) + 1 if row else 1
        conn.execute(
            "INSERT INTO lesson_turns ("
            "turn_id, user_id, session_id, beat_id, turn_index, user_action, "
            "user_message, tutor_turn_json, remediation_path_id, model_call_id, client_turn_id, created_at"
            ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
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
                now_iso,
            ),
        )
        if on_turn_inserted is not None:
            on_turn_inserted(conn)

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
