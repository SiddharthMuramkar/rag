"""Tests for Saved Widgets snapshot engine, serialized repository, and isolated CRUD API (Slice 3D)."""

from __future__ import annotations

import ast
import json
import math
import sys
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.saved_widgets import saved_widgets_router
from core.domain.saved_widgets import MAX_SAVED_WIDGETS_PER_LEARNER
from core.domain.scene import Axis, BridgeMove, BridgeView, ScatterView, TimelineView
from core.domain.scene_cards import MapAxis, MapPoint, MapView, ReceiptLine, ReceiptView, Scene
from core.domain.scene_controls import PickControl, PickOption, SayRule, SceneValue, SliderControl, SwitchControl
from core.lessons import LessonStep
from core.loader import load_curriculum, load_lesson_library
from core.scene.snapshot import compute_state_fingerprint, compute_widget_snapshot, normalize_saved_positions
from persistence import SavedWidgetRepository
from persistence.db import Database
from persistence.migrator import apply_migrations
from persistence.seed import seed_baseline_rows

_LIB = load_lesson_library()
_ALL_STEPS = list(_LIB.all_steps())
_ALL_VIEW_KINDS = {
    "bars",
    "bridge",
    "cards",
    "curve",
    "dots",
    "flow",
    "gauge",
    "hill",
    "map",
    "people",
    "receipt",
    "scatter",
    "sort",
    "timeline",
    "towers",
    "tree",
}

L_101 = "session.1_01_financial_statements_overview"
L_104A = "session.1_04a_cashflow_statements_illustrations"
L_105A = "session.1_05a_accounting_inconsistencies_illustrations"
L_413 = "session.4_13_hurdle_rates_weights_and_wacc"
L_640 = "session.6_40_bitcoin_and_crypto"


@pytest.fixture
def isolated_env(monkeypatch: pytest.MonkeyPatch) -> Iterator[tuple[TestClient, Database, SavedWidgetRepository]]:
    """Isolated FastAPI app mounting saved_widgets_router directly against a seeded SQLite DB."""
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    catalog = load_curriculum()
    db = Database("sqlite:///:memory:")
    apply_migrations(db)
    seed_baseline_rows(db, catalog.tracks, catalog.concept_graph, catalog=catalog)
    repo = SavedWidgetRepository(db)
    app = FastAPI()
    app.state.lessons = _LIB
    app.state.saved_widgets_repo = repo
    app.include_router(saved_widgets_router)
    with TestClient(app) as client:
        yield client, db, repo
    db.close()


def _hdr(user_id: str) -> dict[str, str]:
    return {"x-learner-id": user_id}


def _insert_breakdown_turn(
    db: Database, *, user_id: str, lesson_id: str, step: int, turn_id: str, scene: Scene
) -> None:
    now_iso = datetime(2026, 9, 1, 10, 0, tzinfo=UTC).isoformat()
    answer_json = json.dumps(
        {"answer": {"say": ["Here is the breakdown."], "breakdown": scene.model_dump()}, "sources": []}
    )
    with db.transaction() as conn:
        conn.execute(
            "INSERT OR IGNORE INTO users (user_id, created_at, updated_at) VALUES (?, ?, ?)",
            (user_id, now_iso, now_iso),
        )
        conn.execute(
            "INSERT INTO classroom_turns (turn_id, user_id, session_id, step, kind, question, answer_json, "
            "model_call_id, client_turn_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                turn_id,
                user_id,
                lesson_id,
                step,
                "ask",
                "Break this down",
                answer_json,
                None,
                f"ct-{turn_id}",
                now_iso,
            ),
        )


# --- 1. Full 489-scene deterministic sweep --------------------------------------------------------------------------


def test_lesson_library_contains_489_scenes_across_all_16_view_kinds() -> None:
    assert len(_ALL_STEPS) == 489
    assert {step.scene.view.kind for _, step in _ALL_STEPS} == _ALL_VIEW_KINDS


@pytest.mark.parametrize(
    ("lesson_id", "step"),
    _ALL_STEPS,
    ids=[f"{lid}:s{st.step}:{st.scene.view.kind}" for lid, st in _ALL_STEPS],
)
def test_compute_widget_snapshot_sweeps_every_real_lesson_scene(lesson_id: str, step: LessonStep) -> None:
    positions, outputs = compute_widget_snapshot(step.scene, {})
    assert outputs.takeaway.strip(), f"Empty takeaway on {lesson_id} step {step.step}"
    assert "**" not in outputs.takeaway
    assert 1 <= len(outputs.metrics) <= 6, f"Bad metric count on {lesson_id} step {step.step}: {len(outputs.metrics)}"
    for metric in outputs.metrics:
        assert metric.label.strip()
        assert metric.formatted.strip()
        assert metric.raw is None or math.isfinite(metric.raw)
    for ctrl in step.scene.controls:
        val = positions[ctrl.id]
        if ctrl.type == "switch":
            assert isinstance(val, bool)
        elif ctrl.type == "slider":
            assert isinstance(val, float) and not isinstance(val, bool)
            assert math.isfinite(val)
        else:
            assert isinstance(val, str)


