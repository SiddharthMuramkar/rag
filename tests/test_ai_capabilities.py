"""V2-M1: the tutor's Pydantic AI capabilities (``ragbot.ai.capabilities``) and token streaming.

Covers confusion detection (all four triggers, their precedence and determinism), the simpler-widget policy, the
grounding guardrail (inline citations stripped, out-of-range excerpts retried, history bounded), the pedagogy and
confusion instructions, the offline tutor's welcome and confusion replies, ``stream_tutor_turn`` offline and on
TestModel, and the Logfire attributes the capabilities add. Models are the offline FunctionModels, TestModel or
scripted FunctionModels: no live API is called.
"""

import asyncio
import json
import re
from dataclasses import replace

import logfire
import pytest
from pydantic_ai.exceptions import ModelRetry
from pydantic_ai.messages import ModelRequest, ModelResponse, TextPart, ToolCallPart, ToolReturnPart, UserPromptPart
from pydantic_ai.models.function import AgentInfo, DeltaToolCall, FunctionModel
from pydantic_ai.models.test import TestModel

from ragbot import observability
from ragbot.a2ui_composer import validate_messages
from ragbot.a2ui_contract import WIDGET_NAMES
from ragbot.ai.agents import (
    FETCH_TOOL_NAME,
    STREAM_CHUNK_CHARS,
    TutorStreamEvent,
    TutorTurn,
    finance_tutor_agent,
    run_tutor_turn,
    stream_tutor_turn,
    word_chunks,
)
from ragbot.ai.capabilities import (
    ANGLE_WIDGETS,
    CONFUSION_INSTRUCTIONS,
    CONFUSION_TRIGGERS,
    MAX_HISTORY_MESSAGES,
    MAX_TOTAL_HISTORY_MESSAGES,
    NO_CONFUSION,
    AdaptiveConfusionCapability,
    ConfusionSignal,
    GroundingGuardrailCapability,
    PedagogyHooksCapability,
    adaptive_context,
    bounded_conversation_history,
    bounded_history,
    check_tutor_output,
    detect_confusion,
    excerpt_mix,
    grounding_problem,
    pedagogy_attributes,
    pedagogy_instructions,
    select_simplifying_widget,
    strip_inline_citations,
    turn_message,
)
from ragbot.ai.deps import (
    ADAPTIVE_TAG,
    DEFAULT_LESSON_PROMPT,
    TUTOR_ACTIONS,
    WidgetDeps,
    course_title_for,
    default_lesson_prompt,
    lesson_step_context,
    render_tutor_context,
    render_widget_context,
)
from ragbot.ai.offline_models import (
    EXPLORE_HINT,
    MASTERY_HINT,
    NEXT_STEP_HINT_TEMPLATE,
    PRESETS,
    VISUAL_HINT,
    WidgetRequest,
    adaptive_directive,
    build_widget_surface,
    history_from_messages,
    infer_preset,
    parse_tutor_prompt,
    parse_widget_prompt,
)
from ragbot.ai.schemas import SIMPLIFICATION_ANGLES, AdaptiveWidgetDirective, TutorTurnOutput
from ragbot.answer import REFUSAL, Turn
from ragbot.course.models import TurnAction, WidgetInteractionEvent
from ragbot.observability import (
    ADAPTIVE_WIDGET_SPAN,
    CHUNK_ID_ATTRIBUTES,
    COURSE_JOURNEY_SPAN,
    adaptive_widget_attributes,
)
from tests.test_ai_agents import (  # noqa: F401  (fixtures and helpers shared with the agent tests)
    EXCERPTS,
    LESSON,
    LESSON_ID,
    SLIDER_EVENT,
    instrumented,
    no_network,
    scripted_model,
    tutor_deps,
    valid_tutor_args,
)

TERM_STEP = f"{LESSON_ID}--s1"  # "Discounting cash flows": a FormulaBreakdownCard
WACC_STEP = f"{LESSON_ID}--s2"  # "The cost of capital": a ValuationCalculator with the wacc preset
DCF_STEP = f"{LESSON_ID}--s4"  # "Putting the DCF together": a SensitivityMatrix
HISTORY = (
    Turn(question="What is the debt ratio?", answer="The share of financing that comes from debt."),
    Turn(question="And why does it change WACC?", answer="Debt is cheaper than equity, after taxes."),
)


def lesson_deps(step_id: str = WACC_STEP, action: str = "start_step", **overrides):
    return tutor_deps(lesson_context=lesson_step_context(LESSON, step_id, action), **overrides)


def run(coroutine):
    return asyncio.run(coroutine)


async def collect(deps, message, **kwargs) -> list[TutorStreamEvent]:
    return [event async for event in stream_tutor_turn(deps, message, **kwargs)]


def recording_model(name="recording"):
    """A FunctionModel answering with valid tutor output, recording each request's instructions and messages."""
    seen: list[tuple[str, list]] = []

    def respond(messages: list, info: AgentInfo) -> ModelResponse:
        seen.append((info.instructions or "", list(messages)))
        return ModelResponse(parts=[ToolCallPart(info.output_tools[0].name, valid_tutor_args())])

    return FunctionModel(respond, model_name=name), seen


# --- the agent carries the capabilities ----------------------------------------------------------


def test_tutor_agent_carries_the_three_capabilities_in_order():
    kinds = [type(capability) for capability in finance_tutor_agent.root_capability.capabilities]
    ours = [kind for kind in kinds if kind.__module__ == "ragbot.ai.capabilities"]

    assert ours == [GroundingGuardrailCapability, PedagogyHooksCapability, AdaptiveConfusionCapability]


def test_the_tutor_actions_are_the_course_turn_actions():
    assert TurnAction.__args__ == TUTOR_ACTIONS  # the course API accepts every one (V2-M4), in the same order
    assert {"welcome_lesson", "still_confused"} <= set(TUTOR_ACTIONS)


# --- confusion detection ---------------------------------------------------------------------------


def test_the_explicit_button_is_confusion():
    signal = detect_confusion(None, "still_confused", ())

    assert signal == ConfusionSignal(True, signal.reason, "explicit_button")
    assert signal.reason


def test_a_remediation_is_confusion():
    assert detect_confusion("", "remediate", ()).trigger == "remediation"


@pytest.mark.parametrize(
    "message",
    [
        "I don't understand the debt ratio",
        "i dont get it",
        "I don’t follow",  # a curly apostrophe
        "I'm so confused",
        "Im lost here",
        "This is going too fast",
        "Can you explain it simpler?",
        "Explain again please",
        "Explain like I'm five",
        "Please break it down for me",
        "Break this down",
        "WACC makes no sense",
        "ELI5 the cost of capital",
        "It is still not clear",
        "What does beta mean?",
        "I   don't\n understand",  # runs of whitespace
    ],
)
def test_a_confused_phrase_is_confusion(message):
    signal = detect_confusion(message, "user_message", ())

    assert (signal.detected, signal.trigger) == (True, "confusion_phrase")
    assert message not in signal.reason  # never the learner's words


