"""Typed dependency and execution models for the stateless tutor agent (§5.1)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

from agent.ports import MasteryStorePort
from agent.prefetch import PrefetchedTurnContext
from core.dag import ConceptGraph
from core.domain import (
    Beat,
    CheckQuestion,
    Concept,
    ConceptId,
    GoalEvidenceStatus,
    Lesson,
    LessonProgress,
    Mastery,
    ModelCallRecord,
    PedagogyVersion,
    PracticeQuestion,
    RemediationPath,
    RungNumber,
    Session,
    SourceRef,
    TutorReply,
    TutorTurn,
    UserId,
    VisualSurfaceSnapshot,
    WidgetEvent,
    WidgetMount,
)
from retrieval.ports import RetrievalPort

ViewportMode = Literal["split", "stacked"]
LadderPhase = Literal["rung", "practice", "wrap_up"]
LadderCommand = Literal["wrap_up", "start_practice", "skip_practice", "dig_deeper"]


@dataclass(frozen=True)
class PlannedTurn:
    """Computed beat transition, remediation update, and tutor execution inputs for one learner turn."""

    beat: Beat
    progress: LessonProgress
    active_concept_id: ConceptId
    user_message: str = ""
    progress_changed: bool = False
    enrollment_changed: bool = False
    remediation_to_save: RemediationPath | None = None
    active_remediation: RemediationPath | None = None
    check_passed: bool | None = None
    check_grade_reason: str | None = None
    demonstrated_concept_id: ConceptId | None = None
    active_check: CheckQuestion | None = None
    needs_reassembly: bool = False
    reassembly_completed: bool = False
    reassembly_statement: str | None = None
    recommended_widget: str | None = None
    active_rung: RungNumber | None = None
    ladder_phase: LadderPhase | None = None
    ladder_command: LadderCommand | None = None
    active_practice: PracticeQuestion | None = None
    practice_passed: bool | None = None


class TutorDeps(BaseModel):
    """Explicit stateless dependency bundle passed into every tutor turn (§5.1)."""

    model_config = ConfigDict(arbitrary_types_allowed=True)

    user_id: UserId
    session: Session
    beat: Beat
    mastery: dict[ConceptId, Mastery] = Field(default_factory=dict)
    retrieval: RetrievalPort
    callbacks: list[Concept] = Field(default_factory=list)
    declared_callback_ids: list[ConceptId] = Field(default_factory=list)
    resurfaced_callback_ids: list[ConceptId] = Field(default_factory=list)
    concept_graph: ConceptGraph
    mastery_store: MasteryStorePort
    recent_widget_events: list[WidgetEvent] = Field(default_factory=list)
    widget_states: dict[str, dict[str, Any]] = Field(default_factory=dict)
    active_remediation: RemediationPath | None = None
    active_concept_id: ConceptId
    user_action: str = "start"
    user_message: str = ""
    check_passed: bool | None = None
    check_grade_reason: str | None = None
    previous_check_had_choices: bool = False
    demonstrated_concept_id: ConceptId | None = None
    active_check: CheckQuestion | None = None
    needs_reassembly: bool = False
    reassembly_completed: bool = False
    reassembly_statement: str | None = None
    recommended_widget: str | None = None
    practice_passed: bool | None = None
    previous_step_mounts: list[WidgetMount] = Field(default_factory=list)
    tool_mounted_widgets: list[WidgetMount] = Field(default_factory=list)
    retrieved_sources: dict[str, SourceRef] = Field(default_factory=dict)
    use_deep_tutor: bool = False
    prefetched: PrefetchedTurnContext | None = None
    max_difficulty: int = Field(default=3, ge=1, le=5)
    viewport: ViewportMode = "split"
    total_beats: int = Field(default=3, ge=1)
    lesson: Lesson | None = None
    pedagogy_version: PedagogyVersion = "v1_beats"
    active_rung: RungNumber = 1
    ladder_phase: LadderPhase = "rung"
    ladder_command: LadderCommand | None = None
    goal_evidence: dict[str, GoalEvidenceStatus] = Field(default_factory=dict)
    visual_state: dict[str, Any] = Field(default_factory=dict)
    active_visual_snapshot: VisualSurfaceSnapshot | None = None
    emitted_visual_results: list[dict[str, Any]] = Field(default_factory=list)
    active_practice: PracticeQuestion | None = None


class TutorTurnExecution(BaseModel):
    """Result of one tutor agent invocation pairing structured TutorTurn with its logged ModelCallRecord."""

    model_config = ConfigDict(extra="forbid")

    turn: TutorTurn
    call_record: ModelCallRecord
    retry_count: int = Field(ge=0)
    reply: TutorReply | None = None
