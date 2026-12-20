"""Stable slug-style identifier types used across the entire domain layer."""

from typing import Annotated

from pydantic import StringConstraints

SlugId = Annotated[str, StringConstraints(pattern=r"^[a-z0-9][a-z0-9._-]{1,127}$")]
TrackId = Annotated[str, StringConstraints(pattern=r"^track\.[a-z0-9][a-z0-9_-]{1,64}$")]
ModuleId = Annotated[str, StringConstraints(pattern=r"^module\.[a-z0-9][a-z0-9._-]{1,96}$")]
SessionId = Annotated[str, StringConstraints(pattern=r"^session\.[a-z0-9][a-z0-9._-]{1,96}$")]
LessonId = Annotated[str, StringConstraints(pattern=r"^lesson\.[a-z0-9][a-z0-9._-]{1,96}$")]
BeatId = Annotated[str, StringConstraints(pattern=r"^beat\.[a-z0-9][a-z0-9._-]{1,96}$")]
ConceptId = Annotated[str, StringConstraints(pattern=r"^concept\.[a-z0-9][a-z0-9._-]{1,96}$")]
ObjectiveId = Annotated[str, StringConstraints(pattern=r"^obj\.[a-z0-9][a-z0-9._-]{1,96}$")]
ItemId = Annotated[str, StringConstraints(pattern=r"^item\.[a-z0-9][a-z0-9._-]{1,96}$")]
AssessmentId = Annotated[str, StringConstraints(pattern=r"^asmt\.[a-z0-9][a-z0-9._-]{1,96}$")]
AttemptId = Annotated[str, StringConstraints(pattern=r"^att\.[a-z0-9][a-z0-9._-]{1,96}$")]
ResponseId = Annotated[str, StringConstraints(pattern=r"^resp\.[a-z0-9][a-z0-9._-]{1,96}$")]
ChunkId = Annotated[str, StringConstraints(pattern=r"^chunk\.[a-z0-9][a-z0-9._-]{1,120}$")]
UserId = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9][A-Za-z0-9._:-]{1,127}$")]
WidgetName = Annotated[str, StringConstraints(pattern=r"^[A-Z][A-Za-z0-9]{2,63}$")]
LabId = Annotated[str, StringConstraints(pattern=r"^lab\.[a-z0-9][a-z0-9._-]{1,95}$")]
BriefId = Annotated[str, StringConstraints(pattern=r"^brief\.[a-z0-9][a-z0-9._-]{1,95}$")]
GoalId = Annotated[str, StringConstraints(pattern=r"^goal\.[a-z0-9][a-z0-9._-]{1,95}$")]
SurfaceId = Annotated[str, StringConstraints(pattern=r"^surf\.[a-z0-9][a-z0-9._-]{1,95}$")]
ComponentId = Annotated[str, StringConstraints(pattern=r"^[a-z][a-z0-9._-]{1,63}$")]
TrapCardId = Annotated[str, StringConstraints(pattern=r"^trap\.[a-z0-9][a-z0-9._-]{1,95}$")]
MisconceptionId = Annotated[str, StringConstraints(pattern=r"^misc\.[a-z0-9][a-z0-9._-]{1,95}$")]
TickerSymbol = Annotated[str, StringConstraints(pattern=r"^[A-Z]{1,6}(?:\.[A-Z]{1,2})?$")]
