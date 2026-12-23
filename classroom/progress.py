"""Grades what the page sends against the authored lesson and merges it with what is already saved."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime
from typing import Any, cast

from classroom.models import ProgressUpdate, StepAnswer, StepKey
from core.domain.scene_cards import Scene
from core.domain.steps import LessonStep, StepLesson
from core.scene.state import clean_controls
from persistence.classroom import LAST_STEP, SavedProgress, StepRecord

Settings = dict[str, float | bool | str]


@dataclass(frozen=True)
class MergedProgress:
    """The progress to save, and what happened for the first time in this save."""

    progress: SavedProgress
    newly_reached: list[LessonStep]
    newly_right: list[LessonStep]


def step_key(step: LessonStep) -> StepKey:
    """The text key a step has in saved answers and positions."""
    return cast(StepKey, str(step.step))


def legal_settings(scene: Scene, raw: Mapping[str, object] | None = None) -> Settings:
    """One legal value for every control in the picture, whatever the browser claimed."""
    return {name: value for name, value in clean_controls(scene, raw).items() if not isinstance(value, list)}


def right_choice(step: LessonStep) -> int:
    """Index of the one correct choice, in the authored order."""
    return next(i for i, choice in enumerate(step.question.choices) if choice.correct)


def is_right(step: LessonStep, record: StepRecord | None) -> bool:
    """Whether the learner has ever picked the correct choice on this step."""
    return record is not None and right_choice(step) in record.picks


def grade_step(step: LessonStep, record: StepRecord | None) -> StepAnswer | None:
    """Turn the saved picks into the answer the page shows. Once right, a step stays right."""
    if record is None:
        return None
    right = right_choice(step)
    if right in record.picks:
        return StepAnswer(choice=right, correct=True, tries=record.picks.index(right) + 1)
    last = record.picks[-1]
    if last >= len(step.question.choices):  # the lesson was rewritten since; let them answer it fresh
        return None
    return StepAnswer(choice=last, correct=False, tries=len(record.picks))


def _merge_pick(
    step: LessonStep,
    old: StepRecord | None,
    pick: int | None,
    *,
    is_here: bool,
    is_fresh: bool,
    now: datetime,
    elsewhere: datetime | None,
) -> StepRecord | None:
    """Add one pick to a step's record. A pick the lesson does not have is ignored.

    `shaky` marks a step worth revisiting: the first pick was wrong, or a later look at it went wrong.
    A later look is a fresh answer given after spending time in another lesson.
    """
    if pick is None or pick >= len(step.question.choices):
        return old
    right = right_choice(step)
    if old is None:
        return StepRecord(picks=[pick], seen_at=now, shaky=pick != right)
    came_back = is_fresh and elsewhere is not None and elsewhere > old.seen_at
    settled = right in old.picks or pick in old.picks
    return StepRecord(
        picks=old.picks if settled else [*old.picks, pick],
        seen_at=now if is_here or not settled else old.seen_at,
        shaky=(pick != right) if came_back else old.shaky,
    )


def merge_progress(
    lesson: StepLesson,
    before: SavedProgress | None,
    update: ProgressUpdate,
    *,
    now: datetime,
    finished: bool = False,
    elsewhere: datetime | None = None,
) -> MergedProgress:
    """Combine a save with what is stored. Whichever tab saves last, no answer and no step is ever lost.

    A `finished` lesson has been walked to its end, so nothing can move it back. `elsewhere` is when the
    learner was last active in any other lesson.
    """
    old_answers = before.answers if before else {}
    old_positions = before.positions if before else {}
    old_step: int = LAST_STEP if finished else before.step if before else 0
    answers: dict[str, StepRecord] = {}
    positions: dict[str, Settings] = {}
    for step in lesson.steps:
        key = step_key(step)
        is_fresh = update.is_lone_answer and key in update.answers
        record = _merge_pick(
            step,
            old_answers.get(key),
            update.answers.get(key),
            is_here=is_fresh or update.step == step.step,
            is_fresh=is_fresh,
            now=now,
            elsewhere=elsewhere,
        )
        if record is not None:
            answers[key] = record
        if key in update.positions or key in old_positions:
            settings = {**old_positions.get(key, {}), **update.positions.get(key, {})}
            positions[key] = legal_settings(step.scene, settings)
    claimed: int = update.step or max((int(key) for key in update.answers), default=1)
    furthest = max(claimed, old_step)
    return MergedProgress(
        progress=SavedProgress(
            session_id=lesson.session_id, step=furthest, answers=answers, positions=positions, updated_at=now
        ),
        newly_reached=[s for s in lesson.steps if old_step < s.step <= furthest],
        newly_right=[
            s
            for s in lesson.steps
            if is_right(s, answers.get(step_key(s))) and not is_right(s, old_answers.get(step_key(s)))
        ],
    )


def steps_done(lesson: StepLesson, progress: SavedProgress) -> list[int]:
    """Steps the learner has moved past or answered correctly."""
    return [s.step for s in lesson.steps if s.step < progress.step or is_right(s, progress.answers.get(step_key(s)))]


def shown_progress(lesson: StepLesson, progress: SavedProgress | None, *, finished: bool) -> dict[str, Any]:
    """The step, answers and picture positions as fields of a ClassroomView."""
    if progress is None:
        return {"step": LAST_STEP if finished else 1}
    graded = {step_key(s): grade_step(s, progress.answers.get(step_key(s))) for s in lesson.steps}
    return {
        "step": LAST_STEP if finished else progress.step,
        "answers": {key: answer for key, answer in graded.items() if answer is not None},
        "positions": {
            step_key(s): legal_settings(s.scene, progress.positions[step_key(s)])
            for s in lesson.steps
            if step_key(s) in progress.positions
        },
    }
