"""Shared Python/TypeScript financial math parity suite (SPEC §8).

Reads ``web/src/test/fixtures/finance-parity.json`` and asserts that Python's deterministic
finance engine (``ragbot.finance.math_engine`` and ``ragbot.course.guided_cases``) matches the
exact fixture expectations verified by ``web/src/test/finance-parity.test.ts``.
"""

from __future__ import annotations

import json
from typing import Any

import pytest

from ragbot.config import REPO_ROOT
from ragbot.course.guided_cases import clinic_invoice_snapshot
from ragbot.finance.math_engine import (
    compute_guided_valuation,
    compute_operating_to_equity_bridge,
    compute_statement_scenario,
    compute_terminal_value,
    compute_wacc,
)

FIXTURE_PATH = REPO_ROOT / "web" / "src" / "test" / "fixtures" / "finance-parity.json"
PARITY: dict[str, Any] = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))


@pytest.mark.parametrize("case", PARITY["clinicInvoice"], ids=lambda c: c["id"])
def test_clinic_invoice_parity(case: dict[str, Any]) -> None:
    snap = clinic_invoice_snapshot(bool(case["paid"]))
    exp = case["expected"]
    assert snap.profit == pytest.approx(exp["profit"], abs=1e-6)
    assert snap.receivables == pytest.approx(exp["receivables"], abs=1e-6)
    assert snap.operating_cash_flow == pytest.approx(exp["operatingCashFlow"], abs=1e-6)
    assert snap.investing_cash_flow == pytest.approx(exp["investingCashFlow"], abs=1e-6)
    assert snap.closing_cash == pytest.approx(exp["closingCash"], abs=1e-6)
    assert snap.assets == pytest.approx(exp["assets"], abs=1e-6)
    assert snap.equity == pytest.approx(exp["equity"], abs=1e-6)
    assert snap.assets == pytest.approx(snap.equity, abs=1e-6)

    # Also verify exact agreement with the closed-loop 3-statement engine.
    inp = case["statementInputs"]
    stmt = compute_statement_scenario(
        case["id"],
        revenue=inp["revenue"],
        cogs=inp["cogs"],
        sga=inp["sga"],
        depreciation=inp["depreciation"],
        interest_expense=inp["interestExpense"],
        tax_rate=inp["taxRate"],
        beginning_cash=inp["beginningCash"],
        beginning_ppe=inp["beginningPpe"],
        beginning_debt=inp["beginningDebt"],
        beginning_equity=inp["beginningEquity"],
        credit_sales_uncollected=inp["creditSalesUncollected"],
        inventory_increase=inp["inventoryIncrease"],
        upfront_gift_cards_cash=inp["upfrontGiftCardsCash"],
        capex=inp["capex"],
        dividends=inp["dividends"],
    )
    assert stmt.income_statement.net_income == pytest.approx(exp["profit"], abs=1e-6)
    assert stmt.cash_flow.operating_cash_flow == pytest.approx(exp["operatingCashFlow"], abs=1e-6)
    assert stmt.cash_flow.investing_cash_flow == pytest.approx(exp["investingCashFlow"], abs=1e-6)
    assert stmt.balance_sheet_end.cash == pytest.approx(exp["closingCash"], abs=1e-6)
    assert stmt.balance_sheet_end.accounts_receivable == pytest.approx(exp["receivables"], abs=1e-6)
    assert stmt.balance_sheet_end.balances is True


@pytest.mark.parametrize("case", PARITY["statementScenarios"], ids=lambda c: c["id"])
def test_statement_scenario_reconciliation_parity(case: dict[str, Any]) -> None:
    inp = case["inputs"]
    exp = case["expected"]
    snap = compute_statement_scenario(
        case["id"],
        revenue=inp["revenue"],
        cogs=inp["cogs"],
        sga=inp["sga"],
        depreciation=inp["depreciation"],
        interest_expense=inp["interestExpense"],
        tax_rate=inp["taxRate"],
        beginning_cash=inp["beginningCash"],
        beginning_ppe=inp["beginningPpe"],
        beginning_debt=inp["beginningDebt"],
        beginning_equity=inp["beginningEquity"],
        credit_sales_uncollected=inp["creditSalesUncollected"],
        inventory_increase=inp["inventoryIncrease"],
        upfront_gift_cards_cash=inp["upfrontGiftCardsCash"],
        capex=inp["capex"],
        dividends=inp["dividends"],
    )
    assert snap.balance_sheet_end.balances is True
    assert snap.income_statement.net_income == pytest.approx(exp["netIncome"], abs=1e-6)
    assert snap.cash_flow.delta_ncwc == pytest.approx(exp["deltaNcwc"], abs=1e-6)
    assert snap.cash_flow.operating_cash_flow == pytest.approx(exp["operatingCashFlow"], abs=1e-6)
    assert snap.cash_flow.investing_cash_flow == pytest.approx(exp["investingCashFlow"], abs=1e-6)
    assert snap.cash_flow.financing_cash_flow == pytest.approx(exp["financingCashFlow"], abs=1e-6)
    assert snap.cash_flow.change_in_cash == pytest.approx(exp["changeInCash"], abs=1e-6)
    assert snap.balance_sheet_end.cash == pytest.approx(exp["endCash"], abs=1e-6)
    assert snap.balance_sheet_end.total_assets == pytest.approx(exp["totalAssets"], abs=1e-6)
    assert snap.balance_sheet_end.total_liabilities_and_equity == pytest.approx(
        exp["totalLiabilitiesAndEquity"], abs=1e-6
    )


