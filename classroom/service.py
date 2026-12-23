"""The classroom: what a learner has done in a lesson, and what the tutor needs when they ask something."""

from __future__ import annotations

import logging
from collections.abc import Callable, Mapping
from dataclasses import replace
from datetime import UTC, datetime
from hashlib import sha256

from agent.ports import ModelPort
from classroom.asking import AskedPage, PreparedAsk, as_turn, ideas_met, new_turn, question_text, readable_turns
from classroom.context import TurnFacts, build_history, build_instructions, find_ideas
from classroom.deps import ClassroomDeps
from classroom.errors import LessonLockedError, NotAtTheEndError, UnknownLessonError
from classroom.evidence import record_evidence
from classroom.inflight import is_inflight
from classroom.library import PictureLibrary
from classroom.limits import check_limit
from classroom.models import (
    AskRequest,
    ClassroomTurn,
    ClassroomView,
    FinishFirst,
    PictureRef,
    ProgressUpdate,
    TutorAnswer,
)
from classroom.passages import Passage, SearchScope, find_passages
from classroom.progress import legal_settings, merge_progress, shown_progress, step_key, steps_done
from classroom.routing import choose_route
from classroom.warmup import pick_warmup
from core.domain import Session, SessionId, UserId
from core.domain.steps import StepLesson
from core.lessons import LessonLibrary
from core.loader import CurriculumCatalog
from core.progression import SessionProgression, compute_curriculum_progression, ordered_catalog_sessions
from persistence.classroom import LAST_STEP, ClassroomRepository, ClassroomVisit, LearnerRecord, SavedProgress
from persistence.db import Database
from persistence.mastery_repo import MasteryRepository
from persistence.tutor_usage import read_usage, record_question
from retrieval.ports import RetrievalPort

_LOGGER = logging.getLogger(__name__)


def learner_name(user_id: UserId) -> str:
    """A stable made-up name for a learner, safe to keep on a shared device."""
    return sha256(f"classroom:{user_id}".encode()).hexdigest()[:16]


