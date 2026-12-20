"""Tests for visual-state checkpoint persistence/API (zero LLM calls) and /api/dev/visuals macro previews."""

from __future__ import annotations

import hmac
import json
import re
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from api.app import create_app
from core.domain import (
    Callout,
    ComputedBinding,
    DataModelEntry,
    LessonProgress,
    MetricStrip,
    VisualStage,
    VisualSurfaceSnapshot,
)
from core.domain.visuals import MetricItem
from persistence.lessons import get_lesson_progress, upsert_lesson_progress
from persistence.visual_state import extract_visual_state
from visuals import INITIAL_MACRO_NAMES, VISUAL_CATALOG_ID, build_macro_snapshot, validate_snapshot


class _PoisonModelPort:
    """Fails loudly if any code path attempts an LLM invocation during visual-state or dev preview calls."""

    def run_structured(self, **_kwargs: Any) -> Any:
        raise AssertionError("LLM ModelPort must never be invoked by visual-state or dev preview endpoints")


def _make_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> tuple[TestClient, Any]:
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    monkeypatch.delenv("VERCEL_ENV", raising=False)
    dsn = f"sqlite:///{tmp_path / 'visuals_api.sqlite3'}"
    app = create_app(database_dsn=dsn, model_port=_PoisonModelPort())  # type: ignore[arg-type]
    return TestClient(app), app


