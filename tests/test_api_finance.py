"""TDD tests for unified deterministic dispatch (visuals/calculators.py) and POST /api/finance/compute (#89)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from api.app import create_app
from visuals.calculators import dispatch_finance_calculation, flatten_computed_entries


class _NoLlmAllowedPort:
    """Spy ModelPort that fails hard if any LLM method is ever touched by /api/finance/compute."""

    def __getattr__(self, name: str) -> Any:
        def _boom(*_args: Any, **_kwargs: Any) -> Any:
            raise AssertionError(f"LLM method {name!r} must never be invoked by deterministic finance compute")

        return _boom


@pytest.fixture()
def finance_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    monkeypatch.setenv("DIVERSIFIED_SKIP_STARTUP_SEED", "1")
    db_path = tmp_path / "finance_api.sqlite3"
    app = create_app(database_dsn=str(db_path), model_port=_NoLlmAllowedPort())  # type: ignore[arg-type]
    return TestClient(app)


def test_unified_dispatch_covers_class1_lab_and_core_operations() -> None:
    """dispatch_finance_calculation handles Rung 1, Class 1, Lab 1.1/1.2, and Classes 2-5 deterministically."""
    pnl = dispatch_finance_calculation(
        "simple_pnl",
        {"revenue": 150000.0, "variable_costs": 45000.0, "fixed_costs": 75000.0, "units_sold": 1000.0},
    )
    assert pnl.operation == "simple_pnl"
    assert pnl.result["operating_profit"] == 30000.0
    assert pnl.result["breakeven_units"] == pytest.approx(714.29, abs=0.05)
    entry_map = {e.path: e.value for e in pnl.computed_entries}
    assert entry_map["/computed/operating_profit"] == 30000.0
    assert entry_map["/computed/degree_of_operating_leverage"] == 3.5

    wacc = dispatch_finance_calculation(
        "wacc",
        {
            "risk_free_rate_pct": 4.0,
            "beta": 1.1,
            "equity_risk_premium_pct": 5.0,
            "pre_tax_cost_of_debt_pct": 6.0,
            "tax_rate_pct": 25.0,
            "debt_weight_pct": 20.0,
        },
    )
    assert wacc.result["cost_of_equity_pct"] == 9.5
    assert wacc.result["wacc_pct"] == 8.5

    bond = dispatch_finance_calculation(
        "price_bond",
        {"face_value": 1000.0, "coupon_rate_pct": 5.0, "maturity_years": 3, "yield_pct": 5.0},
    )
    assert bond.result["price"] == 1000.0
    bond_entries = {e.path: e.value for e in bond.computed_entries}
    assert bond_entries["/computed/price"] == 1000.0
    assert bond_entries["/computed/schedule/0/year"] == 1

    # Flattening helper preserves scalar lists and rejects non-finite scalars cleanly.
    flat = flatten_computed_entries({"values": [1.0, 2.0], "nested": {"x": 3.5}, "flag": True, "missing": None})
    flat_map = {e.path: e.value for e in flat}
    assert flat_map["/computed/values"] == [1.0, 2.0]
    assert flat_map["/computed/nested/x"] == 3.5
    assert flat_map["/computed/flag"] is True
    assert flat_map["/computed/missing"] is None


def test_http_finance_compute_succeeds_with_zero_llm_calls(finance_client: TestClient) -> None:
    """POST /api/finance/compute returns typed deterministic output across Class 1 & Lab ops with zero LLM spend."""
    # Post-ASC-842 MSFT lease reveal
    resp = finance_client.post(
        "/api/finance/compute",
        json={
            "operation": "lease_capitalization",
            "unit_scale": "$M",
            "params": {
                "annual_commitments": [6082.0, 4334.0, 3146.0, 2612.0, 2316.0],
                "pre_tax_cost_of_debt_pct": 3.70,
                "stated_debt": 40294.0,
                "stated_ebit": 155237.0,
                "thereafter_commitment": 6216.0,
                "post_asc842": True,
                "stated_debt_includes_operating_leases": False,
                "reported_operating_lease_liability": 21925.0,
                "hidden_finance_lease_liability": 66594.0,
                "uncommenced_lease_commitments": 329100.0,
            },
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["operation"] == "lease_capitalization"
    assert body["unit_scale"] == "$M"
    assert body["result"]["adjusted_debt"] == 128813.0
    assert body["result"]["uncommenced_lease_commitments"] == 329100.0
    assert any(e["path"] == "/computed/adjusted_debt" and e["value"] == 128813.0 for e in body["computed_entries"])

    # Lab 1.1 cash check
    lab11 = finance_client.post(
        "/api/finance/compute",
        json={
            "operation": "lab1_1_cash_check",
            "params": {
                "net_income": 1535.8,
                "operating_cash_flow": 2113.9,
                "capex": 666.3,
                "buybacks": 2425.5,
                "bs_cash": 350.6,
                "bs_restricted_cash": 35.4,
                "cf_ending_cash_and_restricted": 385.9,
            },
        },
    )
    assert lab11.status_code == 200
    assert lab11.json()["result"]["payout_exceeds_fcf"] is True
    assert lab11.json()["result"]["cash_reconciles"] is True

    # Lab 1.2 stress test (DAL -20%)
    lab12_stress = finance_client.post(
        "/api/finance/compute",
        json={
            "operation": "lab1_2_stress_test",
            "params": {
                "revenue": 63364.0,
                "variable_costs": 24542.0,
                "fixed_costs": 33000.0,
                "shock_pct": -20.0,
                "interest_expense": 850.0,
                "imputed_lease_interest": 259.4,
            },
        },
    )
    assert lab12_stress.status_code == 200
    assert lab12_stress.json()["result"]["breaks_operating_profit"] is True
    assert lab12_stress.json()["result"]["stressed_all_in_interest_coverage"] == pytest.approx(-1.52, abs=0.02)

    # Lab 1.2 comprehensive screen (CMG)
    lab12_screen = finance_client.post(
        "/api/finance/compute",
        json={
            "operation": "lab1_2_screen",
            "params": {
                "revenue": 11925.6,
                "ebit": 1935.8,
                "net_income": 1535.8,
                "depreciation": 361.4,
                "interest_expense": 0.0,
                "tax_rate": 0.236,
                "book_equity": 2830.6,
                "headline_debt": 0.0,
                "cash": 350.6,
                "short_term_investments": 698.5,
                "operating_lease_liability": 5075.8,
                "lease_discount_rate_pct": 5.48,
                "variable_costs": 5900.7,
                "fixed_costs": 4089.1,
                "shock_pct": -20.0,
            },
        },
    )
    assert lab12_screen.status_code == 200
    assert lab12_screen.json()["result"]["basis_b_roic_after_tax_pct"] == pytest.approx(21.57, abs=0.05)


@pytest.mark.parametrize(
    "payload",
    [
        # Unknown operation
        {"operation": "unknown_magic_ratio", "params": {"revenue": 100.0}},
        # Unknown extra key inside params
        {
            "operation": "simple_pnl",
            "params": {"revenue": 100.0, "variable_costs": 40.0, "fixed_costs": 20.0, "bogus": 1},
        },
        # Missing required param
        {"operation": "simple_pnl", "params": {"revenue": 100.0}},
        # Boolean passed as numeric value
        {"operation": "simple_pnl", "params": {"revenue": True, "variable_costs": 40.0, "fixed_costs": 20.0}},
        # Negative revenue
        {"operation": "simple_pnl", "params": {"revenue": -10.0, "variable_costs": 0.0, "fixed_costs": 0.0}},
        # Out-of-range Lab 1.2 shock (< -30%)
        {
            "operation": "lab1_2_stress_test",
            "params": {"revenue": 100.0, "variable_costs": 40.0, "fixed_costs": 20.0, "shock_pct": -40.0},
        },
        # Invalid amort_life <= 0
        {
            "operation": "rd_capitalization",
            "params": {"current_rd": 100.0, "past_rd_by_year": [80.0], "amort_life": 0},
        },
        # Empty lease commitments without post_asc842 reported PV
        {
            "operation": "lease_capitalization",
            "params": {"annual_commitments": [], "pre_tax_cost_of_debt_pct": 5.0, "post_asc842": False},
        },
        # Extra top-level field
        {
            "operation": "simple_pnl",
            "params": {"revenue": 100.0, "variable_costs": 40.0, "fixed_costs": 20.0},
            "extra": 1,
        },
    ],
)
def test_http_finance_compute_rejects_invalid_inputs_cleanly(
    finance_client: TestClient, payload: dict[str, Any]
) -> None:
    """Invalid operations, types, missing/extra keys, and domain bounds return HTTP 422 cleanly."""
    resp = finance_client.post("/api/finance/compute", json=payload)
    assert resp.status_code == 422
    assert "detail" in resp.json()


def test_unified_dispatch_exercises_every_registered_operation_and_guards() -> None:
    """Every registered FinanceOperation dispatches cleanly; non-finite and bool-int inputs are rejected."""
    cases: list[tuple[str, dict[str, Any], str, float]] = [
        (
            "revenue_stress",
            {"revenue": 150000.0, "variable_costs": 45000.0, "fixed_costs": 75000.0, "shock_pct": -20.0},
            "stressed_ebit",
            9000.0,
        ),
        (
            "income_statement",
            {"revenue": 1000.0, "cogs": 400.0, "sga": 200.0, "depreciation": 50.0, "interest_expense": 50.0},
            "net_income",
            225.0,
        ),
        ("balance_sheet", {"cash": 100.0, "ppe_net": 500.0, "long_term_debt": 200.0}, "book_equity", 400.0),
        (
            "cash_flow_statement",
            {"net_income": 200.0, "depreciation": 50.0, "capex": 80.0},
            "free_cash_flow",
            170.0,
        ),
        (
            "rd_capitalization",
            {"current_rd": 100.0, "past_rd_by_year": [100.0, 100.0, 100.0], "amort_life": 3},
            "unamortized_research_asset",
            200.0,
        ),
        (
            "accounting_ratios",
            {
                "revenue": 1000.0,
                "ebit": 200.0,
                "net_income": 120.0,
                "depreciation": 40.0,
                "interest_expense": 20.0,
                "tax_rate": 0.25,
                "book_equity": 500.0,
                "total_debt": 300.0,
                "cash": 100.0,
            },
            "net_debt",
            200.0,
        ),
        ("present_value", {"future_cash_flow": 121.0, "discount_rate_pct": 10.0, "years": 2.0}, "present_value", 100.0),
        ("future_value", {"present_cash_flow": 100.0, "annual_rate_pct": 10.0, "years": 2.0}, "future_value", 121.0),
        (
            "clean_risk_free_rate",
            {"government_bond_yield_pct": 7.5, "sovereign_default_spread_pct": 2.5},
            "clean_risk_free_rate_pct",
            5.0,
        ),
        (
            "cost_of_equity",
            {"risk_free_rate_pct": 4.0, "beta": 1.2, "equity_risk_premium_pct": 5.0},
            "cost_of_equity_pct",
            10.0,
        ),
        (
            "cash_flow_waterfall",
            {
                "revenue": 1000.0,
                "operating_margin_pct": 20.0,
                "tax_rate_pct": 25.0,
                "da_pct_of_revenue": 5.0,
                "capex_pct_of_revenue": 8.0,
                "wc_change_pct_of_revenue": 2.0,
            },
            "fcff",
            100.0,
        ),
        (
            "fcff_valuation",
            {
                "base_revenue": 1000.0,
                "revenue_growth_yr1_5_pct": 8.0,
                "target_operating_margin_pct": 20.0,
                "tax_rate_pct": 25.0,
                "sales_to_capital_ratio": 2.0,
                "wacc_pct": 8.5,
                "terminal_growth_pct": 2.5,
                "shares_outstanding": 100.0,
            },
            "value_per_share",
            23.25,
        ),
        (
            "fcff_tornado",
            {
                "base_revenue": 1000.0,
                "revenue_growth_yr1_5_pct": 8.0,
                "target_operating_margin_pct": 20.0,
                "tax_rate_pct": 25.0,
                "sales_to_capital_ratio": 2.0,
                "wacc_pct": 8.5,
                "terminal_growth_pct": 2.5,
                "shares_outstanding": 100.0,
            },
            "base_value_per_share",
            23.25,
        ),
        (
            "multiples",
            {
                "market_cap": 1000.0,
                "total_debt": 300.0,
                "cash": 100.0,
                "net_income": 100.0,
                "ebitda": 200.0,
                "revenue": 500.0,
                "book_equity": 400.0,
            },
            "enterprise_value",
            1200.0,
        ),
    ]
    for op, params, key, expected in cases:
        res = dispatch_finance_calculation(op, params)
        assert res.result[key] == pytest.approx(expected, abs=0.05), f"Mismatch for {op}.{key}"

    with pytest.raises(ValueError, match="Unsupported finance operation"):
        dispatch_finance_calculation("not_a_real_op", {})
    with pytest.raises(ValueError, match="finite"):
        dispatch_finance_calculation(
            "simple_pnl",
            {"revenue": float("nan"), "variable_costs": 0.0, "fixed_costs": 0.0},
        )
    with pytest.raises(ValueError, match="boolean"):
        dispatch_finance_calculation(
            "rd_capitalization",
            {"current_rd": 100.0, "past_rd_by_year": [80.0], "amort_life": True},
        )
