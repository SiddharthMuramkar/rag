"""Reviewed training and assessment cases follow the existing lesson graph."""

from ragbot.ai.schemas import AssessmentQuestion, GeneratedAssessment
from ragbot.course.assessment_bank import apply_guided_assessment_case
from ragbot.course.assessment_cases import ASSESSED_CASES
from ragbot.course.catalog import COURSES, LESSONS
from ragbot.course.guided_cases import clinic_invoice_snapshot, guided_case_for
from ragbot.course.models import LearnerCourseState, PostClassQuestionItem
from ragbot.course.spaced_review import select_warmup_questions


def test_each_lesson_has_a_reviewed_practice_and_unfamiliar_transfer() -> None:
    prior_steps: set[str] = set()
    for lesson in LESSONS.values():
        anchors = 0
        for step in lesson.steps:
            case = guided_case_for(step.id)
            if case is not None:
                anchors += 1
                assert case.prerequisite_step_id in prior_steps or case.prerequisite_step_id == ""
                assert step.everyday_hook and step.introduces_terms
                assert case.practice.prompt != case.transfer.prompt
                for question in (case.practice, case.transfer):
                    assert len(set(question.options)) == 3
                    assert 0 <= question.correct_index < 3
            prior_steps.add(step.id)
        assert anchors == 1, lesson.id


def test_clinic_case_reconciles_each_outcome() -> None:
    unpaid, paid = clinic_invoice_snapshot(False), clinic_invoice_snapshot(True)
    assert unpaid.profit == paid.profit == 18_000
    assert unpaid.assets == paid.assets == unpaid.equity == paid.equity == 118_000
    assert (unpaid.receivables, paid.receivables) == (20_000, 0)
    assert (unpaid.operating_cash_flow, paid.operating_cash_flow) == (-2_000, 18_000)
    assert unpaid.investing_cash_flow == paid.investing_cash_flow == -15_000
    assert (unpaid.closing_cash, paid.closing_cash) == (83_000, 103_000)


def test_scored_case_retakes_leave_numeric_and_postclass_questions_intact() -> None:
    assert set(ASSESSED_CASES) == {lesson.id for lesson in LESSONS.values() if lesson.course_slug != "accounting"}
    for lesson_id, forms in ASSESSED_CASES.items():
        lesson = LESSONS[lesson_id]
        step = next(step for step in lesson.steps if guided_case_for(step.id) is not None)
        case = guided_case_for(step.id)
        assert case is not None
        numeric = AssessmentQuestion(
            id="numeric",
            kind="numeric",
            prompt="Compute using the lesson inputs.",
            topic_label="Calculation",
            difficulty="applied",
            expected_numeric=10,
            hint="Use the lesson formula.",
            explanation="Computed by the grading engine.",
            remediation_step_id=step.id,
            source_chunk_id="course-source",
        )
        ordinary = numeric.model_copy(update={"id": "ordinary", "kind": "mcq"})
        postclass = ordinary.model_copy(update={"id": "original", "source_chunk_id": "archive-question"})
        generated = GeneratedAssessment(
            lesson_id=lesson_id, title="Mastery", pass_threshold=0.75, questions=[ordinary, numeric, postclass]
        )
        archive = (PostClassQuestionItem.model_construct(source_chunk_id="archive-question"),)
        first = apply_guided_assessment_case(lesson, generated, postclass_items=archive)
        retake = apply_guided_assessment_case(
            lesson, generated, seen_question_ids=[first.questions[0].id], postclass_items=archive
        )
        second_replacement = apply_guided_assessment_case(
            lesson, generated, seen_question_ids=[retake.questions[0].id], postclass_items=archive
        )
        assert first.questions[1:] == retake.questions[1:] == [numeric, postclass]
        assert first.questions[0].id != retake.questions[0].id
        assert second_replacement.questions[0].id != retake.questions[0].id
        assert second_replacement.questions[0].prompt != retake.questions[0].prompt
        assert [first.questions[0].prompt, retake.questions[0].prompt] == [form.prompt for form in forms]
        assert len({case.practice.prompt, case.transfer.prompt, *(form.prompt for form in forms)}) == 4
        for assessment, form in zip((first, retake), forms, strict=True):
            question = assessment.questions[0]
            assert question.correct_option_id == question.options[form.correct_index].id
            assert question.source_chunk_id == "course-source"


def test_warmup_reuses_prior_skills_for_all_seven_courses() -> None:
    state = LearnerCourseState()
    for course in COURSES:
        previous = set(course.lessons[0].step_ids)
        for lesson in course.lessons[1:]:
            questions = select_warmup_questions(state, lesson)
            assert questions, lesson.id
            assert all(question["conceptId"] in previous for question in questions)
            previous.update(lesson.step_ids)
