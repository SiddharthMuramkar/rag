"""Deterministic financial math engine (single source of truth for numbers & grading).

Every financial statement subtotal, cash flow bridge, capitalization adjustment, ratio,
and interactive ``what_if`` scenario shown to a learner or graded by a Mastery Test is
computed here—never guessed by an LLM.
"""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class IncomeStatementResult:
    revenue: float
    cogs: float
    gross_profit: float
    sga: float
    depreciation: float
    rd: float
    operating_expenses: float
    operating_income: float
    interest_expense: float
    taxable_income: float
    tax_rate: float
    income_taxes: float
    net_income: float
    gross_margin_pct: float
    operating_margin_pct: float
    net_margin_pct: float


@dataclass(frozen=True)
class BalanceSheetResult:
    cash: float
    accounts_receivable: float
    inventory: float
    other_current_assets: float
    current_assets: float
    ppe_net: float
    intangibles: float
    goodwill: float
    total_assets: float
    accounts_payable: float
    deferred_revenue: float
    short_term_debt: float
    other_current_liabilities: float
    current_liabilities: float
    long_term_debt: float
    other_long_term_liabilities: float
    total_liabilities: float
    book_equity: float
    total_liabilities_and_equity: float
    balances: bool
    non_cash_working_capital: float
    total_debt: float
    invested_capital: float
    current_ratio: float | None
    quick_ratio: float | None


@dataclass(frozen=True)
class CashFlowResult:
    net_income: float
    depreciation: float
    amortization: float
    stock_based_comp: float
    delta_ncwc: float
    operating_cash_flow: float
    capex: float
    acquisitions: float
    investing_cash_flow: float
    debt_issued: float
    debt_repaid: float
    equity_issued: float
    dividends: float
    buybacks: float
    financing_cash_flow: float
    change_in_cash: float
    free_cash_flow: float


@dataclass(frozen=True)
class RdCapitalizationResult:
    current_rd: float
    past_rd_by_year: tuple[float, ...]
    amort_life: int
    current_amortization: float
    unamortized_research_asset: float
    net_rd_adjustment: float
    stated_ebit: float
    adjusted_ebit: float
    stated_book_equity: float
    adjusted_book_equity: float


@dataclass(frozen=True)
class LeaseCapitalizationResult:
    annual_commitments: tuple[float, ...]
    pre_tax_cost_of_debt_pct: float
    pv_leases: float
    imputed_interest: float
    lease_depreciation: float
    stated_debt: float
    adjusted_debt: float
    stated_ebit: float
    adjusted_ebit: float


@dataclass(frozen=True)
class AccountingRatiosResult:
    roe_pct: float | None
    roic_pretax_pct: float | None
    roic_after_tax_pct: float | None
    invested_capital: float
    operating_margin_pct: float | None
    capital_turnover: float | None
    interest_coverage: float | None
    debt_to_ebitda: float | None
    current_ratio: float | None
    quick_ratio: float | None


@dataclass(frozen=True)
class StatementScenarioSnapshot:
    """Self-consistent 3-statement snapshot constructed strictly from business drivers."""

    label: str
    income_statement: IncomeStatementResult
    balance_sheet_start: BalanceSheetResult
    balance_sheet_end: BalanceSheetResult
    cash_flow: CashFlowResult


@dataclass(frozen=True)
class WaccResult:
    """Weighted average cost of capital (all rates in whole percentage points, e.g. 9.0 = 9%)."""

    cost_of_equity: float | None
    pre_tax_cost_of_debt: float | None
    after_tax_cost_of_debt: float | None
    wacc: float | None


@dataclass(frozen=True)
class TerminalValueResult:
    """Gordon growth terminal value and its present value (None when WACC <= terminal growth)."""

    terminal_value: float | None
    pv_terminal_value: float | None


@dataclass(frozen=True)
class OperatingToEquityBridgeResult:
    """Operating-asset value bridged to common equity value and optional value per share."""

    operating_value: float
    excess_cash: float
    debt: float
    cross_holdings: float
    minority_interests: float
    equity_value: float
    value_per_share: float | None


@dataclass(frozen=True)
class GuidedValuationYearResult:
    revenue: float
    ebit: float
    ebitda: float
    taxes: float
    depreciation: float
    equipment_spending: float
    working_capital_increase: float
    net_reinvestment: float
    fcff: float


