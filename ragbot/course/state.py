"""The lesson state machine (SPEC 4.3): pure, deterministic transitions over a learner's course state.

No I/O, no clock, no randomness and no LLM decide anything here: the same inputs always give the same result, and
no input is ever changed (every model is frozen; a transition returns a new ``LearnerCourseState`` built with
``model_copy``). A transition records ``last_lesson_id``.

Statuses
  A concept step's status records progress: ``locked`` until reached, ``active`` once opened, ``interacted`` once
  the learner used its widget, ``completed`` once advanced past; ``needs_review`` marks a step a failed mastery test
  sends the learner back to. The lesson's ``active_step_id`` records focus (the step on the stage): any unlocked
  concept step, or the exam step once the exam is unlocked. Opening (``activate_step``) a step never changes its
  status. The exam step has no stored status; ``lesson_view`` derives it.

Transitions (each raises a ``LessonStateError`` instead of producing an inconsistent state)
  - ``start_lesson``: the first step active and visited, every other step and the exam locked, status
    ``in_progress`` (earlier attempts, scores and mastery are kept). It is idempotent: a lesson already started
    keeps all its progress (the call only records ``last_lesson_id`` and the repairs of ``lesson_progress``), so a
    client may call it before every turn.
  - ``activate_step``: focus on any unlocked concept step, or on the exam once it is unlocked. The lesson must
    have been started; a locked step is illegal.
  - ``record_interaction``: a widget interaction on an unlocked concept step: ``interaction_count += 1``, the step
    becomes ``interacted`` (a completed step stays completed). Focus does not move. The exam step takes none.
  - ``advance_step`` ("Next Concept ->"): completes the active concept step, whether or not the learner used its
    widget (``can_advance`` in ``lesson_view`` is advisory: SPEC rule 1 lets "Next" complete the active step), then
    focuses the next step, unlocking it when locked. After the final step it unlocks the exam and focuses it
    (``active_step_id`` becomes the exam step id), and an ``in_progress`` lesson becomes ``ready_for_exam``. While
    the lesson ``needs_remediation`` the next step is the next step still to review (in lesson order), and
    completing the last of them returns the lesson to ``ready_for_exam``. Advancing from the exam is illegal.
  - ``grade_assessment``: grades a submission against a generated test (see its docstring); no state involved.
  - ``apply_assessment_result``: records a graded attempt on an unlocked exam: ``attempts += 1``, ``last_score``,
    and ``best_score`` = the best score of every attempt. A pass makes the lesson ``passed`` and ``mastered``,
    completes every step and clears the remediation. A fail, any fail (SPEC 4.3 rule 4), makes it
    ``needs_remediation``: the result's remediation steps become ``needs_review`` (every other step is completed)
    and the remediation summary is kept. Mastery is never revoked: a failed retake of a passed lesson needs
    remediation like any failed test, but the lesson stays ``mastered`` with its ``best_score``, and the next pass
    makes it ``passed`` again. So "has the learner mastered this lesson" (the badge, unlocking the next lesson) is
    ``mastered``, never ``status == "passed"``.
  - ``remediate``: while the lesson ``needs_remediation``, focus on a step still to review (the first by default).
  - ``set_unlock_all_mode`` (v2 SPEC 6.3): Unlock All on or off. Progress is kept either way.

The journey (v2 SPEC 6.3)
  ``is_lesson_unlocked`` decides whether a learner may start a lesson, in this order: Unlock All opens every lesson;
  a lesson already started or mastered stays open; the first lesson of the first course is always open; any other
  lesson opens once every lesson it requires (``lesson_requirements``) is mastered: the lesson before it in its
  course (Lesson 1 -> N), every lesson of the course before its own for a course's first lesson (Course 1 -> N),
  and its own ``prerequisites``. ``course_journey`` reports the lock state of every course and lesson, the counts,
  and the lesson to take next.

Every transition and view reads the lesson through ``lesson_progress``, which repairs a stale or partial state
(the client keeps the state and posts it back; a migrated one may hold only a status) so a learner is never stuck.

Errors
  All are ``LessonStateError``, a ValueError: ``UnknownStepError`` when a step id is not one of the lesson's
  steps (the course API answers 422), ``IllegalTransitionError`` when the lesson or step does not allow the
  transition (409), ``AssessmentMismatchError`` when an assessment, submission or result belongs to another lesson
  or test (422). A lesson the catalog does not know is the catalog's KeyError (404), never raised here.
"""

from __future__ import annotations

import math
from collections.abc import Collection, Iterable, Mapping, Sequence

from ragbot.ai.schemas import CHOICE_KINDS, AssessmentQuestion, GeneratedAssessment
from ragbot.course.models import (
    DEFAULT_PASS_THRESHOLD,
    AssessmentAnswer,
    AssessmentResult,
    AssessmentSubmission,
    CourseJourneySummary,
    CourseSpec,
    CourseUnlockStatus,
    LearnerCourseState,
    LessonProgress,
    LessonSpec,
    LessonStatus,
    LessonUnlockStatus,
    LessonView,
    PrerequisiteDetour,
    QuestionResult,
    StepCheckStatus,
    StepProgress,
    StepStatus,
    WeakConceptReason,
    WeakConceptRecord,
    WidgetInteractionEvent,
)
from ragbot.course.spaced_review import has_warmup_bank

# A remediation line's action for a step whose experiment the learner is not offered (its widget stands in).
EXPLORE_AGAIN = "Explore the step's interactive visual and ask the tutor about it."
MIN_NUMERIC_TOLERANCE = 0.01  # the absolute band of a numeric answer (SPEC 4.3 rule 4), e.g. around an expected 0
_ADVANCE_READY: frozenset[StepStatus] = frozenset({"interacted", "completed"})
_CHECK_READY: frozenset[StepCheckStatus] = frozenset({"passed", "revealed"})
_PREDICT_CHECK_KINDS: frozenset[str] = frozenset({"predict_mcq", "predict_numeric"})
_NO_UNLOCK_INTERACTIONS: frozenset[str] = frozenset({"confusion_diagnosis", "warmup_submit", "detour_complete"})
_STRICT_CHECK_KINDS: frozenset[str] = frozenset(
    {"predict_mcq", "predict_numeric", "classify_sort", "statement_spot", "statement_fill", "concept_quiz"}
)
_CHECK_SUBMISSION_TYPES: frozenset[str] = frozenset(
    {
        "predict_answer",
        "classify_submit",
        "statement_spot",
        "statement_fill",
        "statement_what_if",
        "quiz_answer",
        "reveal_answer",
    }
)
# A lesson in one of these statuses has been through every concept step: its mastery test is unlocked.
_EXAM_UNLOCKED_STATUSES: frozenset[LessonStatus] = frozenset({"ready_for_exam", "passed", "needs_remediation"})
_LOCKED = StepProgress(status="locked")


