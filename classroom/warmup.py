"""Chooses the one question from an earlier lesson that is shown at the end of this one."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from datetime import datetime

from classroom.models import PictureRef
from core.domain import ConceptId, FormulaRecallState, Mastery, MisconceptionEntry, SessionId
from core.lessons import LessonLibrary
from mastery.scheduler import pick_unified_warmup
from persistence.classroom import SavedProgress

FIRST_PLACE_WITH_WARMUP = 2  # counted from 0: the third lesson of the course


def pick_warmup(
    session_id: SessionId,
    *,
    lesson_order: Sequence[SessionId],
    lessons: LessonLibrary,
    progress: Mapping[SessionId, SavedProgress],
    completed: Mapping[SessionId, datetime],
    mastery: Mapping[ConceptId, Mastery] | None = None,
    formulas: Sequence[FormulaRecallState] | None = None,
    active_misconceptions: Mapping[ConceptId, MisconceptionEntry] | None = None,
    now: datetime | None = None,
) -> PictureRef | None:
    """Pick an earlier step via the unified 5-tier scheduler (misconception -> formula -> mastery -> shaky -> oldest)."""
    place = lesson_order.index(session_id)
    if place < FIRST_PLACE_WITH_WARMUP:
        return None
    picked = pick_unified_warmup(
        earlier_sessions=lesson_order[:place],
        lessons=lessons,
        progress=progress,
        completed=completed,
        mastery=mastery,
        formulas=formulas,
        active_misconceptions=active_misconceptions,
        now=now,
    )
    if picked is None:
        return None
    return PictureRef.model_validate({"session_id": picked[0], "step": picked[1]})
