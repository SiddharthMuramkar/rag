"""The tutor's three Pydantic AI capabilities (SPEC 3.1), attached to ``finance_tutor_agent``.

- ``GroundingGuardrailCapability``: keeps the run's message history bounded, records the excerpt mix on the model
  request span, strips inline excerpt citations from the reply (the app shows sources itself), and asks the model
  to retry (``ModelRetry``) when the reply cites excerpts it was not given or mislabels a refusal.
- ``PedagogyHooksCapability``: beginner teaching instructions tailored to the lesson action of the turn, and safe
  ``pedagogy.*`` attributes on the agent run span (never the learner's words).
- ``AdaptiveConfusionCapability``: detects a confused learner (``detect_confusion``), tells the tutor to reassure
  them with an everyday analogy, and guarantees the reply carries a simpler widget (``select_simplifying_widget``).

The detection and selection functions are pure and deterministic, so the offline tutor, the live model and the
tests all see the same decision. Each capability acts only inside a lesson: a free-form question has no step or
widget to simplify, so its prompt and reply are exactly what they were without the capabilities.
"""

from __future__ import annotations

import re
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import Any, Literal, get_args

from opentelemetry import trace
from pydantic_ai import ModelRetry, RunContext
from pydantic_ai.agent import AgentRunResult
from pydantic_ai.capabilities import AbstractCapability
from pydantic_ai.messages import ModelMessage, ModelRequest, ModelResponse, UserPromptPart
from pydantic_ai.models import ModelRequestContext
from pydantic_ai.output import OutputContext

from ragbot.a2ui_contract import CalculatorPreset
from ragbot.ai.deps import LessonStepContext, TutorAction, TutorDeps, is_default_lesson_prompt
from ragbot.ai.offline_models import infer_preset
from ragbot.ai.schemas import AdaptiveWidgetDirective, AdaptiveWidgetName, SimplificationAngle, TutorTurnOutput
from ragbot.answer import REFUSAL, Turn
from ragbot.filters import SOURCE_KINDS

# ---------------------------------------------------------------------------------------------------
# Grounding
# ---------------------------------------------------------------------------------------------------

MAX_HISTORY_MESSAGES = 12  # current-turn budget: the learner's prompt and the latest tool/retry exchanges
MAX_TOTAL_HISTORY_MESSAGES = 20  # overall budget across prior conversation turns plus the current turn

# An inline excerpt citation the reply should not carry: "[1]", "[1, 3]", "[Excerpt 2]", "[Excerpts 1 and 4]", with
# the spaces before it (``lead``). Not preceded by a word character or a backslash, so an index ("x[1]") and LaTeX
# ("\[1\]") are left alone.
_CITATION = re.compile(
    r"(?P<lead>[ \t]*)(?<![\w\\])"
    r"\[(?:excerpts?\s*#?\s*)?\d{1,3}(?:\s*(?:,|;|&|and|-|–)\s*(?:excerpts?\s*#?\s*)?\d{1,3})*\]",
    re.IGNORECASE,
)
# Text a bracket is never a citation in: fenced and inline code, and math ("$$..$$", "\[..\]", "\(..\)", "$..$"). A
# "$" opens inline math only before a non-space and closes it only after one and not before a digit, so the dollar
# amounts of a finance reply ("$5 million [1] and $3 million") are not math.
_PROTECTED = re.compile(
    r"```.*?(?:```|\Z)"
    r"|`[^`\n]*`"
    r"|\$\$.*?\$\$"
    r"|\\\[.*?\\\]"
    r"|\\\(.*?\\\)"
    r"|\$(?=\S)[^$\n]*?(?<=\S)\$(?!\d)",
    re.DOTALL,
)
_CITED_NUMBER = re.compile(r"\d+")
_CLOSES_A_CITATION = frozenset(" \t\n.,;:!?")  # after a citation: the spaces before it go with it


