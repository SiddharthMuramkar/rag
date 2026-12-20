"""SQL persistence and turn-wiring helpers for v2_ladder Abstraction Ladder lessons (#95)."""

from __future__ import annotations

import json
from collections.abc import Mapping, Sequence
from datetime import datetime
from typing import Any

from agent.ladder_evidence import evaluate_goal_evidence_updates
from agent.ladder_state import coerce_rung, get_rung, read_ladder_state
from agent.memory_envelope import VolatileMemoryEnvelope, assemble_memory_envelope, format_volatile_memory_envelope
from agent.prefetch import record_deterministic_mastery
from agent.tutor_types import PlannedTurn, TutorDeps, TutorTurnExecution
from agent.tutor_v3 import build_pre_prose_visual_payload, build_v3_user_turn_prompt
from core.domain import (
    ConceptId,
    GoalEvidenceStatus,
    Lesson,
    LessonProgress,
    Mastery,
    Session,
    UserId,
    VisualSurfaceSnapshot,
    WidgetEvent,
)
from core.loader import CurriculumCatalog
from core.progression import is_lesson_ready
from persistence.db import Connection, Database
from persistence.lab_repo import LabRepository
from persistence.lessons import UserTurnAction
from persistence.mastery_repo import MasteryRepository
from persistence.misconception_repo import MisconceptionRepository
from persistence.progression import record_session_completion
from persistence.visual_state import MAX_VISUAL_HISTORY, ensure_ladder_beat_anchors_on, extract_visual_state

__all__ = [
    "apply_post_turn_updates",
    "configure_v3_deps_and_prompt",
    "did_turn_change_visual_surface",
    "ensure_ladder_beat_anchors",
    "load_lesson_memory_envelope",
    "merge_visual_snapshot_into_state",
    "persist_ladder_turn_extras",
]


def ensure_ladder_beat_anchors(db: Database, lesson: Lesson, *, conn: Connection | None = None) -> None:
    """Idempotently ensure synthetic rung beat anchor rows exist for FK tables on beats=[] v2_ladder lessons."""
    if lesson.pedagogy_version != "v2_ladder" or not lesson.rungs:
        return
    if conn is not None:
        ensure_ladder_beat_anchors_on(conn, lesson)
        return
    with db.transaction() as tx:
        ensure_ladder_beat_anchors_on(tx, lesson)


def merge_visual_snapshot_into_state(
    visual_state: Mapping[str, Any],
    snapshot: VisualSurfaceSnapshot | None,
) -> dict[str, Any]:
    """Merge an active A2UI VisualSurfaceSnapshot into visual_state while preserving ladder runtime metadata."""
    merged = dict(visual_state)
    if snapshot is None:
        return merged
    prev_active, prev_history = extract_visual_state(visual_state)
    history = [item for item in prev_history if item.surface_id != snapshot.surface_id]
    if prev_active is not None and prev_active.surface_id != snapshot.surface_id:
        history = [item for item in history if item.surface_id != prev_active.surface_id]
        history.append(prev_active)
    history = history[-MAX_VISUAL_HISTORY:]
    merged["active_surface"] = snapshot.model_dump(mode="json", by_alias=True)
    merged["history"] = [item.model_dump(mode="json", by_alias=True) for item in history]
    return merged


def load_lesson_memory_envelope(
    db: Database,
    *,
    catalog: CurriculumCatalog,
    session: Session,
    user_id: UserId,
    raw_mastery: Mapping[ConceptId, Mastery],
    now: datetime,
    active_concept_id: ConceptId,
) -> VolatileMemoryEnvelope:
    """Hydrate active/reviewed misconceptions and Anchor carryover into the 3-layer volatile memory envelope."""
    misconceptions = MisconceptionRepository(db).list_misconceptions(user_id=user_id, states=("active", "reviewed"))
    lab_repo = LabRepository(db)
    anchor_company = lab_repo.get_anchor_company(user_id)
    decision_briefs = (
        lab_repo.list_decision_briefs(user_id=user_id, ticker=anchor_company.ticker)
        if anchor_company is not None
        else []
    )
    return assemble_memory_envelope(
        catalog=catalog,
        session=session,
        raw_mastery=raw_mastery,
        now=now,
        misconceptions=misconceptions,
        anchor_company=anchor_company,
        decision_briefs=decision_briefs,
        mode="lesson",
        active_concept_id=active_concept_id,
        include_reviewed_for_active=True,
    )


