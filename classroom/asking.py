"""One question on its way to the tutor, and the reply on its way back into storage."""

from __future__ import annotations

import json
import logging
from collections.abc import Collection, Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import TYPE_CHECKING
from uuid import uuid4

from pydantic import ValidationError

from classroom.citations import sanitize_source_ref
from classroom.context import TurnFacts
from classroom.models import AskRequest, ClassroomTurn, TutorAnswer
from classroom.passages import Passage, SearchScope
from classroom.progress import Settings, legal_settings
from core.domain import ConceptId, SessionId, UserId
from core.domain.scene_cards import Scene
from core.domain.steps import LessonStep
from core.lessons import LessonLibrary
from core.loader import CurriculumCatalog
from persistence.classroom import LAST_STEP, LearnerRecord, SavedTurn

if TYPE_CHECKING:
    from pydantic_ai.messages import ModelMessage

_LOGGER = logging.getLogger(__name__)
_BUTTON_QUESTIONS = {
    "simpler": "Explain it simpler",
    "example": "Show me an example",
    "deeper": "Go deeper",
    "breakdown": "Break this down",
}
_SEARCHED_KINDS = frozenset({"ask", "deeper"})


@dataclass(frozen=True)
class AskedPage:
    """The page a question is about, and what has happened on it so far. A practice lab brings its own.

    `reached` is how far they are in the lesson it belongs to, and `ahead` is what the rest of that lesson teaches.
    Without `pictures`, the tutor answers in words and brings nothing in from other lessons.
    """

    step: LessonStep
    instructions: str
    positions: Mapping[str, object]
    picks: Sequence[int]
    turns: Sequence[SavedTurn]
    reached: int = LAST_STEP
    ahead: Collection[ConceptId] = ()
    pictures: bool = True
    allow_breakdown: bool = True
    breakdown_instructions: str | None = None


@dataclass(frozen=True)
class PreparedAsk:
    """A question that has been checked and routed, with everything the tutor needs except the lecture passages.

    With a `refusal`, the tutor isn't asked: the learner reads that sentence and the written simpler explanation.
    With a `fixed_reply`, the tutor isn't asked: those exact paragraphs are saved and shown as the reply.
    """

    user_id: UserId
    session_id: SessionId
    request: AskRequest
    instructions: str
    facts: TurnFacts
    history: list[ModelMessage]
    scope: SearchScope
    stream_scope: str = ""
    claim_owner: str | None = None
    joined_inflight: bool = False
    refusal: str | None = None
    fixed_reply: tuple[str, ...] | None = None
    breakdown_instructions: str | None = None

    @property
    def wants_passages(self) -> bool:
        """Whether to search the lectures first. A simpler version or an example comes from the step itself."""
        return self.request.kind in _SEARCHED_KINDS


def question_text(request: AskRequest) -> str:
    """The question as the conversation shows it: the learner's words, or the button they pressed."""
    return request.message or _BUTTON_QUESTIONS[request.kind]


def ideas_met(
    catalog: CurriculumCatalog,
    lessons: LessonLibrary,
    record: LearnerRecord,
    *,
    order: Sequence[SessionId],
    here: SessionId,
    step: int,
) -> list[ConceptId]:
    """Every idea taught so far, oldest first: finished lessons, steps reached elsewhere, and this page."""
    met: dict[ConceptId, None] = {}
    for session_id in order:
        saved, finished = record.progress.get(session_id), session_id in record.completed
        if session_id == here or not (saved or finished):
            continue
        if session_id in lessons:
            reached = LAST_STEP if finished or saved is None else saved.step
            taught = [cid for s in lessons.get(session_id).steps[:reached] for cid in s.concept_ids]
        else:  # finished before this lesson was rewritten
            taught = [cid for objective in catalog.get_objectives(session_id) for cid in objective.concept_ids]
        met.update(dict.fromkeys(taught))
    now = dict.fromkeys(cid for s in lessons.get(here).steps[:step] for cid in s.concept_ids)
    return [cid for cid in met if cid not in now] + list(now)


def new_turn(
    ask: PreparedAsk, answer: TutorAnswer, passages: Mapping[str, Passage], *, model_call_id: str | None, now: datetime
) -> SavedTurn:
    """The reply in the shape it is stored in, with the sources it named."""
    sources = [passages[cid].source for cid in answer.cited_chunk_ids if cid in passages]
    return SavedTurn(
        turn_id=f"cturn.{uuid4().hex[:16]}",
        session_id=ask.session_id,
        step=ask.request.step,
        kind=ask.request.kind,
        question=question_text(ask.request),
        answer={
            "answer": answer.model_dump(mode="json"),
            "sources": [source.model_dump(mode="json") for source in sources],
        },
        model_call_id=model_call_id,
        client_turn_id=ask.request.client_turn_id,
        created_at=now,
    )


def _validate_turn_data(data: Mapping[str, object], *, ref: str) -> ClassroomTurn:
    """Validate a stored or cached turn, isolating corrupt breakdown JSON cleanly to breakdown=None (Layer 7)."""
    try:
        turn = ClassroomTurn.model_validate(data)
    except ValidationError:
        answer = data.get("answer")
        if isinstance(answer, Mapping) and answer.get("breakdown") is not None:
            _LOGGER.warning("CLASSROOM_BREAKDOWN_UNREADABLE: degraded breakdown to None for %s", ref)
            turn = ClassroomTurn.model_validate({**data, "answer": {**answer, "breakdown": None}})
        else:
            raise
    return turn.model_copy(update={"sources": [sanitize_source_ref(s) for s in turn.sources]})


def as_turn(saved: SavedTurn) -> ClassroomTurn:
    """The stored reply in the shape the page shows it in, with sanitized non-video citations."""
    return _validate_turn_data(
        {
            "turn_id": saved.turn_id,
            "client_turn_id": saved.client_turn_id,
            "step": saved.step,
            "kind": saved.kind,
            "question": saved.question,
            "answer": saved.answer.get("answer"),
            "sources": saved.answer.get("sources", []),
            "created_at": saved.created_at,
        },
        ref=saved.turn_id,
    )


def parse_cached_turn(raw_json: str) -> ClassroomTurn:
    """Parse a turn cached in tutor_turn_claims, dropping legacy 'clip' keys and sanitizing citations."""
    data = json.loads(raw_json)
    if isinstance(data, dict):
        data.pop("clip", None)
        return _validate_turn_data(data, ref=str(data.get("turn_id", "cached")))
    turn = ClassroomTurn.model_validate(data)
    return turn.model_copy(update={"sources": [sanitize_source_ref(s) for s in turn.sources]})


def resolve_active_breakdown(
    turns: Sequence[SavedTurn], turn_id: str | None, positions: Mapping[str, object]
) -> tuple[Scene | None, Settings | None]:
    """Resolve a learner's active breakdown widget from their saved lesson turns."""
    saved = next((t for t in turns if t.turn_id == turn_id), None) if turn_id else None
    if saved is None:
        return None, None
    try:
        scene = as_turn(saved).answer.breakdown
    except ValidationError:
        return None, None
    return (scene, legal_settings(scene, positions)) if scene is not None else (None, None)


def readable_turns(saved: Sequence[SavedTurn]) -> list[ClassroomTurn]:
    """The conversation so far. A reply this version can't read is reported and left out."""
    turns: list[ClassroomTurn] = []
    for one in saved:
        try:
            turns.append(as_turn(one))
        except ValidationError:
            _LOGGER.exception("CLASSROOM_TURN_UNREADABLE: skipped turn_id=%s", one.turn_id)
    return turns
