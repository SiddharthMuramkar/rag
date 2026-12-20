"""Strict A2UI v1.0 wire envelope models for server-driven Visual surfaces (ADR-0001)."""

import math
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from core.domain.ids import ComponentId, SurfaceId
from core.domain.visual_bindings import (
    DATA_PATH_PATTERN,
    FORBIDDEN_POINTER_SEGMENTS,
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
    validate_safe_pointer_path,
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

MAX_COMPONENTS_PER_SURFACE = 64
MAX_DATA_MODEL_ENTRIES = 256
MAX_CHANGED_INPUTS = 64
MAX_STRING_VALUE_LEN = 4096
MAX_LIST_VALUE_LEN = 256


def _validate_visual_scalar(val: VisualScalar) -> None:
    if isinstance(val, float) and not math.isfinite(val):
        raise ValueError("data model numeric values must be finite")
    if isinstance(val, str) and len(val) > MAX_STRING_VALUE_LEN:
        raise ValueError(f"data model string value exceeds {MAX_STRING_VALUE_LEN} characters")


class DataModelEntry(BaseModel):
    """One strictly typed RFC 6901 JSON Pointer entry written into a Visual surface data model."""

    model_config = ConfigDict(extra="forbid")

    path: str = Field(pattern=DATA_PATH_PATTERN)
    value: DataModelValue

    @field_validator("path")
    @classmethod
    def _reject_forbidden_segments(cls, value: str) -> str:
        return validate_safe_pointer_path(value)

    @field_validator("value")
    @classmethod
    def _validate_value_bounds(cls, value: DataModelValue) -> DataModelValue:
        if isinstance(value, list):
            if len(value) > MAX_LIST_VALUE_LEN:
                raise ValueError(f"data model list value exceeds {MAX_LIST_VALUE_LEN} items")
            for item in value:
                _validate_visual_scalar(item)
        else:
            _validate_visual_scalar(value)
        return value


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
    components: list[VisualComponent] = Field(min_length=1, max_length=MAX_COMPONENTS_PER_SURFACE)


class UpdateDataModel(BaseModel):
    """A2UI v1.0 wire message patching /inputs/*, /computed/*, or /annotations/* data-model entries."""

    model_config = ConfigDict(extra="forbid")

    kind: Literal["updateDataModel"] = "updateDataModel"
    surface_id: SurfaceId
    entries: list[DataModelEntry] = Field(min_length=1, max_length=MAX_DATA_MODEL_ENTRIES)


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
    changed_inputs: list[DataModelEntry] = Field(default_factory=list, max_length=MAX_CHANGED_INPUTS)
    send_data_model: bool = True


class VisualSurfaceSnapshot(BaseModel):
    """Serializable complete snapshot of one Visual surface used for checkpoint hydration and visual history."""

    model_config = ConfigDict(extra="forbid")

    surface_id: SurfaceId
    catalog_id: str = Field(default="diversified.v2", min_length=1)
    mode: VisualMode = "lesson"
    title: str = Field(min_length=1)
    components: list[VisualComponent] = Field(min_length=1, max_length=MAX_COMPONENTS_PER_SURFACE)
    data_model: list[DataModelEntry] = Field(default_factory=list, max_length=MAX_DATA_MODEL_ENTRIES)


VisualEnvelope = Annotated[
    CreateSurface | UpdateComponents | UpdateDataModel | DeleteSurface,
    Field(discriminator="kind"),
]

__all__ = [
    "FORBIDDEN_POINTER_SEGMENTS",
    "MAX_CHANGED_INPUTS",
    "MAX_COMPONENTS_PER_SURFACE",
    "MAX_DATA_MODEL_ENTRIES",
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
    "validate_safe_pointer_path",
]
