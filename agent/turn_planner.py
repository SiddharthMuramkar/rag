"""Pure turn-transition planner separating lesson state transitions from DB I/O (§5.2, §13)."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from datetime import UTC, datetime

from agent.check_grader import CheckGradeResult
from agent.checks import evaluate_choice_answer, is_confusion_signal
from agent.decomposition import DecompositionDecision, advance_decomposition, build_decomposition_check
from agent.ladder_planner import (
    build_rung_beat,
    ladder_rung_from_beat_id,
    plan_ladder_start_turn,
    plan_ladder_turn,
    resolve_ladder_pending_check,
)
from agent.tutor_types import LadderCommand, PlannedTurn
from core.dag import ConceptGraph
from core.domain import (
    Beat,
    BeatId,
    CheckQuestion,
    ConceptId,
    Lesson,
    LessonProgress,
    Mastery,
    RemediationPath,
    RungNumber,
    Session,
    UserId,
    WidgetEvent,
)
from persistence.lessons import UserTurnAction

__all__ = ["PlannedTurn", "find_beat", "plan_lesson_turn", "plan_start_turn", "resolve_pending_check"]


def _planned_remediation_turn(
    *,
    beat: Beat,
    progress: LessonProgress,
    decision: DecompositionDecision,
    user_message: str,
    progress_changed: bool = False,
    check_passed: bool | None = None,
    check_grade_reason: str | None = None,
    demonstrated_concept_id: ConceptId | None = None,
    reassembly_completed: bool = False,
) -> PlannedTurn:
    """Build a PlannedTurn from a DecompositionDecision without repeating boilerplate."""
    return PlannedTurn(
        beat=beat,
        progress=progress,
        active_concept_id=decision.active_concept_id,
        user_message=user_message,
        progress_changed=progress_changed,
        remediation_to_save=decision.path,
        active_remediation=decision.path,
        check_passed=check_passed,
        check_grade_reason=check_grade_reason,
        demonstrated_concept_id=demonstrated_concept_id,
        active_check=decision.check_question,
        needs_reassembly=decision.needs_reassembly,
        reassembly_completed=reassembly_completed,
        reassembly_statement=decision.reassembly_statement,
        recommended_widget=decision.recommended_widget,
    )


def _ordered_beats(lesson: Lesson) -> list[Beat]:
    """Return lesson beats sorted deterministically by authored order."""
    return sorted(lesson.beats, key=lambda beat: beat.order)


def _check_for_beat(beat: Beat, completed_ids: Sequence[BeatId]) -> CheckQuestion | None:
    """Return the beat's check only while the beat has not yet been completed (B1)."""
    if beat.check is None or beat.beat_id in completed_ids:
        return None
    return beat.check


def find_beat(lesson: Lesson, beat_id: BeatId) -> Beat:
    """Locate a Beat inside a Lesson (or project a v2_ladder rung into a virtual Beat)."""
    if lesson.pedagogy_version == "v2_ladder":
        return build_rung_beat(lesson, ladder_rung_from_beat_id(beat_id) or 1)
    ordered = _ordered_beats(lesson)
    for beat in ordered:
        if beat.beat_id == beat_id:
            return beat
    return ordered[0]


def plan_start_turn(lesson: Lesson, progress: LessonProgress) -> PlannedTurn:
    """Build the opening PlannedTurn for a freshly started Session."""
    if lesson.pedagogy_version == "v2_ladder":
        return plan_ladder_start_turn(lesson, progress)
    beat = find_beat(lesson, progress.current_beat_id)
    return PlannedTurn(
        beat=beat,
        progress=progress,
        active_concept_id=beat.concept_id,
        progress_changed=True,
        enrollment_changed=True,
        active_check=_check_for_beat(beat, progress.completed_beat_ids),
    )


def _append_completed(progress: LessonProgress, beat_id: BeatId) -> tuple[LessonProgress, bool]:
    if beat_id in progress.completed_beat_ids:
        return progress, False
    updated = progress.model_copy(
        update={"completed_beat_ids": [*progress.completed_beat_ids, beat_id], "updated_at": datetime.now(UTC)}
    )
    return updated, True


def resolve_pending_check(
    graph: ConceptGraph,
    lesson: Lesson,
    progress: LessonProgress,
    active_remediation: RemediationPath | None,
) -> tuple[CheckQuestion | None, ConceptId]:
    """Return the active CheckQuestion and concept_id being answered on this turn."""
    if lesson.pedagogy_version == "v2_ladder":
        return resolve_ladder_pending_check(graph, lesson, progress, active_remediation)
    if active_remediation is not None:
        pending = next((s for s in active_remediation.steps if not s.demonstrated), active_remediation.steps[-1])
        return build_decomposition_check(graph, pending.concept_id), pending.concept_id
    beat = find_beat(lesson, progress.current_beat_id)
    return beat.check, beat.concept_id


