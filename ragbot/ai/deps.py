"""Typed dependencies of the four agents, and how each renders into the prompt.

Each agent's dynamic instructions render its deps into clearly delimited blocks, for example
``<excerpt n="1" chunk_id="..." source_kind="slide" module="...">text</excerpt>``,
``<lesson_context>{json}</lesson_context>`` or ``<widget_interaction>{json}</widget_interaction>``.
A live model reads them as context. The offline models (``ragbot.ai.offline_models``) parse the same
blocks back, so they see exactly what a live model would and nothing else. The tag names live here
and nowhere else.

Text inside a block (a learner's question, an answer, an excerpt) is ``neutralize``-d: every block tag
in it, opening or closing, is broken, so no text can open, close or fake a block.
"""

from __future__ import annotations

import dataclasses
import html
import json
import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any, Literal, get_args

from ragbot.a2ui_contract import CalculatorPreset, WidgetName
from ragbot.answer import RetrievedChunk, Turn
from ragbot.config import Settings
from ragbot.corpus_index import module_label
from ragbot.course.models import LessonSpec, PostClassQuestionItem, WidgetInteractionEvent
from ragbot.retrieval.base import Retriever

# What a lesson turn asks of the tutor: every course TurnAction, plus the two v2 lesson actions (SPEC 7.2), the warm
# lesson welcome and the learner's "I don't understand" button. The course API accepts those two from V2-M4 on.
TutorAction = Literal[
    "welcome_lesson",
    "start_step",
    "user_message",
    "widget_interaction",
    "still_confused",
    "advance_step",
    "remediate",
]
TUTOR_ACTIONS: tuple[TutorAction, ...] = get_args(TutorAction)

# Block tags. One definition, shared by the renderers here and the parser in offline_models.
MODE_TAG = "mode"
LESSON_CONTEXT_TAG = "lesson_context"
WIDGET_INTERACTION_TAG = "widget_interaction"
HISTORY_TAG = "conversation_history"
EXCERPTS_TAG = "excerpts"
EXCERPT_TAG = "excerpt"
QUESTION_TAG = "question"
ANSWER_TAG = "answer"
TARGET_WIDGET_TAG = "target_widget"
CALCULATOR_PRESET_TAG = "calculator_preset"
GUIDED_EXPERIMENT_TAG = "guided_experiment"
LESSON_TAG = "lesson"
POSTCLASS_TAG = "postclass_items"
SUPPLEMENTARY_TAG = "supplementary_excerpt"  # the tutor tool's extra excerpts
ADAPTIVE_TAG = "adaptive_context"  # a confused learner's signal and the simpler widget chosen for them

BLOCK_TAGS: tuple[str, ...] = (
    MODE_TAG,
    LESSON_CONTEXT_TAG,
    WIDGET_INTERACTION_TAG,
    HISTORY_TAG,
    EXCERPTS_TAG,
    EXCERPT_TAG,
    QUESTION_TAG,
    ANSWER_TAG,
    TARGET_WIDGET_TAG,
    CALCULATOR_PRESET_TAG,
    GUIDED_EXPERIMENT_TAG,
    LESSON_TAG,
    POSTCLASS_TAG,
    SUPPLEMENTARY_TAG,
    ADAPTIVE_TAG,
)
_TAG_NAMES = "|".join(sorted((re.escape(tag) for tag in BLOCK_TAGS), key=len, reverse=True))
# "<" (or "</") right before a block tag name that ends there: "<question>" and "</excerpt" match,
# "<questions>" does not.
_TAG_START = re.compile(rf"<(/?)(?=(?:{_TAG_NAMES})(?![a-z0-9_]))", re.IGNORECASE)
# What ``neutralize`` escapes: a block tag's start, or a "<\" already in the text (so that one survives too).
_ESCAPED = re.compile(rf"<(\\|/?(?=(?:{_TAG_NAMES})(?![a-z0-9_])))", re.IGNORECASE)
_BROKEN = re.compile(rf"<\\(\\|/?(?=(?:{_TAG_NAMES})(?![a-z0-9_])))", re.IGNORECASE)

# doc_type of post-class test, solution and question chunks (prepared/chunks.jsonl).
POSTCLASS_DOC_TYPES = frozenset({"test", "soln", "postclass"})

LESSON_MODE = "lesson"
FREE_FORM_MODE = "free_form"

# The user prompt of a tutor turn without a learner message (a lesson turn's optional message left blank).
# The offline tutor reads it as "the learner said nothing", never as a question.
DEFAULT_LESSON_PROMPT = "Teach me the current lesson step."