@pytest.mark.parametrize(
    "message",
    ["What is the cost of equity?", "Thanks, that helps", "Understood!", "I understand now", "Explain WACC"],
)
def test_a_plain_message_is_not_confusion(message):
    assert detect_confusion(message, "user_message", ()) == NO_CONFUSION


def test_a_third_question_without_trying_the_widget_is_confusion():
    signal = detect_confusion("And the tax rate?", "user_message", HISTORY, step_interaction_count=0)

    assert (signal.detected, signal.trigger) == (True, "repeated_question")


@pytest.mark.parametrize(
    ("history", "count", "action"),
    [
        (HISTORY, None, "user_message"),  # interactions not tracked: no question counts as repeated
        (HISTORY, 1, "user_message"),  # the learner tried the widget
        (HISTORY[:1], 0, "user_message"),  # only the second question
        (HISTORY, 0, "start_step"),  # not a question
        (HISTORY, 0, "widget_interaction"),
    ],
)
def test_a_question_is_repeated_only_on_a_third_question_without_an_interaction(history, count, action):
    assert detect_confusion("And the tax rate?", action, history, step_interaction_count=count) == NO_CONFUSION


def test_triggers_go_by_precedence():
    confused = "I don't understand"
    assert detect_confusion(confused, "still_confused", HISTORY, step_interaction_count=0).trigger == "explicit_button"
    assert detect_confusion(confused, "remediate", HISTORY, step_interaction_count=0).trigger == "remediation"
    assert detect_confusion(confused, "user_message", HISTORY, step_interaction_count=0).trigger == "confusion_phrase"
    assert {"explicit_button", "remediation", "confusion_phrase", "repeated_question", "none"} == set(
        CONFUSION_TRIGGERS
    )


def test_detection_is_deterministic():
    cases = [
        (None, "still_confused", (), None),
        ("", "remediate", (), None),
        ("I'm lost", "user_message", (), None),
        ("And debt?", "user_message", HISTORY, 0),
        ("And debt?", "user_message", HISTORY, None),
    ]
    first = [detect_confusion(m, a, h, step_interaction_count=c) for m, a, h, c in cases]

    assert [detect_confusion(m, a, h, step_interaction_count=c) for m, a, h, c in cases] == first


def test_lesson_confusion_needs_a_lesson():
    free_form = tutor_deps()

    assert adaptive_context(free_form, "I don't understand") is None
    assert adaptive_context(lesson_deps(action="start_step"), None) is None


# --- the simpler-widget policy ----------------------------------------------------------------------


def test_a_calculator_with_a_formula_gives_way_to_the_formula_card():
    directive = select_simplifying_widget(
        "ValuationCalculator", "valuation-online", "The cost of capital", calculator_preset="wacc"
    )

    assert (directive.widget, directive.simplification_angle, directive.calculator_preset) == (
        "FormulaBreakdownCard",
        "formula_parts",
        "wacc",
    )
    assert directive.focus_concept == "The cost of capital"
    assert "The cost of capital" in directive.reason


def test_a_heavy_widget_without_a_formula_gives_way_to_the_concept_map():
    title = "Why firms borrow"
    assert infer_preset(title) is None

    for heavy in ("ValuationCalculator", "SensitivityMatrix", "CapitalStructureCurveChart"):
        directive = select_simplifying_widget(heavy, "corporate-finance-online", title)
        assert (directive.widget, directive.simplification_angle, directive.calculator_preset) == (
            "ConceptBreakdownMap",
            "analogy_map",
            None,
        )


def test_a_heavy_widget_whose_title_names_a_formula_gives_way_to_its_formula_card():
    directive = select_simplifying_widget("SensitivityMatrix", "valuation-online", "Estimating the cost of equity")

    assert directive.widget == "FormulaBreakdownCard"
    assert directive.calculator_preset == infer_preset("Estimating the cost of equity") is not None


def test_a_statistics_concept_gets_the_distribution_chart():
    directive = select_simplifying_widget("FormulaBreakdownCard", "statistics", "Standard deviation")

    assert (directive.widget, directive.simplification_angle) == ("DistributionChart", "visual_distribution")


@pytest.mark.parametrize(
    "title", ["The time value of money", "Compounding", "Discounting cash flows", "Present value", "Growth rates"]
)
def test_a_time_value_concept_gets_the_growth_chart(title):
    directive = select_simplifying_widget("FormulaBreakdownCard", "foundations-of-finance", title)

    assert (directive.widget, directive.simplification_angle) == ("CompoundGrowthVisualizer", "growth_curve")


def test_any_other_concept_gets_the_concept_map_and_the_concept_map_the_formula_card():
    plain = select_simplifying_widget("FinancialStatementBridge", "accounting", "The income statement")
    from_map = select_simplifying_widget("ConceptBreakdownMap", "accounting", "The income statement")

    assert (plain.widget, plain.simplification_angle) == ("ConceptBreakdownMap", "analogy_map")
    assert (from_map.widget, from_map.simplification_angle) == ("FormulaBreakdownCard", "formula_parts")


def test_a_widget_already_simple_for_its_concept_moves_on():
    chart = select_simplifying_widget("DistributionChart", "statistics", "Standard deviation")
    growth = select_simplifying_widget("CompoundGrowthVisualizer", "foundations-of-finance", "Compounding")

    assert chart.widget == growth.widget == "ConceptBreakdownMap"


@pytest.mark.parametrize("angle", SIMPLIFICATION_ANGLES)
def test_a_preferred_angle_picks_its_widget(angle):
    directive = select_simplifying_widget(
        "ValuationCalculator", "valuation-online", "The cost of capital", preferred_angle=angle
    )

    assert (directive.widget, directive.simplification_angle) == (ANGLE_WIDGETS[angle], angle)
    assert (directive.calculator_preset is not None) == (angle == "formula_parts")


def test_a_preferred_angle_whose_widget_is_the_current_one_falls_back_to_the_policy():
    directive = select_simplifying_widget(
        "DistributionChart", "statistics", "Standard deviation", preferred_angle="visual_distribution"
    )

    assert directive.widget == "ConceptBreakdownMap"
    assert select_simplifying_widget("ConceptBreakdownMap", "accounting", "x", preferred_angle="nonsense").widget == (
        "FormulaBreakdownCard"
    )


@pytest.mark.parametrize("widget", WIDGET_NAMES)
def test_the_simpler_widget_is_never_the_current_one(widget):
    for course in ("statistics", "valuation-online", "accounting"):
        for title in ("The cost of capital", "Compounding", "Standard deviation", "The income statement"):
            first = select_simplifying_widget(widget, course, title)
            assert first.widget != widget
            assert select_simplifying_widget(widget, course, title) == first  # deterministic


def test_a_blank_concept_title_still_gets_a_focus():
    assert select_simplifying_widget("ExcerptComparisonPanel", "accounting", "   ").focus_concept == "this concept"


