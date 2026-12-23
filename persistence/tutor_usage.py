"""How much a learner has asked the tutor lately. Counts only, never what was asked."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from core.domain import UserId
from persistence.db import Connection
from persistence.learner_lock import keep_learner

HOURS_IN_A_DAY = 24


@dataclass(frozen=True)
class AskedLately:
    """Questions in this hour and in the last 24, the newest one included, and how many of those needed careful working."""

    this_hour: int
    today: int
    careful_today: int


def _hour(when: datetime) -> str:
    return when.astimezone(UTC).strftime("%Y-%m-%dT%H")


def count_question(conn: Connection, user_id: UserId, now: datetime) -> AskedLately:
    """Count one more question. The database does the adding, so a hundred at once are a hundred."""
    keep_learner(conn, user_id, now.isoformat())
    conn.execute(
        "INSERT INTO tutor_usage (user_id, hour, asked) VALUES (?, ?, 1) "
        "ON CONFLICT (user_id, hour) DO UPDATE SET asked = tutor_usage.asked + 1",
        (user_id, _hour(now)),
    )
    row = conn.fetch_one(
        "SELECT SUM(CASE WHEN hour = ? THEN asked ELSE 0 END) AS this_hour, SUM(asked) AS today, "
        "SUM(careful) AS careful_today FROM tutor_usage WHERE user_id = ? AND hour > ?",
        (_hour(now), user_id, _hour(now - timedelta(hours=HOURS_IN_A_DAY))),
    )
    assert row is not None  # a sum always has a row
    return AskedLately(**{name: int(row[name] or 0) for name in ("this_hour", "today", "careful_today")})


def count_careful(conn: Connection, user_id: UserId, now: datetime) -> None:
    """The question counted a moment ago goes to the tutor that works things out."""
    conn.execute("UPDATE tutor_usage SET careful = careful + 1 WHERE user_id = ? AND hour = ?", (user_id, _hour(now)))