class LessonStateError(ValueError):
    """A lesson transition that cannot be applied."""


class UnknownStepError(LessonStateError):
    """The step id is not one of the lesson's steps. A ValueError, not a KeyError: the lesson exists, the request
    names a step it does not have (a client error, HTTP 422), and the message reads as written."""


class IllegalTransitionError(LessonStateError):
    """The lesson or step is not in a state that allows the transition (HTTP 409)."""


class AssessmentMismatchError(LessonStateError):
    """An assessment, submission or result that belongs to another lesson or test (HTTP 422)."""


# ---------------------------------------------------------------------------------------------------------------
# Reading the state
# ---------------------------------------------------------------------------------------------------------------


def lesson_progress(state: LearnerCourseState, lesson: LessonSpec) -> LessonProgress:
    """The lesson's progress in ``state``, a fresh ``not_started`` one when it has none.

    It is normalized against the lesson, so a stale, partial or hand-edited state never breaks a transition or
    strands the learner: exactly one StepProgress per concept step, in lesson order (a missing step is locked, an
    unknown key dropped), and remediation steps the lesson has. A lesson not started has its exam locked and no
    focus. A started lesson has no dead end:
      - a status past the concept steps (``ready_for_exam``, ``passed``, ``needs_remediation``) means its exam is
        unlocked, and once the exam is unlocked no concept step is locked: a locked (or missing) step counts as
        completed, or as ``needs_review`` when the lesson needs remediation and flagged it;
      - before that, its first step is at least ``active``;
      - the focus is a concept step that is not locked, or the unlocked exam; anything else is no focus.
    """
    progress = state.lessons.get(lesson.id) or LessonProgress(lesson_id=lesson.id)
    started = progress.status != "not_started"
    exam_unlocked = started and (progress.exam_unlocked or progress.status in _EXAM_UNLOCKED_STATUSES)
    remediation = tuple(step_id for step_id in progress.remediation_step_ids if step_id in lesson.step_ids)
    steps: dict[str, StepProgress] = {}
    for index, step_id in enumerate(lesson.step_ids):
        step = progress.steps.get(step_id, _LOCKED)
        if started and step.status == "locked" and (exam_unlocked or index == 0):
            flagged = progress.status == "needs_remediation" and step_id in remediation
            status: StepStatus = ("needs_review" if flagged else "completed") if exam_unlocked else "active"
            step = step.model_copy(update={"status": status})
        steps[step_id] = step
    active = progress.active_step_id
    on_step = active is not None and active in steps and steps[active].status != "locked"
    if not started or not (on_step or (active == lesson.assessment.step_id and exam_unlocked)):
        active = None
    return progress.model_copy(
        update={
            "steps": steps,
            "active_step_id": active,
            "exam_unlocked": exam_unlocked,
            "remediation_step_ids": remediation,
        }
    )


def lesson_view(state: LearnerCourseState, lesson: LessonSpec) -> LessonView:
    """What the studio shows for the lesson (the SSE ``lesson_state`` frame, without ``state``).

    ``step_statuses`` lists every concept step, then the exam step: ``locked`` until the exam is unlocked, then
    ``completed`` once the lesson is passed, ``needs_review`` while it needs remediation, else ``active``.
    ``can_advance`` is True ONLY when the active step's check has been passed or revealed (or interacted for
    legacy steps without an explicit ``check_spec``). ``advance_step`` enforces this strictly.
    """
    progress = lesson_progress(state, lesson)
    statuses: dict[str, StepStatus] = {step_id: progress.steps[step_id].status for step_id in lesson.step_ids}
    statuses[lesson.assessment.step_id] = _exam_status(progress)
    active = progress.active_step_id
    step = lesson.step(active) if active in progress.steps else None
    active_prog = progress.steps[step.id] if step is not None else None
    can_advance = False
    if step is not None and active_prog is not None:
        if step.check_spec is not None:
            predict_attempted = (
                step.check_spec.kind in _PREDICT_CHECK_KINDS and active_prog.check_status == "attempted_wrong"
            )
            can_advance = active_prog.check_status in _CHECK_READY or predict_attempted
        else:
            can_advance = active_prog.check_status in _CHECK_READY or statuses[step.id] in _ADVANCE_READY
    warmup_pending = (
        lesson.order >= 2 and has_warmup_bank(lesson.course_slug) and progress.started and not progress.warmup_completed
    )
    scoped_detour = (
        state.active_detour
        if state.active_detour is not None
        and lesson.id in (state.active_detour.return_lesson_id, state.active_detour.prereq_lesson_id)
        else None
    )
    return LessonView(
        lesson_id=lesson.id,
        active_step_id=active,
        lesson_status=progress.status,
        step_statuses=statuses,
        can_advance=can_advance,
        exam_unlocked=progress.exam_unlocked,
        next_step_id=_next_step_id(progress, lesson),
        guided_experiment=step.guided_experiment if step is not None else None,
        key_takeaway=step.key_takeaway if step is not None else None,
        active_step_check_status=active_prog.check_status if active_prog is not None else "pending",
        warmup_pending=warmup_pending,
        active_detour=scoped_detour,
        world_context=state.world_context,
    )


def pending_review_step_ids(state: LearnerCourseState, lesson: LessonSpec) -> tuple[str, ...]:
    """The steps a failed mastery test flagged that the learner has not completed again, in lesson order."""
    return _pending_review(lesson_progress(state, lesson), lesson)


# ---------------------------------------------------------------------------------------------------------------
# Transitions
# ---------------------------------------------------------------------------------------------------------------


