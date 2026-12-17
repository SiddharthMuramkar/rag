"""The six course-flow A2UI actions (SPEC 5.3, v2 SPEC 7.3) and the action bridge's backward compatibility.

``handle_a2ui_action`` validates a course-flow action's camelCase context strictly (every required key, the right
types, no unknown key, a catalog lesson and a concept step of it) and returns ``course_action``: the course API
request the action stands for, in the snake_case keys of the HTTP bodies. The four chat actions keep their exact
three-key responses. Through the server, ``POST /api/a2ui/action`` answers 200 for valid envelopes of all ten
actions and 422 for invalid ones. The handler reads only the course catalog: no model, retriever or network.

web/src/test/fixtures/a2ui-action-responses.json holds the WEB_FIXTURE_CASES envelopes with the handler's exact
responses: a test here keeps it equal to the handler, and a vitest parses it with the web ActionResponseSchema.
After an intended change to the responses, regenerate it from the repo root:
``uv run python -c "from tests.test_course_actions import write_web_fixture; write_web_fixture()"``.
"""

import json
import math
import re
import subprocess
import sys
from typing import Any

import pytest
from fastapi.testclient import TestClient

from ragbot.a2ui_composer import FOCUS_CONCEPT_MAX_CHARS, SUMMARY_MAX_CHARS, handle_a2ui_action
from ragbot.a2ui_contract import ACTION_NAMES, COURSE_ACTION_NAMES, PROTOCOL_VERSION, WIDGET_NAMES, WIDGETS_SURFACE_ID
from ragbot.config import REPO_ROOT, Settings
from ragbot.course.catalog import LESSONS, get_lesson
from ragbot.course.models import (
    ASSESSMENT_ANSWERS_MAX_ITEMS,
    COURSE_ID_MAX_CHARS,
    INTERACTION_KEY_MAX_CHARS,
    INTERACTION_MAX_ENTRIES,
    INTERACTION_TEXT_MAX_CHARS,
    AssessmentSubmission,
    WidgetInteractionEvent,
)
from ragbot.server import QUESTION_MAX_CHARS, create_app

LESSON_ID = "cf-04-cost-of-debt-and-wacc"
COURSE_SLUG = "corporate-finance"
CALCULATOR_STEP_ID = f"{LESSON_ID}--s3"  # ValuationCalculator (wacc): "Market Value Weights & WACC"
REVIEW_STEP_ID = f"{LESSON_ID}--s2"
EXAM_STEP_ID = f"{LESSON_ID}--exam"
FOREIGN_STEP_ID = "cf-05-investment-returns-npv-irr--s1"  # a concept step of the next lesson
ASSESSMENT_ID = f"{LESSON_ID}-0123456789ab"
SUMMARY = "You adjusted Debt Ratio to 45% → WACC dropped to 7.82%"
CHAT_ACTIONS = ("ask_scenario_followup", "explain_quiz_item", "inspect_chunk", "apply_module_filter")
CHAT_KEYS = {"messages", "follow_up_question", "filter"}
WEB_FIXTURE = REPO_ROOT / "web" / "src" / "test" / "fixtures" / "a2ui-action-responses.json"

# The context keys each course-flow action requires (SPEC 5.3, camelCase like the chat actions).
REQUIRED_KEYS: dict[str, tuple[str, ...]] = {
    "report_widget_interaction": ("lessonId", "stepId", "widget", "interactionType", "summary", "inputs", "outputs"),
    "advance_lesson_step": ("lessonId", "stepId"),
    "start_lesson_assessment": ("lessonId",),
    "submit_lesson_assessment": ("lessonId", "assessmentId", "answers"),
    "remediate_concept": ("lessonId", "stepId"),
    "request_simpler_widget": ("lessonId", "stepId"),
}
STEP_ACTIONS = ("report_widget_interaction", "advance_lesson_step", "remediate_concept", "request_simpler_widget")
FOCUS_CONCEPT = "Equity risk premium, in plain words"


def envelope(name: str, context: Any) -> dict[str, Any]:
    return {
        "version": PROTOCOL_VERSION,
        "action": {
            "name": name,
            "surfaceId": WIDGETS_SURFACE_ID,
            "sourceComponentId": "btn_0",
            "timestamp": "2026-12-09T10:00:00Z",
            "context": context,
        },
    }


def valid_context(name: str) -> dict[str, Any]:
    """A valid context of a course-flow action; a new dict on every call."""
    contexts: dict[str, dict[str, Any]] = {
        "report_widget_interaction": {
            "lessonId": LESSON_ID,
            "stepId": CALCULATOR_STEP_ID,
            "widget": "ValuationCalculator",
            "interactionType": "slider_change",
            "summary": SUMMARY,
            "inputs": {"debtRatio": 45, "beta": 1.2, "scenario": "base", "useMarketWeights": True},
            "outputs": {"wacc": 7.82, "costOfEquity": 9.5, "rating": "BBB", "spread": None},
        },
        "advance_lesson_step": {"lessonId": LESSON_ID, "stepId": CALCULATOR_STEP_ID},
        "start_lesson_assessment": {"lessonId": LESSON_ID},
        "submit_lesson_assessment": {
            "lessonId": LESSON_ID,
            "assessmentId": ASSESSMENT_ID,
            "answers": [{"questionId": "q1", "selectedOptionId": "b"}, {"questionId": "q2", "numericValue": 7.82}],
        },
        "remediate_concept": {"lessonId": LESSON_ID, "stepId": REVIEW_STEP_ID},
        "request_simpler_widget": {"lessonId": LESSON_ID, "stepId": REVIEW_STEP_ID, "focusConcept": FOCUS_CONCEPT},
    }
    return contexts[name]


