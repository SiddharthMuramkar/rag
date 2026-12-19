"""Typed domain/service errors raised by the Real-World Lab engine."""

from __future__ import annotations

from core.domain import LabId


class UnknownLabError(LookupError):
    """Raised when a requested Real-World Lab ID does not exist."""


class LabLockedError(PermissionError):
    """Raised when a Learner opens a Real-World Lab before finishing its prerequisite lesson."""

    def __init__(self, lab_id: LabId, locked_reason: str) -> None:
        self.lab_id = lab_id
        self.locked_reason = locked_reason
        super().__init__(locked_reason)


class AnchorRequiredError(ValueError):
    """Raised when an operation requires a selected Anchor Company."""


class InvalidLabInputError(ValueError):
    """Raised on invalid ticker, unsupported skip, or incomplete Lab commitment inputs."""