# A widget target may name a ValuationCalculator preset after a colon: "ValuationCalculator:wacc".
TARGET_PRESET_SEPARATOR = ":"

# RetrievedChunk fields rendered as excerpt attributes, besides n, chunk_id, source_kind and module.
_DETAIL_FIELDS = (
    "title",
    "heading",
    "doc_type",
    "session",
    "file",
    "source",
    "source_url",
    "page_start",
    "page_end",
    "page",
    "image_path",
    "video_id",
    "channel",
    "duration",
    "chunk_no",
    "chunk_count",
    "courses",
)


@dataclass(frozen=True)
class LessonStepContext:
    """The lesson step a tutor turn is about, flattened from the lesson blueprint for the prompt. ``course_title``,
    ``lesson_order`` and ``step_titles`` let a welcome name the lesson and its roadmap: "Welcome to Accounting —
    Lesson 1: ..."."""

    course_slug: str
    lesson_id: str
    lesson_title: str
    step_id: str
    step_order: int
    step_count: int
    step_title: str
    learning_objective: str
    guided_experiment: str
    key_takeaway: str
    target_widget: WidgetName
    calculator_preset: CalculatorPreset | None
    action: TutorAction
    course_title: str = ""
    lesson_order: int = 1
    step_titles: tuple[str, ...] = ()  # every step of the lesson, in order: a welcome's roadmap


def course_title_for(course_slug: str) -> str:
    """The catalog title of a course, or its module label when the catalog has no such course."""
    from ragbot.course.catalog import find_course  # the catalog loads every lesson: only when a lesson turn runs

    course = find_course(course_slug)
    return course.title if course is not None else module_label(course_slug)


def lesson_step_context(lesson: LessonSpec, step_id: str, action: TutorAction = "start_step") -> LessonStepContext:
    """The LessonStepContext of one step of ``lesson``. Raises KeyError for a step the lesson does not have."""
    step = lesson.step(step_id)
    return LessonStepContext(
        course_slug=lesson.course_slug,
        lesson_id=lesson.id,
        lesson_title=lesson.title,
        step_id=step.id,
        step_order=step.order,
        step_count=len(lesson.steps),
        step_title=step.title,
        learning_objective=step.learning_objective,
        guided_experiment=step.guided_experiment,
        key_takeaway=step.key_takeaway,
        target_widget=step.target_widget,
        calculator_preset=step.calculator_preset,
        action=action,
        course_title=course_title_for(lesson.course_slug),
        lesson_order=lesson.order,
        step_titles=tuple(item.title for item in lesson.steps),
    )


@dataclass(frozen=True)
class TutorDeps:
    """A tutor turn's inputs. ``step_interaction_count`` is how many widget interactions the learner has made on the
    current lesson step, or None when the caller does not track them (a free-form question). ``shown_widgets`` names
    the widgets the learner has already been shown on the current step, least recently shown first (the step's own,
    then each adapted one): a confused learner's next visual avoids them."""

    settings: Settings
    retriever: Retriever
    chunks: tuple[RetrievedChunk, ...]
    lesson_context: LessonStepContext | None = None
    widget_interaction: WidgetInteractionEvent | None = None
    history: tuple[Turn, ...] = ()
    step_interaction_count: int | None = None
    shown_widgets: tuple[str, ...] = ()


@dataclass(frozen=True)
class WidgetDeps:
    """``target_widget`` is a widget name, optionally with a calculator preset: "ValuationCalculator:wacc"."""

    settings: Settings
    question: str
    answer_text: str
    excerpts: tuple[RetrievedChunk, ...]
    target_widget: str | None = None
    guided_experiment: str | None = None


@dataclass(frozen=True)
class AssessmentDeps:
    """A question may cite only one of ``excerpts`` (SPEC 3.3), so ``excerpts`` always holds the chunk each
    post-class item comes from: one the caller did not pass is added as ``postclass_excerpt`` of its items.
    The excerpts are then the one list a test's citations are checked and shown against."""

    settings: Settings
    lesson: LessonSpec
    excerpts: tuple[RetrievedChunk, ...]
    postclass_items: tuple[PostClassQuestionItem, ...] = ()

    def __post_init__(self) -> None:
        known = {chunk.id for chunk in self.excerpts}
        by_chunk: dict[str, list[PostClassQuestionItem]] = {}
        for item in self.postclass_items:
            if item.source_chunk_id not in known:
                by_chunk.setdefault(item.source_chunk_id, []).append(item)
        if by_chunk:
            added = tuple(postclass_excerpt(items) for items in by_chunk.values())
            object.__setattr__(self, "excerpts", (*self.excerpts, *added))


