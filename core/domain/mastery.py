"""Per-learner mastery state, auditable evidence records, enrollment pointers, and remediation paths."""

from datetime import datetime, timedelta
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field

from core.domain.assessment import AssessmentItemRole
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

EXPANDING_DECAY_WINDOWS_DAYS: dict[MasteryLevel, tuple[int, ...]] = {
    "unseen": (0,),
    "introduced": (3,),
    "working": (10, 21),
    "solid": (21, 45, 90, 180),
}
_MASTERY_RANK: dict[MasteryLevel, int] = {"unseen": 0, "introduced": 1, "working": 2, "solid": 3}
_LEVEL_CONFIDENCE: dict[MasteryLevel, float] = {"unseen": 0.0, "introduced": 0.4, "working": 0.75, "solid": 0.95}
MasteryTransition = tuple[MasteryLevel, float, int, datetime | None, datetime | None]


def max_review_stage(level: MasteryLevel) -> int:
    """Return the maximum expanding active-recall review_stage for one MasteryLevel."""
    return len(EXPANDING_DECAY_WINDOWS_DAYS[level]) - 1


def decay_window_days(level: MasteryLevel, review_stage: int = 0) -> int:
    """Return the spaced-recall interval in days for (level, review_stage)."""
    windows = EXPANDING_DECAY_WINDOWS_DAYS[level]
    idx = max(0, min(review_stage, len(windows) - 1))
    return windows[idx]


def compute_lesson_transition(
    *,
    kind: Literal["lesson_ack", "beat_check", "widget_event"],
    target_level: Literal["introduced", "working"],
    from_level: MasteryLevel,
    prev_conf: float,
    prev_stage: int,
    prev_seen: datetime | None,
    prev_due: datetime | None,
    now: datetime,
) -> MasteryTransition:
    """Compute next (level, confidence, review_stage, last_seen, decay_due_at) for lesson-side evidence."""
    if kind == "lesson_ack":
        if from_level == "unseen":
            return (
                target_level,
                _LEVEL_CONFIDENCE[target_level],
                0,
                now,
                now + timedelta(days=decay_window_days(target_level, 0)),
            )
        return from_level, prev_conf, prev_stage, prev_seen, prev_due

    if _MASTERY_RANK[target_level] > _MASTERY_RANK[from_level]:
        return (
            target_level,
            max(prev_conf, _LEVEL_CONFIDENCE[target_level]),
            0,
            now,
            now + timedelta(days=decay_window_days(target_level, 0)),
        )
    if kind == "beat_check":
        stage = min(prev_stage + 1, max_review_stage(from_level)) if from_level in ("working", "solid") else 0
        return (
            from_level,
            max(prev_conf, _LEVEL_CONFIDENCE[from_level]),
            stage,
            now,
            now + timedelta(days=decay_window_days(from_level, stage)),
        )
    due = prev_due if prev_due is not None else now + timedelta(days=decay_window_days(from_level, prev_stage))
    return from_level, max(prev_conf, _LEVEL_CONFIDENCE[from_level]), prev_stage, prev_seen or now, due


def compute_active_recall_transition(
    *,
    from_level: MasteryLevel,
    prev_conf: float,
    prev_stage: int,
    now: datetime,
) -> MasteryTransition:
    """Advance expanding review_stage after active recall (Lab defense or verified check); never grants solid."""
    if from_level in ("working", "solid"):
        stage = min(prev_stage + 1, max_review_stage(from_level))
        return (
            from_level,
            max(prev_conf, _LEVEL_CONFIDENCE[from_level]),
            stage,
            now,
            now + timedelta(days=decay_window_days(from_level, stage)),
        )
    return (
        "working",
        max(prev_conf, _LEVEL_CONFIDENCE["working"]),
        0,
        now,
        now + timedelta(days=decay_window_days("working", 0)),
    )


def compute_assessment_transition(
    *,
    role: AssessmentItemRole,
    passed: bool,
    from_level: MasteryLevel,
    prev_conf: float,
    prev_stage: int,
    now: datetime,
) -> MasteryTransition:
    """Compute next mastery state for current_lesson vs. interleaved_review assessment items."""
    if role == "interleaved_review":
        if passed:
            to_level: MasteryLevel = from_level if from_level != "unseen" else "working"
            stage = min(prev_stage + 1, max_review_stage(to_level))
            return (
                to_level,
                max(prev_conf, _LEVEL_CONFIDENCE[to_level]),
                stage,
                now,
                now + timedelta(days=decay_window_days(to_level, stage)),
            )
        keep_level: MasteryLevel = from_level if from_level != "unseen" else "introduced"
        return keep_level, 0.35, 0, now, now
    if passed:
        stage = min(prev_stage + 1, max_review_stage("solid")) if from_level == "solid" else 0
        return (
            "solid",
            max(prev_conf, _LEVEL_CONFIDENCE["solid"]),
            stage,
            now,
            now + timedelta(days=decay_window_days("solid", stage)),
        )
    return "introduced", 0.35, 0, now, now + timedelta(days=decay_window_days("introduced", 0))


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