@dataclass(frozen=True)
class GuidedValuationScenarioResult:
    label: str
    discount_rate: float | None
    pv_of_cash_flows: float | None
    pv_of_terminal_value: float | None
    terminal_share: float | None
    operating_value: float | None
    owner_value: float | None


@dataclass(frozen=True)
class GuidedValuationResult:
    years: tuple[GuidedValuationYearResult, ...]
    reported_ebit: float
    wacc: float | None
    cost_of_equity: float | None
    pre_tax_cost_of_debt: float | None
    after_tax_cost_of_debt: float | None
    equity_risk_premium: float
    issue: str | None
    scenarios: tuple[GuidedValuationScenarioResult, ...]
    base: GuidedValuationScenarioResult


def _r(value: float, digits: int = 2) -> float:
    return round(float(value), digits)


def _safe_div(num: float, den: float, scale: float = 1.0) -> float | None:
    if not math.isfinite(num) or not math.isfinite(den) or abs(den) < 1e-12:
        return None
    return _r((num / den) * scale, 4)


def compute_income_statement(
    revenue: float,
    cogs: float,
    *,
    sga: float = 0.0,
    depreciation: float = 0.0,
    rd: float = 0.0,
    interest_expense: float = 0.0,
    tax_rate: float = 0.25,
) -> IncomeStatementResult:
    gross_profit = revenue - cogs
    operating_expenses = sga + depreciation + rd
    operating_income = gross_profit - operating_expenses
    taxable_income = operating_income - interest_expense
    income_taxes = max(0.0, taxable_income * tax_rate)
    net_income = taxable_income - income_taxes
    gross_margin = (gross_profit / revenue * 100.0) if revenue else 0.0
    op_margin = (operating_income / revenue * 100.0) if revenue else 0.0
    net_margin = (net_income / revenue * 100.0) if revenue else 0.0
    return IncomeStatementResult(
        revenue=_r(revenue),
        cogs=_r(cogs),
        gross_profit=_r(gross_profit),
        sga=_r(sga),
        depreciation=_r(depreciation),
        rd=_r(rd),
        operating_expenses=_r(operating_expenses),
        operating_income=_r(operating_income),
        interest_expense=_r(interest_expense),
        taxable_income=_r(taxable_income),
        tax_rate=_r(tax_rate, 4),
        income_taxes=_r(income_taxes),
        net_income=_r(net_income),
        gross_margin_pct=_r(gross_margin),
        operating_margin_pct=_r(op_margin),
        net_margin_pct=_r(net_margin),
    )


def compute_balance_sheet(
    *,
    cash: float = 0.0,
    accounts_receivable: float = 0.0,
    inventory: float = 0.0,
    other_current_assets: float = 0.0,
    ppe_net: float = 0.0,
    intangibles: float = 0.0,
    goodwill: float = 0.0,
    accounts_payable: float = 0.0,
    deferred_revenue: float = 0.0,
    short_term_debt: float = 0.0,
    other_current_liabilities: float = 0.0,
    long_term_debt: float = 0.0,
    other_long_term_liabilities: float = 0.0,
    book_equity: float | None = None,
) -> BalanceSheetResult:
    current_assets = cash + accounts_receivable + inventory + other_current_assets
    total_assets = current_assets + ppe_net + intangibles + goodwill
    current_liabilities = accounts_payable + deferred_revenue + short_term_debt + other_current_liabilities
    total_liabilities = current_liabilities + long_term_debt + other_long_term_liabilities
    equity = (total_assets - total_liabilities) if book_equity is None else book_equity
    total_le = total_liabilities + equity
    non_cash_ca = accounts_receivable + inventory + other_current_assets
    non_debt_cl = accounts_payable + deferred_revenue + other_current_liabilities
    ncwc = non_cash_ca - non_debt_cl
    total_debt = short_term_debt + long_term_debt
    invested_capital = equity + total_debt - cash
    current_ratio = _safe_div(current_assets, current_liabilities)
    quick_ratio = _safe_div(cash + accounts_receivable, current_liabilities)
    return BalanceSheetResult(
        cash=_r(cash),
        accounts_receivable=_r(accounts_receivable),
        inventory=_r(inventory),
        other_current_assets=_r(other_current_assets),
        current_assets=_r(current_assets),
        ppe_net=_r(ppe_net),
        intangibles=_r(intangibles),
        goodwill=_r(goodwill),
        total_assets=_r(total_assets),
        accounts_payable=_r(accounts_payable),
        deferred_revenue=_r(deferred_revenue),
        short_term_debt=_r(short_term_debt),
        other_current_liabilities=_r(other_current_liabilities),
        current_liabilities=_r(current_liabilities),
        long_term_debt=_r(long_term_debt),
        other_long_term_liabilities=_r(other_long_term_liabilities),
        total_liabilities=_r(total_liabilities),
        book_equity=_r(equity),
        total_liabilities_and_equity=_r(total_le),
        balances=abs(total_assets - total_le) <= 1e-4,
        non_cash_working_capital=_r(ncwc),
        total_debt=_r(total_debt),
        invested_capital=_r(invested_capital),
        current_ratio=_r(current_ratio) if current_ratio is not None else None,
        quick_ratio=_r(quick_ratio) if quick_ratio is not None else None,
    )


