"""The practice labs: what a learner decided about a real company, and the tutor when they ask about it."""

from __future__ import annotations

import logging
from collections.abc import Callable, Mapping
from dataclasses import replace
from datetime import UTC, datetime
from hashlib import sha256

from classroom.asking import PreparedAsk, as_turn, new_turn
from classroom.deps import ClassroomDeps
from classroom.models import ClassroomTurn, TutorAnswer
from classroom.passages import Passage
from classroom.service import ClassroomService, learner_name
from core.domain import DecisionBrief, LabId, LabSessionState, LabVerdict, TickerSymbol, UserId
from core.lab_milestones import LabMilestone, lab_milestone_after_session, lab_milestone_by_id
from core.loader import CurriculumCatalog
from core.progression import compute_curriculum_progression
from labs.builder import LAB_IDS, build_practice
from labs.errors import LabLockedError, UnknownCallError, UnknownLabError
from labs.library import get_baseline_snapshot, get_contrast_peer
from labs.models import DecisionUpdate, LabAskRequest, LabView, SavedDecision
from labs.practice import Practice
from labs.talk import page_for, read_talk
from persistence.classroom import SavedTurn
from persistence.db import Connection, Database
from persistence.lab_repo import LabRecord, LabRepository
from persistence.learner_lock import lock_lesson
from persistence.mastery_repo import MasteryRepository

_LOGGER = logging.getLogger(__name__)


class LabService:
    """Everything a practice page can do. Keeps nothing about a learner between calls."""

    def __init__(
        self,
        *,
        db: Database,
        catalog: CurriculumCatalog,
        classroom: ClassroomService,
        repo: LabRepository,
        mastery: MasteryRepository,
        clock: Callable[[], datetime] | None = None,
    ) -> None:
        self.model_port = classroom.model_port
        self.db = db
        self._db = db
        self._catalog = catalog
        self._classroom = classroom
        self._repo = repo
        self._mastery = mastery
        self._clock = clock or (lambda: datetime.now(UTC))

    def now(self) -> datetime:
        """Current time used for claims and timestamps."""
        return self._clock()

    def _load(self, conn: Connection, user_id: UserId, lab: LabMilestone) -> LabRecord:
        """What is saved about this learner, if they may be in this lab. It opens with the lesson before it."""
        record = self._repo.load(
            user_id=user_id, lab_id=lab.lab_id, after_session_id=lab.after_session_id, connection=conn
        )
        place = compute_curriculum_progression(
            self._catalog,
            completed_session_ids=[lab.after_session_id] if record.lesson_finished else [],
            completed_lab_ids=record.completed_lab_ids,
            unlock_all=record.unlock_all,
        ).get_lab(lab.lab_id)
        if not place.unlocked:
            after = self._catalog.get_session(lab.after_session_id)
            raise LabLockedError(lab.lab_id, after_session_id=after.session_id, after_title=after.name)
        return record

    def view(self, *, user_id: UserId, lab_id: LabId) -> LabView:
        """Everything saved about this learner in this lab. Reads only."""
        lab = _known(lab_id)
        with self._db.transaction() as conn:
            record = self._load(conn, user_id, lab)
        return _as_view(user_id, lab_id, record)

    def decide(self, *, user_id: UserId, lab_id: LabId, update: DecisionUpdate) -> LabView:
        """Save a decision, which finishes the lab. A later save about the same company replaces it."""
        lab, practice = _known(lab_id), build_practice(lab_id, update.ticker)
        questions = practice.decision.questions
        known = [{call.value for call in question.calls} for question in questions]
        if len(update.calls) != len(known) or any(c not in k for c, k in zip(update.calls, known, strict=True)):
            raise UnknownCallError(f"{lab_id} doesn't ask for {update.calls}.")
        now = self._clock()
        with self._db.transaction() as conn:
            lock_lesson(conn, user_id=user_id, session_id=lab_id, now_iso=now.isoformat())
            record = self._load(conn, user_id, lab)
            before = _latest(record).get(update.ticker)
            brief = self._repo.save_decision_brief(_brief(user_id, lab, update, before, now), connection=conn)
            self._repo.record_lab_completion(
                user_id=user_id, lab_id=lab_id, brief_id=brief.brief_id, completed_at=now, connection=conn
            )
            self._repo.save_anchor_company(user_id=user_id, ticker=update.ticker, now=now, connection=conn)
            if lab_id not in record.completed_lab_ids:
                self._remember(user_id, practice, update, now, conn)
            record = self._load(conn, user_id, lab)
        return _as_view(user_id, lab_id, record)

    def _remember(
        self, user_id: UserId, practice: Practice, update: DecisionUpdate, now: datetime, conn: Connection
    ) -> None:
        """A step answered right shows the learner still has its main idea. Only the first time through counts."""
        for key, picked in update.answers.items():
            step = practice.steps[int(key) - 1]
            if picked < len(step.question.choices) and step.question.choices[picked].correct:
                self._mastery.record_active_recall(
                    user_id=user_id,
                    concept_id=step.concept_ids[0],
                    source_id=practice.lab_id,
                    summary=f"Used it on {practice.company} in the step “{step.title}”.",
                    recorded_at=now,
                    connection=conn,
                )

    def prepare_ask(self, *, user_id: UserId, lab_id: LabId, request: LabAskRequest) -> PreparedAsk | ClassroomTurn:
        """Check a question and gather what the tutor may know. A question already answered gets the same answer."""
        lab, practice = _known(lab_id), build_practice(lab_id, request.ticker)
        with self._db.transaction() as conn:
            record = self._load(conn, user_id, lab)
        talk = read_talk(record.session, request.ticker)
        assert talk is not None
        if (answered := talk.answered(request.client_turn_id)) is not None:
            return as_turn(answered)
        page = page_for(practice, lab.title, request, talk.about(request))
        return self._classroom.prepare_beside(
            user_id=user_id,
            session_id=lab.after_session_id,
            request=request,
            page=page,
            stream_scope=f"lab:{lab_id}:{request.ticker}",
        )

    def search(self, ask: PreparedAsk, question: str) -> list[Passage]:
        """What the professor said about a question. Never raises."""
        return self._classroom.search(ask, question)

    def tutor_deps(self, ask: PreparedAsk, passages: list[Passage]) -> ClassroomDeps:
        """What the tutor and its checks work from."""
        return self._classroom.tutor_deps(ask, passages)

    def finalize_ask(
        self, ask: PreparedAsk, answer: TutorAnswer, passages: Mapping[str, Passage], *, model_call_id: str | None
    ) -> ClassroomTurn:
        """Keep a reply with the lab it belongs to. The learner gets it even if it can't be kept."""
        turn = new_turn(ask, answer, passages, model_call_id=model_call_id, now=self._clock())
        try:
            turn = self._keep(ask, turn)
        except Exception:
            _LOGGER.exception("LAB_TURN_NOT_SAVED: session=%s", ask.session_id)
        return as_turn(turn)

    def _keep(self, ask: PreparedAsk, turn: SavedTurn) -> SavedTurn:
        lab, request = lab_milestone_after_session(ask.session_id), ask.request
        assert lab is not None and isinstance(request, LabAskRequest)
        with self._db.transaction() as conn:
            lock_lesson(conn, user_id=ask.user_id, session_id=lab.lab_id, now_iso=turn.created_at.isoformat())
            before = self._repo.get_lab_session(user_id=ask.user_id, lab_id=lab.lab_id, connection=conn)
            state = LabSessionState(
                user_id=ask.user_id,
                lab_id=lab.lab_id,
                anchor_ticker=request.ticker,
                peer_ticker=get_contrast_peer(request.ticker, lab.lab_id),
                visual_state=before.visual_state if before else {},
                updated_at=turn.created_at,
            )
            talk = read_talk(state, request.ticker)
            assert talk is not None
            if (existing := talk.answered(turn.client_turn_id)) is not None:
                return existing
            said = [*talk.about(request), turn]
            talk = replace(talk, decision=said) if request.calls else replace(talk, steps=said)
            self._repo.save_lab_session(
                state.model_copy(update={"visual_state": talk.saved_in(state)}), connection=conn
            )
            return turn