def strip_inline_citations(text: str, excerpt_count: int | None = None) -> str:
    """``text`` without inline excerpt citations, and without the spaces they leave before punctuation or at the
    end of a line. Text with no citation is returned unchanged.

    A bracket is a citation when it names an excerpt in words ("[Excerpt 2]"), or holds only numbers; with an
    ``excerpt_count``, only numbers from 1 to it, so an interval ("[0, 1]") or a list of weights ("[60, 40]") stays.
    It is never one as a markdown link or reference ("[1](url)", "[text][1]", "[1]: url"), nor inside code or math.
    """
    if not _CITATION.search(text):
        return text
    protected = [found.span() for found in _PROTECTED.finditer(text)]

    def without(found: re.Match[str]) -> str:
        start, end = found.start() + len(found["lead"]), found.end()
        bracket = text[start:end]
        after = text[end : end + 1]
        numbers = [int(number) for number in _CITED_NUMBER.findall(bracket)]
        in_range = excerpt_count is None or all(1 <= number <= excerpt_count for number in numbers)
        kept = (
            not ("excerpt" in bracket.lower() or in_range)
            or after in ("(", "[")
            or text[start - 1 : start] == "]"
            or (after == ":" and not text[:start].rpartition("\n")[2].strip())
            or any(left < end and start < right for left, right in protected)
        )
        if kept:
            return found.group(0)
        return "" if not after or after in _CLOSES_A_CITATION else found["lead"]

    stripped = _CITATION.sub(without, text)
    return text if stripped == text else stripped.strip()


def grounding_problem(output: TutorTurnOutput, excerpt_count: int) -> str | None:
    """Why a tutor reply is not grounded in its ``excerpt_count`` numbered excerpts, as a retry instruction for the
    model, or None: a blank answer, an excerpt number out of range, or a refusal flag that does not match the
    refusal sentence."""
    text = output.answer_markdown.strip()
    if not text:
        return "answer_markdown is empty. Write the reply to the learner, or the exact refusal sentence."
    wrong = [number for number in output.used_excerpt_numbers if not 1 <= number <= excerpt_count]
    if wrong:
        allowed = f"numbers from 1 to {excerpt_count}" if excerpt_count else "[] (there are no numbered excerpts)"
        return (
            f"used_excerpt_numbers {wrong} are not excerpt numbers. Use only {allowed}; supplementary excerpts "
            "have no number."
        )
    refusal = text == REFUSAL
    if output.is_refusal and not refusal:
        return f'is_refusal is true, so answer_markdown must be exactly "{REFUSAL}" and nothing else.'
    if refusal and not output.is_refusal:
        return "answer_markdown is the refusal sentence, so is_refusal must be true."
    if refusal and output.used_excerpt_numbers:
        return "A refusal relies on no excerpts: set used_excerpt_numbers to []."
    return None


def check_tutor_output(output: TutorTurnOutput, deps: TutorDeps) -> TutorTurnOutput:
    """Single grounding authority for a tutor reply: strip inline excerpt citations before checking grounding
    against ``deps.chunks`` (raising ``ModelRetry`` on failure), deduplicate/sort ``used_excerpt_numbers``, and
    clear ``ready_to_advance`` outside lessons."""
    excerpt_count = len(deps.chunks)
    cleaned = strip_inline_citations(output.answer_markdown, excerpt_count).strip()
    candidate = output if cleaned == output.answer_markdown else output.model_copy(update={"answer_markdown": cleaned})
    problem = grounding_problem(candidate, excerpt_count)
    if problem is not None:
        raise ModelRetry(problem)
    lesson = deps.lesson_context
    in_lesson = lesson is not None
    must_advance = (
        lesson is not None
        and not candidate.is_refusal
        and (deps.widget_interaction is not None or lesson.action == "advance_step")
    )
    return candidate.model_copy(
        update={
            "answer_markdown": cleaned,
            "used_excerpt_numbers": sorted(set(candidate.used_excerpt_numbers)),
            "ready_to_advance": in_lesson and (candidate.ready_to_advance or must_advance),
        }
    )