@dataclass(frozen=True)
class JudgeDeps:
    question: str
    answer_text: str
    excerpts: tuple[RetrievedChunk, ...]


def postclass_excerpt(items: Sequence[PostClassQuestionItem]) -> RetrievedChunk:
    """The chunk post-class ``items`` come from, as an excerpt: their questions and options as the test states
    them. Every item must share one ``source_chunk_id``."""
    first = items[0]
    if any(item.source_chunk_id != first.source_chunk_id for item in items):
        raise ValueError("post-class items of one excerpt must share a source_chunk_id")
    source = first.source_chunk_id.split("#", 1)[0]
    file = source.rsplit("/", 1)[-1]
    lines: list[str] = []
    for item in items:
        lines.append(f"{item.number}. {' '.join(item.prompt.split())}")
        lines += [f"{option.id}. {' '.join(option.text.split())}" for option in item.options]
    return RetrievedChunk(
        id=first.source_chunk_id,
        text="\n".join(lines),
        source_kind="slide",
        module=source.split("/", 1)[0],
        source=source,
        doc_type="test" if file.lower().endswith("test.md") else "postclass",
        session=first.session,
        file=file,
        heading=f"Session {first.session}: post-class test",
    )


# ---------------------------------------------------------------------------------------------------
# Widget targets
# ---------------------------------------------------------------------------------------------------


def widget_target(widget: str, preset: str | None = None) -> str:
    """The WidgetDeps.target_widget string for a widget and an optional calculator preset."""
    return f"{widget}{TARGET_PRESET_SEPARATOR}{preset}" if preset else widget


def split_widget_target(target: str | None) -> tuple[str | None, str | None]:
    """(widget, preset) from a WidgetDeps.target_widget string. Blank parts are None."""
    if not target or not target.strip():
        return None, None
    widget, separator, preset = target.partition(TARGET_PRESET_SEPARATOR)
    return widget.strip() or None, (preset.strip() or None) if separator else None


# ---------------------------------------------------------------------------------------------------
# Rendering
# ---------------------------------------------------------------------------------------------------


def neutralize(text: str) -> str:
    """``text`` with every block tag broken: ``<tag`` becomes ``<\\tag`` and ``</tag`` becomes ``<\\/tag``, so
    the text can neither end its own block early nor open (or fake) another one. A ``<\\`` already in the text
    becomes ``<\\\\``, so ``restore`` gives back exactly the text."""
    return _ESCAPED.sub(r"<\\\1", text)


def restore(text: str) -> str:
    """Undo ``neutralize``."""
    return _BROKEN.sub(r"<\1", text)


def text_block(tag: str, text: str) -> str:
    """``<tag>text</tag>`` for plain text."""
    return f"<{tag}>\n{neutralize(text.strip())}\n</{tag}>"


def json_block(tag: str, value: Any) -> str:
    """``<tag>json</tag>``. A "<" before a block tag name is written as the JSON escape "\\u003c", so no
    string in the value can open or close a block, and any JSON parser reads the value back unchanged."""
    body = _TAG_START.sub(lambda match: "\\u003c" + match.group(1), json.dumps(value, ensure_ascii=False))
    return f"<{tag}>\n{body}\n</{tag}>"


def _attribute(name: str, value: object) -> str:
    return f'{name}="{html.escape(str(value), quote=True)}"'


def render_excerpts(chunks: Sequence[RetrievedChunk], *, detailed: bool = False) -> str:
    """The numbered excerpts block. Each excerpt names its doc_type when it has one (a post-class test is
    not teaching material); ``detailed`` adds every other non-empty citation field as an attribute."""
    if not chunks:
        return f'<{EXCERPTS_TAG} count="0">\n(no excerpts were retrieved)\n</{EXCERPTS_TAG}>'
    parts: list[str] = []
    for number, chunk in enumerate(chunks, start=1):
        attributes = [
            _attribute("n", number),
            _attribute("chunk_id", chunk.id),
            _attribute("source_kind", chunk.source_kind),
            _attribute("module", chunk.module),
            _attribute("module_label", module_label(chunk.module)),
        ]
        if chunk.doc_type and not detailed:
            attributes.append(_attribute("doc_type", chunk.doc_type))
        if detailed:
            for name in _DETAIL_FIELDS:
                value = getattr(chunk, name)
                if value is not None and value != "":
                    attributes.append(_attribute(name, value))
        parts.append(f"<{EXCERPT_TAG} {' '.join(attributes)}>\n{neutralize(chunk.text)}\n</{EXCERPT_TAG}>")
    body = "\n\n".join(parts)
    return f'<{EXCERPTS_TAG} count="{len(chunks)}">\n{body}\n</{EXCERPTS_TAG}>'


