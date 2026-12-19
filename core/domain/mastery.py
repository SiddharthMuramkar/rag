"""Per-learner mastery state, auditable evidence records, enrollment pointers, and remediation paths."""

from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field

from core.domain.curriculum import GoalEvidenceStatus
from core.domain.ids import (
    AttemptId,
    BeatId,
    ConceptId,
    GoalId,
    ItemId,
    MisconceptionId,
    SessionId,
    SlugId,
    TrackId,
    UserId,
)

MasteryLevel = Literal["unseen", "introduced", "working", "solid"]
EvidenceKind = Literal["lesson_ack", "beat_check", "widget_event", "assessment_item"]
MisconceptionState = Literal["active", "reviewed", "resolved"]
MisconceptionSourceKind = Literal["assessment_item", "lab_trap", "lesson_check"]


class MasteryEvidence(BaseModel):
    """An immutable audit record explaining why a learner's Mastery level changed, written by the mastery service."""

    model_config = ConfigDict(extra="forbid")

    evidence_id: SlugId
    user_id: UserId
    concept_id: ConceptId
    kind: EvidenceKind
    from_level: MasteryLevel
    to_level: MasteryLevel
    source_id: str = Field(min_length=1)
    attempt_id: AttemptId | None = None
    item_id: ItemId | None = None
    widget_event_id: SlugId | None = None
    summary: str = Field(min_length=1)
    recorded_at: datetime


class Mastery(BaseModel):
    """A learner's current proficiency, confidence, and decay schedule for one Concept, maintained by the mastery service."""

    model_config = ConfigDict(extra="forbid")

    user_id: UserId
    concept_id: ConceptId
    level: MasteryLevel = "unseen"
    confidence: Annotated[float, Field(ge=0.0, le=1.0)] = 0.0
    last_seen: datetime | None = None
    decay_due_at: datetime | None = None
    evidence_count: int = Field(default=0, ge=0)
    review_stage: Annotated[int, Field(ge=0, le=5)] = 0


class Enrollment(BaseModel):
    """A learner's active resume pointer inside one of the seven Tracks, maintained by the curriculum and lesson services."""

    model_config = ConfigDict(extra="forbid")

    user_id: UserId
    track_id: TrackId
    current_session_id: SessionId | None = None
    current_beat_id: BeatId | None = None
    updated_at: datetime


class LessonProgress(BaseModel):
    """Continuous per-beat and widget-state checkpoint enabling exact one-click resume, written by the lesson API."""

    model_config = ConfigDict(extra="forbid")

    user_id: UserId
    session_id: SessionId
    current_beat_id: BeatId
    completed_beat_ids: list[BeatId] = Field(default_factory=list)
    widget_states: dict[str, dict[str, Any]] = Field(default_factory=dict)
    active_rung: Annotated[int, Field(ge=1, le=3)] = 1
    visual_state: dict[str, Any] = Field(default_factory=dict)
    goal_evidence: dict[GoalId, GoalEvidenceStatus] = Field(default_factory=dict)
    updated_at: datetime


class RemediationStep(BaseModel):
    """One prerequisite concept taught during an adaptive decomposition detour, written by agent/decomposition.py."""

    model_config = ConfigDict(extra="forbid")

    concept_id: ConceptId
    beat_id: BeatId | None = None
    widget_used: str | None = None
    demonstrated: bool = False


class RemediationPath(BaseModel):
    """The recorded trail from a learner's confusion point down to their DAG frontier and back up to reassembly, written by the tutor."""

    model_config = ConfigDict(extra="forbid")

    path_id: SlugId
    user_id: UserId
    session_id: SessionId
    target_concept_id: ConceptId
    frontier_concept_id: ConceptId
    steps: list[RemediationStep] = Field(min_length=1)
    reassembled: bool = False
    created_at: datetime


class MisconceptionEntry(BaseModel):
    """A three-state misconception record owned by persistence and cleared only after re-verification."""

    model_config = ConfigDict(extra="forbid")

    misconception_id: MisconceptionId
    user_id: UserId
    concept_id: ConceptId
    source_kind: MisconceptionSourceKind
    source_id: str = Field(min_length=1)
    summary: str = Field(min_length=1)
    state: MisconceptionState = "active"
    created_at: datetime
    updated_at: datetime
    resolved_at: datetime | None = None