def compute_cash_flow_statement(
    net_income: float,
    *,
    depreciation: float = 0.0,
    amortization: float = 0.0,
    stock_based_comp: float = 0.0,
    delta_ncwc: float = 0.0,
    capex: float = 0.0,
    acquisitions: float = 0.0,
    debt_issued: float = 0.0,
    debt_repaid: float = 0.0,
    equity_issued: float = 0.0,
    dividends: float = 0.0,
    buybacks: float = 0.0,
) -> CashFlowResult:
    cfo = net_income + depreciation + amortization + stock_based_comp - delta_ncwc
    cfi = -(capex + acquisitions)
    cff = debt_issued - debt_repaid + equity_issued - dividends - buybacks
    change_in_cash = cfo + cfi + cff
    fcf = cfo - capex
    return CashFlowResult(
        net_income=_r(net_income),
        depreciation=_r(depreciation),
        amortization=_r(amortization),
        stock_based_comp=_r(stock_based_comp),
        delta_ncwc=_r(delta_ncwc),
        operating_cash_flow=_r(cfo),
        capex=_r(capex),
        acquisitions=_r(acquisitions),
        investing_cash_flow=_r(cfi),
        debt_issued=_r(debt_issued),
        debt_repaid=_r(debt_repaid),
        equity_issued=_r(equity_issued),
        dividends=_r(dividends),
        buybacks=_r(buybacks),
        financing_cash_flow=_r(cff),
        change_in_cash=_r(change_in_cash),
        free_cash_flow=_r(fcf),
    )


def compute_rd_capitalization(
    current_rd: float,
    past_rd_by_year: Sequence[float],
    amort_life: int,
    *,
    stated_ebit: float = 0.0,
    stated_book_equity: float = 0.0,
) -> RdCapitalizationResult:
    """Damodaran Session 5/6 straight-line R&D capitalization.

    ``past_rd_by_year`` is ordered oldest-to-most-recent for up to ``amort_life`` prior years.
    """
    if amort_life <= 0:
        raise ValueError("amort_life must be positive")
    relevant_past = tuple(float(v) for v in past_rd_by_year[-amort_life:])
    current_amort = sum(v / amort_life for v in relevant_past)
    unamortized = float(current_rd)
    for years_ago, prior in enumerate(reversed(relevant_past), start=1):
        if years_ago < amort_life:
            unamortized += prior * ((amort_life - years_ago) / amort_life)
    net_adj = float(current_rd) - current_amort
    return RdCapitalizationResult(
        current_rd=_r(current_rd),
        past_rd_by_year=tuple(_r(v) for v in relevant_past),
        amort_life=amort_life,
        current_amortization=_r(current_amort),
        unamortized_research_asset=_r(unamortized),
        net_rd_adjustment=_r(net_adj),
        stated_ebit=_r(stated_ebit),
        adjusted_ebit=_r(stated_ebit + net_adj),
        stated_book_equity=_r(stated_book_equity),
        adjusted_book_equity=_r(stated_book_equity + unamortized),
    )