def with_context(name: str, **changes: Any) -> dict[str, Any]:
    """The valid context of ``name`` with keys replaced (a value of ``...`` deletes the key)."""
    context = valid_context(name)
    for key, value in changes.items():
        if value is ...:
            context.pop(key, None)
        else:
            context[key] = value
    return context


def answers_context(*answers: Any) -> dict[str, Any]:
    return with_context("submit_lesson_assessment", answers=list(answers))


EXPECTED_COURSE_ACTIONS: dict[str, dict[str, Any]] = {
    "report_widget_interaction": {
        "type": "report_widget_interaction",
        "lesson_id": LESSON_ID,
        "step_id": CALCULATOR_STEP_ID,
        "widget_interaction": {
            "widget_name": "ValuationCalculator",
            "interaction_type": "slider_change",
            "summary": SUMMARY,
            "inputs": {"debtRatio": 45.0, "beta": 1.2, "scenario": "base", "useMarketWeights": True},
            "outputs": {"wacc": 7.82, "costOfEquity": 9.5, "rating": "BBB", "spread": None},
            "baseline_outputs": {},
        },
    },
    "advance_lesson_step": {"type": "advance_lesson_step", "lesson_id": LESSON_ID, "step_id": CALCULATOR_STEP_ID},
    "start_lesson_assessment": {"type": "start_lesson_assessment", "lesson_id": LESSON_ID},
    "submit_lesson_assessment": {
        "type": "submit_lesson_assessment",
        "lesson_id": LESSON_ID,
        "assessment_id": ASSESSMENT_ID,
        "answers": [
            {"question_id": "q1", "selected_option_id": "b", "numeric_value": None},
            {"question_id": "q2", "selected_option_id": None, "numeric_value": 7.82},
        ],
    },
    "remediate_concept": {"type": "remediate_concept", "lesson_id": LESSON_ID, "step_id": REVIEW_STEP_ID},
    # v2 SPEC 7.3: the "I don't understand" action is the still_confused turn, which reads the focus concept.
    "request_simpler_widget": {
        "type": "still_confused",
        "lesson_id": LESSON_ID,
        "step_id": REVIEW_STEP_ID,
        "focus_concept": FOCUS_CONCEPT,
    },
}
REPORT_FOLLOW_UP = (
    'I just tried the valuation calculator in "Market Value Weights & WACC": '
    "You adjusted Debt Ratio to 45% → WACC dropped to 7.82%. "
    "What does this result show, and why? Answer only from the course material."
)


def handle(name: str, context: Any) -> dict[str, Any]:
    return handle_a2ui_action(envelope(name, context))


# --- the contract ------------------------------------------------------------------------


def test_the_action_names_are_the_ten_of_spec_5_3_and_v2_spec_7_3_in_order():
    assert ACTION_NAMES == (
        "ask_scenario_followup",
        "explain_quiz_item",
        "inspect_chunk",
        "apply_module_filter",
        "report_widget_interaction",
        "advance_lesson_step",
        "start_lesson_assessment",
        "submit_lesson_assessment",
        "remediate_concept",
        "request_simpler_widget",
    )
    assert COURSE_ACTION_NAMES == (
        "report_widget_interaction",
        "advance_lesson_step",
        "start_lesson_assessment",
        "submit_lesson_assessment",
        "remediate_concept",
        "request_simpler_widget",
    )
    assert set(REQUIRED_KEYS) == set(COURSE_ACTION_NAMES)


def test_importing_the_composer_loads_the_course_catalog_but_never_ragbot_ai():
    """ARCHITECTURE 2: ragbot.ai.agents imports the composer at module level, so neither the composer nor the course
    catalog it validates lessons with may import ragbot.ai at module level, or the imports would cycle."""
    code = (
        "import json, sys\nimport ragbot.a2ui_composer\n"
        "print(json.dumps(sorted(m for m in sys.modules if m.startswith(('ragbot.ai', 'ragbot.course')))))"
    )
    run = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, cwd=REPO_ROOT, check=True)

    loaded = set(json.loads(run.stdout.strip().splitlines()[-1]))
    assert loaded == {"ragbot.course", "ragbot.course.catalog", "ragbot.course.guided_cases", "ragbot.course.models"}


@pytest.mark.parametrize("name", COURSE_ACTION_NAMES)
def test_a_valid_course_action_returns_the_exact_response(name):
    assert handle(name, valid_context(name)) == {
        "messages": [],
        "follow_up_question": REPORT_FOLLOW_UP if name == "report_widget_interaction" else None,
        "filter": {"module": COURSE_SLUG},
        "course_action": EXPECTED_COURSE_ACTIONS[name],
    }


def test_the_reported_interaction_and_the_answers_validate_as_the_course_api_models():
    report = handle("report_widget_interaction", valid_context("report_widget_interaction"))["course_action"]
    event = WidgetInteractionEvent.model_validate(report["widget_interaction"])
    assert event.model_dump(mode="json") == report["widget_interaction"]

    submit = handle("submit_lesson_assessment", valid_context("submit_lesson_assessment"))["course_action"]
    submission = AssessmentSubmission.model_validate(
        {"assessment_id": submit["assessment_id"], "lesson_id": submit["lesson_id"], "answers": submit["answers"]}
    )
    assert [answer.model_dump(mode="json") for answer in submission.answers] == submit["answers"]


def test_baseline_outputs_are_optional_and_echoed_when_given():
    baseline = {"wacc": 8.1, "rating": "A", "spread": None}
    given = handle("report_widget_interaction", with_context("report_widget_interaction", baselineOutputs=baseline))
    assert given["course_action"]["widget_interaction"]["baseline_outputs"] == baseline

    null = handle("report_widget_interaction", with_context("report_widget_interaction", baselineOutputs=None))
    assert null["course_action"]["widget_interaction"]["baseline_outputs"] == {}


