"""Collects what the checks find in one lesson."""

from __future__ import annotations

from dataclasses import dataclass, field


@dataclass
class Report:
    """Errors keep a lesson off the site. Warnings are advice: follow it, or have a reason not to."""

    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)

    def about(self, place: str) -> Notes:
        """A notebook for one part of the lesson, such as "step 2"."""
        return Notes(self, place)


@dataclass(frozen=True)
class Notes:
    """Writes findings about one part of a lesson, so every message says where to look."""

    report: Report
    place: str

    def error(self, message: str) -> None:
        self.report.errors.append(f"{self.place}: {message}")

    def warn(self, message: str) -> None:
        self.report.warnings.append(f"{self.place}: {message}")
