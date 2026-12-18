"""Global concept graph and observable learning objective models."""

from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, model_validator

from core.domain.ids import ConceptId, ObjectiveId, SessionId, TrackId


class Concept(BaseModel):
    """A named, testable finance idea shared across the entire curriculum, authored in concept seed files."""

    model_config = ConfigDict(extra="forbid")

    concept_id: ConceptId
    name: str = Field(min_length=1)
    plain_definition: str = Field(min_length=1)
    track_id: TrackId
    introduced_in_session_id: SessionId | None = None
    difficulty: Annotated[int, Field(ge=1, le=5)]
    abbreviations: list[str] = Field(default_factory=list)
    misconceptions: list[str] = Field(default_factory=list)


class ConceptEdge(BaseModel):
    """A directed prerequisite dependency from one Concept to a downstream Concept, authored in concept seed files."""

    model_config = ConfigDict(extra="forbid")

    prerequisite_id: ConceptId
    dependent_id: ConceptId
    reason: str = Field(min_length=1)

    @model_validator(mode="after")
    def reject_self_loop(self) -> "ConceptEdge":
        if self.prerequisite_id == self.dependent_id:
            raise ValueError(f"ConceptEdge cannot link {self.prerequisite_id} to itself")
        return self


class Objective(BaseModel):
    """An observable competency attached to a Session that binds Concepts to assessment criteria, authored in curriculum content."""

    model_config = ConfigDict(extra="forbid")

    objective_id: ObjectiveId
    session_id: SessionId
    description: str = Field(min_length=1)
    concept_ids: list[ConceptId] = Field(min_length=1)
    critical: bool = False
    outcome_ref: Annotated[int, Field(ge=1, le=7)] | None = None
