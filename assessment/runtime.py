"""Takes a learner through a short test: start or resume it, save answers, hand it in, read the result.

Never imports the tutor, search or labs. The questions are frozen before the first one is shown.
"""

from __future__ import annotations

from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

from assessment.eligibility import check_may_start
from assessment.lesson_questions import new_lesson_test, picks_of
from assessment.lesson_result import LessonTestResults
from assessment.ports import (
    AssessmentNotFoundError,
    AttemptImmutableError,
    NoShortTestError,
    TestReplacedError,
)
from assessment.views import (
    AssessmentAttemptView,
    AssessmentResultView,
    DraftAnswerView,
    build_attempt_view,
    draft_of,
)
from core.domain import Assessment, AssessmentId, Attempt, ItemId, Response, SessionId, UserId
from core.lessons import LessonLibrary, load_lesson_library
from core.loader import CurriculumCatalog
from persistence.assessment_repo import AssessmentRepository
from persistence.assessment_rows import UnreadableTestError
from persistence.mastery_repo import MasteryRepository

_HAND_IN_TRIES = 5


class AssessmentRuntime:
    """The short-test engine. Every lesson is tested on the questions in its own file."""

    def __init__(
        self,
        *,
        catalog: CurriculumCatalog,
        repo: AssessmentRepository,
        mastery_repo: MasteryRepository,
        lessons: LessonLibrary | None = None,
        clock: Callable[[], datetime] | None = None,
    ) -> None:
        self._catalog = catalog
        self._repo = repo
        self._lessons = load_lesson_library() if lessons is None else lessons
        self._clock = clock or (lambda: datetime.now(UTC))
        self._lesson_results = LessonTestResults(
            catalog=catalog, lessons=self._lessons, repo=repo, mastery_repo=mastery_repo
        )

    def _replaced(self, session_id: SessionId) -> TestReplacedError:
        return TestReplacedError(session_id, self._catalog.get_session(session_id).name)

    def _load_owned(self, user_id: UserId, assessment_id: AssessmentId) -> tuple[Assessment, Attempt]:
        """This learner's own test. Anyone else's looks exactly like one that doesn't exist."""
        missing = AssessmentNotFoundError(f"There is no test {assessment_id!r} for this learner.")
        try:
            saved = self._repo.load(assessment_id)
        except UnreadableTestError as old:
            raise (self._replaced(old.session_id) if old.user_id == user_id else missing) from old
        if saved is None or saved[0].user_id != user_id:
            raise missing
        assessment, attempt = saved
        if assessment.session_id not in self._lessons or attempt.status == "discarded":
            raise self._replaced(assessment.session_id)
        return saved

    def _to_attempt_view(self, assessment: Assessment, attempt: Attempt) -> AssessmentAttemptView:
        session = self._catalog.get_session(assessment.session_id)
        return build_attempt_view(assessment=assessment, attempt=attempt, session=session)

    def create_assessment(
        self, *, user_id: UserId, session_id: SessionId, resume_existing: bool = True
    ) -> AssessmentAttemptView:
        """Open this lesson's test: the one already under way, or a new one."""
        try:
            session = self._catalog.get_session(session_id)
        except KeyError as exc:
            raise AssessmentNotFoundError(f"Unknown session_id: {session_id!r}") from exc
        if not session.has_test or session_id not in self._lessons:
            raise NoShortTestError(f"Session {session_id!r} has no short test.")

        saved = self._repo.list_assessments_and_attempts(user_id=user_id, session_id=session_id)
        if resume_existing:
            for assessment, attempt in saved:
                if attempt.status == "in_progress":
                    return self._to_attempt_view(assessment, attempt)

        check_may_start(
            self._catalog,
            self._repo.db,
            user_id=user_id,
            session_id=session_id,
            started_before=self._repo.has_started(user_id=user_id, session_id=session_id),
        )
        now = self._clock()
        earlier = next((test for test, attempt in saved if attempt.status != "discarded"), None)
        new = new_lesson_test(
            self._lessons.get(session_id),
            user_id=user_id,
            now=now,
            last_order=[item.item_id for item in earlier.items] if earlier else (),
        )
        assessment, attempt = self._repo.start_attempt(
            new,
            Attempt(
                attempt_id=f"att.{uuid4().hex[:16]}",
                assessment_id=new.assessment_id,
                user_id=user_id,
                session_id=session_id,
                started_at=now,
            ),
            setting_aside=[att.attempt_id for _, att in saved if att.status == "in_progress"],
        )
        return self._to_attempt_view(assessment, attempt)

    def get_assessment_view(self, *, user_id: UserId, assessment_id: AssessmentId) -> AssessmentAttemptView:
        """The questions and the answers saved so far."""
        return self._to_attempt_view(*self._load_owned(user_id, assessment_id))

    def save_response(
        self, *, user_id: UserId, assessment_id: AssessmentId, item_id: ItemId, answer: dict[str, Any]
    ) -> DraftAnswerView:
        """Save one answer while the test is open. Every save is kept, and the last one counts."""
        assessment, attempt = self._load_owned(user_id, assessment_id)
        if attempt.status != "in_progress":
            raise AttemptImmutableError(f"This test is {attempt.status}, so its answers can't change.")
        if item_id not in {item.item_id for item in assessment.items}:
            raise AssessmentNotFoundError(f"Question {item_id!r} is not part of test {assessment_id!r}.")
        response = Response(
            response_id=f"resp.{uuid4().hex[:16]}",
            attempt_id=attempt.attempt_id,
            item_id=item_id,
            answer=answer,
            answered_at=datetime.now(UTC),
        )
        picked = picks_of(assessment.items, [response]).get(item_id)
        if picked is None:
            raise AssessmentNotFoundError(f"That isn't one of the answers to {item_id!r}.")
        response = response.model_copy(update={"answer": {"selected_option_id": picked}})
        if not self._repo.append_response(response):
            raise AttemptImmutableError("This test has just been handed in, so its answers can't change.")
        return draft_of(response)

    def submit_assessment(self, *, user_id: UserId, assessment_id: AssessmentId) -> AssessmentResultView:
        """Hand the test in and return its result. Handing it in again returns the same result."""
        for _ in range(_HAND_IN_TRIES):
            assessment, attempt = self._load_owned(user_id, assessment_id)
            if attempt.status == "submitted":
                return self._lesson_results.view(assessment, attempt)
            self._lesson_results.hand_in(assessment, attempt, now=self._clock())
        raise AttemptImmutableError("Answers were still arriving while this test was handed in. Try again.")

    def get_result(self, *, user_id: UserId, assessment_id: AssessmentId) -> AssessmentResultView:
        """The result of a test that has been handed in."""
        assessment, attempt = self._load_owned(user_id, assessment_id)
        if attempt.status != "submitted":
            raise AttemptImmutableError("This test hasn't been handed in yet.")
        return self._lesson_results.view(assessment, attempt)
