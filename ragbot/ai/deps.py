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
from ragbot.filters import SourceKind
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
STEP_ID_TAG = "step_id"
STEP_TITLE_TAG = "step_title"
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
    STEP_ID_TAG,
    STEP_TITLE_TAG,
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
# The offline tutor and capabilities read it as "the learner said nothing", never as a question.
DEFAULT_LESSON_PROMPT = "Teach me the current lesson step."

# Action-specific synthetic prompts sent when a lesson turn has no learner message.
ACTION_LESSON_PROMPT_TEMPLATES: dict[TutorAction, str] = {
    "welcome_lesson": 'Start the lesson "{lesson_title}" by introducing "{step_title}".',
    "start_step": 'Introduce the current concept: "{step_title}".',
    "user_message": DEFAULT_LESSON_PROMPT,
    "widget_interaction": 'Respond to my update on the interactive visual for "{step_title}".',
    "still_confused": 'Explain "{step_title}" from a simpler angle.',
    "advance_step": 'Wrap up "{step_title}" and briefly preview what comes next.',
    "remediate": 'Re-teach "{step_title}" from a fresh angle after the mastery test.',
}

_PROMPT_SLOT = re.compile(r"\{([a-z_]+)\}")
_NUMERIC_PROMPT_SLOTS = frozenset({"step_order", "step_count"})


def _compile_lesson_prompt_pattern(template: str) -> re.Pattern[str]:
    """Compile an exact full-string matcher for one ``ACTION_LESSON_PROMPT_TEMPLATES`` entry."""
    parts: list[str] = []
    cursor = 0
    for match in _PROMPT_SLOT.finditer(template):
        parts.append(re.escape(template[cursor : match.start()]))
        slot = match.group(1)
        parts.append(r"\d+" if slot in _NUMERIC_PROMPT_SLOTS else r'[^"\n]+')
        cursor = match.end()
    parts.append(re.escape(template[cursor:]))
    return re.compile("".join(parts))


_DEFAULT_LESSON_PROMPT_PATTERNS: tuple[re.Pattern[str], ...] = tuple(
    _compile_lesson_prompt_pattern(template)
    for template in dict.fromkeys((DEFAULT_LESSON_PROMPT, *ACTION_LESSON_PROMPT_TEMPLATES.values()))
)


def _clean_prompt_slot(value: str, fallback: str) -> str:
    cleaned = " ".join(value.replace('"', "'").split())
    return cleaned or fallback


def default_lesson_prompt(lesson: LessonStepContext | None) -> str:
    """Synthetic user prompt for a lesson turn with no learner message, tailored to ``lesson.action``."""
    if lesson is None:
        return DEFAULT_LESSON_PROMPT
    template = ACTION_LESSON_PROMPT_TEMPLATES.get(lesson.action, DEFAULT_LESSON_PROMPT)
    if template == DEFAULT_LESSON_PROMPT:
        return DEFAULT_LESSON_PROMPT
    return template.format(
        lesson_title=_clean_prompt_slot(lesson.lesson_title, lesson.lesson_id or "this lesson"),
        step_title=_clean_prompt_slot(lesson.step_title, lesson.step_id or "this step"),
        step_order=lesson.step_order,
        step_count=lesson.step_count,
    )


def is_default_lesson_prompt(text: str) -> bool:
    """Whether ``text`` is ``DEFAULT_LESSON_PROMPT`` or one of the synthetic ``ACTION_LESSON_PROMPT_TEMPLATES``."""
    stripped = text.strip()
    if not stripped:
        return False
    if stripped == DEFAULT_LESSON_PROMPT:
        return True
    return any(pattern.fullmatch(stripped) is not None for pattern in _DEFAULT_LESSON_PROMPT_PATTERNS)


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
    """The lesson step a tutor turn is about, flattened from the lesson blueprint for the prompt."""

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
    everyday_hook: str = ""
    remember_line: str = ""
    introduces_terms: tuple[dict[str, Any], ...] = ()
    prerequisite_step_ids: tuple[str, ...] = ()
    misconceptions: tuple[dict[str, Any], ...] = ()
    world_context: str = ""
    active_detour: dict[str, Any] | None = None
    warmup_questions: tuple[dict[str, Any], ...] = ()
    reviewed_example: str = ""