# --- 2. View-specific snapshot engine & fingerprint unit tests ------------------------------------------------------


def test_normalize_saved_positions_types_and_canonical_zero() -> None:
    scene_sw_sl = Scene(
        title="Switch and slider",
        controls=[
            SwitchControl(type="switch", id="flag", label="Flag", start=False),
            SliderControl(type="slider", id="amt", label="Amount", min=-10.0, max=10.0, step=0.5, start=0.0, fmt="$"),
        ],
        values=[],
        view=ReceiptView(
            kind="receipt",
            heading="Summary",
            fmt="$",
            lines=[
                ReceiptLine(label="Base", value="amt", role="plus"),
                ReceiptLine(label="Total", value="amt", role="total"),
            ],
        ),
        say=[SayRule(text="Amount is {amt|$}.")],
    )
    pos = normalize_saved_positions(scene_sw_sl, {"flag": 1, "amt": -0.0, "unknown": 999})
    assert pos == {"flag": True, "amt": 0.0}
    assert isinstance(pos["flag"], bool)
    assert isinstance(pos["amt"], float) and not isinstance(pos["amt"], bool)
    assert math.copysign(1.0, float(pos["amt"])) == 1.0
    # Out-of-range slider clamps cleanly
    assert normalize_saved_positions(scene_sw_sl, {"flag": False, "amt": 500.0}) == {"flag": False, "amt": 10.0}

    scene_pick = Scene(
        title="Pick control",
        controls=[
            PickControl(
                type="pick",
                id="mode",
                label="Mode",
                options=[PickOption(value="a", label="A"), PickOption(value="b", label="B")],
                start="a",
            )
        ],
        values=[],
        view=ReceiptView(
            kind="receipt",
            heading="Mode",
            fmt="$",
            lines=[
                ReceiptLine(label="One", value="1", role="plus"),
                ReceiptLine(label="Total", value="1", role="total"),
            ],
        ),
        say=[SayRule(text="Mode is {mode|s}.")],
    )
    pos_pick = normalize_saved_positions(scene_pick, {"mode": "b"})
    assert pos_pick == {"mode": "b"} and isinstance(pos_pick["mode"], str)
    assert normalize_saved_positions(scene_pick, {"mode": "invalid"}) == {"mode": "a"}


def test_compute_state_fingerprint_is_canonical_and_sensitive() -> None:
    fp1 = compute_state_fingerprint("lesson_widget", L_101, 1, None, {"b": 2.0, "a": True})
    fp2 = compute_state_fingerprint("lesson_widget", L_101, 1, None, {"a": True, "b": 2.0})
    assert fp1 == fp2 and len(fp1) == 64
    assert fp1 != compute_state_fingerprint("lesson_widget", L_101, 2, None, {"a": True, "b": 2.0})
    assert fp1 != compute_state_fingerprint("breakdown_widget", L_101, 1, "turn-1", {"a": True, "b": 2.0})
    assert fp1 != compute_state_fingerprint("lesson_widget", L_101, 1, None, {"a": False, "b": 2.0})


def test_bars_groups_prefixing_on_real_lessons_1_04a_and_1_05a() -> None:
    for lid, step_no in ((L_104A, 2), (L_105A, 3)):
        scene = _LIB.step(lid, step_no).scene
        _, outputs = compute_widget_snapshot(scene, {})
        assert outputs.metrics
        assert all(" · " in m.label for m in outputs.metrics), f"Expected group prefix on {lid} S{step_no}"


def test_bridge_preserves_start_first_and_exact_end_last_when_more_than_4_moves() -> None:
    scene = Scene(
        title="Long bridge",
        controls=[],
        values=[],
        view=BridgeView(
            kind="bridge",
            fmt="$",
            start=BridgeMove(label="Start", value="100", tone="blue"),
            moves=[BridgeMove(label=f"Move {k}", value=str(k * 10)) for k in range(1, 7)],
            end_label="Ending Cash",
        ),
        say=[SayRule(text="Ends at $310.")],
    )
    _, outputs = compute_widget_snapshot(scene, {})
    assert len(outputs.metrics) == 6
    assert outputs.metrics[0].label == "Start" and outputs.metrics[0].raw == 100.0
    assert outputs.metrics[-1].label == "Ending Cash" and outputs.metrics[-1].raw == 310.0


