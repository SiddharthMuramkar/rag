"""Structural composition, cognitive-cap, RFC 6901, and /computed/* binding validation for A2UI surfaces."""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from typing import Any

from pydantic import TypeAdapter, ValidationError

from core.domain.visuals import (
    AnnotationBinding,
    Callout,
    ComparisonTable,
    ConceptSorter,
    ControlGroup,
    DecisionPrompt,
    FlowDiagram,
    VisualComponent,
    VisualMode,
    VisualStage,
    VisualSurfaceSnapshot,
)
from visuals.catalog import VISUAL_CATALOG_ID, get_cognitive_cap, get_primitive_rule
from visuals.pointers import iter_typed_bindings, parse_json_pointer, validate_component_bindings

_COMPONENT_ADAPTER: TypeAdapter[VisualComponent] = TypeAdapter(VisualComponent)


class VisualValidationError(ValueError):
    """Raised when a Visual component tree or surface snapshot violates composition or binding rules."""

    def __init__(self, issues: Sequence[str]) -> None:
        self.issues = tuple(issues)
        super().__init__("; ".join(self.issues))


def _format_pydantic_error(err: ValidationError) -> list[str]:
    return [
        f"{'.'.join(str(p) for p in item.get('loc', ()))}: {item.get('msg', 'validation error')}"
        if item.get("loc")
        else str(item.get("msg", "validation error"))
        for item in err.errors()
    ]


def parse_visual_component(payload: Mapping[str, Any]) -> VisualComponent:
    """Strictly parse a raw dict into a typed VisualComponent, rejecting literal numeric output values."""
    try:
        comp = _COMPONENT_ADAPTER.validate_python(payload)
    except ValidationError as err:
        raise VisualValidationError(_format_pydantic_error(err)) from err
    issues: list[str] = []
    validate_component_bindings(comp, issues)
    _validate_component_internals(comp, issues, seen_control_ids=set(), seen_input_paths=set())
    if issues:
        raise VisualValidationError(issues)
    return comp


def parse_visual_snapshot(
    payload: Mapping[str, Any],
    *,
    require_bound_paths: bool = True,
) -> VisualSurfaceSnapshot:
    """Strictly parse a raw dict into a validated VisualSurfaceSnapshot."""
    try:
        snapshot = VisualSurfaceSnapshot.model_validate(payload)
    except ValidationError as err:
        raise VisualValidationError(_format_pydantic_error(err)) from err
    validate_snapshot(snapshot, require_bound_paths=require_bound_paths)
    return snapshot


def _validate_table(component: ComparisonTable, issues: list[str]) -> None:
    expected_cells = len(component.columns) - 1
    row_ids: set[str] = set()
    for row in component.rows:
        if row.row_id in row_ids:
            issues.append(f"ComparisonTable {component.id!r} has duplicate row_id {row.row_id!r}")
        row_ids.add(row.row_id)
        if len(row.cells) != expected_cells:
            issues.append(
                f"ComparisonTable {component.id!r} row {row.row_id!r} has {len(row.cells)} cells "
                f"(expected {expected_cells} for {len(component.columns)} columns)"
            )
    for link in component.flow_links:
        if link.from_row_id not in row_ids or link.to_row_id not in row_ids:
            issues.append(
                f"ComparisonTable {component.id!r} flow_link references unknown row "
                f"{link.from_row_id!r} -> {link.to_row_id!r}"
            )
        elif link.from_row_id == link.to_row_id:
            issues.append(f"ComparisonTable {component.id!r} flow_link self-loop on {link.from_row_id!r}")