def start_lesson(state: LearnerCourseState, lesson: LessonSpec) -> LearnerCourseState:
    """Start the lesson: its first step active and visited, every other step and the exam locked, status
    ``in_progress``; earlier attempts, scores and mastery are kept. Idempotent: a lesson already started keeps all
    its progress (as ``lesson_progress`` repairs it)."""
    progress = lesson_progress(state, lesson)
    if progress.status != "not_started":
        return _put(state, progress)
    first = lesson.step_ids[0]
    steps = {
        step_id: StepProgress(status="active", visited=True) if step_id == first else _LOCKED
        for step_id in lesson.step_ids
    }
    started = {
        "status": "in_progress",
        "steps": steps,
        "active_step_id": first,
        "remediation_step_ids": (),
        "remediation_summary": "",
    }
    return _put(state, progress.model_copy(update=started))


def activate_step(state: LearnerCourseState, lesson: LessonSpec, step_id: str) -> LearnerCourseState:
    """Focus on an unlocked concept step (marking it visited), or on the exam step once it is unlocked."""
    exam_id = lesson.assessment.step_id
    _check_step(lesson, step_id, exam_allowed=True)
    progress = _started(state, lesson)
    if step_id == exam_id:
        if not progress.exam_unlocked:
            raise IllegalTransitionError(f"lesson {lesson.id}: the mastery test unlocks after the final concept step")
        return _put(state, progress.model_copy(update={"active_step_id": exam_id}))
    current = progress.steps[step_id]
    if current.status == "locked":
        raise IllegalTransitionError(f"lesson {lesson.id}: step {step_id} is locked")
    steps = {**progress.steps, step_id: current.model_copy(update={"visited": True})}
    return _put(state, progress.model_copy(update={"steps": steps, "active_step_id": step_id}))


def _is_explicit_correctness(event: WidgetInteractionEvent) -> bool | None:
    """Extract deterministic pass/fail outcome from a widget event, or None if not an answer check."""
    outputs = event.outputs
    inputs = event.inputs
    if "is_correct" in outputs and outputs["is_correct"] is not None:
        return bool(float(outputs["is_correct"]) >= 0.5) if isinstance(outputs["is_correct"], int | float) else None
    if "passed" in outputs and outputs["passed"] is not None:
        return bool(float(outputs["passed"]) >= 0.5) if isinstance(outputs["passed"], int | float) else None
    if outputs.get("result") in ("right", "missed"):
        return outputs.get("result") == "right"
    if isinstance(inputs.get("correct"), bool):
        return bool(inputs["correct"])
    if isinstance(inputs.get("is_correct"), bool):
        return bool(inputs["is_correct"])
    return None


def _add_weak_concept(
    state: LearnerCourseState,
    *,
    concept_id: str,
    lesson_id: str,
    step_id: str,
    reason: WeakConceptReason,
    lesson_order: int,
) -> dict[str, WeakConceptRecord]:
    weak = dict(state.weak_concepts)
    prev = weak.get(concept_id)
    times = (prev.times_missed + 1) if prev is not None else 1
    weak[concept_id] = WeakConceptRecord(
        concept_id=concept_id,
        lesson_id=lesson_id,
        step_id=step_id,
        reason=reason,
        times_missed=times,
        next_review_lesson_order=max(lesson_order + 1, 2),
    )
    return weak


def record_step_check(
    state: LearnerCourseState,
    lesson: LessonSpec,
    step_id: str,
    *,
    passed: bool,
    revealed: bool = False,
    misconception_tag: str = "",
    allow_wrong_advance: bool = False,
) -> LearnerCourseState:
    """Record a learner's check attempt or 'Show me the answer' reveal on an unlocked concept step."""
    _check_step(lesson, step_id, exam_allowed=False)
    progress = _started(state, lesson)
    current = progress.steps[step_id]
    if current.status == "locked":
        raise IllegalTransitionError(f"lesson {lesson.id}: step {step_id} is locked")
    check_status: StepCheckStatus
    if revealed:
        check_status = "revealed"
        status: StepStatus = "completed" if current.status == "completed" else "interacted"
    elif passed:
        check_status = "passed"
        status = "completed" if current.status == "completed" else "interacted"
    else:
        check_status = "attempted_wrong" if current.check_status not in _CHECK_READY else current.check_status
        status = (
            ("completed" if current.status == "completed" else "interacted") if allow_wrong_advance else current.status
        )
    tags = current.misconception_tags
    clean_tag = misconception_tag.strip()
    if clean_tag and clean_tag not in tags:
        tags = (*tags, clean_tag)
    updated_step = current.model_copy(
        update={
            "status": status,
            "interaction_count": current.interaction_count + 1,
            "visited": True,
            "check_status": check_status,
            "attempt_count": current.attempt_count + (0 if revealed else 1),
            "revealed_answer": current.revealed_answer or revealed,
            "misconception_tags": tags,
        }
    )
    weak = dict(state.weak_concepts)
    if revealed or not passed:
        weak = _add_weak_concept(
            state,
            concept_id=step_id,
            lesson_id=lesson.id,
            step_id=step_id,
            reason="revealed" if revealed else "wrong_check",
            lesson_order=lesson.order,
        )
    next_state = state.model_copy(update={"weak_concepts": weak})
    return _put(next_state, progress.model_copy(update={"steps": {**progress.steps, step_id: updated_step}}))


def complete_warmup(
    state: LearnerCourseState,
    lesson: LessonSpec,
    *,
    missed_concept_ids: Sequence[str] = (),
) -> LearnerCourseState:
    """Mark Lesson 2+ spaced warm-up completed and re-queue any missed warm-up concepts."""
    progress = _started(state, lesson)
    weak = dict(state.weak_concepts)
    for concept_id in missed_concept_ids:
        clean = concept_id.strip()
        if not clean:
            continue
        prev = weak.get(clean)
        if prev is not None:
            weak[clean] = prev.model_copy(
                update={"times_missed": prev.times_missed + 1, "next_review_lesson_order": lesson.order + 1}
            )
        else:
            weak[clean] = WeakConceptRecord(
                concept_id=clean,
                lesson_id=lesson.id,
                step_id=clean if "--s" in clean else lesson.step_ids[0],
                reason="wrong_check",
                times_missed=1,
                next_review_lesson_order=lesson.order + 1,
            )
    updated_state = state.model_copy(update={"weak_concepts": weak})
    return _put(updated_state, progress.model_copy(update={"warmup_completed": True}))


