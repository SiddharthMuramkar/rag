"""The three reasons a lesson can say no."""

from __future__ import annotations

from classroom.models import FinishFirst
from core.domain import SessionId


class UnknownLessonError(LookupError):
    """There is no such lesson."""


class LessonLockedError(PermissionError):
    """The lesson is not open yet. `finish_first` is the lesson or lab that opens it."""

    def __init__(self, session_id: SessionId, *, locked_reason: str | None, finish_first: FinishFirst) -> None:
        self.session_id = session_id
        self.finish_first = finish_first
        self.locked_reason = locked_reason or f"Opens after you finish “{finish_first.title}”."
        super().__init__(f"{session_id} is locked: {self.locked_reason}")


class NotAtTheEndError(ValueError):
    """Raised when a lesson is marked finished before its last step was reached."""
