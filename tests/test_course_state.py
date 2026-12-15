"""The lesson state machine (ragbot.course.state): SPEC 4.3 transitions, grading and remediation."""

from __future__ import annotations

import json
import math
from datetime import UTC, datetime, timedelta

import pytest
from pydantic import ValidationError

from ragbot.ai.schemas import AssessmentOption, AssessmentQuestion, GeneratedAssessment
from ragbot.course.models import (
    AssessmentAnswer,
    AssessmentBlueprint,
    AssessmentResult,
    AssessmentSubmission,
    ConceptStepSpec,
    CourseSpec,
    CourseTrackSpec,
    LearnerCourseState,
    LessonProgress,
    LessonSpec,
    PostClassOption,
    PostClassQuestionItem,
    StepProgress,
    WidgetInteractionEvent,
)
from ragbot.course.state import (
    EXPLORE_AGAIN,
    AssessmentMismatchError,
    IllegalTransitionError,
    LessonStateError,
    UnknownStepError,
    activate_step,
    advance_step,
    apply_assessment_result,
    grade_assessment,
    lesson_progress,
    lesson_view,
    pending_review_step_ids,
    record_interaction,
    remediate,
    remediation_summary,
    start_lesson,
)

LESSON_ID = "val-01-dcf-wacc"
S1, S2, S3 = (f"{LESSON_ID}--s{order}" for order in (1, 2, 3))
EXAM = f"{LESSON_ID}--exam"


def _step(order: int, title: str, widget: str, preset: str | None) -> ConceptStepSpec:
    return ConceptStepSpec(
        id=f"{LESSON_ID}--s{order}",
        order=order,
        title=title,
        learning_objective=f"Explain {title.lower()}",
        retrieval_query=title,
        target_widget=widget,
        calculator_preset=preset,
        guided_experiment=f"Move the slider for {title.lower()} and watch the value",
        key_takeaway=f"{title} drives value.",
    )


LESSON = LessonSpec(
    id=LESSON_ID,
    course_slug="valuation",
    order=1,
    title="DCF architecture and WACC",
    summary="How a discounted cash flow valuation uses the cost of capital.",
    estimated_minutes=45,
    level="Core",
    steps=(
        _step(1, "Discounting cash flows", "FormulaBreakdownCard", None),
        _step(2, "The cost of capital", "ValuationCalculator", "wacc"),
        _step(3, "Terminal value", "ValuationCalculator", "dcf_tv"),
    ),
    assessment=AssessmentBlueprint(step_id=EXAM, title="DCF mastery test", question_count=4),
)

EVENT = WidgetInteractionEvent(
    widget_name="ValuationCalculator",
    interaction_type="slider_change",
    summary="Raised the debt ratio from 30% to 50%",
    inputs={"debt_ratio": 0.5},
    outputs={"wacc": 0.081},
)


def _question(qid: str, kind: str, step_id: str, **fields: object) -> AssessmentQuestion:
    options = [AssessmentOption(id=letter, label=letter.upper(), text=f"Option {letter}") for letter in "abcd"]
    base: dict[str, object] = {
        "id": qid,
        "kind": kind,
        "prompt": f"Question {qid}",
        "topic_label": f"Topic {qid}",
        "difficulty": "applied",
        "options": options if kind != "numeric" else [],
        "hint": "Think about the cash flows.",
        "explanation": f"Because of {qid}.",
        "remediation_step_id": step_id,
        "source_chunk_id": "05-Valuation-Online/postclass/session6.md#0000",
    }
    base.update(fields)
    return AssessmentQuestion.model_validate(base)


def _assessment(*questions: AssessmentQuestion, threshold: float = 0.75) -> GeneratedAssessment:
    if not questions:
        questions = (
            _question("q1", "mcq", S1, correct_option_id="b"),
            _question("q2", "case_mcq", S2, correct_option_id="c"),
            _question("q3", "numeric", S2, expected_numeric=8.5, tolerance_pct=1.0, expected_unit="%"),
            _question("q4", "numeric", S3, expected_numeric=0.0, tolerance_pct=1.0),
        )
    return GeneratedAssessment(
        lesson_id=LESSON_ID,
        title="DCF mastery test",
        pass_threshold=threshold,
        questions=list(questions),
        assessment_id="asmt-1",
    )


def _submit(**answers: str | float | None) -> AssessmentSubmission:
    rows = [
        AssessmentAnswer(question_id=qid, selected_option_id=value)
        if isinstance(value, str) or value is None
        else AssessmentAnswer(question_id=qid, numeric_value=value)
        for qid, value in answers.items()
    ]
    return AssessmentSubmission(assessment_id="asmt-1", lesson_id=LESSON_ID, answers=tuple(rows))


ALL_RIGHT = {"q1": "b", "q2": "c", "q3": 8.5, "q4": 0.0}


def _dump(state: LearnerCourseState) -> str:
    return state.model_dump_json()


def _complete_step(state: LearnerCourseState, step_id: str | None = None) -> LearnerCourseState:
    active = step_id or lesson_progress(state, LESSON).active_step_id
    assert active is not None
    return record_interaction(state, LESSON, active, EVENT)


def _advance(state: LearnerCourseState) -> LearnerCourseState:
    return advance_step(_complete_step(state), LESSON)


def _at_exam() -> LearnerCourseState:
    state = start_lesson(LearnerCourseState(), LESSON)
    for _ in LESSON.steps:
        state = _advance(state)
    return state


def _failed_on_step_2() -> tuple[LearnerCourseState, AssessmentResult]:
    state = _at_exam()
    result = grade_assessment(LESSON, _assessment(), _submit(q1="b", q2="a", q3=9.5, q4=0.0))
    return apply_assessment_result(state, LESSON, result), result


# --- start, interact, advance -------------------------------------------------------------------------------


def test_start_lesson_activates_the_first_step_and_locks_the_rest() -> None:
    fresh = LearnerCourseState()
    state = start_lesson(fresh, LESSON)
    progress = state.lessons[LESSON_ID]
    assert progress.status == "in_progress"
    assert progress.active_step_id == S1
    assert progress.steps == {
        S1: StepProgress(status="active", visited=True),
        S2: StepProgress(status="locked"),
        S3: StepProgress(status="locked"),
    }
    assert state.last_lesson_id == LESSON_ID
    assert fresh == LearnerCourseState()  # the input is untouched
    view = lesson_view(state, LESSON)
    assert view.step_statuses == {S1: "active", S2: "locked", S3: "locked", EXAM: "locked"}
    assert list(view.step_statuses) == [S1, S2, S3, EXAM]


