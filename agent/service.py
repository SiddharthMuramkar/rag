"""Lesson orchestration service connecting TutorAgent, turn planner, progression, and SQL state (§4.1, §5)."""

from __future__ import annotations

from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any

from agent.lesson_state import (
    LessonState,
    SessionLockedError,
    UnknownSessionError,
    build_lesson_state,
    merge_widget_states,
)
from agent.ports import ModelPort
from agent.turn_planner import PlannedTurn, find_beat, plan_lesson_turn, plan_start_turn
from agent.tutor import TutorDeps, run_tutor_turn
from agent.weave import resolve_lesson_weave
from core.domain import BeatId, Lesson, LessonProgress, Session, SessionId, UserId
from core.loader import CurriculumCatalog
from core.progression import CurriculumProgression, compute_curriculum_progression
from persistence.db import Database
from persistence.lessons import (
    UserTurnAction,
    append_lesson_turn,
    get_lesson_progress,
    list_lesson_turns,
    upsert_enrollment,
    upsert_lesson_progress,
)
from persistence.mastery_repo import MasteryRepository
from persistence.progression import get_unlock_all, list_completed_session_ids, record_session_completion
from persistence.remediation import get_active_remediation_path, list_remediation_paths, save_remediation_path
from persistence.widget_events import list_widget_events
from retrieval.service import RetrievalService, SessionScopedRetrieval

__all__ = ["LessonState", "SessionLockedError", "TutorLessonService", "UnknownSessionError"]