def test_receipt_preserves_every_total_line_when_more_than_6_lines() -> None:
    scene = Scene(
        title="Long income statement",
        controls=[],
        values=[],
        view=ReceiptView(
            kind="receipt",
            heading="Income Statement",
            fmt="$",
            lines=[
                ReceiptLine(label="Revenue", value="1000", role="plus"),
                ReceiptLine(label="COGS", value="400", role="minus"),
                ReceiptLine(label="Gross Profit", value="600", role="total"),
                ReceiptLine(label="R&D", value="100", role="minus"),
                ReceiptLine(label="SG&A", value="120", role="minus"),
                ReceiptLine(label="Depreciation", value="50", role="minus"),
                ReceiptLine(label="Tax", value="80", role="minus"),
                ReceiptLine(label="Net Income", value="250", role="total"),
            ],
        ),
        say=[SayRule(text="Net income is $250.")],
    )
    _, outputs = compute_widget_snapshot(scene, {})
    assert len(outputs.metrics) == 6
    labels = [m.label for m in outputs.metrics]
    assert "Gross Profit" in labels
    assert labels[-1] == "Net Income" and outputs.metrics[-1].raw == 250.0


def test_cards_conceptual_fallback_on_6_40_step_1() -> None:
    scene = _LIB.step(L_640, 1).scene
    _, outputs = compute_widget_snapshot(scene, {})
    assert outputs.metrics
    assert all(m.formatted and "**" not in m.formatted for m in outputs.metrics)


def test_timeline_binds_i_and_guards_nonpositive_discount_factor() -> None:
    scene = Scene(
        title="Discounted cash flows",
        controls=[SliderControl(type="slider", id="r", label="Rate", min=-2.0, max=0.5, step=0.1, start=0.1, fmt="%")],
        values=[SceneValue(id="n", formula="3")],
        view=TimelineView(
            kind="timeline", unit="Year", first=1, count="n", value="100 * i", rate="r", fmt="$", total_label="PV"
        ),
        say=[SayRule(text="Rate is {r|%}.")],
    )
    _, normal = compute_widget_snapshot(scene, {"r": 0.1})
    expected_pv = 100 / 1.1 + 200 / (1.1**2) + 300 / (1.1**3)
    assert normal.metrics[-1].label == "PV"
    assert normal.metrics[-1].raw == pytest.approx(expected_pv, rel=1e-6)

    for bad_rate in (-1.0, -1.5):
        _, guarded = compute_widget_snapshot(scene, {"r": bad_rate})
        assert all(m.raw is not None and math.isfinite(m.raw) for m in guarded.metrics)
        assert guarded.metrics[-1].raw == 0.0


def test_map_view_quadrants_and_empty_view_control_fallback() -> None:
    scene = Scene(
        title="Quadrant map",
        controls=[],
        values=[],
        view=MapView(
            kind="map",
            x=MapAxis(label="Risk", low="Low", high="High"),
            y=MapAxis(label="Return", low="Low", high="High"),
            corners=["Top-Left", "Top-Right", "Bottom-Left", "Bottom-Right"],
            points=[
                MapPoint(label="TL", x="0.2", y="0.8"),
                MapPoint(label="TR", x="0.8", y="0.8"),
                MapPoint(label="BL", x="0.2", y="0.2"),
                MapPoint(label="BR", x="0.8", y="0.2"),
            ],
        ),
        say=[SayRule(text="Four quadrants.")],
    )
    _, out = compute_widget_snapshot(scene, {})
    assert [(m.label, m.formatted) for m in out.metrics] == [
        ("TL", "Top-Left"),
        ("TR", "Top-Right"),
        ("BL", "Bottom-Left"),
        ("BR", "Bottom-Right"),
    ]

    empty_scatter_1 = Scene(
        title="No spots (slider + switch)",
        controls=[
            SliderControl(type="slider", id="x", label="X", min=0, max=10, step=1, start=4, fmt="n"),
            SwitchControl(type="switch", id="on", label="Active", start=True),
        ],
        values=[],
        view=ScatterView(
            kind="scatter", x=Axis(label="X", lo="0", hi="10"), y=Axis(label="Y", lo="0", hi="10"), spots=[]
        ),
        say=[SayRule(text="Fallback to controls.")],
    )
    _, fb1 = compute_widget_snapshot(empty_scatter_1, {})
    assert [(m.label, m.formatted) for m in fb1.metrics] == [("X", "4"), ("Active", "On")]

    empty_scatter_2 = Scene(
        title="No spots (pick)",
        controls=[
            PickControl(
                type="pick",
                id="p",
                label="Mode",
                options=[PickOption(value="v1", label="First"), PickOption(value="v2", label="Second")],
                start="v1",
            )
        ],
        values=[],
        view=ScatterView(
            kind="scatter", x=Axis(label="X", lo="0", hi="10"), y=Axis(label="Y", lo="0", hi="10"), spots=[]
        ),
        say=[SayRule(text="Fallback to pick.")],
    )
    _, fb2 = compute_widget_snapshot(empty_scatter_2, {})
    assert [(m.label, m.formatted) for m in fb2.metrics] == [("Mode", "First")]


