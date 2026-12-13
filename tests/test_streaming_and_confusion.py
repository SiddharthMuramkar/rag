"""The tutor's answer streamed as the model writes it, and the rotation of a confused learner's simpler visuals.

Offline and deterministic: ``PartialJsonStringField`` on JSON cut at every awkward place, ``stream_tutor_turn`` on a
``FunctionModel`` whose stream function sends the output tool call's arguments in pieces (the shape a live model
streams), the resets of a rejected or failed attempt, and ``select_simplifying_widget`` over the widgets a learner
has already been shown (repeated "I don't understand" presses).
"""

from __future__ import annotations

import asyncio
import itertools
import json
import re
from dataclasses import replace

import pytest
from pydantic_ai.exceptions import UnexpectedModelBehavior
from pydantic_ai.messages import ModelResponse, ToolCallPart
from pydantic_ai.models.function import AgentInfo, DeltaThinkingPart, DeltaToolCall, FunctionModel
from pydantic_ai.models.test import TestModel

from ragbot.ai.agents import (
    FETCH_TOOL_NAME,
    TUTOR_INSTRUCTIONS,
    PartialJsonStringField,
    TutorStreamEvent,
    additional_excerpts,
    finance_tutor_agent,
    module_filters,
    run_tutor_turn,
    stable_answer_prefix,
    stream_tutor_turn,
)
from ragbot.ai.capabilities import (
    ANGLE_WIDGETS,
    CONFUSION_INSTRUCTIONS,
    adaptive_context,
    select_simplifying_widget,
    simplifying_widget_for,
    strip_inline_citations,
)
from ragbot.ai.deps import ADAPTIVE_TAG, TutorDeps, lesson_step_context, render_tutor_context
from ragbot.ai.offline_models import adaptive_directive, parse_tutor_prompt
from ragbot.ai.schemas import SIMPLIFICATION_ANGLES
from ragbot.answer import OUT_OF_OUTPUT_TOKENS, AskError, ImageRef, Turn, generate_with_agent, supporting_images
from ragbot.filters import COURSE_CORPUS_MODULES, MODULE_MAP
from tests.test_ai_agents import (  # noqa: F401  (fixtures and helpers shared with the agent tests)
    EXCERPTS,
    IMAGE_CHUNK,
    LESSON,
    LESSON_ID,
    OFFLINE,
    VIDEO_CHUNK,
    WACC_CHUNK,
    StubRetriever,
    no_network,
    scripted_model,
    tutor_deps,
    valid_tutor_args,
)

WACC_STEP = f"{LESSON_ID}--s2"  # "The cost of capital": a ValuationCalculator with the wacc preset
ANGLE_WIDGET_NAMES = tuple(ANGLE_WIDGETS.values())

# An answer with every JSON escape, an accented letter, an emoji written as a surrogate pair, a real citation, a
# bracket that is not one, and brackets inside math.
AWKWARD = (
    'He said "debt is cheaper" [1].\n\tA back\\slash, a slash/ and é: 😀 done.\r\n'
    "The share lies in [0, 1] and $R \\in [1, 2]$ holds [2, 3].\b\f End"
)


def lesson_deps(step_id: str = WACC_STEP, action: str = "still_confused", **overrides) -> TutorDeps:
    return tutor_deps(lesson_context=lesson_step_context(LESSON, step_id, action), **overrides)


def run(coroutine):
    return asyncio.run(coroutine)


async def collect(deps, message, **kwargs) -> list[TutorStreamEvent]:
    return [event async for event in stream_tutor_turn(deps, message, **kwargs)]


def pieces(text: str, size: int) -> list[str]:
    return [text[start : start + size] for start in range(0, len(text), size)]


def read(parts: list[str], field: str = "answer_markdown") -> tuple[str, PartialJsonStringField]:
    reader = PartialJsonStringField(field)
    return "".join(reader.feed(part) for part in parts), reader


def after_last_reset(events: list[TutorStreamEvent]) -> str:
    """The streamed text a consumer holds once the stream ends: the deltas after the last reset."""
    text = ""
    for event in events:
        if event.reset:
            text = ""
        elif event.delta is not None:
            text += event.delta
    return text


def piecewise_model(*outputs: dict, size: int = 7, ascii_json: bool = True, before=()):
    """A FunctionModel that streams each output's tool call the way a live model does: the tool's name with empty
    arguments, then the JSON arguments ``size`` characters at a time. The last output repeats. ``sent`` counts the
    argument pieces streamed so far; ``before`` is streamed ahead of each tool call (text, thinking)."""
    sent = itertools.count(1)
    progress = {"calls": 0, "pieces": 0}

    async def stream(messages: list, info: AgentInfo):
        progress["calls"] += 1
        args = outputs[min(progress["calls"] - 1, len(outputs) - 1)]
        for item in before:
            yield item
        yield {1: DeltaToolCall(name=info.output_tools[0].name, json_args="", tool_call_id=f"call-{progress['calls']}")}
        for part in pieces(json.dumps(args, ensure_ascii=ascii_json), size):
            progress["pieces"] = next(sent)
            yield {1: DeltaToolCall(json_args=part)}

    def unused(messages: list, info: AgentInfo) -> ModelResponse:
        raise AssertionError("the stream runs, not the function")

    return FunctionModel(unused, stream_function=stream), progress