def bounded_history(messages: list[ModelMessage], limit: int = MAX_HISTORY_MESSAGES) -> list[ModelMessage]:
    """At most ``limit`` messages: the first request (the learner's prompt) and the latest messages. The kept tail
    starts with a model response, so no tool return or retry prompt is sent without the call it answers."""
    if len(messages) <= limit:
        return messages
    tail = messages[len(messages) - (limit - 1) :]
    while tail and not isinstance(tail[0], ModelResponse):
        tail = tail[1:]
    return [messages[0], *tail]


def _is_user_request(message: ModelMessage) -> bool:
    return isinstance(message, ModelRequest) and any(isinstance(part, UserPromptPart) for part in message.parts)


def _prior_message_count(messages: Sequence[ModelMessage]) -> int:
    """Index of the current turn's opening user prompt; everything before it is prior conversation history."""
    for index in range(len(messages) - 1, -1, -1):
        if _is_user_request(messages[index]):
            return index
    return 0


def _bounded_prior_pairs(prior: list[ModelMessage], budget: int) -> list[ModelMessage]:
    """Latest complete prior turns from ``prior`` that fit within ``budget`` messages: always starts with a user
    ``ModelRequest`` (never an orphaned response or tool return) and ends with a ``ModelResponse``."""
    if budget <= 0 or not prior:
        return []
    tail = prior[len(prior) - budget :] if len(prior) > budget else list(prior)
    has_user_requests = any(_is_user_request(message) for message in prior)
    is_start: Callable[[ModelMessage], bool] = (
        _is_user_request if has_user_requests else lambda msg: isinstance(msg, ModelRequest)
    )
    while tail and not is_start(tail[0]):
        tail = tail[1:]
    while tail and not isinstance(tail[-1], ModelResponse):
        tail = tail[:-1]
    return tail


def bounded_conversation_history(
    messages: list[ModelMessage],
    *,
    prior_count: int = 0,
    turn_limit: int = MAX_HISTORY_MESSAGES,
    total_limit: int = MAX_TOTAL_HISTORY_MESSAGES,
) -> list[ModelMessage]:
    """Bound ``messages`` across prior conversation turns and the current turn: keeps complete ``(user, assistant)``
    pairs from the first ``prior_count`` messages, plus the current turn's opening user prompt and a valid tool/retry
    tail (bounded to ``turn_limit``), within ``total_limit`` messages overall."""
    if not messages or total_limit <= 0 or turn_limit <= 0:
        return []
    split = max(0, min(prior_count, len(messages)))
    if split == 0:
        return bounded_history(messages, limit=min(turn_limit, total_limit))
    prior = messages[:split]
    current = messages[split:]
    kept_current = bounded_history(current, limit=min(turn_limit, total_limit)) if current else []
    prior_budget = max(0, total_limit - len(kept_current))
    kept_prior = _bounded_prior_pairs(prior, prior_budget)
    if len(kept_prior) == len(prior) and len(kept_current) == len(current):
        return messages
    return [*kept_prior, *kept_current]


def excerpt_mix(deps: TutorDeps) -> dict[str, int]:
    """The grounding attributes of a tutor request: how many numbered excerpts it carries, in all and by kind."""
    counts = {f"grounding.{kind}_excerpts": 0 for kind in SOURCE_KINDS}
    for chunk in deps.chunks:
        counts[f"grounding.{chunk.source_kind}_excerpts"] += 1
    return {"grounding.excerpt_count": len(deps.chunks), **counts}


def _set_span_attributes(attributes: dict[str, str | bool | int]) -> None:
    span = trace.get_current_span()
    if span.is_recording():
        span.set_attributes(attributes)


