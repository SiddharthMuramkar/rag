"""Security P0 adversarial regression suite: finance bounds, visual validator, SQLi, IDOR, dev-gate & progress-wipe.

Covers already-hardened invariants with strict passing assertions on current HEAD:
- `core/finance/` bounds, overflow, NaN/Inf, `spread_years` cap, `maturity_years` cap, `wacc_pct=-100`, `1e-320` revenue.
- `visuals/validator.py` rejection of scalar and array `NaN` / `+Inf` / `-Inf` values.
- `persistence/db.py` Postgres SQL `?`/`%` literal preservation across quotes/comments/dollar-tags & SQLi resistance.
- Cross-user isolation (IDOR) under signed HMAC identity on `/api/lesson/{id}/visual-state`, `/api/labs/briefs`,
  `/api/mastery`, `/api/mastery/{concept_id}`, and `/api/assessment/{id}/*`.
- Non-maintainer `404` concealment across all `/api/dev/*` endpoints + hosted `VERCEL_ENV` blocking offline auth bypass.

Documents unfixed P0 bug on current HEAD (owned by Wave-1 Security Hardening `5998a5bc`):
- `POST /api/lesson/{session_id}/progress` wipes `active_rung`, `visual_state`, and `goal_evidence`
  (`agent/lesson_ops.py:persist_progress_checkpoint`), marked `xfail(strict=False)` so current HEAD stays green and
  transitions to `XPASS` automatically once `5998a5bc` merges.
"""

from __future__ import annotations

import hmac
import math
from collections.abc import Iterator
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import ValidationError

from api.app import create_app
from core.domain import (
    ComputedBinding,
    DataModelEntry,
    DecisionBrief,
    EvidencePill,
    LabVerdict,
    LessonProgress,
    MetricStrip,
    TrapOutcome,
    VisualStage,
    VisualSurfaceSnapshot,
)
from core.domain.visuals import MetricItem
from core.finance.adjustments import (
    _MAX_LEASE_SPREAD_YEARS,
    compute_accounting_ratios,
    compute_lease_capitalization,
)
from core.finance.dcf import compute_simple_fcff_valuation, compute_terminal_value
from core.finance.simple_models import compute_revenue_stress, compute_simple_pnl
from core.finance.statements import compute_income_statement
from core.finance.tvm_bonds import (
    _MAX_BOND_MATURITY_YEARS,
    compute_clean_risk_free_rate,
    discount_cash_flows,
    future_value,
    present_value,
    price_bond,
)
from persistence.db import Database, _adapt_postgres_sql
from persistence.lessons import get_lesson_progress, upsert_lesson_progress
from persistence.progression import set_unlock_all
from visuals.catalog import VISUAL_CATALOG_ID
from visuals.macros import build_macro_snapshot
from visuals.validator import VisualValidationError, parse_visual_snapshot, validate_snapshot

_HMAC_SECRET = "p0-regression-hmac-secret-test-only"
_MAINTAINER_ID = "user_p0_maintainer"
_USER_A = "user_p0_learner_alpha"
_USER_B = "user_p0_learner_beta"


def _sign(user_id: str, secret: str = _HMAC_SECRET) -> dict[str, str]:
    sig = hmac.digest(secret.encode("utf-8"), user_id.encode("utf-8"), "sha256").hex()
    return {"x-learner-id": user_id, "x-learner-sig": sig}


def _assert_all_floats_finite(obj: Any) -> None:
    if isinstance(obj, float):
        assert math.isfinite(obj), f"Expected finite float, got {obj!r}"
    elif isinstance(obj, dict):
        for v in obj.values():
            _assert_all_floats_finite(v)
    elif isinstance(obj, (list, tuple)):
        for item in obj:
            _assert_all_floats_finite(item)


class _NoLlmModelPort:
    """Fails immediately if any non-LLM security regression path tries to call an LLM."""

    def run_structured(self, **_kwargs: Any) -> Any:
        raise AssertionError("LLM ModelPort must never be called during P0 security regression tests")


@pytest.fixture(scope="module")
def security_app(tmp_path_factory: pytest.TempPathFactory) -> Iterator[FastAPI]:
    db_path = tmp_path_factory.mktemp("security_p0") / "security_p0.sqlite3"
    with pytest.MonkeyPatch.context() as mp:
        mp.setenv("RAGBOT_OFFLINE", "1")
        mp.delenv("VERCEL_ENV", raising=False)
        app = create_app(database_dsn=f"sqlite:///{db_path}", model_port=_NoLlmModelPort())  # type: ignore[arg-type]
    yield app
    app.state.db.close()


