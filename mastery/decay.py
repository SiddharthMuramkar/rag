"""How well a learner probably still knows an idea, worked out from when they last used it. No database in here."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from core.domain import Mastery, MasteryLevel, decay_window_days

HALF_LIFE_DAYS: dict[MasteryLevel, float] = {"unseen": 1.0, "introduced": 4.0, "working": 14.0, "solid": 30.0}
FLOOR_CONFIDENCE: dict[MasteryLevel, float] = {"unseen": 0.0, "introduced": 0.15, "working": 0.25, "solid": 0.35}
CONFIDENCE_WHEN_DUE = 0.90  # by the day it's due, a tenth has already gone


def _utc(moment: datetime) -> datetime:
    return moment.replace(tzinfo=UTC) if moment.tzinfo is None else moment.astimezone(UTC)


def refresh_date(record: Mastery) -> datetime | None:
    """The day an idea is due for another look, or None for an idea they haven't met."""
    if record.level == "unseen" or record.last_seen is None:
        return None
    if record.decay_due_at is not None:
        return _utc(record.decay_due_at)
    return _utc(record.last_seen) + timedelta(days=decay_window_days(record.level, record.review_stage))


def confidence_left(record: Mastery, *, now: datetime) -> float:
    """How sure we still are that they know it. It fades after the due date, but never below its level's floor."""
    due = refresh_date(record)
    if due is None:
        return 0.0
    days_late = (_utc(now) - due).total_seconds() / 86400.0
    if days_late < 0:
        return record.confidence
    floor = FLOOR_CONFIDENCE[record.level]
    at_due = max(floor, record.confidence * CONFIDENCE_WHEN_DUE)
    return round(floor + (at_due - floor) * 0.5 ** (days_late / HALF_LIFE_DAYS[record.level]), 4)
