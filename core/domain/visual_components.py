"""Ten strictly typed A2UI v1.0 visual primitive component contracts (ADR-0001)."""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

from core.domain.ids import ComponentId, SlugId
from core.domain.visual_bindings import (
    AnnotationBinding,
    ChartMode,
    ComputedBinding,
    ControlKind,
    EquationOperator,
    InputBinding,
    SemanticTone,
    TermSign,
    VisualMode,
)


class VisualStage(BaseModel):
    """Root-only calm focal frame arranging a bounded list of child visual blocks for a Lesson or Lab."""

    model_config = ConfigDict(extra="forbid")

    component: Literal["VisualStage"] = "VisualStage"
    id: ComponentId
    title: str = Field(min_length=1)
    subtitle: str | None = None
    mode: VisualMode = "lesson"
    children: list[ComponentId] = Field(min_length=1, max_length=6)


class MetricItem(BaseModel):
    """One deterministic headline KPI cell bound strictly to /computed/* data-model paths."""

    model_config = ConfigDict(extra="forbid")

    label: str = Field(min_length=1)
    value: ComputedBinding
    delta: ComputedBinding | None = None
    unit: str | None = None
    tone: SemanticTone = "neutral"


class MetricStrip(BaseModel):
    """A compact horizontal strip of 1 to 4 deterministic KPI tiles inside a VisualStage."""

    model_config = ConfigDict(extra="forbid")

    component: Literal["MetricStrip"] = "MetricStrip"
    id: ComponentId
    items: list[MetricItem] = Field(min_length=1, max_length=4)


class EquationTerm(BaseModel):
    """One signed right-hand-side term inside an EquationBar bound strictly to /computed/*."""

    model_config = ConfigDict(extra="forbid")

    label: str = Field(min_length=1)
    value: ComputedBinding
    sign: TermSign = "+"


class EquationBar(BaseModel):
    """A visual accounting or valuation identity bar displaying deterministic left and right sides."""

    model_config = ConfigDict(extra="forbid")

    component: Literal["EquationBar"] = "EquationBar"
    id: ComponentId
    left_label: str = Field(min_length=1)
    left_value: ComputedBinding
    operator: EquationOperator = "="
    right_terms: list[EquationTerm] = Field(min_length=1, max_length=4)
    balanced: ComputedBinding | None = None


class TableRowSpec(BaseModel):
    """One deterministic comparison or filing table row with /computed/* cell bindings and optional tagging."""

    model_config = ConfigDict(extra="forbid")

    row_id: SlugId
    label: str = Field(min_length=1)
    cells: list[ComputedBinding] = Field(min_length=1)
    taggable: bool = False
    highlight: AnnotationBinding | None = None


class FlowLinkSpec(BaseModel):
    """A visual cross-statement link connecting two rows inside a ComparisonTable."""

    model_config = ConfigDict(extra="forbid")

    from_row_id: SlugId
    to_row_id: SlugId
    label: str | None = None


class ComparisonTable(BaseModel):
    """A side-by-side comparison or interactive SEC filing table whose numeric cells bind strictly to /computed/*."""

    model_config = ConfigDict(extra="forbid")

    component: Literal["ComparisonTable"] = "ComparisonTable"
    id: ComponentId
    title: str | None = None
    columns: list[str] = Field(min_length=2)
    rows: list[TableRowSpec] = Field(min_length=1)
    flow_links: list[FlowLinkSpec] = Field(default_factory=list)


class ChartPointSpec(BaseModel):
    """One plotted series datum bound strictly to a /computed/* numeric path."""

    model_config = ConfigDict(extra="forbid")

    label: str = Field(min_length=1)
    value: ComputedBinding
    series: str | None = None


class ChartSeries(BaseModel):
    """A pure SVG chart primitive supporting grouped, waterfall, diverging, timeline, and line-curve modes."""

    model_config = ConfigDict(extra="forbid")

    component: Literal["ChartSeries"] = "ChartSeries"
    id: ComponentId
    title: str | None = None
    chart_mode: ChartMode
    points: list[ChartPointSpec] = Field(min_length=1)