def course_title_for(course_slug: str) -> str:
    """The catalog title of a course, or its module label when the catalog has no such course."""
    from ragbot.course.catalog import find_course  # the catalog loads every lesson: only when a lesson turn runs

    course = find_course(course_slug)
    return course.title if course is not None else module_label(course_slug)


def lesson_step_context(
    lesson: LessonSpec,
    step_id: str,
    action: TutorAction = "start_step",
    *,
    world_context: str = "",
    active_detour: dict[str, Any] | None = None,
    warmup_questions: Sequence[dict[str, Any]] = (),
) -> LessonStepContext:
    """The LessonStepContext of one step of ``lesson``. Raises KeyError for a step the lesson does not have."""
    from ragbot.course.guided_cases import CLINIC_INVOICE, CLINIC_INVOICE_STEP_ID, guided_case_for

    step = lesson.step(step_id)
    case = guided_case_for(step_id)
    example = f"{case.hook} {case.definition} This is called {case.term}." if case is not None else ""
    if step_id == CLINIC_INVOICE_STEP_ID:
        invoice = CLINIC_INVOICE
        example += (
            f" This fictional month starts with ${invoice.opening_cash:,} in the bank. "
            f"The clinic receives ${invoice.cash_sales:,} from cash sales, invoices ${invoice.invoice_amount:,}, "
            f"pays ${invoice.operating_costs:,} to operate and pays ${invoice.equipment_spending:,} for equipment. "
            "The equipment is bought at month end. Assume zero taxes and depreciation."
        )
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
        everyday_hook=step.everyday_hook,
        remember_line=step.remember_line,
        introduces_terms=tuple(term.model_dump(mode="json") for term in step.introduces_terms),
        prerequisite_step_ids=step.prerequisite_step_ids,
        misconceptions=tuple(m.model_dump(mode="json") for m in step.misconceptions),
        world_context=world_context,
        active_detour=active_detour,
        warmup_questions=tuple(warmup_questions),
        reviewed_example=example,
    )


@dataclass(frozen=True)
class TutorDeps:
    """A tutor turn's inputs."""

    settings: Settings
    retriever: Retriever
    chunks: tuple[RetrievedChunk, ...]
    lesson_context: LessonStepContext | None = None
    widget_interaction: WidgetInteractionEvent | None = None
    history: tuple[Turn, ...] = ()
    step_interaction_count: int | None = None
    shown_widgets: tuple[str, ...] = ()
    world_context: str = ""
    active_detour: dict[str, Any] | None = None
    diagnosis: dict[str, Any] | None = None


@dataclass(frozen=True)
class WidgetDeps:
    """``target_widget`` is a widget name, optionally with a calculator preset: "ValuationCalculator:wacc"."""

    settings: Settings
    question: str
    answer_text: str
    excerpts: tuple[RetrievedChunk, ...]
    target_widget: str | None = None
    guided_experiment: str | None = None
    step_id: str | None = None
    step_title: str | None = None
    world_context: str = ""
    diagnosis: dict[str, Any] | None = None
    warmup_questions: tuple[dict[str, Any], ...] = ()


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
# Excerpt cleaning (before neutralize)
# ---------------------------------------------------------------------------------------------------