@dataclass
class GroundingGuardrailCapability(AbstractCapability[TutorDeps]):
    """Keeps every tutor reply grounded in the excerpts of its turn."""

    async def process_history(self, ctx: RunContext[TutorDeps], messages: list[ModelMessage]) -> list[ModelMessage]:
        return bounded_conversation_history(messages, prior_count=_prior_message_count(messages))

    async def before_model_request(
        self, ctx: RunContext[TutorDeps], request_context: ModelRequestContext
    ) -> ModelRequestContext:
        _set_span_attributes(dict(excerpt_mix(ctx.deps)))
        return request_context

    async def after_output_validate(
        self, ctx: RunContext[TutorDeps], *, output_context: OutputContext, output: Any
    ) -> Any:
        if ctx.partial_output or not isinstance(output, TutorTurnOutput):
            return output
        return check_tutor_output(output, ctx.deps)


# ---------------------------------------------------------------------------------------------------
# Confusion detection and simpler widgets
# ---------------------------------------------------------------------------------------------------

ConfusionTrigger = Literal["explicit_button", "remediation", "confusion_phrase", "repeated_question", "none"]
CONFUSION_TRIGGERS: tuple[ConfusionTrigger, ...] = get_args(ConfusionTrigger)

# A message that says the learner is lost (SPEC 3.1). Matched case-insensitively, after curly apostrophes become
# straight ones and runs of whitespace one space.
CONFUSION_PHRASE = re.compile(
    r"\b(?:"
    r"don'?t (?:understand|get|follow)"
    r"|confused"
    r"|i'?m lost"
    r"|too fast"
    r"|explain (?:it )?(?:simpler|again|like i'?m)"
    r"|break (?:it|this) down"
    r"|makes no sense"
    r"|eli5"
    r"|still not clear"
    r"|what does .+ mean"
    r")\b",
    re.IGNORECASE,
)
REPEATED_QUESTION_TURNS = 2  # earlier turns on a step without one widget interaction: the learner is stuck


@dataclass(frozen=True)
class ConfusionSignal:
    """Whether the learner is confused, what showed it, and a plain reason (never the learner's own words)."""

    detected: bool
    reason: str
    trigger: ConfusionTrigger


NO_CONFUSION = ConfusionSignal(detected=False, reason="", trigger="none")


def detect_confusion(
    message: str | None,
    action: TutorAction,
    history: Sequence[Turn],
    *,
    step_interaction_count: int | None = None,
) -> ConfusionSignal:
    """Whether a lesson turn shows confusion, by the first trigger that fires: the learner's "I don't understand"
    button (``still_confused``), a remediation after a missed Mastery Test question, a confused phrase in the
    message, or a third question on a step the learner has not yet tried the widget of. ``step_interaction_count``
    is None when the caller does not track interactions: then no question counts as repeated."""
    if action == "still_confused":
        return ConfusionSignal(True, "The learner asked for a simpler visual explanation.", "explicit_button")
    if action == "remediate":
        return ConfusionSignal(True, "The learner missed this concept on the Mastery Test.", "remediation")
    text = " ".join((message or "").replace("’", "'").split())
    if text and CONFUSION_PHRASE.search(text):
        return ConfusionSignal(True, "The learner's message says the explanation is not clear yet.", "confusion_phrase")
    if action == "user_message" and len(history) >= REPEATED_QUESTION_TURNS and step_interaction_count == 0:
        return ConfusionSignal(
            True,
            "The learner keeps asking about this step without trying its interactive visual yet.",
            "repeated_question",
        )
    return NO_CONFUSION


# The widgets that ask the most of a beginner: a confused learner leaves them for a formula card or a concept map.
HEAVY_WIDGETS: frozenset[str] = frozenset({"ValuationCalculator", "SensitivityMatrix", "CapitalStructureCurveChart"})
GROWTH_KEYWORDS: tuple[str, ...] = ("time value", "compound", "discount", "present value", "future value", "growth")
STATISTICS_COURSE = "statistics"

