"""API contract & 7-frame SSE streaming tests for Real-World Lab endpoints (api/labs.py, #104)."""

from __future__ import annotations

import json
from typing import Any

import pytest
from fastapi.testclient import TestClient

from api.app import create_app
from labs.library import get_lab_definition


def _parse_sse_frames(body: str) -> list[tuple[str, dict[str, Any]]]:
    frames: list[tuple[str, dict[str, Any]]] = []
    for raw_block in body.split("\n\n"):
        block = raw_block.strip()
        if not block:
            continue
        event_name = "message"
        data_lines: list[str] = []
        for line in block.splitlines():
            if line.startswith("event:"):
                event_name = line.split(":", 1)[1].strip()
            elif line.startswith("data:"):
                data_lines.append(line.split(":", 1)[1].strip())
        if data_lines:
            frames.append((event_name, json.loads("\n".join(data_lines))))
    return frames


def _assert_no_trap_card_leak(payload_text: str) -> None:
    lab = get_lab_definition("lab.1_1")
    lowered = payload_text.lower()
    assert "trap_cards" not in lowered
    for card in lab.trap_cards:
        assert card.trap_id.lower() not in lowered
        assert card.challenge_prompt.lower() not in lowered


@pytest.fixture()
def lab_client(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    app = create_app(":memory:")
    return TestClient(app)


def test_get_labs_lock_gate_and_anchor_selection_contract(lab_client: TestClient) -> None:
    """GET /api/labs exposes Core-8 starters + all 8, respects Lesson 1.04a lock gate, and strips Trap Cards."""
    res = lab_client.get("/api/labs")
    assert res.status_code == 200
    _assert_no_trap_card_leak(res.text)
    body = res.json()
    assert body["anchor"] is None
    assert [c["ticker"] for c in body["starter_companies"]] == ["COST", "CMG", "PG", "MSFT"]
    assert len(body["all_companies"]) == 8

    lab11 = next(item for item in body["labs"] if item["lab"]["lab_id"] == "lab.1_1")
    assert lab11["unlocked"] is False
    assert "1.04a" in (lab11["locked_reason"] or "")

    # Starting a locked lab fails with session_locked 403 for BFF classification.
    locked_res = lab_client.post("/api/labs/lab.1_1/start")
    assert locked_res.status_code == 403
    assert locked_res.json()["detail"]["error"] == "session_locked"

    # Unlock via curriculum preferences; starting without an Anchor fails with 400.
    pref = lab_client.put("/api/curriculum/preferences", json={"unlock_all": True})
    assert pref.status_code == 200
    no_anchor = lab_client.post("/api/labs/lab.1_1/start")
    assert no_anchor.status_code == 400

    # Invalid ticker rejected; valid starter accepted.
    bad_anchor = lab_client.post("/api/labs/anchor", json={"ticker": "FAKE"})
    assert bad_anchor.status_code == 400
    good_anchor = lab_client.post("/api/labs/anchor", json={"ticker": "COST"})
    assert good_anchor.status_code == 200
    assert good_anchor.json()["ticker"] == "COST"

    # Start Lab 1.1 -> returns client-safe workspace + validated A2UI visual_surface, zero Trap Cards.
    started = lab_client.post("/api/labs/lab.1_1/start")
    assert started.status_code == 200
    _assert_no_trap_card_leak(started.text)
    ws = started.json()
    assert ws["anchor"]["ticker"] == "COST"
    assert ws["peer"]["ticker"] == "NVDA"
    assert ws["session"]["phase"] == "investigate"
    assert ws["visual_surface"] is not None
    assert ws["visual_surface"]["mode"] == "lab"
    assert ws["visual_surface"]["catalog_id"] == "diversified.v2"

    # Unknown lab -> 404; Lab 1.2 runtime is now active -> 200 with zero Trap Card leakage.
    assert lab_client.post("/api/labs/lab.9_9/start").status_code == 404
    lab12_start = lab_client.post("/api/labs/lab.1_2/start")
    assert lab12_start.status_code == 200
    assert "trap_cards" not in lab12_start.text.lower()
    ws12 = lab12_start.json()
    assert ws12["anchor"]["ticker"] == "COST"
    assert ws12["peer"]["ticker"] == "XOM"
    assert ws12["visual_surface"] is not None
    assert ws12["visual_surface"]["mode"] == "lab"


def test_skip_lab_and_anchor_switch_persist_neutral_baseline_snapshots(lab_client: TestClient) -> None:
    """Skipping optional Lab 1.1 and switching Anchor Company persist neutral baseline_snapshots."""
    assert lab_client.put("/api/curriculum/preferences", json={"unlock_all": True}).status_code == 200
    assert lab_client.post("/api/labs/anchor", json={"ticker": "COST"}).status_code == 200

    skip_res = lab_client.post("/api/labs/lab.1_1/skip", json={})
    assert skip_res.status_code == 200
    brief = skip_res.json()
    assert brief["ticker"] == "COST"
    assert brief["verdict"]["is_baseline_snapshot"] is True
    assert brief["verdict"]["primary_call"] == "baseline_snapshot"

    # Class-end gate Lab 1.2 cannot be skipped.
    gate_skip = lab_client.post("/api/labs/lab.1_2/skip", json={})
    assert gate_skip.status_code == 400

    # Switching Anchor Company records a neutral baseline snapshot for the new ticker.
    switch_res = lab_client.post("/api/labs/anchor", json={"ticker": "CMG"})
    assert switch_res.status_code == 200
    assert switch_res.json()["ticker"] == "CMG"

    briefs_res = lab_client.get("/api/labs/briefs")
    assert briefs_res.status_code == 200
    briefs_body = briefs_res.json()
    assert briefs_body["anchor_company"]["ticker"] == "CMG"
    assert len(briefs_body["lab_titles"]) == 17
    briefs = briefs_body["briefs"]
    tickers = {(b["ticker"], b["verdict"]["is_baseline_snapshot"]) for b in briefs}
    assert ("COST", True) in tickers
    assert ("CMG", True) in tickers

    filtered = lab_client.get("/api/labs/briefs?ticker=COST")
    assert filtered.status_code == 200
    assert all(b["ticker"] == "COST" for b in filtered.json()["briefs"])


def test_skip_optional_lab1_1_before_selecting_anchor_persists_neutral_baseline_snapshot(
    lab_client: TestClient,
) -> None:
    """Skipping optional Lab 1.1 before picking an Anchor Company persists a neutral baseline_snapshot (#104-G2)."""
    assert lab_client.put("/api/curriculum/preferences", json={"unlock_all": True}).status_code == 200
    assert lab_client.get("/api/labs").json()["anchor"] is None

    skip_res = lab_client.post("/api/labs/lab.1_1/skip", json={})
    assert skip_res.status_code == 200
    brief = skip_res.json()
    assert brief["lab_id"] == "lab.1_1"
    assert brief["verdict"]["is_baseline_snapshot"] is True
    assert brief["verdict"]["primary_call"] == "baseline_snapshot"

    # Anchor remains unselected so the learner still gets to choose their own company later.
    catalog = lab_client.get("/api/labs").json()
    assert catalog["anchor"] is None
    lab11 = next(item for item in catalog["labs"] if item["lab"]["lab_id"] == "lab.1_1")
    assert lab11["skipped"] is True
    assert lab11["completed"] is False
    assert lab11["latest_brief_id"] == brief["brief_id"]

    briefs = lab_client.get("/api/labs/briefs").json()["briefs"]
    assert any(b["brief_id"] == brief["brief_id"] and b["verdict"]["is_baseline_snapshot"] for b in briefs)

    # Class-end gate Lab 1.2 still cannot be skipped even before choosing an Anchor Company.
    assert lab_client.post("/api/labs/lab.1_2/skip", json={}).status_code == 400


def test_lab1_1_sse_hint_commit_err_revise_and_clean_defense_cycle(lab_client: TestClient) -> None:
    """Full HTTP + SSE cycle: Phase 1 hint -> checkpoint -> commit -> [ERR] blocker -> Revise Brief -> [OP] -> Brief."""
    assert lab_client.put("/api/curriculum/preferences", json={"unlock_all": True}).status_code == 200
    assert lab_client.post("/api/labs/anchor", json={"ticker": "CMG"}).status_code == 200
    start_res = lab_client.post("/api/labs/lab.1_1/start")
    assert start_res.status_code == 200
    ws = start_res.json()
    required_tags = ws["required_tag_line_ids"]

    # Phase 1 optional hint streams over SSE with zero Trap Card leakage.
    hint_res = lab_client.post(
        "/api/labs/lab.1_1/turn/stream",
        json={"message": "How should I check headline free cash flow?"},
    )
    assert hint_res.status_code == 200
    assert hint_res.headers["content-type"].startswith("text/event-stream")
    _assert_no_trap_card_leak(hint_res.text)
    hint_frames = _parse_sse_frames(hint_res.text)
    hint_events = [evt for evt, _ in hint_frames]
    assert "ack" in hint_events
    assert "status" in hint_events
    assert "delta" in hint_events
    assert hint_events[-1] == "final"
    assert hint_frames[0][1]["phase"] == "investigate"

    # Premature commit with missing verdict/pills/falsifier fails with 400.
    bad_commit = lab_client.post("/api/labs/lab.1_1/commit", json={})
    assert bad_commit.status_code == 400

    # Valid Phase 1 checkpoint for CMG (OCF 2113.93, CapEx 666.34 => FCF 1447.59; buybacks 2425.52 > FCF; cash+restricted 385.91).
    phase1_inputs = {
        "step": 4,
        "tagged_line_ids": required_tags,
        "user_headline_fcf": 1447.59,
        "user_payout_exceeds_fcf": True,
        "user_cash_reconciled_total": 385.91,
        "clinic_tieback_choice": "timing_and_noncash",
        "primary_call": "Cash-Backed",
        "selected_evidence_paths": [
            "/computed/ocf_to_net_income_pct",
            "/computed/free_cash_flow_m",
        ],
        "falsifier": "I would change my call if operating cash flow fell below net income for two consecutive years.",
    }
    cp_res = lab_client.post("/api/labs/lab.1_1/checkpoint", json={"inputs": phase1_inputs})
    assert cp_res.status_code == 200
    _assert_no_trap_card_leak(cp_res.text)
    assert cp_res.json()["phase1_verification"]["all_passed"] is True

    commit_res = lab_client.post("/api/labs/lab.1_1/commit", json={"inputs": phase1_inputs})
    assert commit_res.status_code == 200
    _assert_no_trap_card_leak(commit_res.text)
    committed = commit_res.json()
    assert committed["session"]["phase"] == "defend"
    assert committed["session"]["draft_brief"] is not None

    # Phase 2 defense Turn 1: trigger [ERR] conceptual mistake (claiming buybacks were fully covered by FCF).
    err_res = lab_client.post(
        "/api/labs/lab.1_1/turn/stream",
        json={"message": ("Chipotle's buybacks were fully covered by headline FCF and we can ignore restricted cash.")},
    )
    assert err_res.status_code == 200
    err_frames = _parse_sse_frames(err_res.text)
    assert err_frames[-1][0] == "final"
    err_ws = err_frames[-1][1]
    assert err_ws["saved_brief"] is None
    assert err_ws["can_revise_brief"] is True
    assert len(err_ws["active_blockers"]) >= 1
    assert err_ws["active_blockers"][0]["lesson_href"].startswith("/learn/session.1_0")

    # Revise Brief reopens Phase 1 cleanly.
    reopen_res = lab_client.post("/api/labs/lab.1_1/checkpoint", json={"reopen_phase1": True})
    assert reopen_res.status_code == 200
    assert reopen_res.json()["session"]["phase"] == "investigate"

    revised_inputs = {**phase1_inputs, "primary_call": "Mixed — Watch Closely"}
    recommit = lab_client.post("/api/labs/lab.1_1/commit", json={"inputs": revised_inputs})
    assert recommit.status_code == 200
    assert recommit.json()["session"]["phase"] == "defend"

    # Phase 2 Turn 2: clean defense -> triggers <= 1 concise [OP] stress question.
    t2 = lab_client.post(
        "/api/labs/lab.1_1/turn/stream",
        json={
            "message": (
                "Operating cash flow of $2,113.93M beats Net Income, and after $666.34M CapEx headline FCF "
                "is $1,447.59M, so $2,425.52M of buybacks exceeded FCF and drew down balance sheet liquidity."
            )
        },
    )
    assert t2.status_code == 200
    t2_ws = _parse_sse_frames(t2.text)[-1][1]
    assert t2_ws["stress_questions_asked"] == 1
    assert t2_ws["saved_brief"] is None

    # Phase 2 Turn 3: answers counterweight -> saves completed Decision Brief and resolves blockers.
    t3 = lab_client.post(
        "/api/labs/lab.1_1/turn/stream",
        json={
            "message": (
                "Because repurchases are discretionary rather than a core operations shortfall, I keep "
                "Mixed — Watch Closely and track whether cash plus restricted cash stabilizes next year."
            )
        },
    )
    assert t3.status_code == 200
    t3_ws = _parse_sse_frames(t3.text)[-1][1]
    assert t3_ws["session"]["status"] == "completed"
    assert t3_ws["active_blockers"] == []
    assert t3_ws["saved_brief"] is not None
    assert t3_ws["saved_brief"]["verdict"]["primary_call"] == "Mixed — Watch Closely"
    assert t3_ws["saved_brief"]["verdict"]["is_baseline_snapshot"] is False

    # Briefs endpoint & catalog reflect completed status, and model_calls log both tutor and tutor_deep sites.
    briefs_after = lab_client.get("/api/labs/briefs").json()["briefs"]
    assert any(b["brief_id"] == t3_ws["saved_brief"]["brief_id"] for b in briefs_after)
    catalog_after = lab_client.get("/api/labs").json()
    lab11_after = next(item for item in catalog_after["labs"] if item["lab"]["lab_id"] == "lab.1_1")
    assert lab11_after["completed"] is True

    from persistence.model_calls import list_model_calls

    calls = list_model_calls(lab_client.app.state.db, limit=20)  # type: ignore[attr-defined]
    sites = {c.call_site for c in calls}
    assert "tutor" in sites
    assert "tutor_deep" in sites