def test_lesson_visual_state_checkpoint_persists_reloads_and_makes_zero_llm_calls(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client, app = _make_client(tmp_path, monkeypatch)
    headers = {"x-learner-id": "learner-visual-1"}

    # Initially empty snapshot before first checkpoint.
    empty = client.get("/api/lesson/session.1_00_preview/visual-state", headers=headers)
    assert empty.status_code == 200
    assert empty.json()["snapshot"] is None
    assert empty.json()["active_rung"] == 1

    # Save clinic_scenario checkpoint (collected invoice) via session_id.
    snap1 = build_macro_snapshot("clinic_scenario", {"collect_invoice": True})
    saved = client.post(
        "/api/lesson/session.1_00_preview/visual-state",
        headers=headers,
        json={"snapshot": snap1.model_dump(mode="json", by_alias=True), "active_rung": 2},
    )
    assert saved.status_code == 200, saved.text
    payload = saved.json()
    assert payload["session_id"] == "session.1_00_preview"
    assert payload["active_rung"] == 2
    assert payload["snapshot"]["surface_id"] == "surf.clinic_scenario"

    # Reload via lesson_id alias (`lesson.1_00_preview`) and verify exact snapshot round-trip.
    reloaded = client.get("/api/lesson/lesson.1_00_preview/visual-state", headers=headers)
    assert reloaded.status_code == 200
    reloaded_snap = VisualSurfaceSnapshot.model_validate(reloaded.json()["snapshot"])
    validate_snapshot(reloaded_snap)
    assert reloaded_snap == snap1
    assert reloaded.json()["active_rung"] == 2

    # Save a second distinct surface and confirm first surface moves into compact history.
    snap2 = build_macro_snapshot("accrual_vs_cash", {"view_mode": "waterfall"})
    saved2 = client.post(
        "/api/lesson/lesson.1_00_preview/visual-state",
        headers=headers,
        json={"snapshot": snap2.model_dump(mode="json", by_alias=True)},
    )
    assert saved2.status_code == 200
    body2 = saved2.json()
    assert body2["active_rung"] == 2  # preserved when omitted
    assert body2["snapshot"]["surface_id"] == "surf.accrual_vs_cash"
    assert [h["surface_id"] for h in body2["history"]] == ["surf.clinic_scenario"]

    # Verify underlying lesson_progress row directly in SQLite.
    prog = get_lesson_progress(app.state.db, user_id="learner-visual-1", session_id="session.1_00_preview")
    assert prog is not None
    assert prog.active_rung == 2
    assert prog.visual_state["active_surface"]["surface_id"] == "surf.accrual_vs_cash"


def test_lesson_visual_state_enforces_validation_404_and_session_lock_403(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client, _ = _make_client(tmp_path, monkeypatch)
    headers = {"x-learner-id": "learner-visual-2"}
    snap = build_macro_snapshot("clinic_scenario")

    # Unknown session/lesson -> 404.
    not_found = client.post(
        "/api/lesson/session.9_99_nonexistent/visual-state",
        headers=headers,
        json={"snapshot": snap.model_dump(mode="json", by_alias=True)},
    )
    assert not_found.status_code == 404

    # Locked downstream session -> 403 session_locked.
    locked = client.post(
        "/api/lesson/session.1_02_income_statements/visual-state",
        headers=headers,
        json={"snapshot": snap.model_dump(mode="json", by_alias=True)},
    )
    assert locked.status_code == 403
    assert locked.json()["detail"]["error"] == "session_locked"

    # Missing /computed/* entry in snapshot -> 422 invalid_visual_state.
    broken_snap = VisualSurfaceSnapshot(
        surface_id="surf.broken_01",
        catalog_id=VISUAL_CATALOG_ID,
        mode="lesson",
        title="Broken",
        components=[
            VisualStage(id="stage_main", title="Broken", mode="lesson", children=["m_1"]),
            MetricStrip(id="m_1", items=[MetricItem(label="Cash", value=ComputedBinding(path="/computed/cash"))]),
        ],
        data_model=[],
    )
    invalid_resp = client.post(
        "/api/lesson/session.1_00_preview/visual-state",
        headers=headers,
        json={"snapshot": broken_snap.model_dump(mode="json", by_alias=True)},
    )
    assert invalid_resp.status_code == 422
    assert invalid_resp.json()["detail"]["error"] == "invalid_visual_state"

    # Exceeding cognitive cap (5 child blocks in lesson mode) -> 422.
    too_busy = VisualSurfaceSnapshot(
        surface_id="surf.too_busy",
        catalog_id=VISUAL_CATALOG_ID,
        mode="lesson",
        title="Too Busy",
        components=[
            VisualStage(id="stage_main", title="Too Busy", mode="lesson", children=["c_1", "c_2", "c_3", "c_4", "c_5"]),
            Callout(id="c_1", body="One"),
            Callout(id="c_2", body="Two"),
            Callout(id="c_3", body="Three"),
            Callout(id="c_4", body="Four"),
            Callout(id="c_5", body="Five"),
        ],
        data_model=[DataModelEntry(path="/annotations/x", value="ok")],
    )
    busy_resp = client.post(
        "/api/lesson/session.1_00_preview/visual-state",
        headers=headers,
        json={"snapshot": too_busy.model_dump(mode="json", by_alias=True)},
    )
    assert busy_resp.status_code == 422


def test_dev_visuals_macro_gallery_and_live_preview_endpoints(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client, _ = _make_client(tmp_path, monkeypatch)

    resp = client.get("/api/dev/visuals/macros")
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["catalog_id"] == VISUAL_CATALOG_ID
    assert len(data["primitives"]) == 10
    assert {cap["mode"] for cap in data["cognitive_caps"]} == {"lesson", "lab", "assessment"}
    assert [m["name"] for m in data["macros"]] == list(INITIAL_MACRO_NAMES)

    banned_placeholder = re.compile(r"\b(foo|bar|baz|lorem ipsum|acme corp)\b", re.IGNORECASE)
    for item in data["macros"]:
        assert item["pending_hooks"] == []
        snap = VisualSurfaceSnapshot.model_validate(item["snapshot"])
        validate_snapshot(snap)
        assert [env["kind"] for env in item["envelopes"][:2]] == ["createSurface", "updateComponents"]
        assert not banned_placeholder.search(json.dumps(item))

    # Custom param preview recomputes server-side deterministically.
    preview = client.post(
        "/api/dev/visuals/macros/clinic_scenario/preview",
        json={"params": {"collect_invoice": True}},
    )
    assert preview.status_code == 200, preview.text
    dm = {e["path"]: e["value"] for e in preview.json()["snapshot"]["data_model"]}
    assert dm["/computed/ending_cash"] == 103000.0
    assert dm["/computed/accounts_receivable"] == 0.0

    # Unknown macro -> 404; invalid macro params -> 422.
    assert client.post("/api/dev/visuals/macros/does_not_exist/preview", json={"params": {}}).status_code == 404
    assert (
        client.post(
            "/api/dev/visuals/macros/lab_workspace/preview",
            json={"params": {"company": "NOT_A_REAL_TICKER"}},
        ).status_code
        == 422
    )


def test_visual_state_preserves_existing_progress_fields_and_decodes_flat_snapshots(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client, app = _make_client(tmp_path, monkeypatch)
    headers = {"x-learner-id": "learner-visual-preserve"}
    lesson = app.state.catalog.get_lesson("session.1_00_preview")
    first_beat = lesson.beats[0].beat_id if lesson.beats else "beat.1_00_preview.rung_1"

    # Seed pre-existing lesson_progress with completed_beat_ids, widget_states, goal_evidence.
    upsert_lesson_progress(
        app.state.db,
        LessonProgress(
            user_id="learner-visual-preserve",
            session_id="session.1_00_preview",
            current_beat_id=first_beat,
            completed_beat_ids=[first_beat],
            widget_states={"statement_explorer": {"company": "KO"}},
            active_rung=2,
            visual_state={},
            goal_evidence={"goal.1_00.revenue_cash": "observed"},
            updated_at=datetime.now(UTC),
        ),
    )

    snap = build_macro_snapshot("three_statements")
    prior = build_macro_snapshot("clinic_scenario")
    resp = client.post(
        "/api/lesson/session.1_00_preview/visual-state",
        headers=headers,
        json={
            "snapshot": snap.model_dump(mode="json", by_alias=True),
            "history": [prior.model_dump(mode="json", by_alias=True)],
        },
    )
    assert resp.status_code == 200, resp.text
    assert [h["surface_id"] for h in resp.json()["history"]] == ["surf.clinic_scenario"]

    prog = get_lesson_progress(app.state.db, user_id="learner-visual-preserve", session_id="session.1_00_preview")
    assert prog is not None
    assert prog.completed_beat_ids == [first_beat]
    assert prog.widget_states == {"statement_explorer": {"company": "KO"}}
    assert prog.goal_evidence == {"goal.1_00.revenue_cash": "observed"}

    # extract_visual_state handles flat snapshots and unrelated dicts gracefully.
    flat_active, flat_hist = extract_visual_state(snap.model_dump(mode="json", by_alias=True))
    assert flat_active == snap
    assert flat_hist == []
    assert extract_visual_state({"unrelated": True}) == (None, [])


def test_visual_state_checkpoint_supports_v2_ladder_lesson_with_empty_beats(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from persistence.seed import ensure_user
    from persistence.visual_state import save_visual_state_checkpoint

    _, app = _make_client(tmp_path, monkeypatch)
    ensure_user(app.state.db, user_id="learner-v2-ladder")
    session = app.state.catalog.get_session("session.1_00_preview")
    v2_lesson = app.state.catalog.get_lesson("session.1_00_preview").model_copy(update={"beats": []})
    # Also strip pre-seeded beat rows to prove checkpoint persistence works before /start with zero FK errors.
    with app.state.db.transaction() as conn:
        conn.execute("DELETE FROM beats WHERE session_id = ?", (session.session_id,))
    snap = build_macro_snapshot("clinic_scenario")
    prog, history = save_visual_state_checkpoint(
        app.state.db,
        user_id="learner-v2-ladder",
        session=session,
        lesson=v2_lesson,
        snapshot=snap,
        active_rung=1,
    )
    assert prog.current_beat_id == "beat.1_00_preview.rung_1"
    assert prog.active_rung == 1
    assert history == []
    assert prog.visual_state["active_surface"]["surface_id"] == "surf.clinic_scenario"


def test_dev_visuals_requires_maintainer_when_not_offline(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client, _ = _make_client(tmp_path, monkeypatch)
    monkeypatch.delenv("RAGBOT_OFFLINE", raising=False)
    monkeypatch.setenv("RAGBOT_BFF_HMAC_SECRET", "test-secret")
    monkeypatch.setenv("RAGBOT_MAINTAINER_IDS", "maintainer-1")

    sig_user = hmac.digest(b"test-secret", b"ordinary-learner", "sha256").hex()
    denied = client.get(
        "/api/dev/visuals/macros",
        headers={"x-learner-id": "ordinary-learner", "x-learner-sig": sig_user},
    )
    assert denied.status_code == 404

    sig_maint = hmac.digest(b"test-secret", b"maintainer-1", "sha256").hex()
    allowed = client.get(
        "/api/dev/visuals/macros",
        headers={"x-learner-id": "maintainer-1", "x-learner-sig": sig_maint},
    )
    assert allowed.status_code == 200