def record_seen_questions(
    state: LearnerCourseState,
    lesson: LessonSpec,
    question_ids: Sequence[str],
) -> LearnerCourseState:
    """Record question IDs issued on a Mastery Test so retakes serve unseen questions."""
    progress = lesson_progress(state, lesson)
    merged = tuple(dict.fromkeys((*progress.seen_question_ids, *(qid for qid in question_ids if qid))))
    if merged == progress.seen_question_ids:
        return state
    return _put(state, progress.model_copy(update={"seen_question_ids": merged}))


def start_detour(
    state: LearnerCourseState,
    *,
    prereq_lesson_id: str,
    prereq_step_id: str,
    return_lesson_id: str,
    return_step_id: str,
    reason: str = "",
) -> LearnerCourseState:
    """Start a diagnostic prerequisite detour back to an earlier step."""
    detour = PrerequisiteDetour(
        prereq_lesson_id=prereq_lesson_id,
        prereq_step_id=prereq_step_id,
        return_lesson_id=return_lesson_id,
        return_step_id=return_step_id,
        reason=reason,
        completed=False,
    )
    return state.model_copy(update={"active_detour": detour})


def complete_detour(state: LearnerCourseState) -> LearnerCourseState:
    """Finish an active prerequisite detour and return to the original step."""
    return state if state.active_detour is None else state.model_copy(update={"active_detour": None})


def set_world_context(state: LearnerCourseState, world_context: str) -> LearnerCourseState:
    """Store the learner's chosen everyday example domain (e.g. 'coffee shop')."""
    cleaned = " ".join(world_context.split())[:64]
    return state if state.world_context == cleaned else state.model_copy(update={"world_context": cleaned})


def record_interaction(
    state: LearnerCourseState,
    lesson: LessonSpec,
    step_id: str,
    event: WidgetInteractionEvent | None = None,
) -> LearnerCourseState:
    """Record a widget interaction on an unlocked concept step without bypassing strict step checks."""
    _check_step(lesson, step_id, exam_allowed=True)
    if step_id == lesson.assessment.step_id:
        raise IllegalTransitionError(f"lesson {lesson.id}: the mastery test has no widget interactions")
    progress = _started(state, lesson)
    current = progress.steps[step_id]
    if current.status == "locked":
        raise IllegalTransitionError(f"lesson {lesson.id}: step {step_id} is locked")
    step_spec = lesson.step(step_id)
    if event is not None:
        if event.interaction_type == "reveal_answer":
            tag = str(event.inputs.get("misconception_tag", "") or "")
            return record_step_check(state, lesson, step_id, passed=False, revealed=True, misconception_tag=tag)
        if event.interaction_type == "warmup_submit":
            raw_missed = str(event.inputs.get("weak_concept_ids") or event.inputs.get("missed_concepts") or "")
            missed = [item.strip() for item in raw_missed.split(",") if item.strip()]
            return complete_warmup(state, lesson, missed_concept_ids=missed)
        if event.interaction_type == "detour_complete":
            return complete_detour(state)
        if event.interaction_type in _NO_UNLOCK_INTERACTIONS:
            updated = current.model_copy(update={"interaction_count": current.interaction_count + 1, "visited": True})
            return _put(state, progress.model_copy(update={"steps": {**progress.steps, step_id: updated}}))
        verdict = _is_explicit_correctness(event)
        if event.interaction_type in _CHECK_SUBMISSION_TYPES or (
            event.interaction_type == "bridge_stage_click" and verdict is not None
        ):
            tag = str(event.inputs.get("misconception_tag", "") or "")
            if verdict is False:
                return record_step_check(
                    state,
                    lesson,
                    step_id,
                    passed=False,
                    revealed=False,
                    misconception_tag=tag,
                    allow_wrong_advance=event.interaction_type == "predict_answer",
                )
            if verdict is True or event.interaction_type == "statement_what_if":
                return record_step_check(state, lesson, step_id, passed=True, revealed=False, misconception_tag=tag)
            # Legacy quiz_answer without explicit verdict still counts as attempted/passed when unambiguous
            return record_step_check(state, lesson, step_id, passed=True, revealed=False, misconception_tag=tag)
        if step_spec.check_spec is not None and step_spec.check_spec.kind in _STRICT_CHECK_KINDS:
            # Passive control exploration (slider/stage) does not satisfy a predict/sort/spot/fill check.
            updated = current.model_copy(update={"interaction_count": current.interaction_count + 1, "visited": True})
            return _put(state, progress.model_copy(update={"steps": {**progress.steps, step_id: updated}}))
    status: StepStatus = "completed" if current.status == "completed" else "interacted"
    check_status: StepCheckStatus = "passed" if current.check_status not in _CHECK_READY else current.check_status
    updated = current.model_copy(
        update={
            "status": status,
            "interaction_count": current.interaction_count + 1,
            "visited": True,
            "check_status": check_status,
        }
    )
    return _put(state, progress.model_copy(update={"steps": {**progress.steps, step_id: updated}}))


def advance_step(state: LearnerCourseState, lesson: LessonSpec) -> LearnerCourseState:
    """Complete the active concept step after verifying its check was passed or revealed."""
    progress = _started(state, lesson)
    active = progress.active_step_id
    if active is None or active not in progress.steps:
        raise IllegalTransitionError(f"lesson {lesson.id}: no concept step is active to advance from")
    view = lesson_view(state, lesson)
    if not view.can_advance:
        raise IllegalTransitionError(
            f"lesson {lesson.id}: complete step {active}'s activity (or choose 'Show me the answer') before advancing"
        )
    target = _next_step_id(progress, lesson)
    steps = dict(progress.steps)
    steps[active] = steps[active].model_copy(update={"status": "completed", "visited": True})
    exam_id = lesson.assessment.step_id
    if target is None or target == exam_id:
        update: dict[str, object] = {"steps": steps, "active_step_id": exam_id, "exam_unlocked": True}
        if progress.status in ("in_progress", "needs_remediation"):
            update.update(status="ready_for_exam", remediation_step_ids=(), remediation_summary="")
        return _put(state, progress.model_copy(update=update))
    following = steps[target]
    status: StepStatus = "active" if following.status == "locked" else following.status
    steps[target] = following.model_copy(update={"status": status, "visited": True})
    return _put(state, progress.model_copy(update={"steps": steps, "active_step_id": target}))