# --- 3. CRUD, idempotency, dedupe, validation, cap, copy, IDOR, filtering -------------------------------------------


def test_crud_lifecycle_and_server_recompute_on_patch(
    isolated_env: tuple[TestClient, Database, SavedWidgetRepository],
) -> None:
    client, db, _ = isolated_env
    headers = _hdr("learner-crud")

    r_create = client.post(
        "/api/saved-widgets",
        headers=headers,
        json={
            "client_save_id": "cs-crud-1",
            "source_kind": "lesson_widget",
            "lesson_id": L_101,
            "step_index": 3,
            "control_positions": {"paid": 0},
            "title": "My cash baseline",
            "note": "Initial note",
        },
    )
    assert r_create.status_code == 201
    created = r_create.json()
    assert created["deduped"] is False
    w = created["widget"]
    wid = w["saved_widget_id"]
    assert wid.startswith("sw.")
    assert w["learner_id"] == "learner-crud"
    assert w["title"] == "My cash baseline"
    assert w["note"] == "Initial note"
    assert w["control_positions"] == {"paid": 0.0}
    assert w["widget_spec"]["view"]["kind"] == "towers"
    first_takeaway = w["computed_outputs"]["takeaway"]

    # List returns lightweight summaries omitting widget_spec and control_positions
    r_list = client.get("/api/saved-widgets", headers=headers)
    assert r_list.status_code == 200
    body = r_list.json()
    assert body["total"] == 1 and body["next_offset"] is None
    summary = body["items"][0]
    assert summary["saved_widget_id"] == wid
    assert "widget_spec" not in summary
    assert "control_positions" not in summary

    # Get returns full SavedWidget
    r_get = client.get(f"/api/saved-widgets/{wid}", headers=headers)
    assert r_get.status_code == 200
    assert r_get.json()["widget_spec"]["view"]["kind"] == "towers"

    with db.transaction() as conn:
        fp_before = conn.fetch_one("SELECT state_fingerprint FROM saved_widgets WHERE saved_widget_id = ?", (wid,))
    assert fp_before and fp_before["state_fingerprint"] is not None

    # Patch updates title, note, and recomputes outputs + state_fingerprint for new control_positions ($7B)
    r_patch = client.patch(
        f"/api/saved-widgets/{wid}",
        headers=headers,
        json={"title": "Updated cash view", "note": "Paid in full", "control_positions": {"paid": 7_000_000_000}},
    )
    assert r_patch.status_code == 200
    patched = r_patch.json()
    assert patched["title"] == "Updated cash view"
    assert patched["note"] == "Paid in full"
    assert patched["control_positions"]["paid"] == 7_000_000_000.0
    assert patched["computed_outputs"]["takeaway"] != first_takeaway

    with db.transaction() as conn:
        fp_after = conn.fetch_one("SELECT state_fingerprint FROM saved_widgets WHERE saved_widget_id = ?", (wid,))
    assert fp_after and fp_after["state_fingerprint"] is not None
    assert fp_after["state_fingerprint"] != fp_before["state_fingerprint"]

    # Clear note via clear_note=True
    r_clear = client.patch(f"/api/saved-widgets/{wid}", headers=headers, json={"clear_note": True})
    assert r_clear.status_code == 200 and r_clear.json()["note"] is None

    # Delete removes row; subsequent GET/DELETE return 404
    r_del = client.delete(f"/api/saved-widgets/{wid}", headers=headers)
    assert r_del.status_code == 200 and r_del.json() == {"deleted": True, "saved_widget_id": wid}
    assert client.get(f"/api/saved-widgets/{wid}", headers=headers).status_code == 404
    assert client.delete(f"/api/saved-widgets/{wid}", headers=headers).status_code == 404