# --- grounding guardrail ------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("WACC blends equity and debt [1].", "WACC blends equity and debt."),
        ("Debt is cheaper [Excerpt 2], after taxes [1, 3].", "Debt is cheaper, after taxes."),
        ("See [Excerpts 1 and 4] for more.", "See for more."),
        ("Line one [2]\nLine two [excerpt #3]", "Line one\nLine two"),
        ("Values x[1] and \\[1\\] stay.", "Values x[1] and \\[1\\] stay."),
        ("No citation here.", "No citation here."),
    ],
)
def test_inline_citations_are_stripped(text, expected):
    assert strip_inline_citations(text) == expected


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("The cost of debt [2].", "The cost of debt."),
        ("[Excerpt 2]", ""),
        ("[Excerpt 7] names an excerpt in words.", "names an excerpt in words."),
        ("see [1, 3]", "see"),
        ("A probability lies in [0, 1].", "A probability lies in [0, 1]."),
        ("The weights [60, 40] add up.", "The weights [60, 40] add up."),
        ("Years [1-5] are the growth phase.", "Years [1-5] are the growth phase."),
        ("[7]", "[7]"),
        ("$R \\in [0, 1]$", "$R \\in [0, 1]$"),
        ("$R \\in [1, 2]$ holds [1].", "$R \\in [1, 2]$ holds."),
        (
            "$$x_{[1]}$$ and \\(a [2] b\\) and \\[c [3] d\\] stay [3].",
            "$$x_{[1]}$$ and \\(a [2] b\\) and \\[c [3] d\\] stay.",
        ),
        ("It costs $5 million [1] and $3 million [2].", "It costs $5 million and $3 million."),
        ("`a [1]` is code [1].", "`a [1]` is code."),
        ("```\nrow = table [1]\n```\nDone [1].", "```\nrow = table [1]\n```\nDone."),
        ("See [1](http://x) there.", "See [1](http://x) there."),
        ("See [the notes][1] there.", "See [the notes][1] there."),
        ("See [1][notes] there.", "See [1][notes] there."),
        ("Text.\n\n[1]: http://x", "Text.\n\n[1]: http://x"),
        ("  [2]: http://x", "  [2]: http://x"),
        ("Debt [1]and equity.", "Debt and equity."),
        ("Two  spaces , kept [1].", "Two  spaces , kept."),
    ],
)
def test_only_excerpt_citations_are_stripped_when_the_excerpts_are_counted(text, expected):
    assert strip_inline_citations(text, 3) == expected


def test_a_bracket_of_numbers_is_a_citation_only_within_the_excerpt_count():
    assert strip_inline_citations("In [3] months [2].", 2) == "In [3] months."
    assert strip_inline_citations("In [3] months [2].", 0) == "In [3] months [2]."
    assert strip_inline_citations("In [3] months [2].") == "In months."


def test_a_reply_keeps_an_interval_that_is_not_a_citation(no_network):
    model, _ = scripted_model(valid_tutor_args(answer_markdown="Beta lies in [0, 9] here [1].\n"))

    output = run_tutor_turn(tutor_deps(), "What is beta?", model=model).output

    assert output.answer_markdown == "Beta lies in [0, 9] here."


def test_the_grounding_problems_name_what_to_fix():
    ok = TutorTurnOutput(**valid_tutor_args())

    assert grounding_problem(ok, 3) is None
    assert "answer_markdown is empty" in grounding_problem(ok.model_copy(update={"answer_markdown": " "}), 3)
    assert "Use only numbers from 1 to 3" in grounding_problem(ok.model_copy(update={"used_excerpt_numbers": [4]}), 3)
    assert "there are no numbered excerpts" in grounding_problem(ok, 0)
    assert "must be exactly" in grounding_problem(ok.model_copy(update={"is_refusal": True}), 3)
    refusal = ok.model_copy(update={"answer_markdown": REFUSAL, "used_excerpt_numbers": []})
    assert "is_refusal must be true" in grounding_problem(refusal, 3)
    cited = refusal.model_copy(update={"is_refusal": True, "used_excerpt_numbers": [1]})
    assert "relies on no excerpts" in grounding_problem(cited, 3)


def test_a_reply_with_inline_citations_reaches_the_learner_without_them(no_network):
    model, _ = scripted_model(
        valid_tutor_args(answer_markdown="WACC blends equity and debt [1]. Debt is cheaper [Excerpt 2].")
    )

    output = run_tutor_turn(tutor_deps(), "What is WACC?", model=model).output

    assert output.answer_markdown == "WACC blends equity and debt. Debt is cheaper."


def test_a_reply_citing_an_unknown_excerpt_is_retried(no_network):
    model, requests = scripted_model(valid_tutor_args(used_excerpt_numbers=[9]), valid_tutor_args())

    output = run_tutor_turn(tutor_deps(), "What is WACC?", model=model).output

    assert output.used_excerpt_numbers == [1]
    assert len(requests) == 2
    assert "used_excerpt_numbers [9] are not excerpt numbers" in requests[1]


def test_check_tutor_output_strips_inline_citations_before_grounding_check():
    deps = tutor_deps()
    # A citation-only reply becomes empty once stripped, so grounding_problem must see the stripped text and retry.
    citation_only = TutorTurnOutput(**valid_tutor_args(answer_markdown=" [1] "))
    with pytest.raises(ModelRetry, match="answer_markdown is empty"):
        check_tutor_output(citation_only, deps)

    # A refusal carrying a stray inline citation is stripped cleanly to the exact refusal sentence before checking.
    refusal_with_cite = TutorTurnOutput(
        **valid_tutor_args(answer_markdown=f"{REFUSAL} [1]", is_refusal=True, used_excerpt_numbers=[])
    )
    checked_refusal = check_tutor_output(refusal_with_cite, deps)
    assert checked_refusal.answer_markdown == REFUSAL
    assert checked_refusal.is_refusal is True

    # A refusal sentence with a citation and is_refusal=False must still be caught after stripping.
    mislabeled = TutorTurnOutput(
        **valid_tutor_args(answer_markdown=f"{REFUSAL} [2]", is_refusal=False, used_excerpt_numbers=[])
    )
    with pytest.raises(ModelRetry, match="is_refusal must be true"):
        check_tutor_output(mislabeled, deps)

    # Deduplicates/sorts used_excerpt_numbers, trims whitespace, and clears ready_to_advance outside lessons.
    noisy = TutorTurnOutput(
        **valid_tutor_args(
            answer_markdown="  WACC blends equity and debt [1].  ",
            used_excerpt_numbers=[3, 1, 1],
            ready_to_advance=True,
        )
    )
    normalized = check_tutor_output(noisy, deps)
    assert normalized.answer_markdown == "WACC blends equity and debt."
    assert normalized.used_excerpt_numbers == [1, 3]
    assert normalized.ready_to_advance is False

    in_lesson = check_tutor_output(noisy, lesson_deps(action="advance_step"))
    assert in_lesson.ready_to_advance is True

    # Even if a live model forgets ready_to_advance=True on widget_interaction or advance_step, normalize it to True.
    missed_advance = TutorTurnOutput(
        **valid_tutor_args(answer_markdown="Debt rose to 50%, lowering WACC.", ready_to_advance=False)
    )
    assert check_tutor_output(missed_advance, lesson_deps(action="advance_step")).ready_to_advance is True
    assert (
        check_tutor_output(
            missed_advance,
            lesson_deps(
                action="widget_interaction",
                widget_interaction=WidgetInteractionEvent(
                    widget_name="ValuationCalculator",
                    interaction_type="slider_change",
                    summary="Debt ratio 50%.",
                    inputs={"debtRatio": 50.0},
                    outputs={"wacc": 7.25},
                ),
            ),
        ).ready_to_advance
        is True
    )


