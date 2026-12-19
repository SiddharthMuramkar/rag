"""Persistence helpers for lesson state hydration, checkpoint saves, and non-test completion (§4.1)."""

from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime
from typing import Any

from agent.check_grader import CheckGradeResult, grade_check_answer
from agent.concept_map_hydration import hydrate_live_concept_maps, hydrate_live_mounts
from agent.ladder_evidence import detect_deep_tutor_escalation, init_goal_evidence
from agent.ladder_persistence import ensure_ladder_beat_anchors
from agent.ladder_state import (
    LadderRuntimeState,
    coerce_rung,
    initial_step_beat_id,
    ladder_rung_beat_id,
    ladder_rung_from_beat_id,
    read_ladder_state,
    write_ladder_state,
)
from agent.lesson_state import (
    LessonState,
    SessionLockedError,
    UnknownSessionError,
    build_lesson_state,
    merge_widget_states,
)
from agent.ports import ModelPort
from agent.turn_planner import find_beat, resolve_pending_check
from agent.tutor_types import PlannedTurn
from agent.weave import resolve_lesson_weave
from core.domain import BeatId, Lesson, LessonProgress, RemediationPath, RungNumber, Session, SessionId, UserId
from core.loader import CurriculumCatalog
from core.progression import CurriculumProgression, compute_curriculum_progression
from persistence.db import Database
from persistence.lab_repo import LabRepository
from persistence.lessons import (
    LessonTurnEntry,
    UserTurnAction,
    get_lesson_progress,
    list_lesson_turns,
    upsert_enrollment,
    upsert_lesson_progress,
)
from persistence.mastery_repo import MasteryRepository
from persistence.progression import get_unlock_all, list_completed_session_ids, record_session_completion
from persistence.remediation import get_active_remediation_path, list_remediation_paths


def load_unlocked_session(
    db: Database, catalog: CurriculumCatalog, *, user_id: UserId, session_id: SessionId
) -> tuple[Session, Lesson, LessonProgress | None]:
    """Resolve session/lesson, fetch existing progress, and enforce linear unlock when starting fresh."""
    try:
        session, lesson = catalog.get_session(session_id), catalog.get_lesson(session_id)
    except KeyError as exc:
        raise UnknownSessionError(f"Unknown session_id: {session_id!r}") from exc
    existing = get_lesson_progress(db, user_id=user_id, session_id=session_id)
    if existing is None:
        sp = compute_user_progression(db, catalog, user_id).get_session(session.session_id)
        if not sp.unlocked:
            raise SessionLockedError(session.session_id, [], locked_reason=sp.locked_reason)
    return session, lesson, existing


def compute_user_progression(db: Database, catalog: CurriculumCatalog, user_id: UserId) -> CurriculumProgression:
    """Compute linear progression for a learner from persisted completions, labs, and unlock preference."""
    return compute_curriculum_progression(
        catalog,
        completed_session_ids=list_completed_session_ids(db, user_id=user_id),
        completed_lab_ids=LabRepository(db).list_completed_lab_ids(user_id=user_id),
        unlock_all=get_unlock_all(db, user_id=user_id),
    )


__all__ = [
    "compute_user_progression",
    "grade_pending_check",
    "hydrate_lesson_state",
    "hydrate_live_mounts",
    "load_unlocked_session",
    "persist_non_test_completion",
    "persist_progress_checkpoint",
    "should_escalate_to_deep_tutor",
]



def hydrate_lesson_state(
    db: Database,
    *,
    catalog: CurriculumCatalog,
    mastery_repo: MasteryRepository,
    now: datetime,
    user_id: UserId,
    session: Session,
    lesson: Lesson,
    progress: LessonProgress,
) -> LessonState:
    """Load turns, remediation, decayed mastery, callbacks, and progression into a LessonState."""
    turns = list_lesson_turns(db, user_id=user_id, session_id=session.session_id)
    active_rem = get_active_remediation_path(db, user_id=user_id, session_id=session.session_id)
    rem_history = list_remediation_paths(db, user_id=user_id, session_id=session.session_id)
    mastery, callbacks, resurfaced = resolve_lesson_weave(catalog, session, mastery_repo.get_mastery(user_id), now=now)
    callback_ids = tuple(dict.fromkeys([*(c.concept_id for c in callbacks), *(c.concept_id for c in resurfaced)]))
    live_lesson, live_turns = hydrate_live_concept_maps(
        lesson,
        turns,
        catalog=catalog,
        mastery_repo=mastery_repo,
        user_id=user_id,
        now=now,
        callback_ids=callback_ids,
    )
    sp = compute_user_progression(db, catalog, user_id).get_session(session.session_id)
    return build_lesson_state(
        session=session,
        lesson=live_lesson,
        progress=progress,
        turns=live_turns,
        active_remediation=active_rem,
        remediation_history=rem_history,
        mastery=mastery,
        callbacks=callbacks,
        resurfaced_callbacks=resurfaced,
        session_completed=sp.completed,
        next_session_id=sp.next_session_id,
        next_session_title=sp.next_session_title,
    )