_PICTURE_START_RE = re.compile(r"<!--\s*Start\s+of\s+picture\s+text\s*(?:-->|\Z)", re.IGNORECASE)
_PICTURE_END_RE = re.compile(r"<!--\s*End\s+of\s+picture\s+text\s*(?:-->|\Z)", re.IGNORECASE)
_PICTURE_BLOCK_RE = re.compile(
    r"<!--\s*Start\s+of\s+picture\s+text\s*-->.*?(?:<!--\s*End\s+of\s+picture\s+text\s*-->|\Z)",
    re.DOTALL | re.IGNORECASE,
)
# Only known formatting HTML tags — NEVER BLOCK_TAGS (<excerpt>, <question>, etc.) or math inequalities.
_INLINE_HTML_TAG_RE = re.compile(
    r"</?(?:u|mark|sup|sub|b|i|em|strong|span|font)(?:\s[^>]*)?/?>",
    re.IGNORECASE,
)
_BREAK_HTML_TAG_RE = re.compile(
    r"</?(?:br|div|p|center)(?:\s[^>]*)?/?>",
    re.IGNORECASE,
)
_PUA_AND_BAD_CHARS_RE = re.compile(r"[\ue000-\uf8ff\ufffd\xad]")
# PDF extraction turned "ti" ligatures into "=" inside words (e.g. Ini=al, Defini=on), never touching A = L + E.
_PDF_TI_LIGATURE_RE = re.compile(r"(?<=[A-Za-z])=(?=[a-z]{2})")
_PDF_COL_WRAP_RE = re.compile(r"\n  +(?=[A-Za-z0-9($])")
_CODE_BULLET_RE = re.compile(r"`[oq]`")
_GLYPH_BULLETS = "¨¤•▪◦"
_LINE_GLYPH_BULLET_RE = re.compile(rf"^[ \t]*(?:[{_GLYPH_BULLETS}]+|§(?=\s))\s*")
_INLINE_GLYPH_BULLET_RE = re.compile(rf"[ \t]*[{_GLYPH_BULLETS}]+[ \t]*")
_LINE_LETTER_BULLET_RE = re.compile(r'^[ \t]*[qo]\s+(?=[A-Z"“(])')
_INLINE_Q_BULLET_RE = re.compile(r"(?<=[a-z,:;.!?)])[ \t]+q[ \t]+(?=[A-Z])")
_FOOTER_LINE_RE = re.compile(r"^\s*(?:#{1,6}\s*)?[_*]*Aswath\s+Damodaran[_*\s\d]*$", re.IGNORECASE)
_TRAILING_FOOTER_RE = re.compile(
    r"(?<!\bby)(?<!\bfrom)(?<!\bProfessor)[ \t]+[_*]*Aswath\s+Damodaran[_*\s\d]*$",
    re.IGNORECASE,
)
_STANDALONE_PAGE_NUM_RE = re.compile(r"^\s*(?:#{1,6}\s*)?(?:[*_]{1,3})?\d{1,3}(?:[*_]{1,3})?\s*$")
_TRANSCRIPT_ARTIFACT_RE = re.compile(
    r"\[\s*(?:music|applause|laughter|inaudible|crosstalk)\s*\]",
    re.IGNORECASE,
)
_MULTI_SPACE_RE = re.compile(r"[ \t]{2,}")
_MULTI_BLANK_RE = re.compile(r"\n{3,}")


def _strip_picture_comments(text: str) -> str:
    """Remove full and half-open ``<!-- Start/End of picture text -->`` blocks."""
    cleaned = text
    end_match = _PICTURE_END_RE.search(cleaned)
    if end_match is not None:
        start_before = _PICTURE_START_RE.search(cleaned, 0, end_match.start())
        if start_before is None:
            cleaned = cleaned[end_match.end() :]
    cleaned = _PICTURE_BLOCK_RE.sub(" ", cleaned)
    cleaned = _PICTURE_START_RE.sub(" ", cleaned)
    return _PICTURE_END_RE.sub(" ", cleaned)


def _normalize_bullets(line: str) -> str:
    """Normalize slide glyph, code-marked, and ``o``/``q`` bullets to clean markdown bullets."""
    # Replace backticked `o` / `q` bullets: line-leading becomes "- ", inline becomes "\n- ".
    if "`" in line:
        line = re.sub(r"^[ \t]*`[oq]`[ \t]*", "- ", line)
        line = _CODE_BULLET_RE.sub("\n- ", line)
    parts: list[str] = []
    for piece in line.splitlines():
        piece = _LINE_GLYPH_BULLET_RE.sub("- ", piece)
        piece = _LINE_LETTER_BULLET_RE.sub("- ", piece)
        piece = _INLINE_GLYPH_BULLET_RE.sub("\n- ", piece)
        piece = _INLINE_Q_BULLET_RE.sub("\n- ", piece)
        parts.append(piece)
    return "\n".join(parts)