# --- the incremental JSON string reader ---------------------------------------------------------------

DOCUMENTS = [
    json.dumps({"answer_markdown": "Plain text.", "used_excerpt_numbers": [1]}),
    json.dumps({"used_excerpt_numbers": [1, 2], "is_refusal": False, "answer_markdown": AWKWARD, "key_takeaway": "k"}),
    json.dumps({"key_takeaway": AWKWARD, "answer_markdown": AWKWARD}, ensure_ascii=False),
    json.dumps({"note": 'the text "answer_markdown": "not this" is quoted', "answer_markdown": "This one."}),
    json.dumps(
        {"nested": {"answer_markdown": "inner", "list": [{"answer_markdown": "deeper"}]}, "answer_markdown": "x"}
    ),
    json.dumps({"list": ["answer_markdown", ":", '"'], "n": -1.5e3, "t": True, "none": None, "answer_markdown": "y"}),
    '  {\n  "used_excerpt_numbers" : [ 1 ] ,\n  "answer_markdown"\t:\n "spaced \\u00e9 \\/ out"\n}\n',
    '{"answer\\u005fmarkdown": "an escaped key", "key_takeaway": "k"}',
    json.dumps({"answer_markdown": ""}),
]


@pytest.mark.parametrize(
    "fenced",
    [
        '```json\n{"answer_markdown": "Prompted output streams too.", "is_refusal": false}\n```',
        '  ```\n{"answer_markdown": "Bare fence works."}\n```',
    ],
)
def test_the_reader_decodes_prompted_json_inside_an_opening_code_fence(fenced):
    inner = fenced.strip().split("\n", 1)[1].rsplit("\n```", 1)[0]
    expected = json.loads(inner)["answer_markdown"]
    for size in (1, 2, 5, len(fenced)):
        text, reader = read(pieces(fenced, size))
        assert (text, reader.complete) == (expected, True)


@pytest.mark.parametrize(
    "bad_fence",
    [
        '``not_a_fence\n{"answer_markdown": "ignored"}',
        '`inline` {"answer_markdown": "ignored"}',
        '```json extra words!\n{"answer_markdown": "ignored"}',
    ],
)
def test_the_reader_rejects_malformed_leading_backticks(bad_fence):
    text, reader = read(pieces(bad_fence, 2))
    assert (text, reader.value, reader.complete) == ("", "", False)


@pytest.mark.parametrize("document", DOCUMENTS)
def test_the_reader_decodes_the_field_whatever_way_the_json_is_cut(document):
    expected = json.loads(document)["answer_markdown"]

    cuts = [[document[:at], document[at:]] for at in range(len(document) + 1)]
    cuts += [pieces(document, size) for size in (1, 2, 3, 5, 7, 48)]

    for parts in cuts:
        text, reader = read(parts)
        assert text == expected, parts
        assert (reader.value, reader.complete) == (expected, True)


def test_the_reader_holds_back_an_escape_cut_by_the_end_of_a_piece():
    reader = PartialJsonStringField()

    assert reader.feed('{"answer_markdown": "a\\') == "a"  # a lone backslash says nothing yet
    assert reader.feed("n") == "\n"
    assert reader.feed("b\\u00") == "b"
    assert reader.feed("e") == ""
    assert reader.feed("9c") == "éc"
    assert reader.feed("\\ud83d") == ""  # a high surrogate waits for its pair
    assert reader.feed("\\ude") == ""
    assert reader.feed("00!") == "😀!"
    assert (reader.value, reader.complete) == ("a\nbéc😀!", False)
    assert reader.feed('" , "key_takeaway": "never read"}') == ""
    assert (reader.value, reader.complete) == ("a\nbéc😀!", True)
    assert reader.feed('{"answer_markdown": "nor a second object"}') == ""


@pytest.mark.parametrize(
    ("document", "expected"),
    [
        ('{"answer_markdown": "lone \\ud83d!"}', "lone \ufffd!"),
        ('{"answer_markdown": "lone \\ud83d"}', "lone \ufffd"),
        ('{"answer_markdown": "two \\ud83d\\ud83d\\ude00"}', "two \ufffd😀"),
        ('{"answer_markdown": "low \\ude00 alone"}', "low \ufffd alone"),
        ('{"answer_markdown": "high \\ud83d\\n then"}', "high \ufffd\n then"),
        ('{"answer_markdown": "bad \\uZZZZ hex"}', "bad \ufffd hex"),
        ('{"answer_markdown": "an unknown \\q escape"}', "an unknown q escape"),
    ],
)
def test_the_reader_never_emits_half_a_character(document, expected):
    for size in (1, 4, len(document)):
        text, reader = read(pieces(document, size))
        assert (text, reader.complete) == (expected, True)
        assert not re.search("[\ud800-\udfff]", text)


