"""Tests for deterministic Python finance math and salvaged Damodaran datasets."""

import json
from pathlib import Path

import pytest

from core.finance import (
    compute_accounting_ratios,
    compute_cost_of_equity,
    compute_lease_capitalization,
    compute_rd_capitalization,
    compute_wacc,
    discount_cash_flows,
    price_bond,
)

REPO_ROOT = Path(__file__).resolve().parents[1]


def test_adjustment_math() -> None:
    rd = compute_rd_capitalization(100.0, [60.0, 80.0, 90.0], amort_life=3, stated_ebit=300.0, stated_book_equity=500.0)
    assert rd.adjusted_ebit > rd.stated_ebit
    assert rd.adjusted_book_equity > rd.stated_book_equity

    lease = compute_lease_capitalization(
        [50.0, 50.0, 50.0], pre_tax_cost_of_debt_pct=6.0, stated_debt=200.0, stated_ebit=300.0
    )
    assert lease.adjusted_debt > lease.stated_debt
    assert lease.pv_leases == pytest.approx(133.65, abs=0.05)

    ratios = compute_accounting_ratios(
        revenue=1000.0,
        ebit=300.0,
        net_income=210.0,
        depreciation=50.0,
        interest_expense=20.0,
        tax_rate=0.25,
        book_equity=500.0,
        total_debt=240.0,
        cash=150.0,
        current_assets=330.0,
        accounts_receivable=100.0,
        current_liabilities=130.0,
    )
    assert ratios.roe_pct == pytest.approx(42.0, abs=0.01)
    assert ratios.interest_coverage == pytest.approx(15.0, abs=0.01)


def test_money_later_is_worth_less_today_and_a_bond_is_priced_from_that() -> None:
    assert discount_cash_flows([100.0, 100.0], 10.0) == 173.55

    def five_percent_bond(yield_pct: float) -> float:
        return price_bond(face_value=1000.0, coupon_rate_pct=5.0, maturity_years=5, yield_pct=yield_pct)

    assert five_percent_bond(5.0) == 1000.0
    assert five_percent_bond(7.0) < 1000.0 < five_percent_bond(3.0)


def test_the_cost_of_capital_mixes_what_owners_and_lenders_want() -> None:
    ke = compute_cost_of_equity(risk_free_rate_pct=4.2, beta=1.1, equity_risk_premium_pct=4.23)
    assert ke == pytest.approx(8.853, abs=0.001)

    wacc = compute_wacc(
        risk_free_rate_pct=4.2,
        beta=1.1,
        equity_risk_premium_pct=4.23,
        pre_tax_cost_of_debt_pct=6.0,
        tax_rate_pct=25.0,
        debt_weight_pct=20.0,
    )
    assert wacc.cost_of_equity_pct == ke
    assert wacc.after_tax_cost_of_debt_pct == pytest.approx(4.5, abs=0.001)
    assert wacc.wacc_pct == pytest.approx(0.8 * 8.853 + 0.2 * 4.5, abs=0.001)


def test_salvaged_datasets_are_complete_and_real() -> None:
    damodaran = json.loads((REPO_ROOT / "content" / "datasets" / "damodaran_2026.json").read_text(encoding="utf-8"))
    assert damodaran["mature_market_erp"] == pytest.approx(0.0423, abs=1e-6)
    assert len(damodaran["countries"]) == 192
    assert len(damodaran["industries"]) == 94

    statements = json.loads((REPO_ROOT / "content" / "datasets" / "real_statements.json").read_text(encoding="utf-8"))
    companies = statements["companies"]
    assert {c["ticker"] for c in companies} == {"KO", "NFLX", "PTON", "TM", "TOT", "HSBC", "RDY", "JWN"}
    assert "amgen_rd_capitalization" in statements["adjustments_exhibits"]
    assert "nordstrom_post_asc842_leases" in statements["adjustments_exhibits"]
    for company in companies:
        assert company["name"]
        assert company["statements"]