def test_client_save_id_idempotency_and_exact_state_fingerprint_dedupe(
    isolated_env: tuple[TestClient, Database, SavedWidgetRepository],
) -> None:
    client, _, _ = isolated_env
    headers = _hdr("learner-dedupe")

    r1 = client.post(
        "/api/saved-widgets",
        headers=headers,
        json={
            "client_save_id": "cs-dup-1",
            "source_kind": "lesson_widget",
            "lesson_id": L_101,
            "step_index": 1,
            "control_positions": {"paid": False},
        },
    )
    assert r1.status_code == 201 and r1.json()["deduped"] is False
    wid1 = r1.json()["widget"]["saved_widget_id"]

    # Same client_save_id -> 200 deduped
    r2 = client.post(
        "/api/saved-widgets",
        headers=headers,
        json={
            "client_save_id": "cs-dup-1",
            "source_kind": "lesson_widget",
            "lesson_id": L_101,
            "step_index": 1,
            "control_positions": {"paid": True},
        },
    )
    assert r2.status_code == 200 and r2.json()["deduped"] is True
    assert r2.json()["widget"]["saved_widget_id"] == wid1

    # Different client_save_id, same normalized state (empty raw {} normalizes to {"paid": False}) -> 200 deduped
    r3 = client.post(
        "/api/saved-widgets",
        headers=headers,
        json={
            "client_save_id": "cs-dup-2",
            "source_kind": "lesson_widget",
            "lesson_id": L_101,
            "step_index": 1,
            "control_positions": {},
        },
    )
    assert r3.status_code == 200 and r3.json()["deduped"] is True
    assert r3.json()["widget"]["saved_widget_id"] == wid1

    # Different normalized state -> 201 created
    r4 = client.post(
        "/api/saved-widgets",
        headers=headers,
        json={
            "client_save_id": "cs-dup-3",
            "source_kind": "lesson_widget",
            "lesson_id": L_101,
            "step_index": 1,
            "control_positions": {"paid": True},
        },
    )
    assert r4.status_code == 201 and r4.json()["deduped"] is False
    assert r4.json()["widget"]["saved_widget_id"] != wid1


def test_rejects_client_authored_spec_outputs_and_invalid_payloads(
    isolated_env: tuple[TestClient, Database, SavedWidgetRepository],
) -> None:
    client, _, _ = isolated_env
    headers = _hdr("learner-val")

    base = {
        "client_save_id": "cs-val-1",
        "source_kind": "lesson_widget",
        "lesson_id": L_101,
        "step_index": 1,
        "control_positions": {},
    }
    # Client-sent widget_spec -> 422 extra_forbidden
    r_spec = client.post("/api/saved-widgets", headers=headers, json={**base, "widget_spec": {"title": "fake"}})
    assert r_spec.status_code == 422
    assert any(err["type"] == "extra_forbidden" for err in r_spec.json()["detail"])

    # Client-sent computed_outputs -> 422 extra_forbidden
    r_out = client.post("/api/saved-widgets", headers=headers, json={**base, "computed_outputs": {"takeaway": "fake"}})
    assert r_out.status_code == 422
    assert any(err["type"] == "extra_forbidden" for err in r_out.json()["detail"])

    # lesson_widget with turn_id -> 422; breakdown_widget without turn_id -> 422
    assert client.post("/api/saved-widgets", headers=headers, json={**base, "turn_id": "t-1"}).status_code == 422
    r_brk = client.post("/api/saved-widgets", headers=headers, json={**base, "source_kind": "breakdown_widget"})
    assert r_brk.status_code == 422

    # Unknown lesson_id -> 404
    r_unk = client.post(
        "/api/saved-widgets", headers=headers, json={**base, "lesson_id": "session.9_99_does_not_exist"}
    )
    assert r_unk.status_code == 404

    # Create valid widget, then test invalid PATCH payloads
    wid = client.post("/api/saved-widgets", headers=headers, json=base).json()["widget"]["saved_widget_id"]
    assert (
        client.patch(f"/api/saved-widgets/{wid}", headers=headers, json={"clear_note": True, "note": "x"}).status_code
        == 422
    )
    assert client.patch(f"/api/saved-widgets/{wid}", headers=headers, json={"title": "   "}).status_code == 422


