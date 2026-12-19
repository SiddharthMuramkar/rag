"""Strict A2UI v1.0 wire envelope models for server-driven Visual surfaces (ADR-0001)."""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

from core.domain.ids import ComponentId, SurfaceId
from core.domain.visual_bindings import (
    DATA_PATH_PATTERN,
    AnnotationBinding,
    ChartMode,
    ComputedBinding,
    ControlKind,
    DataBinding,
    EquationOperator,
    InputBinding,
    SemanticTone,
    TermSign,
    VisualMode,
    VisualPrimitiveName,
)
from core.domain.visual_components import (
    Callout,
    ChartPointSpec,
    ChartSeries,
    ComparisonTable,
    ConceptSorter,
    ControlGroup,
    DecisionPrompt,
    EquationBar,
    EquationTerm,
    FlowDiagram,
    FlowEdgeSpec,
    FlowLinkSpec,
    FlowNodeSpec,
    MetricItem,
    MetricStrip,
    SorterCardSpec,
    TableRowSpec,
    VisualComponent,
    VisualControl,
    VisualStage,
)

VisualScalar = str | int | float | bool | None
DataModelValue = VisualScalar | list[VisualScalar]


class DataModelEntry(BaseModel):
    """One strictly typed RFC 6901 JSON Pointer entry written into a Visual surface data model."""

    model_config = ConfigDict(extra="forbid")

    path: str = Field(pattern=DATA_PATH_PATTERN)
    value: DataModelValue


class CreateSurface(BaseModel):
    """A2UI v1.0 wire message initializing a named Visual surface with its catalog and layout mode."""

    model_config = ConfigDict(extra="forbid")

    kind: Literal["createSurface"] = "createSurface"
    surface_id: SurfaceId
    catalog_id: str = Field(default="diversified.v2", min_length=1)
    mode: VisualMode = "lesson"
    title: str = Field(min_length=1)


class UpdateComponents(BaseModel):
    """A2UI v1.0 wire message delivering a flat list of typed primitive components for a Visual surface."""

    model_config = ConfigDict(extra="forbid")

    kind: Literal["updateComponents"] = "updateComponents"
    surface_id: SurfaceId
    components: list[VisualComponent] = Field(min_length=1)


class UpdateDataModel(BaseModel):
    """A2UI v1.0 wire message patching /inputs/*, /computed/*, or /annotations/* data-model entries."""

    model_config = ConfigDict(extra="forbid")

    kind: Literal["updateDataModel"] = "updateDataModel"
    surface_id: SurfaceId
    entries: list[DataModelEntry] = Field(min_length=1)


class DeleteSurface(BaseModel):
    """A2UI v1.0 wire message retiring an active Visual surface cleanly."""

    model_config = ConfigDict(extra="forbid")

    kind: Literal["deleteSurface"] = "deleteSurface"
    surface_id: SurfaceId


class VisualAction(BaseModel):
    """A2UI v1.0 client-to-server action payload carrying changed /inputs/* deltas and optional full data model."""

    model_config = ConfigDict(extra="forbid")

    kind: Literal["action"] = "action"
    surface_id: SurfaceId
    component_id: ComponentId
    action_name: str = Field(min_length=1)
    changed_inputs: list[DataModelEntry] = Field(default_factory=list)
    send_data_model: bool = True


class VisualSurfaceSnapshot(BaseModel):
    """Serializable complete snapshot of one Visual surface used for checkpoint hydration and visual history."""

    model_config = ConfigDict(extra="forbid")

    surface_id: SurfaceId
    catalog_id: str = Field(default="diversified.v2", min_length=1)
    mode: VisualMode = "lesson"
    title: str = Field(min_length=1)
    components: list[VisualComponent] = Field(min_length=1)
    data_model: list[DataModelEntry] = Field(default_factory=list)


VisualEnvelope = Annotated[
    CreateSurface | UpdateComponents | UpdateDataModel | DeleteSurface,
    Field(discriminator="kind"),
]

__all__ = [
    "AnnotationBinding",
    "Callout",
    "ChartMode",
    "ChartPointSpec",
    "ChartSeries",
    "ComparisonTable",
    "ComputedBinding",
    "ConceptSorter",
    "ControlGroup",
    "ControlKind",
    "CreateSurface",
    "DataBinding",
    "DataModelEntry",
    "DataModelValue",
    "DecisionPrompt",
    "DeleteSurface",
    "EquationBar",
    "EquationOperator",
    "EquationTerm",
    "FlowDiagram",
    "FlowEdgeSpec",
    "FlowLinkSpec",
    "FlowNodeSpec",
    "InputBinding",
    "MetricItem",
    "MetricStrip",
    "SemanticTone",
    "SorterCardSpec",
    "TableRowSpec",
    "TermSign",
    "UpdateComponents",
    "UpdateDataModel",
    "VisualAction",
    "VisualComponent",
    "VisualControl",
    "VisualEnvelope",
    "VisualMode",
    "VisualPrimitiveName",
    "VisualScalar",
    "VisualStage",
    "VisualSurfaceSnapshot",
]