def test_a_citation_only_reply_is_retried_through_the_grounding_capability(no_network):
    model, requests = scripted_model(valid_tutor_args(answer_markdown="[1]"), valid_tutor_args())

    output = run_tutor_turn(tutor_deps(), "What is WACC?", model=model).output

    assert output.answer_markdown == valid_tutor_args()["answer_markdown"]
    assert len(requests) == 2
    assert "answer_markdown is empty" in requests[1]


def _messages(count: int) -> list:
    messages: list = [ModelRequest(parts=[UserPromptPart("question")])]
    while len(messages) < count:
        messages.append(ModelResponse(parts=[TextPart(f"reply {len(messages)}")]))
        messages.append(ModelRequest(parts=[UserPromptPart(f"more {len(messages)}")]))
    return messages[:count]


def _prior_pairs(count: int) -> list:
    messages: list = []
    for index in range(1, count + 1):
        messages.append(ModelRequest(parts=[UserPromptPart(f"prior q{index}")]))
        messages.append(ModelResponse(parts=[TextPart(f"prior a{index}")]))
    return messages


def _tool_turn(tool_rounds: int) -> list:
    messages: list = [ModelRequest(parts=[UserPromptPart("current question")])]
    for index in range(1, tool_rounds + 1):
        messages.append(ModelResponse(parts=[ToolCallPart(FETCH_TOOL_NAME, {"query": f"q{index}"}, f"call-{index}")]))
        messages.append(ModelRequest(parts=[ToolReturnPart(FETCH_TOOL_NAME, f"res {index}", f"call-{index}")]))
    return messages


def test_history_is_bounded_to_the_prompt_and_the_latest_exchanges():
    short = _messages(MAX_HISTORY_MESSAGES)
    assert bounded_history(short) is short

    long = _messages(25)
    kept = bounded_history(long)
    assert len(kept) <= MAX_HISTORY_MESSAGES
    assert kept[0] is long[0]
    assert isinstance(kept[1], ModelResponse)
    assert kept[-1] is long[-1]


def test_bounded_conversation_history_keeps_complete_prior_pairs_and_current_turn():
    prior = _prior_pairs(12)  # 24 messages
    current = [ModelRequest(parts=[UserPromptPart("current question")])]
    combined = [*prior, *current]

    kept = bounded_conversation_history(combined, prior_count=len(prior))

    assert len(kept) <= MAX_TOTAL_HISTORY_MESSAGES
    assert len(kept) == 19  # 9 complete (user, assistant) pairs + current prompt
    assert kept[-1] is current[0]
    kept_prior = kept[:-1]
    assert len(kept_prior) % 2 == 0
    assert all(isinstance(kept_prior[i], ModelRequest) for i in range(0, len(kept_prior), 2))
    assert all(isinstance(kept_prior[i], ModelResponse) for i in range(1, len(kept_prior), 2))
    assert kept_prior[0] is prior[6]  # oldest 3 pairs dropped cleanly


def test_bounded_conversation_history_bounds_both_prior_pairs_and_tool_loop():
    prior = _prior_pairs(6)  # 12 messages
    current = _tool_turn(7)  # 15 messages (exceeds MAX_HISTORY_MESSAGES=12)
    combined = [*prior, *current]

    kept = bounded_conversation_history(combined, prior_count=len(prior))

    assert len(kept) <= MAX_TOTAL_HISTORY_MESSAGES
    current_start = kept.index(current[0])
    kept_prior = kept[:current_start]
    kept_current = kept[current_start:]
    assert len(kept_current) <= MAX_HISTORY_MESSAGES
    assert isinstance(kept_current[1], ModelResponse)  # no orphaned ToolReturnPart
    assert kept_current[-1] is current[-1]
    assert len(kept_prior) % 2 == 0
    assert all(isinstance(kept_prior[i], ModelRequest) for i in range(0, len(kept_prior), 2))
    assert all(isinstance(kept_prior[i], ModelResponse) for i in range(1, len(kept_prior), 2))


def test_bounded_conversation_history_drops_dangling_or_orphaned_prior_messages():
    dangling_prior = [
        ModelResponse(parts=[TextPart("orphan response")]),
        ModelRequest(parts=[UserPromptPart("q1")]),
        ModelResponse(parts=[TextPart("a1")]),
        ModelRequest(parts=[UserPromptPart("unanswered q2")]),
    ]
    current = [ModelRequest(parts=[UserPromptPart("current")])]

    kept = bounded_conversation_history([*dangling_prior, *current], prior_count=len(dangling_prior))

    assert kept == [dangling_prior[1], dangling_prior[2], current[0]]
    assert bounded_conversation_history([], prior_count=0) == []


def test_a_long_tool_loop_sends_the_model_a_bounded_history(no_network):
    lengths: list[int] = []

    def respond(messages: list, info: AgentInfo) -> ModelResponse:
        lengths.append(len(messages))
        if len(lengths) < 7:
            return ModelResponse(parts=[ToolCallPart(FETCH_TOOL_NAME, {"query": f"cost of debt {len(lengths)}"})])
        return ModelResponse(parts=[ToolCallPart(info.output_tools[0].name, valid_tutor_args())])

    run_tutor_turn(tutor_deps(), "What is WACC?", model=FunctionModel(respond))

    assert len(lengths) == 7
    assert max(lengths) <= MAX_HISTORY_MESSAGES
    assert lengths[:6] == [1, 3, 5, 7, 9, 11]


def test_process_history_bounds_native_message_history_in_agent_run(no_network):
    seen_histories: list[list] = []

    def respond(messages: list, info: AgentInfo) -> ModelResponse:
        seen_histories.append(list(messages))
        if len(seen_histories) < 4:
            return ModelResponse(parts=[ToolCallPart(FETCH_TOOL_NAME, {"query": f"debt {len(seen_histories)}"})])
        return ModelResponse(parts=[ToolCallPart(info.output_tools[0].name, valid_tutor_args())])

    prior = _prior_pairs(12)  # 24 prior messages
    run(
        finance_tutor_agent.run(
            "What is WACC?",
            deps=tutor_deps(),
            model=FunctionModel(respond),
            message_history=prior,
        )
    )

    assert len(seen_histories) == 4
    for sent in seen_histories:
        assert len(sent) <= MAX_TOTAL_HISTORY_MESSAGES
        assert isinstance(sent[0], ModelRequest)
        assert any(isinstance(part, UserPromptPart) for part in sent[0].parts)