def test_start_lesson_is_idempotent_and_keeps_progress() -> None:
    state = record_interaction(start_lesson(LearnerCourseState(), LESSON), LESSON, S1, EVENT)
    state = advance_step(state, LESSON)
    again = start_lesson(state, LESSON)
    assert again.lessons[LESSON_ID] == state.lessons[LESSON_ID]
    assert again.lessons[LESSON_ID].steps[S1].interaction_count == 1


def test_full_flow_unlocks_the_exam_and_passes() -> None:
    state = start_lesson(LearnerCourseState(learner_id="ada"), LESSON)
    view = lesson_view(state, LESSON)
    assert (view.can_advance, view.next_step_id, view.exam_unlocked) == (False, S2, False)
    assert view.guided_experiment == LESSON.steps[0].guided_experiment
    assert view.key_takeaway == LESSON.steps[0].key_takeaway

    before = _dump(state)
    state_after = record_interaction(state, LESSON, S1, EVENT)
    assert _dump(state) == before  # transitions never mutate their input
    state = state_after
    assert state.lessons[LESSON_ID].steps[S1] == StepProgress(
        status="interacted", interaction_count=1, visited=True, check_status="passed"
    )
    assert lesson_view(state, LESSON).can_advance is True

    state = advance_step(state, LESSON)
    progress = state.lessons[LESSON_ID]
    assert progress.steps[S1].status == "completed"
    assert progress.steps[S2] == StepProgress(status="active", visited=True)
    assert progress.active_step_id == S2

    state = advance_step(record_interaction(state, LESSON, S2, EVENT), LESSON)
    state = record_interaction(state, LESSON, S3, EVENT)
    assert lesson_view(state, LESSON).next_step_id == EXAM
    state = advance_step(state, LESSON)
    progress = state.lessons[LESSON_ID]
    assert progress.status == "ready_for_exam"
    assert progress.exam_unlocked is True
    assert progress.active_step_id == EXAM
    assert all(step.status == "completed" for step in progress.steps.values())
    view = lesson_view(state, LESSON)
    assert view.step_statuses[EXAM] == "active"
    assert (view.guided_experiment, view.key_takeaway, view.can_advance, view.next_step_id) == (
        None,
        None,
        False,
        None,
    )

    result = grade_assessment(LESSON, _assessment(), _submit(**ALL_RIGHT))
    assert (result.passed, result.score, result.correct_count, result.total_count) == (True, 1.0, 4, 4)
    assert result.remediation_step_ids == () and result.remediation_summary == ""
    state = apply_assessment_result(state, LESSON, result)
    progress = state.lessons[LESSON_ID]
    assert (progress.status, progress.mastered, progress.attempts) == ("passed", True, 1)
    assert (progress.best_score, progress.last_score) == (1.0, 1.0)
    assert lesson_view(state, LESSON).step_statuses[EXAM] == "completed"
    assert state.learner_id == "ada"


def test_three_of_four_is_exactly_the_pass_mark() -> None:
    result = grade_assessment(LESSON, _assessment(), _submit(q1="b", q2="c", q3=8.5, q4=5.0))
    assert (result.score, result.passed) == (0.75, True)
    state = apply_assessment_result(_at_exam(), LESSON, result)
    assert state.lessons[LESSON_ID].status == "passed"


def test_advancing_without_an_interaction_is_blocked() -> None:
    state = start_lesson(LearnerCourseState(), LESSON)
    assert lesson_view(state, LESSON).can_advance is False
    with pytest.raises(IllegalTransitionError, match="before advancing"):
        advance_step(state, LESSON)


def test_jumping_back_keeps_statuses_and_advancing_walks_forward() -> None:
    state = start_lesson(LearnerCourseState(), LESSON)
    state = _advance(_advance(state))
    state = activate_step(state, LESSON, S1)
    progress = state.lessons[LESSON_ID]
    assert progress.active_step_id == S1
    assert [progress.steps[step].status for step in (S1, S2, S3)] == ["completed", "completed", "active"]
    state = record_interaction(state, LESSON, S1, EVENT)
    assert state.lessons[LESSON_ID].steps[S1].status == "completed"  # a completed step stays completed
    assert state.lessons[LESSON_ID].steps[S1].interaction_count == 2
    state = advance_step(state, LESSON)
    assert state.lessons[LESSON_ID].active_step_id == S2
    assert state.lessons[LESSON_ID].steps[S2].status == "completed"


def test_exam_can_be_reopened_once_unlocked() -> None:
    state = activate_step(_at_exam(), LESSON, S2)
    assert lesson_view(state, LESSON).step_statuses[EXAM] == "active"
    state = activate_step(state, LESSON, EXAM)
    assert state.lessons[LESSON_ID].active_step_id == EXAM


# --- fail, remediate, retake -----------------------------------------------------------------------------------


def test_failed_test_flags_the_weak_steps_with_a_concrete_summary() -> None:
    state, result = _failed_on_step_2()
    assert (result.passed, result.score, result.correct_count) == (False, 0.5, 2)
    assert result.remediation_step_ids == (S2,)
    assert "Step 2: The cost of capital" in result.remediation_summary
    assert "Topic q2, Topic q3" in result.remediation_summary
    assert "retake the Mastery Test" in result.remediation_summary
    assert "Try it again: Move the slider for the cost of capital and watch the value." in result.remediation_summary
    progress = state.lessons[LESSON_ID]
    assert progress.status == "needs_remediation"
    assert progress.steps[S2].status == "needs_review"
    assert progress.steps[S1].status == progress.steps[S3].status == "completed"
    assert progress.remediation_step_ids == (S2,)
    assert progress.remediation_summary == result.remediation_summary
    assert (progress.attempts, progress.last_score, progress.best_score, progress.mastered) == (1, 0.5, 0.5, False)
    view = lesson_view(state, LESSON)
    assert view.step_statuses[EXAM] == "needs_review"
    assert view.step_statuses[S2] == "needs_review"
    assert pending_review_step_ids(state, LESSON) == (S2,)
    questions = {row.question_id: row for row in result.question_results}
    assert questions["q2"].correct is False and questions["q2"].correct_option_id == "c"
    assert questions["q3"].expected_numeric == 8.5 and questions["q3"].numeric_value == 9.5
    assert questions["q3"].remediation_step_id == S2 and questions["q3"].explanation == "Because of q3."


