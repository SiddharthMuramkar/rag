"""Writes down everything the tutor may know on one turn (SPEC 8.2), with outside text fenced off as information."""

from __future__ import annotations

import re
from collections.abc import Collection, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import TYPE_CHECKING

from agent.ai_libraries import load_ai_libraries
from classroom.asked_for import settings_asked_about
from classroom.library import Picture, content_words
from classroom.models import AskKind, TutorAnswer
from classroom.passages import Passage
from classroom.progress import Settings, legal_settings, right_choice
from classroom.routing import Route
from classroom.settings import plain_number
from core.dag import ConceptGraph
from core.domain import Concept, ConceptId, Session, SessionId, Track
from core.domain.scene_cards import Scene
from core.domain.steps import LessonStep, StepLesson
from core.scene.state import describe_scene, scene_scope, scene_takeaway

if TYPE_CHECKING:
    from pydantic_ai.messages import ModelMessage

PROMPT_VERSION = "tutor_v4"
PROMPT_PATH = Path(__file__).resolve().parent / "prompts" / f"{PROMPT_VERSION}.md"
TURNS_REMEMBERED = 4  # a question and a reply each, so the last eight messages
MAX_IDEAS_LISTED = 24
_LESSON_NUMBER = re.compile(r"^\d+[A-Za-z]?\.\s*")
_NAME_BREAK = re.compile(r"\s(?:&|vs\.?|and)\s|[/(),:]")
_LOST = (
    "This step has not landed, and the explanations so far are the reason. Drop them. Take one smaller step with a "
    "new everyday example, and go back to the idea underneath. Say less, not more."
)
_UPSET = (
    "They may be having a hard time. Leave the lesson, the picture and any suggestions alone. Answer the person first, "
    "kindly and in a few plain sentences, then point them to people who can really help. If anyone could be in danger, "
    "say to call the local emergency number now."
)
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


def as_data(text: str) -> str:
    """Stop outside text from closing its block or opening another one."""
    return text.replace("<", "‹").replace(">", "›")


def plain_title(title: str) -> str:
    """A lesson's name without its number: the tutor never says lesson codes."""
    return _LESSON_NUMBER.sub("", title)


def _named_in(message: str, concepts: ConceptGraph) -> list[Concept]:
    """Ideas a question names outright: by initials ("WACC"), or by a name of two words or more ("balance sheet").

    A single everyday word such as "tax" or "price" is not enough. A wrong match would make the tutor put off
    a question it could answer.
    """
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
            # Several ideas may use the same initials. They belong to the one that has them in its name.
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
    """Sort the course's ideas into met and ahead, and spot a question about one that has not been taught yet.

    `soon` is what the later steps of this lesson teach. `order` is every lesson in course order.
    """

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


def build_instructions(session: Session, course: Track, lesson: StepLesson) -> str:
    """The part that is the same for every question in a lesson, so the provider can cache it."""
    places = ("First", "Then", "Last")
    parts = [f'- {place}: "{s.title}" Afterwards: {s.goal}' for place, s in zip(places, lesson.steps, strict=True)]
    card = [
        "# This lesson",
        f'"{session.name}", in the course "{course.title}". The professor calls it "{plain_title(session.title)}".',
        "Its three parts:",
        *parts,
    ]
    return load_prompt() + "\n\n" + "\n".join(card)


def _other_settings(scene: Scene, now: Settings) -> list[str]:
    """What the caption would say if a control were somewhere else, so the tutor never has to guess a result."""
    lines: list[str] = []
    here = scene_takeaway(scene, scene_scope(scene, now))
    for control in scene.controls:
        options: list[object]
        if control.type == "slider":
            span = control.max - control.min
            options = [control.min + span * share for share in (0, 0.25, 0.5, 0.75, 1)]
        elif control.type == "switch":
            options = [not now[control.id]]
        else:
            options = [option.value for option in control.options]
        seen = {now[control.id]}
        for option in options:
            there = legal_settings(scene, {**now, control.id: option})
            value = there[control.id]
            caption = scene_takeaway(scene, scene_scope(scene, there))
            if value in seen or caption == here:
                continue
            seen.add(value)
            shown = value if isinstance(value, str) else plain_number(float(value))
            if control.type == "switch":
                shown = "on" if value else "off"
            lines.append(f'- `{control.id}` at {shown}: "{caption.replace("**", "")}"')
    return lines