@pytest.mark.parametrize(
    "document",
    [
        '{"answer_markdown": null, "key_takeaway": "answer_markdown"}',
        '{"answer_markdown": 12}',
        '{"answer_markdown": {"answer_markdown": "nested"}}',
        '{"answer_markdown": ["a list"]}',
        '{"key_takeaway": "no answer here", "nested": {"answer_markdown": "inner"}}',
        '["answer_markdown", "an array"]',
        'Let me think. {"answer_markdown": "prose first"}',
        '"answer_markdown": "no object"',
        "",
    ],
)
def test_the_reader_reads_nothing_from_other_fields_or_other_shapes(document):
    for size in (1, 5, len(document) or 1):
        text, reader = read(pieces(document, size))
        assert (text, reader.value, reader.complete) == ("", "", False)


def test_the_reader_reads_another_field_and_takes_a_whole_value():
    text, reader = read(pieces(json.dumps({"answer_markdown": "a", "key_takeaway": "the takeaway"}), 3), "key_takeaway")
    assert (text, reader.field) == ("the takeaway", "key_takeaway")

    whole = PartialJsonStringField()
    whole.replace("All at once.")
    assert (whole.value, whole.complete, whole.feed('{"answer_markdown": "ignored"}')) == ("All at once.", True, "")


# --- what a partly written answer already shows ---------------------------------------------------------


@pytest.mark.parametrize(
    ("written", "expected"),
    [
        ("The cost of debt", "The cost of debt"),
        ("The cost of debt ", "The cost of debt"),  # the space may yet be dropped before a citation
        ("The cost of debt [", "The cost of debt"),
        ("The cost of debt [1", "The cost of debt"),
        ("The cost of debt [Excerpt 2", "The cost of debt"),
        ("The cost of debt [1]", "The cost of debt"),  # a link's "(" may follow
        ("The cost of debt [1].", "The cost of debt."),
        ("The cost of debt [1] is", "The cost of debt is"),
        ("See [the notes](http://x) and", "See [the notes](http://x) and"),
        ("See [1](http://x) and", "See [1](http://x) and"),
        ("It lies in [0, 1] always", "It lies in [0, 1] always"),
        ("It lies in [0, 1]", "It lies in"),  # held until the text goes on
        ("A list:\n- [", "A list:\n-"),
        ("An old [ bracket, then a line\nand more", "An old [ bracket, then a line\nand more"),
        ("An unclosed [ bracket" + " that runs on" * 5, "An unclosed [ bracket" + " that runs on" * 5),
        ("  \n", ""),
    ],
)
def test_the_stable_prefix_holds_back_what_may_still_change(written, expected):
    assert stable_answer_prefix(written, 3) == expected


def test_every_prefix_of_an_answer_is_a_prefix_of_its_final_text():
    final = strip_inline_citations(AWKWARD, len(EXCERPTS)).strip()

    shown = [stable_answer_prefix(AWKWARD[:length], len(EXCERPTS)) for length in range(len(AWKWARD) + 1)]

    assert all(final.startswith(prefix) for prefix in shown)
    assert all(later.startswith(earlier) for earlier, later in itertools.pairwise(shown))
    assert "[0, 1]" in final and "$R \\in [1, 2]$" in final and "[1]" not in final.replace("[1, 2]", "")


# --- the answer streams as the model writes it ----------------------------------------------------------


@pytest.mark.parametrize("size", [1, 2, 3, 5, 7, 11, 48, 4000])
@pytest.mark.parametrize("ascii_json", [True, False])
def test_the_answer_streams_as_its_arguments_arrive(size, ascii_json, no_network):
    args = valid_tutor_args(key_takeaway='A "quoted" takeaway.', answer_markdown=AWKWARD, used_excerpt_numbers=[1, 2])
    model, _ = piecewise_model(args, size=size, ascii_json=ascii_json)

    events = run(collect(tutor_deps(), "What is WACC?", model=model))

    final = events[-1].turn.output
    deltas = [event.delta for event in events[:-1]]
    assert all(deltas) and not any(event.reset for event in events)
    assert "".join(deltas) == final.answer_markdown == strip_inline_citations(AWKWARD, len(EXCERPTS)).strip()
    assert "takeaway" not in "".join(deltas) and final.key_takeaway == 'A "quoted" takeaway.'
    assert final == run_tutor_turn(tutor_deps(), "What is WACC?", model=scripted_model(args)[0]).output


def test_the_answer_reaches_the_learner_before_the_model_has_finished_writing(no_network):
    model, progress = piecewise_model(valid_tutor_args(), size=7)
    total = len(pieces(json.dumps(valid_tutor_args()), 7))

    async def watch() -> list[tuple[int, str]]:
        seen = []
        async for event in stream_tutor_turn(tutor_deps(), "What is WACC?", model=model):
            if event.delta:
                seen.append((progress["pieces"], event.delta))
        return seen

    seen = run(watch())

    assert len(seen) > 2
    assert seen[0][0] < total / 2  # the first words left while most of the arguments were still to come
    assert len({written for written, _ in seen}) > 2  # and the rest followed piece by piece, not in one go
    assert "".join(delta for _, delta in seen) == valid_tutor_args()["answer_markdown"]


