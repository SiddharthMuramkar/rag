"""What can go wrong with a short test, one error per reason."""

from __future__ import annotations

from typing import Literal

from core.domain import SessionId


class AssessmentNotFoundError(LookupError):
    """Raised when there is no such lesson, test or question for this learner."""


class AttemptImmutableError(ValueError):
    """Raised for a change to a test that has already been handed in or put aside."""


class NoShortTestError(RuntimeError):
    """Raised when a lesson's file holds no test."""


class TestReplacedError(LookupError):
    """Raised for a learner's own test that can't be opened any more, because the lesson has new questions now."""

    __test__ = False  # the name starts with "Test"; this keeps pytest from collecting it

    def __init__(self, session_id: SessionId, session_title: str) -> None:
        self.session_id = session_id
        self.session_title = session_title
        super().__init__(f"The test for {session_id} has been replaced.")


AssessmentLockCode = Literal["session_locked", "lesson_not_ready"]


class AssessmentLockedError(PermissionError):
    """Raised when a learner tries to start a test for a locked or unfinished lesson."""

    def __init__(
        self,
        session_id: SessionId,
        *,
        error_code: AssessmentLockCode,
        locked_reason: str,
    ) -> None:
        self.session_id = session_id
        self.error_code: AssessmentLockCode = error_code
        self.locked_reason = locked_reason
        super().__init__(f"Assessment for {session_id} is locked ({error_code}): {locked_reason}")
