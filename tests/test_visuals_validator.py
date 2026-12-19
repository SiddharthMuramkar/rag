"""Tests for RFC 6901 JSON Pointer checks and strict A2UI v1.0 surface validation."""

from __future__ import annotations

import pytest

from core.domain import (
    AnnotationBinding,
    Callout,
    ChartSeries,
    ComparisonTable,
    ComputedBinding,
    ConceptSorter,
    ControlGroup,
    DataModelEntry,
    DecisionPrompt,
    EquationBar,
    FlowDiagram,
    InputBinding,
    MetricStrip,
    VisualStage,
    VisualSurfaceSnapshot,
)
from core.domain.visuals import (
    ChartPointSpec,
    EquationTerm,
    FlowNodeSpec,
    MetricItem,
    SorterCardSpec,
    TableRowSpec,
    VisualControl,
)
from visuals import (
    VISUAL_CATALOG_ID,
    VisualValidationError,
    escape_pointer_token,
    is_valid_rfc6901_pointer,
    make_pointer,
    parse_json_pointer,
    parse_visual_component,
    parse_visual_snapshot,
    pointer_namespace,
    validate_pointer_namespace,
    validate_snapshot,
    validate_surface_components,
)


def test_rfc6901_pointer_parsing_escaping_and_rejection() -> None:
    assert is_valid_rfc6901_pointer("/computed/cash") is True
    assert is_valid_rfc6901_pointer("/inputs/clinic_sales") is True
    assert is_valid_rfc6901_pointer("/annotations/r~1d_note") is True
    assert is_valid_rfc6901_pointer("/computed/margin~0adj") is True

    ns, segments = parse_json_pointer("/annotations/r~1d/tilde~01")
    assert ns == "annotations"
    # RFC 6901: ~1 decoded before ~0, so ~01 becomes "~1", not "/".
    assert segments == ("r/d", "tilde~1")
    assert pointer_namespace("/inputs/price") == "inputs"

    assert escape_pointer_token("r/d~adj") == "r~1d~0adj"
    assert make_pointer("computed", "r/d", "adj~1") == "/computed/r~1d/adj~01"

    validate_pointer_namespace("/computed/ebit", "computed")
    with pytest.raises(ValueError, match="expected namespace 'inputs'"):
        validate_pointer_namespace("/computed/ebit", "inputs")

    invalid_paths = [
        "",
        "computed/cash",
        "/",
        "/computed",
        "/computed/",
        "/computed//cash",
        "/other/cash",
        "/computed/bad~2escape",
        "/computed/trailing~",
        "/computed/has space",
    ]
    for bad in invalid_paths:
        assert is_valid_rfc6901_pointer(bad) is False, f"expected invalid: {bad}"
        with pytest.raises(ValueError):
            parse_json_pointer(bad)


def test_parse_visual_component_rejects_literal_numbers_and_wrong_namespaces() -> None:
    # Literal number in MetricStrip output slot must fail.
    with pytest.raises(VisualValidationError):
        parse_visual_component(
            {
                "component": "MetricStrip",
                "id": "metrics_1",
                "items": [{"label": "Cash", "value": 85000}],
            }
        )

    # /inputs/* in /computed/* output slot must fail.
    with pytest.raises(VisualValidationError):
        parse_visual_component(
            {
                "component": "EquationBar",
                "id": "eq_1",
                "left_label": "Assets",
                "left_value": {"@path": "/inputs/assets"},
                "right_terms": [{"label": "Equity", "value": {"@path": "/computed/equity"}}],
            }
        )

    # Literal number in ComparisonTable cell must fail.
    with pytest.raises(VisualValidationError):
        parse_visual_component(
            {
                "component": "ComparisonTable",
                "id": "tbl_1",
                "columns": ["Line", "FY25"],
                "rows": [{"row_id": "row.rev", "label": "Revenue", "cells": [303154]}],
            }
        )

    # Literal number in ChartSeries point must fail.
    with pytest.raises(VisualValidationError):
        parse_visual_component(
            {
                "component": "ChartSeries",
                "id": "chart_1",
                "chart_mode": "grouped",
                "points": [{"label": "Q1", "value": 12.5}],
            }
        )

    # /computed/* in ControlGroup input binding must fail.
    with pytest.raises(VisualValidationError):
        parse_visual_component(
            {
                "component": "ControlGroup",
                "id": "ctrl_1",
                "controls": [
                    {
                        "control_id": "ctrl.price",
                        "control_kind": "slider",
                        "label": "Price",
                        "binding": {"@path": "/computed/price"},
                    }
                ],
            }
        )

    # Valid /computed/* MetricStrip parses cleanly.
    comp = parse_visual_component(
        {
            "component": "MetricStrip",
            "id": "metrics_1",
            "items": [{"label": "Cash", "value": {"@path": "/computed/cash"}}],
        }
    )
    assert isinstance(comp, MetricStrip)
    assert comp.items[0].value.path == "/computed/cash"