def test_text_and_thinking_beside_the_tool_call_are_never_streamed(no_network):
    before = (
        {0: DeltaThinkingPart(content="The learner asks about WACC, so excerpt 1 fits.")},
        "Let me look that up. ",
        'It says {"answer_markdown": "not the answer"} somewhere.',
    )
    model, _ = piecewise_model(valid_tutor_args(), size=5, before=before)

    events = run(collect(tutor_deps(), "What is WACC?", model=model))

    streamed = "".join(event.delta for event in events if event.delta)
    assert streamed == events[-1].turn.output.answer_markdown == valid_tutor_args()["answer_markdown"]
    assert not any(event.reset for event in events)


def test_a_reply_written_as_json_text_streams_its_answer_only(no_network):
    args = valid_tutor_args(answer_markdown="WACC blends the costs of equity and debt.")

    async def stream(messages: list, info: AgentInfo):
        for part in pieces(json.dumps(args), 9):
            yield part
        yield {1: DeltaToolCall(name=info.output_tools[0].name, json_args="", tool_call_id="call-1")}
        for part in pieces(json.dumps(args), 9):  # the same answer again, from its start: nothing new to send
            yield {1: DeltaToolCall(json_args=part)}

    def unused(messages: list, info: AgentInfo) -> ModelResponse:
        raise AssertionError("the stream runs, not the function")

    events = run(collect(tutor_deps(), "What is WACC?", model=FunctionModel(unused, stream_function=stream)))

    assert after_last_reset(events) == "WACC blends the costs of equity and debt."
    assert not any(event.reset for event in events)  # the tool call repeats the text: nothing to void


def test_a_text_reply_that_is_rejected_is_reset_before_the_next_one(no_network):
    calls = {"count": 0}

    async def stream(messages: list, info: AgentInfo):
        calls["count"] += 1
        if calls["count"] == 1:  # the output as JSON text, cut short: no output the agent can use
            yield '{"answer_markdown": "A first try in plain text'
            yield ' that is cut short"'
            return
        yield {0: DeltaToolCall(name=info.output_tools[0].name, json_args="", tool_call_id="final")}
        for part in pieces(json.dumps(valid_tutor_args()), 8):
            yield {0: DeltaToolCall(json_args=part)}

    def unused(messages: list, info: AgentInfo) -> ModelResponse:
        raise AssertionError("the stream runs, not the function")

    events = run(collect(tutor_deps(), "What is WACC?", model=FunctionModel(unused, stream_function=stream)))

    resets = [index for index, event in enumerate(events) if event.reset]
    assert len(resets) == 1
    assert "".join(event.delta for event in events[: resets[0]]) == "A first try in plain text that is cut short"
    assert after_last_reset(events) == events[-1].turn.output.answer_markdown == valid_tutor_args()["answer_markdown"]


def test_a_lookup_before_the_answer_streams_only_the_answer(no_network):
    retriever = StubRetriever([WACC_CHUNK])
    calls = {"count": 0}

    async def stream(messages: list, info: AgentInfo):
        calls["count"] += 1
        if calls["count"] == 1:
            lookup = json.dumps({"query": "answer_markdown after-tax cost of debt", "module": "valuation"})
            yield {0: DeltaToolCall(name=FETCH_TOOL_NAME, json_args="", tool_call_id="lookup")}
            for part in pieces(lookup, 6):
                yield {0: DeltaToolCall(json_args=part)}
            return
        yield {0: DeltaToolCall(name=info.output_tools[0].name, json_args="", tool_call_id="final")}
        for part in pieces(json.dumps(valid_tutor_args()), 6):
            yield {0: DeltaToolCall(json_args=part)}

    def unused(messages: list, info: AgentInfo) -> ModelResponse:
        raise AssertionError("the stream runs, not the function")

    model = FunctionModel(unused, stream_function=stream)
    events = run(collect(tutor_deps(retriever=retriever), "What is WACC?", model=model))

    assert calls["count"] == 2 and not any(event.reset for event in events)
    assert "".join(event.delta for event in events[:-1]) == valid_tutor_args()["answer_markdown"]
    assert retriever.calls[0]["session_filters"] == {"module": COURSE_CORPUS_MODULES["valuation"]}


def test_a_rejected_attempt_is_reset_and_the_next_one_streams(no_network):
    bad = valid_tutor_args(answer_markdown="Bad first attempt, cut short.", used_excerpt_numbers=[9])
    good = valid_tutor_args(answer_markdown="The second attempt is the answer.")
    model, _ = piecewise_model(bad, good, size=4)

    events = run(collect(tutor_deps(), "What is WACC?", model=model))

    resets = [index for index, event in enumerate(events) if event.reset]
    assert len(resets) == 1
    assert "".join(event.delta for event in events[: resets[0]]) == "Bad first attempt, cut short."
    assert all(event == TutorStreamEvent(reset=True) for event in events if event.reset)
    assert "".join(event.delta for event in events[resets[0] + 1 : -1]) == "The second attempt is the answer."
    assert after_last_reset(events) == events[-1].turn.output.answer_markdown == "The second attempt is the answer."


