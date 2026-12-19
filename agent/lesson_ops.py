"""Persistence helpers for lesson state hydration, checkpoint saves, and non-test completion (§4.1)."""

from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime
from typing import Any

from agent.check_grader import CheckGradeResult, grade_check_answer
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
from core.domain import (
    BeatId,
    ConceptId,
    Lesson,
    LessonProgress,
    RemediationPath,
    Session,
    SessionId,
    UserId,
    WidgetMount,
)
from core.loader import CurriculumCatalog
from core.progression import CurriculumProgression, compute_curriculum_progression
from mastery.service import MasteryService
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


def hydrate_live_mounts(
    mounts: Sequence[WidgetMount],
    catalog: CurriculumCatalog,
    mastery_repo: MasteryRepository,
    user_id: UserId,
    now: datetime,
    concept_id: ConceptId | None = None,
    callback_ids: Sequence[ConceptId] = (),
    cache: dict[ConceptId | None, WidgetMount] | None = None,
) -> list[WidgetMount]:
    """Replace static ConceptMap fixture mounts with live learner MasteryService mounts."""
    if not any(m.widget == "ConceptMap" for m in mounts):
        return list(mounts)
    base = cache.get(concept_id) if cache is not None else None
    if base is None:
        svc = MasteryService(catalog=catalog, repo=mastery_repo)
        base = svc.get_overview(
            user_id, now=now, current_concept_id=concept_id, callback_concept_ids=tuple(callback_ids)
        ).concept_map_mount
        if cache is not None:
            cache[concept_id] = base
    return [
        base.model_copy(update={"anchor": m.anchor, "interactive": m.interactive, "report_events": m.report_events})
        if m.widget == "ConceptMap"
        else m
        for m in mounts
    ]


def _hydrate_live_concept_maps(
    lesson: Lesson,
    turns: list[LessonTurnEntry],
    *,
    catalog: CurriculumCatalog,
    mastery_repo: MasteryRepository,
    user_id: UserId,
    now: datetime,
    callback_ids: tuple[ConceptId, ...],
) -> tuple[Lesson, list[LessonTurnEntry]]:
    """Replace any static ConceptMap fixture mounts in a lesson or its turns with live MasteryService mounts."""
    has_lesson_map = any(w.widget == "ConceptMap" for beat in lesson.beats for w in beat.widgets)
    has_turn_map = any(w.widget == "ConceptMap" for entry in turns for w in entry.tutor_turn.mount)
    if not has_lesson_map and not has_turn_map:
        return lesson, turns
    beat_concepts = {beat.beat_id: beat.concept_id for beat in lesson.beats}
    cache: dict[ConceptId | None, WidgetMount] = {}

    def _hyd(mounts: Sequence[WidgetMount], cid: ConceptId | None) -> list[WidgetMount]:
        return hydrate_live_mounts(mounts, catalog, mastery_repo, user_id, now, cid, callback_ids, cache)

    beats = [
        beat.model_copy(update={"widgets": _hyd(beat.widgets, beat.concept_id)})
        if any(w.widget == "ConceptMap" for w in beat.widgets)
        else beat
        for beat in lesson.beats
    ]
    hydrated_lesson = lesson.model_copy(update={"beats": beats}) if has_lesson_map else lesson
    hydrated_turns = [
        entry.model_copy(
            update={
                "tutor_turn": entry.tutor_turn.model_copy(
                    update={"mount": _hyd(entry.tutor_turn.mount, beat_concepts.get(entry.beat_id))}
                )
            }
        )
        if any(w.widget == "ConceptMap" for w in entry.tutor_turn.mount)
        else entry
        for entry in turns
    ]
    return hydrated_lesson, hydrated_turns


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
    live_lesson, live_turns = _hydrate_live_concept_maps(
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
) -> LessonProgress:
    """Save beat position and merged widget states while preserving v2 rung, visual state, and goal evidence."""
    beat = find_beat(lesson, current_beat_id or (existing.current_beat_id if existing else lesson.beats[0].beat_id))
    merged_widgets = merge_widget_states(existing, widget_states)
    progress = (
        existing.model_copy(
            update={"current_beat_id": beat.beat_id, "widget_states": merged_widgets, "updated_at": now}
        )
        if existing is not None
        else LessonProgress(
            user_id=user_id,
            session_id=session.session_id,
            current_beat_id=beat.beat_id,
            completed_beat_ids=[],
            widget_states=merged_widgets,
            updated_at=now,
        )
    )
    upsert_lesson_progress(db, progress, preserve_v2=True)
    upsert_enrollment(
        db, user_id=user_id, track_id=session.track_id, session_id=session.session_id, beat_id=beat.beat_id
    )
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
    """Mark all beats done and record lesson completion for an exercise-only session."""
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
    msg_lower = plan.user_message.lower()
    if "tell me more" in msg_lower or "dig deeper" in msg_lower:
        return True
    if action == "confused" and prior_turns:
        last = prior_turns[-1]
        if last.user_action == "confused" and last.beat_id == plan.beat.beat_id:
            return True
    return False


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
