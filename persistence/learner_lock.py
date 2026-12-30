"""Makes one learner's saves to one lesson wait for each other, so two tabs can't undo each other's work."""

from __future__ import annotations

from core.domain import SessionId, UserId
from persistence.db import Connection


def keep_learner(conn: Connection, user_id: UserId, now_iso: str) -> None:
    """Make sure the learner has a row, for everything else to point at."""
    conn.execute(
        "INSERT INTO users (user_id, email, display_name, created_at, updated_at) "
        "VALUES (?, NULL, ?, ?, ?) ON CONFLICT (user_id) DO NOTHING",
        (user_id, user_id, now_iso, now_iso),
    )


def lock_lesson(conn: Connection, *, user_id: UserId, session_id: SessionId, now_iso: str) -> None:
    """Hold this learner's place in this lesson until the transaction ends. Also makes sure the learner has a row."""
    keep_learner(conn, user_id, now_iso)  # a write comes first, because that makes SQLite lock before anything is read
    if conn.dialect == "postgres":
        conn.execute("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", (f"lesson:{user_id}:{session_id}",))


def lock_usage(conn: Connection, *, user_id: UserId, now_iso: str) -> None:
    """Hold this learner's tutor usage count until the transaction ends. Also makes sure the learner has a row."""
    keep_learner(conn, user_id, now_iso)  # a write comes first, because that makes SQLite lock before anything is read
    if conn.dialect == "postgres":
        conn.execute("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", (f"usage:{user_id}",))


def lock_saved_widgets(conn: Connection, *, user_id: UserId, now_iso: str) -> None:
    """Hold this learner's saved widgets until the transaction ends. Also makes sure the learner has a row."""
    keep_learner(conn, user_id, now_iso)  # a write comes first, because that makes SQLite lock before anything is read
    if conn.dialect == "postgres":
        conn.execute("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", (f"saved_widgets:{user_id}",))