def test_a_retry_that_streamed_nothing_needs_no_reset(no_network):
    blank = valid_tutor_args(answer_markdown="   ")
    model, _ = piecewise_model(blank, valid_tutor_args(), size=6)

    events = run(collect(tutor_deps(), "What is WACC?", model=model))

    assert not any(event.reset for event in events)
    assert "".join(event.delta for event in events[:-1]) == valid_tutor_args()["answer_markdown"]


def test_a_run_that_fails_after_streaming_resets_before_it_raises(no_network):
    model, progress = piecewise_model(valid_tutor_args(answer_markdown="Never valid.", used_excerpt_numbers=[9]))
    events: list[TutorStreamEvent] = []

    async def consume() -> None:
        async for event in stream_tutor_turn(tutor_deps(), "What is WACC?", model=model):
            events.append(event)

    with pytest.raises(UnexpectedModelBehavior):
        run(consume())

    assert progress["calls"] == 3  # the first attempt and the agent's two retries
    assert events[-1] == TutorStreamEvent(reset=True)
    assert after_last_reset(events) == "" and all(event.turn is None for event in events)
    assert [event.reset for event in events].count(True) == 3  # each rejected attempt was voided as it failed


def test_a_run_that_fails_before_streaming_raises_without_a_reset(no_network):
    async def stream(messages: list, info: AgentInfo):
        raise ConnectionError("the provider is down")
        yield ""  # pragma: no cover  (makes this an async generator)

    def unused(messages: list, info: AgentInfo) -> ModelResponse:
        raise AssertionError("the stream runs, not the function")

    events: list[TutorStreamEvent] = []

    async def consume() -> None:
        async for event in stream_tutor_turn(tutor_deps(), "q", model=FunctionModel(unused, stream_function=stream)):
            events.append(event)

    with pytest.raises(ConnectionError):
        run(consume())

    assert events == []


def test_an_answer_that_was_not_written_piece_by_piece_leaves_in_word_chunks(no_network):
    args = valid_tutor_args()

    events = run(collect(tutor_deps(), "What is WACC?", model=TestModel(custom_output_args=args)))

    deltas = [event.delta for event in events[:-1]]
    assert len(deltas) >= 2 and all(deltas)
    assert "".join(deltas) == events[-1].turn.output.answer_markdown == args["answer_markdown"]


def test_an_answer_held_back_to_the_end_is_streamed_once_it_is_validated(no_network):
    held = "[0, 1]"  # may still become a citation or a link until the answer ends
    model, _ = piecewise_model(valid_tutor_args(answer_markdown=held), size=3)

    events = run(collect(tutor_deps(), "Where does a probability lie?", model=model))

    assert [(event.delta, event.reset) for event in events[:-1]] == [(held, False)]
    assert events[-1].turn.output.answer_markdown == held


def test_text_that_stops_continuing_what_was_streamed_is_reset(no_network):
    # The backtick that closes the code span arrives after "[1] is" was streamed as a stripped citation.
    answer = "Use `rate [1] is` as the label [2]."
    model, _ = piecewise_model(valid_tutor_args(answer_markdown=answer, used_excerpt_numbers=[1, 2]), size=1)

    events = run(collect(tutor_deps(), "What is WACC?", model=model))

    assert [event.reset for event in events].count(True) == 1
    assert after_last_reset(events) == events[-1].turn.output.answer_markdown == "Use `rate [1] is` as the label."


def test_the_offline_tutor_streams_the_turn_it_would_return(no_network):
    deps = lesson_deps(action="start_step")

    events = run(collect(deps, ""))

    assert len(events) > 3 and not any(event.reset for event in events)
    assert "".join(event.delta for event in events[:-1]) == events[-1].turn.output.answer_markdown
    assert events[-1].turn.output == run_tutor_turn(deps, "").output


# --- repeated "I don't understand": the rotation ------------------------------------------------------

CASES = [
    (widget, course, title)
    for widget in ("ValuationCalculator", "ConceptBreakdownMap", "DistributionChart", "FinancialStatementBridge")
    for course in ("statistics", "valuation", "accounting")
    for title in ("The cost of capital", "Compound growth over time", "The income statement", "  ")
]


def press(widget: str, course: str, title: str, shown: list[str], **kwargs) -> str:
    """One more "I don't understand": the next widget, recorded the way the client keeps its list."""
    chosen = select_simplifying_widget(widget, course, title, shown_widgets=tuple(shown), **kwargs).widget
    if chosen in shown:
        shown.remove(chosen)
    shown.append(chosen)
    return chosen


@pytest.mark.parametrize(("widget", "course", "title"), CASES)
def test_no_shown_widgets_is_the_first_choice_as_before(widget, course, title):
    first = select_simplifying_widget(widget, course, title)

    assert select_simplifying_widget(widget, course, title, shown_widgets=()) == first
    assert select_simplifying_widget(widget, course, title, shown_widgets=(widget,)) == first
    assert first.widget != widget


@pytest.mark.parametrize(("widget", "course", "title"), CASES)
def test_each_press_shows_a_widget_not_seen_yet_then_starts_again_with_the_oldest(widget, course, title):
    shown = [widget]
    simpler = [name for name in ANGLE_WIDGET_NAMES if name != widget]

    first_round = [press(widget, course, title, shown) for _ in simpler]

    assert sorted(first_round) == sorted(simpler)  # every simpler widget once, none twice
    second_round = [press(widget, course, title, shown) for _ in simpler]
    assert second_round == first_round  # all shown: the least recently shown comes back, in the same order
    assert widget not in first_round