def persist_progress_checkpoint(
    db: Database,
    *,
    now: datetime,
    user_id: UserId,
    session: Session,
    lesson: Lesson,
    existing: LessonProgress | None,
    current_beat_id: BeatId | None,
    widget_states: dict[str, dict[str, Any]] | None,
    active_rung: RungNumber | None = None,
) -> LessonProgress:
    """Save beat/rung position and merged widget states while preserving v2 rung, visual state, and goal evidence."""
    ensure_ladder_beat_anchors(db, lesson)
    if lesson.pedagogy_version == "v2_ladder":
        target_rung: RungNumber = (
            active_rung
            or ladder_rung_from_beat_id(current_beat_id)
            or (coerce_rung(existing.active_rung) if existing else 1)
        )
        beat_id = ladder_rung_beat_id(lesson.session_id, target_rung)
        progress = LessonProgress(
            user_id=user_id,
            session_id=session.session_id,
            current_beat_id=beat_id,
            completed_beat_ids=list(existing.completed_beat_ids) if existing else [],
            widget_states=merge_widget_states(existing, widget_states),
            active_rung=target_rung,
            visual_state=dict(existing.visual_state) if existing else {},
            goal_evidence=init_goal_evidence(lesson, existing.goal_evidence if existing else {}),
            updated_at=now,
        )
        upsert_lesson_progress(db, progress)
    else:
        beat = find_beat(
            lesson, current_beat_id or (existing.current_beat_id if existing else initial_step_beat_id(lesson))
        )
        beat_id = beat.beat_id
        merged_widgets = merge_widget_states(existing, widget_states)
        progress = (
            existing.model_copy(
                update={
                    "current_beat_id": beat_id,
                    "widget_states": merged_widgets,
                    "active_rung": active_rung if active_rung is not None else existing.active_rung,
                    "updated_at": now,
                }
            )
            if existing is not None
            else LessonProgress(
                user_id=user_id,
                session_id=session.session_id,
                current_beat_id=beat_id,
                completed_beat_ids=[],
                widget_states=merged_widgets,
                active_rung=active_rung if active_rung is not None else 1,
                updated_at=now,
            )
        )
        upsert_lesson_progress(db, progress, preserve_v2=(active_rung is None))
    upsert_enrollment(db, user_id=user_id, track_id=session.track_id, session_id=session.session_id, beat_id=beat_id)
    return progress


def persist_non_test_completion(
    db: Database,
    *,
    now: datetime,
    user_id: UserId,
    session: Session,
    lesson: Lesson,
    existing: LessonProgress | None,
) -> LessonProgress:
    """Mark all steps done and record lesson completion for an exercise-only session."""
    ensure_ladder_beat_anchors(db, lesson)
    if lesson.pedagogy_version == "v2_ladder":
        all_beats = [ladder_rung_beat_id(lesson.session_id, r.rung) for r in lesson.rungs]
        base_state = (
            read_ladder_state(existing) if existing is not None else LadderRuntimeState(rungs_visited=[1, 2, 3])
        )
        wrapped = base_state.model_copy(
            update={"phase": "wrap_up", "wrap_up_reached": True, "rungs_visited": [1, 2, 3]}
        )
        visual_state = write_ladder_state(existing.visual_state if existing else {}, wrapped)
        progress = LessonProgress(
            user_id=user_id,
            session_id=session.session_id,
            current_beat_id=all_beats[-1],
            completed_beat_ids=all_beats,
            widget_states=dict(existing.widget_states) if existing else {},
            active_rung=3,
            visual_state=visual_state,
            goal_evidence=init_goal_evidence(lesson, existing.goal_evidence if existing else {}),
            updated_at=now,
        )
        upsert_lesson_progress(db, progress)
    else:
        all_beats = [b.beat_id for b in lesson.beats]
        progress = (
            existing.model_copy(update={"completed_beat_ids": all_beats, "updated_at": now})
            if existing is not None
            else LessonProgress(
                user_id=user_id,
                session_id=session.session_id,
                current_beat_id=lesson.beats[-1].beat_id,
                completed_beat_ids=all_beats,
                widget_states={},
                updated_at=now,
            )
        )
        upsert_lesson_progress(db, progress, preserve_v2=True)
    record_session_completion(
        db, user_id=user_id, session_id=session.session_id, completion_kind="lesson_completed", completed_at=now
    )
    return progress


def should_escalate_to_deep_tutor(
    action: UserTurnAction,
    plan: PlannedTurn,
    prior_turns: Sequence[LessonTurnEntry],
) -> bool:
    """Deterministically route consecutive confusion or deep-dive requests to `tutor_deep` (§6.1)."""
    return detect_deep_tutor_escalation(
        action=action,
        user_message=plan.user_message,
        beat_id=plan.beat.beat_id,
        prior_turns=prior_turns,
        ladder_command=plan.ladder_command,
    )


def grade_pending_check(
    *,
    catalog: CurriculumCatalog,
    lesson: Lesson,
    progress: LessonProgress,
    active_remediation: RemediationPath | None,
    learner_answer: str,
    selected_choice: str | None,
    model_port: ModelPort,
    session_id: str,
) -> CheckGradeResult | None:
    """Grade the active beat or remediation check when the learner submits an answer."""
    pending_check, pending_cid = resolve_pending_check(catalog.concept_graph, lesson, progress, active_remediation)
    if pending_check is None:
        return None
    return grade_check_answer(
        check=pending_check,
        concept=catalog.concept_graph.get(pending_cid),
        learner_answer=learner_answer,
        selected_choice=selected_choice,
        model_port=model_port,
        session_id=session_id,
    )