def test_remediation_then_retake_passes() -> None:
    state, _ = _failed_on_step_2()
    with pytest.raises(IllegalTransitionError):
        advance_step(state, LESSON)  # the exam is on the stage: review first
    state = remediate(state, LESSON)
    progress = state.lessons[LESSON_ID]
    assert progress.active_step_id == S2
    assert progress.steps[S2].status == "needs_review"
    assert lesson_view(state, LESSON).can_advance is False
    state = record_interaction(state, LESSON, S2, EVENT)
    assert state.lessons[LESSON_ID].steps[S2].status == "interacted"
    assert lesson_view(state, LESSON).next_step_id == EXAM
    state = advance_step(state, LESSON)
    progress = state.lessons[LESSON_ID]
    assert progress.status == "ready_for_exam"
    assert progress.active_step_id == EXAM
    assert progress.remediation_step_ids == () and progress.remediation_summary == ""
    assert all(step.status == "completed" for step in progress.steps.values())

    retake = grade_assessment(LESSON, _assessment(), _submit(**ALL_RIGHT))
    state = apply_assessment_result(state, LESSON, retake)
    progress = state.lessons[LESSON_ID]
    assert (progress.status, progress.mastered, progress.attempts) == ("passed", True, 2)
    assert (progress.best_score, progress.last_score) == (1.0, 1.0)


def test_remediation_visits_every_weak_step_in_lesson_order() -> None:
    questions = (
        _question("q1", "mcq", S3, correct_option_id="a"),
        _question("q2", "mcq", S1, correct_option_id="a"),
        _question("q3", "mcq", S3, correct_option_id="a"),
        _question("q4", "mcq", S2, correct_option_id="a"),
    )
    result = grade_assessment(LESSON, _assessment(*questions), _submit(q1="b", q2="b", q3="b", q4="a"))
    assert result.remediation_step_ids == (S1, S3)  # deduplicated, lesson order
    state = apply_assessment_result(_at_exam(), LESSON, result)
    assert remediate(state, LESSON).lessons[LESSON_ID].active_step_id == S1  # by default the first, in lesson order
    with pytest.raises(IllegalTransitionError):
        remediate(state, LESSON, S2)  # not flagged
    state = remediate(state, LESSON, S3)
    assert lesson_view(state, LESSON).next_step_id == S1
    state = _advance(state)
    assert state.lessons[LESSON_ID].active_step_id == S1
    assert state.lessons[LESSON_ID].status == "needs_remediation"
    state = _advance(state)
    assert state.lessons[LESSON_ID].status == "ready_for_exam"
    with pytest.raises(IllegalTransitionError):
        remediate(state, LESSON)


def test_a_review_step_reached_from_another_step_is_still_pending() -> None:
    state, _ = _failed_on_step_2()
    state = activate_step(state, LESSON, S1)
    assert lesson_view(state, LESSON).next_step_id == S2
    state = advance_step(state, LESSON)  # S1 was completed earlier
    assert state.lessons[LESSON_ID].active_step_id == S2
    assert state.lessons[LESSON_ID].status == "needs_remediation"
    with pytest.raises(IllegalTransitionError):
        remediate(state, LESSON, S1)  # completed again: nothing to review there


def test_retaking_without_review_can_pass() -> None:
    state, _ = _failed_on_step_2()
    state = apply_assessment_result(state, LESSON, grade_assessment(LESSON, _assessment(), _submit(**ALL_RIGHT)))
    progress = state.lessons[LESSON_ID]
    assert progress.status == "passed"
    assert all(step.status == "completed" for step in progress.steps.values())
    assert progress.remediation_step_ids == ()
    assert progress.remediation_summary == ""


def test_a_second_fail_flags_only_its_own_steps() -> None:
    state, first = _failed_on_step_2()  # flags S2
    second = grade_assessment(LESSON, _assessment(), _submit(q1="a", q2="c", q3=8.5, q4=5.0))  # S1 and S3 missed
    assert (second.passed, second.remediation_step_ids) == (False, (S1, S3))
    state = apply_assessment_result(state, LESSON, second)  # a retake without review is legal
    progress = state.lessons[LESSON_ID]
    assert [progress.steps[step].status for step in (S1, S2, S3)] == ["needs_review", "completed", "needs_review"]
    assert progress.remediation_step_ids == (S1, S3) == pending_review_step_ids(state, LESSON)
    assert progress.remediation_summary == second.remediation_summary != first.remediation_summary
    assert "Step 2:" not in progress.remediation_summary
    assert remediate(state, LESSON).lessons[LESSON_ID].active_step_id == S1
    with pytest.raises(IllegalTransitionError):
        remediate(state, LESSON, S2)  # the second test was right about step 2


def test_a_failed_retake_needs_remediation_but_never_revokes_mastery() -> None:
    passed = apply_assessment_result(_at_exam(), LESSON, grade_assessment(LESSON, _assessment(), _submit(**ALL_RIGHT)))
    failed = grade_assessment(LESSON, _assessment(), _submit(q1="b", q2="a", q3=9.5, q4=0.0))
    assert failed.passed is False and failed.remediation_step_ids == (S2,)
    state = apply_assessment_result(passed, LESSON, failed)
    progress = state.lessons[LESSON_ID]
    # SPEC 4.3 rule 4 applies to every fail; the mastery badge and the best score stay
    assert (progress.status, progress.mastered, progress.attempts) == ("needs_remediation", True, 2)
    assert (progress.best_score, progress.last_score) == (1.0, 0.5)
    assert progress.steps[S2].status == "needs_review"
    assert progress.steps[S1].status == progress.steps[S3].status == "completed"
    assert progress.remediation_step_ids == (S2,) and progress.remediation_summary == failed.remediation_summary
    assert lesson_view(state, LESSON).step_statuses[EXAM] == "needs_review"
    state = remediate(state, LESSON)  # the plan's "Review weak concept" works for a mastered lesson too
    assert state.lessons[LESSON_ID].active_step_id == S2
    state = advance_step(record_interaction(state, LESSON, S2, EVENT), LESSON)
    assert (state.lessons[LESSON_ID].status, state.lessons[LESSON_ID].mastered) == ("ready_for_exam", True)


