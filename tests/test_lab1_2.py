"""Unit & API tests for Lab 1.2 (First-Pass Stock Screen), Anchor carryover/switch, and Class 1->2 gate (#105)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from api.app import create_app
from core.loader import load_curriculum
from core.progression import ordered_catalog_sessions
from labs.carryover import format_carryover_prompt_block
from labs.lab1_2_data import (
    LAB1_2_DIAGNOSTIC_CORRECT_OPTION,
    LAB1_2_LENDER_VERDICTS,
    LAB1_2_OWNER_VERDICTS,
    LAB1_2_REQUIRED_TAG_LINES,
    build_lab1_2_workspace_data,
)
from labs.lab1_2_phase1 import verify_lab1_2_phase1
from labs.lab1_2_phase2 import LAB1_2_TRAP_ERR_REGEX
from labs.lab1_2_surface import build_lab1_2_visual_surface
from labs.library import (
    get_company,
    get_contrast_peer,
    get_lab_definition,
    load_real_world_lab_library,
    verify_company_lab1_2,
)
from labs.models import LabPhase1Inputs
from labs.phase2 import match_deterministic_trap_errors
from persistence.progression import record_session_completion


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


def _assert_no_lab1_2_trap_leak(payload_text: str) -> None:
    lab = get_lab_definition("lab.1_2")
    lib = load_real_world_lab_library()
    filing_traps = [t for t in lib.trap_cards if t.lab_id == "lab.1_2"]
    lowered = payload_text.lower()
    assert "trap_cards" not in lowered
    for card in lab.trap_cards:
        assert card.trap_id.lower() not in lowered
        assert card.challenge_prompt.lower() not in lowered
    for trap in filing_traps:
        assert trap.trap_id.lower() not in lowered
        assert trap.concept_error_trigger.lower() not in lowered
        assert trap.concept_error_prompt.lower() not in lowered
        assert trap.opinion_stress_prompt.lower() not in lowered


def _accurate_lab1_2_inputs(
    ticker: str,
    *,
    primary_call: str = "Safe Cushion",
    secondary_call: str = "Watchlist",
    use_rd_roic: bool = False,
) -> dict[str, Any]:
    company = get_company(ticker)
    res = verify_company_lab1_2(company, shock_pct=-20.0)
    roic_val = (
        res.rd_adjusted_roic_after_tax_pct
        if use_rd_roic and res.rd_adjusted_roic_after_tax_pct is not None
        else res.basis_b_roic_after_tax_pct
    )
    return {
        "step": 4,
        "tagged_line_ids": list(LAB1_2_REQUIRED_TAG_LINES),
        "stress_shock_pct": -20.0,
        "include_lease_basis_b": True,
        "capitalize_rd": company.rd_history.applicable,
        "deduct_sbc_from_fcf": True,
        "user_basis_b_roic_pct": roic_val,
        "user_all_in_coverage": res.all_in_interest_coverage,
        "user_stressed_all_in_coverage": res.stressed_all_in_interest_coverage,
        "user_stress_breaks_coverage": bool(res.stress_breaks_all_in_coverage),
        "screen_diagnostic_choice": LAB1_2_DIAGNOSTIC_CORRECT_OPTION,
        "primary_call": primary_call,
        "secondary_call": secondary_call,
        "selected_evidence_paths": [
            "/computed/basis_b_roic_after_tax_pct",
            "/computed/all_in_interest_coverage",
            "/computed/stressed_all_in_interest_coverage",
        ],
        "falsifier": (
            f"I would revise my {ticker} screen call if all-in coverage fell below 3x or "
            "after-tax Basis B ROIC compressed sustainably below cost of capital."
        ),
    }


def _complete_all_class1_sessions(client: TestClient, *, user_id: str) -> None:
    catalog = load_curriculum()
    db = client.app.state.db  # type: ignore[attr-defined]
    for session in ordered_catalog_sessions(catalog):
        if session.track_id == "track.1_accounting":
            record_session_completion(
                db,
                user_id=user_id,
                session_id=session.session_id,
                completion_kind="test_passed" if session.has_test else "lesson_completed",
            )


def _complete_lab1_1_for_cmg(client: TestClient, *, headers: dict[str, str]) -> dict[str, Any]:
    start = client.post("/api/labs/lab.1_1/start", headers=headers)
    assert start.status_code == 200
    ws = start.json()
    p1 = {
        "step": 4,
        "tagged_line_ids": ws["required_tag_line_ids"],
        "user_headline_fcf": 1447.59,
        "user_payout_exceeds_fcf": True,
        "user_cash_reconciled_total": 385.91,
        "clinic_tieback_choice": "timing_and_noncash",
        "primary_call": "Mixed — Watch Closely",
        "selected_evidence_paths": [
            "/computed/ocf_to_net_income_pct",
            "/computed/free_cash_flow_m",
        ],
        "falsifier": "If operating cash flow fell below net income for two straight years, my view would change.",
    }
    assert client.post("/api/labs/lab.1_1/commit", json={"inputs": p1}, headers=headers).status_code == 200
    t1 = client.post(
        "/api/labs/lab.1_1/turn/stream",
        json={
            "message": (
                "Operating cash flow of $2,113.93M beats Net Income, Headline FCF is $1,447.59M, "
                "buybacks exceeded FCF, and cash plus restricted cash reconciles to $385.91M."
            )
        },
        headers=headers,
    )
    assert t1.status_code == 200
    t2 = client.post(
        "/api/labs/lab.1_1/turn/stream",
        json={"message": ("Repurchases are discretionary, so I keep Mixed — Watch Closely and watch cash stability.")},
        headers=headers,
    )
    assert t2.status_code == 200
    final_ws = _parse_sse_frames(t2.text)[-1][1]
    assert final_ws["session"]["status"] == "completed"
    assert final_ws["saved_brief"] is not None
    return final_ws["saved_brief"]


@pytest.fixture()
def lab12_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    app = create_app(f"sqlite:///{tmp_path / 'lab12.db'}")
    with TestClient(app) as client:
        yield client


def test_lab1_2_audited_workspace_data_and_visual_surfaces_for_all_8_companies() -> None:
    """Every Core-8 company builds deterministic Lab 1.2 screen metrics + valid A2UI v1.0 surface with zero Trap leaks."""
    lib = load_real_world_lab_library()
    assert len(lib.companies) == 8

    for company in lib.companies:
        peer = get_company(get_contrast_peer(company.ticker, "lab.1_2"))
        expected = verify_company_lab1_2(company, shock_pct=-20.0)
        ws_data = build_lab1_2_workspace_data(anchor=company, peer=peer)

        assert ws_data.verdict_options == list(LAB1_2_LENDER_VERDICTS)
        assert ws_data.secondary_verdict_options == list(LAB1_2_OWNER_VERDICTS)
        assert ws_data.screen_params is not None
        assert ws_data.screen_params.revenue == pytest.approx(company.latest_income_statement.revenue)

        by_path = {m.path: m for m in ws_data.computed_metrics}
        assert by_path["/computed/basis_b_roic_after_tax_pct"].value == pytest.approx(
            expected.basis_b_roic_after_tax_pct
        )
        assert by_path["/computed/all_in_interest_coverage"].value == pytest.approx(expected.all_in_interest_coverage)
        assert by_path["/computed/stressed_all_in_interest_coverage"].value == pytest.approx(
            expected.stressed_all_in_interest_coverage
        )
        assert by_path["/computed/sbc_adjusted_fcf"].value == pytest.approx(expected.sbc_adjusted_fcf)

        # Build & validate A2UI v1.0 VisualSurfaceSnapshot against #94 rules, zero Trap Cards.
        surface = build_lab1_2_visual_surface(
            anchor=company,
            peer=peer,
            workspace=ws_data,
            inputs=LabPhase1Inputs(),
        )
        assert surface.mode == "lab"
        assert surface.catalog_id == "diversified.v2"
        _assert_no_lab1_2_trap_leak(surface.model_dump_json())

    # Spot-check iconic audited Core-8 screen signatures (zero fabricated values).
    cmg = verify_company_lab1_2(get_company("CMG"), shock_pct=-20.0)
    assert cmg.basis_a_roic_after_tax_pct == pytest.approx(83.04, abs=0.05)
    assert cmg.basis_b_roic_after_tax_pct == pytest.approx(21.57, abs=0.05)

    msft = verify_company_lab1_2(get_company("MSFT"), shock_pct=-20.0)
    assert msft.basis_a_net_debt < 0 and msft.basis_b_net_debt > 0

    dal = verify_company_lab1_2(get_company("DAL"), shock_pct=-20.0)
    assert dal.all_in_interest_coverage == pytest.approx(5.48, abs=0.05)
    assert dal.stressed_all_in_interest_coverage == pytest.approx(-1.52, abs=0.05)
    assert dal.stress_breaks_all_in_coverage is True

    xom = verify_company_lab1_2(get_company("XOM"), shock_pct=-20.0)
    assert xom.gross_interest_coverage == pytest.approx(55.62, abs=0.05)
    assert xom.all_in_interest_coverage == pytest.approx(13.77, abs=0.05)


def test_lab1_2_phase1_verifier_accepts_basis_b_or_rd_roic_and_catches_dal_stress_miss() -> None:
    """Phase 1 verifier accepts Basis B or R&D-adjusted ROIC and flags DAL stress-break errors."""
    lly = get_company("LLY")
    nvda = get_company("NVDA")
    lly_inputs = LabPhase1Inputs.model_validate(_accurate_lab1_2_inputs("LLY", use_rd_roic=True))
    lly_ok = verify_lab1_2_phase1(anchor=lly, peer=nvda, inputs=lly_inputs)
    assert lly_ok.all_passed is True
    assert lly_ok.step1_passed is True
    assert lly_ok.step2_passed is True
    assert lly_ok.step3_passed is True
    assert lly_ok.step4_passed is True

    dal = get_company("DAL")
    cmg = get_company("CMG")
    dal_wrong = LabPhase1Inputs.model_validate(
        {
            **_accurate_lab1_2_inputs("DAL", primary_call="Fragile Credit", secondary_call="Pass"),
            "user_stressed_all_in_coverage": 2.5,
            "user_stress_breaks_coverage": False,
        }
    )
    dal_bad = verify_lab1_2_phase1(anchor=dal, peer=cmg, inputs=dal_wrong)
    assert dal_bad.all_passed is False
    mismatch_ids = {m.check_id for m in dal_bad.mismatches}
    assert "stressed_all_in_coverage" in mismatch_ids
    assert "stress_breaks_coverage" in mismatch_ids


def test_all_16_lab1_2_trap_cards_have_err_regex_coverage() -> None:
    """Every single one of the 16 audited Lab 1.2 FilingTrapSpec entries is mapped and triggers [ERR] detection."""
    lib = load_real_world_lab_library()
    filing_traps = [t for t in lib.trap_cards if t.lab_id == "lab.1_2"]
    assert len(filing_traps) == 16
    assert set(LAB1_2_TRAP_ERR_REGEX.keys()) == {trap.trap_id for trap in filing_traps}

    sample_err_utterances: dict[str, str] = {
        "trap.lab1_2.cost.margin_turnover_fin_leases": "Costco's 3.85% margin means low ROIC and a bad business.",
        "trap.lab1_2.cost.op_leverage_fortress_credit": "Costco is completely recession-proof with zero operating leverage.",
        "trap.lab1_2.cmg.zero_debt_asc842_double_count": "Chipotle is truly debt-free and keeps its 83.04% ROIC.",
        "trap.lab1_2.cmg.fixed_rent_lease_coverage": "Chipotle has infinite interest coverage and zero fixed-charge risk.",
        "trap.lab1_2.pg.low_current_ratio_supplier_float": "P&G's 0.68x current ratio signals liquidity distress same as Delta.",
        "trap.lab1_2.pg.goodwill_intangibles_roe_roic": "Goodwill is liquid collateral and 29.7% ROE equals its operating ROIC.",
        "trap.lab1_2.msft.hidden_leases_net_debt_flip": "Microsoft has $36.5B net cash and we should add the $329.1B uncommenced leases to current debt.",
        "trap.lab1_2.msft.rd_asset_and_sbc_haircut": "Capitalizing R&D always raises Microsoft's ROIC and SBC is free.",
        "trap.lab1_2.nvda.rd_roic_reset_uncommenced": "104.3% is its true ROIC so there is no need to capitalize Nvidia's R&D.",
        "trap.lab1_2.nvda.rsu_cash_tax_exceeds_sbc": "RSU tax withholdings are not a real cash cost; $96.7B headline FCF has zero SBC cash cost.",
        "trap.lab1_2.lly.pharma_10yr_rd_asset": "Expensing R&D is accurate for pharma and 77.8% ROE shows true pipeline ROIC.",
        "trap.lab1_2.lly.hidden_gross_interest": "Lilly has $0 interest expense so use the -$571M other net for interest coverage.",
        "trap.lab1_2.xom.capitalized_interest_coverage": "Exxon has 55.6x all-in interest coverage; ignore capitalized interest.",
        "trap.lab1_2.xom.equity_affiliates_capital_roic": "Exxon earns higher ROIC than Costco because of its 10.35% margin.",
        "trap.lab1_2.dal.revenue_shock_breaks_coverage": "After a -20% shock coverage stays positive above 1x for Delta.",
        "trap.lab1_2.dal.current_ratio_var_leases_sbc": "Delta's 0.40x current ratio is benign supplier float and Delta has $0 SBC.",
    }
    for trap in filing_traps:
        hits = match_deterministic_trap_errors(
            traps=[trap],
            learner_text=sample_err_utterances[trap.trap_id],
        )
        assert any(hit.trap_id == trap.trap_id for hit in hits), f"Missed [ERR] detection for {trap.trap_id}"


def test_lab1_2_carryover_anchor_switch_err_revise_and_class2_gate_api(lab12_client: TestClient) -> None:
    """Full API journey: Class 1 done -> Lab 1.2 gates Class 2 -> Lab 1.1 carryover -> Anchor switch -> Phase 2 -> Class 2 unlocked."""
    uid = "learner.lab12.e2e"
    headers = {"x-learner-id": uid}
    _complete_all_class1_sessions(lab12_client, user_id=uid)

    # 1. With all Class 1 sessions done and Lab 1.2 NOT done, Class 2 is gated at every backend boundary.
    cur_locked = lab12_client.get("/api/curriculum", headers=headers).json()
    track1 = next(t for t in cur_locked["tracks"] if t["track"]["track_id"] == "track.1_accounting")
    track2 = next(t for t in cur_locked["tracks"] if t["track"]["track_id"] == "track.2_statistics")
    lab12_milestone = next(lab for lab in track1["labs"] if lab["lab_id"] == "lab.1_2")
    assert lab12_milestone["enabled"] is True
    assert lab12_milestone["unlocked"] is True
    assert lab12_milestone["completed"] is False
    assert track2["unlocked"] is False
    assert track2["modules"][0]["sessions"][0]["unlocked"] is False
    assert "Lab 1.2" in (track2["modules"][0]["sessions"][0]["locked_reason"] or "")

    start_c2_locked = lab12_client.post("/api/lesson/session.2_00_preview/start", json={}, headers=headers)
    assert start_c2_locked.status_code == 403
    assert start_c2_locked.json()["detail"]["error"] == "session_locked"
    assert "Lab 1.2" in start_c2_locked.json()["detail"]["message"]

    vs_c2_locked = lab12_client.get("/api/lesson/session.2_00_preview/visual-state", headers=headers)
    assert vs_c2_locked.status_code == 403

    first_c2_test = next(
        s.session_id
        for s in ordered_catalog_sessions(load_curriculum())
        if s.track_id == "track.2_statistics" and s.has_test
    )
    asmt_c2_locked = lab12_client.post(
        "/api/assessment/create",
        json={"session_id": first_c2_test},
        headers=headers,
    )
    assert asmt_c2_locked.status_code == 403

    # Lab 1.2 cannot be skipped because it is the Class 1 completion gate.
    assert lab12_client.post("/api/labs/anchor", json={"ticker": "CMG"}, headers=headers).status_code == 200
    assert lab12_client.post("/api/labs/lab.1_2/skip", json={}, headers=headers).status_code == 400

    # 2. Complete Lab 1.1 on CMG -> Lab 1.2 starts with same-Anchor brief digest carryover (`prior_brief`).
    lab11_brief = _complete_lab1_1_for_cmg(lab12_client, headers=headers)
    start_cmg = lab12_client.post("/api/labs/lab.1_2/start", headers=headers)
    assert start_cmg.status_code == 200
    _assert_no_lab1_2_trap_leak(start_cmg.text)
    cmg_ws = start_cmg.json()
    assert cmg_ws["anchor"]["ticker"] == "CMG"
    assert cmg_ws["peer"]["ticker"] == "DAL"
    assert cmg_ws["carryover"]["source"] == "prior_brief"
    assert cmg_ws["carryover"]["ticker"] == "CMG"
    assert cmg_ws["carryover"]["headline_call"] == "Mixed — Watch Closely"
    assert cmg_ws["carryover"]["switched_from_ticker"] is None

    # Prompt formatter injects Lab 1.1 brief digest cleanly.
    from labs.models_screen import LabCarryoverContext

    prompt_block = format_carryover_prompt_block(LabCarryoverContext.model_validate(cmg_ws["carryover"]))
    assert "Prior Lab 1.1 Decision Brief Digest" in prompt_block
    assert "Mixed — Watch Closely" in prompt_block

    # 3. Switch Anchor Company CMG -> DAL before finishing Lab 1.2 -> neutral baseline_snapshot with switched_from_ticker="CMG".
    assert lab12_client.post("/api/labs/anchor", json={"ticker": "DAL"}, headers=headers).status_code == 200
    start_dal = lab12_client.post("/api/labs/lab.1_2/start", headers=headers)
    assert start_dal.status_code == 200
    _assert_no_lab1_2_trap_leak(start_dal.text)
    dal_ws = start_dal.json()
    assert dal_ws["anchor"]["ticker"] == "DAL"
    assert dal_ws["peer"]["ticker"] == "CMG"
    assert dal_ws["carryover"]["source"] == "baseline_snapshot"
    assert dal_ws["carryover"]["ticker"] == "DAL"
    assert dal_ws["carryover"]["switched_from_ticker"] == "CMG"
    assert dal_ws["carryover"]["headline_call"] == "Neutral Filing Baseline"

    switch_prompt = format_carryover_prompt_block(LabCarryoverContext.model_validate(dal_ws["carryover"]))
    assert "switched Anchor from CMG" in switch_prompt
    assert "do NOT claim they held a prior opinion" in switch_prompt

    # Phase 1 hint stream works over SSE with zero Trap Card leak.
    hint = lab12_client.post(
        "/api/labs/lab.1_2/turn/stream",
        json={"message": "How do operating leases change Delta's all-in interest coverage?"},
        headers=headers,
    )
    assert hint.status_code == 200
    _assert_no_lab1_2_trap_leak(hint.text)

    # Dual verdict validation: missing Owner verdict (secondary_call) fails with 400.
    dal_valid = _accurate_lab1_2_inputs("DAL", primary_call="Fragile Credit", secondary_call="Pass")
    missing_owner = {**dal_valid, "secondary_call": None}
    assert (
        lab12_client.post("/api/labs/lab.1_2/commit", json={"inputs": missing_owner}, headers=headers).status_code
        == 400
    )

    # Valid checkpoint + commit moves to Phase 2 defense.
    cp = lab12_client.post("/api/labs/lab.1_2/checkpoint", json={"inputs": dal_valid}, headers=headers)
    assert cp.status_code == 200
    assert cp.json()["phase1_verification"]["all_passed"] is True
    _assert_no_lab1_2_trap_leak(cp.text)

    committed = lab12_client.post("/api/labs/lab.1_2/commit", json={"inputs": dal_valid}, headers=headers)
    assert committed.status_code == 200
    assert committed.json()["session"]["phase"] == "defend"
    _assert_no_lab1_2_trap_leak(committed.text)

    # 4. Phase 2 [ERR] blocker -> active misconception + Revise Brief -> clean defense -> [OP] <= 1 -> completed Brief!
    err_turn = lab12_client.post(
        "/api/labs/lab.1_2/turn/stream",
        json={
            "message": "After a -20% shock coverage stays positive above 1x and Delta's 0.40x current ratio is benign supplier float."
        },
        headers=headers,
    )
    assert err_turn.status_code == 200
    err_ws = _parse_sse_frames(err_turn.text)[-1][1]
    assert err_ws["saved_brief"] is None
    assert err_ws["can_revise_brief"] is True
    assert len(err_ws["active_blockers"]) >= 1

    # Revise Brief -> re-commit -> clean defense.
    assert (
        lab12_client.post("/api/labs/lab.1_2/checkpoint", json={"reopen_phase1": True}, headers=headers).status_code
        == 200
    )
    assert lab12_client.post("/api/labs/lab.1_2/commit", json={"inputs": dal_valid}, headers=headers).status_code == 200

    op_turn = lab12_client.post(
        "/api/labs/lab.1_2/turn/stream",
        json={
            "message": (
                "Under a -20% revenue shock, Delta's high fixed costs push EBIT negative and drop all-in coverage "
                "from 5.48x to -1.52x, breaking 1.0x coverage, while its 0.40x current ratio reflects air traffic "
                "liability obligations rather than Costco-style supplier float."
            )
        },
        headers=headers,
    )
    assert op_turn.status_code == 200
    op_ws = _parse_sse_frames(op_turn.text)[-1][1]
    assert op_ws["stress_questions_asked"] == 1
    assert op_ws["active_blockers"] == []
    assert op_ws["saved_brief"] is None

    final_turn = lab12_client.post(
        "/api/labs/lab.1_2/turn/stream",
        json={
            "message": (
                "Even if premium cabin demand stays strong in peak quarters, high operating leverage and lease "
                "obligations keep my lender verdict at Fragile Credit and owner verdict at Pass unless fixed costs fall."
            )
        },
        headers=headers,
    )
    assert final_turn.status_code == 200
    final_ws = _parse_sse_frames(final_turn.text)[-1][1]
    assert final_ws["session"]["status"] == "completed"
    assert final_ws["session"]["phase"] == "complete"
    assert final_ws["saved_brief"] is not None
    assert final_ws["saved_brief"]["ticker"] == "DAL"
    assert final_ws["saved_brief"]["verdict"]["primary_call"] == "Fragile Credit"
    assert final_ws["saved_brief"]["verdict"]["secondary_call"] == "Pass"
    assert final_ws["next_lesson_session_id"] == "session.2_00_preview"

    # Zero buy/sell advice in any tutor turn.
    tutor_text = " ".join(p["text"] for t in final_ws["turns"] if t["role"] == "tutor" for p in t["paragraphs"]).lower()
    for banned in (
        "buy the stock",
        "sell the stock",
        "strong buy",
        "price target",
        "you should buy",
        "you should sell",
    ):
        assert banned not in tutor_text

    # Chronological briefs preserve CMG Lab 1.1 brief, DAL neutral baseline, and DAL Lab 1.2 brief.
    briefs = lab12_client.get("/api/labs/briefs", headers=headers).json()["briefs"]
    assert any(b["brief_id"] == lab11_brief["brief_id"] for b in briefs)
    assert any(b["ticker"] == "DAL" and b["verdict"]["is_baseline_snapshot"] is True for b in briefs)
    assert any(
        b["ticker"] == "DAL"
        and b["lab_id"] == "lab.1_2"
        and b["verdict"]["primary_call"] == "Fragile Credit"
        and b["verdict"]["secondary_call"] == "Pass"
        for b in briefs
    )

    # 5. Completing Lab 1.2 unlocks Class 2 immediately across /api/curriculum and /api/lesson/*/start!
    cur_unlocked = lab12_client.get("/api/curriculum", headers=headers).json()
    track2_after = next(t for t in cur_unlocked["tracks"] if t["track"]["track_id"] == "track.2_statistics")
    assert track2_after["unlocked"] is True
    assert track2_after["modules"][0]["sessions"][0]["unlocked"] is True

    start_c2_ok = lab12_client.post("/api/lesson/session.2_00_preview/start", json={}, headers=headers)
    assert start_c2_ok.status_code == 200


def test_lab1_2_skip_lab1_1_carryover_and_unlock_all_bypass(lab12_client: TestClient) -> None:
    """Skipping Lab 1.1 injects neutral baseline_snapshot without switched_from_ticker, and unlock_all bypasses the Class 2 gate."""
    uid = "learner.lab12.skip_and_override"
    headers = {"x-learner-id": uid}
    _complete_all_class1_sessions(lab12_client, user_id=uid)

    # Class 2 locked before unlock_all.
    assert lab12_client.post("/api/lesson/session.2_00_preview/start", json={}, headers=headers).status_code == 403

    # Skip Lab 1.1 on COST -> start Lab 1.2 on COST -> neutral baseline_snapshot with switched_from_ticker=None.
    assert lab12_client.post("/api/labs/anchor", json={"ticker": "COST"}, headers=headers).status_code == 200
    assert lab12_client.post("/api/labs/lab.1_1/skip", json={}, headers=headers).status_code == 200
    ws = lab12_client.post("/api/labs/lab.1_2/start", headers=headers).json()
    assert ws["carryover"]["source"] == "baseline_snapshot"
    assert ws["carryover"]["ticker"] == "COST"
    assert ws["carryover"]["switched_from_ticker"] is None

    # unlock_all=True bypasses the Lab 1.2 Class 2 gate immediately.
    pref = lab12_client.put("/api/curriculum/preferences", json={"unlock_all": True}, headers=headers)
    assert pref.status_code == 200
    assert lab12_client.post("/api/lesson/session.2_00_preview/start", json={}, headers=headers).status_code == 200