def test_ids_and_text_are_stripped_and_the_lesson_id_is_the_catalog_id():
    result = handle(
        "report_widget_interaction",
        with_context(
            "report_widget_interaction",
            lessonId=f"  {LESSON_ID} ",
            stepId=f"{CALCULATOR_STEP_ID}\n",
            summary=f"  {SUMMARY}  ",
        ),
    )
    action = result["course_action"]
    assert (action["lesson_id"], action["step_id"]) == (LESSON_ID, CALCULATOR_STEP_ID)
    assert action["widget_interaction"]["summary"] == SUMMARY


def test_every_lesson_and_concept_step_of_the_catalog_is_accepted():
    for lesson in LESSONS.values():
        started = handle("start_lesson_assessment", {"lessonId": lesson.id})
        assert started["course_action"] == {"type": "start_lesson_assessment", "lesson_id": lesson.id}
        assert started["filter"] == {"module": lesson.course_slug}
        for step in lesson.steps:
            for name in ("advance_lesson_step", "remediate_concept"):
                result = handle(name, {"lessonId": lesson.id, "stepId": step.id})
                assert result["course_action"] == {"type": name, "lesson_id": lesson.id, "step_id": step.id}
            simpler = handle("request_simpler_widget", {"lessonId": lesson.id, "stepId": step.id})["course_action"]
            assert simpler == {
                "type": "still_confused",
                "lesson_id": lesson.id,
                "step_id": step.id,
                "focus_concept": " ".join(step.title.split()),
            }
            report = with_context(
                "report_widget_interaction", lessonId=lesson.id, stepId=step.id, widget=step.target_widget
            )
            widget_interaction = handle("report_widget_interaction", report)["course_action"]["widget_interaction"]
            assert widget_interaction["widget_name"] == step.target_widget


@pytest.mark.parametrize("widget", WIDGET_NAMES)
def test_every_widget_name_can_report_an_interaction(widget):
    result = handle("report_widget_interaction", with_context("report_widget_interaction", widget=widget))

    assert result["course_action"]["widget_interaction"]["widget_name"] == widget


@pytest.mark.parametrize(
    ("interaction_type", "summary", "follow_up_summary"),
    [
        ("stage_select", "Picked the  mature\ngrowth stage!", "Picked the mature growth stage!"),
        ("quiz_answer", "Is the answer (b)?", "Is the answer (b)?"),
        ("experiment_complete", "Finished the experiment", "Finished the experiment."),
    ],
)
def test_the_follow_up_quotes_the_summary_as_one_sentence_in_the_learners_voice(
    interaction_type, summary, follow_up_summary
):
    context = with_context("report_widget_interaction", interactionType=interaction_type, summary=summary)

    result = handle("report_widget_interaction", context)

    assert result["follow_up_question"] == (
        f'I just tried the valuation calculator in "Market Value Weights & WACC": '
        f"{follow_up_summary} What does this result show, and why? Answer only from the course material."
    )
    assert result["course_action"]["widget_interaction"]["summary"] == summary.strip()


def test_the_longest_follow_up_still_fits_the_chat_question_limit():
    lesson, step = max(
        ((lesson, step) for lesson in LESSONS.values() for step in lesson.steps), key=lambda pair: len(pair[1].title)
    )
    context = with_context(
        "report_widget_interaction",
        lessonId=lesson.id,
        stepId=step.id,
        widget="CapitalStructureCurveChart",
        summary="x" * SUMMARY_MAX_CHARS,
    )

    follow_up = handle("report_widget_interaction", context)["follow_up_question"]

    assert step.title in follow_up
    assert len(follow_up) <= QUESTION_MAX_CHARS


# --- strict validation -------------------------------------------------------------------


@pytest.mark.parametrize(("name", "key"), [(name, key) for name, keys in REQUIRED_KEYS.items() for key in keys])
def test_a_missing_or_null_required_field_is_a_value_error(name, key):
    with pytest.raises(ValueError, match=re.escape(f"{name}: the action context needs '{key}'")):
        handle(name, with_context(name, **{key: ...}))
    with pytest.raises(ValueError, match=re.escape(f"needs '{key}'")):
        handle(name, with_context(name, **{key: None}))


@pytest.mark.parametrize("name", COURSE_ACTION_NAMES)
@pytest.mark.parametrize("context", [[], "lessonId=cf-04-cost-of-debt-and-wacc", 7, None], ids=repr)
def test_a_context_that_is_not_an_object_is_a_value_error(name, context):
    with pytest.raises(ValueError, match="the action context must be a JSON object"):
        handle(name, context)


def test_an_envelope_without_a_context_is_a_value_error_for_a_course_action():
    bare = envelope("start_lesson_assessment", {})
    del bare["action"]["context"]

    with pytest.raises(ValueError, match="the action context must be a JSON object"):
        handle_a2ui_action(bare)


@pytest.mark.parametrize("name", COURSE_ACTION_NAMES)
def test_an_unknown_context_key_is_a_value_error(name):
    with pytest.raises(ValueError, match=re.escape(f"{name}: the context does not take 'lessonID'")):
        handle(name, with_context(name, lessonID=LESSON_ID))