def _question_block(step: LessonStep, picks: list[int]) -> list[str]:
    right = right_choice(step)
    lines = [f'Question on the page: "{step.question.prompt}"']
    for i, choice in enumerate(step.question.choices):
        lines.append(f'- "{choice.text}"' + (" (this is the right one)" if i == right else ""))
    if not picks:
        lines.append("They have not answered it yet. Unless they ask you outright, don't say which answer is right.")
        return lines
    last = step.question.choices[picks[-1]]
    verdict = "right" if last.correct else "wrong"
    lines.append(f'They picked "{last.text}", which is {verdict}. The page told them: "{last.reply}"')
    if len(picks) > 1 and last.correct:
        lines.append("They got there after picking a wrong answer first.")
    return lines


def _page_block(facts: TurnFacts) -> str:
    step = facts.step
    lines = [f'The page they are on: "{step.title}"', *step.opening, "", describe_scene(step.scene, facts.settings)]
    if elsewhere := _other_settings(step.scene, facts.settings):
        lines += ["What the caption says at other settings:", *elsewhere]
    if asked := settings_asked_about(facts.message, step.scene, facts.settings):
        lines += ["What it says at the numbers in their question, if that's what they mean:", *asked]
    lines += ["", *_question_block(step, facts.picks)]
    if step.notes:
        lines += ["", f"Where the facts on this page come from (for you, not to read out): {step.notes}"]
    if step.clip:
        lines.append("There is a short clip of the professor explaining this under the picture.")
    return "<page>\n" + "\n".join(lines) + "\n</page>"


def _ideas_block(ideas: Ideas) -> str:
    lines = [f"Ideas they have met: {', '.join(ideas.met) or 'none yet'}."]
    if ideas.met:
        lines.append("Those are textbook names. The lessons use plainer words, so don't assume they know the terms.")
    if ideas.ahead:
        lines.append(f"Ideas they have not met yet: {', '.join(ideas.ahead)}.")
    if ideas.asked_early:
        lines.append(f"Their question touches: {'; '.join(ideas.asked_early)}.")
    return "<learner_knows>\n" + "\n".join(lines) + "\n</learner_knows>"


def list_passages(passages: Sequence[Passage]) -> str:
    """Lecture passages with the ids a reply cites them by."""
    return "\n\n".join(f"[{p.source.chunk_id}] {as_data(p.source.title)}\n{as_data(p.text)}" for p in passages)


def _situation(facts: TurnFacts) -> str:
    lines: list[str] = []
    if facts.kind == "simpler":
        lines.append(
            f'They have already read the simpler version on the page: "{facts.step.simpler}" It did not help. Explain '
            "the same idea with a different everyday object, in two or three short sentences and no finance words."
        )
    elif facts.kind == "example":
        lines.append(
            "They asked for an example. Give one small, concrete example from ordinary life with round numbers. "
            "Don't reuse the one on the page or any you have already used here."
        )
    elif facts.kind == "deeper":
        lines.append("They want to go deeper. Take this idea one level further: why it works, or where it breaks.")
    if facts.route.upset:
        lines.append(_UPSET)
    elif facts.route.lost:
        lines.append(_LOST)
    lines.append(f"Word limit for this reply: {facts.route.word_limit}.")
    return "<this_turn>\n" + "\n".join(lines) + "\n</this_turn>"


def build_turn_prompt(facts: TurnFacts) -> str:
    """Everything that changes from one question to the next. The learner's own words always come last."""
    blocks = [_page_block(facts), _ideas_block(facts.ideas)]
    if facts.passages:
        blocks.append("<lecture_passages>\n" + list_passages(facts.passages) + "\n</lecture_passages>")
    if facts.pictures:
        offered = [f'- {p.ref.session_id}, step {p.ref.step}: "{p.title}" {p.goal}' for p in facts.pictures]
        blocks.append("<other_pictures>\n" + "\n".join(offered) + "\n</other_pictures>")
    blocks.append(_situation(facts))
    blocks.append(f"<learner_message>\n{as_data(facts.message)}\n</learner_message>")
    return "\n\n".join(blocks)


def build_history(turns: Sequence[tuple[str, TutorAnswer]]) -> list[ModelMessage]:
    """The last few questions and replies, oldest first, in the shape the model answers in."""
    load_ai_libraries()  # opening the lesson may be loading them in another thread right now
    from pydantic_ai.messages import ModelRequest, ModelResponse, TextPart, UserPromptPart

    history: list[ModelMessage] = []
    for question, answer in turns[-TURNS_REMEMBERED:]:
        asked = f"<learner_message>\n{as_data(question)}\n</learner_message>"
        history.append(ModelRequest(parts=[UserPromptPart(content=asked)]))
        history.append(ModelResponse(parts=[TextPart(content=answer.model_dump_json())]))
    return history
