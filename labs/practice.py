"""What a practice lab is made of: three lesson steps about one real company, then a decision."""

from __future__ import annotations

from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field

from core.domain import LabId, TickerSymbol
from core.domain.scene_cards import Scene
from core.domain.steps import LessonStep

Line = Annotated[str, Field(min_length=1, max_length=320)]


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Call(_Model):
    """One thing the learner can decide. `value` is what gets saved, and `reply` is what the page says back."""

    value: Annotated[str, Field(min_length=1, max_length=40)]
    text: Line
    reply: Line


class DecisionQuestion(_Model):
    """Something to decide. No answer is marked right or wrong."""

    prompt: Line
    calls: list[Call] = Field(min_length=2, max_length=4)


class Idea(_Model):
    """Something that could change the learner's mind, and where to look for it next year."""

    text: Line
    reply: Line


class Decision(_Model):
    """The last page of a lab: what was found, what the learner makes of it, and what would change their mind."""

    title: Line
    intro: Line
    recap: Scene
    questions: list[DecisionQuestion] = Field(min_length=1, max_length=2)
    ideas: list[Idea] = Field(min_length=2, max_length=4)
    away: Line = Field(description="What to say about the learner's own words when the tutor can't be reached.")


class ReportLine(_Model):
    """A line to look for in the report: the words companies use for it, and what it is in plain ones."""

    says: Line
    means: Line


class Practice(_Model):
    """One lab about one company, ready to show."""

    lab_id: LabId
    ticker: TickerSymbol
    company: str = Field(min_length=1)
    year: str = Field(min_length=1, description='The year the figures cover, such as "the year to August 2026".')
    report_url: str = Field(pattern=r"^https://www\.sec\.gov/")
    steps: list[LessonStep] = Field(min_length=3, max_length=3)
    decision: Decision
    can_do: Line
    find_it: list[ReportLine] = Field(min_length=3, max_length=6)