@pytest.mark.parametrize(
    ("name", "key", "value", "message"),
    [
        ("advance_lesson_step", "lessonId", 5, "'lessonId' must be a non-empty string"),
        ("advance_lesson_step", "lessonId", "", "'lessonId' must be a non-empty string"),
        ("start_lesson_assessment", "lessonId", "   ", "'lessonId' must be a non-empty string"),
        ("remediate_concept", "stepId", ["x"], "'stepId' must be a non-empty string"),
        ("remediate_concept", "stepId", 4, "'stepId' must be a non-empty string"),
        ("report_widget_interaction", "widget", "Nope", "'widget' must be a catalog widget name"),
        ("report_widget_interaction", "widget", "valuationcalculator", "'widget' must be a catalog widget name"),
        ("report_widget_interaction", "widget", 7, "'widget' must be a catalog widget name"),
        ("report_widget_interaction", "interactionType", "drag", "'interactionType' must be one of slider_change"),
        ("report_widget_interaction", "interactionType", ["slider_change"], "'interactionType' must be one of"),
        ("report_widget_interaction", "summary", "", "'summary' must be a non-empty string"),
        ("report_widget_interaction", "summary", " \n\t ", "'summary' must be a non-empty string"),
        ("report_widget_interaction", "summary", 42, "'summary' must be a non-empty string"),
        ("report_widget_interaction", "inputs", [], "'inputs' must be a JSON object"),
        ("report_widget_interaction", "inputs", "debtRatio=45", "'inputs' must be a JSON object"),
        (
            "report_widget_interaction",
            "inputs",
            {"debtRatio": None},
            "inputs['debtRatio'] must be a finite number, a string or a boolean",
        ),
        ("report_widget_interaction", "inputs", {"debtRatio": [45]}, "inputs['debtRatio'] must be"),
        ("report_widget_interaction", "inputs", {"debtRatio": {"value": 45}}, "inputs['debtRatio'] must be"),
        ("report_widget_interaction", "outputs", [], "'outputs' must be a JSON object"),
        (
            "report_widget_interaction",
            "outputs",
            {"wacc": True},
            "outputs['wacc'] must be a finite number, a string or null",
        ),
        ("report_widget_interaction", "outputs", {"wacc": [7.82]}, "outputs['wacc'] must be"),
        ("report_widget_interaction", "baselineOutputs", [], "'baselineOutputs' must be a JSON object"),
        ("report_widget_interaction", "baselineOutputs", {"wacc": False}, "baselineOutputs['wacc'] must be"),
        ("submit_lesson_assessment", "assessmentId", 12, "'assessmentId' must be a non-empty string"),
        ("submit_lesson_assessment", "assessmentId", "", "'assessmentId' must be a non-empty string"),
        ("submit_lesson_assessment", "answers", {"questionId": "q1"}, "'answers' must be a non-empty list"),
        ("submit_lesson_assessment", "answers", "q1=b", "'answers' must be a non-empty list"),
        ("submit_lesson_assessment", "answers", ["q1"], "answers[0] must be a JSON object"),
        ("request_simpler_widget", "focusConcept", 7, "'focusConcept' must be a non-empty string"),
        ("request_simpler_widget", "focusConcept", " \n ", "'focusConcept' must be a non-empty string"),
        ("request_simpler_widget", "focusConcept", ["WACC"], "'focusConcept' must be a non-empty string"),
    ],
)
def test_a_field_of_the_wrong_type_is_a_value_error(name, key, value, message):
    with pytest.raises(ValueError, match=re.escape(f"{name}: {message}")):
        handle(name, with_context(name, **{key: value}))


@pytest.mark.parametrize("name", COURSE_ACTION_NAMES)
def test_an_unknown_lesson_is_a_value_error(name):
    with pytest.raises(ValueError, match=re.escape(f"{name}: unknown lesson 'val-online-99-nothing'")):
        handle(name, with_context(name, lessonId="val-online-99-nothing"))


@pytest.mark.parametrize("name", STEP_ACTIONS)
def test_the_exam_step_is_not_a_concept_step(name):
    message = f"{name}: '{EXAM_STEP_ID}' is the mastery test of lesson {LESSON_ID}, not a concept step"
    with pytest.raises(ValueError, match=re.escape(message)):
        handle(name, with_context(name, stepId=EXAM_STEP_ID))


@pytest.mark.parametrize("name", STEP_ACTIONS)
@pytest.mark.parametrize("step_id", [FOREIGN_STEP_ID, f"{LESSON_ID}--s9", "s1"])
def test_a_step_of_another_lesson_or_no_lesson_is_a_value_error(name, step_id):
    with pytest.raises(ValueError, match=re.escape(f"'{step_id}' is not a concept step of lesson {LESSON_ID}")):
        handle(name, with_context(name, stepId=step_id))


def test_every_exam_step_is_refused_by_every_step_action():
    for lesson in LESSONS.values():
        for name in STEP_ACTIONS:
            context = with_context(name, lessonId=lesson.id, stepId=lesson.assessment.step_id)
            with pytest.raises(ValueError, match="is the mastery test of lesson"):
                handle(name, context)


def test_empty_answers_are_a_value_error():
    with pytest.raises(ValueError, match=re.escape("submit_lesson_assessment: 'answers' must be a non-empty list")):
        handle("submit_lesson_assessment", answers_context())


@pytest.mark.parametrize(
    "answer",
    [
        {"questionId": "q1", "selectedOptionId": "a", "numericValue": 7.82},
        {"questionId": "q1"},
        {"questionId": "q1", "selectedOptionId": None, "numericValue": None},
    ],
    ids=["both", "neither", "both-null"],
)
def test_an_answer_needs_exactly_one_of_an_option_and_a_number(answer):
    message = "answers[0] needs exactly one of 'selectedOptionId' and 'numericValue'"
    with pytest.raises(ValueError, match=re.escape(message)):
        handle("submit_lesson_assessment", answers_context(answer))