@pytest.fixture()
def hosted_client(security_app: FastAPI, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    """TestClient configured in hosted HMAC-authenticated mode (no offline bypass)."""
    monkeypatch.delenv("RAGBOT_OFFLINE", raising=False)
    monkeypatch.delenv("VERCEL_ENV", raising=False)
    monkeypatch.setenv("RAGBOT_BFF_HMAC_SECRET", _HMAC_SECRET)
    monkeypatch.setenv("RAGBOT_MAINTAINER_IDS", _MAINTAINER_ID)
    return TestClient(security_app)


# ---------------------------------------------------------------------------
# 1. core/finance/ bounds, overflow, NaN/Inf, wacc_pct=-100, 1e-320 revenue
# ---------------------------------------------------------------------------


class TestFinanceBoundsAndFiniteness:
    """Adversarial numeric bounds, overflow, subnormal, and NaN/Inf invariants in core/finance/."""

    @pytest.mark.parametrize(
        ("annual", "thereafter"),
        [
            ([1e-6], 1e12),
            ([1e-300], 1e300),  # ratio overflows to +inf
            ([1.0], 1e308),  # huge finite ratio
        ],
    )
    def test_lease_spread_years_excessive_ratio_fails_closed(self, annual: list[float], thereafter: float) -> None:
        with pytest.raises(ValueError, match=str(_MAX_LEASE_SPREAD_YEARS)):
            compute_lease_capitalization(
                annual,
                pre_tax_cost_of_debt_pct=5.0,
                thereafter_commitment=thereafter,
            )

    @pytest.mark.parametrize(
        ("annual", "thereafter", "expected_spread"),
        [
            ([20.0], 1000.0, _MAX_LEASE_SPREAD_YEARS),  # exact upper bound
            ([0.0, 0.0], 500.0, 1),  # zero average base
        ],
    )
    def test_lease_spread_years_valid_boundary_is_bounded_and_finite(
        self, annual: list[float], thereafter: float, expected_spread: int
    ) -> None:
        result = compute_lease_capitalization(
            annual,
            pre_tax_cost_of_debt_pct=5.0,
            thereafter_commitment=thereafter,
        )
        assert result.spread_years_after == expected_spread
        assert 1 <= result.spread_years_after <= _MAX_LEASE_SPREAD_YEARS
        assert len(result.annual_commitments) == len(annual) + result.spread_years_after
        assert math.isfinite(result.pv_leases)
        assert math.isfinite(result.adjusted_debt)
        assert math.isfinite(result.adjusted_ebit)

    def test_lease_capitalization_extreme_discount_rate_does_not_overflow(self) -> None:
        result = compute_lease_capitalization(
            [100.0, 100.0, 100.0],
            pre_tax_cost_of_debt_pct=1e6,
            thereafter_commitment=500.0,
        )
        assert math.isfinite(result.pv_leases)
        assert result.pv_leases >= 0.0

    @pytest.mark.parametrize("bad", [float("nan"), float("inf"), float("-inf"), -1.0])
    def test_lease_capitalization_rejects_non_finite_and_negative_inputs(self, bad: float) -> None:
        with pytest.raises(ValueError):
            compute_lease_capitalization([bad], pre_tax_cost_of_debt_pct=5.0)
        with pytest.raises(ValueError):
            compute_lease_capitalization([100.0], pre_tax_cost_of_debt_pct=bad)
        with pytest.raises(ValueError):
            compute_lease_capitalization([100.0], pre_tax_cost_of_debt_pct=5.0, thereafter_commitment=bad)
        with pytest.raises(ValueError):
            compute_lease_capitalization([100.0], pre_tax_cost_of_debt_pct=5.0, hidden_finance_lease_liability=bad)
        with pytest.raises(ValueError):
            compute_lease_capitalization([100.0], pre_tax_cost_of_debt_pct=5.0, uncommenced_lease_commitments=bad)
        with pytest.raises(ValueError):
            compute_lease_capitalization(
                [100.0],
                pre_tax_cost_of_debt_pct=5.0,
                post_asc842=True,
                reported_operating_lease_liability=bad,
            )

    @pytest.mark.parametrize("bad_maturity", [0, -1, -100, _MAX_BOND_MATURITY_YEARS + 1, 10_000_000])
    def test_bond_maturity_years_strictly_bounded(self, bad_maturity: int) -> None:
        with pytest.raises(ValueError, match="maturity_years"):
            price_bond(face_value=1000.0, coupon_rate_pct=5.0, maturity_years=bad_maturity, yield_pct=5.0)

    def test_bond_maturity_upper_boundary_succeeds_with_finite_price(self) -> None:
        res = price_bond(
            face_value=1000.0,
            coupon_rate_pct=5.0,
            maturity_years=_MAX_BOND_MATURITY_YEARS,
            yield_pct=5.0,
        )
        assert len(res.schedule) == _MAX_BOND_MATURITY_YEARS
        assert math.isfinite(res.price)
        assert res.price == pytest.approx(1000.0, abs=0.05)

    @pytest.mark.parametrize("bad_rate", [-100.0, -100.01, -500.0, float("nan"), float("inf"), float("-inf")])
    def test_tvm_rejects_minus_100_percent_and_non_finite_rates(self, bad_rate: float) -> None:
        with pytest.raises(ValueError):
            present_value(100.0, bad_rate, 5.0)
        with pytest.raises(ValueError):
            future_value(100.0, bad_rate, 5.0)
        with pytest.raises(ValueError):
            discount_cash_flows([100.0, 100.0], bad_rate)
        with pytest.raises(ValueError):
            price_bond(face_value=1000.0, coupon_rate_pct=5.0, maturity_years=5, yield_pct=bad_rate)

    def test_tvm_handles_extreme_exponents_and_non_finite_cash_flows(self) -> None:
        # Horizon beyond MAX_TVM_YEARS (200) fails closed with ValueError
        with pytest.raises(ValueError, match="years"):
            present_value(1000.0, 1e6, 1000.0)
        with pytest.raises(ValueError, match="years"):
            future_value(1000.0, 1e6, 1000.0)
        # Huge positive discount rate within valid horizon overflows denominator -> PV safely decays to 0.0
        assert present_value(1000.0, 1e6, 200.0) == 0.0
        # Compounding overflow within valid horizon raises OverflowError rather than returning inf
        with pytest.raises(OverflowError, match="overflowed"):
            future_value(1000.0, 1e6, 200.0)
        for bad in (float("nan"), float("inf"), float("-inf")):
            with pytest.raises(ValueError):
                present_value(bad, 5.0, 5.0)
            with pytest.raises(ValueError):
                discount_cash_flows([100.0, bad], 5.0)
            with pytest.raises(ValueError):
                compute_clean_risk_free_rate(government_bond_yield_pct=bad, sovereign_default_spread_pct=1.0)

    @pytest.mark.parametrize("bad_wacc", [-100.0, -100.5, -250.0, float("nan"), float("inf"), float("-inf")])
    def test_dcf_wacc_minus_100_and_non_finite_fail_closed(self, bad_wacc: float) -> None:
        tv = compute_terminal_value(
            final_year_fcff=100.0,
            wacc_pct=bad_wacc,
            terminal_growth_pct=-150.0,
            years_to_terminal=5.0,
        )
        assert tv.terminal_value is None
        assert tv.pv_terminal_value is None

        with pytest.raises(ValueError, match="wacc_pct"):
            compute_simple_fcff_valuation(
                base_revenue=1000.0,
                annual_growth_rates_pct=[5.0, 5.0],
                annual_operating_margins_pct=[15.0, 15.0],
                tax_rate_pct=25.0,
                sales_to_capital_ratio=2.0,
                wacc_pct=bad_wacc,
                terminal_growth_pct=2.0,
            )

    def test_dcf_overflow_and_non_finite_inputs_never_leak_nan_or_inf(self) -> None:
        for bad in (float("nan"), float("inf"), float("-inf")):
            with pytest.raises(ValueError, match="finite"):
                compute_terminal_value(
                    final_year_fcff=bad,
                    wacc_pct=9.0,
                    terminal_growth_pct=2.5,
                    years_to_terminal=5.0,
                )

        # Horizon beyond MAX_TERMINAL_YEARS (200) fails closed
        with pytest.raises(ValueError, match="years_to_terminal"):
            compute_terminal_value(
                final_year_fcff=100.0,
                wacc_pct=1e6,
                terminal_growth_pct=2.0,
                years_to_terminal=1000.0,
            )

        # Extreme exponent in terminal discount factor within valid horizon -> PV decays to 0.0 cleanly
        extreme_tv = compute_terminal_value(
            final_year_fcff=100.0,
            wacc_pct=1e6,
            terminal_growth_pct=2.0,
            years_to_terminal=200.0,
        )
        assert extreme_tv.terminal_value is not None and math.isfinite(extreme_tv.terminal_value)
        assert extreme_tv.pv_terminal_value == 0.0

        # Revenue compounding past IEEE-754 max raises OverflowError cleanly
        with pytest.raises(OverflowError, match="overflowed"):
            compute_simple_fcff_valuation(
                base_revenue=1e305,
                annual_growth_rates_pct=[500.0, 500.0, 500.0, 500.0],
                annual_operating_margins_pct=[20.0, 20.0, 20.0, 20.0],
                tax_rate_pct=25.0,
                sales_to_capital_ratio=2.0,
                wacc_pct=9.0,
                terminal_growth_pct=2.5,
            )

    def test_subnormal_1e_minus_320_revenue_never_overflows_or_divides_by_zero(self) -> None:
        tiny_rev = 1e-320
        assert tiny_rev > 0.0  # IEEE-754 subnormal positive float

        inc = compute_income_statement(revenue=tiny_rev, cogs=100.0, sga=50.0, interest_expense=10.0)
        assert inc.gross_margin_pct == 0.0
        assert inc.operating_margin_pct == 0.0
        assert inc.net_margin_pct == 0.0
        _assert_all_floats_finite(inc.__dict__)

        ratios = compute_accounting_ratios(
            revenue=tiny_rev,
            ebit=50.0,
            net_income=30.0,
            depreciation=10.0,
            interest_expense=tiny_rev,
            tax_rate=0.25,
            book_equity=tiny_rev,
            total_debt=0.0,
            cash=0.0,
            current_assets=100.0,
            accounts_receivable=20.0,
            current_liabilities=tiny_rev,
        )
        assert ratios.operating_margin_pct is None
        assert ratios.roe_pct is None
        assert ratios.interest_coverage is None
        assert ratios.current_ratio is None
        assert ratios.quick_ratio is None
        _assert_all_floats_finite(ratios.__dict__)

        pnl = compute_simple_pnl(revenue=tiny_rev, variable_costs=0.0, fixed_costs=100.0)
        assert pnl.contribution_margin_pct is None
        assert pnl.operating_margin_pct is None
        assert pnl.net_margin_pct is None
        assert pnl.breakeven_revenue is None
        _assert_all_floats_finite(pnl.__dict__)

        stress = compute_revenue_stress(revenue=tiny_rev, variable_costs=0.0, fixed_costs=100.0, shock_pct=-20.0)
        assert stress.base_operating_margin_pct is None
        assert stress.stressed_operating_margin_pct is None
        _assert_all_floats_finite(stress.__dict__)

    def test_finance_compute_http_endpoint_enforces_bounds_and_finiteness(self, hosted_client: TestClient) -> None:
        headers = _sign(_USER_A)

        # Excessive bond maturity -> clean 422
        r_bond = hosted_client.post(
            "/api/finance/compute",
            headers=headers,
            json={
                "operation": "price_bond",
                "params": {"face_value": 1000.0, "coupon_rate_pct": 5.0, "maturity_years": 50000, "yield_pct": 5.0},
            },
        )
        assert r_bond.status_code == 422

        # wacc_pct = -100 -> clean 422
        r_dcf = hosted_client.post(
            "/api/finance/compute",
            headers=headers,
            json={
                "operation": "simple_fcff_valuation",
                "params": {
                    "base_revenue": 1000.0,
                    "annual_growth_rates_pct": [5.0],
                    "annual_operating_margins_pct": [15.0],
                    "tax_rate_pct": 25.0,
                    "sales_to_capital_ratio": 2.0,
                    "wacc_pct": -100.0,
                    "terminal_growth_pct": 2.0,
                },
            },
        )
        assert r_dcf.status_code == 422

        # Subnormal 1e-320 revenue -> 200 with strictly finite JSON
        r_subnormal = hosted_client.post(
            "/api/finance/compute",
            headers=headers,
            json={"operation": "income_statement", "params": {"revenue": 1e-320, "cogs": 100.0}},
        )
        assert r_subnormal.status_code == 200, r_subnormal.text
        _assert_all_floats_finite(r_subnormal.json())

        # Huge lease thereafter ratio -> fail-closed 422 (DoS guard)
        r_lease_dos = hosted_client.post(
            "/api/finance/compute",
            headers=headers,
            json={
                "operation": "lease_capitalization",
                "params": {
                    "annual_commitments": [1e-6],
                    "pre_tax_cost_of_debt_pct": 5.0,
                    "thereafter_commitment": 1e12,
                },
            },
        )
        assert r_lease_dos.status_code == 422

        # Valid upper-boundary lease spread -> 200 with spread_years_after == 50 and finite JSON
        r_lease_ok = hosted_client.post(
            "/api/finance/compute",
            headers=headers,
            json={
                "operation": "lease_capitalization",
                "params": {
                    "annual_commitments": [20.0],
                    "pre_tax_cost_of_debt_pct": 5.0,
                    "thereafter_commitment": 1000.0,
                },
            },
        )
        assert r_lease_ok.status_code == 200, r_lease_ok.text
        lease_json = r_lease_ok.json()
        assert lease_json["result"]["spread_years_after"] == _MAX_LEASE_SPREAD_YEARS
        _assert_all_floats_finite(lease_json)


# ---------------------------------------------------------------------------
# 2. visuals/validator.py NaN / Inf rejection
# ---------------------------------------------------------------------------


def _minimal_snapshot_with_value(value: Any, *, bypass_model_validation: bool = False) -> VisualSurfaceSnapshot:
    entry = (
        DataModelEntry.model_construct(path="/computed/cash", value=value)
        if bypass_model_validation
        else DataModelEntry(path="/computed/cash", value=value)
    )
    return VisualSurfaceSnapshot(
        surface_id="surf.p0_nan_check",
        catalog_id=VISUAL_CATALOG_ID,
        mode="lesson",
        title="Finiteness Guard",
        components=[
            VisualStage(id="stage_main", title="Finiteness Guard", mode="lesson", children=["kpi_1"]),
            MetricStrip(
                id="kpi_1",
                items=[MetricItem(label="Cash", value=ComputedBinding(path="/computed/cash"))],
            ),
        ],
        data_model=[entry],
    )


class TestVisualValidatorNonFiniteRejection:
    """`core.domain.visuals` and `visuals/validator.py` must reject NaN, +Inf, and -Inf in scalar and list values."""

    @pytest.mark.parametrize(
        "bad_value",
        [
            float("nan"),
            float("inf"),
            float("-inf"),
            [1.0, float("nan"), 3.0],
            [float("inf")],
            [0.0, float("-inf")],
        ],
    )
    def test_validate_and_parse_snapshot_reject_non_finite_values(self, bad_value: Any) -> None:
        # 1. Domain model rejects non-finite values immediately at construction time
        with pytest.raises(ValidationError, match="finite"):
            DataModelEntry(path="/computed/cash", value=bad_value)

        # 2. Defense-in-depth: validate_snapshot still rejects unvalidated/constructed entries
        snap = _minimal_snapshot_with_value(bad_value, bypass_model_validation=True)
        with pytest.raises(VisualValidationError, match="non-finite"):
            validate_snapshot(snap)

        # 3. parse_visual_snapshot rejects raw dict payloads with non-finite values
        raw = snap.model_dump(by_alias=True)
        with pytest.raises(VisualValidationError, match="finite"):
            parse_visual_snapshot(raw)

    def test_validate_snapshot_accepts_finite_values(self) -> None:
        snap = _minimal_snapshot_with_value(420.5)
        root = validate_snapshot(snap)
        assert root.id == "stage_main"


# ---------------------------------------------------------------------------
# 3. persistence/db.py SQL injection & ?/% literal preservation
# ---------------------------------------------------------------------------


class TestPersistenceDbSqlSafety:
    """Postgres SQL placeholder translation preserves literals/comments and SQLite binding resists SQLi."""

    def test_adapt_postgres_sql_preserves_question_and_escapes_percent_literals(self) -> None:
        cases = [
            # Single-quoted string literal with ? and %
            (
                "SELECT * FROM t WHERE note = 'why? 100%' AND id = ?",
                "SELECT * FROM t WHERE note = 'why? 100%%' AND id = %s",
            ),
            # Escaped single quotes inside string literal
            (
                "SELECT * FROM t WHERE note = 'it''s? 50%' AND id = ?",
                "SELECT * FROM t WHERE note = 'it''s? 50%%' AND id = %s",
            ),
            # Postgres E-string with backslash-escaped quote followed by ?
            (
                r"SELECT * FROM t WHERE note = E'escaped \' quote ? 25%' AND id = ?",
                r"SELECT * FROM t WHERE note = E'escaped \' quote ? 25%%' AND id = %s",
            ),
            # Double-quoted identifier containing ? and %
            (
                'SELECT "col?%" FROM t WHERE id = ?',
                'SELECT "col?%%" FROM t WHERE id = %s',
            ),
            # Single-line comment with ? and % followed by real placeholder
            (
                "SELECT * FROM t -- keep ? and 90% in comment\nWHERE id = ?",
                "SELECT * FROM t -- keep ? and 90%% in comment\nWHERE id = %s",
            ),
            # Nested block comments with ? and %
            (
                "SELECT /* outer ? /* inner ? 50% */ still ? */ * FROM t WHERE id = ? AND label LIKE '%foo%'",
                "SELECT /* outer ? /* inner ? 50%% */ still ? */ * FROM t WHERE id = %s AND label LIKE '%%foo%%'",
            ),
            # Dollar-quoted string preserving ? and escaping %
            (
                "SELECT $tag$keep ? and 100% literal$tag$ FROM t WHERE id = ?",
                "SELECT $tag$keep ? and 100%% literal$tag$ FROM t WHERE id = %s",
            ),
        ]
        for src, expected in cases:
            assert _adapt_postgres_sql(src) == expected

    def test_adapt_postgres_sql_blocks_sqlite_insert_or_but_allows_it_in_literals(self) -> None:
        for verb in ("REPLACE", "IGNORE", "ABORT", "FAIL", "ROLLBACK"):
            with pytest.raises(ValueError, match="ON CONFLICT"):
                _adapt_postgres_sql(f"INSERT OR {verb} INTO t (id) VALUES (?)")

        # Inside string literal or comment: must NOT falsely reject
        adapted_literal = _adapt_postgres_sql("SELECT 'INSERT OR REPLACE' FROM t WHERE id = ?")
        assert adapted_literal == "SELECT 'INSERT OR REPLACE' FROM t WHERE id = %s"
        adapted_comment = _adapt_postgres_sql("SELECT 1 /* INSERT OR IGNORE */ FROM t WHERE id = ?")
        assert adapted_comment == "SELECT 1 /* INSERT OR IGNORE */ FROM t WHERE id = %s"

    def test_parameterized_queries_resist_sqli_and_preserve_special_chars(self) -> None:
        db = Database(":memory:")
        try:
            with db.transaction() as conn:
                conn.execute("CREATE TABLE notes (id TEXT PRIMARY KEY, owner TEXT NOT NULL, body TEXT NOT NULL)")
                conn.execute("INSERT INTO notes (id, owner, body) VALUES (?, ?, ?)", ("n1", "alice", "secret-alpha"))

            sqli_payloads = [
                "' OR '1'='1' --",
                "'; DROP TABLE notes; --",
                "alice' UNION SELECT id, owner, body FROM notes --",
                "? %s %%s ' \" /* nested */ $tag$?%$tag$",
            ]
            for idx, payload in enumerate(sqli_payloads):
                row_id = f"sqli-{idx}"
                with db.transaction() as conn:
                    # Attempting SQLi in WHERE clause must never match alice's row
                    leaked = conn.fetch_all("SELECT * FROM notes WHERE owner = ?", (payload,))
                    assert leaked == []

                    # Storing adversarial payload preserves exact literal bytes without altering schema
                    conn.execute(
                        "INSERT INTO notes (id, owner, body) VALUES (?, ?, ?)",
                        (row_id, "bob", payload),
                    )
                    stored = conn.fetch_one("SELECT body FROM notes WHERE id = ?", (row_id,))
                    assert stored is not None
                    assert stored["body"] == payload

            # Table and alice's original row remain completely intact
            with db.transaction() as conn:
                alice = conn.fetch_one("SELECT body FROM notes WHERE id = ?", ("n1",))
                assert alice == {"body": "secret-alpha"}
        finally:
            db.close()


# ---------------------------------------------------------------------------
# 4. Cross-user isolation (IDOR) & Non-maintainer 404 on /api/dev/*
# ---------------------------------------------------------------------------


class TestCrossUserIsolationAndAuthGuards:
    """Strict per-user isolation under signed HMAC identity and 404 concealment for /api/dev/*."""

    def test_visual_state_get_and_post_strictly_isolated_across_users(self, hosted_client: TestClient) -> None:
        headers_a = _sign(_USER_A)
        headers_b = _sign(_USER_B)

        snap_a1 = build_macro_snapshot("clinic_scenario", {"collect_invoice": True})
        snap_a2 = build_macro_snapshot("accrual_vs_cash", {"view_mode": "waterfall"})

        post_a1 = hosted_client.post(
            "/api/lesson/session.1_00_preview/visual-state",
            headers=headers_a,
            json={"snapshot": snap_a1.model_dump(mode="json", by_alias=True), "active_rung": 2},
        )
        assert post_a1.status_code == 200, post_a1.text

        post_a2 = hosted_client.post(
            "/api/lesson/session.1_00_preview/visual-state",
            headers=headers_a,
            json={"snapshot": snap_a2.model_dump(mode="json", by_alias=True)},
        )
        assert post_a2.status_code == 200, post_a2.text

        # User B must NEVER see User A's visual snapshot, history, or active_rung
        get_b = hosted_client.get("/api/lesson/session.1_00_preview/visual-state", headers=headers_b)
        assert get_b.status_code == 200
        body_b = get_b.json()
        assert body_b["snapshot"] is None
        assert body_b["history"] == []
        assert body_b["active_rung"] == 1

        # User B saving their own visual state must NOT overwrite or mutate User A's state
        snap_b = build_macro_snapshot("three_statements")
        post_b = hosted_client.post(
            "/api/lesson/session.1_00_preview/visual-state",
            headers=headers_b,
            json={"snapshot": snap_b.model_dump(mode="json", by_alias=True), "active_rung": 3},
        )
        assert post_b.status_code == 200, post_b.text

        get_a = hosted_client.get("/api/lesson/session.1_00_preview/visual-state", headers=headers_a)
        assert get_a.status_code == 200
        body_a = get_a.json()
        assert body_a["active_rung"] == 2
        assert body_a["snapshot"]["surface_id"] == "surf.accrual_vs_cash"
        assert [h["surface_id"] for h in body_a["history"]] == ["surf.clinic_scenario"]

        # Forged cross-user header (User A's id + User B's signature) must fail with 401
        forged_headers = {"x-learner-id": _USER_A, "x-learner-sig": headers_b["x-learner-sig"]}
        forged_get = hosted_client.get("/api/lesson/session.1_00_preview/visual-state", headers=forged_headers)
        assert forged_get.status_code == 401
        forged_post = hosted_client.post(
            "/api/lesson/session.1_00_preview/visual-state",
            headers=forged_headers,
            json={"snapshot": snap_b.model_dump(mode="json", by_alias=True)},
        )
        assert forged_post.status_code == 401

    def test_labs_briefs_strictly_isolated_across_users(self, security_app: FastAPI, hosted_client: TestClient) -> None:
        lab_repo = security_app.state.lab_repo
        now = datetime.now(UTC)
        lab_repo.save_anchor_company(user_id=_USER_A, ticker="NVDA", now=now)
        lab_repo.save_decision_brief(
            DecisionBrief(
                brief_id="brief.p0_isolation_nvda",
                user_id=_USER_A,
                lab_id="lab.1_accounting_quality",
                class_number=1,
                ticker="NVDA",
                peer_ticker="AMD",
                verdict=LabVerdict(
                    primary_call="Cash-backed earnings",
                    secondary_call="Operating cash flow tracks operating income closely across periods.",
                ),
                evidence_pills=[
                    EvidencePill(label="CFO / EBIT", formatted_value="1.15x", computed_path="/computed/cfo_to_ebit"),
                    EvidencePill(
                        label="Gross Margin", formatted_value="72.0%", computed_path="/computed/gross_margin_pct"
                    ),
                ],
                falsifier="If receivables growth outpaces revenue growth for two consecutive quarters.",
                trap_outcomes=[
                    TrapOutcome(
                        trap_id="trap.1_nvda_sbc",
                        concept_id="concept.income_statement",
                        severity="concept_error",
                        status="resolved",
                        note="Flagged SBC cash adjustment.",
                    )
                ],
                revision_count=0,
                created_at=now,
                updated_at=now,
            )
        )

        resp_a = hosted_client.get("/api/labs/briefs", headers=_sign(_USER_A))
        assert resp_a.status_code == 200, resp_a.text
        data_a = resp_a.json()
        assert data_a["anchor_company"]["ticker"] == "NVDA"
        assert [b["brief_id"] for b in data_a["briefs"]] == ["brief.p0_isolation_nvda"]

        # User B must not see User A's anchor company or briefs (with or without ticker filter)
        for url in ("/api/labs/briefs", "/api/labs/briefs?ticker=NVDA"):
            resp_b = hosted_client.get(url, headers=_sign(_USER_B))
            assert resp_b.status_code == 200
            data_b = resp_b.json()
            assert data_b["anchor_company"] is None
            assert data_b["briefs"] == []

    def test_mastery_overview_and_concept_detail_strictly_isolated_across_users(
        self, security_app: FastAPI, hosted_client: TestClient
    ) -> None:
        concept_id = "concept.income_statement"
        security_app.state.mastery_repo.record_lesson_evidence(
            user_id=_USER_A,
            concept_id=concept_id,
            kind="beat_check",
            target_level="working",
            source_id="session.1_02_income_statements",
            summary="User A demonstrated income statement check.",
        )

        # User A sees elevated mastery and their evidence
        a_detail = hosted_client.get(f"/api/mastery/{concept_id}", headers=_sign(_USER_A))
        assert a_detail.status_code == 200
        assert a_detail.json()["status"]["level"] == "working"
        assert a_detail.json()["status"]["evidence_count"] >= 1
        assert len(a_detail.json()["evidence"]) >= 1

        # User B sees zero evidence and baseline unseen level on both overview and detail endpoints
        b_overview = hosted_client.get("/api/mastery", headers=_sign(_USER_B))
        assert b_overview.status_code == 200
        b_ov_json = b_overview.json()
        assert b_ov_json["user_id"] == _USER_B
        assert all(ev["user_id"] == _USER_B for ev in b_ov_json.get("recent_evidence", []))
        b_concept = next(c for c in b_ov_json["concepts"] if c["concept_id"] == concept_id)
        assert b_concept["level"] == "unseen"
        assert b_concept["evidence_count"] == 0

        b_detail = hosted_client.get(f"/api/mastery/{concept_id}", headers=_sign(_USER_B))
        assert b_detail.status_code == 200
        assert b_detail.json()["user_id"] == _USER_B
        assert b_detail.json()["status"]["level"] == "unseen"
        assert b_detail.json()["status"]["evidence_count"] == 0
        assert b_detail.json()["evidence"] == []

    def test_assessment_idor_blocked_across_users(self, security_app: FastAPI, hosted_client: TestClient) -> None:
        testable_session = next(s for s in security_app.state.catalog.sessions if s.has_test)
        set_unlock_all(security_app.state.db, user_id=_USER_A, unlock_all=True)

        created = hosted_client.post(
            "/api/assessment/create",
            headers=_sign(_USER_A),
            json={"session_id": testable_session.session_id, "resume_existing": False},
        )
        assert created.status_code == 200, created.text
        payload = created.json()
        aid = payload["assessment_id"]
        first_item_id = payload["items"][0]["item_id"]

        headers_b = _sign(_USER_B)
        assert hosted_client.get(f"/api/assessment/{aid}", headers=headers_b).status_code == 404
        assert (
            hosted_client.post(
                f"/api/assessment/{aid}/save",
                headers=headers_b,
                json={"item_id": first_item_id, "answer": {"choice": "A"}},
            ).status_code
            == 404
        )
        assert hosted_client.post(f"/api/assessment/{aid}/discard", headers=headers_b).status_code == 404
        assert hosted_client.post(f"/api/assessment/{aid}/submit", headers=headers_b).status_code == 404
        assert hosted_client.get(f"/api/assessment/{aid}/result", headers=headers_b).status_code == 404

    def test_non_maintainer_gets_404_across_all_dev_endpoints_and_hosted_blocks_offline_flag(
        self, security_app: FastAPI, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.delenv("RAGBOT_OFFLINE", raising=False)
        monkeypatch.delenv("VERCEL_ENV", raising=False)
        monkeypatch.setenv("RAGBOT_BFF_HMAC_SECRET", _HMAC_SECRET)
        monkeypatch.setenv("RAGBOT_MAINTAINER_IDS", _MAINTAINER_ID)
        client = TestClient(security_app)

        dev_requests: list[tuple[str, str, dict[str, Any] | None]] = [
            ("GET", "/api/dev/retrieval/meta", None),
            (
                "POST",
                "/api/dev/retrieval/search",
                {"text": "operating profit", "concepts": ["concept.income_statement"]},
            ),
            ("GET", "/api/dev/retrieval/logs", None),
            ("GET", "/api/dev/widgets/fixtures", None),
            ("GET", "/api/dev/items", None),
            ("GET", "/api/dev/calls", None),
            ("GET", "/api/dev/sessions/session.1_00_preview/trace", None),
            ("GET", "/api/dev/visuals/macros", None),
            ("POST", "/api/dev/visuals/macros/clinic_scenario/preview", {"params": {}}),
        ]

        user_headers = _sign(_USER_A)
        maint_headers = _sign(_MAINTAINER_ID)

        for method, path, body in dev_requests:
            # Unauthenticated -> 401
            unauth = client.request(method, path, json=body)
            assert unauth.status_code == 401, f"{method} {path} unauth returned {unauth.status_code}"

            # Signed non-maintainer -> strictly 404 (not 403 or 200)
            denied = client.request(method, path, headers=user_headers, json=body)
            assert denied.status_code == 404, f"{method} {path} non-maintainer returned {denied.status_code}"

        # Signed maintainer can read dev routes
        for path in ("/api/dev/retrieval/meta", "/api/dev/visuals/macros", "/api/dev/calls"):
            ok = client.get(path, headers=maint_headers)
            assert ok.status_code == 200, f"GET {path} maintainer returned {ok.status_code}"

        # Even if RAGBOT_OFFLINE=1 is accidentally set under VERCEL_ENV=production/preview, auth stays enforced
        for vercel_env in ("production", "preview"):
            monkeypatch.setenv("RAGBOT_OFFLINE", "1")
            monkeypatch.setenv("VERCEL_ENV", vercel_env)
            assert client.get("/api/dev/visuals/macros").status_code == 401
            assert client.get("/api/dev/visuals/macros", headers=user_headers).status_code == 404
            assert client.get("/api/dev/visuals/macros", headers=maint_headers).status_code == 200


# ---------------------------------------------------------------------------
# 5. Progress-Wipe P0 Regression (agent/lesson_ops.py:persist_progress_checkpoint)
# ---------------------------------------------------------------------------


@pytest.mark.xfail(
    strict=False,
    reason=(
        "UNFIXED P0 on current HEAD (owned by Wave-1 Security Hardening 5998a5bc): "
        "agent/lesson_ops.py:persist_progress_checkpoint constructs a fresh LessonProgress without "
        "carrying forward active_rung, visual_state, or goal_evidence. Expected to XPASS/PASS once 5998a5bc merges."
    ),
)
def test_p0_progress_checkpoint_must_not_wipe_visual_state_rung_or_goal_evidence(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """POST /api/lesson/{session_id}/progress must preserve active_rung, visual_state, and goal_evidence."""
    monkeypatch.delenv("RAGBOT_OFFLINE", raising=False)
    monkeypatch.delenv("VERCEL_ENV", raising=False)
    monkeypatch.setenv("RAGBOT_BFF_HMAC_SECRET", _HMAC_SECRET)

    app = create_app(
        database_dsn=f"sqlite:///{tmp_path / 'progress_wipe.sqlite3'}",
        model_port=_NoLlmModelPort(),  # type: ignore[arg-type]
    )
    try:
        client = TestClient(app)
        user_id = "user_p0_progress_preserve"
        session_id = "session.1_00_preview"
        lesson = app.state.catalog.get_lesson(session_id)
        first_beat = lesson.beats[0].beat_id
        snap = build_macro_snapshot("clinic_scenario", {"collect_invoice": True})
        visual_payload = {
            "active_surface": snap.model_dump(mode="json", by_alias=True),
            "history": [],
        }

        upsert_lesson_progress(
            app.state.db,
            LessonProgress(
                user_id=user_id,
                session_id=session_id,
                current_beat_id=first_beat,
                completed_beat_ids=[first_beat],
                widget_states={"ClinicInvoice": {"collect_invoice": True}},
                active_rung=2,
                visual_state=visual_payload,
                goal_evidence={"goal.1_00.revenue_cash": "observed"},
                updated_at=datetime.now(UTC),
            ),
        )

        # Saving beat/widget progress MUST NOT wipe active_rung, visual_state, or goal_evidence
        resp = client.post(
            f"/api/lesson/{session_id}/progress",
            headers=_sign(user_id),
            json={
                "current_beat_id": first_beat,
                "widget_states": {"ClinicInvoice": {"collect_invoice": False}},
            },
        )
        assert resp.status_code == 200, resp.text

        after = get_lesson_progress(app.state.db, user_id=user_id, session_id=session_id)
        assert after is not None
        assert after.active_rung == 2, f"active_rung was wiped to {after.active_rung}"
        assert after.visual_state.get("active_surface", {}).get("surface_id") == "surf.clinic_scenario", (
            f"visual_state was wiped to {after.visual_state!r}"
        )
        assert after.goal_evidence == {"goal.1_00.revenue_cash": "observed"}, (
            f"goal_evidence was wiped to {after.goal_evidence!r}"
        )
    finally:
        app.state.db.close()