# The widget that shows each simplification angle: how a learner's preferred angle picks a widget.
ANGLE_WIDGETS: dict[SimplificationAngle, AdaptiveWidgetName] = {
    "analogy_map": "ConceptBreakdownMap",
    "formula_parts": "FormulaBreakdownCard",
    "visual_distribution": "DistributionChart",
    "growth_curve": "CompoundGrowthVisualizer",
    "concrete_numbers": "FinancialComparisonTable",
}
_REASONS: dict[SimplificationAngle, str] = {
    "analogy_map": "A concept map breaks “{focus}” into a few connected everyday ideas, so you can see how each "
    "piece leads to the next before any formula.",
    "formula_parts": "A formula breakdown names every part of “{focus}” in plain words, one ingredient at a time.",
    "visual_distribution": "A distribution chart draws “{focus}” as a picture of likely outcomes, so the typical "
    "case and the extremes are easy to see.",
    "growth_curve": "A growth chart shows “{focus}” year by year, so you can watch money compound forward or shrink "
    "back to today's value.",
    "concrete_numbers": "A side-by-side table puts real numbers on “{focus}”, so every figure is concrete.",
}


def _focus(concept_title: str) -> str:
    return " ".join(concept_title.split()) or "this concept"


def _directive(
    widget: AdaptiveWidgetName, angle: SimplificationAngle, focus: str, preset: CalculatorPreset | None = None
) -> AdaptiveWidgetDirective:
    return AdaptiveWidgetDirective(
        widget=widget,
        calculator_preset=preset,
        reason=_REASONS[angle].format(focus=focus),
        simplification_angle=angle,
        focus_concept=focus,
    )


def select_simplifying_widget(
    current_widget: AdaptiveWidgetName,
    course_slug: str,
    concept_title: str,
    *,
    preferred_angle: str | None = None,
    calculator_preset: CalculatorPreset | None = None,
    shown_widgets: Sequence[str] = (),
) -> AdaptiveWidgetDirective:
    """The simpler widget a confused learner gets instead of ``current_widget``: always a different one, chosen by a
    fixed policy (SPEC 3.1). A ``preferred_angle`` whose widget is not the current one wins. A calculator, matrix or
    curve gives way to the formula card when the concept has a formula (the step's ``calculator_preset``, or one its
    title names), else to the concept map. A statistics concept gets the distribution chart; a time-value or growth
    concept the growth chart; anything else the concept map, and the concept map itself the formula card.

    ``shown_widgets`` names the widgets the learner has already been shown on the step, least recently shown
    first: the choice is the first angle of that policy, then of the angles left, whose widget is neither the
    current one nor one of them. So each "I don't understand" gets another visual. Once every simpler widget has
    been shown the rotation starts again with the least recently shown one: never the current widget, and never
    the one shown last."""
    focus = _focus(concept_title)
    preset = calculator_preset or infer_preset(concept_title)
    angles = _angle_order(current_widget, course_slug, concept_title.lower(), preferred_angle, preset is not None)
    avoid = {current_widget, *shown_widgets}
    fresh = [angle for angle in angles if ANGLE_WIDGETS[angle] not in avoid]
    if fresh:
        angle = fresh[0]
    else:  # every simpler widget has been shown: each one left is in shown_widgets, so the oldest of them
        last_shown = {name: position for position, name in enumerate(shown_widgets)}
        again = [angle for angle in angles if ANGLE_WIDGETS[angle] != current_widget]
        angle = min(again, key=lambda angle: last_shown[ANGLE_WIDGETS[angle]])
    return _directive(ANGLE_WIDGETS[angle], angle, focus, preset if angle == "formula_parts" else None)


def _angle_order(
    current_widget: str, course_slug: str, title: str, preferred_angle: str | None, has_formula: bool
) -> list[SimplificationAngle]:
    """Every simplification angle once, best first for the concept: the preferred one, the fixed policy of
    ``select_simplifying_widget``, then the angles the policy did not name."""
    policy: list[SimplificationAngle] = [angle for angle in ANGLE_WIDGETS if angle == preferred_angle]
    if current_widget in HEAVY_WIDGETS:
        policy.append("formula_parts" if has_formula else "analogy_map")
    if course_slug == STATISTICS_COURSE:
        policy.append("visual_distribution")
    if any(keyword in title for keyword in GROWTH_KEYWORDS):
        policy.append("growth_curve")
    policy += ["analogy_map", "formula_parts", "concrete_numbers", "visual_distribution", "growth_curve"]
    return list(dict.fromkeys(policy))


