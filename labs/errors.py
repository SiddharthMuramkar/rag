"""What a lab says no to."""

from __future__ import annotations

from core.domain import LabId, SessionId


class UnknownLabError(LookupError):
    """There is no such lab, or no such company in it."""


class LabLockedError(PermissionError):
    """The lab opens after a lesson that isn't finished yet."""

    def __init__(self, lab_id: LabId, *, after_session_id: SessionId, after_title: str) -> None:
        super().__init__(f"Opens after you finish “{after_title}”.")
        self.lab_id = lab_id
        self.after_session_id = after_session_id
        self.after_title = after_title


class UnknownCallError(ValueError):
    """A decision this lab doesn't ask for."""