def test_the_acceptance_chain_in_one_flow() -> None:
    """SPEC 8 M3, as one learner's run: start -> widget interaction -> advance -> exam unlock -> pass (>= 75%)
    -> fail (< 75%) + remediation -> retake pass."""
    state = start_lesson(LearnerCourseState(learner_id="ada"), LESSON)
    state = record_interaction(state, LESSON, S1, EVENT)
    assert lesson_view(state, LESSON).can_advance is True
    state = advance_step(state, LESSON)
    for _ in LESSON.steps[1:]:
        state = _advance(state)
    view = lesson_view(state, LESSON)
    assert (view.lesson_status, view.exam_unlocked, view.active_step_id) == ("ready_for_exam", True, EXAM)

    passed = grade_assessment(LESSON, _assessment(), _submit(q1="b", q2="c", q3=8.5, q4=5.0))
    assert (passed.score, passed.passed) == (0.75, True)
    state = apply_assessment_result(state, LESSON, passed)
    assert (state.lessons[LESSON_ID].status, state.lessons[LESSON_ID].mastered) == ("passed", True)

    failed = grade_assessment(LESSON, _assessment(), _submit(q1="a", q2="c", q3=8.5, q4=5.0))
    assert (failed.score, failed.passed, failed.remediation_step_ids) == (0.5, False, (S1, S3))
    state = apply_assessment_result(state, LESSON, failed)
    progress = state.lessons[LESSON_ID]
    assert (progress.status, progress.mastered, progress.best_score, progress.last_score) == (
        "needs_remediation",
        True,
        0.75,
        0.5,
    )
    assert [progress.steps[step].status for step in (S1, S2, S3)] == ["needs_review", "completed", "needs_review"]
    assert "Step 1: Discounting cash flows" in progress.remediation_summary
    assert "Step 3: Terminal value" in progress.remediation_summary

    state = remediate(state, LESSON)
    assert state.lessons[LESSON_ID].active_step_id == S1
    state = advance_step(record_interaction(state, LESSON, S1, EVENT), LESSON)
    assert state.lessons[LESSON_ID].active_step_id == S3  # the next step still to review
    state = _advance(state)
    view = lesson_view(state, LESSON)
    assert (view.lesson_status, view.active_step_id, view.step_statuses[EXAM]) == ("ready_for_exam", EXAM, "active")

    retake = grade_assessment(LESSON, _assessment(), _submit(**ALL_RIGHT))
    state = apply_assessment_result(state, LESSON, retake)
    progress = state.lessons[LESSON_ID]
    assert (progress.status, progress.mastered, progress.attempts) == ("passed", True, 3)
    assert (progress.best_score, progress.last_score, progress.remediation_step_ids) == (1.0, 1.0, ())
    assert all(step.status == "completed" for step in progress.steps.values())
    assert state.learner_id == "ada"


def test_rewalking_a_passed_lesson_keeps_it_passed() -> None:
    state = apply_assessment_result(_at_exam(), LESSON, grade_assessment(LESSON, _assessment(), _submit(**ALL_RIGHT)))
    state = activate_step(state, LESSON, S1)
    for _ in LESSON.steps:
        state = advance_step(state, LESSON)
    progress = state.lessons[LESSON_ID]
    assert (progress.status, progress.mastered, progress.active_step_id) == ("passed", True, EXAM)
    assert lesson_view(state, LESSON).step_statuses[EXAM] == "completed"


def test_apply_rebuilds_a_missing_summary_and_falls_back_to_every_step() -> None:
    result = AssessmentResult(
        assessment_id="asmt-1",
        lesson_id=LESSON_ID,
        score=0.25,
        passed=False,
        correct_count=1,
        total_count=4,
        pass_threshold=0.75,
        remediation_step_ids=("not-a-step",),
    )
    state = apply_assessment_result(_at_exam(), LESSON, result)
    progress = state.lessons[LESSON_ID]
    assert progress.remediation_step_ids == (S1, S2, S3)
    assert progress.remediation_summary.startswith("You answered 1 of 4 questions correctly (25%); 75% is needed")
    assert all(f"Step {order}:" in progress.remediation_summary for order in (1, 2, 3))


# --- grading -------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("expected", "submitted", "correct"),
    [
        (0.0, 0.01, True),  # the 0.01 absolute band around zero
        (0.0, -0.01, True),
        (0.0, 0.0101, False),
        (-50.0, -50.5, True),  # 1% of |-50|
        (-50.0, -49.5, True),
        (-50.0, -50.51, False),
        (8.5, 8.585, True),
        (8.5, 8.586, False),
        (10.3, 10.403, True),  # on the band up to float rounding
        (1000.0, 1010.0, True),
        (1000.0, 989.99, False),
    ],
)
def test_numeric_tolerance_edges(expected: float, submitted: float, correct: bool) -> None:
    question = _question("q1", "numeric", S1, expected_numeric=expected, tolerance_pct=1.0)
    result = grade_assessment(LESSON, _assessment(question), _submit(q1=submitted))
    assert result.question_results[0].correct is correct


@pytest.mark.parametrize("tolerance", [-5.0, math.nan, math.inf])
def test_an_unusable_tolerance_leaves_the_absolute_band(tolerance: float) -> None:
    question = _question("q1", "numeric", S1, expected_numeric=100.0, tolerance_pct=tolerance)
    assessment = _assessment(question)
    assert grade_assessment(LESSON, assessment, _submit(q1=100.01)).passed is True
    assert grade_assessment(LESSON, assessment, _submit(q1=100.02)).passed is False


def test_unanswered_unknown_and_repeated_answers() -> None:
    submission = AssessmentSubmission(
        assessment_id="asmt-1",
        lesson_id=LESSON_ID,
        answers=(
            AssessmentAnswer(question_id="q1", selected_option_id="b"),
            AssessmentAnswer(question_id="q1", selected_option_id="a"),  # a repeat: the first answer counts
            AssessmentAnswer(question_id="zz", selected_option_id="b"),  # no such question: ignored
            AssessmentAnswer(question_id="q2"),  # no option chosen
            AssessmentAnswer(question_id="q3", selected_option_id="a"),  # a numeric question needs a number
        ),
    )
    result = grade_assessment(LESSON, _assessment(), submission)
    assert [row.correct for row in result.question_results] == [True, False, False, False]
    assert (result.correct_count, result.total_count, result.score) == (1, 4, 0.25)
    assert result.question_results[3].selected_option_id is None and result.question_results[3].numeric_value is None
    assert result.remediation_step_ids == (S2, S3)


def test_questions_without_an_answer_key_are_never_right() -> None:
    questions = (
        _question("q1", "mcq", S1),  # no correct_option_id
        _question("q2", "numeric", S1),  # no expected_numeric
        _question("q3", "mcq", "elsewhere--s1", correct_option_id="a"),  # remediation step not in the lesson
        _question("q4", "mcq", S1),  # no correct_option_id, and left unanswered: no option is no key either
    )
    result = grade_assessment(LESSON, _assessment(*questions), _submit(q1="a", q2=1.0, q3="b"))
    assert result.correct_count == 0
    assert result.question_results[3].correct is False and result.question_results[3].selected_option_id is None
    assert result.question_results[2].remediation_step_id is None
    assert result.remediation_step_ids == (S1,)


def test_an_empty_test_fails_and_reviews_every_step() -> None:
    empty = GeneratedAssessment(lesson_id=LESSON_ID, title="Empty", pass_threshold=0.75, questions=[])
    result = grade_assessment(LESSON, empty, _submit())
    assert (result.score, result.passed, result.total_count) == (0.0, False, 0)
    assert result.remediation_step_ids == (S1, S2, S3)
    assert result.assessment_id == "asmt-1"  # an unnumbered test takes the submission's id