def test_the_excerpt_mix_counts_excerpts_by_kind():
    mix = excerpt_mix(tutor_deps())

    assert mix["grounding.excerpt_count"] == len(EXCERPTS)
    assert sum(value for key, value in mix.items() if key != "grounding.excerpt_count") == len(EXCERPTS)
    assert (mix["grounding.slide_excerpts"], mix["grounding.transcript_excerpts"]) == (4, 1)
    assert mix["grounding.image_excerpts"] == 1


# --- adaptive confusion --------------------------------------------------------------------------------


def test_the_explicit_button_gets_reassurance_an_analogy_and_a_simpler_widget(no_network):
    output = run_tutor_turn(lesson_deps(action="still_confused"), "").output

    assert output.confusion_detected is True
    assert output.adaptive_widget is not None
    assert (output.adaptive_widget.widget, output.adaptive_widget.focus_concept) == (
        "PredictCheckCard",
        "The cost of capital",
    )
    assert "No rush" in output.answer_markdown or "fuzz" in output.answer_markdown
    assert output.next_action_hint == VISUAL_HINT
    assert output.recommended_widget == "ValuationCalculator"  # the step's own widget is still named

    # Pressing again after diagnostic PredictCheckCard rotates to FormulaBreakdownCard with reassurance & analogy.
    second = run_tutor_turn(lesson_deps(action="still_confused", shown_widgets=("PredictCheckCard",)), "").output
    assert second.adaptive_widget == AdaptiveWidgetDirective(
        widget="FormulaBreakdownCard",
        calculator_preset="wacc",
        reason=second.adaptive_widget.reason,
        simplification_angle="formula_parts",
        focus_concept="The cost of capital",
        diagnosis=second.adaptive_widget.diagnosis,
    )
    text = second.answer_markdown
    assert "### Step" not in text
    assert "**Goal:**" not in text
    assert "**Everyday analogy:**" not in text
    assert "**A simpler visual:**" not in text
    assert "**Try this experiment:**" not in text
    assert "**Key takeaway:**" not in text
    assert "No worries" in text
    assert "lemonade" in text
    assert second.adaptive_widget.reason in text
    assert len(text.split()) <= 150
    assert max(len(paragraph.split()) for paragraph in text.split("\n\n")) <= 85


def test_a_remediation_keeps_its_opening_and_adapts(no_network):
    output = run_tutor_turn(lesson_deps(step_id=TERM_STEP, action="remediate"), "").output

    assert "Let's revisit this concept slowly" in output.answer_markdown
    assert "### Step" not in output.answer_markdown
    assert "**Goal:**" not in output.answer_markdown
    assert len(output.answer_markdown.split()) <= 130
    assert output.confusion_detected is True
    assert output.adaptive_widget.widget == "CompoundGrowthVisualizer"
    assert output.adaptive_widget.simplification_angle == "growth_curve"


def test_a_confused_message_is_answered_and_adapted(no_network):
    question = "I don't understand what the debt ratio does to WACC"

    output = run_tutor_turn(lesson_deps(action="user_message"), question).output

    assert "You asked:" not in output.answer_markdown
    assert "### Step" not in output.answer_markdown
    assert "No worries" in output.answer_markdown
    assert len(output.answer_markdown.split()) <= 120
    assert output.adaptive_widget.widget == "FormulaBreakdownCard"


def test_a_repeated_question_adapts_only_when_the_step_counts_interactions(no_network):
    question = "What is the tax rate for?"
    tracked = run_tutor_turn(lesson_deps(action="user_message", history=HISTORY, step_interaction_count=0), question)
    untracked = run_tutor_turn(lesson_deps(action="user_message", history=HISTORY), question)

    assert tracked.output.adaptive_widget is not None
    assert (untracked.output.confusion_detected, untracked.output.adaptive_widget) == (False, None)


def test_a_turn_without_confusion_is_unchanged(no_network):
    output = run_tutor_turn(lesson_deps(action="start_step"), "").output

    assert (output.confusion_detected, output.adaptive_widget) == (False, None)
    assert "No worries" not in output.answer_markdown


def test_a_free_form_question_never_adapts(no_network):
    output = run_tutor_turn(tutor_deps(), "I'm confused: what is the weighted average cost of capital?").output

    assert (output.confusion_detected, output.adaptive_widget) == (False, None)


def test_a_model_that_ignores_the_confusion_still_returns_a_simpler_widget(no_network):
    model, _ = scripted_model(valid_tutor_args())

    output = run_tutor_turn(lesson_deps(action="still_confused"), "", model=model).output

    assert output.confusion_detected is True
    assert output.adaptive_widget is not None and output.adaptive_widget.widget == "PredictCheckCard"
    rotated = run_tutor_turn(
        lesson_deps(action="still_confused", shown_widgets=("PredictCheckCard",)), "", model=model
    ).output
    assert rotated.adaptive_widget.widget == "FormulaBreakdownCard"


def test_a_model_that_repeats_the_steps_widget_gets_a_fresh_one(no_network):
    same = {"widget": "ValuationCalculator", "reason": "r", "focus_concept": "WACC"}
    model, _ = scripted_model(valid_tutor_args(confusion_detected=True, adaptive_widget=same))

    output = run_tutor_turn(
        lesson_deps(action="still_confused", shown_widgets=("PredictCheckCard",)), "", model=model
    ).output

    assert output.adaptive_widget.widget == "FormulaBreakdownCard"


def test_a_models_own_simpler_widget_is_kept(no_network):
    chosen = {"widget": "ConceptBreakdownMap", "reason": "A map.", "focus_concept": "WACC"}
    model, _ = scripted_model(valid_tutor_args(confusion_detected=True, adaptive_widget=chosen))

    output = run_tutor_turn(lesson_deps(action="still_confused"), "", model=model).output

    assert output.adaptive_widget == AdaptiveWidgetDirective(**chosen)


def test_a_model_that_finds_confusion_itself_gets_a_widget(no_network):
    model, _ = scripted_model(valid_tutor_args(confusion_detected=True))

    output = run_tutor_turn(lesson_deps(action="start_step"), "", model=model).output

    assert output.adaptive_widget.widget == "FormulaBreakdownCard"


def test_a_free_form_model_output_is_left_alone(no_network):
    model, _ = scripted_model(valid_tutor_args(confusion_detected=True))

    output = run_tutor_turn(tutor_deps(), "What is WACC?", model=model).output

    assert (output.confusion_detected, output.adaptive_widget) == (True, None)