def _known(lab_id: LabId) -> LabMilestone:
    lab = lab_milestone_by_id(lab_id)
    if lab is None or lab_id not in LAB_IDS:
        raise UnknownLabError(f"There is no practice lab called {lab_id!r}.")
    return lab


def _latest(record: LabRecord) -> dict[TickerSymbol, DecisionBrief]:
    """The latest decision about each company, oldest first."""
    return {brief.ticker: brief for brief in sorted(record.decisions, key=lambda brief: brief.updated_at)}


def _as_view(user_id: UserId, lab_id: LabId, record: LabRecord) -> LabView:
    talk = read_talk(record.session)
    newest_first = sorted(_latest(record).values(), key=lambda brief: brief.updated_at, reverse=True)
    return LabView(
        lab_id=lab_id,
        learner=learner_name(user_id),
        finished=lab_id in record.completed_lab_ids,
        company=record.company,
        decisions=[_as_saved(brief) for brief in newest_first],
        talk=talk.shown() if talk else None,
    )


def _as_saved(brief: DecisionBrief) -> SavedDecision:
    calls = [brief.verdict.primary_call, brief.verdict.secondary_call]
    return SavedDecision(
        ticker=brief.ticker,
        calls=[call for call in calls if call],
        change_mind=brief.falsifier,
        decided_at=brief.updated_at,
    )


def _brief(
    user_id: UserId, lab: LabMilestone, update: DecisionUpdate, before: DecisionBrief | None, now: datetime
) -> DecisionBrief:
    """The decision as it is stored. What an earlier one held beyond that stays with it."""
    verdict = LabVerdict(
        primary_call=update.calls[0], secondary_call=update.calls[1] if len(update.calls) > 1 else None
    )
    same_calls = before is not None and before.verdict == verdict
    made_from = sha256(f"{user_id}|{lab.lab_id}|{update.ticker}".encode()).hexdigest()[:24]
    return DecisionBrief(
        brief_id=before.brief_id if before else f"brief.{made_from}",
        user_id=user_id,
        lab_id=lab.lab_id,
        class_number=lab.class_number,
        ticker=update.ticker,
        peer_ticker=get_contrast_peer(update.ticker, lab.lab_id),
        verdict=verdict,
        evidence_pills=get_baseline_snapshot(update.ticker, lab.lab_id).evidence_pills,
        falsifier=update.change_mind or (before.falsifier if before and same_calls else ""),
        trap_outcomes=before.trap_outcomes if before else [],
        revision_count=(before.revision_count + (not same_calls)) if before else 0,
        created_at=before.created_at if before else now,
        updated_at=now,
    )