@pytest.mark.parametrize(("widget", "course", "title"), CASES)
def test_no_press_repeats_the_widget_on_screen_or_the_steps_own(widget, course, title):
    shown = [widget]
    previous = widget
    for _ in range(14):
        chosen = press(widget, course, title, shown)
        assert chosen not in (previous, widget)
        previous = chosen


def test_every_angle_comes_with_its_own_widget_and_reason():
    shown = ["ValuationCalculator"]
    directives = []
    for _ in SIMPLIFICATION_ANGLES:
        directive = select_simplifying_widget(
            "ValuationCalculator", "valuation", "The cost of capital", calculator_preset="wacc", shown_widgets=shown
        )
        directives.append(directive)
        shown.append(directive.widget)

    assert [directive.simplification_angle for directive in directives] == [
        "formula_parts",
        "analogy_map",
        "concrete_numbers",
        "visual_distribution",
        "growth_curve",
    ]
    assert (
        len({directive.widget for directive in directives}) == len({directive.reason for directive in directives}) == 5
    )
    assert [directive.calculator_preset for directive in directives] == ["wacc", None, None, None, None]
    assert all(directive.focus_concept == "The cost of capital" for directive in directives)


def test_the_rotation_is_ordered_by_when_each_widget_was_last_shown():
    everything = ("ValuationCalculator", *ANGLE_WIDGET_NAMES)

    for oldest in ANGLE_WIDGET_NAMES:
        rest = [name for name in everything if name != oldest]
        again = select_simplifying_widget("ValuationCalculator", "valuation", "WACC", shown_widgets=(oldest, *rest))
        assert again.widget == oldest
    # A name listed twice counts where it was shown last.
    twice = ("FormulaBreakdownCard", *everything)
    assert select_simplifying_widget("ValuationCalculator", "valuation", "WACC", shown_widgets=twice).widget == (
        "ConceptBreakdownMap"
    )


def test_widgets_outside_the_five_and_unknown_names_are_only_avoided():
    shown = ("ExcerptComparisonPanel", "NotAWidget", "FormulaBreakdownCard")

    directive = select_simplifying_widget(
        "ValuationCalculator", "valuation", "The cost of capital", calculator_preset="wacc", shown_widgets=shown
    )

    assert directive.widget == "ConceptBreakdownMap"


@pytest.mark.parametrize("angle", SIMPLIFICATION_ANGLES)
def test_a_preferred_angle_still_wins_unless_its_widget_was_shown(angle):
    widget = ANGLE_WIDGETS[angle]

    preferred = select_simplifying_widget("SlideDeckViewer", "valuation", "WACC", preferred_angle=angle)
    after = select_simplifying_widget(
        "SlideDeckViewer", "valuation", "WACC", preferred_angle=angle, shown_widgets=("SlideDeckViewer", widget)
    )

    assert preferred.widget == widget and preferred.simplification_angle == angle
    assert after.widget != widget


def test_the_step_helper_passes_the_shown_widgets_on():
    lesson = lesson_step_context(LESSON, WACC_STEP, "still_confused")

    assert simplifying_widget_for(lesson).widget == "FormulaBreakdownCard"
    assert (
        simplifying_widget_for(lesson, ("ValuationCalculator", "FormulaBreakdownCard")).widget == "ConceptBreakdownMap"
    )


def test_tutor_deps_have_no_shown_widgets_unless_told():
    assert tutor_deps().shown_widgets == ()
    assert lesson_deps(shown_widgets=("ConceptBreakdownMap",)).shown_widgets == ("ConceptBreakdownMap",)


def test_the_adaptive_block_names_the_widgets_shown_and_counts_the_attempt():
    first = adaptive_context(lesson_deps(), None)
    shown = ("ValuationCalculator", "FormulaBreakdownCard", "ConceptBreakdownMap")
    third = adaptive_context(lesson_deps(shown_widgets=shown), None)

    assert (first["shown_widgets"], first["attempt"], first["current_widget"]) == ([], 1, "ValuationCalculator")
    assert first["adaptive_widget"]["widget"] == "PredictCheckCard"
    assert (third["shown_widgets"], third["attempt"], third["current_widget"]) == (
        list(shown),
        3,
        "ValuationCalculator",
    )
    assert third["adaptive_widget"]["widget"] == "FinancialComparisonTable"
    assert set(first) == {
        "confusion_detected",
        "trigger",
        "reason",
        "current_widget",
        "adaptive_widget",
        "diagnosis",
        "world_context",
        "shown_widgets",
        "attempt",
    }
    assert adaptive_context(lesson_deps(action="start_step", shown_widgets=shown), None) is None


