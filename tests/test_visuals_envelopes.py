"""Tests for A2UI v1.0 wire envelope builders, action validation, and surface reducer."""

from __future__ import annotations

import pytest

from core.domain import (
    AnnotationBinding,
    Callout,
    ComputedBinding,
    ControlGroup,
    CreateSurface,
    DataModelEntry,
    DeleteSurface,
    InputBinding,
    MetricStrip,
    UpdateComponents,
    UpdateDataModel,
    VisualAction,
    VisualStage,
    VisualSurfaceSnapshot,
)
from core.domain.visuals import MetricItem, VisualControl
from visuals import (
    VISUAL_CATALOG_ID,
    VisualValidationError,
    apply_envelopes,
    build_create_surface,
    build_data_patch,
    build_delete_surface,
    build_update_components,
    build_update_data_model,
    parse_visual_action,
    parse_visual_envelope,
    snapshot_to_envelopes,
    validate_action,
    validate_envelope,
    validate_envelope_sequence,
)


def _sample_snapshot() -> VisualSurfaceSnapshot:
    return VisualSurfaceSnapshot(
        surface_id="surf.clinic_01",
        catalog_id=VISUAL_CATALOG_ID,
        mode="lesson",
        title="Clinic Cash vs Profit",
        components=[
            VisualStage(
                id="stage_main",
                title="Clinic Cash vs Profit",
                mode="lesson",
                children=["metrics_1", "ctrl_1", "note_1"],
            ),
            MetricStrip(
                id="metrics_1",
                items=[
                    MetricItem(label="Cash", value=ComputedBinding(path="/computed/cash"), unit="USD"),
                    MetricItem(label="Profit", value=ComputedBinding(path="/computed/profit"), unit="USD"),
                ],
            ),
            ControlGroup(
                id="ctrl_1",
                controls=[
                    VisualControl(
                        control_id="ctrl.billed",
                        control_kind="slider",
                        label="Billed Invoices",
                        binding=InputBinding(path="/inputs/billed"),
                        min_value=0.0,
                        max_value=50000.0,
                        step=1000.0,
                    )
                ],
            ),
            Callout(id="note_1", body=AnnotationBinding(path="/annotations/summary")),
        ],
        data_model=[
            DataModelEntry(path="/inputs/billed", value=20000.0),
            DataModelEntry(path="/computed/cash", value=83000.0),
            DataModelEntry(path="/computed/profit", value=18000.0),
            DataModelEntry(path="/annotations/summary", value="Profit and cash diverge when invoices remain unpaid."),
        ],
    )


def test_snapshot_to_envelopes_and_apply_round_trip() -> None:
    snap = _sample_snapshot()
    envelopes = snapshot_to_envelopes(snap)
    assert [env.kind for env in envelopes] == ["createSurface", "updateComponents", "updateDataModel"]
    assert isinstance(envelopes[0], CreateSurface)
    assert isinstance(envelopes[1], UpdateComponents)
    assert isinstance(envelopes[2], UpdateDataModel)

    rebuilt = apply_envelopes(envelopes)
    assert list(rebuilt.keys()) == ["surf.clinic_01"]
    assert rebuilt["surf.clinic_01"] == snap


def test_update_data_model_merges_and_deletes_none_keys_and_delete_surface_retires() -> None:
    snap = _sample_snapshot()
    patch = build_data_patch(
        surface_id="surf.clinic_01",
        values={
            "/computed/cash": 93000.0,
            "/annotations/highlight_row": "row.cash",
        },
    )
    delete_annotation = build_update_data_model(
        surface_id="surf.clinic_01",
        entries=[DataModelEntry(path="/annotations/highlight_row", value=None)],
    )

    updated = apply_envelopes([patch, delete_annotation], initial={"surf.clinic_01": snap})
    dm_map = {entry.path: entry.value for entry in updated["surf.clinic_01"].data_model}
    assert dm_map["/computed/cash"] == 93000.0
    assert "/annotations/highlight_row" not in dm_map

    # Deleting a bound /computed/* path fails final validation.
    break_bound = build_update_data_model(
        surface_id="surf.clinic_01",
        entries=[DataModelEntry(path="/computed/cash", value=None)],
    )
    with pytest.raises(VisualValidationError, match="/computed/cash"):
        validate_envelope_sequence([break_bound], initial={"surf.clinic_01": snap})

    # DeleteSurface cleanly retires the surface.
    retired = apply_envelopes([build_delete_surface(surface_id="surf.clinic_01")], initial=updated)
    assert retired == {}