@pytest.mark.parametrize("threshold", [0.0, 1.5, -1.0, math.nan])
def test_an_invalid_test_threshold_falls_back_to_the_lessons(threshold: float) -> None:
    result = grade_assessment(LESSON, _assessment(threshold=threshold), _submit(**ALL_RIGHT))
    assert result.pass_threshold == 0.75 and result.passed is True


def test_the_tests_own_threshold_is_used() -> None:
    result = grade_assessment(LESSON, _assessment(threshold=1.0), _submit(q1="b", q2="c", q3=8.5, q4=3.0))
    assert (result.score, result.pass_threshold, result.passed) == (0.75, 1.0, False)


def test_grading_rejects_another_lessons_test_or_answers() -> None:
    other = _assessment().model_copy(update={"lesson_id": "other-lesson"})
    with pytest.raises(AssessmentMismatchError):
        grade_assessment(LESSON, other, _submit(**ALL_RIGHT))
    wrong_lesson = _submit(**ALL_RIGHT).model_copy(update={"lesson_id": "other-lesson"})
    with pytest.raises(AssessmentMismatchError):
        grade_assessment(LESSON, _assessment(), wrong_lesson)
    wrong_test = _submit(**ALL_RIGHT).model_copy(update={"assessment_id": "asmt-2"})
    with pytest.raises(AssessmentMismatchError):
        grade_assessment(LESSON, _assessment(), wrong_test)


def test_remediation_summary_reads_as_a_plan() -> None:
    summary = remediation_summary(LESSON, [S3, S1], correct=2, total=5, threshold=0.75, topics={S3: ["Growth"]})
    lines = summary.splitlines()
    assert lines[0] == (
        "You answered 2 of 5 questions correctly (40%); 75% is needed to pass. "
        "Review these concepts, then retake the Mastery Test:"
    )
    assert lines[1] == (
        "Step 1: Discounting cash flows — Try it again: Move the slider for discounting cash flows and watch the value."
    )
    assert lines[2] == (
        "Step 3: Terminal value (missed: Growth) — Try it again: Move the slider for terminal value and watch the value."
    )
    assert "Goal:" not in summary
    assert all(step.learning_objective not in summary for step in LESSON.steps)

    hidden = remediation_summary(LESSON, [S1], correct=1, total=4, threshold=0.75, hidden_experiments={S1})
    assert hidden.splitlines()[1] == f"Step 1: Discounting cash flows — {EXPLORE_AGAIN}"
    assert not EXPLORE_AGAIN.startswith("Then ")


# --- illegal transitions -----------------------------------------------------------------------------------------


def test_transitions_on_a_lesson_not_started_are_illegal() -> None:
    fresh = LearnerCourseState()
    for transition in (
        lambda: activate_step(fresh, LESSON, S1),
        lambda: record_interaction(fresh, LESSON, S1, EVENT),
        lambda: advance_step(fresh, LESSON),
        lambda: remediate(fresh, LESSON),
    ):
        with pytest.raises(IllegalTransitionError):
            transition()


def test_locked_steps_and_the_locked_exam_are_illegal() -> None:
    state = start_lesson(LearnerCourseState(), LESSON)
    with pytest.raises(IllegalTransitionError, match="locked"):
        activate_step(state, LESSON, S2)
    with pytest.raises(IllegalTransitionError, match="locked"):
        record_interaction(state, LESSON, S3, EVENT)
    with pytest.raises(IllegalTransitionError, match="mastery test"):
        activate_step(state, LESSON, EXAM)
    with pytest.raises(IllegalTransitionError, match="no widget"):
        record_interaction(state, LESSON, EXAM, EVENT)
    result = grade_assessment(LESSON, _assessment(), _submit(**ALL_RIGHT))
    with pytest.raises(IllegalTransitionError, match="mastery test"):
        apply_assessment_result(state, LESSON, result)
    with pytest.raises(IllegalTransitionError, match="nothing to remediate"):
        remediate(state, LESSON)


def test_advancing_from_the_exam_is_illegal() -> None:
    with pytest.raises(IllegalTransitionError, match="no concept step"):
        advance_step(_at_exam(), LESSON)


def test_unknown_steps_are_a_value_error() -> None:
    state = start_lesson(LearnerCourseState(), LESSON)
    for transition in (
        lambda: activate_step(state, LESSON, "nope"),
        lambda: record_interaction(state, LESSON, f"{LESSON_ID}--s9", EVENT),
        lambda: remediate(state, LESSON, "nope"),
    ):
        with pytest.raises(UnknownStepError) as caught:
            transition()
        assert isinstance(caught.value, ValueError) and isinstance(caught.value, LessonStateError)
        assert not isinstance(caught.value, KeyError)


def test_a_result_for_another_lesson_is_rejected() -> None:
    result = grade_assessment(LESSON, _assessment(), _submit(**ALL_RIGHT)).model_copy(update={"lesson_id": "x"})
    with pytest.raises(AssessmentMismatchError):
        apply_assessment_result(_at_exam(), LESSON, result)


# --- state shape -------------------------------------------------------------------------------------------------


def test_learner_state_round_trips_through_json() -> None:
    state, _ = _failed_on_step_2()
    payload = json.loads(json.dumps(state.model_dump(mode="json")))
    assert LearnerCourseState.model_validate(payload) == state
    assert LearnerCourseState.model_validate_json(state.model_dump_json()) == state
    payload["future_field"] = {"anything": 1}
    payload["lessons"][LESSON_ID]["steps"][S1]["new_flag"] = True
    assert LearnerCourseState.model_validate(payload) == state  # unknown keys are dropped, progress kept


def test_lesson_progress_normalizes_a_stale_state() -> None:
    stale = LearnerCourseState(
        lessons={
            LESSON_ID: LessonProgress(
                lesson_id=LESSON_ID,
                status="in_progress",
                active_step_id=EXAM,  # the exam is not unlocked
                steps={"gone--s1": StepProgress(status="completed"), S1: StepProgress(status="active")},
                remediation_step_ids=("gone--s1",),
            )
        }
    )
    progress = lesson_progress(stale, LESSON)
    assert list(progress.steps) == [S1, S2, S3]
    assert progress.steps[S2].status == "locked"
    assert progress.active_step_id is None
    assert progress.remediation_step_ids == ()
    view = lesson_view(stale, LESSON)
    assert (view.active_step_id, view.next_step_id, view.can_advance) == (None, S1, False)
    with pytest.raises(IllegalTransitionError):
        advance_step(stale, LESSON)
    assert activate_step(stale, LESSON, S1).lessons[LESSON_ID].active_step_id == S1