def _validate_controls(
    component: ControlGroup,
    issues: list[str],
    *,
    seen_control_ids: set[str],
    seen_input_paths: set[str],
) -> None:
    for ctrl in component.controls:
        if ctrl.control_id in seen_control_ids:
            issues.append(f"duplicate control_id {ctrl.control_id!r} across surface")
        seen_control_ids.add(ctrl.control_id)
        if ctrl.binding.path in seen_input_paths:
            issues.append(f"duplicate input binding {ctrl.binding.path!r} on control {ctrl.control_id!r}")
        seen_input_paths.add(ctrl.binding.path)
        if ctrl.control_kind == "slider":
            if ctrl.min_value is not None and ctrl.max_value is not None and ctrl.min_value >= ctrl.max_value:
                issues.append(
                    f"slider {ctrl.control_id!r} requires min_value < max_value ({ctrl.min_value} >= {ctrl.max_value})"
                )
            if ctrl.step is not None and ctrl.step <= 0:
                issues.append(f"slider {ctrl.control_id!r} requires step > 0 (got {ctrl.step})")
        elif ctrl.control_kind in ("segmented", "preset"):
            if len(ctrl.options) < 2:
                issues.append(f"{ctrl.control_kind} control {ctrl.control_id!r} requires at least 2 options")
            elif len(set(ctrl.options)) != len(ctrl.options) or any(not opt.strip() for opt in ctrl.options):
                issues.append(f"{ctrl.control_kind} control {ctrl.control_id!r} options must be unique and non-empty")


def _validate_component_internals(
    component: VisualComponent,
    issues: list[str],
    *,
    seen_control_ids: set[str],
    seen_input_paths: set[str],
) -> None:
    if isinstance(component, ComparisonTable):
        _validate_table(component, issues)
    elif isinstance(component, FlowDiagram):
        node_ids: set[str] = set()
        for node in component.nodes:
            if node.node_id in node_ids:
                issues.append(f"FlowDiagram {component.id!r} has duplicate node_id {node.node_id!r}")
            node_ids.add(node.node_id)
        for edge in component.edges:
            if edge.from_node_id not in node_ids or edge.to_node_id not in node_ids:
                issues.append(
                    f"FlowDiagram {component.id!r} edge references unknown node {edge.from_node_id!r} -> {edge.to_node_id!r}"
                )
    elif isinstance(component, ConceptSorter):
        if len(set(component.buckets)) != len(component.buckets):
            issues.append(f"ConceptSorter {component.id!r} has duplicate bucket names")
        card_ids: set[str] = set()
        for card in component.cards:
            if card.card_id in card_ids:
                issues.append(f"ConceptSorter {component.id!r} has duplicate card_id {card.card_id!r}")
            card_ids.add(card.card_id)
            if card.binding.path in seen_input_paths:
                issues.append(f"duplicate input binding {card.binding.path!r} on card {card.card_id!r}")
            seen_input_paths.add(card.binding.path)
    elif isinstance(component, ControlGroup):
        _validate_controls(component, issues, seen_control_ids=seen_control_ids, seen_input_paths=seen_input_paths)
    elif isinstance(component, DecisionPrompt):
        if len(set(component.verdict_options)) != len(component.verdict_options):
            issues.append(f"DecisionPrompt {component.id!r} has duplicate verdict_options")
        if component.verdict_binding.path == component.falsifier_binding.path:
            issues.append(f"DecisionPrompt {component.id!r} verdict_binding and falsifier_binding must be distinct")
        for input_path in (component.verdict_binding.path, component.falsifier_binding.path):
            if input_path in seen_input_paths:
                issues.append(f"duplicate input binding {input_path!r} on DecisionPrompt {component.id!r}")
            seen_input_paths.add(input_path)


