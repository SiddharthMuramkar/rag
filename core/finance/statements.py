"""Deterministic income statement and balance sheet calculations (re-exports cash flow)."""

import math
from dataclasses import dataclass

from core.finance.cash_flow import CashFlowResult, compute_cash_flow_statement

__all__ = [
    "BalanceSheetResult",
    "CashFlowResult",
    "IncomeStatementResult",
    "compute_balance_sheet",
    "compute_cash_flow_statement",
    "compute_income_statement",
]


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
    non_operating_income: float = 0.0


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
    short_term_investments: float = 0.0
    restricted_cash: float = 0.0
    rou_assets: float = 0.0
    other_noncurrent_assets: float = 0.0
    operating_lease_current: float = 0.0
    operating_lease_noncurrent: float = 0.0
    finance_lease_liabilities: float = 0.0
    mezzanine_equity: float = 0.0
    noncontrolling_interest: float = 0.0
    parent_book_equity: float = 0.0
    headline_debt: float = 0.0
    lease_liabilities: float = 0.0
    cash_and_short_term_investments: float = 0.0
    cash_and_restricted_cash: float = 0.0
    net_debt: float = 0.0


def _r(value: float, digits: int = 2) -> float:
    rounded = round(float(value), digits)
    return 0.0 if rounded == 0.0 else rounded


def _safe_div(num: float, den: float, scale: float = 1.0) -> float | None:
    if not math.isfinite(num) or not math.isfinite(den) or abs(den) < 1e-12:
        return None
    res = (num / den) * scale
    return _r(res, 4) if math.isfinite(res) else None


def compute_income_statement(
    revenue: float,
    cogs: float,
    *,
    sga: float = 0.0,
    depreciation: float = 0.0,
    rd: float = 0.0,
    interest_expense: float = 0.0,
    non_operating_income: float = 0.0,
    tax_rate: float = 0.25,
) -> IncomeStatementResult:
    gross_profit = revenue - cogs
    operating_expenses = sga + depreciation + rd
    operating_income = gross_profit - operating_expenses
    taxable_income = operating_income - interest_expense + non_operating_income
    income_taxes = max(0.0, taxable_income * tax_rate)
    net_income = taxable_income - income_taxes
    gross_margin = _safe_div(gross_profit, revenue, 100.0) or 0.0
    op_margin = _safe_div(operating_income, revenue, 100.0) or 0.0
    net_margin = _safe_div(net_income, revenue, 100.0) or 0.0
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
        non_operating_income=_r(non_operating_income),
    )


def compute_balance_sheet(
    *,
    cash: float = 0.0,
    short_term_investments: float = 0.0,
    restricted_cash: float = 0.0,
    accounts_receivable: float = 0.0,
    inventory: float = 0.0,
    other_current_assets: float = 0.0,
    ppe_net: float = 0.0,
    rou_assets: float = 0.0,
    intangibles: float = 0.0,
    goodwill: float = 0.0,
    other_noncurrent_assets: float = 0.0,
    accounts_payable: float = 0.0,
    deferred_revenue: float = 0.0,
    short_term_debt: float = 0.0,
    operating_lease_current: float = 0.0,
    other_current_liabilities: float = 0.0,
    long_term_debt: float = 0.0,
    operating_lease_noncurrent: float = 0.0,
    finance_lease_liabilities: float = 0.0,
    other_long_term_liabilities: float = 0.0,
    mezzanine_equity: float = 0.0,
    book_equity: float | None = None,
    noncontrolling_interest: float = 0.0,
) -> BalanceSheetResult:
    cash_st = cash + short_term_investments
    current_assets = cash_st + accounts_receivable + inventory + other_current_assets
    total_assets = (
        current_assets + ppe_net + rou_assets + intangibles + goodwill + restricted_cash + other_noncurrent_assets
    )
    current_liabilities = (
        accounts_payable + deferred_revenue + short_term_debt + operating_lease_current + other_current_liabilities
    )
    total_liabilities = (
        current_liabilities
        + long_term_debt
        + operating_lease_noncurrent
        + finance_lease_liabilities
        + other_long_term_liabilities
    )
    equity = (total_assets - total_liabilities - mezzanine_equity) if book_equity is None else book_equity
    total_le = total_liabilities + mezzanine_equity + equity
    ncwc = (accounts_receivable + inventory + other_current_assets) - (
        accounts_payable + deferred_revenue + other_current_liabilities
    )
    headline_debt = short_term_debt + long_term_debt
    lease_liabs = operating_lease_current + operating_lease_noncurrent + finance_lease_liabilities
    total_debt = headline_debt + lease_liabs
    net_debt = total_debt - cash_st
    invested_capital = equity + mezzanine_equity + total_debt - cash_st
    cur = _safe_div(current_assets, current_liabilities)
    quick = _safe_div(cash_st + accounts_receivable, current_liabilities)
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
        current_ratio=_r(cur) if cur is not None else None,
        quick_ratio=_r(quick) if quick is not None else None,
        short_term_investments=_r(short_term_investments),
        restricted_cash=_r(restricted_cash),
        rou_assets=_r(rou_assets),
        other_noncurrent_assets=_r(other_noncurrent_assets),
        operating_lease_current=_r(operating_lease_current),
        operating_lease_noncurrent=_r(operating_lease_noncurrent),
        finance_lease_liabilities=_r(finance_lease_liabilities),
        mezzanine_equity=_r(mezzanine_equity),
        noncontrolling_interest=_r(noncontrolling_interest),
        parent_book_equity=_r(equity - noncontrolling_interest),
        headline_debt=_r(headline_debt),
        lease_liabilities=_r(lease_liabs),
        cash_and_short_term_investments=_r(cash_st),
        cash_and_restricted_cash=_r(cash + restricted_cash),
        net_debt=_r(net_debt),
    )
