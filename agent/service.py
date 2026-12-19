"""Lesson orchestration service connecting TutorAgent, turn planner, progression, and SQL state (§4.1, §5)."""

from __future__ import annotations

from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any

from agent.check_grader import CheckGradeResult, grade_check_answer
from agent.history import finalize_turn_persistence, prepare_planned_turn_deps
from agent.lesson_ops import (
    compute_user_progression,
    hydrate_lesson_state,
    persist_non_test_completion,
    persist_progress_checkpoint,
)
from agent.lesson_state import LessonState, SessionLockedError, UnknownSessionError
from agent.ports import ModelPort
from agent.turn_planner import PlannedTurn, plan_lesson_turn, plan_start_turn, resolve_pending_check
from agent.tutor import run_tutor_turn
from agent.tutor_stream import PreparedTurn
from agent.tutor_types import TutorTurnExecution, ViewportMode
from core.domain import BeatId, Lesson, LessonProgress, Session, SessionId, UserId
from core.loader import CurriculumCatalog
from core.progression import CurriculumProgression
from persistence.db import Database
from persistence.lessons import UserTurnAction, get_lesson_progress, has_client_turn_id, list_lesson_turns
from persistence.mastery_repo import MasteryRepository
from persistence.remediation import get_active_remediation_path
from persistence.widget_events import list_widget_events
from retrieval.service import RetrievalService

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

    @property
    def model_port(self) -> ModelPort:
        return self._model_port

    def _get_session_and_lesson(self, session_id: SessionId) -> tuple[Session, Lesson]:
        try:
            return self._catalog.get_session(session_id), self._catalog.get_lesson(session_id)
        except KeyError as exc:
            raise UnknownSessionError(f"Unknown session_id: {session_id!r}") from exc

    def _progression(self, user_id: UserId) -> CurriculumProgression:
        return compute_user_progression(self._db, self._catalog, user_id)

    def _ensure_unlocked(self, user_id: UserId, session: Session, existing: LessonProgress | None) -> None:
        if existing is not None:
            return
        sp = self._progression(user_id).get_session(session.session_id)
        if not sp.unlocked:
            raise SessionLockedError(session.session_id, [], locked_reason=sp.locked_reason)

    def _build_state(self, user_id: UserId, session: Session, lesson: Lesson, progress: LessonProgress) -> LessonState:
        return hydrate_lesson_state(
            self._db,
            catalog=self._catalog,
            mastery_repo=self._mastery_repo,
            now=self._clock(),
            user_id=user_id,
            session=session,
            lesson=lesson,
            progress=progress,
        )

    def _prepare_planned_turn(
        self,
        *,
        user_id: UserId,
        session: Session,
        lesson: Lesson,
        action: UserTurnAction,
        plan: PlannedTurn,
        viewport: ViewportMode = "split",
        client_turn_id: str | None = None,
    ) -> PreparedTurn:
        deps, prompt, history = prepare_planned_turn_deps(
            self._db,
            catalog=self._catalog,
            retrieval=self._retrieval,
            mastery_repo=self._mastery_repo,
            now=self._clock(),
            user_id=user_id,
            session=session,
            action=action,
            plan=plan,
            viewport=viewport,
            total_beats=len(lesson.beats),
        )
        return PreparedTurn(session, lesson, action, plan, deps, prompt, history, client_turn_id)

    def finalize_prepared_turn(
        self, *, user_id: UserId, prepared: PreparedTurn, execution: TutorTurnExecution
    ) -> LessonState:
        """Persist turn outcome, deterministic mastery updates, and session completion after model succeeds."""
        cid = prepared.client_turn_id
        if cid and has_client_turn_id(
            self._db, user_id=user_id, session_id=prepared.session.session_id, client_turn_id=cid
        ):
            latest_prog = get_lesson_progress(self._db, user_id=user_id, session_id=prepared.session.session_id)
            return self._build_state(user_id, prepared.session, prepared.lesson, latest_prog or prepared.plan.progress)
        entry = finalize_turn_persistence(
            self._db,
            catalog=self._catalog,
            mastery_repo=self._mastery_repo,
            now=self._clock(),
            user_id=user_id,
            session=prepared.session,
            lesson=prepared.lesson,
            action=prepared.action,
            plan=prepared.plan,
            execution=execution,
            client_turn_id=cid,
        )
        if entry is None:
            latest_prog = get_lesson_progress(self._db, user_id=user_id, session_id=prepared.session.session_id)
            return self._build_state(user_id, prepared.session, prepared.lesson, latest_prog or prepared.plan.progress)
        return self._build_state(user_id, prepared.session, prepared.lesson, prepared.plan.progress)

    def _execute_prepared(self, user_id: UserId, prepared: PreparedTurn) -> LessonState:
        execution = run_tutor_turn(
            deps=prepared.deps,
            user_prompt=prepared.prompt,
            model_port=self._model_port,
            message_history=prepared.message_history,
        )
        return self.finalize_prepared_turn(user_id=user_id, prepared=prepared, execution=execution)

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
        prepared = self._prepare_planned_turn(
            user_id=user_id, session=session, lesson=lesson, action="start", plan=plan_start_turn(lesson, progress)
        )
        return self._execute_prepared(user_id, prepared)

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
        return persist_progress_checkpoint(
            self._db,
            now=self._clock(),
            user_id=user_id,
            session=session,
            lesson=lesson,
            existing=existing,
            current_beat_id=current_beat_id,
            widget_states=widget_states,
        )

    def complete_non_test_session(self, *, user_id: UserId, session_id: SessionId) -> LessonState:
        """Mark an exercise-only (has_test=False) session completed to unlock the next linear session."""
        session, lesson = self._get_session_and_lesson(session_id)
        if session.has_test:
            raise ValueError("This lesson ends with a short test. Pass the short test to finish the lesson.")
        existing = get_lesson_progress(self._db, user_id=user_id, session_id=session_id)
        self._ensure_unlocked(user_id, session, existing)
        progress = persist_non_test_completion(
            self._db, now=self._clock(), user_id=user_id, session=session, lesson=lesson, existing=existing
        )
        return self._build_state(user_id, session, lesson, progress)

    def prepare_submitted_turn(
        self,
        *,
        user_id: UserId,
        session_id: SessionId,
        action: UserTurnAction,
        message: str = "",
        beat_id: BeatId | None = None,
        selected_choice: str | None = None,
        viewport: ViewportMode = "split",
        client_turn_id: str | None = None,
    ) -> PreparedTurn | LessonState:
        """Validate access, grade pending check, plan beat transition, and prefetch context for one turn."""
        session, lesson = self._get_session_and_lesson(session_id)
        progress = get_lesson_progress(self._db, user_id=user_id, session_id=session_id)
        self._ensure_unlocked(user_id, session, progress)
        if progress is None:
            return self.start_or_resume(user_id=user_id, session_id=session_id)
        if client_turn_id and has_client_turn_id(
            self._db, user_id=user_id, session_id=session_id, client_turn_id=client_turn_id
        ):
            return self._build_state(user_id, session, lesson, progress)

        active_rem = get_active_remediation_path(self._db, user_id=user_id, session_id=session_id)
        check_grade: CheckGradeResult | None = None
        if action == "answer_check":
            pending_check, pending_cid = resolve_pending_check(
                self._catalog.concept_graph, lesson, progress, active_rem
            )
            if pending_check is not None:
                check_grade = grade_check_answer(
                    check=pending_check,
                    concept=self._catalog.concept_graph.get(pending_cid),
                    learner_answer=message,
                    selected_choice=selected_choice,
                    model_port=self._model_port,
                    session_id=session_id,
                )

        plan = plan_lesson_turn(
            graph=self._catalog.concept_graph,
            user_id=user_id,
            session=session,
            lesson=lesson,
            progress=progress,
            active_remediation=active_rem,
            mastery=self._mastery_repo.get_mastery(user_id),
            recent_events=list_widget_events(self._db, user_id=user_id, session_id=session_id, limit=5),
            action=action,
            message=message,
            beat_id=beat_id,
            selected_choice=selected_choice,
            check_grade=check_grade,
        )
        return self._prepare_planned_turn(
            user_id=user_id,
            session=session,
            lesson=lesson,
            action=action,
            plan=plan,
            viewport=viewport,
            client_turn_id=client_turn_id,
        )

    def submit_turn(
        self,
        *,
        user_id: UserId,
        session_id: SessionId,
        action: UserTurnAction,
        message: str = "",
        beat_id: BeatId | None = None,
        selected_choice: str | None = None,
        viewport: ViewportMode = "split",
        client_turn_id: str | None = None,
    ) -> LessonState:
        """Process one learner action, update mastery/decomposition/progress, and emit a structured TutorTurn."""
        prepared = self.prepare_submitted_turn(
            user_id=user_id,
            session_id=session_id,
            action=action,
            message=message,
            beat_id=beat_id,
            selected_choice=selected_choice,
            viewport=viewport,
            client_turn_id=client_turn_id,
        )
        return prepared if not isinstance(prepared, PreparedTurn) else self._execute_prepared(user_id, prepared)
