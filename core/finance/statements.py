"""Deterministic income statement, balance sheet, and cash flow calculations."""

import math
from dataclasses import dataclass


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
    ncwc = (accounts_receivable + inventory + other_current_assets) - (
        accounts_payable + deferred_revenue + other_current_liabilities
    )
    total_debt = short_term_debt + long_term_debt
    invested_capital = equity + total_debt - cash
    cur = _safe_div(current_assets, current_liabilities)
    quick = _safe_div(cash + accounts_receivable, current_liabilities)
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
        change_in_cash=_r(cfo + cfi + cff),
        free_cash_flow=_r(cfo - capex),
    )