def test_the_shown_widgets_reach_the_prompt_and_the_offline_parser():
    deps = lesson_deps(shown_widgets=("ValuationCalculator", "FormulaBreakdownCard"))
    context = adaptive_context(deps, None)

    rendered = render_tutor_context(deps, adaptive=context)

    [block] = re.findall(rf"<{ADAPTIVE_TAG}>\n(.*?)\n</{ADAPTIVE_TAG}>", rendered, re.DOTALL)
    assert json.loads(block)["shown_widgets"] == ["ValuationCalculator", "FormulaBreakdownCard"]
    parsed = parse_tutor_prompt(rendered, "").adaptive
    expected_diag = adaptive_directive(parsed)
    assert parsed == context and (parsed["attempt"], expected_diag.widget) == (2, "ConceptBreakdownMap")
    assert "adaptive_context.shown_widgets" in CONFUSION_INSTRUCTIONS and "attempt" in CONFUSION_INSTRUCTIONS


def test_the_offline_tutor_rotates_over_repeated_presses(no_network):
    shown = ["ValuationCalculator"]
    outputs = []
    for _ in range(7):
        output = run_tutor_turn(lesson_deps(shown_widgets=tuple(shown)), "").output
        outputs.append(output)
        widget = output.adaptive_widget.widget
        if widget in shown:
            shown.remove(widget)
        shown.append(widget)

    widgets = [output.adaptive_widget.widget for output in outputs]
    assert all(output.confusion_detected for output in outputs)
    assert widgets[0] == "PredictCheckCard"
    assert sorted(widgets[1:6]) == sorted(ANGLE_WIDGET_NAMES)
    assert widgets[6] == widgets[1] == "FormulaBreakdownCard"
    assert all(now != before for before, now in itertools.pairwise(widgets))
    assert len({output.adaptive_widget.reason for output in outputs[:6]}) == 6


@pytest.mark.parametrize(
    ("named", "shown", "expected"),
    [
        (None, ("ValuationCalculator", "FormulaBreakdownCard"), "ConceptBreakdownMap"),
        ("FormulaBreakdownCard", ("ValuationCalculator", "FormulaBreakdownCard"), "ConceptBreakdownMap"),
        ("ValuationCalculator", ("ValuationCalculator", "FormulaBreakdownCard"), "ConceptBreakdownMap"),
        ("DistributionChart", ("ValuationCalculator", "FormulaBreakdownCard"), "DistributionChart"),  # fresh: kept
        ("ExcerptComparisonPanel", ("ExcerptComparisonPanel",), "FormulaBreakdownCard"),
        # Every simpler widget was shown: the rotation's own choice is kept, any other shown widget replaced by it.
        ("FormulaBreakdownCard", ("ValuationCalculator", *ANGLE_WIDGET_NAMES), "ConceptBreakdownMap"),
        ("ConceptBreakdownMap", ("ValuationCalculator", *ANGLE_WIDGET_NAMES), "ConceptBreakdownMap"),
    ],
)
def test_a_models_directive_for_a_widget_already_shown_is_replaced(named, shown, expected, no_network):
    directive = named and {"widget": named, "reason": "The model's own reason.", "focus_concept": "WACC"}
    model, _ = scripted_model(valid_tutor_args(confusion_detected=True, adaptive_widget=directive))

    output = run_tutor_turn(lesson_deps(shown_widgets=shown), "", model=model).output

    assert output.adaptive_widget.widget == expected
    kept = named == expected
    assert (output.adaptive_widget.reason == "The model's own reason.") is kept


# --- the lookup tool names the seven courses -------------------------------------------------------------


def test_the_lookup_tool_advertises_the_seven_courses(no_network):
    assert len(COURSE_CORPUS_MODULES) == 7
    seen: list[AgentInfo] = []

    def respond(messages: list, info: AgentInfo) -> ModelResponse:
        seen.append(info)
        return scripted_model(valid_tutor_args())[0].function(messages, info)

    run_tutor_turn(tutor_deps(), "What is WACC?", model=FunctionModel(respond))

    [tool] = [tool for tool in seen[0].function_tools if tool.name == FETCH_TOOL_NAME]
    described = json.dumps(tool.parameters_json_schema["properties"]["module"])
    for course in COURSE_CORPUS_MODULES:
        assert f'\\"{course}\\"' in described
        assert course in TUTOR_INSTRUCTIONS
    assert "valuation-online" in described  # one offering still works, and is said to


@pytest.mark.parametrize(
    ("module", "expected"),
    [
        *[(course, modules) for course, modules in COURSE_CORPUS_MODULES.items()],
        ("Corporate Finance", COURSE_CORPUS_MODULES["corporate-finance"]),
        ("  VALUATION ", COURSE_CORPUS_MODULES["valuation"]),
        ("foundations_of_finance", COURSE_CORPUS_MODULES["foundations-of-finance"]),
        ("valuation-online", MODULE_MAP["valuation-online"]),
        ("Valuation Online", MODULE_MAP["valuation-online"]),
        ("06_valuation_online", MODULE_MAP["valuation-online"]),
    ],
)
def test_the_lookup_tool_searches_a_course_or_one_offering(module, expected):
    retriever = StubRetriever([WACC_CHUNK])

    additional_excerpts(tutor_deps(retriever=retriever, chunks=()), "cost of debt", module)

    assert retriever.calls[0]["session_filters"] == {"module": expected}
    assert module_filters(module) == {"module": expected}