def test_validator_rejects_bad_rfc6901_escapes_in_bindings_and_data_model() -> None:
    bad_binding_snap = VisualSurfaceSnapshot(
        surface_id="surf.bad_escape",
        mode="lesson",
        title="Bad Escape",
        components=[
            VisualStage(id="stage_main", title="Bad Escape", mode="lesson", children=["metrics_1"]),
            MetricStrip(
                id="metrics_1",
                items=[MetricItem(label="Cash", value=ComputedBinding(path="/computed/bad~2key"))],
            ),
        ],
        data_model=[DataModelEntry(path="/computed/bad~2key", value=100)],
    )
    with pytest.raises(VisualValidationError, match="RFC 6901"):
        validate_snapshot(bad_binding_snap)

    bad_dm_snap = VisualSurfaceSnapshot(
        surface_id="surf.bad_dm",
        mode="lesson",
        title="Bad DM",
        components=[
            VisualStage(id="stage_main", title="Bad DM", mode="lesson", children=["c_1"]),
            Callout(id="c_1", body="Note"),
        ],
        data_model=[DataModelEntry(path="/annotations/trailing~", value="hi")],
    )
    with pytest.raises(VisualValidationError, match="RFC 6901"):
        validate_snapshot(bad_dm_snap)


def test_validator_checks_control_bounds_options_and_duplicate_input_bindings() -> None:
    # Slider with min_value >= max_value rejected.
    bad_slider = [
        VisualStage(id="stage_main", title="Slider", mode="lesson", children=["ctrl_1"]),
        ControlGroup(
            id="ctrl_1",
            controls=[
                VisualControl(
                    control_id="ctrl.rate",
                    control_kind="slider",
                    label="Rate",
                    binding=InputBinding(path="/inputs/rate"),
                    min_value=10.0,
                    max_value=5.0,
                    step=1.0,
                )
            ],
        ),
    ]
    with pytest.raises(VisualValidationError, match="min_value"):
        validate_surface_components(bad_slider)

    # Slider with non-positive step rejected.
    bad_step = [
        VisualStage(id="stage_main", title="Step", mode="lesson", children=["ctrl_1"]),
        ControlGroup(
            id="ctrl_1",
            controls=[
                VisualControl(
                    control_id="ctrl.rate",
                    control_kind="slider",
                    label="Rate",
                    binding=InputBinding(path="/inputs/rate"),
                    min_value=0.0,
                    max_value=10.0,
                    step=0.0,
                )
            ],
        ),
    ]
    with pytest.raises(VisualValidationError, match="step"):
        validate_surface_components(bad_step)

    # Preset/segmented control with fewer than 2 options rejected.
    bad_preset = [
        VisualStage(id="stage_main", title="Preset", mode="lesson", children=["ctrl_1"]),
        ControlGroup(
            id="ctrl_1",
            controls=[
                VisualControl(
                    control_id="ctrl.preset",
                    control_kind="preset",
                    label="Scenario",
                    binding=InputBinding(path="/inputs/scenario"),
                    options=["Base"],
                )
            ],
        ),
    ]
    with pytest.raises(VisualValidationError, match="at least 2 options"):
        validate_surface_components(bad_preset)

    # Duplicate control_id or duplicate /inputs/* across two ControlGroups rejected.
    dup_inputs = [
        VisualStage(id="stage_main", title="Dup", mode="lesson", children=["ctrl_1", "ctrl_2"]),
        ControlGroup(
            id="ctrl_1",
            controls=[
                VisualControl(
                    control_id="ctrl.a",
                    control_kind="toggle",
                    label="A",
                    binding=InputBinding(path="/inputs/shared"),
                )
            ],
        ),
        ControlGroup(
            id="ctrl_2",
            controls=[
                VisualControl(
                    control_id="ctrl.b",
                    control_kind="toggle",
                    label="B",
                    binding=InputBinding(path="/inputs/shared"),
                )
            ],
        ),
    ]
    with pytest.raises(VisualValidationError, match="duplicate input binding"):
        validate_surface_components(dup_inputs)