def compute_lease_capitalization(
    annual_commitments: Sequence[float],
    pre_tax_cost_of_debt_pct: float,
    *,
    stated_debt: float = 0.0,
    stated_ebit: float = 0.0,
    current_lease_expense: float | None = None,
) -> LeaseCapitalizationResult:
    """Convert contractual operating lease commitments into debt & depreciation."""
    if not annual_commitments:
        raise ValueError("annual_commitments must not be empty")
    rate = pre_tax_cost_of_debt_pct / 100.0
    pv = sum(float(c) / ((1.0 + rate) ** yr) for yr, c in enumerate(annual_commitments, start=1))
    imputed_interest = pv * rate
    lease_dep = pv / len(annual_commitments)
    lease_exp = float(annual_commitments[0]) if current_lease_expense is None else float(current_lease_expense)
    ebit_adj = lease_exp - lease_dep
    return LeaseCapitalizationResult(
        annual_commitments=tuple(_r(v) for v in annual_commitments),
        pre_tax_cost_of_debt_pct=_r(pre_tax_cost_of_debt_pct),
        pv_leases=_r(pv),
        imputed_interest=_r(imputed_interest),
        lease_depreciation=_r(lease_dep),
        stated_debt=_r(stated_debt),
        adjusted_debt=_r(stated_debt + pv),
        stated_ebit=_r(stated_ebit),
        adjusted_ebit=_r(stated_ebit + ebit_adj),
    )


def compute_accounting_ratios(
    *,
    revenue: float,
    ebit: float,
    net_income: float,
    depreciation: float,
    interest_expense: float,
    tax_rate: float,
    book_equity: float,
    total_debt: float,
    cash: float,
    current_assets: float | None = None,
    accounts_receivable: float | None = None,
    current_liabilities: float | None = None,
) -> AccountingRatiosResult:
    invested_capital = book_equity + total_debt - cash
    nopat = ebit * (1.0 - tax_rate)
    ebitda = ebit + depreciation
    roe = _safe_div(net_income, book_equity, scale=100.0)
    roic_pre = _safe_div(ebit, invested_capital, scale=100.0)
    roic_after = _safe_div(nopat, invested_capital, scale=100.0)
    op_margin = _safe_div(ebit, revenue, scale=100.0)
    turnover = _safe_div(revenue, invested_capital)
    coverage = _safe_div(ebit, interest_expense)
    debt_ebitda = _safe_div(total_debt, ebitda)
    cur = (
        _safe_div(current_assets, current_liabilities)
        if current_assets is not None and current_liabilities is not None
        else None
    )
    quick = (
        _safe_div(cash + accounts_receivable, current_liabilities)
        if accounts_receivable is not None and current_liabilities is not None
        else None
    )
    return AccountingRatiosResult(
        roe_pct=_r(roe) if roe is not None else None,
        roic_pretax_pct=_r(roic_pre) if roic_pre is not None else None,
        roic_after_tax_pct=_r(roic_after) if roic_after is not None else None,
        invested_capital=_r(invested_capital),
        operating_margin_pct=_r(op_margin) if op_margin is not None else None,
        capital_turnover=_r(turnover) if turnover is not None else None,
        interest_coverage=_r(coverage) if coverage is not None else None,
        debt_to_ebitda=_r(debt_ebitda) if debt_ebitda is not None else None,
        current_ratio=_r(cur) if cur is not None else None,
        quick_ratio=_r(quick) if quick is not None else None,
    )


def compute_statement_scenario(
    label: str,
    *,
    revenue: float = 120.0,
    cogs: float = 45.0,
    sga: float = 40.0,
    depreciation: float = 5.0,
    interest_expense: float = 2.0,
    tax_rate: float = 0.20,
    beginning_cash: float = 25.0,
    beginning_ppe: float = 50.0,
    beginning_debt: float = 20.0,
    beginning_equity: float = 55.0,
    credit_sales_uncollected: float = 15.0,
    inventory_increase: float = 5.0,
    upfront_gift_cards_cash: float = 8.0,
    capex: float = 18.0,
    dividends: float = 4.0,
) -> StatementScenarioSnapshot:
    """Build an exact, closed-loop 3-statement snapshot where every link reconciles to the penny."""
    inc = compute_income_statement(
        revenue,
        cogs,
        sga=sga,
        depreciation=depreciation,
        interest_expense=interest_expense,
        tax_rate=tax_rate,
    )
    bs0 = compute_balance_sheet(
        cash=beginning_cash,
        ppe_net=beginning_ppe,
        long_term_debt=beginning_debt,
        book_equity=beginning_equity,
    )
    # delta_ncwc = +uncollected AR + added inventory - added deferred revenue (cash in advance)
    delta_ncwc = credit_sales_uncollected + inventory_increase - upfront_gift_cards_cash
    cf = compute_cash_flow_statement(
        inc.net_income,
        depreciation=depreciation,
        delta_ncwc=delta_ncwc,
        capex=capex,
        dividends=dividends,
    )
    end_cash = beginning_cash + cf.change_in_cash
    end_ppe = beginning_ppe + capex - depreciation
    end_equity = beginning_equity + inc.net_income - dividends
    bs1 = compute_balance_sheet(
        cash=end_cash,
        accounts_receivable=credit_sales_uncollected,
        inventory=inventory_increase,
        ppe_net=end_ppe,
        deferred_revenue=upfront_gift_cards_cash,
        long_term_debt=beginning_debt,
        book_equity=end_equity,
    )
    return StatementScenarioSnapshot(
        label=label,
        income_statement=inc,
        balance_sheet_start=bs0,
        balance_sheet_end=bs1,
        cash_flow=cf,
    )