def test_a_null_option_or_number_counts_as_absent():
    result = handle(
        "submit_lesson_assessment",
        answers_context(
            {"questionId": "q1", "selectedOptionId": None, "numericValue": 4},
            {"questionId": "q2", "selectedOptionId": "c", "numericValue": None},
        ),
    )

    assert result["course_action"]["answers"] == [
        {"question_id": "q1", "selected_option_id": None, "numeric_value": 4.0},
        {"question_id": "q2", "selected_option_id": "c", "numeric_value": None},
    ]


@pytest.mark.parametrize(
    ("answer", "message"),
    [
        ({"questionId": 1, "selectedOptionId": "a"}, "answers[0].questionId must be a non-empty string"),
        ({"questionId": " ", "selectedOptionId": "a"}, "answers[0].questionId must be a non-empty string"),
        ({"questionId": "q1", "selectedOptionId": 2}, "answers[0].selectedOptionId must be a non-empty string"),
        ({"questionId": "q1", "selectedOptionId": ""}, "answers[0].selectedOptionId must be a non-empty string"),
        ({"questionId": "q1", "numericValue": "7.82"}, "answers[0].numericValue must be a finite number"),
        ({"questionId": "q1", "numericValue": True}, "answers[0].numericValue must be a finite number"),
        ({"questionId": "q1", "numericValue": [7.82]}, "answers[0].numericValue must be a finite number"),
        (
            {"questionId": "q1", "numericValue": 7.82, "unit": "%"},
            "answers[0] does not take 'unit'; an answer takes 'questionId', 'selectedOptionId', 'numericValue'",
        ),
    ],
)
def test_an_answer_with_a_wrong_field_is_a_value_error(answer, message):
    with pytest.raises(ValueError, match=re.escape(f"submit_lesson_assessment: {message}")):
        handle("submit_lesson_assessment", answers_context(answer))


def test_a_question_answered_twice_is_a_value_error():
    twice = answers_context(
        {"questionId": "q1", "selectedOptionId": "a"},
        {"questionId": "q2", "numericValue": 7.82},
        {"questionId": "q1", "selectedOptionId": "b"},
    )

    with pytest.raises(ValueError, match=re.escape("question 'q1' is answered more than once")):
        handle("submit_lesson_assessment", twice)


@pytest.mark.parametrize("number", [math.nan, math.inf, -math.inf, 10**400], ids=["nan", "inf", "-inf", "huge-int"])
def test_a_non_finite_number_is_a_value_error_wherever_it_appears(number):
    with pytest.raises(ValueError, match=re.escape("answers[0].numericValue must be a finite number")):
        handle("submit_lesson_assessment", answers_context({"questionId": "q1", "numericValue": number}))
    for key in ("inputs", "outputs", "baselineOutputs"):
        context = with_context("report_widget_interaction", **{key: {"wacc": number}})
        with pytest.raises(ValueError, match=re.escape(f"{key}['wacc'] must be a finite number")):
            handle("report_widget_interaction", context)


def test_the_simpler_widget_is_asked_for_the_steps_own_concept_unless_the_action_names_one():
    default = handle("request_simpler_widget", with_context("request_simpler_widget", focusConcept=...))
    absent = handle("request_simpler_widget", with_context("request_simpler_widget", focusConcept=None))
    spaced = handle("request_simpler_widget", with_context("request_simpler_widget", focusConcept="  the\n beta  "))

    title = get_lesson(LESSON_ID).step(REVIEW_STEP_ID).title
    assert default["course_action"]["focus_concept"] == absent["course_action"]["focus_concept"] == title
    assert spaced["course_action"]["focus_concept"] == "the beta"


def test_a_focus_concept_may_be_200_characters_but_not_201():
    longest = with_context("request_simpler_widget", focusConcept="x" * FOCUS_CONCEPT_MAX_CHARS)
    assert handle("request_simpler_widget", longest)["course_action"]["focus_concept"] == "x" * FOCUS_CONCEPT_MAX_CHARS

    too_long = with_context("request_simpler_widget", focusConcept="x" * (FOCUS_CONCEPT_MAX_CHARS + 1))
    with pytest.raises(ValueError, match=re.escape("'focusConcept' must be at most 200 characters, got 201")):
        handle("request_simpler_widget", too_long)


def test_a_summary_may_be_500_characters_but_not_501():
    longest = handle("report_widget_interaction", with_context("report_widget_interaction", summary="x" * 500))
    assert longest["course_action"]["widget_interaction"]["summary"] == "x" * 500
    padded = handle("report_widget_interaction", with_context("report_widget_interaction", summary=f"  {'x' * 500}\n"))
    assert padded["course_action"]["widget_interaction"]["summary"] == "x" * 500

    with pytest.raises(ValueError, match=re.escape("'summary' must be at most 500 characters, got 501")):
        handle("report_widget_interaction", with_context("report_widget_interaction", summary="x" * 501))


def test_the_answers_and_the_assessment_id_have_the_grade_endpoints_bounds():
    def numbers(count: int) -> dict[str, Any]:
        return answers_context(*({"questionId": f"q{n}", "numericValue": n} for n in range(count)))

    most = handle("submit_lesson_assessment", numbers(ASSESSMENT_ANSWERS_MAX_ITEMS))["course_action"]
    longest = with_context("submit_lesson_assessment", assessmentId="a" * COURSE_ID_MAX_CHARS)
    assert len(most["answers"]) == ASSESSMENT_ANSWERS_MAX_ITEMS
    assert handle("submit_lesson_assessment", longest)["course_action"]["assessment_id"] == "a" * COURSE_ID_MAX_CHARS

    with pytest.raises(ValueError, match=re.escape("'answers' has 51 items; at most 50 are accepted")):
        handle("submit_lesson_assessment", numbers(ASSESSMENT_ANSWERS_MAX_ITEMS + 1))
    too_long = with_context("submit_lesson_assessment", assessmentId="a" * (COURSE_ID_MAX_CHARS + 1))
    with pytest.raises(ValueError, match=re.escape("'assessmentId' must be at most 200 characters")):
        handle("submit_lesson_assessment", too_long)