def test_envelope_builders_and_sequence_reject_invalid_order_and_payloads() -> None:
    with pytest.raises(VisualValidationError, match=VISUAL_CATALOG_ID):
        build_create_surface(surface_id="surf.bad", title="Bad", catalog_id="legacy.v1")

    with pytest.raises(VisualValidationError, match="before createSurface"):
        apply_envelopes(
            [
                build_update_data_model(
                    surface_id="surf.uncreated",
                    entries=[DataModelEntry(path="/computed/x", value=1)],
                )
            ]
        )

    # Duplicate createSurface without deleteSurface fails.
    c1 = build_create_surface(surface_id="surf.dup", title="One")
    c2 = build_create_surface(surface_id="surf.dup", title="Two")
    with pytest.raises(VisualValidationError, match="already active"):
        apply_envelopes([c1, c2])

    # CreateSurface without updateComponents fails final validation.
    with pytest.raises(VisualValidationError, match="updateComponents"):
        validate_envelope_sequence([build_create_surface(surface_id="surf.empty", title="Empty")])

    # DeleteSurface on unknown surface fails.
    with pytest.raises(VisualValidationError, match="unknown surface"):
        apply_envelopes([DeleteSurface(surface_id="surf.missing")])

    # Duplicate paths in UpdateDataModel fail.
    with pytest.raises(VisualValidationError, match="duplicate"):
        build_update_data_model(
            surface_id="surf.clinic_01",
            entries=[
                DataModelEntry(path="/computed/a", value=1),
                DataModelEntry(path="/computed/a", value=2),
            ],
        )

    # Mode mismatch between CreateSurface and UpdateComponents fails.
    bad_mode_seq = [
        build_create_surface(surface_id="surf.mismatch", title="Lab", mode="lab"),
        build_update_components(
            surface_id="surf.mismatch",
            components=[
                VisualStage(id="stage_main", title="Lesson", mode="lesson", children=["c_1"]),
                Callout(id="c_1", body="Note"),
            ],
        ),
    ]
    with pytest.raises(VisualValidationError, match="mode"):
        apply_envelopes(bad_mode_seq)

    # Raw JSON parsing catches malformed envelope & literal numbers.
    with pytest.raises(VisualValidationError):
        parse_visual_envelope(
            {
                "kind": "updateComponents",
                "surface_id": "surf.x1",
                "components": [{"component": "MetricStrip", "id": "m_1", "items": [{"label": "Cash", "value": 42}]}],
            }
        )

    parsed_env = parse_visual_envelope({"kind": "deleteSurface", "surface_id": "surf.x1"})
    validate_envelope(parsed_env)
    assert isinstance(parsed_env, DeleteSurface)


def test_validate_action_enforces_inputs_only_and_rejects_computed_spoofing() -> None:
    snap = _sample_snapshot()
    valid_action = parse_visual_action(
        {
            "kind": "action",
            "surface_id": "surf.clinic_01",
            "component_id": "ctrl_1",
            "action_name": "update_inputs",
            "changed_inputs": [{"path": "/inputs/billed", "value": 25000.0}],
            "send_data_model": True,
        }
    )
    validate_action(valid_action, snapshot=snap)

    # Spoofing /computed/* in action.changed_inputs must fail!
    spoof_computed = VisualAction(
        surface_id="surf.clinic_01",
        component_id="ctrl_1",
        action_name="update_inputs",
        changed_inputs=[DataModelEntry(path="/computed/profit", value=999999.0)],
    )
    with pytest.raises(VisualValidationError, match="expected namespace 'inputs'"):
        validate_action(spoof_computed, snapshot=snap)

    # Spoofing /annotations/* in action.changed_inputs must fail!
    spoof_annotation = VisualAction(
        surface_id="surf.clinic_01",
        component_id="ctrl_1",
        action_name="update_inputs",
        changed_inputs=[DataModelEntry(path="/annotations/summary", value="Override")],
    )
    with pytest.raises(VisualValidationError, match="expected namespace 'inputs'"):
        validate_action(spoof_annotation, snapshot=snap)

    # Unknown component_id or mismatched surface_id fails when snapshot is provided.
    unknown_comp = VisualAction(
        surface_id="surf.clinic_01",
        component_id="missing_ctrl",
        action_name="update_inputs",
        changed_inputs=[DataModelEntry(path="/inputs/billed", value=1000.0)],
    )
    with pytest.raises(VisualValidationError, match="unknown component"):
        validate_action(unknown_comp, snapshot=snap)

    wrong_surface = VisualAction(
        surface_id="surf.other",
        component_id="ctrl_1",
        action_name="update_inputs",
        changed_inputs=[DataModelEntry(path="/inputs/billed", value=1000.0)],
    )
    with pytest.raises(VisualValidationError, match="surface_id"):
        validate_action(wrong_surface, snapshot=snap)