def test_a_confused_turn_tells_the_model_and_names_the_simpler_widget(no_network):
    model, seen = recording_model()
    run_tutor_turn(lesson_deps(action="still_confused"), "", model=model)
    confused = seen[-1][0]

    run_tutor_turn(lesson_deps(action="start_step"), "", model=model)
    plain = seen[-1][0]

    assert CONFUSION_INSTRUCTIONS in confused
    assert "coffee shop" in confused
    [block] = re.findall(rf"<{ADAPTIVE_TAG}>\n(.*?)\n</{ADAPTIVE_TAG}>", confused, re.DOTALL)
    adaptive = json.loads(block)
    assert (adaptive["trigger"], adaptive["current_widget"]) == ("explicit_button", "ValuationCalculator")
    assert adaptive["adaptive_widget"]["widget"] == "PredictCheckCard"
    assert confused.index(f"<{ADAPTIVE_TAG}>") < confused.index("<excerpts")
    assert CONFUSION_INSTRUCTIONS not in plain
    assert f"<{ADAPTIVE_TAG}>" not in plain


def test_confusion_instructions_align_with_skip_json_schema_and_micro_beat():
    assert "coffee shop" in CONFUSION_INSTRUCTIONS
    assert "adaptive_context.shown_widgets" in CONFUSION_INSTRUCTIONS
    assert "attempt" in CONFUSION_INSTRUCTIONS
    assert "confusion_detected=True" in CONFUSION_INSTRUCTIONS
    assert "needs_diagnosis" in CONFUSION_INSTRUCTIONS
    assert "world_context" in CONFUSION_INSTRUCTIONS
    assert "adaptive_widget" not in CONFUSION_INSTRUCTIONS


def test_the_default_lesson_prompt_is_not_the_learners_words():
    assert turn_message(DEFAULT_LESSON_PROMPT) is None
    for action in TUTOR_ACTIONS:
        synthetic = default_lesson_prompt(lesson_step_context(LESSON, WACC_STEP, action))
        assert turn_message(synthetic) is None
    assert turn_message("  ") is None
    assert turn_message(None) is None
    assert turn_message(["I'm lost"]) is None
    assert turn_message("  I'm lost ") == "I'm lost"


def test_the_adaptive_block_round_trips_through_the_offline_parser():
    deps = lesson_deps(action="still_confused")
    context = adaptive_context(deps, None)
    rendered = render_tutor_context(deps, adaptive=context)

    prompt = parse_tutor_prompt(rendered, "")

    assert prompt.adaptive == context
    assert adaptive_directive(prompt.adaptive) == AdaptiveWidgetDirective(**context["adaptive_widget"])
    assert parse_tutor_prompt(render_tutor_context(deps), "").adaptive is None


@pytest.mark.parametrize(
    "block",
    [None, {}, {"confusion_detected": False}, {"confusion_detected": True, "adaptive_widget": {"widget": "Nope"}}],
)
def test_a_missing_or_malformed_adaptive_block_means_no_directive(block):
    assert adaptive_directive(block) is None


# --- pedagogy ------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("action", "phrases"),
    [
        (
            "welcome_lesson",
            ("<=85 words per paragraph", "DCF architecture and WACC", "no banner heading", "Step N of M"),
        ),
        (
            "start_step",
            ("one idea at a time", "The cost of capital", "BEFORE naming the formal finance term", "Key takeaway:"),
        ),
        ("user_message", ("<=85 words per paragraph", "Answer the learner's question directly", "wrong intuition")),
        (
            "widget_interaction",
            ("<=85 words per paragraph", "Respond directly to what the learner just tried", "specific* mistake"),
        ),
        ("remediate", ("Mastery Test", "everyday intuition", "highlight the exact mistake")),
        ("advance_step", ("Affirm completing", "anchor phrase", "Mastery Test")),
    ],
)
def test_each_lesson_action_gets_its_teaching_instructions(action, phrases, no_network):
    lesson = lesson_step_context(LESSON, WACC_STEP, action)
    model, seen = recording_model()

    run_tutor_turn(tutor_deps(lesson_context=lesson), "", model=model)

    instructions = pedagogy_instructions(lesson)
    assert instructions is not None
    for phrase in phrases:
        assert phrase in instructions
        assert phrase in seen[-1][0]


def test_only_the_confusion_button_has_no_action_instructions():
    assert pedagogy_instructions(lesson_step_context(LESSON, WACC_STEP, "still_confused")) is None
    assert pedagogy_instructions(lesson_step_context(LESSON, WACC_STEP, "user_message")) is not None


def test_a_free_form_question_gets_no_pedagogy_or_confusion_instructions(no_network):
    model, seen = recording_model()

    run_tutor_turn(tutor_deps(), "I don't understand WACC", model=model)

    instructions = seen[-1][0]
    assert "Celebrate progress" not in instructions
    assert "Target 90-145 words" not in instructions
    assert "Target 60-115 words" not in instructions
    assert CONFUSION_INSTRUCTIONS not in instructions


def test_the_step_context_names_the_course_lesson_and_roadmap():
    context = lesson_step_context(LESSON, WACC_STEP, "welcome_lesson")

    assert context.course_title == course_title_for("valuation") == "Valuation"
    assert course_title_for("valuation-online") == "Valuation (Online)"  # a corpus module: its module label
    assert context.lesson_order == 1
    assert context.step_titles == tuple(step.title for step in LESSON.steps)
    assert course_title_for("not-a-course") == "not-a-course"


def test_the_offline_welcome_opens_warmly_without_duplicate_chrome(no_network):
    output = run_tutor_turn(lesson_deps(step_id=TERM_STEP, action="welcome_lesson"), "").output

    text = output.answer_markdown
    paragraphs = [part.strip() for part in text.split("\n\n") if part.strip()]
    assert paragraphs[0].startswith("Welcome")
    assert LESSON.title in paragraphs[0]
    assert LESSON.steps[0].title in paragraphs[0]
    assert "## Welcome to" not in text
    assert "### Step" not in text
    assert "**Goal:**" not in text
    assert "**The idea, step by step**" not in text
    assert "**Try this experiment:**" not in text
    assert "**Key takeaway:**" not in text
    assert not any(line.startswith("- **") for line in text.splitlines())
    assert len(text.split()) <= 150
    assert max(len(part.split()) for part in paragraphs) <= 65
    assert 6 <= len(output.next_action_hint.split()) <= 12
    assert (output.confusion_detected, output.adaptive_widget) == (False, None)