TOO_MANY = {f"k{n}": n for n in range(INTERACTION_MAX_ENTRIES + 1)}


@pytest.mark.parametrize(
    ("key", "value", "message"),
    [
        ("inputs", TOO_MANY, "'inputs' has 33 entries; at most 32 are accepted"),
        ("outputs", TOO_MANY, "'outputs' has 33 entries; at most 32 are accepted"),
        ("baselineOutputs", TOO_MANY, "'baselineOutputs' has 33 entries; at most 32 are accepted"),
        ("inputs", {"k" * (INTERACTION_KEY_MAX_CHARS + 1): 1}, "every key of 'inputs' must be 1 to 64 characters"),
        ("outputs", {"": 1}, "every key of 'outputs' must be 1 to 64 characters"),
        ("inputs", {"scenario": "x" * 201}, "inputs['scenario'] must be at most 200 characters, got 201"),
        ("baselineOutputs", {"rating": "x" * 201}, "baselineOutputs['rating'] must be at most 200 characters, got 201"),
    ],
    ids=["inputs", "outputs", "baselineOutputs", "long-key", "empty-key", "long-input", "long-baseline"],
)
def test_an_interaction_beyond_the_course_apis_bounds_is_a_value_error(key, value, message):
    # The course_action must be a turn body the course API accepts (WidgetInteractionEvent's bounds).
    with pytest.raises(ValueError, match=re.escape(f"report_widget_interaction: {message}")):
        handle("report_widget_interaction", with_context("report_widget_interaction", **{key: value}))


def test_the_largest_interaction_the_course_api_accepts_is_accepted():
    largest = {
        f"{n:0{INTERACTION_KEY_MAX_CHARS}d}": "x" * INTERACTION_TEXT_MAX_CHARS for n in range(INTERACTION_MAX_ENTRIES)
    }
    context = with_context("report_widget_interaction", inputs=largest, outputs=largest, baselineOutputs=largest)

    event = handle("report_widget_interaction", context)["course_action"]["widget_interaction"]

    assert event["inputs"] == event["outputs"] == event["baseline_outputs"] == largest


LONE_SURROGATE = "\ud800"  # Python's JSON parser reads the escape "\\ud800" into this str; UTF-8 cannot encode it


@pytest.mark.parametrize(
    ("name", "changes", "label"),
    [
        ("report_widget_interaction", {"summary": f"moved {LONE_SURROGATE}"}, "'summary'"),
        ("report_widget_interaction", {"inputs": {"scenario": f"bear {LONE_SURROGATE}"}}, "inputs['scenario']"),
        ("report_widget_interaction", {"outputs": {f"k{LONE_SURROGATE}": 1}}, "a key of 'outputs'"),
        ("submit_lesson_assessment", {"assessmentId": f"a{LONE_SURROGATE}"}, "'assessmentId'"),
        ("advance_lesson_step", {"lessonId": f"x{LONE_SURROGATE}"}, "'lessonId'"),
    ],
    ids=["summary", "input-value", "output-key", "assessment-id", "lesson-id"],
)
def test_text_that_is_not_valid_unicode_is_a_value_error(client, name, changes, label):
    message = f"{name}: {label} must be valid Unicode text (it has a lone surrogate)"
    with pytest.raises(ValueError, match=re.escape(message)):
        handle(name, with_context(name, **changes))

    body = json.dumps(envelope(name, with_context(name, **changes)))  # ASCII JSON: the surrogate as its escape
    response = client.post("/api/a2ui/action", content=body, headers={"content-type": "application/json"})
    assert (response.status_code, response.json()) == (422, {"detail": message})  # not a 500


# --- the chat actions are unchanged ------------------------------------------------------


@pytest.mark.parametrize(
    ("name", "context", "expected"),
    [
        (
            "ask_scenario_followup",
            {"preset": "wacc", "title": "WACC", "inputs": {"beta": 1.2}, "outputs": {"wacc": 7.9}},
            {
                "messages": [],
                "follow_up_question": "Explain the WACC (wacc) scenario from the course material. Inputs: beta = 1.2. "
                "Outputs: wacc = 7.9. Answer only from the course material.",
                "filter": None,
            },
        ),
        (
            "explain_quiz_item",
            {"chunkId": "c#1", "question": "What is beta?", "topicLabel": "Risk"},
            {
                "messages": [],
                "follow_up_question": "Explain further: What is beta? (topic: Risk). Answer only from the course material.",
                "filter": None,
            },
        ),
        ("inspect_chunk", {"chunkId": "c#1"}, {"messages": [], "follow_up_question": None, "filter": None}),
        (
            "apply_module_filter",
            {"module": COURSE_SLUG, "question": "What is a terminal value?"},
            {"messages": [], "follow_up_question": "What is a terminal value?", "filter": {"module": COURSE_SLUG}},
        ),
    ],
)
def test_the_chat_actions_return_exactly_their_three_keys(name, context, expected):
    assert handle(name, context) == expected
    # They still ignore context keys they do not use (no course_action, no strict key check).
    assert handle(name, {**context, "lessonId": LESSON_ID, "extra": 1}) == expected


def test_ask_scenario_followup_still_reads_a_partial_context_leniently():
    assert handle("ask_scenario_followup", {"inputs": "beta=1.2", "outputs": None}) == {
        "messages": [],
        "follow_up_question": "Explain the valuation scenario from the course material. Inputs: none. Outputs: none. "
        "Answer only from the course material.",
        "filter": None,
    }