def _finite_or_none(value: float) -> float | None:
    return float(value) if math.isfinite(value) else None


def compute_wacc(
    *,
    risk_free_rate: float,
    beta: float,
    equity_risk_premium: float,
    pre_tax_cost_of_debt: float,
    tax_rate: float,
    debt_ratio: float,
) -> WaccResult:
    """Compute CAPM cost of equity, after-tax cost of debt, and WACC (percent units)."""
    ke = risk_free_rate + beta * equity_risk_premium
    kd_after = pre_tax_cost_of_debt * (1.0 - tax_rate / 100.0)
    debt_weight = debt_ratio / 100.0
    wacc = (1.0 - debt_weight) * ke + debt_weight * kd_after
    return WaccResult(
        cost_of_equity=_finite_or_none(ke),
        pre_tax_cost_of_debt=_finite_or_none(pre_tax_cost_of_debt),
        after_tax_cost_of_debt=_finite_or_none(kd_after),
        wacc=_finite_or_none(wacc),
    )


def compute_terminal_value(
    *,
    final_year_fcf: float,
    wacc: float,
    terminal_growth: float,
    years_to_terminal: float,
) -> TerminalValueResult:
    """Gordon growth terminal value and PV; returns None pair whenever WACC <= terminal growth."""
    rate = wacc / 100.0
    growth = terminal_growth / 100.0
    if not (math.isfinite(rate) and math.isfinite(growth) and rate > growth and rate > -1.0):
        return TerminalValueResult(terminal_value=None, pv_terminal_value=None)
    tv = (final_year_fcf * (1.0 + growth)) / (rate - growth)
    pv_tv = tv / ((1.0 + rate) ** years_to_terminal)
    return TerminalValueResult(
        terminal_value=_finite_or_none(tv),
        pv_terminal_value=_finite_or_none(pv_tv),
    )


def compute_operating_to_equity_bridge(
    operating_value: float,
    *,
    excess_cash: float = 0.0,
    debt: float = 0.0,
    cross_holdings: float = 0.0,
    minority_interests: float = 0.0,
    shares_outstanding: float | None = None,
) -> OperatingToEquityBridgeResult:
    """Bridge operating asset value to common equity value (+ cash + cross-holdings - debt - minority)."""
    equity_value = operating_value + excess_cash + cross_holdings - debt - minority_interests
    per_share: float | None = None
    if shares_outstanding is not None and math.isfinite(shares_outstanding) and shares_outstanding > 0:
        per_share = _finite_or_none(equity_value / shares_outstanding)
    return OperatingToEquityBridgeResult(
        operating_value=float(operating_value),
        excess_cash=float(excess_cash),
        debt=float(debt),
        cross_holdings=float(cross_holdings),
        minority_interests=float(minority_interests),
        equity_value=float(equity_value),
        value_per_share=per_share,
    )


def _guided_forecast_year(
    revenue: float,
    ebit: float,
    tax_rate: float,
    *,
    depreciation: float,
    equipment_spending: float,
    working_capital_increase: float,
) -> GuidedValuationYearResult:
    taxes = max(ebit, 0.0) * tax_rate / 100.0
    net_reinvestment = equipment_spending - depreciation + working_capital_increase
    return GuidedValuationYearResult(
        revenue=float(revenue),
        ebit=float(ebit),
        ebitda=float(ebit + depreciation),
        taxes=float(taxes),
        depreciation=float(depreciation),
        equipment_spending=float(equipment_spending),
        working_capital_increase=float(working_capital_increase),
        net_reinvestment=float(net_reinvestment),
        fcff=float(ebit - taxes - net_reinvestment),
    )


