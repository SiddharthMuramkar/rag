"""Authoritative 10-primitive A2UI v1.0 catalog rules and cognitive caps for Visual surfaces (ADR-0001)."""

from __future__ import annotations

from dataclasses import dataclass

from core.domain.visuals import VisualMode, VisualPrimitiveName

VISUAL_CATALOG_ID = "diversified.v2"

_CHILD_PRIMITIVES: tuple[VisualPrimitiveName, ...] = (
    "MetricStrip",
    "EquationBar",
    "ComparisonTable",
    "ChartSeries",
    "ConceptSorter",
    "ControlGroup",
    "Callout",
    "FlowDiagram",
    "DecisionPrompt",
)


@dataclass(frozen=True)
class PrimitiveRule:
    """Composition rule for one A2UI v1.0 visual primitive."""

    name: VisualPrimitiveName
    is_root: bool
    allowed_parents: tuple[VisualPrimitiveName, ...]
    allowed_children: tuple[VisualPrimitiveName, ...]
    summary: str


@dataclass(frozen=True)
class CognitiveCap:
    """Cognitive load limits enforced on a VisualStage for a given layout mode."""

    mode: VisualMode
    max_stage_blocks: int
    max_controls: int
    recommended_controls: int


PRIMITIVE_RULES: dict[VisualPrimitiveName, PrimitiveRule] = {
    "VisualStage": PrimitiveRule(
        name="VisualStage",
        is_root=True,
        allowed_parents=(),
        allowed_children=_CHILD_PRIMITIVES,
        summary="Root-only focal frame arranging child blocks for one Lesson, Lab, or static Test exhibit.",
    ),
    "MetricStrip": PrimitiveRule(
        name="MetricStrip",
        is_root=False,
        allowed_parents=("VisualStage",),
        allowed_children=(),
        summary="Compact row of 1 to 4 deterministic KPI tiles bound to /computed/*.",
    ),
    "EquationBar": PrimitiveRule(
        name="EquationBar",
        is_root=False,
        allowed_parents=("VisualStage",),
        allowed_children=(),
        summary="Accounting or valuation identity bar comparing deterministic left and right terms.",
    ),
    "ComparisonTable": PrimitiveRule(
        name="ComparisonTable",
        is_root=False,
        allowed_parents=("VisualStage",),
        allowed_children=(),
        summary="Comparison or interactive SEC filing table with /computed/* cells and optional cross-row flow links.",
    ),
    "ChartSeries": PrimitiveRule(
        name="ChartSeries",
        is_root=False,
        allowed_parents=("VisualStage",),
        allowed_children=(),
        summary="Pure SVG chart primitive supporting grouped, waterfall, diverging, timeline, and line-curve modes.",
    ),
    "ConceptSorter": PrimitiveRule(
        name="ConceptSorter",
        is_root=False,
        allowed_parents=("VisualStage",),
        allowed_children=(),
        summary="Interactive classification board assigning line items into named statement or concept buckets.",
    ),
    "ControlGroup": PrimitiveRule(
        name="ControlGroup",
        is_root=False,
        allowed_parents=("VisualStage",),
        allowed_children=(),
        summary="Bounded cluster of sliders, toggles, segmented switches, or presets writing to /inputs/*.",
    ),
    "Callout": PrimitiveRule(
        name="Callout",
        is_root=False,
        allowed_parents=("VisualStage",),
        allowed_children=(),
        summary="Concise semantic callout bound to static copy or a Tutor /annotations/* pointer.",
    ),
    "FlowDiagram": PrimitiveRule(
        name="FlowDiagram",
        is_root=False,
        allowed_parents=("VisualStage",),
        allowed_children=(),
        summary="2 to 5 node causal diagram linking operational events to accounting or cash-flow outputs.",
    ),
    "DecisionPrompt": PrimitiveRule(
        name="DecisionPrompt",
        is_root=False,
        allowed_parents=("VisualStage",),
        allowed_children=(),
        summary="Real-World Lab verdict commitment prompt pinning 2 to 3 /computed/* evidence pills and a falsifier.",
    ),
}

COGNITIVE_CAPS: dict[VisualMode, CognitiveCap] = {
    "lesson": CognitiveCap(mode="lesson", max_stage_blocks=4, max_controls=3, recommended_controls=2),
    "lab": CognitiveCap(mode="lab", max_stage_blocks=6, max_controls=6, recommended_controls=4),
    "assessment": CognitiveCap(mode="assessment", max_stage_blocks=4, max_controls=3, recommended_controls=2),
}

INITIAL_MACRO_NAMES: tuple[str, ...] = (
    "clinic_scenario",
    "three_statements",
    "accrual_vs_cash",
    "statement_sorter",
    "accounting_cleanup",
    "ratio_stress",
    "lab_workspace",
)


def list_primitive_names() -> tuple[VisualPrimitiveName, ...]:
    """Return the canonical ordered tuple of all 10 registered A2UI visual primitives."""
    return tuple(PRIMITIVE_RULES.keys())


def get_primitive_rule(name: VisualPrimitiveName) -> PrimitiveRule:
    """Return the composition rule for a registered visual primitive."""
    return PRIMITIVE_RULES[name]


def get_cognitive_cap(mode: VisualMode) -> CognitiveCap:
    """Return the stage-block and control caps enforced for a layout mode."""
    return COGNITIVE_CAPS[mode]
