"""Cross-track callback resolution and static lesson context formatting for the tutor (§3, §5.3, #93)."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from datetime import datetime
from typing import Any, Literal

from agent.formatting import (
    format_control_value,
    format_ui_layout_block,
    normalize_snapshot_money,
    resolve_widget_unit_scale,
)
from core.dag import ConceptGraph
from core.domain import (
    Beat,
    CheckQuestion,
    Concept,
    ConceptId,
    Mastery,
    RemediationPath,
    Session,
    TrackId,
    WidgetEvent,
    WidgetMount,
)
from core.loader import CurriculumCatalog
from mastery.decay import apply_decay, select_due_concepts_for_lesson


def resolve_lesson_weave(
    catalog: CurriculumCatalog,
    session: Session,
    raw_mastery: Mapping[ConceptId, Mastery],
    *,
    now: datetime,
    max_resurfaced: int = 1,
) -> tuple[dict[ConceptId, Mastery], list[Concept], list[Concept]]:
    """Return (decayed_mastery, declared_callbacks, resurfaced_due_callbacks) for one lesson turn."""
    graph = catalog.concept_graph
    objectives = catalog.get_objectives(session.session_id)
    effective = apply_decay(raw_mastery, now=now)
    declared = [graph.get(cid) for cid in session.callbacks]
    due_ids = select_due_concepts_for_lesson(
        graph,
        session,
        objectives,
        raw_mastery,
        now=now,
        max_extra=max_resurfaced,
    )
    resurfaced = [graph.get(cid) for cid in due_ids]
    return effective, declared, resurfaced


def format_weave_prompt_section(
    *,
    callbacks: Sequence[Concept],
    declared_ids: Sequence[ConceptId],
    resurfaced_ids: Sequence[ConceptId] = (),
    session_track_id: TrackId,
) -> str:
    """Format static declared session callbacks for tutor system instructions (volatile recall moves to user envelope)."""
    _ = resurfaced_ids
    by_id = {cb.concept_id: cb for cb in callbacks}
    declared = [by_id[cid] for cid in declared_ids if cid in by_id]

    lines: list[str] = [
        "Declared Session Callbacks (static per lesson — weave organically as prerequisite bridges with clickable terms):"
    ]
    if declared:
        for cb in declared:
            tag = "[CROSS-TRACK] " if cb.track_id != session_track_id else ""
            lines.append(f"- {tag}{cb.concept_id} ({cb.name}, {cb.track_id}): {cb.plain_definition}")
    else:
        lines.append("- None declared for this opening session.")
    return "\n".join(lines)


def format_tutor_context_block(
    *,
    session: Session,
    beat: Beat,
    concept_graph: ConceptGraph,
    active_concept_id: ConceptId,
    max_difficulty: int,
    callbacks: Sequence[Concept],
    declared_ids: Sequence[ConceptId],
    resurfaced_ids: Sequence[ConceptId],
    mastery: Mapping[ConceptId, Mastery],
    active_remediation: RemediationPath | None,
    needs_reassembly: bool,
    reassembly_statement: str | None,
    recent_widget_events: Sequence[WidgetEvent],
    active_check: CheckQuestion | None = None,
    user_action: str = "start",
    user_message: str = "",
    check_passed: bool | None = None,
    check_grade_reason: str | None = None,
    previous_check_had_choices: bool = False,
    viewport: Literal["split", "stacked"] = "split",
    total_beats: int = 3,
    visible_widgets: Sequence[str] = (),
    widget_states: Mapping[str, Mapping[str, Any]] | None = None,
    mounted_widgets: Sequence[WidgetMount] = (),
) -> str:
    """Build the Lesson Context instructions block (volatile cross-Class memory injects strictly in the user envelope)."""
    _ = (resurfaced_ids, mastery)
    concept = concept_graph.get(active_concept_id)
    weave_block = format_weave_prompt_section(
        callbacks=callbacks,
        declared_ids=declared_ids,
        session_track_id=session.track_id,
    )
    remediation_block = "No active decomposition detour."
    if active_remediation is not None:
        steps_summary = " -> ".join(
            f"{step.concept_id}[{'done' if step.demonstrated else 'pending'}]" for step in active_remediation.steps
        )
        remediation_block = (
            f"Active remediation path ({active_remediation.path_id}): "
            f"frontier={active_remediation.frontier_concept_id} -> target={active_remediation.target_concept_id}\n"
            f"Steps: {steps_summary}\n"
            f"Needs explicit reassembly: {needs_reassembly}\n"
            f"Reassembly statement to include: {reassembly_statement or 'N/A'}"
        )
    widget_event_summary = "No new picture changes since your last reply."
    if recent_widget_events:
        ev = recent_widget_events[0]
        preset_override = ev.new_value if ev.control == "preset_id" and isinstance(ev.new_value, str) else None
        unit_scale = resolve_widget_unit_scale(
            ev.widget,
            payload=ev.output_snapshot,
            widget_state=widget_states.get(ev.widget) if widget_states else None,
            preset_id=preset_override,
            mounts=mounted_widgets or beat.widgets,
        )
        formatted_snap = normalize_snapshot_money(ev.output_snapshot, default_unit_scale=unit_scale)
        old_val = format_control_value(ev.control, ev.old_value, unit_scale=unit_scale)
        new_val = format_control_value(ev.control, ev.new_value, unit_scale=unit_scale)
        widget_event_summary = (
            f"Latest fresh picture interaction: {ev.widget}.{ev.control} changed {old_val!r} -> {new_val!r} "
            f"(snapshot={formatted_snap})"
        )
    action_lines = [
        f"Action: {user_action}",
        f"Learner message/answer: {user_message.strip()!r}"
        if user_message.strip()
        else "Learner message/answer: (none)",
    ]
    if check_passed is not None:
        outcome = "Passed" if check_passed else "Did not pass"
        input_mode = (
            "multiple-choice button"
            if previous_check_had_choices
            else "typed free-text answer (do NOT claim they picked a choice)"
        )
        reason_line = f" Grader note: {check_grade_reason}" if check_grade_reason else ""
        action_lines.append(f"Check grade: {outcome} ({input_mode}).{reason_line}")
    latest_action_block = "\n".join(action_lines)
    capstone_block = ""
    if session.is_capstone:
        capstone_block = (
            "\nCapstone Interrogation Mode (§3): You are evaluating the learner's end-to-end ValuationModel. "
            "Do NOT supply model inputs for them; interrogate their growth, operating margin, reinvestment, "
            "WACC, and terminal-growth assumptions (flagging any terminal growth above the risk-free rate), "
            "and require them to defend the three assumptions that drive value most."
        )
    ui_layout_block = format_ui_layout_block(
        viewport=viewport,
        visible_widgets=visible_widgets,
        beat_order=beat.order,
        total_beats=max(total_beats, beat.order),
        has_test=session.has_test,
        active_remediation=active_remediation is not None,
    )
    check_block = ""
    if active_check is not None:
        choices_txt = f" Choices: {active_check.choices}." if active_check.choices else ""
        check_block = f"\nPlanned Check Question (enforced verbatim): {active_check.prompt}{choices_txt}"
    return (
        f"## Current Lesson Context\n"
        f"Session: {session.session_id} — {session.title}\n"
        f"Beat {beat.order} of {max(total_beats, beat.order)}: {beat.beat_id} — {beat.title}\n"
        f"Active Concept: {concept.concept_id} ({concept.name}) — {concept.plain_definition}\n"
        f"Max Retrieval Difficulty: {max_difficulty}\n"
        f"{ui_layout_block}\n"
        f"## Latest Learner Action & Result\n{latest_action_block}\n"
        f"{weave_block}\n"
        f"Adaptive Decomposition State:\n{remediation_block}\n"
        f"Recent Widget Interaction:\n{widget_event_summary}"
        f"{check_block}"
        f"{capstone_block}"
    )