def turn_message(prompt: object) -> str | None:
    """The learner's own words in a tutor run's prompt, or None: a lesson turn without a message is sent as a
    synthetic lesson prompt (``is_default_lesson_prompt``), which is not something the learner said."""
    if not isinstance(prompt, str):
        return None
    text = prompt.strip()
    return None if not text or is_default_lesson_prompt(text) else text


def lesson_confusion(deps: TutorDeps, message: str | None) -> ConfusionSignal:
    """``detect_confusion`` for a tutor turn. Outside a lesson there is no step to simplify: no confusion."""
    lesson = deps.lesson_context
    if lesson is None:
        return NO_CONFUSION
    return detect_confusion(message, lesson.action, deps.history, step_interaction_count=deps.step_interaction_count)


def simplifying_widget_for(lesson: LessonStepContext, shown_widgets: Sequence[str] = ()) -> AdaptiveWidgetDirective:
    """``select_simplifying_widget`` for a lesson step's own widget, past the ``shown_widgets`` of the step."""
    return select_simplifying_widget(
        lesson.target_widget,
        lesson.course_slug,
        lesson.step_title,
        calculator_preset=lesson.calculator_preset,
        shown_widgets=shown_widgets,
    )


def adaptive_context(deps: TutorDeps, message: str | None) -> dict[str, Any] | None:
    """The adaptive context block of a confused learner's turn (``ragbot.ai.deps.ADAPTIVE_TAG``): what showed the
    confusion, the widget the step shows, the simpler widget chosen for them, the widgets they have already been
    shown on the step (``shown_widgets``, least recently shown first) and which simpler explanation this is
    (``attempt``: 1, then one more for each widget shown besides the step's own), so the tutor picks a fresh
    analogy. None when they are not confused."""
    lesson = deps.lesson_context
    signal = lesson_confusion(deps, message)
    if lesson is None or not signal.detected:
        return None
    shown = list(deps.shown_widgets)
    return {
        "confusion_detected": True,
        "trigger": signal.trigger,
        "reason": signal.reason,
        "current_widget": lesson.target_widget,
        "adaptive_widget": simplifying_widget_for(lesson, shown).model_dump(mode="json"),
        "shown_widgets": shown,
        "attempt": 1 + len(set(shown) - {lesson.target_widget}),
    }


CONFUSION_INSTRUCTIONS = (
    "The learner asked for a simpler visual explanation. Write a 75-125 word micro-beat in three short paragraphs "
    "separated by blank lines (strictly under 50 words per paragraph) with no section headings or labels like "
    "'Everyday analogy:' or 'A simpler visual:': "
    "(1) one warm reassuring sentence that normalizes pausing and keeps things approachable, "
    "(2) one fresh everyday business analogy (like a coffee shop or lemonade stand) that makes the core intuition "
    "click, "
    "(3) one plain punchline tying the analogy back to the step and inviting them to explore the simpler visual now "
    "on screen (never say 'open the visual'). "
    "Set confusion_detected=True; the app automatically swaps in the simpler visual named in adaptive_context "
    "(never repeating the step's own visual or anything listed in adaptive_context.shown_widgets). "
    "adaptive_context.attempt counts the simpler explanations so far: on attempt 2 or later, use a completely "
    "different everyday analogy from any already in the conversation history. "
    "In learner-facing prose (answer_markdown, key_takeaway, next_action_hint), speak like a warm human finance "
    'professor: never say "widget", "widgets", "chunks", "sources", "RAG", "A2UI", "breakdown card", '
    '"confusion-breaker", PascalCase component names (such as ValuationCalculator or FormulaBreakdownCard), or course '
    'codes (such as ACC-101 or VAL-301); say "this calculator", "this chart", "this visual", or "this model" instead.'
)