def clean_excerpt_text(text: str, *, source_kind: SourceKind = "slide") -> str:
    """Scrub PDF, slide-HTML, footer, ligature, and transcript noise from an excerpt before ``neutralize``.

    Strips only known formatting HTML tags (never ``BLOCK_TAGS``) and repairs PDF ``ti`` ligatures without
    altering mathematical equations such as ``A = L + E``.
    """
    if not text:
        return ""
    cleaned = text.replace("\r\n", "\n").replace("\r", "\n")
    cleaned = _strip_picture_comments(cleaned)
    cleaned = _INLINE_HTML_TAG_RE.sub("", cleaned)
    cleaned = _BREAK_HTML_TAG_RE.sub(" ", cleaned)
    cleaned = _PUA_AND_BAD_CHARS_RE.sub("", cleaned)
    cleaned = _PDF_COL_WRAP_RE.sub(" ", cleaned)
    cleaned = _PDF_TI_LIGATURE_RE.sub("ti", cleaned)
    cleaned = _TRANSCRIPT_ARTIFACT_RE.sub(" ", cleaned)

    kept_lines: list[str] = []
    for raw_line in cleaned.splitlines():
        if source_kind != "transcript":
            if _FOOTER_LINE_RE.fullmatch(raw_line):
                continue
            raw_line = _TRAILING_FOOTER_RE.sub("", raw_line)
            if _STANDALONE_PAGE_NUM_RE.fullmatch(raw_line):
                continue
            raw_line = _normalize_bullets(raw_line)
        for sub_line in raw_line.splitlines():
            compact = _MULTI_SPACE_RE.sub(" ", sub_line).strip()
            if not compact and (not kept_lines or kept_lines[-1] == ""):
                continue
            kept_lines.append(compact)

    return _MULTI_BLANK_RE.sub("\n\n", "\n".join(kept_lines)).strip()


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
        cleaned = clean_excerpt_text(chunk.text, source_kind=chunk.source_kind)
        parts.append(f"<{EXCERPT_TAG} {' '.join(attributes)}>\n{neutralize(cleaned)}\n</{EXCERPT_TAG}>")
    body = "\n\n".join(parts)
    return f'<{EXCERPTS_TAG} count="{len(chunks)}">\n{body}\n</{EXCERPTS_TAG}>'


def render_tutor_context(
    deps: TutorDeps, *, adaptive: Mapping[str, Any] | None = None, include_history: bool = True
) -> str:
    """The tutor's context blocks. ``adaptive`` is the confused learner's signal and the simpler widget chosen for
    them (``ragbot.ai.capabilities.adaptive_context``), rendered only when the learner is confused. Set
    ``include_history=False`` when conversation history is passed via native ``message_history``."""
    blocks = [text_block(MODE_TAG, LESSON_MODE if deps.lesson_context is not None else FREE_FORM_MODE)]
    if deps.lesson_context is not None:
        blocks.append(json_block(LESSON_CONTEXT_TAG, dataclasses.asdict(deps.lesson_context)))
    if deps.widget_interaction is not None:
        blocks.append(json_block(WIDGET_INTERACTION_TAG, deps.widget_interaction.model_dump(mode="json")))
    if include_history and deps.history:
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
    if deps.step_id and deps.step_id.strip():
        blocks.append(text_block(STEP_ID_TAG, deps.step_id))
    if deps.step_title and deps.step_title.strip():
        blocks.append(text_block(STEP_TITLE_TAG, deps.step_title))
    if deps.world_context or deps.diagnosis or deps.warmup_questions:
        blocks.append(
            json_block(
                ADAPTIVE_TAG,
                {
                    "world_context": deps.world_context,
                    "diagnosis": deps.diagnosis,
                    "warmup_questions": list(deps.warmup_questions),
                },
            )
        )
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
    "ACTION_LESSON_PROMPT_TEMPLATES",
    "ADAPTIVE_TAG",
    "BLOCK_TAGS",
    "DEFAULT_LESSON_PROMPT",
    "POSTCLASS_DOC_TYPES",
    "STEP_ID_TAG",
    "STEP_TITLE_TAG",
    "SUPPLEMENTARY_TAG",
    "TUTOR_ACTIONS",
    "AssessmentDeps",
    "JudgeDeps",
    "LessonStepContext",
    "TutorAction",
    "TutorDeps",
    "WidgetDeps",
    "clean_excerpt_text",
    "course_title_for",
    "default_lesson_prompt",
    "is_default_lesson_prompt",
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