@pytest.mark.parametrize("case", PARITY["waccCases"], ids=lambda c: c["id"])
def test_wacc_parity(case: dict[str, Any]) -> None:
    inp = case["inputs"]
    exp = case["expected"]
    res = compute_wacc(
        risk_free_rate=inp["riskFreeRate"],
        beta=inp["beta"],
        equity_risk_premium=inp["equityRiskPremium"],
        pre_tax_cost_of_debt=inp["preTaxCostOfDebt"],
        tax_rate=inp["taxRate"],
        debt_ratio=inp["debtRatio"],
    )
    assert res.cost_of_equity == pytest.approx(exp["costOfEquity"], abs=1e-6)
    assert res.after_tax_cost_of_debt == pytest.approx(exp["afterTaxCostOfDebt"], abs=1e-6)
    assert res.wacc == pytest.approx(exp["wacc"], abs=1e-6)


@pytest.mark.parametrize("case", PARITY["terminalGrowthBoundaryCases"], ids=lambda c: c["id"])
def test_terminal_growth_boundary_parity(case: dict[str, Any]) -> None:
    inp = case["inputs"]
    exp = case["expected"]
    res = compute_terminal_value(
        final_year_fcf=inp["finalYearFcf"],
        wacc=inp["wacc"],
        terminal_growth=inp["terminalGrowth"],
        years_to_terminal=inp["yearsToTerminal"],
    )
    if exp["terminalValue"] is None:
        assert res.terminal_value is None
        assert res.pv_terminal_value is None
    else:
        assert res.terminal_value == pytest.approx(exp["terminalValue"], abs=1e-4)
        assert res.pv_terminal_value == pytest.approx(exp["pvTerminalValue"], abs=1e-4)


@pytest.mark.parametrize("case", PARITY["operatingToEquityBridges"], ids=lambda c: c["id"])
def test_operating_to_equity_bridge_parity(case: dict[str, Any]) -> None:
    inp = case["inputs"]
    exp = case["expected"]
    res = compute_operating_to_equity_bridge(
        inp["operatingValue"],
        excess_cash=inp["excessCash"],
        debt=inp["debt"],
        cross_holdings=inp["crossHoldings"],
        minority_interests=inp["minorityInterests"],
        shares_outstanding=inp["sharesOutstanding"],
    )
    assert res.equity_value == pytest.approx(exp["equityValue"], abs=1e-4)
    if exp["valuePerShare"] is None:
        assert res.value_per_share is None
    else:
        assert res.value_per_share == pytest.approx(exp["valuePerShare"], abs=1e-5)


@pytest.mark.parametrize("case", PARITY["guidedValuations"], ids=lambda c: c["id"])
def test_guided_valuation_parity(case: dict[str, Any]) -> None:
    inp = case["inputs"]
    exp = case["expected"]
    res = compute_guided_valuation(
        revenue=inp["revenue"],
        operating_expenses=inp["operatingExpenses"],
        unusual_expense=inp["unusualExpense"],
        include_unusual_expense=inp["includeUnusualExpense"],
        depreciation=inp["depreciation"],
        equipment_spending=inp["equipmentSpending"],
        working_capital_increase=inp["workingCapitalIncrease"],
        tax_rate=inp["taxRate"],
        later_years=inp["laterYears"],
        risk_free_rate=inp["riskFreeRate"],
        market_premium=inp["marketPremium"],
        country_premium=inp["countryPremium"],
        beta=inp["beta"],
        debt_spread=inp["debtSpread"],
        debt_weight=inp["debtWeight"],
        stable_growth=inp["stableGrowth"],
        excess_cash=inp["excessCash"],
        debt=inp["debt"],
        sensitivity=inp["sensitivity"],
    )
    assert (res.issue is not None) is exp["hasIssue"]
    assert res.reported_ebit == pytest.approx(exp["reportedEbit"], abs=1e-6)
    assert [y.ebit for y in res.years] == pytest.approx(exp["ebits"], abs=1e-6)
    assert [y.fcff for y in res.years] == pytest.approx(exp["fcffs"], abs=1e-6)
    assert res.wacc == pytest.approx(exp["wacc"], abs=1e-6)
    if exp["lowOperatingValue"] is not None:
        assert res.scenarios[0].operating_value == pytest.approx(exp["lowOperatingValue"], abs=1e-4)
        assert res.base.operating_value == pytest.approx(exp["baseOperatingValue"], abs=1e-4)
        assert res.scenarios[2].operating_value == pytest.approx(exp["highOperatingValue"], abs=1e-4)
        assert res.base.owner_value == pytest.approx(exp["baseOwnerValue"], abs=1e-4)
        assert res.base.terminal_share == pytest.approx(exp["terminalShare"], abs=1e-4)
    elif exp.get("checkNonNullBase"):
        assert res.base.operating_value is not None
        assert res.base.owner_value is not None
        if exp.get("checkNullHigh"):
            assert res.scenarios[2].operating_value is None
    else:
        assert all(s.operating_value is None for s in res.scenarios)
