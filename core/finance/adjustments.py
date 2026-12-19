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
    post_asc842: bool = False
    stated_debt_includes_operating_leases: bool = False
    discounted_pv_leases: float | None = None
    spread_years_after: int = 0
    hidden_finance_lease_liability: float = 0.0
    uncommenced_lease_commitments: float = 0.0
    ebit_uplift: float = 0.0
    ebit_uplift_pct: float | None = None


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
    net_debt: float = 0.0
    all_in_interest: float = 0.0
    all_in_interest_coverage: float | None = None


MAX_AMORT_LIFE = 50
MAX_FINANCE_SERIES_LEN = 100
MAX_LEASE_SPREAD_YEARS = 50


def _require_finite(value: float, name: str) -> float:
    f = float(value)
    if not math.isfinite(f):
        raise ValueError(f"{name} must be finite")
    return f


def _r(value: float, digits: int = 2) -> float:
    f = float(value)
    if not math.isfinite(f):
        raise OverflowError("financial calculation produced a non-finite value")
    rounded = round(f, digits)
    return 0.0 if rounded == 0.0 else rounded


def _safe_div(num: float, den: float, scale: float = 1.0) -> float | None:
    if not math.isfinite(num) or not math.isfinite(den) or abs(den) < 1e-12:
        return None
    quotient = (num / den) * scale
    return _r(quotient, 4) if math.isfinite(quotient) else None


def _pv_term(commitment: float, rate: float, year: int) -> float:
    if commitment == 0.0:
        return 0.0
    try:
        factor = (1.0 + rate) ** year
    except OverflowError:
        return 0.0
    return 0.0 if not math.isfinite(factor) else commitment / factor


def compute_rd_capitalization(
    current_rd: float,
    past_rd_by_year: Sequence[float],
    amort_life: int,
    *,
    stated_ebit: float = 0.0,
    stated_book_equity: float = 0.0,
) -> RdCapitalizationResult:
    """Capitalize R&D spending over amort_life years (Damodaran adjustment)."""
    if amort_life <= 0 or amort_life > MAX_AMORT_LIFE:
        raise ValueError(f"amort_life must be between 1 and {MAX_AMORT_LIFE}")
    if len(past_rd_by_year) > MAX_FINANCE_SERIES_LEN:
        raise ValueError(f"past_rd_by_year cannot exceed {MAX_FINANCE_SERIES_LEN} entries")
    current_rd = _require_finite(current_rd, "current_rd")
    stated_ebit = _require_finite(stated_ebit, "stated_ebit")
    stated_book_equity = _require_finite(stated_book_equity, "stated_book_equity")
    relevant = tuple(_require_finite(v, "past_rd_by_year") for v in past_rd_by_year[-amort_life:])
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


def _expand_lease_commitments(
    annual_commitments: Sequence[float],
    thereafter_commitment: float,
) -> tuple[list[float], int]:
    if len(annual_commitments) > MAX_FINANCE_SERIES_LEN:
        raise ValueError(f"annual_commitments cannot exceed {MAX_FINANCE_SERIES_LEN} entries")
    base = [_require_finite(c, "annual_commitments") for c in annual_commitments]
    thereafter_commitment = _require_finite(thereafter_commitment, "thereafter_commitment")
    if any(c < 0.0 for c in base):
        raise ValueError("annual_commitments must be non-negative")
    if thereafter_commitment < 0.0:
        raise ValueError("thereafter_commitment must be non-negative")
    if thereafter_commitment == 0.0:
        return base, 0
    if not base:
        return [float(thereafter_commitment)], 1
    avg_base = sum(base) / len(base)
    if avg_base > 0.0:
        ratio = thereafter_commitment / avg_base
        if not math.isfinite(ratio) or ratio > MAX_LEASE_SPREAD_YEARS + 0.5:
            raise ValueError(f"thereafter lease spread exceeds maximum of {MAX_LEASE_SPREAD_YEARS} years")
        spread_years = max(1, round(ratio))
    else:
        spread_years = 1
    per_year = thereafter_commitment / spread_years
    return [*base, *([per_year] * spread_years)], spread_years


