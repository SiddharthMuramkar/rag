"""Unit tests for deterministic financial math engine."""

from __future__ import annotations

import pytest

from ragbot.finance.math_engine import (
    compute_accounting_ratios,
    compute_balance_sheet,
    compute_cash_flow_statement,
    compute_income_statement,
    compute_lease_capitalization,
    compute_rd_capitalization,
    compute_statement_scenario,
    verify_widget_numbers,
)


def test_income_statement_and_margins() -> None:
    inc = compute_income_statement(500.0, 300.0, sga=110.0, depreciation=20.0, interest_expense=10.0, tax_rate=0.25)
    assert inc.gross_profit == 200.0
    assert inc.operating_income == 70.0
    assert inc.taxable_income == 60.0
    assert inc.income_taxes == 15.0
    assert inc.net_income == 45.0
    assert inc.gross_margin_pct == 40.0


def test_harbor_roasters_reconciles_to_penny() -> None:
    bs1 = compute_balance_sheet(
        cash=30.0,
        accounts_receivable=40.0,
        inventory=50.0,
        ppe_net=180.0,
        goodwill=20.0,
        accounts_payable=35.0,
        deferred_revenue=10.0,
        short_term_debt=15.0,
        long_term_debt=100.0,
        book_equity=160.0,
    )
    assert bs1.balances is True
    assert bs1.non_cash_working_capital == 45.0

    cf = compute_cash_flow_statement(45.0, depreciation=20.0, delta_ncwc=30.0, capex=30.0, dividends=10.0)
    assert cf.operating_cash_flow == 35.0
    assert cf.investing_cash_flow == -30.0
    assert cf.financing_cash_flow == -10.0
    assert cf.change_in_cash == -5.0
    assert cf.free_cash_flow == 5.0


def test_rd_and_lease_capitalization() -> None:
    rd = compute_rd_capitalization(
        100.0,
        (60.0, 70.0, 80.0, 90.0),
        4,
        stated_ebit=60.0,
        stated_book_equity=90.0,
    )
    assert rd.current_amortization == 75.0
    assert rd.unamortized_research_asset == 225.0
    assert rd.adjusted_ebit == 85.0
    assert rd.adjusted_book_equity == 315.0

    lease = compute_lease_capitalization((50.0, 50.0, 50.0), 5.0, stated_debt=100.0, stated_ebit=80.0)
    assert lease.pv_leases == pytest.approx(136.16, abs=0.05)
    assert lease.adjusted_debt > 236.0
    with pytest.raises(ValueError):
        compute_rd_capitalization(10.0, (), 0)
    with pytest.raises(ValueError):
        compute_lease_capitalization((), 5.0)


def test_ratios_and_scenario_closed_loop() -> None:
    snap = compute_statement_scenario("Corner Bakery")
    assert snap.balance_sheet_start.balances is True
    assert snap.balance_sheet_end.balances is True
    assert snap.balance_sheet_end.cash == pytest.approx(snap.balance_sheet_start.cash + snap.cash_flow.change_in_cash)

    ratios = compute_accounting_ratios(
        revenue=500.0,
        ebit=70.0,
        net_income=45.0,
        depreciation=20.0,
        interest_expense=10.0,
        tax_rate=0.25,
        book_equity=195.0,
        total_debt=115.0,
        cash=25.0,
        current_assets=155.0,
        accounts_receivable=65.0,
        current_liabilities=70.0,
    )
    assert ratios.invested_capital == 285.0
    assert ratios.roic_pretax_pct == pytest.approx(24.56, abs=0.05)
    assert ratios.current_ratio == pytest.approx(2.21, abs=0.05)


def test_verify_widget_numbers_catches_bad_balance_sheet() -> None:
    bad_surface = [
        {
            "updateComponents": {
                "surfaceId": "widgets-surface",
                "components": [
                    {
                        "id": "root",
                        "component": "FinancialStatementViewer",
                        "statements": [
                            {
                                "rows": [
                                    {"label": "Total Assets", "values": [100.0]},
                                    {"label": "Total Liabilities & Equity", "values": [90.0]},
                                ]
                            }
                        ],
                    }
                ],
            }
        }
    ]
    with pytest.raises(ValueError, match="out of balance"):
        verify_widget_numbers(bad_surface)