def test_validator_checks_table_flow_sorter_decision_and_catalog_id() -> None:
    # Duplicate table row_id and self-loop flow_link.
    dup_rows = [
        VisualStage(id="stage_main", title="Rows", mode="lesson", children=["tbl_1"]),
        ComparisonTable(
            id="tbl_1",
            columns=["Line", "Value"],
            rows=[
                TableRowSpec(row_id="row.a", label="A", cells=[ComputedBinding(path="/computed/a")]),
                TableRowSpec(row_id="row.a", label="A2", cells=[ComputedBinding(path="/computed/b")]),
            ],
        ),
    ]
    with pytest.raises(VisualValidationError, match="duplicate row_id"):
        validate_surface_components(dup_rows)

    # Duplicate FlowDiagram node_id.
    dup_nodes = [
        VisualStage(id="stage_main", title="Flow", mode="lesson", children=["flow_1"]),
        FlowDiagram(
            id="flow_1",
            nodes=[
                FlowNodeSpec(node_id="node.a", label="A"),
                FlowNodeSpec(node_id="node.a", label="A2"),
            ],
        ),
    ]
    with pytest.raises(VisualValidationError, match="duplicate node_id"):
        validate_surface_components(dup_nodes)

    # ConceptSorter duplicate bucket / duplicate card_id.
    bad_sorter = [
        VisualStage(id="stage_main", title="Sorter", mode="lesson", children=["sort_1"]),
        ConceptSorter(
            id="sort_1",
            prompt="Sort",
            buckets=["IS", "IS"],
            cards=[
                SorterCardSpec(card_id="card.a", label="Cash", binding=InputBinding(path="/inputs/c1")),
                SorterCardSpec(card_id="card.a", label="Debt", binding=InputBinding(path="/inputs/c2")),
            ],
        ),
    ]
    with pytest.raises(VisualValidationError, match="duplicate"):
        validate_surface_components(bad_sorter)

    # DecisionPrompt binding verdict and falsifier to same input path.
    bad_decision = [
        VisualStage(id="stage_main", title="Decision", mode="lab", children=["dec_1"]),
        DecisionPrompt(
            id="dec_1",
            prompt="Commit verdict",
            verdict_options=["Pass", "Watch"],
            verdict_binding=InputBinding(path="/inputs/same"),
            evidence_paths=[
                ComputedBinding(path="/computed/a"),
                ComputedBinding(path="/computed/b"),
            ],
            falsifier_binding=InputBinding(path="/inputs/same"),
        ),
    ]
    with pytest.raises(VisualValidationError, match="distinct"):
        validate_surface_components(bad_decision, mode="lab")

    # Wrong catalog_id and missing Callout annotation binding fail validate_snapshot.
    bad_catalog = VisualSurfaceSnapshot(
        surface_id="surf.wrong_cat",
        catalog_id="unknown.v1",
        mode="lesson",
        title="Wrong Cat",
        components=[
            VisualStage(id="stage_main", title="Wrong Cat", mode="lesson", children=["note_1"]),
            Callout(id="note_1", body=AnnotationBinding(path="/annotations/missing")),
        ],
        data_model=[],
    )
    with pytest.raises(VisualValidationError, match=VISUAL_CATALOG_ID):
        validate_snapshot(bad_catalog)

    # parse_visual_snapshot validates full raw JSON payload end-to-end.
    raw = {
        "surface_id": "surf.eq_ok",
        "catalog_id": VISUAL_CATALOG_ID,
        "mode": "lesson",
        "title": "Identity",
        "components": [
            {
                "component": "VisualStage",
                "id": "stage_main",
                "title": "Identity",
                "mode": "lesson",
                "children": ["eq_1", "chart_1"],
            },
            {
                "component": "EquationBar",
                "id": "eq_1",
                "left_label": "Assets",
                "left_value": {"@path": "/computed/assets"},
                "right_terms": [
                    {"label": "Liabilities", "value": {"@path": "/computed/liabilities"}},
                    {"label": "Equity", "value": {"@path": "/computed/equity"}},
                ],
            },
            {
                "component": "ChartSeries",
                "id": "chart_1",
                "chart_mode": "grouped",
                "points": [{"label": "Assets", "value": {"@path": "/computed/assets"}}],
            },
        ],
        "data_model": [
            {"path": "/computed/assets", "value": 100.0},
            {"path": "/computed/liabilities", "value": 40.0},
            {"path": "/computed/equity", "value": 60.0},
        ],
    }
    parsed = parse_visual_snapshot(raw)
    assert parsed.surface_id == "surf.eq_ok"
    assert isinstance(parsed.components[1], EquationBar)
    assert isinstance(parsed.components[2], ChartSeries)
    assert isinstance(parsed.components[1].right_terms[0], EquationTerm)
    assert isinstance(parsed.components[2].points[0], ChartPointSpec)