def plan_lesson_turn(
    *,
    graph: ConceptGraph,
    user_id: UserId,
    session: Session,
    lesson: Lesson,
    progress: LessonProgress,
    active_remediation: RemediationPath | None,
    mastery: Mapping[str, Mastery],
    recent_events: list[WidgetEvent],
    action: UserTurnAction,
    message: str = "",
    beat_id: BeatId | None = None,
    rung: RungNumber | None = None,
    concept_id: ConceptId | None = None,
    ladder_command: LadderCommand | None = None,
    selected_choice: str | None = None,
    check_grade: CheckGradeResult | None = None,
) -> PlannedTurn:
    """Compute the exact deterministic next state before invoking the structured tutor agent."""
    if lesson.pedagogy_version == "v2_ladder":
        return plan_ladder_turn(
            graph=graph,
            user_id=user_id,
            session=session,
            lesson=lesson,
            progress=progress,
            active_remediation=active_remediation,
            mastery=mastery,
            recent_events=recent_events,
            action=action,
            message=message,
            beat_id=beat_id,
            rung=rung,
            concept_id=concept_id,
            ladder_command=ladder_command,
            selected_choice=selected_choice,
            check_grade=check_grade,
        )
    beat = find_beat(lesson, progress.current_beat_id)

    if action == "jump_beat" and (beat_id is not None or concept_id is not None):
        valid_cid = concept_id if (concept_id is not None and concept_id in graph) else None
        if beat_id is not None:
            target = find_beat(lesson, beat_id)
        else:
            ordered = _ordered_beats(lesson)
            target = next((b for b in ordered if b.concept_id == valid_cid), ordered[0])
        updated = progress.model_copy(update={"current_beat_id": target.beat_id, "updated_at": datetime.now(UTC)})
        return PlannedTurn(
            beat=target,
            progress=updated,
            active_concept_id=valid_cid or target.concept_id,
            user_message=message or f"Jumped to {target.title}",
            progress_changed=True,
            enrollment_changed=True,
            active_check=_check_for_beat(target, updated.completed_beat_ids),
            review_handoff=valid_cid is not None,
        )

    if action == "continue" and active_remediation is None:
        ordered = _ordered_beats(lesson)
        completed = list(progress.completed_beat_ids)
        if beat.check is None and beat.beat_id not in completed:
            completed.append(beat.beat_id)
        idx = next((i for i, b in enumerate(ordered) if b.beat_id == beat.beat_id), 0)
        next_beat = ordered[min(idx + 1, len(ordered) - 1)]
        updated = progress.model_copy(
            update={
                "current_beat_id": next_beat.beat_id,
                "completed_beat_ids": completed,
                "updated_at": datetime.now(UTC),
            }
        )
        return PlannedTurn(
            beat=next_beat,
            progress=updated,
            active_concept_id=next_beat.concept_id,
            user_message=message or f"Continue to {next_beat.title}",
            progress_changed=True,
            enrollment_changed=True,
            active_check=_check_for_beat(next_beat, updated.completed_beat_ids),
        )

    def _decomp(target_cid: ConceptId, path: RemediationPath | None, demonstrated: bool) -> DecompositionDecision:
        return advance_decomposition(
            graph=graph,
            user_id=user_id,
            session_id=session.session_id,
            target_concept_id=target_cid,
            mastery=mastery,
            active_path=path,
            step_demonstrated=demonstrated,
            beat_id=beat.beat_id,
        )

    answer_text = (selected_choice or message).strip()
    if action == "answer_check":
        grade_reason = check_grade.reason if check_grade is not None else None
        if active_remediation is not None:
            pending = next((s for s in active_remediation.steps if not s.demonstrated), active_remediation.steps[-1])
            step_check = build_decomposition_check(graph, pending.concept_id)
            passed = (
                check_grade.passed if check_grade is not None else bool(evaluate_choice_answer(step_check, answer_text))
            )
            decision = _decomp(active_remediation.target_concept_id, active_remediation, passed)
            updated, changed = (
                _append_completed(progress, beat.beat_id) if decision.reassembly_completed else (progress, False)
            )
            return _planned_remediation_turn(
                beat=beat,
                progress=updated,
                decision=decision,
                user_message=answer_text,
                progress_changed=changed,
                check_passed=passed,
                check_grade_reason=grade_reason,
                demonstrated_concept_id=pending.concept_id if passed else None,
                reassembly_completed=decision.reassembly_completed,
            )

        if check_grade is not None:
            passed = check_grade.passed
        elif beat.check is None:
            passed = True
        else:
            passed = bool(evaluate_choice_answer(beat.check, answer_text))
        if passed:
            updated, changed = _append_completed(progress, beat.beat_id)
            return PlannedTurn(
                beat=beat,
                progress=updated,
                active_concept_id=beat.concept_id,
                user_message=answer_text,
                progress_changed=changed,
                check_passed=True,
                check_grade_reason=grade_reason,
                demonstrated_concept_id=beat.concept_id,
            )

        decision = _decomp(beat.concept_id, None, False)
        return _planned_remediation_turn(
            beat=beat,
            progress=progress,
            decision=decision,
            user_message=answer_text,
            check_passed=False,
            check_grade_reason=grade_reason,
        )

    confused, _ = is_confusion_signal(
        user_action=action, user_message=message, check_passed=None, recent_widget_events=recent_events
    )
    if confused or active_remediation is not None:
        target_cid = active_remediation.target_concept_id if active_remediation is not None else beat.concept_id
        decision = _decomp(target_cid, active_remediation, False)
        return _planned_remediation_turn(beat=beat, progress=progress, decision=decision, user_message=message)

    return PlannedTurn(
        beat=beat,
        progress=progress,
        active_concept_id=beat.concept_id,
        user_message=message,
        active_check=_check_for_beat(beat, progress.completed_beat_ids),
    )
