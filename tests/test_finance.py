"""Tests for deterministic Python finance math and salvaged Damodaran datasets."""

import json
from pathlib import Path

import pytest

from core.finance import (
    compute_accounting_ratios,
    compute_balance_sheet,
    compute_cash_flow_statement,
    compute_clean_risk_free_rate,
    compute_cost_of_equity,
    compute_income_statement,
    compute_lease_capitalization,
    compute_levered_beta,
    compute_market_value_of_debt,
    compute_multiples,
    compute_operating_to_equity_bridge,
    compute_rd_capitalization,
    compute_simple_fcff_valuation,
    compute_terminal_value,
    compute_wacc,
    discount_cash_flows,
    future_value,
    implied_stable_ev_to_ebitda,
    implied_stable_pe,
    present_value,
    price_bond,
)

REPO_ROOT = Path(__file__).resolve().parents[1]


def test_statement_and_adjustment_math() -> None:
    inc = compute_income_statement(
        1000.0, 400.0, sga=200.0, depreciation=50.0, rd=50.0, interest_expense=20.0, tax_rate=0.25
    )
    assert inc.gross_profit == 600.0
    assert inc.operating_income == 300.0
    assert inc.net_income == 210.0

    bs = compute_balance_sheet(
        cash=150.0,
        accounts_receivable=100.0,
        inventory=80.0,
        ppe_net=500.0,
        accounts_payable=90.0,
        short_term_debt=40.0,
        long_term_debt=200.0,
    )
    assert bs.balances is True
    assert bs.total_assets == 830.0
    assert bs.book_equity == 500.0
    assert bs.non_cash_working_capital == 90.0
    assert bs.invested_capital == 590.0

    cf = compute_cash_flow_statement(210.0, depreciation=50.0, delta_ncwc=20.0, capex=70.0, dividends=30.0)
    assert cf.operating_cash_flow == 240.0
    assert cf.free_cash_flow == 170.0
    assert cf.change_in_cash == 140.0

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


def test_tvm_bond_pricing_and_clean_risk_free_rate() -> None:
    fv = future_value(1000.0, 8.0, 5)
    assert present_value(fv, 8.0, 5) == pytest.approx(1000.0, abs=0.02)

    total_pv, rows = discount_cash_flows([100.0, 100.0], 10.0)
    assert len(rows) == 2
    assert total_pv == pytest.approx(173.55, abs=0.02)

    par_bond = price_bond(face_value=1000.0, coupon_rate_pct=5.0, maturity_years=5, yield_pct=5.0)
    discount_bond = price_bond(face_value=1000.0, coupon_rate_pct=5.0, maturity_years=5, yield_pct=7.0)
    premium_bond = price_bond(face_value=1000.0, coupon_rate_pct=5.0, maturity_years=5, yield_pct=3.0)
    assert par_bond.price == pytest.approx(1000.0, abs=0.02)
    assert discount_bond.price < par_bond.price < premium_bond.price

    clean_rf = compute_clean_risk_free_rate(government_bond_yield_pct=7.10, sovereign_default_spread_pct=1.76)
    assert clean_rf.clean_risk_free_rate_pct == pytest.approx(5.34, abs=0.001)


def test_wacc_dcf_and_multiples() -> None:
    beta_l = compute_levered_beta(unlevered_beta=0.90, debt_to_equity_ratio=0.50, marginal_tax_rate_pct=25.0)
    assert beta_l == pytest.approx(1.2375, abs=0.001)

    ke = compute_cost_of_equity(risk_free_rate_pct=4.2, beta=1.1, equity_risk_premium_pct=4.23)
    assert ke == pytest.approx(8.853, abs=0.001)

    mv_debt = compute_market_value_of_debt(
        book_debt=1000.0, interest_expense=50.0, pre_tax_cost_of_debt_pct=5.0, average_maturity_years=5.0
    )
    assert mv_debt == pytest.approx(1000.0, abs=0.05)

    wacc = compute_wacc(
        risk_free_rate_pct=4.2,
        beta=1.1,
        equity_risk_premium_pct=4.23,
        pre_tax_cost_of_debt_pct=6.0,
        tax_rate_pct=25.0,
        debt_weight_pct=20.0,
    )
    assert wacc.after_tax_cost_of_debt_pct == pytest.approx(4.5, abs=0.001)
    assert wacc.wacc_pct == pytest.approx(0.8 * 8.853 + 0.2 * 4.5, abs=0.001)

    invalid_tv = compute_terminal_value(
        final_year_fcff=100.0, wacc_pct=4.0, terminal_growth_pct=5.0, years_to_terminal=5
    )
    assert invalid_tv.terminal_value is None

    bridge = compute_operating_to_equity_bridge(1000.0, excess_cash=100.0, debt=300.0, shares_outstanding=40.0)
    assert bridge.equity_value == 800.0
    assert bridge.value_per_share == 20.0

    low_wacc = compute_simple_fcff_valuation(
        base_revenue=1000.0,
        annual_growth_rates_pct=[10.0, 8.0, 6.0, 5.0, 4.0],
        annual_operating_margins_pct=[20.0, 20.0, 20.0, 20.0, 20.0],
        tax_rate_pct=25.0,
        sales_to_capital_ratio=2.0,
        wacc_pct=8.0,
        terminal_growth_pct=3.0,
        excess_cash=100.0,
        debt=200.0,
        shares_outstanding=100.0,
    )
    high_wacc = compute_simple_fcff_valuation(
        base_revenue=1000.0,
        annual_growth_rates_pct=[10.0, 8.0, 6.0, 5.0, 4.0],
        annual_operating_margins_pct=[20.0, 20.0, 20.0, 20.0, 20.0],
        tax_rate_pct=25.0,
        sales_to_capital_ratio=2.0,
        wacc_pct=10.0,
        terminal_growth_pct=3.0,
        excess_cash=100.0,
        debt=200.0,
        shares_outstanding=100.0,
    )
    assert low_wacc.value_per_share is not None and high_wacc.value_per_share is not None
    assert low_wacc.value_per_share > high_wacc.value_per_share

    mult = compute_multiples(
        market_cap=1000.0, total_debt=300.0, cash=100.0, net_income=50.0, ebitda=120.0, revenue=600.0, book_equity=250.0
    )
    assert mult.enterprise_value == 1200.0
    assert mult.pe_ratio == 20.0
    assert mult.ev_to_ebitda == 10.0
    assert implied_stable_pe(payout_ratio_pct=60.0, cost_of_equity_pct=8.0, stable_growth_pct=3.0) == 12.0
    assert implied_stable_ev_to_ebitda(
        tax_rate_pct=25.0,
        reinvestment_rate_pct=30.0,
        depreciation_to_ebitda_pct=20.0,
        wacc_pct=8.0,
        stable_growth_pct=3.0,
    ) == pytest.approx(8.4, abs=0.05)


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
