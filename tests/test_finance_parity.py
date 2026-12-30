"""The valuation pages do their sums in the browser. Python does the same sums, and both must give the same answers.

`fixtures/finance_golden.json` holds each sum with its answer. This file checks the answers against `core/`, and
`web/src/lib/finance/parity.test.ts` checks the website's own sums against them. Rates are in whole percent.
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import pytest

from core.finance import compute_wacc, discount_cash_flows, price_bond
from core.finance.basics import (
    CapitalStructureWeights,
    accounting_identity,
    capital_structure_weights,
    cash_flow_identity,
    effective_tax_rate,
    equity_rollforward,
    free_cash_flow,
    goodwill_value,
    gross_margin,
    interest_coverage,
    non_cash_working_capital,
    operating_income_ebit,
    operating_margin,
    roe_return_on_equity,
    roic_after_tax,
    sbc_adjusted_fcf,
    straight_line_depreciation,
)
from core.scene.functions import perp, pv

GOLDEN: dict[str, list[dict[str, Any]]] = json.loads(
    (Path(__file__).resolve().parent / "fixtures" / "finance_golden.json").read_text(encoding="utf-8")
)


@pytest.mark.parametrize("case", GOLDEN["cost_of_capital"])
def test_what_money_costs_a_business(case: dict[str, Any]) -> None:
    mixed = compute_wacc(
        risk_free_rate_pct=case["safe_rate"],
        beta=case["beta"],
        equity_risk_premium_pct=case["premium"],
        pre_tax_cost_of_debt_pct=case["loan_rate"],
        tax_rate_pct=case["tax_rate"],
        debt_weight_pct=case["debt_share"],
    )
    assert (mixed.cost_of_equity_pct, mixed.after_tax_cost_of_debt_pct, mixed.wacc_pct) == (
        case["owners_want"],
        case["lenders_cost"],
        case["both_cost"],
    )


@pytest.mark.parametrize("case", GOLDEN["cash_today"])
def test_what_future_cash_is_worth_today(case: dict[str, Any]) -> None:
    cash, rate, growth = case["cash"], case["rate"] / 100, case["growth"] / 100
    forever = perp(cash[-1] * (1 + growth), rate, growth)
    assert discount_cash_flows(cash, case["rate"]) == case["these_years"]
    assert round(pv(forever, rate, len(cash)), 2) == case["every_year_after"]


@pytest.mark.parametrize("case", GOLDEN["company_loans"])
def test_what_a_companys_loans_are_worth_and_what_that_makes_its_money_cost(case: dict[str, Any]) -> None:
    owners_money, tax = case["shares"] * case["share_price"], case["tax_rate"]
    loans = price_bond(
        face_value=case["borrowed"],
        coupon_rate_pct=case["interest"] / case["borrowed"] * 100,
        maturity_years=case["years"],
        yield_pct=case["loan_rate"],
    )
    mixed = compute_wacc(
        risk_free_rate_pct=case["safe_rate"],
        beta=case["beta_without_debt"] * (1 + (1 - tax / 100) * loans / owners_money),
        equity_risk_premium_pct=case["premium"],
        pre_tax_cost_of_debt_pct=case["loan_rate"],
        tax_rate_pct=tax,
        debt_weight_pct=loans / (loans + owners_money) * 100,
    )
    assert (loans, mixed.cost_of_equity_pct, mixed.wacc_pct) == (
        case["loans_today"],
        case["owners_want"],
        case["both_cost"],
    )


def test_class_1_basics_parity_vectors() -> None:
    """Deterministic vectors mirrored 1:1 in web/src/lib/finance/parity.test.ts across all 16 basics functions."""
    assert accounting_identity(liabilities=60_000, equity=40_000) == 100_000.0
    assert accounting_identity(liabilities=120.5, equity=-20.5) == 100.0

    assert equity_rollforward(beginning_equity=500, net_income=120, dividends=30, buybacks=40, new_stock=15) == 565.0
    assert equity_rollforward(beginning_equity=100, net_income=-25) == 75.0

    assert straight_line_depreciation(asset_cost=15_000, salvage_value=3_000, useful_life_years=5) == 2_400.0
    assert straight_line_depreciation(asset_cost=15_000, useful_life_years=5) == 3_000.0
    assert straight_line_depreciation(asset_cost=15_000, useful_life_years=0) is None
    assert straight_line_depreciation(asset_cost=15_000, useful_life_years=-3) is None

    assert operating_income_ebit(revenue=303_200, cogs=264_400, operating_expenses=27_100) == 11_700.0

    gm = gross_margin(revenue=303_200, cogs=264_400)
    assert gm is not None and math.isclose(gm, 38_800 / 303_200, rel_tol=1e-12)
    assert gross_margin(revenue=0, cogs=10) is None

    assert goodwill_value(purchase_price=320_000, fair_value_net_assets=200_000) == 120_000.0
    assert goodwill_value(purchase_price=150_000, fair_value_net_assets=200_000) == 0.0

    assert cash_flow_identity(cfo=182_900, cfi=-115_900, cff=-54_000) == 13_000.0

    assert (
        non_cash_working_capital(
            current_assets=100,
            cash=20,
            current_liabilities=70,
            short_term_investments=10,
            short_term_debt=15,
            current_leases=5,
        )
        == 20.0
    )
    assert non_cash_working_capital(current_assets=100, cash=25, current_liabilities=85) == -10.0

    assert free_cash_flow(operating_cash_flow=182_900, capex=115_900) == 67_000.0
    assert sbc_adjusted_fcf(operating_cash_flow=182_900, capex=115_900, stock_based_comp=12_400) == 54_600.0

    etr = effective_tax_rate(income_tax_expense=21_300, pretax_income=141_400)
    assert etr is not None and math.isclose(etr, 21_300 / 141_400, rel_tol=1e-12)
    assert effective_tax_rate(income_tax_expense=5, pretax_income=0) is None

    om = operating_margin(ebit=11_700, revenue=303_200)
    assert om is not None and math.isclose(om, 11_700 / 303_200, rel_tol=1e-12)
    assert operating_margin(ebit=10, revenue=0) is None

    roic = roic_after_tax(
        ebit=11_700,
        tax_rate=0.25,
        book_equity=28_000,
        total_debt=10_000,
        cash=11_000,
        short_term_investments=2_000,
    )
    assert roic is not None and math.isclose(roic, 0.351, rel_tol=1e-12)
    roic_default = roic_after_tax(ebit=500, tax_rate=0.2, book_equity=1_000, total_debt=500, cash=500)
    assert roic_default is not None and math.isclose(roic_default, 0.4, rel_tol=1e-12)
    assert roic_after_tax(ebit=500, tax_rate=0.2, book_equity=500, total_debt=500, cash=1_000) is None

    ic_gross = interest_coverage(ebit=690, interest_expense=100)
    assert ic_gross is not None and math.isclose(ic_gross, 6.9, rel_tol=1e-12)
    ic_allin = interest_coverage(ebit=690, interest_expense=100, capitalized_interest=10, imputed_lease_interest=20)
    assert ic_allin is not None and math.isclose(ic_allin, 710 / 130, rel_tol=1e-12)
    assert interest_coverage(ebit=690, interest_expense=0) is None

    roe = roe_return_on_equity(net_income=7_200, book_equity=28_000)
    assert roe is not None and math.isclose(roe, 7_200 / 28_000, rel_tol=1e-12)
    assert roe_return_on_equity(net_income=100, book_equity=0) is None

    weights = capital_structure_weights(debt=15_000, equity=85_000)
    assert weights == CapitalStructureWeights(debt_weight=0.15, equity_weight=0.85)
    assert capital_structure_weights(debt=-10, equity=100) is None
    assert capital_structure_weights(debt=10, equity=-1) is None
    assert capital_structure_weights(debt=0, equity=0) is None

    with pytest.raises(ValueError, match="finite"):
        accounting_identity(liabilities=float("nan"), equity=10)
    with pytest.raises(ValueError, match="finite"):
        free_cash_flow(operating_cash_flow=float("inf"), capex=10)