def compute_guided_valuation(
    *,
    revenue: float,
    operating_expenses: float,
    unusual_expense: float,
    include_unusual_expense: bool,
    depreciation: float,
    equipment_spending: float,
    working_capital_increase: float,
    tax_rate: float,
    later_years: Sequence[Mapping[str, float]],
    risk_free_rate: float,
    market_premium: float,
    country_premium: float,
    beta: float,
    debt_spread: float,
    debt_weight: float,
    stable_growth: float,
    excess_cash: float,
    debt: float,
    sensitivity: float,
) -> GuidedValuationResult:
    """Authoritative Python mirror of ``web/src/lib/finance/guidedValuation.ts``."""
    opening_ebit = revenue - operating_expenses - depreciation
    reported_ebit = opening_ebit - unusual_expense
    first_ebit = reported_ebit if include_unusual_expense else opening_ebit
    years: list[GuidedValuationYearResult] = [
        _guided_forecast_year(
            revenue,
            first_ebit,
            tax_rate,
            depreciation=depreciation,
            equipment_spending=equipment_spending,
            working_capital_increase=working_capital_increase,
        )
    ]
    for assumptions in later_years:
        next_rev = years[-1].revenue * (1.0 + float(assumptions["growth"]) / 100.0)
        next_ebit = next_rev * float(assumptions["margin"]) / 100.0
        years.append(
            _guided_forecast_year(
                next_rev,
                next_ebit,
                tax_rate,
                depreciation=float(assumptions["depreciation"]),
                equipment_spending=float(assumptions["equipmentSpending"]),
                working_capital_increase=float(assumptions["workingCapitalIncrease"]),
            )
        )

    equity_risk_premium = market_premium + country_premium
    pre_tax_cost_of_debt = risk_free_rate + debt_spread
    wacc_res = compute_wacc(
        risk_free_rate=risk_free_rate,
        beta=beta,
        equity_risk_premium=equity_risk_premium,
        pre_tax_cost_of_debt=pre_tax_cost_of_debt,
        tax_rate=tax_rate,
        debt_ratio=debt_weight,
    )
    wacc = wacc_res.wacc

    issue: str | None = None
    if revenue <= 0:
        issue = "Enter a positive annual revenue on Read the accounts to value the business."
    elif excess_cash < 0 or debt < 0:
        issue = "Enter excess cash and debt as positive amounts or zero. The formula subtracts debt."
    elif tax_rate < 0 or tax_rate > 100 or debt_weight < 0 or debt_weight > 100:
        issue = "Enter a tax rate and target debt share between 0% and 100%."
    elif any(float(y["growth"]) <= -100 for y in later_years) or stable_growth <= -100:
        issue = "Enter annual growth above -100%."
    elif sensitivity <= 0:
        issue = "Enter a positive change in discount rate for the comparison."
    elif wacc is None or wacc <= -100 or wacc <= stable_growth:
        issue = "The discount rate (WACC) must be greater than the lasting growth rate. Recheck both assumptions."

    scenarios: list[GuidedValuationScenarioResult] = []
    for label, shift in (("Low", sensitivity), ("Base", 0.0), ("High", -sensitivity)):
        discount_rate = None if wacc is None else wacc + shift
        if issue is not None or discount_rate is None or discount_rate <= -100:
            scenarios.append(
                GuidedValuationScenarioResult(
                    label=label,
                    discount_rate=discount_rate,
                    pv_of_cash_flows=None,
                    pv_of_terminal_value=None,
                    terminal_share=None,
                    operating_value=None,
                    owner_value=None,
                )
            )
            continue
        rate = discount_rate / 100.0
        pv_cfs = sum(year.fcff / ((1.0 + rate) ** idx) for idx, year in enumerate(years, start=1))
        tv_res = compute_terminal_value(
            final_year_fcf=years[-1].fcff,
            wacc=discount_rate,
            terminal_growth=stable_growth,
            years_to_terminal=float(len(years)),
        )
        pv_tv = tv_res.pv_terminal_value
        if pv_tv is None or not math.isfinite(pv_cfs):
            operating_value = None
            owner_value = None
            terminal_share = None
        else:
            operating_value = _finite_or_none(pv_cfs + pv_tv)
            if operating_value is None:
                owner_value = None
                terminal_share = None
            else:
                bridge = compute_operating_to_equity_bridge(
                    operating_value,
                    excess_cash=excess_cash,
                    debt=debt,
                )
                owner_value = bridge.equity_value
                terminal_share = (pv_tv / operating_value) * 100.0 if operating_value > 0 else None
        scenarios.append(
            GuidedValuationScenarioResult(
                label=label,
                discount_rate=discount_rate,
                pv_of_cash_flows=_finite_or_none(pv_cfs),
                pv_of_terminal_value=pv_tv,
                terminal_share=terminal_share,
                operating_value=operating_value,
                owner_value=owner_value,
            )
        )

    base = scenarios[1]
    if issue is None and base.operating_value is None:
        issue = "These inputs are too large to value. Recheck the amounts and rates."

    return GuidedValuationResult(
        years=tuple(years),
        reported_ebit=float(reported_ebit),
        wacc=wacc,
        cost_of_equity=wacc_res.cost_of_equity,
        pre_tax_cost_of_debt=wacc_res.pre_tax_cost_of_debt,
        after_tax_cost_of_debt=wacc_res.after_tax_cost_of_debt,
        equity_risk_premium=float(equity_risk_premium),
        issue=issue,
        scenarios=tuple(scenarios),
        base=base,
    )