def test_a_lesson_entry_without_its_lesson_id_takes_its_key() -> None:
    # What a migration of older progress may write: only a status and the mastery badge.
    migrated = {"lessons": {LESSON_ID: {"status": "passed", "mastered": True}}}
    for state in (
        LearnerCourseState.model_validate(migrated),
        LearnerCourseState.model_validate_json(json.dumps(migrated)),
    ):
        assert state.lessons[LESSON_ID] == LessonProgress(lesson_id=LESSON_ID, status="passed", mastered=True)
        view = lesson_view(state, LESSON)
        assert view.lesson_status == "passed" and view.exam_unlocked is True
        assert view.step_statuses == {S1: "completed", S2: "completed", S3: "completed", EXAM: "completed"}
    with pytest.raises(ValidationError, match="holds the progress"):
        LearnerCourseState.model_validate({"lessons": {LESSON_ID: {"lesson_id": "another-lesson"}}})


def _partial(**progress: object) -> LearnerCourseState:
    """A client's state for the lesson that holds only some fields (no per-step progress unless given)."""
    return LearnerCourseState.model_validate({"lessons": {LESSON_ID: {"lesson_id": LESSON_ID, **progress}}})


def test_a_started_lesson_without_step_progress_can_go_on() -> None:
    state = _partial(status="in_progress")
    view = lesson_view(state, LESSON)
    assert view.step_statuses == {S1: "active", S2: "locked", S3: "locked", EXAM: "locked"}
    assert start_lesson(state, LESSON).lessons[LESSON_ID].steps[S1].status == "active"
    state = activate_step(state, LESSON, S1)
    state = advance_step(record_interaction(state, LESSON, S1, EVENT), LESSON)
    assert state.lessons[LESSON_ID].active_step_id == S2
    focused = _partial(status="in_progress", active_step_id=S1)
    assert _advance(focused).lessons[LESSON_ID].active_step_id == S2


def test_a_focus_on_a_locked_step_is_dropped() -> None:
    state = _partial(status="in_progress", active_step_id=S3, steps={S1: {"status": "active"}})
    assert lesson_progress(state, LESSON).active_step_id is None
    with pytest.raises(IllegalTransitionError, match="no concept step"):
        advance_step(state, LESSON)  # never completes the locked S3


@pytest.mark.parametrize("status", ["passed", "ready_for_exam"])
def test_a_lesson_past_its_steps_without_step_progress_reopens(status: str) -> None:
    state = _partial(status=status, mastered=status == "passed", best_score=1.0)
    progress = lesson_progress(state, LESSON)
    assert progress.exam_unlocked is True
    assert all(step.status == "completed" for step in progress.steps.values())
    assert activate_step(state, LESSON, S1).lessons[LESSON_ID].active_step_id == S1
    assert activate_step(state, LESSON, EXAM).lessons[LESSON_ID].active_step_id == EXAM
    expected_exam = "completed" if status == "passed" else "active"
    assert lesson_view(state, LESSON).step_statuses[EXAM] == expected_exam


def test_a_lesson_needing_remediation_without_step_progress_can_be_reviewed() -> None:
    state = _partial(status="needs_remediation", remediation_step_ids=[S2])
    progress = lesson_progress(state, LESSON)
    assert [progress.steps[step].status for step in (S1, S2, S3)] == ["completed", "needs_review", "completed"]
    state = remediate(state, LESSON)
    assert state.lessons[LESSON_ID].active_step_id == S2
    assert _advance(state).lessons[LESSON_ID].status == "ready_for_exam"


def test_a_lesson_not_started_has_its_exam_locked() -> None:
    state = _partial(
        status="not_started",
        exam_unlocked=True,
        active_step_id=S2,
        remediation_step_ids=[S2],
        remediation_summary="stale",
    )
    view = lesson_view(state, LESSON)
    assert (view.exam_unlocked, view.active_step_id, view.step_statuses[EXAM]) == (False, None, "locked")
    progress = start_lesson(state, LESSON).lessons[LESSON_ID]
    assert (progress.exam_unlocked, progress.active_step_id, progress.remediation_step_ids) == (False, S1, ())
    assert progress.remediation_summary == ""
    assert [progress.steps[step].status for step in (S1, S2, S3)] == ["active", "locked", "locked"]


def test_view_of_a_lesson_not_started() -> None:
    view = lesson_view(LearnerCourseState(), LESSON)
    assert view.lesson_status == "not_started"
    assert view.active_step_id is None and view.next_step_id == S1
    assert set(view.step_statuses.values()) == {"locked"}
    assert view.guided_experiment is None and view.key_takeaway is None


def test_other_lessons_are_left_alone() -> None:
    other = LessonProgress(lesson_id="val-02-growth", status="passed", mastered=True, best_score=1.0)
    state = LearnerCourseState(lessons={other.lesson_id: other})
    state = start_lesson(state, LESSON)
    assert state.lessons[other.lesson_id] == other
    assert list(state.lessons) == [other.lesson_id, LESSON_ID]


def test_remediate_needs_a_step_still_to_review() -> None:
    progress = lesson_progress(_at_exam(), LESSON).model_copy(update={"status": "needs_remediation"})
    state = LearnerCourseState(lessons={LESSON_ID: progress})  # flagged nothing: a hand-edited state
    with pytest.raises(IllegalTransitionError, match="every flagged step"):
        remediate(state, LESSON)


def test_a_non_finite_expected_number_is_never_matched() -> None:
    question = _question("q1", "numeric", S1, expected_numeric=math.inf)
    assert grade_assessment(LESSON, _assessment(question), _submit(q1=1e308)).correct_count == 0


# --- the models behind the state -----------------------------------------------------------------------------


def _lesson_data(lesson_id: str = LESSON_ID, order: int = 1, course_slug: str = "valuation") -> dict:
    data = LESSON.model_dump()
    data.update(id=lesson_id, order=order, course_slug=course_slug)
    for step in data["steps"]:
        step["id"] = f"{lesson_id}--s{step['order']}"
    data["assessment"]["step_id"] = f"{lesson_id}--exam"
    return data


@pytest.mark.parametrize(
    ("change", "message"),
    [
        ({"id": "Bad_Id"}, "lowercase slug"),
        ({"course_slug": "no-such-course"}, "not one of the seven courses"),
        ({"course_slug": "valuation-online"}, "not one of the seven courses"),  # a corpus module, not a course
        ({"prerequisites": (LESSON_ID,)}, "own prerequisite"),
        ({"assessment": {"step_id": "x--exam", "title": "T", "question_count": 4}}, "assessment step_id"),
        ({"assessment": {"step_id": EXAM, "title": "T", "question_count": 3}}, "4 or 5"),
    ],
)
def test_lesson_spec_rejects_a_broken_lesson(change: dict, message: str) -> None:
    data = _lesson_data()
    data.update(change)
    with pytest.raises(ValidationError, match=message):
        LessonSpec.model_validate(data)