def test_history_from_messages_and_parse_tutor_prompt_prefer_native_history():
    native_messages = [
        ModelRequest(parts=[UserPromptPart("What is WACC?")]),
        ModelResponse(parts=[TextPart("The weighted average cost of capital.")]),
        ModelRequest(parts=[UserPromptPart("And for debt?")]),
    ]
    extracted = history_from_messages(native_messages)
    assert extracted == ({"question": "What is WACC?", "answer": "The weighted average cost of capital."},)
    assert history_from_messages([ModelRequest(parts=[UserPromptPart("Only one turn")])]) == ()

    rendered_with_xml = render_tutor_context(tutor_deps(history=HISTORY), include_history=True)
    rendered_without_xml = render_tutor_context(tutor_deps(history=HISTORY), include_history=False)
    assert len(parse_tutor_prompt(rendered_with_xml, "And for debt?").history) == 2
    assert parse_tutor_prompt(rendered_without_xml, "And for debt?", history=extracted).history == extracted
    assert parse_tutor_prompt(rendered_with_xml, "And for debt?", history=extracted).history == extracted

    synthetic = default_lesson_prompt(lesson_step_context(LESSON, WACC_STEP, "start_step"))
    assert parse_tutor_prompt(rendered_without_xml, synthetic).message == ""


def test_offline_tutor_hints_and_interaction_fallback_are_jargon_free(no_network):
    no_experiment_step = replace(lesson_step_context(LESSON, WACC_STEP, "start_step"), guided_experiment="")
    explore_output = run_tutor_turn(tutor_deps(lesson_context=no_experiment_step), "").output
    assert explore_output.next_action_hint == EXPLORE_HINT

    step2_advance = run_tutor_turn(lesson_deps(step_id=WACC_STEP, action="advance_step"), "").output
    assert step2_advance.next_action_hint == NEXT_STEP_HINT_TEMPLATE.format(next_order=3, count=4)
    assert len(step2_advance.answer_markdown.split()) <= 85

    final_advance = run_tutor_turn(lesson_deps(step_id=DCF_STEP, action="advance_step"), "").output
    assert final_advance.next_action_hint == MASTERY_HINT
    assert len(final_advance.answer_markdown.split()) <= 85

    blank_summary_event = WidgetInteractionEvent(
        widget_name="SensitivityMatrix",
        interaction_type="experiment_complete",
        summary="",
        inputs={"selectedRow": 2},
        outputs={"value": 1024.89},
    )
    reacted = run_tutor_turn(
        lesson_deps(step_id=DCF_STEP, action="widget_interaction", widget_interaction=blank_summary_event), "done"
    ).output
    assert "You updated the interactive visual." in reacted.answer_markdown
    assert "SensitivityMatrix" not in reacted.answer_markdown
    assert len(reacted.answer_markdown.split()) <= 120


def test_offline_widget_surface_drops_experiment_note_and_wires_step_fallbacks():
    # WidgetDeps renders step_id & step_title and parse_widget_prompt reads them back cleanly.
    deps = WidgetDeps(
        settings=tutor_deps().settings,
        question="Cash vs. accrual accounting",
        answer_text="Accrual recognizes revenues when earned.",
        excerpts=EXCERPTS,
        target_widget="FinancialComparisonTable",
        guided_experiment="Compare how cash and accrual record a prepaid annual subscription.",
        step_id="acc-01-financial-statements-overview--s3",
        step_title="Cash vs. accrual accounting",
    )
    parsed = parse_widget_prompt(render_widget_context(deps))
    assert (parsed.step_id, parsed.step_title) == (deps.step_id, deps.step_title)

    # Zero experiment_note wrapper and Cash vs. Accrual table (not WACC!) for acc-01--s3.
    messages, names = build_widget_surface(parsed)
    validate_messages(messages)
    assert names == ["FinancialComparisonTable"]
    components = [item for msg in messages for item in msg.get("updateComponents", {}).get("components", [])]
    assert [item["id"] for item in components] == ["root"]
    assert components[0]["component"] == "FinancialComparisonTable"
    assert "WACC" not in components[0]["title"]
    assert "accrual" in components[0]["title"].lower() or "cash" in components[0]["title"].lower()

    # ConceptBreakdownMap uses STEP_CONCEPT_MAPS with no "Breaking down " prefix and no experiment_note.
    cbm_req = WidgetRequest(
        question="Accounting as a language of business",
        answer="",
        excerpts=EXCERPTS,
        target_widget="ConceptBreakdownMap",
        target_preset=None,
        guided_experiment="Trace how business events flow into financial statements.",
        step_id="acc-01-financial-statements-overview--s1",
        step_title="Accounting as a language of business",
    )
    cbm_msgs, cbm_names = build_widget_surface(cbm_req)
    validate_messages(cbm_msgs)
    assert cbm_names == ["ConceptBreakdownMap"]
    cbm_root = cbm_msgs[1]["updateComponents"]["components"][0]
    assert cbm_root["id"] == "root"
    assert not cbm_root["title"].startswith("Breaking down ")

    # ValuationCalculator uses spec.intuition as subtitle (not guided_experiment) and drops ugly boilerplate.
    calc_req = WidgetRequest(
        question="Cost of capital",
        answer="",
        excerpts=EXCERPTS,
        target_widget="ValuationCalculator",
        target_preset="wacc",
        guided_experiment="Raise the debt ratio from 30% to 50% and watch WACC move.",
    )
    calc_msgs, _ = build_widget_surface(calc_req)
    validate_messages(calc_msgs)
    calc_root = calc_msgs[1]["updateComponents"]["components"][0]
    assert calc_root["id"] == "root"
    assert calc_root["subtitle"] == PRESETS["wacc"].intuition
    assert "not from this lesson" not in calc_root["assumptionsNote"]


# --- streaming -----------------------------------------------------------------------------------------


def test_the_offline_tutor_streams_its_reply_then_the_whole_turn(no_network):
    deps = tutor_deps()
    question = "What is the weighted average cost of capital?"

    events = run(collect(deps, question))

    deltas = [event.delta for event in events[:-1]]
    assert len(deltas) >= 2
    assert all(deltas) and all(event.turn is None for event in events[:-1])
    final = events[-1]
    assert final.delta is None and isinstance(final.turn, TutorTurn)
    assert "".join(deltas) == final.turn.output.answer_markdown
    assert final.turn.model_name == "ragbot-offline-tutor"
    assert final.turn.output == run_tutor_turn(deps, question).output  # streaming changes nothing


def test_a_streamed_lesson_turn_carries_the_adaptive_widget(no_network):
    events = run(collect(lesson_deps(action="still_confused"), ""))

    assert len([event for event in events if event.delta]) >= 2
    assert events[-1].turn.output.adaptive_widget.widget == "PredictCheckCard"


def test_test_model_output_is_streamed_in_word_chunks(no_network):
    args = valid_tutor_args(
        answer_markdown="The cost of capital blends the cost of equity and the after-tax cost of debt."
    )

    events = run(collect(tutor_deps(), "What is WACC?", model=TestModel(custom_output_args=args)))

    deltas = [event.delta for event in events if event.delta]
    assert len(deltas) >= 2
    assert "".join(deltas) == args["answer_markdown"]
    assert events[-1].turn.model_name == "test"
    assert events[-1].turn.output.answer_markdown == args["answer_markdown"]