def test_copy_preserves_null_fingerprint_even_after_patch_and_dedupes_client_save_id(
    isolated_env: tuple[TestClient, Database, SavedWidgetRepository],
) -> None:
    client, db, _ = isolated_env
    headers = _hdr("learner-copy")

    r_orig = client.post(
        "/api/saved-widgets",
        headers=headers,
        json={
            "client_save_id": "cs-copy-orig",
            "source_kind": "lesson_widget",
            "lesson_id": L_101,
            "step_index": 1,
            "control_positions": {"paid": False},
            "title": "Cash vs Profit",
            "note": "Baseline note",
        },
    )
    assert r_orig.status_code == 201
    orig_id = r_orig.json()["widget"]["saved_widget_id"]

    # Copy produces state_fingerprint = NULL and appends " (copy)"
    r_copy = client.post(
        f"/api/saved-widgets/{orig_id}/copy",
        headers=headers,
        json={"client_save_id": "cs-copy-1"},
    )
    assert r_copy.status_code == 201 and r_copy.json()["deduped"] is False
    copy_w = r_copy.json()["widget"]
    copy_id = copy_w["saved_widget_id"]
    assert copy_id != orig_id
    assert copy_w["title"] == "Cash vs Profit (copy)"
    assert copy_w["note"] == "Baseline note"

    with db.transaction() as conn:
        row = conn.fetch_one("SELECT state_fingerprint FROM saved_widgets WHERE saved_widget_id = ?", (copy_id,))
    assert row is not None and row["state_fingerprint"] is None

    # Idempotent retry of POST /copy with same client_save_id -> 200 deduped
    r_copy_retry = client.post(
        f"/api/saved-widgets/{orig_id}/copy",
        headers=headers,
        json={"client_save_id": "cs-copy-1"},
    )
    assert r_copy_retry.status_code == 200 and r_copy_retry.json()["deduped"] is True
    assert r_copy_retry.json()["widget"]["saved_widget_id"] == copy_id

    # PATCH the copy's control_positions -> MUST preserve state_fingerprint = NULL
    r_patch = client.patch(
        f"/api/saved-widgets/{copy_id}",
        headers=headers,
        json={"control_positions": {"paid": True}},
    )
    assert r_patch.status_code == 200 and r_patch.json()["control_positions"] == {"paid": True}
    with db.transaction() as conn:
        row2 = conn.fetch_one("SELECT state_fingerprint FROM saved_widgets WHERE saved_widget_id = ?", (copy_id,))
    assert row2 is not None and row2["state_fingerprint"] is None

    # Saving {"paid": True} fresh from the Lesson Room MUST NOT collide with the tweaked copy
    r_room = client.post(
        "/api/saved-widgets",
        headers=headers,
        json={
            "client_save_id": "cs-room-true",
            "source_kind": "lesson_widget",
            "lesson_id": L_101,
            "step_index": 1,
            "control_positions": {"paid": True},
        },
    )
    assert r_room.status_code == 201 and r_room.json()["deduped"] is False
    assert r_room.json()["widget"]["saved_widget_id"] != copy_id


def test_cap_200_enforced_for_create_and_copy_while_allowing_dedupe(
    isolated_env: tuple[TestClient, Database, SavedWidgetRepository],
) -> None:
    client, _, repo = isolated_env
    uid = "learner-cap"
    headers = _hdr(uid)

    # Seed row #1 via API so we know its exact fingerprint & client_save_id
    r_first = client.post(
        "/api/saved-widgets",
        headers=headers,
        json={
            "client_save_id": "cs-cap-0",
            "source_kind": "lesson_widget",
            "lesson_id": L_101,
            "step_index": 1,
            "control_positions": {"paid": False},
        },
    )
    assert r_first.status_code == 201
    first_id = r_first.json()["widget"]["saved_widget_id"]

    # Fill the remaining 199 slots directly via repo with distinct fingerprints
    scene = _LIB.step(L_101, 2).scene
    pos, out = compute_widget_snapshot(scene, {})
    for idx in range(1, MAX_SAVED_WIDGETS_PER_LEARNER):
        repo.create_or_dedupe(
            user_id=uid,
            client_save_id=f"cs-cap-{idx}",
            source_kind="lesson_widget",
            lesson_id=L_101,
            step_index=2,
            turn_id=None,
            scene=scene,
            control_positions=pos,
            computed_outputs=out,
            state_fingerprint=f"fp-cap-{idx}",
        )

    # 201st distinct POST -> 409 limit_reached
    r_over = client.post(
        "/api/saved-widgets",
        headers=headers,
        json={
            "client_save_id": "cs-cap-overflow",
            "source_kind": "lesson_widget",
            "lesson_id": L_101,
            "step_index": 1,
            "control_positions": {"paid": True},
        },
    )
    assert r_over.status_code == 409 and r_over.json()["detail"]["code"] == "limit_reached"

    # Copy at cap -> 409 limit_reached
    r_copy_over = client.post(
        f"/api/saved-widgets/{first_id}/copy",
        headers=headers,
        json={"client_save_id": "cs-cap-copy-overflow"},
    )
    assert r_copy_over.status_code == 409 and r_copy_over.json()["detail"]["code"] == "limit_reached"

    # Retrying existing client_save_id and exact state_fingerprint STILL dedupes with 200 at cap
    r_retry_cid = client.post(
        "/api/saved-widgets",
        headers=headers,
        json={
            "client_save_id": "cs-cap-0",
            "source_kind": "lesson_widget",
            "lesson_id": L_101,
            "step_index": 1,
            "control_positions": {"paid": False},
        },
    )
    assert r_retry_cid.status_code == 200 and r_retry_cid.json()["deduped"] is True

    r_retry_fp = client.post(
        "/api/saved-widgets",
        headers=headers,
        json={
            "client_save_id": "cs-cap-fresh-cid-same-fp",
            "source_kind": "lesson_widget",
            "lesson_id": L_101,
            "step_index": 1,
            "control_positions": {"paid": False},
        },
    )
    assert r_retry_fp.status_code == 200 and r_retry_fp.json()["deduped"] is True
    assert r_retry_fp.json()["widget"]["saved_widget_id"] == first_id