def configure_v3_deps_and_prompt(
    deps: TutorDeps,
    *,
    lesson: Lesson,
    plan: PlannedTurn,
    memory_envelope: VolatileMemoryEnvelope,
) -> tuple[TutorDeps, str]:
    """Populate v2_ladder fields on TutorDeps and build the trailing volatile user turn prompt."""
    active_surface, _ = extract_visual_state(plan.progress.visual_state)
    deps.lesson = lesson
    deps.pedagogy_version = "v2_ladder"
    deps.active_rung = plan.active_rung or coerce_rung(plan.progress.active_rung)
    deps.ladder_phase = plan.ladder_phase or read_ladder_state(plan.progress).phase
    deps.ladder_command = plan.ladder_command
    deps.goal_evidence = dict(plan.progress.goal_evidence)
    deps.visual_state = dict(plan.progress.visual_state)
    deps.active_visual_snapshot = active_surface
    deps.active_practice = plan.active_practice
    deps.practice_passed = plan.practice_passed
    deps.review_handoff = plan.review_handoff
    deps.max_difficulty = deps.concept_graph.get(plan.active_concept_id).difficulty
    build_pre_prose_visual_payload(deps)
    memory_block = format_volatile_memory_envelope(memory_envelope)
    return deps, build_v3_user_turn_prompt(deps, memory_envelope_block=memory_block)


def did_turn_change_visual_surface(plan: PlannedTurn, deps: TutorDeps | None) -> bool:
    """Return True when this turn explicitly emitted or changed the active A2UI visual surface."""
    if deps is None:
        return False
    if deps.emitted_visual_results:
        return True
    active_snap = deps.active_visual_snapshot
    if active_snap is None:
        return False
    pre_snap, _ = extract_visual_state(plan.progress.visual_state)
    return pre_snap is None or active_snap != pre_snap


def persist_ladder_turn_extras(
    conn: Connection,
    *,
    lesson: Lesson,
    plan: PlannedTurn,
    execution: TutorTurnExecution,
    deps: TutorDeps | None,
    action: str,
    recent_events: Sequence[WidgetEvent],
    now: datetime,
) -> LessonProgress:
    """Atomically validate goal evidence, merge active A2UI surface, and update v2_ladder progress columns."""
    row = conn.fetch_one(
        "SELECT visual_state_json, goal_evidence_json FROM lesson_progress WHERE user_id = ? AND session_id = ?",
        (plan.progress.user_id, plan.progress.session_id),
    )
    db_visual: dict[str, Any] = (
        json.loads(str(row["visual_state_json"])) if row and row.get("visual_state_json") else {}
    )
    raw_db_goals: dict[str, Any] = (
        json.loads(str(row["goal_evidence_json"])) if row and row.get("goal_evidence_json") else {}
    )
    base_goals: dict[str, GoalEvidenceStatus] = dict(plan.progress.goal_evidence)
    for gid, raw_status in raw_db_goals.items():
        if raw_status == "verified" or (gid not in base_goals and raw_status in ("not_yet", "observed")):
            base_goals[gid] = raw_status

    ladder_state = read_ladder_state(plan.progress)
    proposed = execution.reply.goal_evidence_updates if execution.reply is not None else ()
    active_rung = plan.active_rung or coerce_rung(plan.progress.active_rung)
    concept_defs = (
        [deps.concept_graph.get(cid).plain_definition for cid in get_rung(lesson, active_rung).concept_ids]
        if deps is not None and lesson.rungs
        else []
    )
    updated_goals = evaluate_goal_evidence_updates(
        lesson=lesson,
        current_evidence=base_goals,
        proposed_updates=proposed,
        user_action=action,
        user_message=plan.user_message,
        recent_widget_events=recent_events,
        last_revealed_answer=ladder_state.last_revealed_answer,
        check_passed=plan.check_passed,
        active_rung=active_rung,
        reference_texts=concept_defs,
    )
    latest_visual = dict(db_visual) if db_visual else dict(plan.progress.visual_state)
    if "ladder" in plan.progress.visual_state:
        latest_visual["ladder"] = plan.progress.visual_state["ladder"]
    active_snap = deps.active_visual_snapshot if deps is not None else None
    should_merge_snap = active_snap is not None and (
        did_turn_change_visual_surface(plan, deps) or "active_surface" not in latest_visual
    )
    merged_visual = merge_visual_snapshot_into_state(latest_visual, active_snap) if should_merge_snap else latest_visual
    active_rung = plan.active_rung or coerce_rung(plan.progress.active_rung)
    conn.execute(
        "UPDATE lesson_progress SET active_rung = ?, visual_state_json = ?, goal_evidence_json = ?, updated_at = ? "
        "WHERE user_id = ? AND session_id = ?",
        (
            active_rung,
            json.dumps(merged_visual),
            json.dumps(updated_goals),
            now.isoformat(),
            plan.progress.user_id,
            plan.progress.session_id,
        ),
    )
    return plan.progress.model_copy(
        update={
            "active_rung": active_rung,
            "visual_state": merged_visual,
            "goal_evidence": updated_goals,
            "updated_at": now,
        }
    )


