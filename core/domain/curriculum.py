"""The course outline: courses, their units, and the lessons in them. The lessons' own words live in `content/lessons/`."""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

from core.domain.ids import LessonId, ModuleId, ObjectiveId, SessionId, TrackId

RungNumber = Literal[1, 2, 3]
"""The number of a lesson's step."""


class Session(BaseModel):
    """One lesson in the outline. `has_test` is worked out from its lesson file, never written in the outline."""

    model_config = ConfigDict(extra="forbid")

    session_id: SessionId
    module_id: ModuleId
    track_id: TrackId
    order: Annotated[int, Field(ge=1)]
    title: str = Field(min_length=1)  # what the professor calls the lecture
    name: str = Field(min_length=1, max_length=48)  # what we call it, in words a beginner knows
    summary: str = Field(min_length=1)
    lesson_id: LessonId
    objective_ids: list[ObjectiveId] = Field(min_length=1)
    has_test: bool = True


class Module(BaseModel):
    """A unit: a few lessons in a row about one thing."""

    model_config = ConfigDict(extra="forbid")

    module_id: ModuleId
    track_id: TrackId
    order: Annotated[int, Field(ge=1)]
    title: str = Field(min_length=1)
    summary: str = Field(min_length=1)
    session_ids: list[SessionId] = Field(default_factory=list)


class Track(BaseModel):
    """One of the seven courses."""

    model_config = ConfigDict(extra="forbid")

    track_id: TrackId
    number: Literal[1, 2, 3, 4, 5, 6, 7]
    title: str = Field(min_length=1)
    purpose: str = Field(min_length=1)
    module_ids: list[ModuleId] = Field(default_factory=list)
