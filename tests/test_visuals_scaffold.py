"""Unit tests for the pure visuals/ package catalog, composition caps, and surface validation."""

from __future__ import annotations

import pytest

from core.domain import (
    Callout,
    ComparisonTable,
    ComputedBinding,
    ControlGroup,
    DataModelEntry,
    FlowDiagram,
    InputBinding,
    MetricStrip,
    VisualStage,
    VisualSurfaceSnapshot,
)
from core.domain.visuals import (
    FlowEdgeSpec,
    FlowLinkSpec,
    FlowNodeSpec,
    MetricItem,
    TableRowSpec,
    VisualControl,
)
from visuals import (
    COGNITIVE_CAPS,
    INITIAL_MACRO_NAMES,
    VISUAL_CATALOG_ID,
    VisualValidationError,
    get_cognitive_cap,
    get_primitive_rule,
    list_primitive_names,
    validate_snapshot,
    validate_surface_components,
)


def _control(idx: int) -> VisualControl:
    return VisualControl(
        control_id=f"ctrl.item_{idx}",
        control_kind="slider",
        label=f"Input {idx}",
        binding=InputBinding(path=f"/inputs/val_{idx}"),
        min_value=0,
        max_value=100,
        step=5,
    )


def test_visual_catalog_lists_all_10_primitives_and_cognitive_caps() -> None:
    assert VISUAL_CATALOG_ID == "diversified.v2"
    names = list_primitive_names()
    assert len(names) == 10
    assert set(names) == {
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
    }
    stage_rule = get_primitive_rule("VisualStage")
    assert stage_rule.is_root is True
    assert stage_rule.allowed_parents == ()
    assert "MetricStrip" in stage_rule.allowed_children
    assert "VisualStage" not in stage_rule.allowed_children

    metric_rule = get_primitive_rule("MetricStrip")
    assert metric_rule.is_root is False
    assert metric_rule.allowed_parents == ("VisualStage",)
    assert metric_rule.allowed_children == ()

    assert get_cognitive_cap("lesson").max_stage_blocks == 4
    assert get_cognitive_cap("lesson").max_controls == 3
    assert COGNITIVE_CAPS["lab"].max_stage_blocks == 6
    assert COGNITIVE_CAPS["lab"].max_controls == 6
    assert "clinic_scenario" in INITIAL_MACRO_NAMES
    assert "lab_workspace" in INITIAL_MACRO_NAMES


def test_validate_surface_components_enforces_root_tree_and_cognitive_caps() -> None:
    valid = [
        VisualStage(id="stage_main", title="Clinic Overview", mode="lesson", children=["metrics_1", "ctrl_1"]),
        MetricStrip(
            id="metrics_1",
            items=[MetricItem(label="Cash", value=ComputedBinding(path="/computed/cash"))],
        ),
        ControlGroup(id="ctrl_1", controls=[_control(1), _control(2)]),
    ]
    root = validate_surface_components(valid)
    assert root.id == "stage_main"

    # Lesson mode rejects > 4 stage blocks.
    too_many_blocks = [
        VisualStage(
            id="stage_main",
            title="Too Busy",
            mode="lesson",
            children=["c_1", "c_2", "c_3", "c_4", "c_5"],
        ),
        Callout(id="c_1", body="One"),
        Callout(id="c_2", body="Two"),
        Callout(id="c_3", body="Three"),
        Callout(id="c_4", body="Four"),
        Callout(id="c_5", body="Five"),
    ]
    with pytest.raises(VisualValidationError, match="at most 4"):
        validate_surface_components(too_many_blocks)

    # Lesson mode rejects > 3 controls; lab mode allows up to 6.
    four_controls_lesson = [
        VisualStage(id="stage_main", title="Controls", mode="lesson", children=["ctrl_1"]),
        ControlGroup(id="ctrl_1", controls=[_control(1), _control(2), _control(3), _control(4)]),
    ]
    with pytest.raises(VisualValidationError, match="at most 3 controls"):
        validate_surface_components(four_controls_lesson)

    four_controls_lab = [
        VisualStage(id="stage_main", title="Lab Controls", mode="lab", children=["ctrl_1"]),
        ControlGroup(id="ctrl_1", controls=[_control(1), _control(2), _control(3), _control(4)]),
    ]
    assert validate_surface_components(four_controls_lab, mode="lab").mode == "lab"

    # Rejects dangling child, orphan component, duplicate IDs, and multiple roots.
    with pytest.raises(VisualValidationError, match="unknown child"):
        validate_surface_components(
            [VisualStage(id="stage_main", title="Missing Child", mode="lesson", children=["missing_1"])]
        )
    with pytest.raises(VisualValidationError, match="orphan"):
        validate_surface_components(
            [
                VisualStage(id="stage_main", title="Orphan", mode="lesson", children=["c_1"]),
                Callout(id="c_1", body="Attached"),
                Callout(id="c_2", body="Detached"),
            ]
        )
    with pytest.raises(VisualValidationError, match="duplicate"):
        validate_surface_components(
            [
                VisualStage(id="stage_main", title="Dup", mode="lesson", children=["c_1"]),
                Callout(id="c_1", body="First"),
                Callout(id="c_1", body="Second"),
            ]
        )


def test_validate_surface_checks_table_columns_flow_links_and_snapshot_bindings() -> None:
    bad_table = [
        VisualStage(id="stage_main", title="Table", mode="lesson", children=["tbl_1"]),
        ComparisonTable(
            id="tbl_1",
            columns=["Line", "Clinic", "Peer"],
            rows=[
                TableRowSpec(
                    row_id="row.rev",
                    label="Revenue",
                    cells=[ComputedBinding(path="/computed/rev")],
                )
            ],
            flow_links=[FlowLinkSpec(from_row_id="row.rev", to_row_id="row.missing")],
        ),
    ]
    with pytest.raises(VisualValidationError, match="cells"):
        validate_surface_components(bad_table)

    bad_flow = [
        VisualStage(id="stage_main", title="Flow", mode="lesson", children=["flow_1"]),
        FlowDiagram(
            id="flow_1",
            nodes=[
                FlowNodeSpec(node_id="node.a", label="A"),
                FlowNodeSpec(node_id="node.b", label="B"),
            ],
            edges=[FlowEdgeSpec(from_node_id="node.a", to_node_id="node.missing")],
        ),
    ]
    with pytest.raises(VisualValidationError, match="unknown node"):
        validate_surface_components(bad_flow)

    snapshot = VisualSurfaceSnapshot(
        surface_id="surf.clinic_01",
        mode="lesson",
        title="Clinic View",
        components=[
            VisualStage(id="stage_main", title="Clinic View", mode="lesson", children=["metrics_1"]),
            MetricStrip(
                id="metrics_1",
                items=[MetricItem(label="Cash", value=ComputedBinding(path="/computed/cash"))],
            ),
        ],
        data_model=[DataModelEntry(path="/computed/cash", value=500.0)],
    )
    assert validate_snapshot(snapshot).id == "stage_main"

    missing_computed = snapshot.model_copy(update={"data_model": []})
    with pytest.raises(VisualValidationError, match="/computed/cash"):
        validate_snapshot(missing_computed)

    dup_entries = snapshot.model_copy(
        update={
            "data_model": [
                DataModelEntry(path="/computed/cash", value=500.0),
                DataModelEntry(path="/computed/cash", value=600.0),
            ]
        }
    )
    with pytest.raises(VisualValidationError, match="duplicate data_model path"):
        validate_snapshot(dup_entries)
