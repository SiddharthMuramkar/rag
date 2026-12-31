"""Writes down everything the tutor may know on one turn (SPEC 8.2), with outside text fenced off as information."""

from __future__ import annotations

import re
from collections.abc import Collection, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import TYPE_CHECKING

from agent.ai_libraries import load_ai_libraries
from classroom.context_blocks import (
    active_breakdown_block,
    ideas_block,
    page_block,
    situation_block,
)
from classroom.context_blocks import as_data as as_data
from classroom.context_blocks import list_passages as list_passages
from classroom.library import Picture, content_words
from classroom.models import AskKind, TutorAnswer
from classroom.passages import Passage
from classroom.progress import Settings
from classroom.routing import Route
from core.dag import ConceptGraph
from core.domain import Concept, ConceptId, Session, SessionId, Track
from core.domain.scene_cards import Scene
from core.domain.steps import LessonStep, StepLesson

if TYPE_CHECKING:
    from pydantic_ai.messages import ModelMessage

PROMPT_VERSION = "tutor_v4"
PROMPT_PATH = Path(__file__).resolve().parent / "prompts" / f"{PROMPT_VERSION}.md"
BREAKDOWN_PROMPT_VERSION = "breakdown_v1"
BREAKDOWN_PROMPT_PATH = Path(__file__).resolve().parent / "prompts" / f"{BREAKDOWN_PROMPT_VERSION}.md"
TURNS_REMEMBERED = 4  # a question and a reply each, so the last eight messages
MAX_IDEAS_LISTED = 24
_LESSON_NUMBER = re.compile(r"^\d+[A-Za-z]?\.\s*")
_NAME_BREAK = re.compile(r"\s(?:&|vs\.?|and)\s|[/(),:]")
_INITIALS_IN_CAPITALS = frozenset({"ev", "pv", "fv", "vc"})
_PRICE_TO_EARNINGS = re.compile(r"\bP\.?/?E\b|\bp/?e(?= (?:ratio|multiple|of|is)\b)")


@dataclass(frozen=True)
class Ideas:
    """Which ideas the learner has met, which are still ahead, and which of those their question touches."""

    met: list[str]
    ahead: list[str]
    asked_early: list[str]


@dataclass(frozen=True)
class TurnFacts:
    """What one question arrives with, before anything is looked up."""

    step: LessonStep
    kind: AskKind
    message: str
    settings: Settings
    picks: list[int]
    route: Route
    ideas: Ideas
    passages: list[Passage] = field(default_factory=list)
    pictures: list[Picture] = field(default_factory=list)
    active_breakdown: Scene | None = None
    breakdown_positions: Settings | None = None


def plain_title(title: str) -> str:
    """A lesson's name without its number: the tutor never says lesson codes."""
    return _LESSON_NUMBER.sub("", title)


def _named_in(message: str, concepts: ConceptGraph) -> list[Concept]:
    """Ideas a question names outright: by initials ("WACC"), or by a name of two words or more ("balance sheet")."""
    asked = set(content_words(message))
    tokens = set(re.findall(r"[a-z&/]{3,}", message.lower()))
    if message != message.upper():  # two letters mean something only when they stand out as capitals
        tokens |= {pair.lower() for pair in re.findall(r"\b[A-Z]{2}\b", message)} & _INITIALS_IN_CAPITALS
    if _PRICE_TO_EARNINGS.search(message):
        tokens.add("p/e")
    named: dict[ConceptId, Concept] = {}
    by_initials: dict[str, Concept] = {}
    for concept in concepts.all_concepts():
        parts = [set(content_words(part)) for part in _NAME_BREAK.split(concept.name)]
        if any(len(part) >= 2 and part <= asked for part in parts):
            named[concept.concept_id] = concept
        for short in concept.abbreviations:
            if short.lower() in tokens and (short not in by_initials or f"({short})" in concept.name):
                by_initials[short] = concept
    named.update({concept.concept_id: concept for concept in by_initials.values()})
    return list(named.values())


