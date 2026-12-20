"""Typed dependency and execution models for the stateless tutor agent (§5.1)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Literal

from pydantic import AliasChoices, BaseModel, ConfigDict, Field, field_validator

from agent.ports import MasteryStorePort
from agent.prefetch import PrefetchedTurnContext
from core.dag import ConceptGraph
from core.domain import (
    Beat,
    CheckQuestion,
    Concept,
    ConceptId,
    DataModelEntry,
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
    SurfaceId,
    TutorReply,
    TutorTurn,
    UserId,
    VisualAction,
    VisualSurfaceSnapshot,
    WidgetEvent,
    WidgetMount,
)
from core.domain.visuals import MAX_DATA_MODEL_ENTRIES, DataModelValue
from retrieval.ports import RetrievalPort

ViewportMode = Literal["split", "stacked"]
LadderPhase = Literal["rung", "practice", "wrap_up"]
LadderCommand = Literal["wrap_up", "start_practice", "skip_practice", "dig_deeper"]


class TurnVisualContext(BaseModel):
    """Volatile client-side Visual interaction delta attached to one Tutor turn (#95, #97)."""

    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    surface_id: SurfaceId | None = None
    send_data_model: bool = Field(
        default=False,
        validation_alias=AliasChoices("send_data_model", "sendDataModel"),
    )
    changed_inputs: dict[str, DataModelValue] | list[DataModelEntry] = Field(default_factory=dict)
    data_model: list[DataModelEntry] | None = Field(default=None, max_length=MAX_DATA_MODEL_ENTRIES)
    action_name: str | None = Field(default=None, max_length=64)
    action: VisualAction | None = None

    @field_validator("changed_inputs")
    @classmethod
    def _validate_changed_inputs(
        cls, value: dict[str, DataModelValue] | list[DataModelEntry]
    ) -> dict[str, DataModelValue] | list[DataModelEntry]:
        if len(value) > MAX_DATA_MODEL_ENTRIES:
            raise ValueError(f"changed_inputs cannot exceed {MAX_DATA_MODEL_ENTRIES} entries.")
        if isinstance(value, dict):
            for path, item_val in value.items():
                DataModelEntry(path=path, value=item_val)
        return value

    def resolved_changed_inputs(self) -> dict[str, DataModelValue]:
        """Normalize dict/list changed_inputs plus optional VisualAction deltas into a path map."""
        merged: dict[str, DataModelValue] = {}
        if isinstance(self.changed_inputs, dict):
            merged.update(self.changed_inputs)
        else:
            for entry in self.changed_inputs:
                merged[entry.path] = entry.value
        if self.action is not None:
            for entry in self.action.changed_inputs:
                merged.setdefault(entry.path, entry.value)
        return merged

    def resolved_surface_id(self) -> str | None:
        return self.surface_id or (self.action.surface_id if self.action is not None else None)

    def resolved_action_name(self) -> str | None:
        return self.action_name or (self.action.action_name if self.action is not None else None)


def _summarize_entries(
    entries: list[tuple[str, Any]], *, prefix: str, scalars_only: bool, limit: int
) -> list[str]:
    out: list[str] = []
    for path, val in entries:
        if not path.startswith(prefix):
            continue
        if scalars_only and (isinstance(val, (list, dict)) or val is None):
            continue
        out.append(f"{path}={val!r}")
        if len(out) >= limit:
            break
    return out


def summarize_visual_context_lines(
    *,
    active_snapshot: VisualSurfaceSnapshot | None,
    visual_state: dict[str, Any],
    visual_context: TurnVisualContext | None,
) -> list[str]:
    """Render concise active Visual inputs, scalar computed outputs, and changed_inputs deltas for turn prompts."""
    lines: list[str] = []
    label: str | None = None
    entries: list[tuple[str, Any]] = []
    if active_snapshot is not None:
        label = f"Surface {active_snapshot.surface_id} ({active_snapshot.title})"
        entries = [(e.path, e.value) for e in active_snapshot.data_model]
    elif isinstance(raw := visual_state.get("active_surface"), dict):
        label = f"Surface ({raw.get('title', 'active visual')})"
        dm = raw.get("data_model") or raw.get("dataModel") or []
        entries = [(str(e.get("path", "")), e.get("value")) for e in dm if isinstance(e, dict)]
    elif visual_context is not None and visual_context.data_model:
        label = f"Surface {visual_context.resolved_surface_id() or 'active visual'}"
        entries = [(e.path, e.value) for e in visual_context.data_model]

    if label is not None:
        inputs = _summarize_entries(entries, prefix="/inputs/", scalars_only=False, limit=8)
        computed = _summarize_entries(entries, prefix="/computed/", scalars_only=True, limit=18)
        lines.append(f"Active Visual Inputs: {label}: " + (", ".join(inputs) if inputs else "default inputs"))
        if computed:
            lines.append(f"Active Visual Computed: {', '.join(computed)}")
        takeaway = next(
            (v.strip() for p, v in entries if p == "/annotations/takeaway" and isinstance(v, str) and v.strip()),
            None,
        )
        if takeaway:
            lines.append(f"Active Visual Takeaway: {takeaway}")
    else:
        lines.append("Active Visual Inputs: None")
    if visual_context is not None:
        deltas = visual_context.resolved_changed_inputs()
        delta_sid = visual_context.resolved_surface_id()
        act_name = visual_context.resolved_action_name()
        if deltas:
            delta_txt = ", ".join(f"{path}={val!r}" for path, val in list(deltas.items())[:12])
            prefix = f"Changed Visual Inputs ({delta_sid}): " if delta_sid else "Changed Visual Inputs: "
            lines.append(f"{prefix}{delta_txt}")
        if act_name:
            lines.append(f"Visual Action Triggered: {act_name}")
    return lines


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
    review_handoff: bool = False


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
    pre_prose_visual_payload: dict[str, Any] | None = None
    emitted_visual_results: list[dict[str, Any]] = Field(default_factory=list)
    active_practice: PracticeQuestion | None = None
    visual_context: TurnVisualContext | None = None
    review_handoff: bool = False
    confusion_escalated: bool = False


class TutorTurnExecution(BaseModel):
    """Result of one tutor agent invocation pairing structured TutorTurn with its logged ModelCallRecord."""

    model_config = ConfigDict(extra="forbid")

    turn: TutorTurn
    call_record: ModelCallRecord
    retry_count: int = Field(ge=0)
    reply: TutorReply | None = None
