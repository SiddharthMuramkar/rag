"""Invariant assertion helpers for test_backend_invariants_fuzz.py."""

from __future__ import annotations

import hmac
import random
from collections.abc import Callable

import pytest

from classroom.maths import work_out_sum
from core.finance import compute_lease_capitalization, compute_revenue_stress, compute_wacc, price_bond
from persistence.db import Database
from tests._backend_fuzz_data import CALCULATOR_SUMS, ODD_NUMBERS


def signed_headers(user_id: str, secret: str) -> dict[str, str]:
    sig = hmac.digest(secret.encode(), user_id.encode(), "sha256").hex()
    return {"x-learner-id": user_id, "x-learner-sig": sig}


def assert_finance_algebraic_identities() -> None:
    """Verify randomized algebraic identities and domain guards across core/finance."""
    rng = random.Random(1337)
    for _ in range(15):
        comms, lo_r = [rng.uniform(10, 500) for _ in range(5)], rng.uniform(1.0, 10.0)
        assert compute_lease_capitalization(comms, lo_r, thereafter_commitment=200.0).pv_leases > (
            compute_lease_capitalization(comms, lo_r + rng.uniform(0.5, 10.0), thereafter_commitment=200.0).pv_leases
        )
        face, coupon, years = rng.uniform(100, 1e5), rng.uniform(0.0, 12.0), rng.randint(1, 30)
        bond = {"face_value": face, "coupon_rate_pct": coupon, "maturity_years": years}
        assert price_bond(**bond, yield_pct=coupon) == pytest.approx(face, abs=0.01)
        assert price_bond(**bond, yield_pct=coupon + 1.0) < price_bond(**bond, yield_pct=coupon)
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

    with pytest.raises(ValueError, match="maximum of 50 years"):
        compute_lease_capitalization([1e-6], 5.0, thereafter_commitment=1000.0)
    assert compute_lease_capitalization([20.0], 5.0, thereafter_commitment=1000.0).spread_years_after == 50
    with pytest.raises(ValueError, match="maturity_years"):
        price_bond(face_value=1000.0, coupon_rate_pct=5.0, maturity_years=500, yield_pct=6.0)


def assert_calculator_answers_or_refuses() -> None:
    """Put every odd number in every place: each sum gets a real number or a plain refusal, never an error or "inf"."""
    for name, usual in CALCULATOR_SUMS.items():
        assert " = " in work_out_sum(f"{name}({', '.join(usual)})")
        for place in range(len(usual)):
            for odd in ODD_NUMBERS:
                asked = f"{name}({', '.join([*usual[:place], odd, *usual[place + 1 :]])})"
                said = work_out_sum(asked)
                answered = said.startswith(f"{asked} = ")
                assert answered or said.startswith("That sum "), (asked, said)
                assert not answered or not {"inf", "nan"} & set(said.lower().replace("-", " ").split()), (asked, said)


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