def apply_post_turn_updates(
    db: Database,
    conn: Connection,
    *,
    catalog: CurriculumCatalog,
    mastery_repo: MasteryRepository,
    now: datetime,
    user_id: UserId,
    session: Session,
    lesson: Lesson,
    action: UserTurnAction,
    plan: PlannedTurn,
    execution: TutorTurnExecution,
    deps: TutorDeps | None,
    recent_events: Sequence[WidgetEvent],
) -> None:
    """Run mastery, v2_ladder progress, misconception review, and non-test completion inside the turn tx."""
    record_deterministic_mastery(
        mastery_store=mastery_repo,
        concept_graph=catalog.concept_graph,
        user_id=user_id,
        beat=plan.beat,
        user_action=action,
        active_concept_id=plan.active_concept_id,
        active_remediation=plan.active_remediation,
        check_passed=plan.check_passed,
        demonstrated_concept_id=plan.demonstrated_concept_id,
        connection=conn,
    )
    updated_progress = (
        persist_ladder_turn_extras(
            conn,
            lesson=lesson,
            plan=plan,
            execution=execution,
            deps=deps,
            action=action,
            recent_events=recent_events,
            now=now,
        )
        if lesson.pedagogy_version == "v2_ladder"
        else plan.progress
    )
    if deps is not None and deps.confusion_escalated:
        concept = catalog.concept_graph.get(plan.active_concept_id)
        MisconceptionRepository(db).record_misconception(
            user_id=user_id,
            concept_id=plan.active_concept_id,
            source_kind="lesson_check",
            source_id=plan.beat.beat_id,
            summary=f"Needed a second explanation of {concept.name} during {session.title}.",
            recorded_at=now,
            connection=conn,
        )
    if plan.check_passed is True:
        misc_repo = MisconceptionRepository(db)
        reviewed_cids = {plan.active_concept_id}
        if plan.demonstrated_concept_id is not None:
            reviewed_cids.add(plan.demonstrated_concept_id)
        for cid in sorted(reviewed_cids):
            misc_repo.mark_concept_reviewed(user_id=user_id, concept_id=cid, updated_at=now, connection=conn)
    if not session.has_test and is_lesson_ready(lesson, updated_progress, plan.active_remediation):
        record_session_completion(
            db,
            user_id=user_id,
            session_id=session.session_id,
            completion_kind="lesson_completed",
            completed_at=now,
            conn=conn,
        )
