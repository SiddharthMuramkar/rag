"""The classroom: what a learner has done in a lesson, and what the tutor needs when they ask something."""

from __future__ import annotations

import logging
from collections.abc import Callable, Mapping
from dataclasses import replace
from datetime import UTC, datetime
from hashlib import sha256

from agent.ports import ModelPort
from classroom.admission import admit_ask
from classroom.ask_prep import gather_ask, prepare_lesson_ask
from classroom.asking import AskedPage, PreparedAsk, as_turn, new_turn, readable_turns
from classroom.deps import ClassroomDeps
from classroom.errors import LessonLockedError, NotAtTheEndError, UnknownLessonError
from classroom.evidence import record_evidence
from classroom.library import PictureLibrary
from classroom.models import AskRequest, ClassroomTurn, ClassroomView, FinishFirst, ProgressUpdate, TutorAnswer
from classroom.passages import Passage, find_passages
from classroom.progress import merge_progress, shown_progress, steps_done
from classroom.visit_memory import VisitMemory, auto_add_lesson_formulas, auto_add_step_formulas, load_visit_memory
from classroom.warmup import FIRST_PLACE_WITH_WARMUP, pick_warmup
from core.domain import Session, SessionId, UserId
from core.domain.steps import StepLesson
from core.lessons import LessonLibrary
from core.loader import CurriculumCatalog
from core.progression import SessionProgression, compute_curriculum_progression, ordered_catalog_sessions
from persistence.classroom import LAST_STEP, ClassroomRepository, ClassroomVisit, LearnerRecord, SavedProgress
from persistence.db import Connection, Database
from persistence.formula_repo import FormulaRepository
from persistence.mastery_repo import MasteryRepository
from persistence.misconception_repo import MisconceptionRepository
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
        formula_repo: FormulaRepository | None = None,
        misconception_repo: MisconceptionRepository | None = None,
        clock: Callable[[], datetime] | None = None,
    ) -> None:
        self.model_port, self.db = model_port, db
        self._repo, self._catalog, self._lessons = ClassroomRepository(db), catalog, lessons
        self._retrieval, self._mastery = retrieval, mastery_repo
        self._formulas = formula_repo or FormulaRepository(db)
        self._misconceptions = misconception_repo or MisconceptionRepository(db)
        self._clock = clock or (lambda: datetime.now(UTC))
        self._pictures = PictureLibrary(lessons, catalog.concept_graph)
        self._order = [s.session_id for s in ordered_catalog_sessions(catalog)]
        self._sessions = {s.session_id: s for s in catalog.sessions}
        self._courses = {t.track_id: t for t in catalog.tracks}

    def now(self) -> datetime:
        """Current time used for claims and timestamps."""
        return self._clock()

    def _find(self, session_id: SessionId) -> tuple[Session, StepLesson]:
        if session_id not in self._sessions or session_id not in self._lessons:
            raise UnknownLessonError(session_id)
        return self._sessions[session_id], self._lessons.get(session_id)

    def _place(self, session: Session, record: LearnerRecord) -> SessionProgression:
        """Where this lesson sits in the course, or LessonLockedError."""
        prog = compute_curriculum_progression(
            self._catalog, completed_session_ids=record.completed.keys(), unlock_all=record.unlock_all
        )
        place = prog.get_session(session.session_id)
        if record.opened_before or place.unlocked:
            return place
        before = self._sessions[place.previous_session_id or session.session_id]
        finish = FinishFirst(id=before.session_id, title=before.name)
        raise LessonLockedError(session.session_id, locked_reason=place.locked_reason, finish_first=finish)

    def _memory(self, visit: ClassroomVisit, session_id: SessionId) -> VisitMemory | None:
        if self._order.index(session_id) < FIRST_PLACE_WITH_WARMUP:
            return None
        return load_visit_memory(visit, formula_repo=self._formulas, misconception_repo=self._misconceptions)

    def _view(
        self,
        user_id: UserId,
        session: Session,
        lesson: StepLesson,
        record: LearnerRecord,
        memory: VisitMemory | None,
        now: datetime,
    ) -> ClassroomView:
        place, finished = self._place(session, record), session.session_id in record.completed
        warmup = pick_warmup(
            session.session_id,
            lesson_order=self._order,
            lessons=self._lessons,
            progress=record.progress,
            completed=record.completed,
            mastery=memory.mastery if memory else None,
            formulas=memory.formulas if memory else None,
            active_misconceptions=memory.active_misconceptions if memory else None,
            now=now,
        )
        return ClassroomView(
            session_id=session.session_id,
            learner=learner_name(user_id),
            **shown_progress(lesson, record.progress.get(session.session_id), finished=finished),
            turns=readable_turns(record.turns),
            finished=finished,
            has_test=session.has_test,
            next_session_id=place.next_session_id,
            next_session_title=place.next_session_title,
            warmup=warmup,
        )

    def view(self, *, user_id: UserId, session_id: SessionId) -> ClassroomView:
        """Everything saved about this learner in this lesson. Reads only."""
        session, lesson = self._find(session_id)
        now = self._clock()
        with self._repo.visit(user_id, session_id) as visit:
            record, memory = visit.load(), self._memory(visit, session_id)
        return self._view(user_id, session, lesson, record, memory, now)

    def save_progress(self, *, user_id: UserId, session_id: SessionId, update: ProgressUpdate) -> ClassroomView:
        """Merge what the page knows into what is saved, grade it, and record what happened for the first time."""
        session, lesson = self._find(session_id)
        now = self._clock()
        with self._repo.visit(user_id, session_id, writing_at=now) as visit:
            record = visit.load()
            self._place(session, record)
            finished = session_id in record.completed
            elsewhere = max((p.updated_at for sid, p in record.progress.items() if sid != session_id), default=None)
            merged = merge_progress(
                lesson, record.progress.get(session_id), update, now=now, finished=finished, elsewhere=elsewhere
            )
            visit.save_progress(merged.progress)
            if not (finished and record.opened_before):  # a finished lesson keeps its place, whatever is saved later
                self._save_place(visit, lesson, merged.progress, is_here=not update.is_lone_answer)
            record_evidence(
                self._mastery, self._catalog.concept_graph, visit, lesson, merged, misconceptions=self._misconceptions
            )
            done = [lesson.steps[n - 1] for n in steps_done(lesson, merged.progress)]
            auto_add_step_formulas(visit, lesson, done, now=now, formula_repo=self._formulas)
            memory = self._memory(visit, session_id)
        progress = {**record.progress, session_id: merged.progress}
        return self._view(user_id, session, lesson, replace(record, opened_before=True, progress=progress), memory, now)

    def _save_place(self, visit: ClassroomVisit, lesson: StepLesson, saved: SavedProgress, *, is_here: bool = True) -> None:  # fmt: skip
        visit.save_place(saved, step=lesson.steps[saved.step - 1], done_steps=steps_done(lesson, saved), is_here=is_here)  # fmt: skip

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
            auto_add_lesson_formulas(visit, lesson, now=now, formula_repo=self._formulas)
            memory = self._memory(visit, session_id)
        return self._view(user_id, session, lesson, record, memory, now)

    def prepare_ask(self, *, user_id: UserId, session_id: SessionId, request: AskRequest) -> PreparedAsk | ClassroomTurn:  # fmt: skip
        """Check a question and gather what the tutor may know. A question already answered gets the same answer."""
        session, _ = self._find(session_id)
        now = self._clock()
        with self._repo.visit(user_id, session_id) as visit:
            record, answered = visit.load(), visit.find_turn(request.client_turn_id)
            self._place(session, record)
            if answered is not None:
                return as_turn(answered)
            ask = prepare_lesson_ask(visit.conn, self._lessons, self._courses[session.track_id], session_id, user_id, request, now=now, catalog=self._catalog, session=session, record=record, pictures=self._pictures, order=self._order)  # fmt: skip
        return self._admit(ask, check_saved=True)

    def prepare_beside(self, *, user_id: UserId, session_id: SessionId, request: AskRequest, page: AskedPage, stream_scope: str | None = None) -> PreparedAsk | ClassroomTurn:  # fmt: skip
        """The same for a question asked on a page that follows this lesson, such as a practice lab."""
        session, _ = self._find(session_id)
        with self._repo.visit(user_id, session_id) as visit:
            record = visit.load()
        ask = gather_ask(catalog=self._catalog, lessons=self._lessons, pictures=self._pictures, order=self._order, user_id=user_id, session=session, course=self._courses[session.track_id], record=record, request=request, page=page, stream_scope=stream_scope or f"lesson:{session_id}")  # fmt: skip
        return self._admit(ask, check_saved=False)

    def _admit(self, ask: PreparedAsk, *, check_saved: bool) -> PreparedAsk | ClassroomTurn:
        def _find_saved(conn: Connection) -> str | None:
            saved = ClassroomVisit(self.db, conn, ask.user_id, ask.session_id).find_turn(ask.request.client_turn_id)
            return as_turn(saved).model_dump_json() if saved is not None else None

        return admit_ask(self.db, ask, now=self._clock(), find_saved_turn=_find_saved if check_saved else None)

    def search(self, ask: PreparedAsk, question: str) -> list[Passage]:
        """What the professor said about a question. Never raises."""
        return find_passages(self._retrieval, question, ask.scope, about=ask.facts.step.title)

    def tutor_deps(self, ask: PreparedAsk, passages: list[Passage]) -> ClassroomDeps:
        """What the tutor and its checks work from."""
        return ClassroomDeps(instructions=ask.instructions, facts=replace(ask.facts, passages=passages), search=lambda q: self.search(ask, q))  # fmt: skip

    def finalize_ask(self, ask: PreparedAsk, answer: TutorAnswer, passages: Mapping[str, Passage], *, model_call_id: str | None) -> ClassroomTurn:  # fmt: skip
        """Save a reply. If the same question was answered in the meantime, the first answer stands."""
        now = self._clock()
        turn = new_turn(ask, answer, passages, model_call_id=model_call_id, now=now)
        try:
            with self._repo.visit(ask.user_id, ask.session_id, writing_at=now) as visit:
                turn = visit.add_turn(turn)
        except Exception:  # the learner is waiting for a reply we already have, so a storage fault must not eat it
            _LOGGER.exception("CLASSROOM_TURN_NOT_SAVED: session=%s", ask.session_id)
        return as_turn(turn)