# --- the shared web fixture --------------------------------------------------------------

WEB_FIXTURE_CASES: tuple[tuple[str, str, dict[str, Any]], ...] = (
    (
        "report_widget_interaction",
        "report_widget_interaction",
        {
            "lessonId": LESSON_ID,
            "stepId": f"{LESSON_ID}--s1",
            "widget": "CashFlowTimelineChart",
            "interactionType": "slider_change",
            "summary": "You raised the discount rate to 9.5% → enterprise value fell to $1,284.6M",
            "inputs": {"discountRate": 9.5, "terminalGrowth": 2.5},
            "outputs": {"enterpriseValue": 1284.6, "terminalValueShare": 71.3},
            "baselineOutputs": {"enterpriseValue": 1402.2, "terminalValueShare": 73.4},
        },
    ),
    ("advance_lesson_step", "advance_lesson_step", {"lessonId": LESSON_ID, "stepId": f"{LESSON_ID}--s1"}),
    ("start_lesson_assessment", "start_lesson_assessment", {"lessonId": LESSON_ID}),
    (
        "submit_lesson_assessment",
        "submit_lesson_assessment",
        {
            "lessonId": LESSON_ID,
            "assessmentId": ASSESSMENT_ID,
            "answers": [{"questionId": "q1", "selectedOptionId": "b"}, {"questionId": "q2", "numericValue": 7.82}],
        },
    ),
    ("remediate_concept", "remediate_concept", {"lessonId": LESSON_ID, "stepId": REVIEW_STEP_ID}),
    ("request_simpler_widget", "request_simpler_widget", {"lessonId": LESSON_ID, "stepId": REVIEW_STEP_ID}),
    (
        "apply_module_filter (chat action)",
        "apply_module_filter",
        {"module": COURSE_SLUG, "question": "What is a terminal value?"},
    ),
)


def web_fixture() -> dict[str, Any]:
    """The fixture document: every WEB_FIXTURE_CASES envelope with the handler's response to it."""
    cases = []
    for case_name, action_name, context in WEB_FIXTURE_CASES:
        action_envelope = envelope(action_name, context)
        cases.append({"name": case_name, "envelope": action_envelope, "response": handle_a2ui_action(action_envelope)})
    return {
        "description": (
            "POST /api/a2ui/action envelopes with the exact responses of ragbot.a2ui_composer.handle_a2ui_action. "
            "Generated by tests/test_course_actions.py (write_web_fixture), which keeps it equal to the handler; "
            "web/src/test/course-actions.contract.test.ts parses it with ActionResponseSchema."
        ),
        "cases": cases,
    }


