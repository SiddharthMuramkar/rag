"""Deterministic accounting adjustments (R&D, operating leases) and core financial ratios."""

import math
from collections.abc import Sequence
from dataclasses import dataclass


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


def _r(value: float, digits: int = 2) -> float:
    return round(float(value), digits)


def _safe_div(num: float, den: float, scale: float = 1.0) -> float | None:
    if not math.isfinite(num) or not math.isfinite(den) or abs(den) < 1e-12:
        return None
    return _r((num / den) * scale, 4)


def compute_rd_capitalization(
    current_rd: float,
    past_rd_by_year: Sequence[float],
    amort_life: int,
    *,
    stated_ebit: float = 0.0,
    stated_book_equity: float = 0.0,
) -> RdCapitalizationResult:
    """Capitalize R&D spending over amort_life years (Damodaran adjustment)."""
    if amort_life <= 0:
        raise ValueError("amort_life must be positive")
    relevant = tuple(float(v) for v in past_rd_by_year[-amort_life:])
    current_amort = sum(v / amort_life for v in relevant)
    unamortized = float(current_rd)
    for years_ago, prior in enumerate(reversed(relevant), start=1):
        if years_ago < amort_life:
            unamortized += prior * ((amort_life - years_ago) / amort_life)
    net_adj = float(current_rd) - current_amort
    return RdCapitalizationResult(
        current_rd=_r(current_rd),
        past_rd_by_year=tuple(_r(v) for v in relevant),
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
    """Convert operating lease commitments into debt and adjusted EBIT."""
    if not annual_commitments:
        raise ValueError("annual_commitments must not be empty")
    rate = pre_tax_cost_of_debt_pct / 100.0
    pv = sum(float(c) / ((1.0 + rate) ** yr) for yr, c in enumerate(annual_commitments, start=1))
    imputed_interest = pv * rate
    lease_dep = pv / len(annual_commitments)
    lease_exp = float(annual_commitments[0]) if current_lease_expense is None else float(current_lease_expense)
    return LeaseCapitalizationResult(
        annual_commitments=tuple(_r(v) for v in annual_commitments),
        pre_tax_cost_of_debt_pct=_r(pre_tax_cost_of_debt_pct),
        pv_leases=_r(pv),
        imputed_interest=_r(imputed_interest),
        lease_depreciation=_r(lease_dep),
        stated_debt=_r(stated_debt),
        adjusted_debt=_r(stated_debt + pv),
        stated_ebit=_r(stated_ebit),
        adjusted_ebit=_r(stated_ebit + lease_exp - lease_dep),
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
    """Compute profitability, efficiency, leverage, and liquidity ratios."""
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
