"""Persistence helpers for linear session completions and per-user unlock_all preferences."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Literal

from persistence.db import Connection, Database
from persistence.seed import ensure_user

CompletionKind = Literal["test_passed", "lesson_completed"]


def get_unlock_all(db: Database, *, user_id: str) -> bool:
    """Return True if the learner enabled 'Unlock all / Jump ahead' mode."""
    with db.transaction() as conn:
        row = conn.fetch_one(
            "SELECT unlock_all FROM user_preferences WHERE user_id = ?",
            (user_id,),
        )
    return bool(int(row["unlock_all"])) if row is not None else False


def set_unlock_all(db: Database, *, user_id: str, unlock_all: bool) -> bool:
    """Persist the learner's 'Unlock all / Jump ahead' preference and return the stored value."""
    ensure_user(db, user_id)
    now_iso = datetime.now(UTC).isoformat()
    with db.transaction() as conn:
        conn.execute(
            """
            INSERT INTO user_preferences (user_id, unlock_all, updated_at)
            VALUES (?, ?, ?)
            ON CONFLICT (user_id) DO UPDATE SET
                unlock_all = excluded.unlock_all,
                updated_at = excluded.updated_at
            """,
            (user_id, 1 if unlock_all else 0, now_iso),
        )
    return unlock_all


def list_completed_session_ids(db: Database, *, user_id: str) -> set[str]:
    """Return all session_ids completed by the learner via test pass or non-test lesson completion."""
    with db.transaction() as conn:
        rows = conn.fetch_all(
            "SELECT session_id FROM session_completions WHERE user_id = ?",
            (user_id,),
        )
    return {str(row["session_id"]) for row in rows}


def _insert_completion(
    conn: Connection,
    *,
    user_id: str,
    session_id: str,
    completion_kind: CompletionKind,
    completed_at: str,
) -> None:
    conn.execute(
        """
        INSERT INTO session_completions (user_id, session_id, completion_kind, completed_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT (user_id, session_id) DO UPDATE SET
            completion_kind = excluded.completion_kind,
            completed_at = excluded.completed_at
        """,
        (user_id, session_id, completion_kind, completed_at),
    )


def record_session_completion(
    db: Database,
    *,
    user_id: str,
    session_id: str,
    completion_kind: CompletionKind,
    completed_at: datetime | None = None,
    conn: Connection | None = None,
) -> None:
    """Record a completed session idempotently, optionally reusing an active DB transaction."""
    stamp = (completed_at or datetime.now(UTC)).isoformat()
    if conn is not None:
        _insert_completion(
            conn,
            user_id=user_id,
            session_id=session_id,
            completion_kind=completion_kind,
            completed_at=stamp,
        )
        return
    ensure_user(db, user_id)
    with db.transaction() as tx:
        _insert_completion(
            tx,
            user_id=user_id,
            session_id=session_id,
            completion_kind=completion_kind,
            completed_at=stamp,
        )
