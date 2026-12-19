"""RFC 6901 @path binding models and shared visual literal types for A2UI v1.0 wire contracts."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

VisualMode = Literal["lesson", "lab", "assessment"]
SemanticTone = Literal["neutral", "positive", "negative", "warning", "info"]
ChartMode = Literal["grouped", "waterfall", "diverging", "timeline", "line_curve"]
ControlKind = Literal["slider", "toggle", "segmented", "preset"]
EquationOperator = Literal["=", "+", "-", "x", "/"]
TermSign = Literal["+", "-"]
VisualPrimitiveName = Literal[
    "VisualStage",
    "MetricStrip",
    "EquationBar",
    "ComparisonTable",
    "ChartSeries",
    "ConceptSorter",
    "ControlGroup",
    "Callout",
    "FlowDiagram",
    "DecisionPrompt",
]

DATA_PATH_PATTERN = r"^/(?:inputs|computed|annotations)/[A-Za-z0-9_~.-]+(?:/[A-Za-z0-9_~.-]+)*$"
COMPUTED_PATH_PATTERN = r"^/computed/[A-Za-z0-9_~.-]+(?:/[A-Za-z0-9_~.-]+)*$"
INPUT_PATH_PATTERN = r"^/inputs/[A-Za-z0-9_~.-]+(?:/[A-Za-z0-9_~.-]+)*$"
ANNOTATION_PATH_PATTERN = r"^/annotations/[A-Za-z0-9_~.-]+(?:/[A-Za-z0-9_~.-]+)*$"


class DataBinding(BaseModel):
    """An A2UI v1.0 RFC 6901 @path binding addressing /inputs/*, /computed/*, or /annotations/*."""

    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    path: str = Field(alias="@path", pattern=DATA_PATH_PATTERN)


class ComputedBinding(BaseModel):
    """A read-only @path binding restricted strictly to server-computed /computed/* financial figures."""

    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    path: str = Field(alias="@path", pattern=COMPUTED_PATH_PATTERN)


class InputBinding(BaseModel):
    """A learner-editable @path binding restricted strictly to /inputs/* control paths."""

    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    path: str = Field(alias="@path", pattern=INPUT_PATH_PATTERN)


class AnnotationBinding(BaseModel):
    """A Tutor-owned @path binding restricted strictly to /annotations/* callouts, highlights, and reveals."""

    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    path: str = Field(alias="@path", pattern=ANNOTATION_PATH_PATTERN)
