"""Lesson orchestration service connecting TutorAgent, turn planner, progression, and SQL state (§4.1, §5)."""

from __future__ import annotations

from collections.abc import Callable, Sequence
from datetime import UTC, datetime
from typing import Any

from agent.history import finalize_turn_persistence, prepare_planned_turn_deps
from agent.ladder_persistence import ensure_ladder_beat_anchors
from agent.ladder_state import initial_step_beat_id
from agent.lesson_ops import (
    grade_pending_check,
    hydrate_lesson_state,
    hydrate_live_mounts,
    load_unlocked_session,
    persist_non_test_completion,
    persist_progress_checkpoint,
)
from agent.lesson_state import LessonState, SessionLockedError, UnknownSessionError
from agent.ports import ModelPort
from agent.turn_planner import PlannedTurn, plan_lesson_turn, plan_start_turn
from agent.tutor import run_tutor_turn
from agent.tutor_stream import PreparedTurn
from agent.tutor_types import LadderCommand, TurnVisualContext, TutorTurnExecution, ViewportMode
from agent.tutor_v3 import run_tutor_v3_turn
from core.domain import BeatId, ConceptId, Lesson, LessonProgress, RungNumber, Session, SessionId, UserId, WidgetMount
from core.loader import CurriculumCatalog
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

    def hydrate_stream_mounts(
        self, user_id: UserId, prepared: PreparedTurn, mounts: Sequence[WidgetMount]
    ) -> list[WidgetMount]:
        """Hydrate live ConceptMap mounts before SSE pre-prose visual frames emit."""
        callbacks = tuple(dict.fromkeys((*prepared.deps.declared_callback_ids, *prepared.deps.resurfaced_callback_ids)))
        return hydrate_live_mounts(
            mounts, self._catalog, self._mastery_repo, user_id, self._clock(), prepared.deps.beat.concept_id, callbacks
        )

    def _load_unlocked_session(
        self, user_id: UserId, session_id: SessionId
    ) -> tuple[Session, Lesson, LessonProgress | None]:
        return load_unlocked_session(self._db, self._catalog, user_id=user_id, session_id=session_id)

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
        visual_context: TurnVisualContext | None = None,
    ) -> PreparedTurn:
        ensure_ladder_beat_anchors(self._db, lesson)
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
            lesson=lesson,
            viewport=viewport,
            total_beats=len(lesson.rungs) if lesson.pedagogy_version == "v2_ladder" else len(lesson.beats),
            visual_context=visual_context,
        )
        return PreparedTurn(session, lesson, action, plan, deps, prompt, history, client_turn_id)

    def finalize_prepared_turn(
        self, *, user_id: UserId, prepared: PreparedTurn, execution: TutorTurnExecution
    ) -> LessonState:
        """Persist turn outcome, deterministic mastery updates, and session completion after model succeeds."""
        cid = prepared.client_turn_id
        sid = prepared.session.session_id
        if not (cid and has_client_turn_id(self._db, user_id=user_id, session_id=sid, client_turn_id=cid)):
            finalize_turn_persistence(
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
                deps=prepared.deps,
                recent_events=prepared.deps.recent_widget_events,
                client_turn_id=cid,
            )
        progress = get_lesson_progress(self._db, user_id=user_id, session_id=sid) or prepared.plan.progress
        return self._build_state(user_id, prepared.session, prepared.lesson, progress)

    def execute_prepared_turn(self, user_id: UserId, prepared: PreparedTurn) -> LessonState:
        """Execute a prepared sync turn and persist its outcome."""
        runner = run_tutor_v3_turn if prepared.lesson.pedagogy_version == "v2_ladder" else run_tutor_turn
        execution = runner(
            deps=prepared.deps,
            user_prompt=prepared.prompt,
            model_port=self._model_port,
            message_history=prepared.message_history,
        )
        return self.finalize_prepared_turn(user_id=user_id, prepared=prepared, execution=execution)

    _execute_prepared = execute_prepared_turn

    def prepare_start_or_resume(self, *, user_id: UserId, session_id: SessionId) -> PreparedTurn | LessonState:
        """Load session and return resumed state or a prepared Step/Rung 1 start turn."""
        session, lesson, existing = self._load_unlocked_session(user_id, session_id)
        if existing is not None and list_lesson_turns(self._db, user_id=user_id, session_id=session_id):
            return self._build_state(user_id, session, lesson, existing)
        progress = existing or LessonProgress(
            user_id=user_id,
            session_id=session_id,
            current_beat_id=initial_step_beat_id(lesson),
            completed_beat_ids=[],
            widget_states={},
            updated_at=self._clock(),
        )
        return self._prepare_planned_turn(
            user_id=user_id, session=session, lesson=lesson, action="start", plan=plan_start_turn(lesson, progress)
        )

    def start_or_resume(self, *, user_id: UserId, session_id: SessionId) -> LessonState:
        """Start a Session at Step/Rung 1 or restore exact position, turns, remediation, and visual state (§4.1)."""
        prepared = self.prepare_start_or_resume(user_id=user_id, session_id=session_id)
        return self.execute_prepared_turn(user_id, prepared) if isinstance(prepared, PreparedTurn) else prepared

    def save_progress(
        self,
        *,
        user_id: UserId,
        session_id: SessionId,
        current_beat_id: BeatId | None = None,
        widget_states: dict[str, dict[str, Any]] | None = None,
        active_rung: RungNumber | None = None,
    ) -> LessonProgress:
        """Persist beat/rung position and widget control states continuously for one-click resume (§4.1)."""
        session, lesson, existing = self._load_unlocked_session(user_id, session_id)
        return persist_progress_checkpoint(
            self._db,
            now=self._clock(),
            user_id=user_id,
            session=session,
            lesson=lesson,
            existing=existing,
            current_beat_id=current_beat_id,
            widget_states=widget_states,
            active_rung=active_rung,
        )

    def complete_non_test_session(self, *, user_id: UserId, session_id: SessionId) -> LessonState:
        """Mark an exercise-only (has_test=False) session completed to unlock the next linear session."""
        session, lesson, existing = self._load_unlocked_session(user_id, session_id)
        if session.has_test:
            raise ValueError("This lesson ends with a short test. Pass the short test to finish the lesson.")
        progress = persist_non_test_completion(
            self._db, now=self._clock(), user_id=user_id, session=session, lesson=lesson, existing=existing
        )
        return self._build_state(user_id, session, lesson, progress)

    def preflight_submitted_turn(
        self, *, user_id: UserId, session_id: SessionId, client_turn_id: str | None = None
    ) -> BeatId | LessonState:
        """Validate session access and idempotency before SSE headers commit, returning current BeatId or replay state."""
        session, lesson, progress = self._load_unlocked_session(user_id, session_id)
        if (
            progress is not None
            and client_turn_id
            and has_client_turn_id(self._db, user_id=user_id, session_id=session_id, client_turn_id=client_turn_id)
        ):
            return self._build_state(user_id, session, lesson, progress)
        return progress.current_beat_id if progress is not None else initial_step_beat_id(lesson)

    def prepare_submitted_turn(
        self,
        *,
        user_id: UserId,
        session_id: SessionId,
        action: UserTurnAction,
        message: str = "",
        beat_id: BeatId | None = None,
        rung: RungNumber | None = None,
        concept_id: ConceptId | None = None,
        ladder_command: LadderCommand | None = None,
        selected_choice: str | None = None,
        viewport: ViewportMode = "split",
        client_turn_id: str | None = None,
        visual_context: TurnVisualContext | None = None,
    ) -> PreparedTurn | LessonState:
        """Validate access, grade pending check, plan step/rung transition, and prefetch context for one turn."""
        session, lesson, progress = self._load_unlocked_session(user_id, session_id)
        if progress is None:
            return self.start_or_resume(user_id=user_id, session_id=session_id)
        if client_turn_id and has_client_turn_id(
            self._db, user_id=user_id, session_id=session_id, client_turn_id=client_turn_id
        ):
            return self._build_state(user_id, session, lesson, progress)

        active_rem = get_active_remediation_path(self._db, user_id=user_id, session_id=session_id)
        check_grade = (
            grade_pending_check(
                catalog=self._catalog,
                lesson=lesson,
                progress=progress,
                active_remediation=active_rem,
                learner_answer=message,
                selected_choice=selected_choice,
                model_port=self._model_port,
                session_id=session_id,
            )
            if action == "answer_check"
            else None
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
            rung=rung,
            concept_id=concept_id,
            ladder_command=ladder_command,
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
            visual_context=visual_context,
        )

    def submit_turn(self, **kwargs: Any) -> LessonState:
        """Process one learner action, update mastery/decomposition/progress, and emit a structured TutorTurn."""
        prepared = self.prepare_submitted_turn(**kwargs)
        if not isinstance(prepared, PreparedTurn):
            return prepared
        return self._execute_prepared(kwargs["user_id"], prepared)