def remediate(state: LearnerCourseState, lesson: LessonSpec, step_id: str | None = None) -> LearnerCourseState:
    """Focus on a step a failed mastery test flagged and the learner has not completed again: ``step_id``, or the
    first of them in lesson order. Its status stays ``needs_review`` until the learner advances past it."""
    if step_id is not None:
        _check_step(lesson, step_id, exam_allowed=True)
    progress = _started(state, lesson)
    if progress.status != "needs_remediation":
        raise IllegalTransitionError(f"lesson {lesson.id} has nothing to remediate (status {progress.status})")
    pending = _pending_review(progress, lesson)
    if not pending:
        raise IllegalTransitionError(f"lesson {lesson.id}: every flagged step has been reviewed")
    chosen = pending[0] if step_id is None else step_id
    if chosen not in pending:
        raise IllegalTransitionError(f"lesson {lesson.id}: step {chosen} is not waiting for review")
    steps = {**progress.steps, chosen: progress.steps[chosen].model_copy(update={"visited": True})}
    return _put(state, progress.model_copy(update={"steps": steps, "active_step_id": chosen}))


# ---------------------------------------------------------------------------------------------------------------
# Mastery test
# ---------------------------------------------------------------------------------------------------------------


def grade_assessment(
    lesson: LessonSpec,
    assessment: GeneratedAssessment,
    submission: AssessmentSubmission,
    *,
    hidden_experiments: Collection[str] = (),
) -> AssessmentResult:
    """Grade a submission, exactly and deterministically (SPEC 4.3 rule 4).

    - mcq and case_mcq: correct when the selected option id equals ``correct_option_id``.
    - numeric: correct when ``abs(submitted - expected) <= max(abs(expected) * tolerance_pct / 100, 0.01)``; a
      difference within float rounding of that band counts as on it. A negative or non-finite tolerance is 0.
    - A question without an answer (or without its answer key) is wrong; an answer to a question the test does not
      have is ignored; a question answered twice counts its first answer.
    - ``score = correct / total`` (0.0 for an empty test), ``passed = score >= pass_threshold`` (compared as
      ``correct >= pass_threshold * total`` with a 1e-9 allowance for float rounding): the test's threshold when it
      is a share in (0, 1], else the lesson blueprint's (0.75 by default).
    - A failed test names the steps to review: the missed questions' ``remediation_step_id`` (a step of the
      lesson), deduplicated, in lesson order, or every step when no missed question names one, with a summary
      (``remediation_summary``; ``hidden_experiments`` are the steps whose experiment the learner is not offered).

    Raises AssessmentMismatchError when the test or submission belongs to another lesson or test.
    """
    if assessment.lesson_id != lesson.id or submission.lesson_id != lesson.id:
        raise AssessmentMismatchError(
            f"lesson {lesson.id}: the test is for {assessment.lesson_id!r}, the answers for {submission.lesson_id!r}"
        )
    if assessment.assessment_id and submission.assessment_id != assessment.assessment_id:
        raise AssessmentMismatchError(
            f"the answers are for test {submission.assessment_id!r}, not {assessment.assessment_id!r}"
        )
    threshold = _threshold(assessment.pass_threshold, lesson.assessment.pass_threshold)
    answers: dict[str, AssessmentAnswer] = {}
    for answer in submission.answers:
        answers.setdefault(answer.question_id, answer)
    results = tuple(_grade_question(lesson, question, answers.get(question.id)) for question in assessment.questions)
    total = len(results)
    correct = sum(result.correct for result in results)
    score = correct / total if total else 0.0
    passed = total > 0 and correct >= threshold * total - 1e-9
    remediation: tuple[str, ...] = ()
    summary = ""
    if not passed:
        missed = [result for result in results if not result.correct]
        remediation = _ordered_steps(lesson, (result.remediation_step_id for result in missed)) or lesson.step_ids
        topics = _missed_topics(assessment.questions, missed)
        summary = remediation_summary(
            lesson,
            remediation,
            correct=correct,
            total=total,
            threshold=threshold,
            topics=topics,
            hidden_experiments=hidden_experiments,
        )
    return AssessmentResult(
        assessment_id=assessment.assessment_id or submission.assessment_id,
        lesson_id=lesson.id,
        score=score,
        passed=passed,
        correct_count=correct,
        total_count=total,
        pass_threshold=threshold,
        question_results=results,
        remediation_step_ids=remediation,
        remediation_summary=summary,
    )


def apply_assessment_result(
    state: LearnerCourseState, lesson: LessonSpec, result: AssessmentResult
) -> LearnerCourseState:
    """Record a graded attempt (see the module docstring). The exam must be unlocked."""
    if result.lesson_id != lesson.id:
        raise AssessmentMismatchError(f"lesson {lesson.id}: the result is for lesson {result.lesson_id!r}")
    progress = _started(state, lesson)
    if not progress.exam_unlocked:
        raise IllegalTransitionError(f"lesson {lesson.id}: the mastery test unlocks after the final concept step")
    seen = tuple(
        dict.fromkeys(
            (
                *progress.seen_question_ids,
                *(qr.question_id for qr in result.question_results if qr.question_id),
            )
        )
    )
    update: dict[str, object] = {
        "attempts": progress.attempts + 1,
        "last_score": result.score,
        "best_score": max(progress.best_score, result.score),
        "seen_question_ids": seen,
    }
    if result.passed:
        steps = {step_id: _completed(progress.steps[step_id]) for step_id in lesson.step_ids}
        update.update(status="passed", mastered=True, steps=steps, remediation_step_ids=(), remediation_summary="")
        return _put(state, progress.model_copy(update=update))
    # every fail, a mastered lesson's too; ``mastered`` and ``best_score`` stay, flagged steps require re-check
    flagged = _ordered_steps(lesson, result.remediation_step_ids) or lesson.step_ids
    steps = {
        step_id: progress.steps[step_id].model_copy(update={"status": "needs_review", "check_status": "pending"})
        if step_id in flagged
        else _completed(progress.steps[step_id])
        for step_id in lesson.step_ids
    }
    summary = result.remediation_summary or remediation_summary(
        lesson,
        flagged,
        correct=result.correct_count,
        total=result.total_count,
        threshold=result.pass_threshold,
    )
    update.update(status="needs_remediation", steps=steps, remediation_step_ids=flagged, remediation_summary=summary)
    weak = dict(state.weak_concepts)
    for sid in flagged:
        weak = _add_weak_concept(
            state.model_copy(update={"weak_concepts": weak}),
            concept_id=sid,
            lesson_id=lesson.id,
            step_id=sid,
            reason="failed_exam",
            lesson_order=lesson.order,
        )
    return _put(state.model_copy(update={"weak_concepts": weak}), progress.model_copy(update=update))