def validate_surface_components(
    components: Sequence[VisualComponent],
    *,
    mode: VisualMode | None = None,
) -> VisualStage:
    """Validate flat A2UI component composition, root uniqueness, cognitive caps, RFC 6901, and refs."""
    issues: list[str] = []
    by_id: dict[str, VisualComponent] = {}
    roots: list[VisualStage] = []

    for comp in components:
        if comp.id in by_id:
            issues.append(f"duplicate component id {comp.id!r}")
        by_id[comp.id] = comp
        if isinstance(comp, VisualStage):
            roots.append(comp)

    if len(roots) != 1:
        issues.append(f"surface must contain exactly one VisualStage root (found {len(roots)})")
        raise VisualValidationError(issues)

    root = roots[0]
    effective_mode = mode or root.mode
    if mode is not None and root.mode != mode:
        issues.append(f"VisualStage mode {root.mode!r} does not match expected mode {mode!r}")

    cap = get_cognitive_cap(effective_mode)
    stage_rule = get_primitive_rule("VisualStage")
    if len(root.children) > cap.max_stage_blocks:
        issues.append(
            f"{effective_mode} VisualStage {root.id!r} allows at most {cap.max_stage_blocks} child blocks "
            f"(got {len(root.children)})"
        )

    seen_children: set[str] = set()
    seen_control_ids: set[str] = set()
    seen_input_paths: set[str] = set()
    control_count = 0
    for child_id in root.children:
        if child_id in seen_children:
            issues.append(f"VisualStage {root.id!r} lists duplicate child {child_id!r}")
            continue
        seen_children.add(child_id)
        child = by_id.get(child_id)
        if child is None:
            issues.append(f"VisualStage {root.id!r} references unknown child {child_id!r}")
            continue
        child_rule = get_primitive_rule(child.component)
        if child.component not in stage_rule.allowed_children or "VisualStage" not in child_rule.allowed_parents:
            issues.append(f"VisualStage {root.id!r} cannot contain child primitive {child.component!r}")
        if isinstance(child, ControlGroup):
            control_count += len(child.controls)
        validate_component_bindings(child, issues)
        _validate_component_internals(
            child, issues, seen_control_ids=seen_control_ids, seen_input_paths=seen_input_paths
        )

    for comp_id, comp in by_id.items():
        if comp is not root and comp_id not in seen_children:
            issues.append(f"orphan component {comp_id!r} is not referenced by VisualStage {root.id!r}")

    if control_count > cap.max_controls:
        issues.append(f"{effective_mode} surface allows at most {cap.max_controls} controls (got {control_count})")

    if issues:
        raise VisualValidationError(issues)
    return root


def _has_non_finite(value: Any) -> bool:
    if isinstance(value, float):
        return not math.isfinite(value)
    if isinstance(value, list):
        return any(isinstance(item, float) and not math.isfinite(item) for item in value)
    return False


def validate_snapshot(
    snapshot: VisualSurfaceSnapshot,
    *,
    require_bound_paths: bool = True,
) -> VisualStage:
    """Validate a complete VisualSurfaceSnapshot including catalog_id, RFC 6901 paths, and bindings."""
    root = validate_surface_components(snapshot.components, mode=snapshot.mode)
    issues: list[str] = []

    if snapshot.catalog_id != VISUAL_CATALOG_ID:
        issues.append(f"snapshot catalog_id {snapshot.catalog_id!r} must match {VISUAL_CATALOG_ID!r}")

    present_paths: set[str] = set()
    for entry in snapshot.data_model:
        try:
            parse_json_pointer(entry.path)
        except ValueError as err:
            issues.append(str(err))
        if entry.path in present_paths:
            issues.append(f"duplicate data_model path {entry.path!r}")
        if _has_non_finite(entry.value):
            issues.append(f"data_model path {entry.path!r} contains non-finite numeric value")
        present_paths.add(entry.path)

    if require_bound_paths:
        for comp in snapshot.components:
            for bound_path, expected_ns in iter_typed_bindings(comp):
                if expected_ns == "computed" and bound_path not in present_paths:
                    issues.append(f"component {comp.id!r} binds missing computed path {bound_path!r}")
            if isinstance(comp, Callout) and isinstance(comp.body, AnnotationBinding):
                if comp.body.path not in present_paths:
                    issues.append(f"Callout {comp.id!r} binds missing annotation path {comp.body.path!r}")

    if issues:
        raise VisualValidationError(issues)
    return root
