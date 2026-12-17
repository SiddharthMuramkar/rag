"""Lesson orchestration service connecting TutorAgent, turn planner, and SQL state (§4.1, §5)."""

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
from core.domain import (
    BeatId,
    Lesson,
    LessonProgress,
    Session,
    SessionId,
    UserId,
)
from core.loader import CurriculumCatalog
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
from persistence.remediation import (
    get_active_remediation_path,
    list_remediation_paths,
    save_remediation_path,
)
from persistence.widget_events import list_widget_events
from retrieval.service import RetrievalService, SessionScopedRetrieval

__all__ = [
    "LessonState",
    "SessionLockedError",
    "TutorLessonService",
    "UnknownSessionError",
]


class TutorLessonService:
    """Stateless-per-turn orchestrator for interactive lessons, decomposition, and exact resume."""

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

    def _ensure_unlocked(self, user_id: UserId, session: Session, existing: LessonProgress | None) -> None:
        if existing is not None:
            return
        mastery = self._mastery_repo.get_mastery(user_id)
        objectives = self._catalog.get_objectives(session.session_id)
        unlocked, missing = self._catalog.concept_graph.is_session_unlockable(session, objectives, mastery)
        if not unlocked:
            raise SessionLockedError(session.session_id, missing)

    def _build_state(self, user_id: UserId, session: Session, lesson: Lesson, progress: LessonProgress) -> LessonState:
        turns = list_lesson_turns(self._db, user_id=user_id, session_id=session.session_id)
        active_rem = get_active_remediation_path(self._db, user_id=user_id, session_id=session.session_id)
        rem_history = list_remediation_paths(self._db, user_id=user_id, session_id=session.session_id)
        raw_mastery = self._mastery_repo.get_mastery(user_id)
        mastery, callbacks, resurfaced = resolve_lesson_weave(self._catalog, session, raw_mastery, now=self._clock())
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

        first_beat = lesson.beats[0]
        progress = existing or LessonProgress(
            user_id=user_id,
            session_id=session_id,
            current_beat_id=first_beat.beat_id,
            completed_beat_ids=[],
            widget_states={},
            updated_at=datetime.now(UTC),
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
        merged = merge_widget_states(existing, widget_states)

        progress = LessonProgress(
            user_id=user_id,
            session_id=session_id,
            current_beat_id=beat.beat_id,
            completed_beat_ids=list(existing.completed_beat_ids) if existing else [],
            widget_states=merged,
            updated_at=datetime.now(UTC),
        )
        upsert_lesson_progress(self._db, progress)
        upsert_enrollment(
            self._db,
            user_id=user_id,
            track_id=session.track_id,
            session_id=session_id,
            beat_id=beat.beat_id,
        )
        return progress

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

        active_rem = get_active_remediation_path(self._db, user_id=user_id, session_id=session_id)
        mastery = self._mastery_repo.get_mastery(user_id)
        recent_events = list_widget_events(self._db, user_id=user_id, session_id=session_id, limit=5)

        plan = plan_lesson_turn(
            graph=self._catalog.concept_graph,
            user_id=user_id,
            session=session,
            lesson=lesson,
            progress=progress,
            active_remediation=active_rem,
            mastery=mastery,
            recent_events=recent_events,
            action=action,
            message=message,
            beat_id=beat_id,
            selected_choice=selected_choice,
        )
        self._run_planned_turn(user_id=user_id, session=session, action=action, plan=plan)
        return self._build_state(user_id, session, lesson, plan.progress)
