"""Grades a lesson's own test, remembers what it showed, and explains every question. No model is involved."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime

from assessment.lesson_questions import picks_of
from assessment.views import AssessmentResultView, QuestionResultView
from assessment.whats_next import lab_after, next_open_lesson
from core.domain import (
    Assessment,
    Attempt,
    ConceptBreakdown,
    ConceptId,
    ItemGrade,
    ItemId,
    MultipleChoiceItem,
    SlugId,
)
from core.domain.steps import StepLesson
from core.lessons import LessonLibrary
from core.loader import CurriculumCatalog
from persistence.assessment_repo import AssessmentRepository
from persistence.db import Connection
from persistence.lab_repo import LabRepository
from persistence.lessons import has_read_to_the_end
from persistence.mastery_repo import MasteryRepository
from persistence.misconception_repo import MisconceptionRepository
from persistence.progression import get_unlock_all, list_completed_session_ids, record_session_completion

Picks = Mapping[ItemId, SlugId]

#: How much of a test has to be right for it to have gone well.
PASS_THRESHOLD_FRACTION: tuple[int, int] = (2, 3)


def meets_pass_threshold(right: int, asked: int) -> bool:
    """Whether two thirds or more were right, worked out in whole numbers."""
    share, out_of = PASS_THRESHOLD_FRACTION
    return asked > 0 and right * out_of >= asked * share


def _reply_to(question: MultipleChoiceItem, picked: SlugId | None) -> str | None:
    """What the lesson says about one answer. The author wrote one reply for each."""
    if picked == question.correct_option_id:
        return question.explanation
    return next((wrong.misconception for wrong in question.distractors if wrong.option_id == picked), None)


def _grade(question: MultipleChoiceItem, picked: SlugId | None) -> ItemGrade:
    return ItemGrade(
        item_id=question.item_id,
        concept_ids=list(question.concept_ids),
        correct=picked == question.correct_option_id,
        justification=_reply_to(question, picked) or "This question was left unanswered.",
    )


@dataclass(frozen=True)
class IdeaOutcome:
    """How the questions about one idea went. A question left blank is neither right nor missed."""

    concept_id: ConceptId
    asked: int
    right: list[ItemId]
    missed: dict[ItemId, str]  # each with what the lesson says about the answer that was picked

    @property
    def understood(self) -> bool:
        return meets_pass_threshold(len(self.right), self.asked)


def outcomes_by_idea(questions: Sequence[MultipleChoiceItem], picks: Picks) -> list[IdeaOutcome]:
    """Group the questions by the idea they are about, in the order the ideas first came up."""
    grouped: dict[ConceptId, list[MultipleChoiceItem]] = {}
    for question in questions:
        grouped.setdefault(question.concept_ids[0], []).append(question)
    return [
        IdeaOutcome(
            concept_id=concept_id,
            asked=len(asked),
            right=[q.item_id for q in asked if picks.get(q.item_id) == q.correct_option_id],
            missed={
                q.item_id: _reply_to(q, picks[q.item_id]) or q.prompt
                for q in asked
                if q.item_id in picks and picks[q.item_id] != q.correct_option_id
            },
        )
        for concept_id, asked in grouped.items()
    ]


def explain(lesson: StepLesson, questions: Sequence[MultipleChoiceItem], picks: Picks) -> list[QuestionResultView]:
    """Every question again, in the order it was asked, with both replies and the step that teaches it."""
    explained: list[QuestionResultView] = []
    for question in questions:
        step = lesson.steps[question.step - 1]
        picked = picks.get(question.item_id)
        explained.append(
            QuestionResultView(
                item_id=question.item_id,
                prompt=question.prompt,
                answers=list(question.options),
                picked_option_id=picked,
                right_option_id=question.correct_option_id,
                correct=picked == question.correct_option_id,
                reply_to_pick=_reply_to(question, picked),
                reply_to_right=question.explanation,
                his_own=question.his_own,
                session_id=lesson.session_id,
                step=step.step,
                step_title=step.title,
                step_goal=step.goal,
            )
        )
    return explained


class LessonTestResults:
    """Hands in a test and reads its result back."""

    def __init__(
        self,
        *,
        catalog: CurriculumCatalog,
        lessons: LessonLibrary,
        repo: AssessmentRepository,
        mastery_repo: MasteryRepository,
    ) -> None:
        self._catalog = catalog
        self._lessons = lessons
        self._repo = repo
        self._mastery = mastery_repo
        self._misconceptions = MisconceptionRepository(repo.db)

    def hand_in(self, assessment: Assessment, attempt: Attempt, *, now: datetime) -> bool:
        """Grade and close an open attempt. False when another tab saved an answer or handed it in first."""
        questions = assessment.items
        picks = picks_of(questions, attempt.responses)
        grades = [_grade(question, picks.get(question.item_id)) for question in questions]
        passed = meets_pass_threshold(sum(grade.correct for grade in grades), len(grades))
        ideas = [i for i in outcomes_by_idea(questions, picks) if i.concept_id in self._catalog.concept_graph]
        # Any result then finishes a lesson somebody has read, so a test they chose to take never keeps the next closed.
        read_to_the_end = has_read_to_the_end(self._repo.db, user_id=attempt.user_id, session_id=attempt.session_id)

        def also_record(conn: Connection) -> None:
            for idea in ideas:
                self._remember(conn, attempt, idea, passed=passed, now=now)
            if read_to_the_end:  # taking the test never finishes a lesson by itself, and never holds one back
                record_session_completion(
                    self._repo.db,
                    user_id=attempt.user_id,
                    session_id=attempt.session_id,
                    completion_kind="test_passed" if passed else "lesson_completed",
                    completed_at=now,
                    conn=conn,
                )

        return self._repo.finalize_submitted_attempt(
            attempt_id=attempt.attempt_id,
            submitted_at=now,
            item_grades=grades,
            concept_breakdown=[
                ConceptBreakdown(
                    concept_id=idea.concept_id,
                    status="solid" if idea.understood else "gap",
                    summary=self._summary(idea),
                )
                for idea in ideas
            ],
            passed=passed,
            response_count=len(attempt.responses),
            write_mastery=also_record,
        )

    def _summary(self, idea: IdeaOutcome) -> str:
        name = self._catalog.concept_graph.get(idea.concept_id).name
        return f"Got {len(idea.right)} of {idea.asked} short-test questions about {name} right."

    def _remember(self, conn: Connection, attempt: Attempt, idea: IdeaOutcome, *, passed: bool, now: datetime) -> None:
        """Write down what the test showed about one idea.

        Passing is what makes an idea solid. A wrong pick shows what the learner was thinking, so the tutor can
        help with it later. A blank shows nothing either way and never counts against anyone.
        """
        solid = passed and idea.understood
        if solid or (idea.missed and not idea.understood):
            self._mastery.record_assessment_evidence(
                user_id=attempt.user_id,
                concept_id=idea.concept_id,
                passed=solid,
                attempt_id=attempt.attempt_id,
                item_id=idea.right[0] if solid else next(iter(idea.missed)),
                source_id=attempt.assessment_id,
                summary=self._summary(idea),
                recorded_at=now,
                connection=conn,
            )
        if solid and not idea.missed:
            self._misconceptions.resolve_for_concept(
                user_id=attempt.user_id, concept_id=idea.concept_id, resolved_at=now, connection=conn
            )
        for item_id, mistaken in idea.missed.items():
            self._misconceptions.record_misconception(
                user_id=attempt.user_id,
                concept_id=idea.concept_id,
                source_kind="assessment_item",
                source_id=item_id,
                summary=mistaken,
                recorded_at=now,
                connection=conn,
            )

    def view(self, assessment: Assessment, attempt: Attempt) -> AssessmentResultView:
        """The result page of an attempt that has been handed in."""
        assert attempt.submitted_at is not None and attempt.passed is not None
        here, user_id, db = attempt.session_id, attempt.user_id, self._repo.db
        completed = list_completed_session_ids(db, user_id=user_id)
        completed_labs = LabRepository(db).list_completed_lab_ids(user_id=user_id)
        following = next_open_lesson(
            self._catalog,
            here,
            completed_session_ids=completed,
            unlock_all=get_unlock_all(db, user_id=user_id),
        )
        if following is not None and following.session_id not in self._lessons:
            following = None
        return AssessmentResultView(
            assessment_id=assessment.assessment_id,
            session_id=here,
            session_title=self._catalog.get_session(here).name,
            submitted_at=attempt.submitted_at,
            passed=attempt.passed,
            questions=explain(self._lessons.get(here), assessment.items, picks_of(assessment.items, attempt.responses)),
            next_session_id=following.session_id if following else None,
            next_session_title=following.name if following else None,
            next_lab_milestone=lab_after(here, lesson_finished=here in completed, completed_lab_ids=completed_labs),
        )
