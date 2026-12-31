"""Deterministic Class 1 accounting and basic finance formulas. Mirrored 1:1 in web/src/lib/finance/basics.ts."""

from __future__ import annotations

import math
from dataclasses import dataclass

from core.finance.guards import finite as _f
from core.finance.guards import within_reach

_EPS = 1e-12


@dataclass(frozen=True)
class CapitalStructureWeights:
    """Debt and equity financing shares summing to 1.0."""

    debt_weight: float
    equity_weight: float


def _safe_ratio(num: float, den: float) -> float | None:
    if not math.isfinite(num) or not math.isfinite(den) or abs(den) < _EPS:
        return None
    out = num / den
    return out if math.isfinite(out) else None


def accounting_identity(*, liabilities: float, equity: float) -> float:
    """Total assets implied by liabilities plus equity."""
    return within_reach(_f(liabilities, "liabilities") + _f(equity, "equity"))


def equity_rollforward(
    *,
    beginning_equity: float,
    net_income: float,
    dividends: float = 0.0,
    buybacks: float = 0.0,
    new_stock: float = 0.0,
) -> float:
    """Ending book equity after net income, shareholder payouts, and new stock issuance."""
    return within_reach(
        _f(beginning_equity, "beginning_equity")
        + _f(net_income, "net_income")
        - _f(dividends, "dividends")
        - _f(buybacks, "buybacks")
        + _f(new_stock, "new_stock")
    )


def straight_line_depreciation(
    *, asset_cost: float, salvage_value: float = 0.0, useful_life_years: float
) -> float | None:
    """Annual straight-line depreciation expense, or None when useful life is not positive."""
    cost, salvage, life = (
        _f(asset_cost, "asset_cost"),
        _f(salvage_value, "salvage_value"),
        _f(useful_life_years, "useful_life_years"),
    )
    return None if life <= 0.0 else _safe_ratio(cost - salvage, life)


def operating_income_ebit(*, revenue: float, cogs: float, operating_expenses: float) -> float:
    """Operating income (EBIT) before interest and taxes."""
    return within_reach(_f(revenue, "revenue") - _f(cogs, "cogs") - _f(operating_expenses, "operating_expenses"))


def gross_margin(*, revenue: float, cogs: float) -> float | None:
    """Gross margin as a decimal share of revenue, or None when revenue is zero."""
    rev = _f(revenue, "revenue")
    return _safe_ratio(rev - _f(cogs, "cogs"), rev)


def goodwill_value(*, purchase_price: float, fair_value_net_assets: float) -> float:
    """Acquisition goodwill floored at zero when purchase price does not exceed fair net assets."""
    return max(
        0.0, within_reach(_f(purchase_price, "purchase_price") - _f(fair_value_net_assets, "fair_value_net_assets"))
    )


def cash_flow_identity(*, cfo: float, cfi: float, cff: float) -> float:
    """Net change in cash across operating, investing, and financing activities."""
    return within_reach(_f(cfo, "cfo") + _f(cfi, "cfi") + _f(cff, "cff"))


def non_cash_working_capital(
    *,
    current_assets: float,
    cash: float,
    current_liabilities: float,
    short_term_investments: float = 0.0,
    short_term_debt: float = 0.0,
    current_leases: float = 0.0,
) -> float:
    """Operating current assets minus operating current liabilities (excluding cash and debt)."""
    op_ca = (
        _f(current_assets, "current_assets") - _f(cash, "cash") - _f(short_term_investments, "short_term_investments")
    )
    op_cl = (
        _f(current_liabilities, "current_liabilities")
        - _f(short_term_debt, "short_term_debt")
        - _f(current_leases, "current_leases")
    )
    return within_reach(op_ca - op_cl)


def free_cash_flow(*, operating_cash_flow: float, capex: float) -> float:
    """Headline free cash flow: operating cash flow minus capital expenditures."""
    return within_reach(_f(operating_cash_flow, "operating_cash_flow") - _f(capex, "capex"))


def sbc_adjusted_fcf(*, operating_cash_flow: float, capex: float, stock_based_comp: float) -> float:
    """Free cash flow deducting stock-based compensation as a real economic expense."""
    return within_reach(
        free_cash_flow(operating_cash_flow=operating_cash_flow, capex=capex) - _f(stock_based_comp, "stock_based_comp")
    )


def effective_tax_rate(*, income_tax_expense: float, pretax_income: float) -> float | None:
    """Effective tax rate as a decimal share of pre-tax income, or None when pre-tax income is zero."""
    return _safe_ratio(_f(income_tax_expense, "income_tax_expense"), _f(pretax_income, "pretax_income"))


def operating_margin(*, ebit: float, revenue: float) -> float | None:
    """Operating margin (EBIT / Revenue) as a decimal ratio, or None when revenue is zero."""
    return _safe_ratio(_f(ebit, "ebit"), _f(revenue, "revenue"))


def roic_after_tax(
    *,
    ebit: float,
    tax_rate: float,
    book_equity: float,
    total_debt: float,
    cash: float,
    short_term_investments: float = 0.0,
) -> float | None:
    """After-tax return on invested capital as a decimal ratio (exact parity with compute_lab1_2_screen)."""
    ebit_v, tax_v = _f(ebit, "ebit"), _f(tax_rate, "tax_rate")
    total_cash = _f(cash, "cash") + _f(short_term_investments, "short_term_investments")
    invested_capital = _f(book_equity, "book_equity") + _f(total_debt, "total_debt") - total_cash
    return _safe_ratio(ebit_v * (1.0 - tax_v), invested_capital)


def interest_coverage(
    *,
    ebit: float,
    interest_expense: float,
    capitalized_interest: float = 0.0,
    imputed_lease_interest: float = 0.0,
) -> float | None:
    """Gross or all-in interest coverage multiple, or None when total interest is zero."""
    imp_lease = _f(imputed_lease_interest, "imputed_lease_interest")
    total_interest = (
        _f(interest_expense, "interest_expense") + _f(capitalized_interest, "capitalized_interest") + imp_lease
    )
    return _safe_ratio(_f(ebit, "ebit") + imp_lease, total_interest)


def roe_return_on_equity(*, net_income: float, book_equity: float) -> float | None:
    """Return on equity (Net Income / Book Equity) as a decimal ratio, or None when equity is zero."""
    return _safe_ratio(_f(net_income, "net_income"), _f(book_equity, "book_equity"))


def capital_structure_weights(*, debt: float, equity: float) -> CapitalStructureWeights | None:
    """Debt and equity financing weights, or None when inputs are negative or sum to zero."""
    d, e = _f(debt, "debt"), _f(equity, "equity")
    total = d + e
    if d < 0.0 or e < 0.0 or total <= _EPS:
        return None
    return CapitalStructureWeights(debt_weight=d / total, equity_weight=e / total)