_LESSON_PROGRESS_ORDER = {
    name: rank
    for rank, name in enumerate(("not_started", "in_progress", "needs_remediation", "ready_for_exam", "passed"))
}
_STEP_PROGRESS_ORDER = {
    name: rank for rank, name in enumerate(("locked", "active", "needs_review", "interacted", "completed"))
}


def merge_progress(
    stored: LearnerCourseState,
    incoming: LearnerCourseState,
    *,
    trust_attempt_times: bool = True,
    clear_detour: bool = False,
) -> LearnerCourseState:
    """Merge two snapshots. Only a server-authored snapshot may advance the clock used to order grades."""
    if (
        not incoming.lessons
        and incoming.last_lesson_id is None
        and not incoming.unlock_all_mode
        and not incoming.world_context
        and not incoming.weak_concepts
        and incoming.active_detour is None
        and not clear_detour
    ):
        return stored
    if trust_attempt_times and stored == incoming and not clear_detour:
        return incoming
    lessons = dict(stored.lessons)
    for lesson_id, next_lesson in incoming.lessons.items():
        current = lessons.get(lesson_id)
        if current is None:
            lessons[lesson_id] = (
                next_lesson if trust_attempt_times else next_lesson.model_copy(update={"last_attempt_at": None})
            )
        else:
            lessons[lesson_id] = _merge_lesson(current, next_lesson, trust_attempt_times)
    merged_weak = dict(stored.weak_concepts)
    for cid, rec in incoming.weak_concepts.items():
        prev = merged_weak.get(cid)
        if prev is None or rec.times_missed >= prev.times_missed:
            merged_weak[cid] = rec
    if clear_detour:
        merged_detour = None
    elif incoming.active_detour is not None:
        merged_detour = None if incoming.active_detour.completed else incoming.active_detour
    else:
        merged_detour = stored.active_detour
    return incoming.model_copy(
        update={
            "lessons": lessons,
            "last_lesson_id": incoming.last_lesson_id or stored.last_lesson_id,
            "schema_version": max(stored.schema_version, incoming.schema_version),
            "world_context": incoming.world_context or stored.world_context,
            "weak_concepts": merged_weak,
            "active_detour": merged_detour,
        }
    )


def _merge_lesson(stored: LessonProgress, incoming: LessonProgress, trust_attempt_times: bool) -> LessonProgress:
    stored_at, claimed_at = stored.last_attempt_at, incoming.last_attempt_at
    incoming_at = claimed_at if trust_attempt_times else None
    newer_grade = incoming_at is not None and (stored_at is None or incoming_at > stored_at)
    older_grade = stored_at is not None and claimed_at != stored_at and not newer_grade
    legacy_newer = (
        stored_at is None and incoming_at is None and (incoming.attempts > stored.attempts or stored.last_score is None)
    )
    score_source = incoming if newer_grade or (legacy_newer and incoming.last_score is not None) else stored
    stored_ahead = (
        older_grade
        or stored.attempts > incoming.attempts
        or _LESSON_PROGRESS_ORDER[stored.status] > _LESSON_PROGRESS_ORDER[incoming.status]
    )
    progress = incoming if newer_grade or not stored_ahead else stored
    if not progress.started:
        progress = stored if stored.started else incoming
    steps = dict(stored.steps)
    for step_id, next_step in incoming.steps.items():
        current = steps.get(step_id)
        if current is None:
            steps[step_id] = next_step
            continue
        if newer_grade or (
            not older_grade and _STEP_PROGRESS_ORDER[next_step.status] >= _STEP_PROGRESS_ORDER[current.status]
        ):
            step = next_step
        else:
            step = current
        merged_tags = tuple(dict.fromkeys((*current.misconception_tags, *next_step.misconception_tags)))
        steps[step_id] = step.model_copy(
            update={
                "interaction_count": max(current.interaction_count, next_step.interaction_count),
                "visited": current.visited or next_step.visited,
                "attempt_count": max(current.attempt_count, next_step.attempt_count),
                "revealed_answer": current.revealed_answer or next_step.revealed_answer,
                "misconception_tags": merged_tags,
            }
        )
    finished = stored.finished or incoming.finished
    seen_q = tuple(dict.fromkeys((*stored.seen_question_ids, *incoming.seen_question_ids)))
    return progress.model_copy(
        update={
            "steps": steps,
            "exam_unlocked": (stored.exam_unlocked or incoming.exam_unlocked or (finished and not progress.finished)),
            "mastered": stored.mastered or incoming.mastered,
            "attempts": max(stored.attempts, incoming.attempts),
            "best_score": max(stored.best_score, incoming.best_score),
            "last_score": score_source.last_score,
            "last_attempt_at": incoming_at if newer_grade else stored_at,
            "warmup_completed": stored.warmup_completed or incoming.warmup_completed,
            "seen_question_ids": seen_q,
        }
    )


