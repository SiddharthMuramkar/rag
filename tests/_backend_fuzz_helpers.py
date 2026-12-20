"""Invariant assertion helpers for test_backend_invariants_fuzz.py."""

from __future__ import annotations

import hmac
import json
import math
import random
import re
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from core.domain import VisualSurfaceSnapshot
from core.finance import (
    compute_balance_sheet,
    compute_lease_capitalization,
    compute_revenue_stress,
    compute_simple_fcff_valuation,
    compute_terminal_value,
    compute_wacc,
    future_value,
    present_value,
    price_bond,
)
from persistence.db import Database
from tests._backend_fuzz_data import FINANCE_21_BASE_PAYLOADS
from visuals.calculators import FINANCE_PARAM_MODELS
from visuals.catalog import get_cognitive_cap
from visuals.macros import build_macro_snapshot
from visuals.pointers import parse_json_pointer
from visuals.validator import validate_snapshot

_COPY_KEYS = frozenset(
    {"title", "label", "caption", "subtitle", "text", "body", "prompt", "description", "headline", "summary", "note"}
)


def signed_headers(user_id: str, secret: str) -> dict[str, str]:
    sig = hmac.digest(secret.encode(), user_id.encode(), "sha256").hex()
    return {"x-learner-id": user_id, "x-learner-sig": sig}


def has_non_finite_json(obj: Any) -> bool:
    if isinstance(obj, float):
        return not math.isfinite(obj)
    if isinstance(obj, dict):
        return any(has_non_finite_json(v) for v in obj.values())
    if isinstance(obj, list):
        return any(has_non_finite_json(v) for v in obj)
    return False


def load_banned_jargon_rules() -> list[re.Pattern[str]]:
    jargon = json.loads(Path("web/src/copy/bannedJargon.json").read_text(encoding="utf-8"))
    return [
        re.compile(entry["pattern"], 0 if entry.get("case_sensitive") else re.IGNORECASE)
        for entries in jargon["tiers"].values()
        for entry in entries
    ]


def assert_surface_invariants(snap: VisualSurfaceSnapshot, jargon_rules: list[re.Pattern[str]]) -> None:
    validate_snapshot(snap)
    root = next(c for c in snap.components if c.component == "VisualStage")
    cap = get_cognitive_cap(snap.mode)
    assert len(root.children) <= cap.max_stage_blocks
    assert sum(len(c.controls) for c in snap.components if c.component == "ControlGroup") <= cap.max_controls
    for entry in snap.data_model:
        parse_json_pointer(entry.path)
        assert not has_non_finite_json(entry.value)

    def _scan(obj: Any, key: str = "", path: str = "") -> None:
        if isinstance(obj, str) and (key in _COPY_KEYS or path.startswith("data.annotations.")):
            assert not any(pat.search(obj) for pat in jargon_rules), f"banned jargon in {path}: {obj!r}"
        elif isinstance(obj, dict):
            for k, v in obj.items():
                _scan(v, k, f"{path}.{k}" if path else k)
        elif isinstance(obj, list):
            for item in obj:
                _scan(item, key, path)

    _scan(snap.model_dump(mode="json"))