class ClassroomService:
    """Everything the lesson page can do. Keeps nothing about a learner between calls."""

    def __init__(
        self,
        *,
        db: Database,
        catalog: CurriculumCatalog,
        lessons: LessonLibrary,
        retrieval: RetrievalPort,
        model_port: ModelPort,
        mastery_repo: MasteryRepository,
        clock: Callable[[], datetime] | None = None,
    ) -> None:
        self.model_port = model_port
        self._repo = ClassroomRepository(db)
        self._catalog = catalog
        self._lessons = lessons
        self._retrieval = retrieval
        self._mastery = mastery_repo
        self._clock = clock or (lambda: datetime.now(UTC))
        self._pictures = PictureLibrary(lessons, catalog.concept_graph)
        self._order = [session.session_id for session in ordered_catalog_sessions(catalog)]
        self._sessions = {session.session_id: session for session in catalog.sessions}
        self._courses = {track.track_id: track for track in catalog.tracks}

    def _find(self, session_id: SessionId) -> tuple[Session, StepLesson]:
        if session_id not in self._sessions or session_id not in self._lessons:
            raise UnknownLessonError(session_id)
        return self._sessions[session_id], self._lessons.get(session_id)

    def _place(self, session: Session, record: LearnerRecord) -> SessionProgression:
        """Where this lesson sits in the course, or LessonLockedError. A lesson is open once the one before it is
        finished, and stays open for anyone who has ever been in it."""
        progression = compute_curriculum_progression(
            self._catalog,
            completed_session_ids=record.completed.keys(),
            unlock_all=record.unlock_all,
        )
        place = progression.get_session(session.session_id)
        if record.opened_before or place.unlocked:
            return place
        before = self._sessions[place.previous_session_id or session.session_id]
        raise LessonLockedError(
            session.session_id,
            locked_reason=place.locked_reason,
            finish_first=FinishFirst(id=before.session_id, title=before.name),
        )

    def _view(self, user_id: UserId, session: Session, lesson: StepLesson, record: LearnerRecord) -> ClassroomView:
        place = self._place(session, record)
        finished = session.session_id in record.completed
        return ClassroomView(
            session_id=session.session_id,
            learner=learner_name(user_id),
            **shown_progress(lesson, record.progress.get(session.session_id), finished=finished),
            turns=readable_turns(record.turns),
            finished=finished,
            has_test=session.has_test,
            next_session_id=place.next_session_id,
            next_session_title=place.next_session_title,
            warmup=pick_warmup(
                session.session_id,
                lesson_order=self._order,
                lessons=self._lessons,
                progress=record.progress,
                completed=record.completed,
            ),
        )

    def view(self, *, user_id: UserId, session_id: SessionId) -> ClassroomView:
        """Everything saved about this learner in this lesson. Reads only."""
        session, lesson = self._find(session_id)
        with self._repo.visit(user_id, session_id) as visit:
            record = visit.load()
        return self._view(user_id, session, lesson, record)

    def save_progress(self, *, user_id: UserId, session_id: SessionId, update: ProgressUpdate) -> ClassroomView:
        """Merge what the page knows into what is saved, grade it, and record what happened for the first time."""
        session, lesson = self._find(session_id)
        now = self._clock()
        with self._repo.visit(user_id, session_id, writing_at=now) as visit:
            record = visit.load()
            self._place(session, record)
            finished = session_id in record.completed
            merged = merge_progress(
                lesson,
                record.progress.get(session_id),
                update,
                now=now,
                finished=finished,
                elsewhere=max((p.updated_at for sid, p in record.progress.items() if sid != session_id), default=None),
            )
            visit.save_progress(merged.progress)
            if not (finished and record.opened_before):  # a finished lesson keeps its place, whatever is saved later
                self._save_place(visit, lesson, merged.progress, is_here=not update.is_lone_answer)
            record_evidence(self._mastery, self._catalog.concept_graph, visit, lesson, merged)
        progress = {**record.progress, session_id: merged.progress}
        return self._view(user_id, session, lesson, replace(record, opened_before=True, progress=progress))

    def _save_place(
        self, visit: ClassroomVisit, lesson: StepLesson, saved: SavedProgress, *, is_here: bool = True
    ) -> None:
        step = lesson.steps[saved.step - 1]
        visit.save_place(saved, step=step, done_steps=steps_done(lesson, saved), is_here=is_here)

    def finish(self, *, user_id: UserId, session_id: SessionId) -> ClassroomView:
        """Mark a lesson finished once its last step has been reached, which opens the next one. Safe to repeat."""
        session, lesson = self._find(session_id)
        now = self._clock()
        with self._repo.visit(user_id, session_id, writing_at=now) as visit:
            record = visit.load()
            self._place(session, record)
            if session_id not in record.completed:
                saved = record.progress.get(session_id)
                if saved is None or saved.step < LAST_STEP:
                    raise NotAtTheEndError("Go through all three steps first. Then you can finish the lesson.")
                visit.complete("lesson_completed", now)
                self._save_place(visit, lesson, saved.model_copy(update={"updated_at": now}))
                record = replace(record, completed={**record.completed, session_id: now})
        return self._view(user_id, session, lesson, record)

    def prepare_ask(
        self, *, user_id: UserId, session_id: SessionId, request: AskRequest
    ) -> PreparedAsk | ClassroomTurn:
        """Check a question and gather what the tutor may know. A question already answered gets the same answer."""
        session, lesson = self._find(session_id)
        with self._repo.visit(user_id, session_id) as visit:
            record, answered = visit.load(), visit.find_turn(request.client_turn_id)
        self._place(session, record)
        if answered is not None:
            return as_turn(answered)
        step = lesson.steps[request.step - 1]
        saved, key = record.progress.get(session_id), step_key(step)
        page = AskedPage(
            step=step,
            instructions=build_instructions(session, self._courses[session.track_id], lesson),
            positions={**(saved.positions.get(key, {}) if saved else {}), **request.positions},
            picks=saved.answers[key].picks if saved and key in saved.answers else [],
            turns=record.turns,
            reached=request.step,
            ahead={cid for later in lesson.steps[request.step :] for cid in later.concept_ids},
        )
        return self._admit(self._gather(user_id, session, record, request, page), check_saved=True)

    def prepare_beside(
        self, *, user_id: UserId, session_id: SessionId, request: AskRequest, page: AskedPage
    ) -> PreparedAsk:
        """The same for a question asked on a page that follows this lesson, such as a practice lab."""
        session, _ = self._find(session_id)
        with self._repo.visit(user_id, session_id) as visit:
            record = visit.load()
        admitted = self._admit(self._gather(user_id, session, record, request, page), check_saved=False)
        assert isinstance(admitted, PreparedAsk)
        return admitted

    def _admit(self, ask: PreparedAsk, *, check_saved: bool) -> PreparedAsk | ClassroomTurn:
        """Apply limits and count the question only once it is known to be new and allowed."""
        if is_inflight(ask.user_id, ask.session_id, ask.request.client_turn_id):
            return ask
        now = self._clock()
        with self._repo.visit(ask.user_id, ask.session_id) as visit:
            asked = read_usage(visit.conn, ask.user_id, now)
            if check_saved and (answered := visit.find_turn(ask.request.client_turn_id)) is not None:
                return as_turn(answered)
            decision = check_limit(ask.facts.route, asked, now)
            if decision.refusal is not None:
                return replace(ask, refusal=decision.refusal)
            if decision.fixed_reply is not None:
                return replace(ask, fixed_reply=decision.fixed_reply)
            record_question(
                visit.conn,
                ask.user_id,
                now,
                careful=decision.route.call_site == "tutor_deep",
                extra=decision.extra,
            )
            return replace(ask, facts=replace(ask.facts, route=decision.route))

    def _gather(
        self, user_id: UserId, session: Session, record: LearnerRecord, request: AskRequest, page: AskedPage
    ) -> PreparedAsk:
        """Everything the tutor may know about one question, except the lecture passages."""
        here, course = session.session_id, self._courses[session.track_id]
        met = ideas_met(self._catalog, self._lessons, record, order=self._order, here=here, step=page.reached)
        facts = TurnFacts(
            step=page.step,
            kind=request.kind,
            message=question_text(request),
            settings=legal_settings(page.step.scene, page.positions),
            picks=[pick for pick in page.picks if pick < len(page.step.question.choices)],
            route=choose_route(request.kind, request.message, [t for t in page.turns if t.step == request.step]),
            ideas=find_ideas(
                self._catalog.concept_graph,
                met=met,
                soon=page.ahead,
                course=course,
                message=request.message,
                here=here,
                order=self._order,
            ),
            pictures=self._pictures.find(request.message, here=PictureRef(session_id=here, step=request.step))
            if page.pictures
            else [],
        )
        return PreparedAsk(
            user_id=user_id,
            session_id=here,
            request=request,
            instructions=page.instructions,
            facts=facts,
            history=build_history([(turn.question, turn.answer) for turn in readable_turns(page.turns)]),
            scope=SearchScope(
                session_id=here,
                track_id=session.track_id,
                earlier_track_ids=[t.track_id for t in self._catalog.tracks if t.number < course.number],
            ),
        )

    def search(self, ask: PreparedAsk, question: str) -> list[Passage]:
        """What the professor said about a question. Never raises."""
        return find_passages(self._retrieval, question, ask.scope, about=ask.facts.step.title)

    def tutor_deps(self, ask: PreparedAsk, passages: list[Passage]) -> ClassroomDeps:
        """What the tutor and its checks work from."""
        return ClassroomDeps(
            instructions=ask.instructions,
            facts=replace(ask.facts, passages=passages),
            search=lambda question: self.search(ask, question),
        )

    def finalize_ask(
        self, ask: PreparedAsk, answer: TutorAnswer, passages: Mapping[str, Passage], *, model_call_id: str | None
    ) -> ClassroomTurn:
        """Save a reply. If the same question was answered in the meantime, the first answer stands."""
        now = self._clock()
        turn = new_turn(ask, answer, passages, model_call_id=model_call_id, now=now)
        try:
            with self._repo.visit(ask.user_id, ask.session_id, writing_at=now) as visit:
                turn = visit.add_turn(turn)
        except Exception:  # the learner is waiting for a reply we already have, so a storage fault must not eat it
            _LOGGER.exception("CLASSROOM_TURN_NOT_SAVED: session=%s", ask.session_id)
        return as_turn(turn)