def find_ideas(
    concepts: ConceptGraph,
    *,
    met: Sequence[ConceptId],
    soon: Collection[ConceptId],
    course: Track,
    message: str,
    here: SessionId,
    order: Sequence[SessionId],
) -> Ideas:
    """Sort the course's ideas into met and ahead, and spot a question about one that has not been taught yet."""

    def where(concept: Concept) -> str:
        lesson = concept.introduced_in_session_id
        if concept.concept_id in soon:
            return f"{concept.name} (coming up in this lesson)"
        if lesson is None or lesson not in order or lesson == here:
            return concept.name
        is_later = order.index(lesson) > order.index(here)
        return f"{concept.name} ({'coming later in the course' if is_later else 'from an earlier lesson they skipped'})"

    known = set(met)
    ahead = [c.name for c in concepts.all_concepts() if c.track_id == course.track_id and c.concept_id not in known]
    return Ideas(
        met=[concepts.get(cid).name for cid in met if cid in concepts][-MAX_IDEAS_LISTED:],
        ahead=ahead[:MAX_IDEAS_LISTED],
        asked_early=[where(c) for c in _named_in(message, concepts) if c.concept_id not in known][:2],
    )


def load_prompt() -> str:
    """The tutor's voice and rules, kept in a file people can read and review."""
    return PROMPT_PATH.read_text(encoding="utf-8").strip()


def load_breakdown_prompt() -> str:
    """The breakdown tutor's voice and LeanBreakdown6 rules, kept in a cacheable prompt file."""
    return BREAKDOWN_PROMPT_PATH.read_text(encoding="utf-8").strip()


def _lesson_card(session: Session, course: Track, lesson: StepLesson) -> str:
    parts = [
        f'- {p}: "{s.title}" Afterwards: {s.goal}' for p, s in zip(("First", "Then", "Last"), lesson.steps, strict=True)
    ]
    header = f'"{session.name}", in the course "{course.title}". The professor calls it "{plain_title(session.title)}".'
    return "\n".join(["# This lesson", header, "Its three parts:", *parts])


def build_instructions(session: Session, course: Track, lesson: StepLesson) -> str:
    """The part that is the same for every question in a lesson, so the provider can cache it."""
    return f"{load_prompt()}\n\n{_lesson_card(session, course, lesson)}"


def build_breakdown_instructions(session: Session, course: Track, lesson: StepLesson) -> str:
    """Cacheable lesson-scoped instructions for `breakdown_tutor`."""
    return f"{load_breakdown_prompt()}\n\n{_lesson_card(session, course, lesson)}"


def build_turn_prompt(facts: TurnFacts) -> str:
    """Everything that changes from one question to the next. The learner's own words always come last."""
    blocks = [page_block(facts)]
    if (active := active_breakdown_block(facts)) is not None:
        blocks.append(active)
    blocks.append(ideas_block(facts.ideas))
    if facts.passages:
        blocks.append("<lecture_passages>\n" + list_passages(facts.passages) + "\n</lecture_passages>")
    if facts.pictures:
        offered = [f'- {p.ref.session_id}, step {p.ref.step}: "{p.title}" {p.goal}' for p in facts.pictures]
        blocks.append("<other_pictures>\n" + "\n".join(offered) + "\n</other_pictures>")
    blocks.append(situation_block(facts))
    blocks.append(f"<learner_message>\n{as_data(facts.message)}\n</learner_message>")
    return "\n\n".join(blocks)


def build_history(turns: Sequence[tuple[str, TutorAnswer]]) -> list[ModelMessage]:
    """The last few questions and replies, oldest first, projected onto the 5-field routine shape (no breakdown)."""
    load_ai_libraries()  # opening the lesson may be loading them in another thread right now
    from pydantic_ai.messages import ModelRequest, ModelResponse, TextPart, UserPromptPart

    history: list[ModelMessage] = []
    for question, answer in turns[-TURNS_REMEMBERED:]:
        asked = f"<learner_message>\n{as_data(question)}\n</learner_message>"
        history.append(ModelRequest(parts=[UserPromptPart(content=asked)]))
        history.append(ModelResponse(parts=[TextPart(content=answer.model_dump_json(exclude={"breakdown"}))]))
    return history