def test_text_the_model_writes_beside_its_output_is_not_the_answer(no_network):
    async def stream(messages: list, info: AgentInfo):
        yield "Let me explain. "
        yield "WACC blends the costs."
        yield {0: DeltaToolCall(info.output_tools[0].name, json.dumps(valid_tutor_args()))}

    def unused(messages: list, info: AgentInfo) -> ModelResponse:
        raise AssertionError("the stream runs, not the function")

    events = run(collect(tutor_deps(), "What is WACC?", model=FunctionModel(unused, stream_function=stream)))

    streamed = "".join(event.delta for event in events[:-1])
    assert "Let me explain" not in streamed and not any(event.reset for event in events)
    assert streamed == events[-1].turn.output.answer_markdown == valid_tutor_args()["answer_markdown"]


@pytest.mark.parametrize(
    "text",
    [
        "",
        "short",
        "The cost of capital blends the cost of equity and the after-tax cost of debt.",
        "### Step 1 of 4 · Title\n\n**Goal:** a goal\n\n1. first\n2. second line that keeps on going for a while",
        "Supercalifragilisticexpialidocious-and-even-longer-word then short words after it",
        "x" * 80,
    ],
)
def test_word_chunks_rejoin_exactly_and_end_at_word_boundaries(text):
    pieces = word_chunks(text)

    assert "".join(pieces) == text
    assert all(pieces)
    for piece in pieces[:-1]:
        assert piece[-1] in " \n"
        assert len(piece) <= STREAM_CHUNK_CHARS + 1 or " " not in piece.strip()


def test_a_stream_event_holds_a_delta_a_turn_or_a_reset():
    assert TutorStreamEvent() == TutorStreamEvent(delta=None, turn=None, reset=False)
    assert TutorStreamEvent(reset=True) != TutorStreamEvent()


# --- Logfire -------------------------------------------------------------------------------------------


def tutor_runs(capfire) -> list[dict]:
    spans = capfire.exporter.exported_spans_as_dict(parse_json_attributes=True)
    return [span["attributes"] for span in spans if span["name"] == "invoke_agent finance_tutor_agent"]


def test_tutor_runs_record_pedagogy_attributes(capfire, instrumented):
    run_tutor_turn(lesson_deps(action="still_confused"), "")
    run_tutor_turn(lesson_deps(action="start_step"), "")
    run_tutor_turn(tutor_deps(), "What is the weighted average cost of capital?")
    run(collect(lesson_deps(action="widget_interaction", widget_interaction=SLIDER_EVENT), "I moved it"))

    recorded = [
        (run["pedagogy.action"], run["pedagogy.confusion_detected"], run["pedagogy.adapted_widget"])
        for run in tutor_runs(capfire)
    ]
    assert recorded == [
        ("still_confused", True, "PredictCheckCard"),
        ("start_step", False, "none"),
        ("free_form", False, "none"),
        ("widget_interaction", False, "none"),
    ]


def test_tutor_model_requests_record_the_excerpt_mix(capfire, instrumented):
    run_tutor_turn(tutor_deps(), "What is the weighted average cost of capital?")

    spans = capfire.exporter.exported_spans_as_dict(parse_json_attributes=True)
    [chat] = [span["attributes"] for span in spans if span["name"] == "chat ragbot-offline-tutor"]
    assert chat["grounding.excerpt_count"] == len(EXCERPTS)
    assert chat["grounding.transcript_excerpts"] == 1


def test_the_pedagogy_attributes_never_carry_the_learners_words():
    output = TutorTurnOutput(**valid_tutor_args())

    attributes = pedagogy_attributes(lesson_deps(action="user_message"), output)

    assert attributes == {
        "pedagogy.action": "user_message",
        "pedagogy.confusion_detected": False,
        "pedagogy.adapted_widget": "none",
    }
    assert pedagogy_attributes(tutor_deps(), None)["pedagogy.action"] == "free_form"


def test_course_and_pedagogy_attributes_survive_scrubbing(capfire):
    # "session" is one of Logfire's default scrubbing patterns: a value holding it is redacted unless its
    # attribute is one of CHUNK_ID_ATTRIBUTES.
    lesson_id = "valuation-session4-dcf"
    adaptive = adaptive_widget_attributes(
        course_slug="session-course",
        lesson_id=lesson_id,
        step_id=f"{lesson_id}--s2",
        previous_widget="ValuationCalculator",
        adapted_widget="session-widget",
        trigger="explicit_button",
        angle="session-angle",
    )
    with logfire.span(ADAPTIVE_WIDGET_SPAN, **adaptive):
        pass
    with logfire.span(
        "pedagogy probe",
        **{"pedagogy.action": "session-action", "pedagogy.adapted_widget": "session-map"},
        note="a session note",
    ):
        pass

    spans = {span["name"]: span["attributes"] for span in capfire.exporter.exported_spans_as_dict()}
    kept = spans[ADAPTIVE_WIDGET_SPAN]
    assert (kept["course.slug"], kept["lesson.id"], kept["step.id"]) == (
        "session-course",
        lesson_id,
        f"{lesson_id}--s2",
    )
    assert (kept["adaptive.widget"], kept["adaptive.angle"]) == ("session-widget", "session-angle")
    probe = spans["pedagogy probe"]
    assert (probe["pedagogy.action"], probe["pedagogy.adapted_widget"]) == ("session-action", "session-map")
    assert "Scrubbed" in probe["note"]


def test_the_v2_span_names_and_scrubbing_exemptions():
    assert (ADAPTIVE_WIDGET_SPAN, COURSE_JOURNEY_SPAN) == ("course.adaptive_widget", "course.journey")
    assert {"course.slug", "pedagogy.action", "pedagogy.adapted_widget", "adaptive.widget", "adaptive.angle"} <= (
        CHUNK_ID_ATTRIBUTES
    )
    assert observability.adaptive_widget_attributes is adaptive_widget_attributes
    attributes = adaptive_widget_attributes(
        course_slug="valuation-online",
        lesson_id=LESSON_ID,
        step_id=WACC_STEP,
        previous_widget="ValuationCalculator",
        adapted_widget="FormulaBreakdownCard",
        trigger="explicit_button",
        angle="formula_parts",
    )
    assert attributes == {
        "course.slug": "valuation-online",
        "lesson.id": LESSON_ID,
        "step.id": WACC_STEP,
        "adaptive.previous_widget": "ValuationCalculator",
        "adaptive.widget": "FormulaBreakdownCard",
        "adaptive.trigger": "explicit_button",
        "adaptive.angle": "formula_parts",
    }


def test_a_streamed_advance_is_ready_to_advance():
    deps = replace(lesson_deps(action="advance_step"), history=HISTORY)

    events = run(collect(deps, ""))

    assert events[-1].turn.output.ready_to_advance is True
    assert events[-1].turn.output.adaptive_widget is None