def compute_lease_capitalization(
    annual_commitments: Sequence[float],
    pre_tax_cost_of_debt_pct: float,
    *,
    stated_debt: float = 0.0,
    stated_ebit: float = 0.0,
    current_lease_expense: float | None = None,
    thereafter_commitment: float = 0.0,
    post_asc842: bool = False,
    stated_debt_includes_operating_leases: bool = True,
    reported_operating_lease_liability: float | None = None,
    hidden_finance_lease_liability: float = 0.0,
    uncommenced_lease_commitments: float = 0.0,
) -> LeaseCapitalizationResult:
    """Convert operating lease commitments into debt and adjusted EBIT (supports post-ASC 842 US GAAP)."""
    for name, val in (
        ("pre_tax_cost_of_debt_pct", pre_tax_cost_of_debt_pct),
        ("stated_debt", stated_debt),
        ("stated_ebit", stated_ebit),
        ("hidden_finance_lease_liability", hidden_finance_lease_liability),
        ("uncommenced_lease_commitments", uncommenced_lease_commitments),
        ("current_lease_expense", current_lease_expense),
        ("reported_operating_lease_liability", reported_operating_lease_liability),
    ):
        if val is not None:
            _require_finite(val, name)
    if pre_tax_cost_of_debt_pct < 0.0:
        raise ValueError("pre_tax_cost_of_debt_pct must be non-negative")
    if (
        not math.isfinite(hidden_finance_lease_liability)
        or not math.isfinite(uncommenced_lease_commitments)
        or hidden_finance_lease_liability < 0.0
        or uncommenced_lease_commitments < 0.0
    ):
        raise ValueError("lease liabilities and uncommenced commitments must be non-negative")
    if reported_operating_lease_liability is not None and (
        not math.isfinite(reported_operating_lease_liability) or reported_operating_lease_liability < 0.0
    ):
        raise ValueError("reported_operating_lease_liability must be non-negative")

    expanded, spread_years = _expand_lease_commitments(annual_commitments, thereafter_commitment)
    rate = pre_tax_cost_of_debt_pct / 100.0
    discounted_pv: float | None = None
    if expanded:
        discounted_pv = sum(_pv_term(c, rate, yr) for yr, c in enumerate(expanded, start=1))
    elif not (post_asc842 and reported_operating_lease_liability is not None):
        raise ValueError("annual_commitments must not be empty")

    effective_pv = (
        float(reported_operating_lease_liability)
        if post_asc842 and reported_operating_lease_liability is not None
        else float(discounted_pv or 0.0)
    )
    imputed_interest = effective_pv * rate

    if post_asc842:
        if current_lease_expense is not None:
            lease_dep = float(current_lease_expense) - imputed_interest
        else:
            lease_dep = (effective_pv / len(expanded)) if expanded else 0.0
        op_lease_added = 0.0 if stated_debt_includes_operating_leases else effective_pv
        adjusted_debt = stated_debt + op_lease_added + hidden_finance_lease_liability
        ebit_uplift = imputed_interest
        includes_op_flag = stated_debt_includes_operating_leases
    else:
        lease_dep = effective_pv / len(expanded)
        lease_exp = expanded[0] if current_lease_expense is None else float(current_lease_expense)
        adjusted_debt = stated_debt + effective_pv + hidden_finance_lease_liability
        ebit_uplift = lease_exp - lease_dep
        includes_op_flag = False

    adjusted_ebit = stated_ebit + ebit_uplift
    uplift_pct = _safe_div(ebit_uplift, stated_ebit, scale=100.0)
    return LeaseCapitalizationResult(
        annual_commitments=tuple(_r(v) for v in expanded),
        pre_tax_cost_of_debt_pct=_r(pre_tax_cost_of_debt_pct),
        pv_leases=_r(effective_pv),
        imputed_interest=_r(imputed_interest),
        lease_depreciation=_r(lease_dep),
        stated_debt=_r(stated_debt),
        adjusted_debt=_r(adjusted_debt),
        stated_ebit=_r(stated_ebit),
        adjusted_ebit=_r(adjusted_ebit),
        post_asc842=post_asc842,
        stated_debt_includes_operating_leases=includes_op_flag,
        discounted_pv_leases=_r(discounted_pv) if discounted_pv is not None else None,
        spread_years_after=spread_years,
        hidden_finance_lease_liability=_r(hidden_finance_lease_liability),
        uncommenced_lease_commitments=_r(uncommenced_lease_commitments),
        ebit_uplift=_r(ebit_uplift),
        ebit_uplift_pct=_r(uplift_pct) if uplift_pct is not None else None,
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
    short_term_investments: float = 0.0,
    capitalized_interest: float = 0.0,
    imputed_lease_interest: float = 0.0,
) -> AccountingRatiosResult:
    """Compute profitability, efficiency, leverage, all-in coverage, and liquidity ratios."""
    total_cash = cash + short_term_investments
    net_debt = total_debt - total_cash
    invested_capital = book_equity + total_debt - total_cash
    nopat = ebit * (1.0 - tax_rate)
    ebitda = ebit + depreciation
    roe = _safe_div(net_income, book_equity, scale=100.0)
    roic_pre = _safe_div(ebit, invested_capital, scale=100.0)
    roic_after = _safe_div(nopat, invested_capital, scale=100.0)
    op_margin = _safe_div(ebit, revenue, scale=100.0)
    turnover = _safe_div(revenue, invested_capital)
    coverage = _safe_div(ebit, interest_expense)
    all_in_int = interest_expense + capitalized_interest + imputed_lease_interest
    all_in_cov = _safe_div(ebit + imputed_lease_interest, all_in_int)
    debt_ebitda = _safe_div(total_debt, ebitda)
    cur = (
        _safe_div(current_assets, current_liabilities)
        if current_assets is not None and current_liabilities is not None
        else None
    )
    quick = (
        _safe_div(total_cash + accounts_receivable, current_liabilities)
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
        net_debt=_r(net_debt),
        all_in_interest=_r(all_in_int),
        all_in_interest_coverage=_r(all_in_cov) if all_in_cov is not None else None,
    )
