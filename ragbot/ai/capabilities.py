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
from ragbot.ai.schemas import (
    AdaptiveWidgetDirective,
    AdaptiveWidgetName,
    ConfusionDiagnosis,
    SimplificationAngle,
    TutorTurnOutput,
)
from ragbot.answer import REFUSAL, Turn
from ragbot.course.models import ConfusionGapKind, WidgetInteractionEvent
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


def _interaction_unlocked_advance(interaction: WidgetInteractionEvent | None) -> bool:
    """Whether a widget interaction counts as completing/unlocking the active check rather than failing it."""
    if interaction is None:
        return False
    if interaction.interaction_type in ("confusion_diagnosis", "warmup_submit", "detour_complete"):
        return False
    if interaction.interaction_type in ("reveal_answer", "predict_answer"):
        return True
    if interaction.outputs.get("result") == "missed":
        return False
    if interaction.outputs.get("is_correct") in (0, 0.0, False) or interaction.inputs.get("correct") is False:
        return False
    if interaction.outputs.get("passed") in (0, 0.0, False):
        return False
    return True


def check_tutor_output(output: TutorTurnOutput, deps: TutorDeps) -> TutorTurnOutput:
    """Single grounding authority for a tutor reply: strip inline excerpt citations before checking grounding
    against ``deps.chunks`` (raising ``ModelRetry`` on failure), deduplicate/sort ``used_excerpt_numbers``, and
    set ``ready_to_advance`` only inside lessons when a check passed/revealed or advancing."""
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
        and (_interaction_unlocked_advance(deps.widget_interaction) or lesson.action == "advance_step")
    )
    if (
        lesson is not None
        and deps.widget_interaction is not None
        and not _interaction_unlocked_advance(deps.widget_interaction)
    ):
        ready = False
    else:
        ready = in_lesson and (candidate.ready_to_advance or must_advance)
    return candidate.model_copy(
        update={
            "answer_markdown": cleaned,
            "used_excerpt_numbers": sorted(set(candidate.used_excerpt_numbers)),
            "ready_to_advance": ready,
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
_WIDGET_REASONS: dict[str, str] = {
    "FinancialStatementBridge": "A step-by-step bridge walks through “{focus}” one dollar movement at a time so the arithmetic stays clear.",
    "PredictCheckCard": "A quick prediction check lets you test “{focus}” in one plain step before moving on.",
    "ClassifySortActivity": "A quick sorting activity separates the everyday pieces behind “{focus}” so they never blur together.",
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


_GAP_KINDS: frozenset[str] = frozenset(
    {"needs_diagnosis", "vocab_gap", "math_gap", "misconception", "prerequisite_gap", "example_gap"}
)


def diagnose_confusion(deps: TutorDeps, message: str | None) -> ConfusionDiagnosis | None:
    """Diagnose *why* a learner is stuck (word, numbers, wrong intuition, prerequisite, example, or ask first)."""
    lesson = deps.lesson_context
    if lesson is None:
        return None
    world = deps.world_context or lesson.world_context
    if deps.diagnosis:
        raw_kind = str(deps.diagnosis.get("gap_kind", "needs_diagnosis"))
        kind: ConfusionGapKind = (
            raw_kind if raw_kind in _GAP_KINDS else "needs_diagnosis"  # type: ignore[assignment]
        )
        return ConfusionDiagnosis(
            gap_kind=kind,
            target_term=str(deps.diagnosis.get("target_term", "")),
            target_prereq_step_id=str(deps.diagnosis.get("target_prereq_step_id", "")),
            misconception_tag=str(deps.diagnosis.get("misconception_tag", "")),
            learner_world=str(deps.diagnosis.get("learner_world", "")) or world,
        )
    inter = deps.widget_interaction
    if inter is not None and inter.interaction_type == "confusion_diagnosis":
        raw_kind = str(inter.inputs.get("gap_kind", "example_gap"))
        kind = raw_kind if raw_kind in _GAP_KINDS else "example_gap"  # type: ignore[assignment]
        prereq = str(inter.inputs.get("target_prereq_step_id", ""))
        if kind == "prerequisite_gap" and not prereq and lesson.prerequisite_step_ids:
            prereq = lesson.prerequisite_step_ids[0]
        return ConfusionDiagnosis(
            gap_kind=kind,
            target_term=str(inter.inputs.get("target_term", "")),
            target_prereq_step_id=prereq,
            misconception_tag=str(inter.inputs.get("misconception_tag", "")),
            learner_world=str(inter.inputs.get("learner_world", "")) or world,
        )
    if lesson.action == "remediate":
        return ConfusionDiagnosis(gap_kind="example_gap", learner_world=world)

    signal = lesson_confusion(deps, message)
    if not signal.detected:
        return None

    clean = " ".join((message or "").replace("’", "'").split()).strip()
    lower = clean.lower()
    if lesson.action == "still_confused" and (
        not lower or lower == lesson.step_title.lower() or lower == "this concept"
    ):
        return ConfusionDiagnosis(gap_kind="needs_diagnosis", learner_world=world)

    for mis in lesson.misconceptions:
        tag = str(mis.get("tag", ""))
        if tag and (tag.lower() in lower or tag.replace("_", " ") in lower):
            return ConfusionDiagnosis(gap_kind="misconception", misconception_tag=tag, learner_world=world)
    cash_words = ("cash", "bank", "checking")
    if ("profit" in lower and any(w in lower for w in cash_words)) or (
        "same thing" in lower and any(w in lower for w in cash_words)
    ):
        return ConfusionDiagnosis(gap_kind="misconception", misconception_tag="profit_equals_cash", learner_world=world)
    if (
        "gift card" in lower
        or ("upfront" in lower and "revenue" in lower)
        or ("before" in lower and "deliver" in lower)
    ):
        return ConfusionDiagnosis(
            gap_kind="misconception", misconception_tag="upfront_cash_is_revenue", learner_world=world
        )
    if ("book" in lower and "equity" in lower and ("worth" in lower or "negative" in lower)) or "bankrupt" in lower:
        return ConfusionDiagnosis(
            gap_kind="misconception", misconception_tag="book_equity_is_market_worth", learner_world=world
        )
    if "goodwill" in lower and "brand" in lower:
        return ConfusionDiagnosis(
            gap_kind="misconception", misconception_tag="goodwill_is_brand_value", learner_world=world
        )

    if any(kw in lower for kw in ("earlier", "forgot", "before", "previous", "prerequisite", "missed an earlier")):
        prereq = lesson.prerequisite_step_ids[0] if lesson.prerequisite_step_ids else ""
        return ConfusionDiagnosis(
            gap_kind="prerequisite_gap",
            target_prereq_step_id=prereq,
            learner_world=world,
        )
    for term_info in lesson.introduces_terms:
        t_name = str(term_info.get("term", ""))
        aliases = [str(a) for a in (term_info.get("aliases", ()) or ())]
        if any(cand and cand.lower() in lower for cand in (t_name, *aliases)):
            return ConfusionDiagnosis(gap_kind="vocab_gap", target_term=t_name, learner_world=world)
    if any(kw in lower for kw in ("what does", "mean", "word", "term", "jargon")):
        match = re.search(r"what\s+does\s+([a-z0-9\- ]+?)\s+mean", lower)
        target_term = match.group(1).strip() if match else ""
        return ConfusionDiagnosis(gap_kind="vocab_gap", target_term=target_term, learner_world=world)
    if any(kw in lower for kw in ("number", "math", "formula", "calculat", "add", "subtract")):
        return ConfusionDiagnosis(gap_kind="math_gap", learner_world=world)
    if any(kw in lower for kw in ("example", "shop", "bakery", "world", "story")):
        return ConfusionDiagnosis(gap_kind="example_gap", learner_world=world)
    if signal.trigger == "explicit_button":
        return ConfusionDiagnosis(gap_kind="needs_diagnosis", learner_world=world)
    return ConfusionDiagnosis(gap_kind="example_gap", learner_world=world)


def select_diagnostic_widget(
    lesson: LessonStepContext,
    diagnosis: ConfusionDiagnosis,
    shown_widgets: Sequence[str] = (),
) -> AdaptiveWidgetDirective:
    """Pick the best visual targeting the diagnosed gap (or a 1-click diagnostic card if unclear)."""
    focus = _focus(diagnosis.target_term or lesson.step_title)
    preset = lesson.calculator_preset or infer_preset(lesson.step_title)
    already_adapted = any(w != lesson.target_widget for w in shown_widgets)
    from ragbot.course.guided_cases import CLINIC_INVOICE_STEP_ID

    clinic_statements_showing = (
        lesson.step_id == CLINIC_INVOICE_STEP_ID
        and bool(shown_widgets)
        and shown_widgets[-1] == "FinancialStatementViewer"
    )
    if diagnosis.gap_kind == "needs_diagnosis" and (
        clinic_statements_showing or (not already_adapted and "PredictCheckCard" not in shown_widgets)
    ):
        return AdaptiveWidgetDirective(
            widget="PredictCheckCard",
            calculator_preset=None,
            reason=f"Let's find out which piece of '{lesson.step_title}' feels fuzzy so I can draw a visual aimed right at it.",
            simplification_angle="analogy_map",
            focus_concept=lesson.step_title,
            diagnosis=diagnosis,
        )
    if diagnosis.gap_kind == "needs_diagnosis":
        return simplifying_widget_for(lesson, shown_widgets).model_copy(update={"diagnosis": diagnosis})
    preferred: tuple[tuple[AdaptiveWidgetName, SimplificationAngle], ...]
    if diagnosis.gap_kind == "vocab_gap":
        preferred = (
            ("ConceptBreakdownMap", "analogy_map"),
            ("FinancialComparisonTable", "concrete_numbers"),
            ("FormulaBreakdownCard", "formula_parts"),
        )
    elif diagnosis.gap_kind == "math_gap":
        preferred = (
            ("FinancialStatementBridge", "concrete_numbers"),
            ("FormulaBreakdownCard", "formula_parts"),
            ("FinancialComparisonTable", "concrete_numbers"),
        )
    elif diagnosis.gap_kind == "misconception":
        preferred = (
            ("FinancialComparisonTable", "concrete_numbers"),
            ("ClassifySortActivity", "analogy_map"),
            ("ConceptBreakdownMap", "analogy_map"),
        )
    elif diagnosis.gap_kind == "prerequisite_gap":
        preferred = (
            ("PredictCheckCard", "analogy_map"),
            ("ConceptBreakdownMap", "analogy_map"),
            ("FinancialComparisonTable", "concrete_numbers"),
        )
    else:  # example_gap: defer to step-tailored simplification order (preset/course aware)
        return simplifying_widget_for(lesson, shown_widgets).model_copy(update={"diagnosis": diagnosis})
    avoid = {lesson.target_widget, *shown_widgets}
    for widget, angle in preferred:
        if widget not in avoid:
            reason_template = _WIDGET_REASONS.get(widget, _REASONS[angle])
            return AdaptiveWidgetDirective(
                widget=widget,
                calculator_preset=preset if widget in ("FormulaBreakdownCard", "ValuationCalculator") else None,
                reason=reason_template.format(focus=focus),
                simplification_angle=angle,
                focus_concept=focus,
                diagnosis=diagnosis,
            )
    fallback = simplifying_widget_for(lesson, shown_widgets)
    return fallback.model_copy(update={"diagnosis": diagnosis})


def adaptive_context(deps: TutorDeps, message: str | None) -> dict[str, Any] | None:
    """The adaptive context block of a confused learner's turn (``ragbot.ai.deps.ADAPTIVE_TAG``)."""
    lesson = deps.lesson_context
    diagnosis = diagnose_confusion(deps, message)
    if lesson is None or diagnosis is None:
        return None
    signal = lesson_confusion(deps, message)
    shown = list(deps.shown_widgets)
    directive = select_diagnostic_widget(lesson, diagnosis, shown)
    return {
        "confusion_detected": True,
        "trigger": signal.trigger if signal.detected else "diagnosis",
        "reason": signal.reason or "The learner specified what was confusing.",
        "current_widget": lesson.target_widget,
        "adaptive_widget": directive.model_dump(mode="json"),
        "diagnosis": diagnosis.model_dump(mode="json"),
        "world_context": diagnosis.learner_world or deps.world_context or lesson.world_context,
        "shown_widgets": shown,
        "attempt": 1 + len(set(shown) - {lesson.target_widget}),
    }


CONFUSION_INSTRUCTIONS = (
    "The learner needs help clarifying this idea. First check adaptive_context.diagnosis.gap_kind:\n"
    "- If gap_kind is 'needs_diagnosis': warmly normalize pausing in one sentence, ask specifically what feels "
    "unclear (an unfamiliar word, how the numbers move, an earlier idea that feels rusty, or wanting a different "
    "everyday example), and invite them to tap the quick diagnostic check on screen.\n"
    "- If gap_kind is 'vocab_gap', 'math_gap', 'misconception', 'example_gap', or 'prerequisite_gap': reassure briefly, "
    "directly address their diagnosed gap or wrong intuition using their world_context (default: coffee shop or bakery), "
    "explain the core idea from an everyday situation first, bold **any term newly defined** and **one short takeaway "
    "sentence**, and explain how the tailored visual now on screen demonstrates it (never say 'open the visual').\n"
    "On attempt 2 or later (per adaptive_context.attempt) avoid repeating the same example from history; use "
    "adaptive_context.shown_widgets so visuals never repeat. Set confusion_detected=True.\n"
    "Never use internal jargon ('widget', 'chunks', 'sources', 'RAG', 'A2UI', 'breakdown card', 'confusion-breaker', "
    "PascalCase component names like ValuationCalculator or FormulaBreakdownCard, or course codes like ACC-101)."
)


@dataclass
class AdaptiveConfusionCapability(AbstractCapability[TutorDeps]):
    """Detects a confused learner and guarantees a diagnostic check or tailored visual, live and offline."""

    def get_instructions(self) -> Callable[[RunContext[TutorDeps]], str | None]:
        def confusion_instructions(ctx: RunContext[TutorDeps]) -> str | None:
            return (
                CONFUSION_INSTRUCTIONS if diagnose_confusion(ctx.deps, turn_message(ctx.prompt)) is not None else None
            )

        return confusion_instructions

    async def after_output_validate(
        self, ctx: RunContext[TutorDeps], *, output_context: OutputContext, output: Any
    ) -> Any:
        lesson = ctx.deps.lesson_context
        if ctx.partial_output or lesson is None or not isinstance(output, TutorTurnOutput):
            return output
        diagnosis = diagnose_confusion(ctx.deps, turn_message(ctx.prompt))
        confused = output.confusion_detected or output.adaptive_widget is not None or diagnosis is not None
        if not confused:
            return output
        shown = ctx.deps.shown_widgets
        if diagnosis is not None:
            chosen = select_diagnostic_widget(lesson, diagnosis, shown)
            candidate = output.adaptive_widget
            if (
                candidate is not None
                and candidate.widget not in {lesson.target_widget, *shown}
                and (diagnosis.gap_kind != "needs_diagnosis" or candidate.widget != chosen.widget)
            ):
                directive = candidate
            elif diagnosis.gap_kind == "needs_diagnosis" and chosen.widget == "PredictCheckCard":
                directive = chosen
            elif candidate is not None and candidate.widget == chosen.widget:
                directive = candidate
            else:
                directive = chosen
        else:
            candidate = output.adaptive_widget
            fresh = simplifying_widget_for(lesson, shown)
            directive = (
                fresh
                if candidate is None
                or (candidate.widget in {lesson.target_widget, *shown} and candidate.widget != fresh.widget)
                else candidate
            )
        return output.model_copy(update={"confusion_detected": True, "adaptive_widget": directive})


# ---------------------------------------------------------------------------------------------------
# Pedagogy
# ---------------------------------------------------------------------------------------------------

FREE_FORM_ACTION = "free_form"  # the pedagogy.action of a turn outside a lesson


_NO_CHROME_RULE = (
    "PARAGRAPH PACING: keep paragraphs crisp and readable (<=85 words per paragraph, blank line between paragraphs) "
    "while taking whatever length the concept genuinely needs—never cram or truncate explanations just to stay short. "
    "NEVER repeat 'Step N of M', 'Welcome to ...', a bulleted syllabus roadmap, 'Goal:', 'The idea, step by step', "
    "'Try this experiment:', or 'Key takeaway:' in answer_markdown. NEVER drop an unexplained finance word before "
    "defining it in plain words. ALWAYS bold newly explained **terms** on first definition and bold ONE memorable "
    "**anchor phrase** (<=14 words; keep total bolding under ~20% of words, never bold whole paragraphs). Write a "
    "<=20-word key_takeaway and a distinct 6-12 word next_action_hint."
)


def pedagogy_instructions(lesson: LessonStepContext) -> str | None:
    """Action-tailored beginner-first pedagogy instructions, or None for ``still_confused`` (handled by confusion)."""
    course = lesson.course_title or lesson.course_slug
    world_hint = f" Prefer examples from the learner's world ({lesson.world_context})." if lesson.world_context else ""
    if lesson.action == "welcome_lesson":
        return (
            f"Welcome the learner warmly to {lesson.lesson_title} ({course}) in one natural opening sentence assuming zero "
            f"finance background (no banner heading, no roadmap bullets).{world_hint} If warmup_questions is present "
            f"in lesson_context, invite them to answer the two quick recall questions from earlier lessons before diving "
            f"into new material. Otherwise, teach '{lesson.step_title}' one idea at a time: everyday situation first -> "
            f"plain words -> newly defined **term** and concrete numbers -> invite them to try the check on screen before continuing. "
            f"{_NO_CHROME_RULE}"
        )
    if lesson.action == "start_step":
        return (
            f"Teach '{lesson.step_title}' one idea at a time without rushing.{world_hint} Open from an everyday "
            f"situation (such as {lesson.everyday_hook or 'a neighborhood coffee shop or bakery'}), explain the intuition "
            f"in plain words BEFORE naming the formal finance term, walk through small concrete numbers before any formula, "
            f"bold newly defined **terms** and one short **anchor line**, and invite the learner to try the active check on screen. "
            f"{_NO_CHROME_RULE}"
        )
    if lesson.action == "user_message":
        return (
            f"Answer the learner's question directly in your first sentence without echoing it back, grounded in the "
            f"excerpts for '{lesson.step_title}'.{world_hint} If they ask about a wrong intuition (like profit equaling cash), "
            f"acknowledge why it seems intuitive, show with concrete numbers where it breaks, and tie it back smoothly. "
            f"{_NO_CHROME_RULE}"
        )
    if lesson.action == "widget_interaction":
        return (
            "Respond directly to what the learner just tried in the interactive activity: if they adjusted numbers, name "
            "each changed input (only the new value of each input unless the block states before) and exact before -> after "
            "output delta in paragraph 1, then explain the business why. If they answered a check incorrectly (or carry a "
            "misconception_tag), respond warmly to their *specific* mistake—why that choice is tempting, where a concrete "
            "example disproves it—and invite another try or 'Show me the answer'. If they clicked 'Show me the answer', "
            f"walk through the solution gently and note that the idea will pop back later for practice. {_NO_CHROME_RULE}"
        )
    if lesson.action == "remediate":
        return (
            f"The learner missed '{lesson.step_title}' on the Mastery Test. Slow down, revisit the everyday intuition "
            f"from a fresh angle, highlight the exact mistake to avoid, and invite them back into the check on screen. "
            f"{_NO_CHROME_RULE}"
        )
    if lesson.action == "advance_step":
        return (
            f"Affirm completing '{lesson.step_title}' in one warm sentence, bold one concise anchor phrase to keep, "
            f"and smoothly preview the next step (or invite the Mastery Test if all steps are complete). {_NO_CHROME_RULE}"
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
    "diagnose_confusion",
    "excerpt_mix",
    "grounding_problem",
    "lesson_confusion",
    "pedagogy_attributes",
    "pedagogy_instructions",
    "select_diagnostic_widget",
    "select_simplifying_widget",
    "simplifying_widget_for",
    "strip_inline_citations",
    "tutor_capabilities",
    "turn_message",
]