def assert_finance_algebraic_identities() -> None:
    """Verify randomized algebraic identities and domain guards across core/finance."""
    rng = random.Random(1337)
    for _ in range(15):
        bs = compute_balance_sheet(
            cash=rng.uniform(0, 1e4),
            accounts_receivable=rng.uniform(0, 5e3),
            ppe_net=rng.uniform(0, 5e4),
            accounts_payable=rng.uniform(0, 5e3),
            long_term_debt=rng.uniform(0, 2e4),
        )
        assert bs.balances is True and bs.total_assets == bs.total_liabilities_and_equity
        comms, lo_r = [rng.uniform(10, 500) for _ in range(5)], rng.uniform(1.0, 10.0)
        assert compute_lease_capitalization(comms, lo_r, thereafter_commitment=200.0).pv_leases > (
            compute_lease_capitalization(comms, lo_r + rng.uniform(0.5, 10.0), thereafter_commitment=200.0).pv_leases
        )
        amt, rate, yrs = rng.uniform(100, 1e5), rng.uniform(0.5, 15.0), rng.randint(1, 20)
        assert present_value(future_value(amt, rate, yrs), rate, yrs) == pytest.approx(amt, rel=1e-3, abs=0.05)
        kw = {"risk_free_rate_pct": 4.0, "equity_risk_premium_pct": 5.0, "tax_rate_pct": 25.0, "debt_weight_pct": 30.0}
        w0 = compute_wacc(beta=1.0, pre_tax_cost_of_debt_pct=6.0, **kw)
        assert compute_wacc(beta=1.5, pre_tax_cost_of_debt_pct=6.0, **kw).wacc_pct > w0.wacc_pct
        assert compute_wacc(beta=1.0, pre_tax_cost_of_debt_pct=8.0, **kw).wacc_pct > w0.wacc_pct
        rev = rng.uniform(500, 5e4)
        var, fix = rev * rng.uniform(0.1, 0.7), rev * rng.uniform(0.05, 0.3)
        st = compute_revenue_stress(rev, var, fix, shock_pct=-20.0, interest_expense=10.0)
        assert st.stressed_revenue == pytest.approx(rev * 0.8, abs=0.05)
        assert st.stressed_ebit == pytest.approx((rev - var - fix) - 0.2 * (rev - var), abs=0.05)
        assert st.stressed_ebit <= st.base_ebit

    assert (
        compute_terminal_value(
            final_year_fcff=100.0, wacc_pct=4.0, terminal_growth_pct=4.0, years_to_terminal=5
        ).terminal_value
        is None
    )
    with pytest.raises(ValueError, match="maximum of 50 years"):
        compute_lease_capitalization([1e-6], 5.0, thereafter_commitment=1000.0)
    assert compute_lease_capitalization([20.0], 5.0, thereafter_commitment=1000.0).spread_years_after == 50
    with pytest.raises(ValueError, match="maturity_years"):
        price_bond(face_value=1000.0, coupon_rate_pct=5.0, maturity_years=500, yield_pct=6.0)
    with pytest.raises(ValueError, match="wacc_pct"):
        compute_simple_fcff_valuation(
            base_revenue=100,
            annual_growth_rates_pct=[5],
            annual_operating_margins_pct=[20],
            tax_rate_pct=25,
            sales_to_capital_ratio=2,
            wacc_pct=-100.0,
            terminal_growth_pct=2,
        )


def assert_finance_21_http_fuzz(client: TestClient) -> None:
    """Fuzz every numeric param across all 21 finance operations; never emit 5xx or NaN/Inf."""
    assert set(FINANCE_21_BASE_PAYLOADS) == set(FINANCE_PARAM_MODELS) and len(FINANCE_21_BASE_PAYLOADS) == 21
    for op, base in FINANCE_21_BASE_PAYLOADS.items():
        r0 = client.post("/api/finance/compute", json={"operation": op, "params": base})
        assert r0.status_code == 200 and not has_non_finite_json(r0.json())
        for k, v in base.items():
            if isinstance(v, (int, float)) and not isinstance(v, bool):
                for b in (0.0, 1e-12, -100.0, 1000.0, 1e300):
                    p = {**base, k: int(b) if isinstance(v, int) and abs(b) < 1e9 else b}
                    r = client.post("/api/finance/compute", json={"operation": op, "params": p})
                    assert r.status_code in (200, 422), (op, k, b, r.status_code)
                    if r.status_code == 200:
                        assert not has_non_finite_json(r.json())


def assert_cross_user_isolation(client: TestClient, hdr_a: dict[str, str], hdr_b: dict[str, str]) -> None:
    """Assert user-a preferences, assessments, and visual checkpoints are invisible to user-b."""
    assert client.put("/api/curriculum/preferences", json={"unlock_all": True}, headers=hdr_a).status_code == 200
    assert client.get("/api/curriculum", headers=hdr_b).json()["unlock_all"] is False

    ac = client.post("/api/assessment/create", json={"session_id": "session.1_02_income_statements"}, headers=hdr_a)
    assert ac.status_code == 200
    aid = ac.json()["assessment_id"]
    for m, p, b in (
        ("GET", f"/api/assessment/{aid}", None),
        ("POST", f"/api/assessment/{aid}/submit", {"responses": {}}),
        ("POST", f"/api/assessment/{aid}/discard", {"reason": "x"}),
        ("GET", f"/api/assessment/{aid}/result", None),
    ):
        assert client.request(m, p, json=b, headers=hdr_b).status_code == 404
    assert client.get("/api/assessment/session/session.1_02_income_statements", headers=hdr_b).json()["attempts"] == []

    snap = build_macro_snapshot("clinic_scenario", {"starting_cash": 77777})
    r_save = client.post(
        "/api/lesson/session.1_00_preview/visual-state", json={"snapshot": snap.model_dump(mode="json")}, headers=hdr_a
    )
    assert r_save.status_code == 200
    assert "77777" in client.get("/api/lesson/session.1_00_preview/visual-state", headers=hdr_a).text
    assert "77777" not in client.get("/api/lesson/session.1_00_preview/visual-state", headers=hdr_b).text