@pytest.mark.parametrize("module", [None, "", "   "])
def test_the_lookup_tool_searches_every_course_without_a_module(module):
    retriever = StubRetriever([WACC_CHUNK])

    additional_excerpts(tutor_deps(retriever=retriever, chunks=()), "cost of debt", module)

    assert retriever.calls[0]["session_filters"] is None and module_filters(module) is None


def test_an_unknown_course_is_answered_with_the_courses_first():
    retriever = StubRetriever([WACC_CHUNK])

    reply = additional_excerpts(tutor_deps(retriever=retriever), "cost of debt", "no-such-course")

    assert reply.startswith(
        "Unknown course 'no-such-course'. Use one of the courses: " + ", ".join(COURSE_CORPUS_MODULES)
    )
    offerings = [name for name in MODULE_MAP if name not in COURSE_CORPUS_MODULES]
    assert "; or one offering of a course: " + ", ".join(offerings) + ";" in reply
    assert reply.index("corporate-finance,") < reply.index("corporate-finance-online")
    assert retriever.calls == []
    with pytest.raises(ValueError):
        module_filters("no-such-course")
    assert finance_tutor_agent.name == "finance_tutor_agent"


# --- the legacy answer path: shown widgets and slide pictures ------------------------------------------------


def test_generate_with_agent_passes_the_step_progress_to_the_tutor(no_network):
    seen: list[str] = []

    def respond(messages: list, info: AgentInfo) -> ModelResponse:
        seen.append(info.instructions or "")
        return scripted_model(valid_tutor_args())[0].function(messages, info)

    generate_with_agent(
        OFFLINE,
        "",
        list(EXCERPTS),
        retriever=StubRetriever(),
        lesson_context=lesson_step_context(LESSON, WACC_STEP, "still_confused"),
        model=FunctionModel(respond),
        step_interaction_count=0,
        shown_widgets=["ValuationCalculator", "FormulaBreakdownCard"],
    )

    [block] = re.findall(rf"<{ADAPTIVE_TAG}>\n(.*?)\n</{ADAPTIVE_TAG}>", seen[0], re.DOTALL)
    adaptive = json.loads(block)
    assert adaptive["shown_widgets"] == ["ValuationCalculator", "FormulaBreakdownCard"]
    assert (adaptive["attempt"], adaptive["adaptive_widget"]["widget"]) == (2, "ConceptBreakdownMap")


def test_generate_with_agent_counts_a_repeated_question_only_when_told_the_interactions(no_network):
    history = [Turn(question="What is it?", answer="A rate."), Turn(question="Why?", answer="Because.")]
    lesson = lesson_step_context(LESSON, WACC_STEP, "user_message")
    seen: list[str] = []

    def respond(messages: list, info: AgentInfo) -> ModelResponse:
        seen.append(info.instructions or "")
        return scripted_model(valid_tutor_args())[0].function(messages, info)

    for count in (None, 0):
        generate_with_agent(
            OFFLINE,
            "And how is it used?",
            list(EXCERPTS),
            history,
            retriever=StubRetriever(),
            lesson_context=lesson,
            model=FunctionModel(respond),
            step_interaction_count=count,
        )

    assert [f"<{ADAPTIVE_TAG}>" in instructions for instructions in seen] == [False, True]
    assert '"trigger": "repeated_question"' in seen[1]


def test_a_used_slide_with_a_page_png_is_an_answer_image():
    linked = replace(WACC_CHUNK, image_path="assets/05-Valuation-Online/session4/page-001.png")
    unlinked = replace(WACC_CHUNK, id="unlinked", image_path="  ")
    chunks = [linked, VIDEO_CHUNK, IMAGE_CHUNK, unlinked]

    assert supporting_images(chunks, [1, 2, 3, 4]) == [
        ImageRef(id=linked.id, served_path="assets/05-Valuation-Online/session4/page-001.png"),
        ImageRef(id=IMAGE_CHUNK.id, served_path=IMAGE_CHUNK.image_path),
    ]
    assert supporting_images(chunks, [4, 2]) == []
    assert supporting_images(chunks, [3, 1]) == [
        ImageRef(id=IMAGE_CHUNK.id, served_path=IMAGE_CHUNK.image_path),
        ImageRef(id=linked.id, served_path=linked.image_path),
    ]


def test_a_reply_cut_off_by_the_token_limit_says_so_on_the_agent_path(no_network):
    def cut_off(messages: list, info: AgentInfo) -> ModelResponse:
        call = ToolCallPart(info.output_tools[0].name, '{"answer_markdown": "The cost of capital is the wei')
        return ModelResponse(parts=[call], finish_reason="length")

    with pytest.raises(AskError) as caught:
        generate_with_agent(
            OFFLINE, "What is WACC?", list(EXCERPTS), retriever=StubRetriever(), model=FunctionModel(cut_off)
        )

    assert str(caught.value) == OUT_OF_OUTPUT_TOKENS
    assert "ran out of output tokens" in OUT_OF_OUTPUT_TOKENS and "max_tokens model setting" not in str(caught.value)
