"""How much a learner has asked the tutor lately. Counts only, never what was asked."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from core.domain import UserId
from persistence.db import Connection
from persistence.learner_lock import lock_usage

HOURS_IN_A_DAY = 24
_FIELDS = (
    "this_hour",
    "today",
    "careful_today",
    "extra_today",
    "breakdowns_today",
    "careful_breakdowns_today",
)


@dataclass(frozen=True)
class AskedLately:
    """Answered questions in this hour and in the last 24, careful/breakdown counts, and extra distress replies."""

    this_hour: int
    today: int
    careful_today: int
    extra_today: int = 0
    breakdowns_today: int = 0
    careful_breakdowns_today: int = 0


def usage_hour(when: datetime) -> str:
    """UTC hour bucket key (YYYY-MM-DDTHH) used by tutor_usage."""
    return when.astimezone(UTC).strftime("%Y-%m-%dT%H")


def _hour(when: datetime) -> str:
    return usage_hour(when)


def usage_for(conn: Connection, user_id: UserId, now: datetime) -> AskedLately:
    """Current counts for this learner without locking or changing anything."""
    row = conn.fetch_one(
        "SELECT SUM(CASE WHEN hour = ? THEN asked ELSE 0 END) AS this_hour, SUM(asked) AS today, "
        "SUM(careful) AS careful_today, SUM(extra) AS extra_today, "
        "SUM(breakdowns) AS breakdowns_today, SUM(careful_breakdowns) AS careful_breakdowns_today "
        "FROM tutor_usage WHERE user_id = ? AND hour > ?",
        (_hour(now), user_id, _hour(now - timedelta(hours=HOURS_IN_A_DAY))),
    )
    assert row is not None  # a sum always has a row
    return AskedLately(**{name: int(row.get(name) or 0) for name in _FIELDS})


def read_usage(conn: Connection, user_id: UserId, now: datetime) -> AskedLately:
    """Lock this learner's usage for this transaction, then read their counts without incrementing anything."""
    lock_usage(conn, user_id=user_id, now_iso=now.isoformat())
    return usage_for(conn, user_id, now)


def record_question(
    conn: Connection,
    user_id: UserId,
    now: datetime,
    *,
    careful: bool = False,
    extra: bool = False,
    breakdown: bool = False,
) -> AskedLately:
    """Count one admitted question. Safe under concurrent requests on both SQLite and Postgres."""
    lock_usage(conn, user_id=user_id, now_iso=now.isoformat())
    asked_inc = 0 if extra else 1
    careful_inc = 1 if careful and not extra else 0
    extra_inc = 1 if extra else 0
    breakdowns_inc = 1 if breakdown and not extra else 0
    careful_breakdowns_inc = 1 if breakdown and careful and not extra else 0
    conn.execute(
        "INSERT INTO tutor_usage (user_id, hour, asked, careful, extra, breakdowns, careful_breakdowns) "
        "VALUES (?, ?, ?, ?, ?, ?, ?) "
        "ON CONFLICT (user_id, hour) DO UPDATE SET "
        "asked = tutor_usage.asked + excluded.asked, "
        "careful = tutor_usage.careful + excluded.careful, "
        "extra = tutor_usage.extra + excluded.extra, "
        "breakdowns = tutor_usage.breakdowns + excluded.breakdowns, "
        "careful_breakdowns = tutor_usage.careful_breakdowns + excluded.careful_breakdowns",
        (user_id, _hour(now), asked_inc, careful_inc, extra_inc, breakdowns_inc, careful_breakdowns_inc),
    )
    return usage_for(conn, user_id, now)


def refund_question(
    conn: Connection,
    user_id: UserId,
    hour: str,
    kind: str,
    *,
    breakdown: bool = False,
) -> None:
    """Undo one counted question when an in-flight claim fails before answering. Caller holds lock_usage."""
    asked_dec = 0 if kind == "extra" else 1
    careful_dec = 1 if kind == "careful" else 0
    extra_dec = 1 if kind == "extra" else 0
    breakdowns_dec = 1 if breakdown and kind != "extra" else 0
    careful_breakdowns_dec = 1 if breakdown and kind == "careful" else 0
    conn.execute(
        "UPDATE tutor_usage SET "
        "asked = CASE WHEN asked >= ? THEN asked - ? ELSE 0 END, "
        "careful = CASE WHEN careful >= ? THEN careful - ? ELSE 0 END, "
        "extra = CASE WHEN extra >= ? THEN extra - ? ELSE 0 END, "
        "breakdowns = CASE WHEN breakdowns >= ? THEN breakdowns - ? ELSE 0 END, "
        "careful_breakdowns = CASE WHEN careful_breakdowns >= ? THEN careful_breakdowns - ? ELSE 0 END "
        "WHERE user_id = ? AND hour = ?",
        (
            asked_dec,
            asked_dec,
            careful_dec,
            careful_dec,
            extra_dec,
            extra_dec,
            breakdowns_dec,
            breakdowns_dec,
            careful_breakdowns_dec,
            careful_breakdowns_dec,
            user_id,
            hour,
        ),
    )