def test_lesson_spec_checks_its_steps() -> None:
    data = _lesson_data()
    data["steps"] = list(reversed(data["steps"]))
    with pytest.raises(ValidationError, match="step orders"):
        LessonSpec.model_validate(data)
    data = _lesson_data()
    data["steps"][1]["id"] = "elsewhere--s2"
    with pytest.raises(ValidationError, match="id must be"):
        LessonSpec.model_validate(data)
    data = _lesson_data()
    data["steps"][0].update(target_widget="ValuationCalculator", calculator_preset=None)
    with pytest.raises(ValidationError, match="needs a calculator_preset"):
        LessonSpec.model_validate(data)
    data = _lesson_data()
    data["steps"][0].update(calculator_preset="wacc")  # a FormulaBreakdownCard step
    with pytest.raises(ValidationError, match="only for ValuationCalculator"):
        LessonSpec.model_validate(data)
    assert LESSON.step(S2).title == "The cost of capital"
    with pytest.raises(KeyError):
        LESSON.step(EXAM)


VALUATION_MODULES = ("valuation-online", "valuation-mba-2025", "valuation-ug-2025", "standalone-videos")


def _course(**change: object) -> dict:
    lessons = [LessonSpec.model_validate(_lesson_data(f"val-0{n}-topic", n)) for n in (1, 2, 3, 4, 5)]
    data: dict = {
        "slug": "valuation",
        "code": "VAL",
        "order": 5,
        "prerequisite_course_slug": "corporate-finance",
        "corpus_modules": VALUATION_MODULES,
        "title": "Valuation",
        "short_title": "Valuation",
        "track_id": "valuation-investing",
        "tagline": "Value anything.",
        "outcome": "You can value a business.",
        "level": "Core",
        "estimated_hours": "6-8 hours",
        "lessons": lessons,
    }
    data.update(change)
    return data


def test_course_spec_holds_five_to_eight_ordered_lessons_of_its_own() -> None:
    course = CourseSpec.model_validate(_course())
    assert course.lesson_ids == tuple(f"val-0{n}-topic" for n in (1, 2, 3, 4, 5))
    assert course.lesson("val-03-topic").order == 3
    assert (course.order, course.prerequisite_course_slug, course.corpus_modules) == (
        5,
        "corporate-finance",
        VALUATION_MODULES,
    )
    with pytest.raises(KeyError):
        course.lesson("nope")
    lessons = _course()["lessons"]
    eight = [*lessons, *(LessonSpec.model_validate(_lesson_data(f"val-0{n}-topic", n)) for n in (6, 7, 8))]
    assert len(CourseSpec.model_validate(_course(lessons=eight)).lessons) == 8
    other = LessonSpec.model_validate(_lesson_data("acct-05-topic", 5, course_slug="accounting"))
    duplicate = LessonSpec.model_validate(_lesson_data("val-01-topic", 5))
    thirteen = [
        *eight,
        *(LessonSpec.model_validate(_lesson_data(f"val-{n:02d}-topic", n)) for n in (9, 10, 11, 12)),
        LessonSpec.model_validate(_lesson_data("val-13-topic", 12)),
    ]
    for change, message in (
        ({"slug": "no-such-course"}, "not one of the seven courses"),
        ({"slug": "valuation-online"}, "not one of the seven courses"),  # a corpus module, not a course
        ({"lessons": lessons[:4]}, "needs 5 to 12 lessons, got 4"),
        ({"lessons": thirteen}, "needs 5 to 12 lessons, got 13"),
        ({"lessons": [lessons[1], lessons[0], *lessons[2:]]}, "lesson orders"),
        ({"lessons": [*lessons[:4], other]}, "belong to another course"),
        ({"lessons": [*lessons[:4], duplicate]}, "lesson ids repeat"),
        ({"order": 0}, "greater than or equal to 1"),
        ({"order": 8}, "less than or equal to 7"),
        ({"prerequisite_course_slug": "valuation"}, "cannot be its own prerequisite"),
        ({"corpus_modules": ()}, "at least 1 item"),
        ({"corpus_modules": ("valuation-online", "nope")}, r"corpus modules \['nope'\] are not MODULE_MAP modules"),
        ({"corpus_modules": ("valuation-online",)}, "corpus_modules must be the modules COURSE_CORPUS_MODULES unifies"),
    ):
        with pytest.raises(ValidationError, match=message):
            CourseSpec.model_validate(_course(**change))


def test_course_track_spec_names_known_courses_once() -> None:
    track = CourseTrackSpec(
        id="foundations", code="F", label="Foundations", description="Start here.", course_slugs=("accounting",)
    )
    assert track.course_slugs == ("accounting",)
    with pytest.raises(ValidationError, match="not among the seven courses"):
        CourseTrackSpec(id="foundations", code="F", label="F", description="D", course_slugs=("nope",))
    with pytest.raises(ValidationError, match="repeat"):
        CourseTrackSpec(id="foundations", code="F", label="F", description="D", course_slugs=("accounting",) * 2)


def test_post_class_items_validate_their_options() -> None:
    options = (PostClassOption(id="a", text="Yes"), PostClassOption(id="b", text="No"))
    item = dict(id="x:1:1", course_slug="statistics", session="1", number=1, prompt="Q?", source_chunk_id="c#0")
    assert PostClassQuestionItem(**item, options=options, correct_option_id="b").correct_option_id == "b"
    with pytest.raises(ValidationError, match="one lowercase letter"):
        PostClassOption(id="A", text="Yes")
    with pytest.raises(ValidationError, match="not a course module"):
        PostClassQuestionItem(**{**item, "course_slug": "nope"})
    with pytest.raises(ValidationError, match="repeat"):
        PostClassQuestionItem(**item, options=(options[0], options[0]))
    with pytest.raises(ValidationError, match="not one of its options"):
        PostClassQuestionItem(**item, options=options, correct_option_id="c")


def test_learner_state_validates_its_keys_and_learner_id() -> None:
    assert LearnerCourseState(learner_id="  ada ").learner_id == "ada"
    with pytest.raises(ValidationError):
        LearnerCourseState(learner_id="x" * 129)
    with pytest.raises(ValidationError, match="holds the progress"):
        LearnerCourseState(lessons={"a": LessonProgress(lesson_id="b")})
    with pytest.raises(ValidationError):
        LessonProgress(lesson_id="a", best_score=math.nan)