@dataclass
class AdaptiveConfusionCapability(AbstractCapability[TutorDeps]):
    """Detects a confused learner and guarantees their reply swaps in a simpler widget, live and offline."""

    def get_instructions(self) -> Callable[[RunContext[TutorDeps]], str | None]:
        def confusion_instructions(ctx: RunContext[TutorDeps]) -> str | None:
            confused = lesson_confusion(ctx.deps, turn_message(ctx.prompt)).detected
            return CONFUSION_INSTRUCTIONS if confused else None

        return confusion_instructions

    async def after_output_validate(
        self, ctx: RunContext[TutorDeps], *, output_context: OutputContext, output: Any
    ) -> Any:
        lesson = ctx.deps.lesson_context
        if ctx.partial_output or lesson is None or not isinstance(output, TutorTurnOutput):
            return output
        confused = output.confusion_detected or output.adaptive_widget is not None
        if not (confused or lesson_confusion(ctx.deps, turn_message(ctx.prompt)).detected):
            return output
        directive = output.adaptive_widget
        shown = ctx.deps.shown_widgets
        fresh = simplifying_widget_for(lesson, shown)
        # Always a fresh, simpler visual: never the step's own widget, nor one the learner has already been shown
        # (unless the rotation has come back round to it).
        if directive is None or (
            directive.widget in {lesson.target_widget, *shown} and directive.widget != fresh.widget
        ):
            directive = fresh
        return output.model_copy(update={"confusion_detected": True, "adaptive_widget": directive})


# ---------------------------------------------------------------------------------------------------
# Pedagogy
# ---------------------------------------------------------------------------------------------------

FREE_FORM_ACTION = "free_form"  # the pedagogy.action of a turn outside a lesson


_NO_CHROME_RULE = (
    "HARD PARAGRAPH RULE: write 2-3 short paragraphs separated by blank lines, 25-45 words per paragraph and NEVER "
    "over 50 words (never one long unbroken block). Never repeat 'Step N of M', 'Welcome to ...', a bulleted syllabus "
    "roadmap, 'Goal:', 'The idea, step by step', 'Try this experiment:', or 'Key takeaway:' in answer_markdown—the "
    "interface already shows them. Define acronyms on first use, never tell the learner to 'open' a visual already on "
    "screen, write a <=20-word key_takeaway in your own words, and write a distinct 6-12 word next_action_hint."
)


def pedagogy_instructions(lesson: LessonStepContext) -> str | None:
    """Action-tailored Apple-Simple micro-beat instructions for a lesson turn, or None for ``still_confused`` (which
    ``AdaptiveConfusionCapability`` handles)."""
    course = lesson.course_title or lesson.course_slug
    if lesson.action == "welcome_lesson":
        return (
            f"Target 90-145 words in 3 short paragraphs (blank line between each, 25-45 words per paragraph — never "
            f"pack 100+ words into 2 long paragraphs). Start your first sentence with a warm, natural welcome to "
            f"{lesson.lesson_title} ({course}) assuming zero finance background—no banner heading and no roadmap "
            f"bullets. Jump straight into '{lesson.step_title}' with one concrete real-company or everyday intuition, "
            f"then close with a single inviting line toward the visual on screen. {_NO_CHROME_RULE}"
        )
    if lesson.action == "start_step":
        return (
            f"Target 90-145 words in 3 short paragraphs (blank line between each, 25-45 words per paragraph — never "
            f"pack 100+ words into 2 long paragraphs). Teach '{lesson.step_title}' intuitively using a concrete "
            "real-world company or everyday example before writing any formula, connect each input to business "
            f"meaning, and close with one natural nudge to explore the visual on screen. {_NO_CHROME_RULE}"
        )
    if lesson.action == "user_message":
        return (
            f"Target 60-115 words in 2-3 short paragraphs (blank line between each, 25-45 words per paragraph). "
            f"Answer the learner's question directly in the first sentence—never echo 'You asked: ...'—grounded in "
            f"the excerpts for '{lesson.step_title}'. Keep the tone warm, concise, and focused on what they asked. "
            f"{_NO_CHROME_RULE}"
        )
    if lesson.action == "widget_interaction":
        return (
            "Target 60-115 words in 2 short paragraphs (blank line between each, 25-45 words per paragraph). React "
            "first to the exact numbers the learner changed (before -> after and signed delta) in paragraph 1, then "
            "in paragraph 2 explain the direct economic intuition clearly in plain language—and if noting a trade-off, "
            "state specifically how heavier debt raises default risk and borrowing/equity costs without dropping "
            f"unexplained figures from another company's table. {_NO_CHROME_RULE}"
        )
    if lesson.action == "remediate":
        return (
            f"Target 75-125 words in 2-3 short paragraphs (blank line between each, 25-45 words per paragraph). The "
            f"learner missed '{lesson.step_title}' on the Mastery Test. Re-teach slowly from a fresh everyday angle, "
            "highlight the common trap in one clear sentence, and invite them back into the interactive model on "
            f"screen. {_NO_CHROME_RULE}"
        )
    if lesson.action == "advance_step":
        return (
            f"Target 45-80 words in 2 short paragraphs (blank line between them, 20-40 words each). Celebrate progress "
            f"on '{lesson.step_title}' in one warm sentence, distill the core idea in one plain sentence, and smoothly "
            f"introduce what comes next (or invite the Mastery Test if all steps are complete). {_NO_CHROME_RULE}"
        )
    return None


