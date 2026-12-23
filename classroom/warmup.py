"""Chooses the one question from an earlier lesson that is shown at the end of this one."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from datetime import datetime

from classroom.models import PictureRef
from core.domain import SessionId
from core.lessons import LessonLibrary
from persistence.classroom import LAST_STEP, SavedProgress

FIRST_PLACE_WITH_WARMUP = 2  # counted from 0: the third lesson of the course


def pick_warmup(
    session_id: SessionId,
    *,
    lesson_order: Sequence[SessionId],
    lessons: LessonLibrary,
    progress: Mapping[SessionId, SavedProgress],
    completed: Mapping[SessionId, datetime],
) -> PictureRef | None:
    """Pick a step from an earlier lesson the learner finished or answered: shaky ones first, then longest unseen.

    The same saved progress always gives the same step, so reloading the page never changes the question.
    """
    place = lesson_order.index(session_id)
    if place < FIRST_PLACE_WITH_WARMUP:
        return None
    ranked: list[tuple[bool, datetime, int, int]] = []
    for at, earlier in enumerate(lesson_order[:place]):
        if earlier not in lessons:
            continue
        saved, finished_at = progress.get(earlier), completed.get(earlier)
        last_there = saved.updated_at if saved else finished_at
        if last_there is None or not (finished_at or (saved and saved.answers)):
            continue
        reached = LAST_STEP if finished_at or saved is None else saved.step
        for number in range(1, reached + 1):
            record = saved.answers.get(str(number)) if saved else None
            ranked.append((not (record and record.shaky), record.seen_at if record else last_there, at, number))
    if not ranked:
        return None
    _, _, at, number = min(ranked)
    return PictureRef.model_validate({"session_id": lesson_order[at], "step": number})
