"""The valuation pages do their sums in the browser. Python does the same sums, and both must give the same answers.

`fixtures/finance_golden.json` holds each sum with its answer. This file checks the answers against `core/`, and
`web/src/lib/finance/parity.test.ts` checks the website's own sums against them. Rates are in whole percent.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from core.finance import compute_wacc, discount_cash_flows, price_bond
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