def remediation_summary(
    lesson: LessonSpec,
    step_ids: Iterable[str],
    *,
    correct: int,
    total: int,
    threshold: float,
    topics: Mapping[str, Sequence[str]] | None = None,
    hidden_experiments: Collection[str] = (),
) -> str:
    """The remediation plan for a failed test: the score, then one line per step to review, "Step N: <title>",
    with the topics missed there (when known) and the experiment to redo (for a step in ``hidden_experiments``,
    whose experiment the learner is not offered, its visual to explore), then the retake."""
    score = correct / total if total else 0.0
    lines = [
        f"You answered {correct} of {total} questions correctly ({score:.0%}); {threshold:.0%} is needed to pass. "
        "Review these concepts, then retake the Mastery Test:"
    ]
    wanted = set(step_ids)
    for step in lesson.steps:
        if step.id not in wanted:
            continue
        missed = (topics or {}).get(step.id) or ()
        about = f" (missed: {', '.join(missed)})" if missed else ""
        redo = EXPLORE_AGAIN if step.id in hidden_experiments else f"Try it again: {_sentence(step.guided_experiment)}"
        lines.append(f"Step {step.order}: {step.title}{about} — {redo}")
    return "\n".join(lines)


# -----------------------------------------------------------------------------------------------------------------
# The course journey (v2 SPEC 6.3): Course 1 -> N and Lesson 1 -> N, or every lesson with Unlock All
# -----------------------------------------------------------------------------------------------------------------


def set_unlock_all_mode(state: LearnerCourseState, enabled: bool) -> LearnerCourseState:
    """The state with Unlock All on (every lesson open) or off (the sequential order). Progress is kept."""
    return state if state.unlock_all_mode is enabled else state.model_copy(update={"unlock_all_mode": enabled})


def lesson_requirements(lesson: LessonSpec, courses: Sequence[CourseSpec]) -> tuple[str, ...]:
    """The ids of the lessons to master before ``lesson``, in order, without repeats: the lesson before it in its
    course, or for a course's first lesson every lesson of the course before it in ``courses``; then the lesson's
    own ``prerequisites``. A lesson in none of ``courses`` requires its prerequisites only."""
    implicit: tuple[str, ...] = ()
    for index, course in enumerate(courses):
        ordered = [item.id for item in _ordered_lessons(course)]
        if lesson.id in ordered:
            position = ordered.index(lesson.id)
            if position > 0:
                implicit = (ordered[position - 1],)
            elif index > 0:
                implicit = tuple(item.id for item in _ordered_lessons(courses[index - 1]))
            break
    return tuple(dict.fromkeys((*implicit, *lesson.prerequisites)))


def is_lesson_unlocked(
    state: LearnerCourseState, lesson: LessonSpec, courses: Sequence[CourseSpec]
) -> tuple[bool, str | None]:
    """Whether the learner may start ``lesson`` and, when not, why (module docstring): ``(True, None)`` or
    ``(False, "Pass '<title>' (>= 75%) or enable Unlock All to start this lesson.")``, naming the first required
    lesson still to master and its pass mark."""
    if state.unlock_all_mode:
        return True, None
    progress = state.lessons.get(lesson.id)
    if progress is not None and (progress.status != "not_started" or progress.mastered):
        return True, None
    first = next((_ordered_lessons(course)[0] for course in courses if course.lessons), None)
    if first is not None and first.id == lesson.id:
        return True, None
    missing = [required for required in lesson_requirements(lesson, courses) if not _mastered(state, required)]
    if not missing:
        return True, None
    blocker = next((item for course in courses for item in course.lessons if item.id == missing[0]), None)
    title = blocker.title if blocker is not None else missing[0]
    threshold = blocker.assessment.pass_threshold if blocker is not None else DEFAULT_PASS_THRESHOLD
    return False, f"Pass '{title}' (>= {threshold:.0%}) or enable Unlock All to start this lesson."


def course_journey(state: LearnerCourseState, courses: Sequence[CourseSpec]) -> CourseJourneySummary:
    """Every course of ``courses`` in order with the lock state of each lesson, the counts, and the recommended
    lesson: the last lesson the learner opened while it is open and not mastered, else the first open lesson not
    mastered yet (None once every lesson is mastered)."""
    summaries: list[CourseUnlockStatus] = []
    for index, course in enumerate(courses):
        lessons = tuple(_lesson_status(state, lesson, course, courses) for lesson in _ordered_lessons(course))
        mastered = sum(item.mastered for item in lessons)
        unlocked = any(item.unlocked for item in lessons)
        previous = courses[index - 1] if index > 0 else None  # the first course always has a lesson open
        summaries.append(
            CourseUnlockStatus(
                slug=course.slug,
                code=course.code,
                title=course.title,
                order=index + 1,
                unlocked=unlocked,
                completed=bool(lessons) and mastered == len(lessons),
                mastered_lessons=mastered,
                total_lessons=len(lessons),
                next_lesson_id=next((item.lesson_id for item in lessons if item.unlocked and not item.mastered), None),
                lock_reason=None
                if unlocked or previous is None
                else f"Complete '{previous.title}' or enable Unlock All to start this course.",
                lessons=lessons,
            )
        )
    open_lessons = [item for summary in summaries for item in summary.lessons if item.unlocked and not item.mastered]
    resumed = next((item.lesson_id for item in open_lessons if item.lesson_id == state.last_lesson_id), None)
    completed = sum(summary.completed for summary in summaries)
    return CourseJourneySummary(
        learner_id=state.learner_id,
        unlock_all_mode=state.unlock_all_mode,
        mastered_lessons=sum(summary.mastered_lessons for summary in summaries),
        total_lessons=sum(summary.total_lessons for summary in summaries),
        completed_courses=completed,
        total_courses=len(summaries),
        recommended_lesson_id=resumed or (open_lessons[0].lesson_id if open_lessons else None),
        all_courses_completed=bool(summaries) and completed == len(summaries),
        courses=tuple(summaries),
    )


def _lesson_status(
    state: LearnerCourseState, lesson: LessonSpec, course: CourseSpec, courses: Sequence[CourseSpec]
) -> LessonUnlockStatus:
    unlocked, reason = is_lesson_unlocked(state, lesson, courses)
    progress = state.lessons.get(lesson.id)
    return LessonUnlockStatus(
        lesson_id=lesson.id,
        course_slug=course.slug,
        order=lesson.order,
        unlocked=unlocked,
        mastered=progress is not None and progress.mastered,
        status=progress.status if progress is not None else "not_started",
        lock_reason=reason,
    )