def pedagogy_attributes(deps: TutorDeps, output: object) -> dict[str, str | bool | int]:
    """The safe span attributes of a tutor run: its action, whether it found the learner confused, and the widget it
    adapted to ("none" when it did not). Never the learner's words."""
    action = deps.lesson_context.action if deps.lesson_context is not None else FREE_FORM_ACTION
    confused = isinstance(output, TutorTurnOutput) and output.confusion_detected
    directive = output.adaptive_widget if isinstance(output, TutorTurnOutput) else None
    return {
        "pedagogy.action": action,
        "pedagogy.confusion_detected": confused,
        "pedagogy.adapted_widget": directive.widget if directive is not None else "none",
    }


@dataclass
class PedagogyHooksCapability(AbstractCapability[TutorDeps]):
    """Action-tailored beginner pedagogy, and the run's pedagogy attributes on its span."""

    def get_instructions(self) -> Callable[[RunContext[TutorDeps]], str | None]:
        def action_instructions(ctx: RunContext[TutorDeps]) -> str | None:
            lesson = ctx.deps.lesson_context
            return pedagogy_instructions(lesson) if lesson is not None else None

        return action_instructions

    async def after_run(self, ctx: RunContext[TutorDeps], *, result: AgentRunResult[Any]) -> AgentRunResult[Any]:
        _set_span_attributes(pedagogy_attributes(ctx.deps, result.output))
        return result


def tutor_capabilities() -> list[AbstractCapability[TutorDeps]]:
    """The tutor's capabilities, in the order they run: grounding first, so the others see a grounded reply."""
    return [GroundingGuardrailCapability(), PedagogyHooksCapability(), AdaptiveConfusionCapability()]


__all__ = [
    "ANGLE_WIDGETS",
    "CONFUSION_INSTRUCTIONS",
    "CONFUSION_PHRASE",
    "CONFUSION_TRIGGERS",
    "HEAVY_WIDGETS",
    "MAX_HISTORY_MESSAGES",
    "MAX_TOTAL_HISTORY_MESSAGES",
    "NO_CONFUSION",
    "AdaptiveConfusionCapability",
    "ConfusionSignal",
    "ConfusionTrigger",
    "GroundingGuardrailCapability",
    "PedagogyHooksCapability",
    "adaptive_context",
    "bounded_conversation_history",
    "bounded_history",
    "check_tutor_output",
    "detect_confusion",
    "excerpt_mix",
    "grounding_problem",
    "lesson_confusion",
    "pedagogy_attributes",
    "pedagogy_instructions",
    "select_simplifying_widget",
    "simplifying_widget_for",
    "strip_inline_citations",
    "tutor_capabilities",
    "turn_message",
]