class SorterCardSpec(BaseModel):
    """One sortable line-item card whose learner-selected bucket binds to /inputs/*."""

    model_config = ConfigDict(extra="forbid")

    card_id: SlugId
    label: str = Field(min_length=1)
    binding: InputBinding


class ConceptSorter(BaseModel):
    """An interactive classification board letting a Learner assign line items into named buckets."""

    model_config = ConfigDict(extra="forbid")

    component: Literal["ConceptSorter"] = "ConceptSorter"
    id: ComponentId
    prompt: str = Field(min_length=1)
    buckets: list[str] = Field(min_length=2)
    cards: list[SorterCardSpec] = Field(min_length=1)


class VisualControl(BaseModel):
    """One slider, toggle, segmented switch, or preset selector bound strictly to an /inputs/* path."""

    model_config = ConfigDict(extra="forbid")

    control_id: SlugId
    control_kind: ControlKind
    label: str = Field(min_length=1)
    binding: InputBinding
    min_value: float | None = None
    max_value: float | None = None
    step: float | None = None
    unit: str | None = None
    options: list[str] = Field(default_factory=list)


class ControlGroup(BaseModel):
    """A bounded cluster of Learner controls updating local /inputs/* state with zero per-tick LLM calls."""

    model_config = ConfigDict(extra="forbid")

    component: Literal["ControlGroup"] = "ControlGroup"
    id: ComponentId
    title: str | None = None
    controls: list[VisualControl] = Field(min_length=1, max_length=6)


class Callout(BaseModel):
    """A concise semantic callout displaying static copy or a Tutor /annotations/* pointer."""

    model_config = ConfigDict(extra="forbid")

    component: Literal["Callout"] = "Callout"
    id: ComponentId
    tone: SemanticTone = "info"
    title: str | None = None
    body: str | AnnotationBinding


class FlowNodeSpec(BaseModel):
    """One node in a 2 to 5 node FlowDiagram optionally bound to a /computed/* metric."""

    model_config = ConfigDict(extra="forbid")

    node_id: SlugId
    label: str = Field(min_length=1)
    value: ComputedBinding | None = None


class FlowEdgeSpec(BaseModel):
    """One directed causal link between two FlowDiagram nodes."""

    model_config = ConfigDict(extra="forbid")

    from_node_id: SlugId
    to_node_id: SlugId
    label: str | None = None


class FlowDiagram(BaseModel):
    """A concise 2 to 5 node causal diagram illustrating money, accounting, or cash-flow links."""

    model_config = ConfigDict(extra="forbid")

    component: Literal["FlowDiagram"] = "FlowDiagram"
    id: ComponentId
    nodes: list[FlowNodeSpec] = Field(min_length=2, max_length=5)
    edges: list[FlowEdgeSpec] = Field(default_factory=list)


class DecisionPrompt(BaseModel):
    """A Real-World Lab commitment prompt pairing a verdict, 2 to 3 /computed/* evidence pills, and a falsifier."""

    model_config = ConfigDict(extra="forbid")

    component: Literal["DecisionPrompt"] = "DecisionPrompt"
    id: ComponentId
    prompt: str = Field(min_length=1)
    verdict_options: list[str] = Field(min_length=2)
    verdict_binding: InputBinding
    evidence_paths: list[ComputedBinding] = Field(min_length=2, max_length=3)
    falsifier_binding: InputBinding
    action_name: str = Field(default="commit_decision", min_length=1)


VisualComponent = Annotated[
    VisualStage
    | MetricStrip
    | EquationBar
    | ComparisonTable
    | ChartSeries
    | ConceptSorter
    | ControlGroup
    | Callout
    | FlowDiagram
    | DecisionPrompt,
    Field(discriminator="component"),
]