def _ordered_lessons(course: CourseSpec) -> tuple[LessonSpec, ...]:
    return tuple(sorted(course.lessons, key=lambda lesson: lesson.order))


def _mastered(state: LearnerCourseState, lesson_id: str) -> bool:
    progress = state.lessons.get(lesson_id)
    return progress is not None and progress.mastered


def _sentence(text: str) -> str:
    text = text.strip()
    return text if text.endswith((".", "!", "?")) else f"{text}."


# ---------------------------------------------------------------------------------------------------------------
# Internals
# ---------------------------------------------------------------------------------------------------------------


def _put(state: LearnerCourseState, progress: LessonProgress) -> LearnerCourseState:
    lessons = {**state.lessons, progress.lesson_id: progress}
    return state.model_copy(update={"lessons": lessons, "last_lesson_id": progress.lesson_id})


def _check_step(lesson: LessonSpec, step_id: str, *, exam_allowed: bool) -> None:
    if step_id in lesson.step_ids or (exam_allowed and step_id == lesson.assessment.step_id):
        return
    raise UnknownStepError(f"lesson {lesson.id} has no step {step_id!r}")


def _started(state: LearnerCourseState, lesson: LessonSpec) -> LessonProgress:
    progress = lesson_progress(state, lesson)
    if progress.status == "not_started":
        raise IllegalTransitionError(f"lesson {lesson.id} has not been started")
    return progress


def _completed(step: StepProgress) -> StepProgress:
    return step if step.status == "completed" else step.model_copy(update={"status": "completed"})


def _pending_review(progress: LessonProgress, lesson: LessonSpec) -> tuple[str, ...]:
    flagged = set(progress.remediation_step_ids)
    flagged.update(step_id for step_id, step in progress.steps.items() if step.status == "needs_review")
    return tuple(
        step_id for step_id in lesson.step_ids if step_id in flagged and progress.steps[step_id].status != "completed"
    )


def _next_step_id(progress: LessonProgress, lesson: LessonSpec) -> str | None:
    exam_id = lesson.assessment.step_id
    active = progress.active_step_id
    if progress.status == "not_started" or active is None:
        return lesson.step_ids[0]
    if active == exam_id:
        return None
    if progress.status == "needs_remediation":
        pending = [step_id for step_id in _pending_review(progress, lesson) if step_id != active]
        return pending[0] if pending else exam_id
    index = lesson.step_ids.index(active)
    return lesson.step_ids[index + 1] if index + 1 < len(lesson.step_ids) else exam_id


def _exam_status(progress: LessonProgress) -> StepStatus:
    if not progress.exam_unlocked:
        return "locked"
    if progress.status == "passed":
        return "completed"
    if progress.status == "needs_remediation":
        return "needs_review"
    return "active"


def _ordered_steps(lesson: LessonSpec, step_ids: Iterable[str | None]) -> tuple[str, ...]:
    """The lesson's steps among ``step_ids``, once each, in lesson order."""
    wanted = {step_id for step_id in step_ids if step_id}
    return tuple(step_id for step_id in lesson.step_ids if step_id in wanted)


def _threshold(value: float, fallback: float) -> float:
    return value if math.isfinite(value) and 0.0 < value <= 1.0 else fallback


def _grade_question(
    lesson: LessonSpec, question: AssessmentQuestion, answer: AssessmentAnswer | None
) -> QuestionResult:
    selected = answer.selected_option_id if answer is not None else None
    value = answer.numeric_value if answer is not None else None
    choice = question.kind in CHOICE_KINDS
    if choice:
        correct = selected is not None and selected == question.correct_option_id
    else:
        correct = value is not None and question.expected_numeric is not None
        correct = correct and _within(value, question.expected_numeric, question.tolerance_pct)
    step_id = question.remediation_step_id if question.remediation_step_id in lesson.step_ids else None
    return QuestionResult(
        question_id=question.id,
        correct=correct,
        selected_option_id=selected,
        numeric_value=value,
        correct_option_id=question.correct_option_id if choice else None,
        expected_numeric=None if choice else question.expected_numeric,
        explanation=question.explanation,
        remediation_step_id=step_id,
    )


def _within(value: float | None, expected: float | None, tolerance_pct: float) -> bool:
    """``abs(value - expected) <= max(abs(expected) * tolerance_pct / 100, 0.01)``, up to float rounding."""
    if value is None or expected is None or not (math.isfinite(value) and math.isfinite(expected)):
        return False
    tolerance = tolerance_pct if math.isfinite(tolerance_pct) and tolerance_pct > 0 else 0.0
    band = max(abs(expected) * tolerance / 100.0, MIN_NUMERIC_TOLERANCE)
    difference = abs(value - expected)
    return difference <= band or math.isclose(difference, band, rel_tol=1e-9, abs_tol=1e-12)


def _missed_topics(questions: Sequence[AssessmentQuestion], missed: Sequence[QuestionResult]) -> dict[str, list[str]]:
    """The topic labels of the missed questions, by the step to review, each once."""
    labels = {question.id: question.topic_label.strip() for question in questions}
    topics: dict[str, list[str]] = {}
    for result in missed:
        label = labels.get(result.question_id, "")
        if result.remediation_step_id is None or not label:
            continue
        listed = topics.setdefault(result.remediation_step_id, [])
        if label not in listed:
            listed.append(label)
    return topics


__all__ = [
    "EXPLORE_AGAIN",
    "MIN_NUMERIC_TOLERANCE",
    "AssessmentMismatchError",
    "IllegalTransitionError",
    "LessonStateError",
    "UnknownStepError",
    "activate_step",
    "advance_step",
    "apply_assessment_result",
    "complete_detour",
    "complete_warmup",
    "course_journey",
    "grade_assessment",
    "is_lesson_unlocked",
    "lesson_progress",
    "lesson_requirements",
    "lesson_view",
    "merge_progress",
    "pending_review_step_ids",
    "record_interaction",
    "record_seen_questions",
    "record_step_check",
    "remediate",
    "remediation_summary",
    "set_unlock_all_mode",
    "set_world_context",
    "start_detour",
    "start_lesson",
]