def render_tutor_context(deps: TutorDeps, *, adaptive: Mapping[str, Any] | None = None) -> str:
    """The tutor's context blocks. ``adaptive`` is the confused learner's signal and the simpler widget chosen for
    them (``ragbot.ai.capabilities.adaptive_context``), rendered only when the learner is confused."""
    blocks = [text_block(MODE_TAG, LESSON_MODE if deps.lesson_context is not None else FREE_FORM_MODE)]
    if deps.lesson_context is not None:
        blocks.append(json_block(LESSON_CONTEXT_TAG, dataclasses.asdict(deps.lesson_context)))
    if deps.widget_interaction is not None:
        blocks.append(json_block(WIDGET_INTERACTION_TAG, deps.widget_interaction.model_dump(mode="json")))
    if deps.history:
        turns = [{"question": turn.question, "answer": turn.answer} for turn in deps.history]
        blocks.append(json_block(HISTORY_TAG, turns))
    if adaptive:
        blocks.append(json_block(ADAPTIVE_TAG, dict(adaptive)))
    blocks.append(render_excerpts(deps.chunks))
    return "\n\n".join(blocks)


def render_widget_context(deps: WidgetDeps) -> str:
    blocks = [text_block(QUESTION_TAG, deps.question), text_block(ANSWER_TAG, deps.answer_text)]
    widget, preset = split_widget_target(deps.target_widget)
    if widget:
        blocks.append(text_block(TARGET_WIDGET_TAG, widget))
    if preset:
        blocks.append(text_block(CALCULATOR_PRESET_TAG, preset))
    if deps.guided_experiment and deps.guided_experiment.strip():
        blocks.append(text_block(GUIDED_EXPERIMENT_TAG, deps.guided_experiment))
    blocks.append(render_excerpts(deps.excerpts, detailed=True))
    return "\n\n".join(blocks)


def lesson_payload(lesson: LessonSpec) -> dict[str, Any]:
    """The lesson facts an assessment is written from."""
    return {
        "id": lesson.id,
        "course_slug": lesson.course_slug,
        "title": lesson.title,
        "summary": lesson.summary,
        "level": lesson.level,
        "assessment": {
            "step_id": lesson.assessment.step_id,
            "title": lesson.assessment.title,
            "question_count": lesson.assessment.question_count,
            "pass_threshold": lesson.assessment.pass_threshold,
            "topics": list(lesson.assessment.topics),
        },
        "steps": [
            {
                "id": step.id,
                "order": step.order,
                "title": step.title,
                "learning_objective": step.learning_objective,
                "key_takeaway": step.key_takeaway,
                "guided_experiment": step.guided_experiment,
                "target_widget": step.target_widget,
                "calculator_preset": step.calculator_preset,
            }
            for step in lesson.steps
        ],
    }


def render_assessment_context(deps: AssessmentDeps) -> str:
    items = [item.model_dump(mode="json") for item in deps.postclass_items]
    return "\n\n".join(
        [
            json_block(LESSON_TAG, lesson_payload(deps.lesson)),
            json_block(POSTCLASS_TAG, items),
            render_excerpts(deps.excerpts),
        ]
    )


def render_judge_context(deps: JudgeDeps) -> str:
    return "\n\n".join(
        [
            text_block(QUESTION_TAG, deps.question),
            text_block(ANSWER_TAG, deps.answer_text),
            render_excerpts(deps.excerpts),
        ]
    )


__all__ = [
    "ADAPTIVE_TAG",
    "BLOCK_TAGS",
    "DEFAULT_LESSON_PROMPT",
    "POSTCLASS_DOC_TYPES",
    "SUPPLEMENTARY_TAG",
    "TUTOR_ACTIONS",
    "AssessmentDeps",
    "JudgeDeps",
    "LessonStepContext",
    "TutorAction",
    "TutorDeps",
    "WidgetDeps",
    "course_title_for",
    "lesson_step_context",
    "neutralize",
    "postclass_excerpt",
    "render_assessment_context",
    "render_excerpts",
    "render_judge_context",
    "render_tutor_context",
    "render_widget_context",
    "restore",
    "split_widget_target",
    "widget_target",
]
