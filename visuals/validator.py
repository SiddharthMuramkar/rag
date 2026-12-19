"""Structural composition, cognitive-cap, and /computed/* binding validation for A2UI Visual surfaces."""

from __future__ import annotations

from collections.abc import Sequence

from pydantic import BaseModel

from core.domain.visuals import (
    ComparisonTable,
    ComputedBinding,
    ControlGroup,
    FlowDiagram,
    VisualComponent,
    VisualMode,
    VisualStage,
    VisualSurfaceSnapshot,
)
from visuals.catalog import get_cognitive_cap, get_primitive_rule


class VisualValidationError(ValueError):
    """Raised when a Visual component tree or surface snapshot violates composition or binding rules."""

    def __init__(self, issues: Sequence[str]) -> None:
        self.issues = tuple(issues)
        super().__init__("; ".join(self.issues))


def _iter_computed_paths(component: VisualComponent) -> list[str]:
    paths: list[str] = []

    def _collect(value: object) -> None:
        if isinstance(value, ComputedBinding):
            paths.append(value.path)
        elif isinstance(value, list):
            for entry in value:
                _collect(entry)
        elif isinstance(value, BaseModel):
            for field_name in type(value).model_fields:
                _collect(getattr(value, field_name))

    _collect(component)
    return paths


def _validate_component_internals(component: VisualComponent, issues: list[str]) -> None:
    if isinstance(component, ComparisonTable):
        expected_cells = len(component.columns) - 1
        row_ids = {row.row_id for row in component.rows}
        for row in component.rows:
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
    elif isinstance(component, FlowDiagram):
        node_ids = {node.node_id for node in component.nodes}
        for edge in component.edges:
            if edge.from_node_id not in node_ids or edge.to_node_id not in node_ids:
                issues.append(
                    f"FlowDiagram {component.id!r} edge references unknown node "
                    f"{edge.from_node_id!r} -> {edge.to_node_id!r}"
                )


def validate_surface_components(
    components: Sequence[VisualComponent],
    *,
    mode: VisualMode | None = None,
) -> VisualStage:
    """Validate flat A2UI component composition, root uniqueness, cognitive caps, and internal references."""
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
        if child.component not in stage_rule.allowed_children:
            issues.append(f"VisualStage {root.id!r} cannot contain child primitive {child.component!r}")
        if isinstance(child, ControlGroup):
            control_count += len(child.controls)
        _validate_component_internals(child, issues)

    for comp_id, comp in by_id.items():
        if comp is not root and comp_id not in seen_children:
            issues.append(f"orphan component {comp_id!r} is not referenced by VisualStage {root.id!r}")

    if control_count > cap.max_controls:
        issues.append(f"{effective_mode} surface allows at most {cap.max_controls} controls (got {control_count})")

    if issues:
        raise VisualValidationError(issues)
    return root


def validate_snapshot(
    snapshot: VisualSurfaceSnapshot,
    *,
    require_bound_paths: bool = True,
) -> VisualStage:
    """Validate a complete VisualSurfaceSnapshot including data-model path uniqueness and /computed/* coverage."""
    root = validate_surface_components(snapshot.components, mode=snapshot.mode)
    issues: list[str] = []

    present_paths: set[str] = set()
    for entry in snapshot.data_model:
        if entry.path in present_paths:
            issues.append(f"duplicate data_model path {entry.path!r}")
        present_paths.add(entry.path)

    if require_bound_paths:
        for comp in snapshot.components:
            for bound_path in _iter_computed_paths(comp):
                if bound_path not in present_paths:
                    issues.append(f"component {comp.id!r} binds missing computed path {bound_path!r}")

    if issues:
        raise VisualValidationError(issues)
    return root