def seed_and_verify_pre_v2_upgrade(db: Database, ts: str, upgrade_fn: Callable[[], None]) -> None:
    """Seed 001-006 rows, run 007-008 upgrade, and assert preserved data plus safe v2 defaults."""
    with db.transaction() as conn:
        conn.execute("INSERT INTO users (user_id, created_at, updated_at) VALUES (?, ?, ?)", ("u1", ts, ts))
        conn.execute(
            "INSERT INTO tracks (track_id, number, title, purpose) VALUES (?, ?, ?, ?)", ("track.1", 1, "T1", "P1")
        )
        conn.execute(
            "INSERT INTO modules (module_id, track_id, sort_order, title, summary) VALUES (?, ?, ?, ?, ?)",
            ("m.1", "track.1", 1, "M1", "S1"),
        )
        conn.execute(
            "INSERT INTO sessions (session_id, module_id, track_id, sort_order, title, summary, lesson_id) "
            "VALUES (?, ?, ?, ?, ?, ?, ?)",
            ("s.1", "m.1", "track.1", 1, "S1", "Sum", "l.1"),
        )
        conn.execute(
            "INSERT INTO concepts (concept_id, name, plain_definition, track_id, difficulty) VALUES (?, ?, ?, ?, ?)",
            ("c.1", "C1", "Def", "track.1", 1),
        )
        conn.execute(
            "INSERT INTO beats (beat_id, session_id, sort_order, concept_id, title, paragraphs_json) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            ("b.1", "s.1", 1, "c.1", "B1", "[]"),
        )
        conn.execute(
            "INSERT INTO mastery (user_id, concept_id, level, confidence, evidence_count) VALUES (?, ?, ?, ?, ?)",
            ("u1", "c.1", "working", 0.5, 2),
        )
        conn.execute(
            "INSERT INTO model_calls (call_id, call_site, model_id, prompt_version, input_tokens, output_tokens, "
            "latency_ms, first_attempt_valid, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            ("mc1", "tutor", "m", "v1", 10, 5, 10, 1, ts),
        )
        conn.execute(
            "INSERT INTO lesson_progress (user_id, session_id, current_beat_id, completed_beat_ids_json, "
            "widget_states_json, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
            ("u1", "s.1", "b.1", '["b.1"]', '{"k":1}', ts),
        )

    upgrade_fn()
    with db.transaction() as conn:
        assert conn.fetch_one("SELECT level, review_stage FROM mastery WHERE user_id = ?", ("u1",)) == {
            "level": "working",
            "review_stage": 0,
        }
        assert conn.fetch_one(
            "SELECT cached_input_tokens, fallback_used, provider FROM model_calls WHERE call_id = ?", ("mc1",)
        ) == {"cached_input_tokens": 0, "fallback_used": 0, "provider": None}
        assert conn.fetch_one(
            "SELECT current_beat_id, active_rung, visual_state_json, goal_evidence_json "
            "FROM lesson_progress WHERE user_id = ?",
            ("u1",),
        ) == {"current_beat_id": "b.1", "active_rung": 1, "visual_state_json": "{}", "goal_evidence_json": "{}"}
        conn.execute(
            "INSERT INTO anchor_companies (user_id, ticker, selected_at, updated_at) VALUES (?, ?, ?, ?)",
            ("u1", "MSFT", ts, ts),
        )
        assert conn.fetch_one("SELECT ticker FROM anchor_companies WHERE user_id = ?", ("u1",)) == {"ticker": "MSFT"}
        conn.execute(
            "INSERT INTO misconception_ledger "
            "(misconception_id, user_id, concept_id, source_kind, source_id, summary, created_at, updated_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            ("misc.1", "u1", "c.1", "lesson_check", "b.1", "confused cash vs profit", ts, ts),
        )
        assert conn.fetch_one("SELECT state FROM misconception_ledger WHERE misconception_id = ?", ("misc.1",)) == {
            "state": "active"
        }