def write_web_fixture() -> None:
    WEB_FIXTURE.parent.mkdir(parents=True, exist_ok=True)
    WEB_FIXTURE.write_text(json.dumps(web_fixture(), indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def test_the_web_fixture_holds_the_handlers_exact_responses():
    committed = json.loads(WEB_FIXTURE.read_text(encoding="utf-8"))

    assert committed == web_fixture()
    names = {case["envelope"]["action"]["name"] for case in committed["cases"]}
    assert set(COURSE_ACTION_NAMES) <= names
    assert names & set(CHAT_ACTIONS)


# --- through the server: POST /api/a2ui/action -------------------------------------------


@pytest.fixture
def client(tmp_path) -> TestClient:
    def no_pipeline(*_args: Any, **_kwargs: Any) -> Any:
        raise AssertionError("the action endpoint never runs the RAG pipeline")

    app = create_app(
        Settings(pinecone_api_key="pc-test-key-value", lithosai_api_key="li-test-key-value"),
        tmp_path / "corpus",
        pipeline=no_pipeline,
        llm_factory=lambda _settings: None,
    )
    return TestClient(app)


VALID_ENVELOPES = [envelope(name, valid_context(name)) for name in COURSE_ACTION_NAMES] + [
    envelope("ask_scenario_followup", {"preset": "wacc", "title": "WACC", "inputs": {}, "outputs": {}}),
    envelope("explain_quiz_item", {"chunkId": "c#1", "question": "What is beta?", "topicLabel": "Risk"}),
    envelope("inspect_chunk", {"chunkId": "c#1"}),
    envelope("apply_module_filter", {"module": COURSE_SLUG}),
]


@pytest.mark.parametrize("action_envelope", VALID_ENVELOPES, ids=lambda env: env["action"]["name"])
def test_the_action_endpoint_returns_200_with_the_handlers_response(client, action_envelope):
    response = client.post("/api/a2ui/action", json=action_envelope)

    assert response.status_code == 200
    body = response.json()
    assert body == handle_a2ui_action(action_envelope)
    name = action_envelope["action"]["name"]
    if name in COURSE_ACTION_NAMES:
        assert body["course_action"] == EXPECTED_COURSE_ACTIONS[name]
    else:
        assert set(body) == CHAT_KEYS


def _wrong_version(name: str, context: Any) -> dict[str, Any]:
    return {**envelope(name, context), "version": "0.9"}


def _no_surface(name: str, context: Any) -> dict[str, Any]:
    bad = envelope(name, context)
    bad["action"]["surfaceId"] = " "
    return bad


def _invalid_envelopes() -> list[Any]:
    """Invalid envelopes as pytest params: envelope errors for all ten actions, then each action's context errors
    (every action but ask_scenario_followup, whose context has no required field)."""
    contexts = {name: valid_context(name) for name in COURSE_ACTION_NAMES} | {
        "ask_scenario_followup": {"preset": "wacc"},
        "explain_quiz_item": {"chunkId": "c#1", "question": "q", "topicLabel": "t"},
        "inspect_chunk": {"chunkId": "c#1"},
        "apply_module_filter": {"module": COURSE_SLUG},
    }
    cases = []
    for name in ACTION_NAMES:
        cases.append(pytest.param(_wrong_version(name, contexts[name]), id=f"{name}-wrong-version"))
        cases.append(pytest.param(_no_surface(name, contexts[name]), id=f"{name}-no-surface-id"))
    context_errors: list[tuple[str, str, Any]] = [
        ("explain_quiz_item", "missing-topic-label", {"chunkId": "c#1", "question": "q"}),
        ("inspect_chunk", "missing-chunk-id", {}),
        ("apply_module_filter", "missing-module", {"question": "q"}),
        ("apply_module_filter", "unknown-module", {"module": "astrology"}),
    ]
    for name in COURSE_ACTION_NAMES:
        context_errors += [
            (name, "missing-lesson-id", with_context(name, lessonId=...)),
            (name, "unknown-lesson", with_context(name, lessonId="val-online-99-nothing")),
            (name, "unknown-key", with_context(name, extra=True)),
            (name, "context-not-an-object", [LESSON_ID]),
        ]
    for name in STEP_ACTIONS:
        context_errors += [
            (name, "missing-step-id", with_context(name, stepId=...)),
            (name, "exam-step", with_context(name, stepId=EXAM_STEP_ID)),
            (name, "foreign-step", with_context(name, stepId=FOREIGN_STEP_ID)),
        ]
    report = "report_widget_interaction"
    submit = "submit_lesson_assessment"
    twice = answers_context({"questionId": "q1", "numericValue": 1}, {"questionId": "q1", "numericValue": 2})
    context_errors += [
        (report, "unknown-widget", with_context(report, widget="PieChart")),
        (report, "unknown-interaction-type", with_context(report, interactionType="hover")),
        (report, "blank-summary", with_context(report, summary="  ")),
        (report, "summary-too-long", with_context(report, summary="x" * 501)),
        (report, "inputs-not-an-object", with_context(report, inputs=[45])),
        (report, "boolean-output", with_context(report, outputs={"wacc": True})),
        (submit, "missing-assessment-id", with_context(submit, assessmentId=...)),
        (submit, "empty-answers", answers_context()),
        (submit, "answer-with-both", answers_context({"questionId": "q1", "selectedOptionId": "a", "numericValue": 1})),
        (submit, "answer-with-neither", answers_context({"questionId": "q1"})),
        (submit, "answer-without-question", answers_context({"selectedOptionId": "a"})),
        (submit, "question-answered-twice", twice),
    ]
    cases += [pytest.param(envelope(name, context), id=f"{name}-{label}") for name, label, context in context_errors]
    return cases


@pytest.mark.parametrize("action_envelope", _invalid_envelopes())
def test_the_action_endpoint_returns_422_for_an_invalid_envelope(client, action_envelope):
    response = client.post("/api/a2ui/action", json=action_envelope)

    assert response.status_code == 422
    assert isinstance(response.json()["detail"], str)


@pytest.mark.parametrize(
    "body",
    [{"version": PROTOCOL_VERSION}, {"version": PROTOCOL_VERSION, "action": "start_lesson_assessment"}, []],
    ids=["no-action", "action-not-an-object", "envelope-not-an-object"],
)
def test_an_envelope_without_an_action_object_is_422(client, body):
    assert client.post("/api/a2ui/action", json=body).status_code == 422


@pytest.mark.parametrize("bad", [[], "start_lesson_assessment", None], ids=repr)
def test_an_envelope_that_is_not_an_object_is_a_value_error(bad):
    with pytest.raises(ValueError, match="the action envelope must be a JSON object"):
        handle_a2ui_action(bad)


@pytest.mark.parametrize("literal", ["NaN", "Infinity", "-Infinity", "1e999"])
def test_a_non_finite_json_number_is_422_not_echoed_as_null(client, literal):
    """Python's JSON parser reads NaN, Infinity and 1e999 as floats. JSON cannot carry them back: the response would
    silently turn them into null, which is no widget input at all. The handler refuses them with a 422."""
    report = json.dumps(envelope("report_widget_interaction", with_context("report_widget_interaction")))
    report = report.replace('"wacc": 7.82', f'"wacc": {literal}')
    submit = json.dumps(envelope("submit_lesson_assessment", valid_context("submit_lesson_assessment")))
    submit = submit.replace('"numericValue": 7.82', f'"numericValue": {literal}')

    for body in (report, submit):
        assert literal in body
        response = client.post("/api/a2ui/action", content=body, headers={"content-type": "application/json"})
        assert response.status_code == 422, response.text
        assert "must be a finite number" in response.json()["detail"]


def test_a_422_names_the_action_and_the_field(client):
    response = client.post("/api/a2ui/action", json=envelope("advance_lesson_step", {"lessonId": LESSON_ID}))

    assert response.status_code == 422
    assert response.json() == {"detail": "advance_lesson_step: the action context needs 'stepId'"}


def test_the_catalog_lesson_used_here_is_a_corporate_finance_lesson_with_four_steps():
    lesson = get_lesson(LESSON_ID)

    assert lesson.course_slug == COURSE_SLUG
    assert lesson.step_ids == tuple(f"{LESSON_ID}--s{n}" for n in range(1, 5))
    assert lesson.assessment.step_id == EXAM_STEP_ID
    assert lesson.step(CALCULATOR_STEP_ID).target_widget == "ValuationCalculator"
    assert lesson.step(CALCULATOR_STEP_ID).calculator_preset == "wacc"
    assert lesson.step(CALCULATOR_STEP_ID).title == "Market Value Weights & WACC"
    assert FOREIGN_STEP_ID in get_lesson("cf-05-investment-returns-npv-irr").step_ids