def verify_widget_numbers(messages: Sequence[Mapping[str, Any]]) -> None:
    """Verify internal arithmetic consistency across generated A2UI statement/bridge widgets.

    Raises ``ValueError`` if any Balance Sheet fails ``Assets == Liabilities + Equity`` or if a
    Cash Flow Statement summary fails ``CFO + CFI + CFF == Change in Cash``.
    """
    for msg in messages:
        update = msg.get("updateComponents")
        if not isinstance(update, Mapping):
            continue
        components = update.get("components")
        if not isinstance(components, Sequence):
            continue
        for comp in components:
            if not isinstance(comp, Mapping):
                continue
            if comp.get("component") == "FinancialStatementViewer":
                _verify_statement_viewer_component(comp)


def _verify_statement_viewer_component(comp: Mapping[str, Any]) -> None:
    statements = comp.get("statements")
    if not isinstance(statements, Sequence):
        return
    for stmt in statements:
        if not isinstance(stmt, Mapping):
            continue
        rows = stmt.get("rows")
        if not isinstance(rows, Sequence):
            continue
        by_label: dict[str, Sequence[Any]] = {}
        for row in rows:
            if isinstance(row, Mapping):
                label = str(row.get("label", "")).strip().lower()
                values = row.get("values")
                if label and isinstance(values, Sequence):
                    by_label[label] = values
        assets = by_label.get("total assets")
        liab_eq = by_label.get("total liabilities & equity") or by_label.get("total liabilities and equity")
        if assets is not None and liab_eq is not None and len(assets) == len(liab_eq):
            for idx, (a, le) in enumerate(zip(assets, liab_eq, strict=True)):
                if isinstance(a, int | float) and isinstance(le, int | float):
                    if abs(float(a) - float(le)) > 0.5:
                        raise ValueError(
                            f"Balance sheet period {idx + 1} out of balance: Total Assets ({a}) != L+E ({le})"
                        )
        cfo = by_label.get("operating cash flow") or by_label.get("cash flow from operations")
        cfi = by_label.get("investing cash flow") or by_label.get("cash flow from investing")
        cff = by_label.get("financing cash flow") or by_label.get("cash flow from financing")
        chg = by_label.get("net change in cash") or by_label.get("change in cash")
        if cfo and cfi and cff and chg and len(cfo) == len(cfi) == len(cff) == len(chg):
            for idx in range(len(chg)):
                vals = (cfo[idx], cfi[idx], cff[idx], chg[idx])
                if all(isinstance(v, int | float) for v in vals):
                    expected = float(vals[0]) + float(vals[1]) + float(vals[2])
                    if abs(expected - float(vals[3])) > 0.5:
                        raise ValueError(
                            f"Cash flow period {idx + 1} mismatch: CFO+CFI+CFF ({expected}) != Change in Cash ({vals[3]})"
                        )