def test_breakdown_provenance_and_cross_user_idor_isolation(
    isolated_env: tuple[TestClient, Database, SavedWidgetRepository],
) -> None:
    client, db, _ = isolated_env
    breakdown_scene = _LIB.step(L_101, 2).scene
    _insert_breakdown_turn(
        db, user_id="learner-a", lesson_id=L_101, step=2, turn_id="turn-owned-1", scene=breakdown_scene
    )

    # Owner saves breakdown -> 201
    r_ok = client.post(
        "/api/saved-widgets",
        headers=_hdr("learner-a"),
        json={
            "client_save_id": "cs-brk-a",
            "source_kind": "breakdown_widget",
            "lesson_id": L_101,
            "step_index": 2,
            "turn_id": "turn-owned-1",
            "control_positions": {},
        },
    )
    assert r_ok.status_code == 201
    wid = r_ok.json()["widget"]["saved_widget_id"]
    assert r_ok.json()["widget"]["source_kind"] == "breakdown_widget"
    assert r_ok.json()["widget"]["turn_id"] == "turn-owned-1"

    # Cross-user breakdown IDOR -> 404
    r_idor = client.post(
        "/api/saved-widgets",
        headers=_hdr("learner-b"),
        json={
            "client_save_id": "cs-brk-b",
            "source_kind": "breakdown_widget",
            "lesson_id": L_101,
            "step_index": 2,
            "turn_id": "turn-owned-1",
            "control_positions": {},
        },
    )
    assert r_idor.status_code == 404 and r_idor.json()["detail"]["code"] == "breakdown_not_found"

    # Wrong step_index or unknown turn_id -> 404
    r_wrong_step = client.post(
        "/api/saved-widgets",
        headers=_hdr("learner-a"),
        json={
            "client_save_id": "cs-brk-wrong-step",
            "source_kind": "breakdown_widget",
            "lesson_id": L_101,
            "step_index": 1,
            "turn_id": "turn-owned-1",
            "control_positions": {},
        },
    )
    assert r_wrong_step.status_code == 404

    # Cross-user CRUD isolation: learner-b gets 404 on GET/PATCH/COPY/DELETE and empty list
    assert client.get("/api/saved-widgets", headers=_hdr("learner-b")).json() == {
        "items": [],
        "total": 0,
        "next_offset": None,
    }
    assert client.get(f"/api/saved-widgets/{wid}", headers=_hdr("learner-b")).status_code == 404
    assert (
        client.patch(f"/api/saved-widgets/{wid}", headers=_hdr("learner-b"), json={"title": "Hijack"}).status_code
        == 404
    )
    assert (
        client.post(
            f"/api/saved-widgets/{wid}/copy", headers=_hdr("learner-b"), json={"client_save_id": "cs-hijack"}
        ).status_code
        == 404
    )
    assert client.delete(f"/api/saved-widgets/{wid}", headers=_hdr("learner-b")).status_code == 404