class TutorLessonService:
    """Stateless-per-turn orchestrator for interactive lessons, decomposition, progression, and exact resume."""

    def __init__(
        self,
        *,
        db: Database,
        catalog: CurriculumCatalog,
        retrieval: RetrievalService,
        model_port: ModelPort,
        mastery_repo: MasteryRepository,
        clock: Callable[[], datetime] | None = None,
    ) -> None:
        self._db = db
        self._catalog = catalog
        self._retrieval = retrieval
        self._model_port = model_port
        self._mastery_repo = mastery_repo
        self._clock = clock or (lambda: datetime.now(UTC))

    def _get_session_and_lesson(self, session_id: SessionId) -> tuple[Session, Lesson]:
        try:
            return self._catalog.get_session(session_id), self._catalog.get_lesson(session_id)
        except KeyError as exc:
            raise UnknownSessionError(f"Unknown session_id: {session_id!r}") from exc

    def _progression(self, user_id: UserId) -> CurriculumProgression:
        return compute_curriculum_progression(
            self._catalog,
            completed_session_ids=list_completed_session_ids(self._db, user_id=user_id),
            unlock_all=get_unlock_all(self._db, user_id=user_id),
        )

    def _ensure_unlocked(self, user_id: UserId, session: Session, existing: LessonProgress | None) -> None:
        if existing is not None:
            return
        sp = self._progression(user_id).get_session(session.session_id)
        if not sp.unlocked:
            raise SessionLockedError(session.session_id, [], locked_reason=sp.locked_reason)

    def _build_state(self, user_id: UserId, session: Session, lesson: Lesson, progress: LessonProgress) -> LessonState:
        turns = list_lesson_turns(self._db, user_id=user_id, session_id=session.session_id)
        active_rem = get_active_remediation_path(self._db, user_id=user_id, session_id=session.session_id)
        rem_history = list_remediation_paths(self._db, user_id=user_id, session_id=session.session_id)
        raw_mastery = self._mastery_repo.get_mastery(user_id)
        mastery, callbacks, resurfaced = resolve_lesson_weave(self._catalog, session, raw_mastery, now=self._clock())
        sp = self._progression(user_id).get_session(session.session_id)
        return build_lesson_state(
            session=session,
            lesson=lesson,
            progress=progress,
            turns=turns,
            active_remediation=active_rem,
            remediation_history=rem_history,
            mastery=mastery,
            callbacks=callbacks,
            resurfaced_callbacks=resurfaced,
            session_completed=sp.completed,
            next_session_id=sp.next_session_id,
            next_session_title=sp.next_session_title,
        )

    def _run_planned_turn(
        self, *, user_id: UserId, session: Session, action: UserTurnAction, plan: PlannedTurn
    ) -> None:
        if plan.progress_changed:
            upsert_lesson_progress(self._db, plan.progress)
        if plan.enrollment_changed:
            upsert_enrollment(
                self._db,
                user_id=user_id,
                track_id=session.track_id,
                session_id=session.session_id,
                beat_id=plan.beat.beat_id,
            )
        if plan.remediation_to_save is not None:
            save_remediation_path(self._db, plan.remediation_to_save)

        graph = self._catalog.concept_graph
        raw_mastery = self._mastery_repo.get_mastery(user_id)
        mastery, declared_cbs, resurfaced_cbs = resolve_lesson_weave(
            self._catalog, session, raw_mastery, now=self._clock()
        )
        recent_events = list_widget_events(self._db, user_id=user_id, session_id=session.session_id, limit=5)
        max_diff = min(5, max(2, graph.get(plan.active_concept_id).difficulty + 1))

        deps = TutorDeps(
            user_id=user_id,
            session=session,
            beat=plan.beat,
            mastery=mastery,
            retrieval=SessionScopedRetrieval(self._retrieval, session.session_id),
            callbacks=declared_cbs + resurfaced_cbs,
            declared_callback_ids=[c.concept_id for c in declared_cbs],
            resurfaced_callback_ids=[c.concept_id for c in resurfaced_cbs],
            concept_graph=graph,
            mastery_store=self._mastery_repo,
            recent_widget_events=recent_events,
            widget_states=plan.progress.widget_states,
            active_remediation=plan.active_remediation,
            active_concept_id=plan.active_concept_id,
            user_action=action,
            user_message=plan.user_message,
            check_passed=plan.check_passed,
            demonstrated_concept_id=plan.demonstrated_concept_id,
            active_check=plan.active_check,
            needs_reassembly=plan.needs_reassembly,
            reassembly_completed=plan.reassembly_completed,
            reassembly_statement=plan.reassembly_statement,
            recommended_widget=plan.recommended_widget,
            max_difficulty=max_diff,
        )
        prompt = (
            plan.user_message.strip() or f"Learner action: {action} on beat {plan.beat.beat_id} ({plan.beat.title})."
        )
        execution = run_tutor_turn(deps=deps, user_prompt=prompt, model_port=self._model_port)
        append_lesson_turn(
            self._db,
            user_id=user_id,
            session_id=session.session_id,
            beat_id=plan.beat.beat_id,
            user_action=action,
            user_message=plan.user_message,
            tutor_turn=execution.turn,
            remediation_path_id=plan.active_remediation.path_id if plan.active_remediation else None,
            model_call_id=execution.call_record.call_id,
        )

    def start_or_resume(self, *, user_id: UserId, session_id: SessionId) -> LessonState:
        """Start a Session at Beat 1 or restore exact beat, turns, remediation, and widget state (§4.1)."""
        session, lesson = self._get_session_and_lesson(session_id)
        existing = get_lesson_progress(self._db, user_id=user_id, session_id=session_id)
        self._ensure_unlocked(user_id, session, existing)

        if existing is not None and list_lesson_turns(self._db, user_id=user_id, session_id=session_id):
            return self._build_state(user_id, session, lesson, existing)

        progress = existing or LessonProgress(
            user_id=user_id,
            session_id=session_id,
            current_beat_id=lesson.beats[0].beat_id,
            completed_beat_ids=[],
            widget_states={},
            updated_at=self._clock(),
        )
        plan = plan_start_turn(lesson, progress)
        self._run_planned_turn(user_id=user_id, session=session, action="start", plan=plan)
        return self._build_state(user_id, session, lesson, progress)

    def save_progress(
        self,
        *,
        user_id: UserId,
        session_id: SessionId,
        current_beat_id: BeatId | None = None,
        widget_states: dict[str, dict[str, Any]] | None = None,
    ) -> LessonProgress:
        """Persist beat position and widget control states continuously for one-click resume (§4.1)."""
        session, lesson = self._get_session_and_lesson(session_id)
        existing = get_lesson_progress(self._db, user_id=user_id, session_id=session_id)
        self._ensure_unlocked(user_id, session, existing)

        beat = find_beat(lesson, current_beat_id or (existing.current_beat_id if existing else lesson.beats[0].beat_id))
        progress = LessonProgress(
            user_id=user_id,
            session_id=session_id,
            current_beat_id=beat.beat_id,
            completed_beat_ids=list(existing.completed_beat_ids) if existing else [],
            widget_states=merge_widget_states(existing, widget_states),
            updated_at=self._clock(),
        )
        upsert_lesson_progress(self._db, progress)
        upsert_enrollment(
            self._db, user_id=user_id, track_id=session.track_id, session_id=session_id, beat_id=beat.beat_id
        )
        return progress

    def complete_non_test_session(self, *, user_id: UserId, session_id: SessionId) -> LessonState:
        """Mark an exercise-only (has_test=False) session completed to unlock the next linear session."""
        session, lesson = self._get_session_and_lesson(session_id)
        if session.has_test:
            raise ValueError(f"Session {session_id} has a post-class test; pass /test/{session_id} to complete it.")
        existing = get_lesson_progress(self._db, user_id=user_id, session_id=session_id)
        self._ensure_unlocked(user_id, session, existing)

        all_beats = [b.beat_id for b in lesson.beats]
        progress = (
            existing.model_copy(update={"completed_beat_ids": all_beats, "updated_at": self._clock()})
            if existing is not None
            else LessonProgress(
                user_id=user_id,
                session_id=session_id,
                current_beat_id=lesson.beats[-1].beat_id,
                completed_beat_ids=all_beats,
                widget_states={},
                updated_at=self._clock(),
            )
        )
        upsert_lesson_progress(self._db, progress)
        record_session_completion(
            self._db,
            user_id=user_id,
            session_id=session_id,
            completion_kind="lesson_completed",
            completed_at=self._clock(),
        )
        return self._build_state(user_id, session, lesson, progress)

    def submit_turn(
        self,
        *,
        user_id: UserId,
        session_id: SessionId,
        action: UserTurnAction,
        message: str = "",
        beat_id: BeatId | None = None,
        selected_choice: str | None = None,
    ) -> LessonState:
        """Process one learner action, update mastery/decomposition/progress, and emit a structured TutorTurn."""
        session, lesson = self._get_session_and_lesson(session_id)
        progress = get_lesson_progress(self._db, user_id=user_id, session_id=session_id)
        self._ensure_unlocked(user_id, session, progress)
        if progress is None:
            return self.start_or_resume(user_id=user_id, session_id=session_id)

        plan = plan_lesson_turn(
            graph=self._catalog.concept_graph,
            user_id=user_id,
            session=session,
            lesson=lesson,
            progress=progress,
            active_remediation=get_active_remediation_path(self._db, user_id=user_id, session_id=session_id),
            mastery=self._mastery_repo.get_mastery(user_id),
            recent_events=list_widget_events(self._db, user_id=user_id, session_id=session_id, limit=5),
            action=action,
            message=message,
            beat_id=beat_id,
            selected_choice=selected_choice,
        )
        self._run_planned_turn(user_id=user_id, session=session, action=action, plan=plan)
        if not session.has_test and plan.active_remediation is None:
            if all(b.beat_id in set(plan.progress.completed_beat_ids) for b in lesson.beats):
                record_session_completion(
                    self._db,
                    user_id=user_id,
                    session_id=session_id,
                    completion_kind="lesson_completed",
                    completed_at=self._clock(),
                )
        return self._build_state(user_id, session, lesson, plan.progress)
