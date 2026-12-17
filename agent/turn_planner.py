"""Pure turn-transition planner separating lesson state transitions from DB I/O (§5.2, §13)."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from datetime import UTC, datetime

from agent.checks import evaluate_check_answer, is_confusion_signal
from agent.decomposition import DecompositionDecision, advance_decomposition, build_decomposition_check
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
    Session,
    UserId,
    WidgetEvent,
)
from persistence.lessons import UserTurnAction


@dataclass(frozen=True)
class PlannedTurn:
    """Computed beat transition, remediation update, and tutor execution inputs for one learner turn."""

    beat: Beat
    progress: LessonProgress
    active_concept_id: ConceptId
    user_message: str = ""
    progress_changed: bool = False
    enrollment_changed: bool = False
    remediation_to_save: RemediationPath | None = None
    active_remediation: RemediationPath | None = None
    check_passed: bool | None = None
    demonstrated_concept_id: ConceptId | None = None
    active_check: CheckQuestion | None = None
    needs_reassembly: bool = False
    reassembly_completed: bool = False
    reassembly_statement: str | None = None
    recommended_widget: str | None = None


def _planned_remediation_turn(
    *,
    beat: Beat,
    progress: LessonProgress,
    decision: DecompositionDecision,
    user_message: str,
    progress_changed: bool = False,
    check_passed: bool | None = None,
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
        demonstrated_concept_id=demonstrated_concept_id,
        active_check=decision.check_question,
        needs_reassembly=decision.needs_reassembly,
        reassembly_completed=reassembly_completed,
        reassembly_statement=decision.reassembly_statement,
        recommended_widget=decision.recommended_widget,
    )


def find_beat(lesson: Lesson, beat_id: BeatId) -> Beat:
    """Locate a Beat inside a Lesson, falling back to Beat 1 if not found."""
    for beat in lesson.beats:
        if beat.beat_id == beat_id:
            return beat
    return lesson.beats[0]


def plan_start_turn(lesson: Lesson, progress: LessonProgress) -> PlannedTurn:
    """Build the opening PlannedTurn for a freshly started Session."""
    beat = find_beat(lesson, progress.current_beat_id)
    return PlannedTurn(
        beat=beat,
        progress=progress,
        active_concept_id=beat.concept_id,
        progress_changed=True,
        enrollment_changed=True,
        active_check=beat.check,
    )


def _append_completed(progress: LessonProgress, beat_id: BeatId) -> tuple[LessonProgress, bool]:
    if beat_id in progress.completed_beat_ids:
        return progress, False
    updated = progress.model_copy(
        update={"completed_beat_ids": [*progress.completed_beat_ids, beat_id], "updated_at": datetime.now(UTC)}
    )
    return updated, True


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
    selected_choice: str | None = None,
) -> PlannedTurn:
    """Compute the exact deterministic next state before invoking the structured tutor agent."""
    beat = find_beat(lesson, progress.current_beat_id)

    if action == "jump_beat" and beat_id is not None:
        target = find_beat(lesson, beat_id)
        updated = progress.model_copy(update={"current_beat_id": target.beat_id, "updated_at": datetime.now(UTC)})
        return PlannedTurn(
            beat=target,
            progress=updated,
            active_concept_id=target.concept_id,
            user_message=message or f"Jumped to {target.title}",
            progress_changed=True,
            enrollment_changed=True,
            active_check=target.check,
        )

    if action == "continue" and active_remediation is None:
        completed = list(progress.completed_beat_ids)
        if beat.check is None and beat.beat_id not in completed:
            completed.append(beat.beat_id)
        idx = next((i for i, b in enumerate(lesson.beats) if b.beat_id == beat.beat_id), 0)
        next_beat = lesson.beats[min(idx + 1, len(lesson.beats) - 1)]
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
            active_check=next_beat.check,
        )

    answer_text = (selected_choice or message).strip()
    if action == "answer_check":
        if active_remediation is not None:
            pending = next((s for s in active_remediation.steps if not s.demonstrated), active_remediation.steps[-1])
            step_check = build_decomposition_check(graph, pending.concept_id)
            passed = evaluate_check_answer(step_check, answer_text)
            decision = advance_decomposition(
                graph=graph,
                user_id=user_id,
                session_id=session.session_id,
                target_concept_id=active_remediation.target_concept_id,
                mastery=mastery,
                active_path=active_remediation,
                step_demonstrated=passed,
                beat_id=beat.beat_id,
            )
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
                demonstrated_concept_id=pending.concept_id if passed else None,
                reassembly_completed=decision.reassembly_completed,
            )

        passed = evaluate_check_answer(beat.check, answer_text) if beat.check else True
        if passed:
            updated, changed = _append_completed(progress, beat.beat_id)
            return PlannedTurn(
                beat=beat,
                progress=updated,
                active_concept_id=beat.concept_id,
                user_message=answer_text,
                progress_changed=changed,
                check_passed=True,
                demonstrated_concept_id=beat.concept_id,
            )

        decision = advance_decomposition(
            graph=graph,
            user_id=user_id,
            session_id=session.session_id,
            target_concept_id=beat.concept_id,
            mastery=mastery,
            active_path=None,
            step_demonstrated=False,
            beat_id=beat.beat_id,
        )
        return _planned_remediation_turn(
            beat=beat,
            progress=progress,
            decision=decision,
            user_message=answer_text,
            check_passed=False,
        )

    confused, _ = is_confusion_signal(
        user_action=action,
        user_message=message,
        check_passed=None,
        recent_widget_events=recent_events,
    )
    if confused or active_remediation is not None:
        target_cid = active_remediation.target_concept_id if active_remediation is not None else beat.concept_id
        decision = advance_decomposition(
            graph=graph,
            user_id=user_id,
            session_id=session.session_id,
            target_concept_id=target_cid,
            mastery=mastery,
            active_path=active_remediation,
            step_demonstrated=False,
            beat_id=beat.beat_id,
        )
        return _planned_remediation_turn(
            beat=beat,
            progress=progress,
            decision=decision,
            user_message=message,
        )

    return PlannedTurn(
        beat=beat,
        progress=progress,
        active_concept_id=beat.concept_id,
        user_message=message,
        active_check=beat.check,
    )