def test_list_filtering_pagination_ordering_and_unseeded_track_fallback(
    isolated_env: tuple[TestClient, Database, SavedWidgetRepository],
) -> None:
    client, db, repo = isolated_env
    uid = "learner-filter"
    headers = _hdr(uid)
    t0 = datetime(2026, 9, 1, 12, 0, tzinfo=UTC)

    # Create 3 widgets with explicit timestamps across two tracks and both source kinds
    specs = [
        ("cs-f1", "lesson_widget", L_101, 1, None, t0),
        ("cs-f2", "lesson_widget", L_413, 1, None, t0 + timedelta(minutes=1)),
        ("cs-f3", "breakdown_widget", L_101, 2, "turn-f3", t0 + timedelta(minutes=2)),
    ]
    ids: list[str] = []
    for cid, sk, lid, st, tid, ts in specs:
        scene = _LIB.step(lid, st).scene
        pos, out = compute_widget_snapshot(scene, {})
        w, _ = repo.create_or_dedupe(
            user_id=uid,
            client_save_id=cid,
            source_kind=sk,  # type: ignore[arg-type]
            lesson_id=lid,
            step_index=st,
            turn_id=tid,
            scene=scene,
            control_positions=pos,
            computed_outputs=out,
            state_fingerprint=compute_state_fingerprint(sk, lid, st, tid, pos),  # type: ignore[arg-type]
            now=ts,
        )
        ids.append(w.saved_widget_id)

    # Ordering: newest updated_at first -> [ids[2], ids[1], ids[0]]
    all_rows = client.get("/api/saved-widgets", headers=headers).json()
    assert [it["saved_widget_id"] for it in all_rows["items"]] == [ids[2], ids[1], ids[0]]

    # Pagination: limit=2 offset=0 -> next_offset=2; offset=2 -> next_offset=None
    p1 = client.get("/api/saved-widgets?limit=2&offset=0", headers=headers).json()
    assert p1["total"] == 3 and len(p1["items"]) == 2 and p1["next_offset"] == 2
    p2 = client.get("/api/saved-widgets?limit=2&offset=2", headers=headers).json()
    assert p2["total"] == 3 and len(p2["items"]) == 1 and p2["next_offset"] is None

    # Filters: lesson_id, track_id, source_kind
    by_lesson = client.get(f"/api/saved-widgets?lesson_id={L_101}", headers=headers).json()
    assert by_lesson["total"] == 2
    by_track4 = client.get("/api/saved-widgets?track_id=track.4_corporate_finance", headers=headers).json()
    assert [it["saved_widget_id"] for it in by_track4["items"]] == [ids[1]]
    by_brk = client.get("/api/saved-widgets?source_kind=breakdown_widget", headers=headers).json()
    assert [it["saved_widget_id"] for it in by_brk["items"]] == [ids[2]]

    # Unseeded DB fallback for track_id filtering (when sessions table has no row)
    bare_db = Database("sqlite:///:memory:")
    apply_migrations(bare_db)
    bare_repo = SavedWidgetRepository(bare_db)
    sc4 = _LIB.step(L_413, 1).scene
    p4, o4 = compute_widget_snapshot(sc4, {})
    bare_repo.create_or_dedupe(
        user_id=uid,
        client_save_id="cs-bare",
        source_kind="lesson_widget",
        lesson_id=L_413,
        step_index=1,
        turn_id=None,
        scene=sc4,
        control_positions=p4,
        computed_outputs=o4,
        state_fingerprint="fp-bare",
        now=t0,
    )
    assert bare_repo.list_for_user(uid, track_id="track.4_corporate_finance").total == 1
    assert bare_repo.list_for_user(uid, track_id="track.1_accounting").total == 0
    bare_db.close()


def test_slice_3d_boundary_and_anti_gamification_invariants() -> None:
    root = Path(__file__).resolve().parents[1]

    def imported_roots(path: Path) -> set[str]:
        tree = ast.parse(path.read_text())
        out: set[str] = set()
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                out.update(alias.name for alias in node.names)
            elif isinstance(node, ast.ImportFrom) and node.module:
                out.add(node.module)
        return out

    snap_imports = imported_roots(root / "core/scene/snapshot.py")
    for mod in snap_imports:
        top = mod.split(".")[0]
        assert top in sys.stdlib_module_names or mod.startswith(("core.domain", "core.scene")), (
            f"Forbidden import in core/scene/snapshot.py: {mod}"
        )
        assert not mod.startswith("core.lesson_checks")

    api_imports = imported_roots(root / "api/saved_widgets.py")
    for mod in api_imports:
        assert mod.split(".")[0] not in {"agent", "retrieval", "labs", "pinecone", "openai", "anthropic"}, (
            f"Forbidden import in api/saved_widgets.py: {mod}"
        )

    banned_tokens = ("streak", "leaderboard", "xp_points", "countdown", "timer_seconds")
    for rel in ("core/scene/snapshot.py", "persistence/saved_widgets_repo.py", "api/saved_widgets.py"):
        text = (root / rel).read_text().lower()
        assert len(text.splitlines()) <= 300, f"{rel} exceeds 300 LOC"
        for tok in banned_tokens:
            assert tok not in text, f"Banned gamification token {tok!r} in {rel}"