def test_merge_progress_keeps_what_only_the_stored_state_knows():
    from ragbot.course.state import merge_progress

    mastered = LessonProgress(lesson_id="x", status="passed", mastered=True, best_score=1.0, attempts=1)
    stale = LessonProgress(lesson_id="x", status="in_progress")
    current = LessonProgress(lesson_id="y", status="in_progress")
    elsewhere = LessonProgress(lesson_id="z", status="in_progress")
    stored = LearnerCourseState(lessons={"x": mastered, "z": elsewhere})
    incoming = LearnerCourseState(lessons={"x": stale, "y": current}, last_lesson_id="y", unlock_all_mode=True)

    merged = merge_progress(stored, incoming)

    assert merged.lessons == {"x": mastered, "y": current, "z": elsewhere}  # a mastery is never erased
    assert (merged.last_lesson_id, merged.unlock_all_mode) == ("y", True)  # everything else is the incoming state's
    assert merge_progress(incoming, incoming) is incoming
    assert merge_progress(LearnerCourseState(lessons={"x": stale}), stored).lessons["x"] == mastered


def test_merge_progress_keeps_completion_and_best_score_but_uses_newest_grade():
    from ragbot.course.state import merge_progress

    submitted_at = datetime(2026, 12, 12, tzinfo=UTC)
    stored = LearnerCourseState(
        lessons={
            "test": LessonProgress(
                lesson_id="test",
                status="passed",
                exam_unlocked=True,
                mastered=True,
                attempts=3,
                best_score=1,
                last_score=0.75,
                last_attempt_at=submitted_at,
            )
        }
    )
    stale = LessonProgress(
        lesson_id="test",
        status="not_started",
        attempts=1,
        best_score=0.5,
        last_score=0.25,
        last_attempt_at=submitted_at - timedelta(days=1),
    )
    incoming = LearnerCourseState(lessons={"test": stale})
    assert merge_progress(stored, incoming) == stored
    assert merge_progress(stored, LearnerCourseState()) == stored

    newest = stale.model_copy(
        update={
            "last_attempt_at": submitted_at + timedelta(days=1),
            "status": "needs_remediation",
            "attempts": 4,
        }
    )
    combined = merge_progress(stored, incoming.model_copy(update={"lessons": {"test": newest}})).lessons["test"]
    assert combined.started and combined.finished and combined.mastered
    assert (combined.attempts, combined.best_score, combined.last_score, combined.last_attempt_at) == (
        4,
        1,
        0.25,
        newest.last_attempt_at,
    )


def test_warmup_submit_weak_concept_ids_and_course_scoping() -> None:
    from ragbot.course.catalog import find_lesson
    from ragbot.course.spaced_review import select_warmup_questions

    acc2 = find_lesson("acc-02-cash-vs-profit")
    fin5 = find_lesson("fin-05-equity-and-option-basics")
    assert acc2 is not None and fin5 is not None

    s_acc = start_lesson(LearnerCourseState(), acc2)
    assert len(select_warmup_questions(s_acc, acc2, count=2)) == 2
    assert lesson_view(s_acc, acc2).warmup_pending is True

    s_fin = start_lesson(LearnerCourseState(), fin5)
    fin_questions = select_warmup_questions(s_fin, fin5, count=2)
    assert len(fin_questions) == 2
    assert all(item["conceptId"].startswith("fin-") for item in fin_questions)
    assert lesson_view(s_fin, fin5).warmup_pending is True

    ev = WidgetInteractionEvent(
        widget_name="PredictCheckCard",
        interaction_type="warmup_submit",
        summary="Completed warm-up",
        inputs={"answered_count": 2, "weak_concept_ids": "acc-01-financial-statements-overview--s2"},
        outputs={"score": 0.5, "passed": 1},
    )
    after = record_interaction(s_acc, acc2, acc2.step_ids[0], ev)
    assert after.lessons[acc2.id].warmup_completed is True
    assert "acc-01-financial-statements-overview--s2" in after.weak_concepts
    assert after.weak_concepts["acc-01-financial-statements-overview--s2"].times_missed == 1


def test_acc03_bridge_validated_check_and_reveal_unlock() -> None:
    from ragbot.course.catalog import find_lesson
    from ragbot.course.state import activate_step

    lesson = find_lesson("acc-03-income-statement")
    assert lesson is not None
    step_id = "acc-03-income-statement--s4"
    state = start_lesson(LearnerCourseState(), lesson)
    for prev_id in lesson.step_ids[:3]:
        prog = state.lessons[lesson.id]
        steps = {**prog.steps, prev_id: prog.steps[prev_id].model_copy(update={"status": "completed", "visited": True})}
        state = state.model_copy(
            update={"lessons": {**state.lessons, lesson.id: prog.model_copy(update={"steps": steps})}}
        )
    prog = state.lessons[lesson.id]
    steps = {**prog.steps, step_id: prog.steps[step_id].model_copy(update={"status": "active", "visited": True})}
    state = state.model_copy(update={"lessons": {**state.lessons, lesson.id: prog.model_copy(update={"steps": steps})}})
    state = activate_step(state, lesson, step_id)

    # Unvalidated passive bridge click keeps Continue locked
    passive = WidgetInteractionEvent(
        widget_name="FinancialStatementBridge",
        interaction_type="bridge_stage_click",
        summary="Inspected bar",
        inputs={"stepId": "cogs", "stepLabel": "Cost of Goods Sold"},
        outputs={"amount": -45},
    )
    assert lesson_view(record_interaction(state, lesson, step_id, passive), lesson).can_advance is False

    # Validated wrong click keeps Continue locked
    wrong = WidgetInteractionEvent(
        widget_name="FinancialStatementBridge",
        interaction_type="bridge_stage_click",
        summary="Clicked COGS",
        inputs={"stepId": "cogs", "targetStepId": "fin_tax"},
        outputs={"is_correct": 0},
    )
    assert lesson_view(record_interaction(state, lesson, step_id, wrong), lesson).can_advance is False

    # Validated target click unlocks Continue
    right = WidgetInteractionEvent(
        widget_name="FinancialStatementBridge",
        interaction_type="bridge_stage_click",
        summary="Clicked Financing Expense & Taxes",
        inputs={"stepId": "fin_tax", "targetStepId": "fin_tax"},
        outputs={"is_correct": 1},
    )
    assert lesson_view(record_interaction(state, lesson, step_id, right), lesson).can_advance is True

    # Reveal answer unlocks Continue and tracks weak concept
    reveal = WidgetInteractionEvent(
        widget_name="FinancialStatementBridge",
        interaction_type="reveal_answer",
        summary="Revealed target bridge step",
        inputs={"concept_id": "fin_tax", "targetStepId": "fin_tax"},
        outputs={"revealed": 1},
    )
    revealed_state = record_interaction(state, lesson, step_id, reveal)
    assert lesson_view(revealed_state, lesson).can_advance is True
    assert step_id in revealed_state.weak_concepts
