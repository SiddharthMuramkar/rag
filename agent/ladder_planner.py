"""Pure v2_ladder Abstraction Ladder state machine under strict Learner control (#95)."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from agent.check_grader import CheckGradeResult
from agent.checks import evaluate_choice_answer, is_confusion_signal
from agent.decomposition import advance_decomposition, build_decomposition_check
from agent.ladder_evidence import detect_deep_tutor_escalation, evaluate_goal_evidence_updates
from agent.ladder_state import (
    LadderRuntimeState,
    add_visited_rung,
    append_unique_id,
    build_practice_check,
    build_rung_beat,
    coerce_rung,
    get_rung,
    initial_step_beat_id,
    ladder_rung_beat_id,
    ladder_rung_from_beat_id,
    make_ladder_plan,
    plan_ladder_start_turn,
    read_ladder_state,
    resolve_ladder_pending_check,
    write_ladder_state,
)
from agent.tutor_types import LadderCommand, LadderPhase, PlannedTurn
from core.dag import ConceptGraph
from core.domain import (
    BeatId,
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

__all__ = [
    "LadderCommand",
    "LadderPhase",
    "LadderRuntimeState",
    "build_rung_beat",
    "detect_deep_tutor_escalation",
    "evaluate_goal_evidence_updates",
    "get_rung",
    "initial_step_beat_id",
    "ladder_rung_beat_id",
    "ladder_rung_from_beat_id",
    "plan_ladder_start_turn",
    "plan_ladder_turn",
    "read_ladder_state",
    "resolve_ladder_pending_check",
    "write_ladder_state",
]


@dataclass(frozen=True)
class _Ctx:
    graph: ConceptGraph
    user_id: UserId
    session: Session
    lesson: Lesson
    progress: LessonProgress
    state: LadderRuntimeState
    rung: RungNumber
    remediation: RemediationPath | None
    mastery: Mapping[str, Mastery]
    command: LadderCommand | None

    def plan(self, rung_num: RungNumber, state: LadderRuntimeState, user_message: str, **kw: Any) -> PlannedTurn:
        kw.setdefault("command", self.command)
        return make_ladder_plan(
            lesson=self.lesson, progress=self.progress, rung_num=rung_num, state=state, user_message=user_message, **kw
        )

    def remediate(
        self,
        user_message: str,
        *,
        step_demonstrated: bool,
        check_passed: bool | None = None,
        grade_reason: str | None = None,
        demonstrated_cid: ConceptId | None = None,
    ) -> PlannedTurn:
        cur_beat = build_rung_beat(self.lesson, self.rung)
        target_cid = self.remediation.target_concept_id if self.remediation is not None else cur_beat.concept_id
        dec = advance_decomposition(
            graph=self.graph,
            user_id=self.user_id,
            session_id=self.session.session_id,
            target_concept_id=target_cid,
            mastery=self.mastery,
            active_path=self.remediation,
            step_demonstrated=step_demonstrated,
            beat_id=cur_beat.beat_id,
        )
        return PlannedTurn(
            beat=cur_beat,
            progress=self.progress,
            active_concept_id=dec.active_concept_id,
            user_message=user_message,
            remediation_to_save=dec.path,
            active_remediation=dec.path,
            check_passed=check_passed,
            check_grade_reason=grade_reason,
            demonstrated_concept_id=demonstrated_cid,
            active_check=dec.check_question,
            needs_reassembly=dec.needs_reassembly,
            reassembly_completed=dec.reassembly_completed,
            reassembly_statement=dec.reassembly_statement,
            recommended_widget=dec.recommended_widget,
            active_rung=self.rung,
            ladder_phase=self.state.phase,
            ladder_command=self.command,
        )


def _plan_continue(ctx: _Ctx, message: str) -> PlannedTurn:
    done = append_unique_id(ctx.progress.completed_beat_ids, ladder_rung_beat_id(ctx.lesson.session_id, ctx.rung))
    if ctx.state.phase == "rung":
        if ctx.rung < 3:
            nxt: RungNumber = 2 if ctx.rung == 1 else 3
            ns = ctx.state.model_copy(
                update={"phase": "rung", "rungs_visited": add_visited_rung(ctx.state.rungs_visited, nxt)}
            )
            msg = message or f"Continue to {get_rung(ctx.lesson, nxt).title}"
            return ctx.plan(nxt, ns, msg, completed_ids=done, enrollment_changed=True)
        if ctx.session.has_test and ctx.lesson.optional_practice and not ctx.state.practice_skipped:
            ns = ctx.state.model_copy(update={"phase": "practice", "practice_index": 0, "wrap_up_reached": True})
            return ctx.plan(
                3,
                ns,
                message or "Ready for optional practice.",
                completed_ids=done,
                practice=ctx.lesson.optional_practice[0],
                enrollment_changed=True,
            )
        ns = ctx.state.model_copy(update={"phase": "wrap_up", "wrap_up_reached": True})
        return ctx.plan(3, ns, message or "Continue to lesson wrap-up.", completed_ids=done, enrollment_changed=True)
    if ctx.state.phase == "practice" and ctx.state.practice_index + 1 < len(ctx.lesson.optional_practice):
        idx = ctx.state.practice_index + 1
        ns = ctx.state.model_copy(update={"phase": "practice", "practice_index": idx, "wrap_up_reached": True})
        return ctx.plan(
            3,
            ns,
            message or "Next optional practice question.",
            completed_ids=done,
            practice=ctx.lesson.optional_practice[idx],
        )
    ns = ctx.state.model_copy(update={"phase": "wrap_up", "wrap_up_reached": True})
    return ctx.plan(ctx.rung, ns, message or "Continue to wrap-up.", completed_ids=done)


def _plan_command_or_jump(
    ctx: _Ctx,
    action: str,
    message: str,
    beat_id: BeatId | None,
    rung: RungNumber | None,
    concept_id: ConceptId | None = None,
) -> PlannedTurn | None:
    if ctx.command in ("wrap_up", "skip_practice"):
        skipped = ctx.state.practice_skipped or (ctx.command == "skip_practice")
        ns = ctx.state.model_copy(update={"phase": "wrap_up", "wrap_up_reached": True, "practice_skipped": skipped})
        default = "Skipped optional practice for wrap-up." if ctx.command == "skip_practice" else "Jump to wrap-up."
        return ctx.plan(ctx.rung, ns, message or default)
    if ctx.command == "start_practice":
        if ctx.session.has_test and ctx.lesson.optional_practice:
            ns = ctx.state.model_copy(update={"phase": "practice", "practice_index": 0, "wrap_up_reached": True})
            return ctx.plan(3, ns, message or "Start optional practice.", practice=ctx.lesson.optional_practice[0])
        ns = ctx.state.model_copy(update={"phase": "wrap_up", "wrap_up_reached": True})
        return ctx.plan(ctx.rung, ns, message or "Wrap up this lesson.", command="wrap_up")
    valid_cid = concept_id if (concept_id is not None and concept_id in ctx.graph) else None
    concept_rung = next((r.rung for r in ctx.lesson.rungs if valid_cid in r.concept_ids), None) if valid_cid else None
    target = rung or (ladder_rung_from_beat_id(beat_id) if action == "jump_beat" else None) or concept_rung
    if action == "jump_beat" and (target is not None or valid_cid is not None):
        resolved_rung = target or ctx.rung
        ns = ctx.state.model_copy(
            update={"phase": "rung", "rungs_visited": add_visited_rung(ctx.state.rungs_visited, resolved_rung)}
        )
        default_msg = (
            f"Review {ctx.graph.get(valid_cid).name} in {get_rung(ctx.lesson, resolved_rung).title}"
            if valid_cid is not None
            else f"Jumped to {get_rung(ctx.lesson, resolved_rung).title}"
        )
        return ctx.plan(
            resolved_rung,
            ns,
            message or default_msg,
            enrollment_changed=True,
            active_concept_id=valid_cid,
            review_handoff=valid_cid is not None,
        )
    return None


def plan_ladder_turn(
    *,
    graph: ConceptGraph,
    user_id: UserId,
    session: Session,
    lesson: Lesson,
    progress: LessonProgress,
    active_remediation: RemediationPath | None,
    mastery: Mapping[str, Mastery],
    recent_events: list[WidgetEvent],
    action: str,
    message: str = "",
    beat_id: BeatId | None = None,
    rung: RungNumber | None = None,
    concept_id: ConceptId | None = None,
    ladder_command: LadderCommand | None = None,
    selected_choice: str | None = None,
    check_grade: CheckGradeResult | None = None,
) -> PlannedTurn:
    """Compute strict Learner-controlled transitions on a v2_ladder Abstraction Ladder."""
    ctx = _Ctx(
        graph=graph,
        user_id=user_id,
        session=session,
        lesson=lesson,
        progress=progress,
        state=read_ladder_state(progress),
        rung=coerce_rung(progress.active_rung),
        remediation=active_remediation,
        mastery=mastery,
        command=ladder_command,
    )
    if (cmd_plan := _plan_command_or_jump(ctx, action, message, beat_id, rung, concept_id)) is not None:
        return cmd_plan
    if action == "continue" and active_remediation is None:
        return _plan_continue(ctx, message)

    answer = (selected_choice or message).strip()
    if action == "answer_check":
        reason = check_grade.reason if check_grade is not None else None
        if active_remediation is not None:
            pending = next((s for s in active_remediation.steps if not s.demonstrated), active_remediation.steps[-1])
            passed = (
                check_grade.passed
                if check_grade is not None
                else bool(evaluate_choice_answer(build_decomposition_check(graph, pending.concept_id), answer))
            )
            return ctx.remediate(
                answer,
                step_demonstrated=passed,
                check_passed=passed,
                grade_reason=reason,
                demonstrated_cid=pending.concept_id if passed else None,
            )
        if ctx.state.phase == "practice" and ctx.state.practice_index < len(lesson.optional_practice):
            item = lesson.optional_practice[ctx.state.practice_index]
            passed = (
                check_grade.passed
                if check_grade is not None
                else bool(evaluate_choice_answer(build_practice_check(item), answer))
            )
            has_next = ctx.state.practice_index + 1 < len(lesson.optional_practice)
            ns = ctx.state.model_copy(
                update={
                    "phase": "practice" if has_next else "wrap_up",
                    "practice_index": ctx.state.practice_index + 1 if has_next else ctx.state.practice_index,
                    "practice_completed_ids": append_unique_id(ctx.state.practice_completed_ids, item.practice_id),
                    "wrap_up_reached": True,
                    "last_revealed_answer": None if passed else item.expected_idea,
                }
            )
            next_item = lesson.optional_practice[ns.practice_index] if has_next else None
            return ctx.plan(
                3,
                ns,
                answer,
                practice=next_item,
                check_passed=passed,
                check_grade_reason=reason,
                demonstrated_cid=item.concept_id if passed else None,
            )

    confused, _ = is_confusion_signal(
        user_action=action, user_message=message, check_passed=None, recent_widget_events=recent_events
    )
    if confused or active_remediation is not None:
        return ctx.remediate(message, step_demonstrated=False)

    active_practice = (
        lesson.optional_practice[ctx.state.practice_index]
        if ctx.state.phase == "practice" and ctx.state.practice_index < len(lesson.optional_practice)
        else None
    )
    return ctx.plan(ctx.rung, ctx.state, message, practice=active_practice, progress_changed=False)
