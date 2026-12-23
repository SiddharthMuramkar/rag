"""Deterministic Lab 1.2 comprehensive first-pass stock screen (leases, R&D, all-in coverage, stress)."""

import math
from collections.abc import Sequence
from dataclasses import dataclass

from core.finance.adjustments import (
    compute_accounting_ratios,
    compute_lease_capitalization,
    compute_rd_capitalization,
)
from core.finance.revenue_stress import RevenueStressResult, compute_revenue_stress


@dataclass(frozen=True)
class Lab12ScreenResult:
    roe_pct: float | None
    operating_margin_pct: float | None
    basis_a_debt: float
    basis_a_net_debt: float
    basis_a_invested_capital: float
    basis_a_roic_after_tax_pct: float | None
    basis_a_debt_to_ebitda: float | None
    basis_b_debt: float
    basis_b_net_debt: float
    basis_b_invested_capital: float
    basis_b_roic_after_tax_pct: float | None
    basis_b_capital_turnover: float | None
    basis_b_debt_to_ebitda: float | None
    roic_basis_shift_pp: float | None
    imputed_lease_interest: float
    lease_adjusted_ebit: float
    uncommenced_lease_commitments: float
    gross_interest_coverage: float | None
    all_in_interest: float
    all_in_interest_coverage: float | None
    current_ratio: float | None
    quick_ratio: float | None
    headline_fcf: float
    sbc_adjusted_fcf: float
    rsu_tax_adjusted_fcf: float
    sbc_pct_of_fcf: float | None
    rd_research_asset: float | None
    rd_net_ebit_adjustment: float | None
    rd_adjusted_ebit: float | None
    rd_adjusted_operating_margin_pct: float | None
    rd_adjusted_invested_capital: float | None
    rd_adjusted_roic_after_tax_pct: float | None
    stress_shock_pct: float | None
    stressed_revenue: float | None
    stressed_ebit: float | None
    stressed_ebit_change_pct: float | None
    stressed_operating_margin_pct: float | None
    degree_of_operating_leverage: float | None
    stressed_gross_interest_coverage: float | None
    stressed_all_in_interest_coverage: float | None
    stress_breaks_operating_profit: bool | None
    stress_breaks_all_in_coverage: bool | None


def _r(value: float, digits: int = 2) -> float:
    rounded = round(float(value), digits)
    return 0.0 if rounded == 0.0 else rounded


def _safe_div(num: float, den: float, scale: float = 1.0) -> float | None:
    if not math.isfinite(num) or not math.isfinite(den) or abs(den) < 1e-12:
        return None
    return _r((num / den) * scale, 2)


def stress_test_revenue_shock(
    revenue: float,
    variable_costs: float,
    fixed_costs: float,
    *,
    shock_pct: float = -20.0,
    interest_expense: float = 0.0,
    capitalized_interest: float = 0.0,
    imputed_lease_interest: float = 0.0,
    min_shock_pct: float = -30.0,
    max_shock_pct: float = 0.0,
) -> RevenueStressResult:
    """Run Lab 1.2 deterministic revenue-shock stress test within the audited 0% to -30% range."""
    if not math.isfinite(shock_pct) or not (min_shock_pct <= shock_pct <= max_shock_pct):
        raise ValueError(f"shock_pct must be between {min_shock_pct} and {max_shock_pct}")
    return compute_revenue_stress(
        revenue,
        variable_costs,
        fixed_costs,
        shock_pct=shock_pct,
        interest_expense=interest_expense,
        capitalized_interest=capitalized_interest,
        imputed_lease_interest=imputed_lease_interest,
    )


def compute_lab1_2_screen(
    *,
    revenue: float,
    ebit: float,
    net_income: float,
    depreciation: float,
    interest_expense: float,
    tax_rate: float,
    book_equity: float,
    headline_debt: float,
    cash: float,
    short_term_investments: float = 0.0,
    current_assets: float | None = None,
    accounts_receivable: float | None = None,
    current_liabilities: float | None = None,
    operating_lease_liability: float = 0.0,
    hidden_finance_lease_liability: float = 0.0,
    lease_discount_rate_pct: float = 0.0,
    lease_commitments: Sequence[float] = (),
    thereafter_lease_commitment: float = 0.0,
    uncommenced_lease_commitments: float = 0.0,
    capitalized_interest: float = 0.0,
    operating_cash_flow: float = 0.0,
    capex: float = 0.0,
    stock_based_comp: float = 0.0,
    rsu_tax_withholdings: float = 0.0,
    current_rd: float = 0.0,
    past_rd_by_year: Sequence[float] = (),
    rd_amort_life: int = 5,
    variable_costs: float | None = None,
    fixed_costs: float | None = None,
    shock_pct: float = -20.0,
) -> Lab12ScreenResult:
    """Compute Lab 1.2 Basis A->B lease reveal, R&D cap, all-in coverage, SBC impact, and revenue stress."""
    basis_a = compute_accounting_ratios(
        revenue=revenue,
        ebit=ebit,
        net_income=net_income,
        depreciation=depreciation,
        interest_expense=interest_expense,
        tax_rate=tax_rate,
        book_equity=book_equity,
        total_debt=headline_debt,
        cash=cash,
        short_term_investments=short_term_investments,
        current_assets=current_assets,
        accounts_receivable=accounts_receivable,
        current_liabilities=current_liabilities,
        capitalized_interest=capitalized_interest,
    )

    has_lease = bool(lease_commitments) or operating_lease_liability > 0.0 or hidden_finance_lease_liability > 0.0
    if has_lease:
        reported_op = operating_lease_liability if (operating_lease_liability > 0.0 or not lease_commitments) else None
        lease = compute_lease_capitalization(
            lease_commitments,
            pre_tax_cost_of_debt_pct=lease_discount_rate_pct,
            stated_debt=headline_debt,
            stated_ebit=ebit,
            thereafter_commitment=thereafter_lease_commitment,
            post_asc842=True,
            stated_debt_includes_operating_leases=False,
            reported_operating_lease_liability=reported_op,
            hidden_finance_lease_liability=hidden_finance_lease_liability,
            uncommenced_lease_commitments=uncommenced_lease_commitments,
        )
        basis_b_debt = lease.adjusted_debt
        imputed_lease_int = lease.imputed_interest
        lease_adj_ebit = lease.adjusted_ebit
    else:
        basis_b_debt = _r(headline_debt)
        imputed_lease_int = 0.0
        lease_adj_ebit = _r(ebit)

    basis_b = compute_accounting_ratios(
        revenue=revenue,
        ebit=ebit,
        net_income=net_income,
        depreciation=depreciation,
        interest_expense=interest_expense,
        tax_rate=tax_rate,
        book_equity=book_equity,
        total_debt=basis_b_debt,
        cash=cash,
        short_term_investments=short_term_investments,
        current_assets=current_assets,
        accounts_receivable=accounts_receivable,
        current_liabilities=current_liabilities,
        capitalized_interest=capitalized_interest,
        imputed_lease_interest=imputed_lease_int,
    )

    roic_shift = (
        _r(basis_b.roic_after_tax_pct - basis_a.roic_after_tax_pct)
        if basis_a.roic_after_tax_pct is not None and basis_b.roic_after_tax_pct is not None
        else None
    )

    rd_asset = rd_net_adj = rd_ebit = rd_margin = rd_ic = rd_roic = None
    if current_rd > 0.0 or past_rd_by_year:
        rd = compute_rd_capitalization(
            current_rd,
            past_rd_by_year,
            amort_life=rd_amort_life,
            stated_ebit=ebit,
            stated_book_equity=book_equity,
        )
        rd_asset = rd.unamortized_research_asset
        rd_net_adj = rd.net_rd_adjustment
        rd_ebit = rd.adjusted_ebit
        rd_margin = _safe_div(rd.adjusted_ebit, revenue, scale=100.0)
        adj_ic = basis_b.invested_capital + rd.unamortized_research_asset
        rd_ic = _r(adj_ic)
        rd_roic = _safe_div(rd.adjusted_ebit * (1.0 - tax_rate), adj_ic, scale=100.0)

    fcf = operating_cash_flow - capex
    sbc_pct = _safe_div(stock_based_comp, fcf, scale=100.0) if fcf > 1e-12 else None

    stress: RevenueStressResult | None = None
    if variable_costs is not None and fixed_costs is not None:
        stress = stress_test_revenue_shock(
            revenue,
            variable_costs,
            fixed_costs,
            shock_pct=shock_pct,
            interest_expense=interest_expense,
            capitalized_interest=capitalized_interest,
            imputed_lease_interest=imputed_lease_int,
        )

    return Lab12ScreenResult(
        roe_pct=basis_b.roe_pct,
        operating_margin_pct=basis_b.operating_margin_pct,
        basis_a_debt=_r(headline_debt),
        basis_a_net_debt=basis_a.net_debt,
        basis_a_invested_capital=basis_a.invested_capital,
        basis_a_roic_after_tax_pct=basis_a.roic_after_tax_pct,
        basis_a_debt_to_ebitda=basis_a.debt_to_ebitda,
        basis_b_debt=basis_b_debt,
        basis_b_net_debt=basis_b.net_debt,
        basis_b_invested_capital=basis_b.invested_capital,
        basis_b_roic_after_tax_pct=basis_b.roic_after_tax_pct,
        basis_b_capital_turnover=basis_b.capital_turnover,
        basis_b_debt_to_ebitda=basis_b.debt_to_ebitda,
        roic_basis_shift_pp=roic_shift,
        imputed_lease_interest=imputed_lease_int,
        lease_adjusted_ebit=lease_adj_ebit,
        uncommenced_lease_commitments=_r(uncommenced_lease_commitments),
        gross_interest_coverage=basis_b.interest_coverage,
        all_in_interest=basis_b.all_in_interest,
        all_in_interest_coverage=basis_b.all_in_interest_coverage,
        current_ratio=basis_b.current_ratio,
        quick_ratio=basis_b.quick_ratio,
        headline_fcf=_r(fcf),
        sbc_adjusted_fcf=_r(fcf - stock_based_comp),
        rsu_tax_adjusted_fcf=_r(fcf - rsu_tax_withholdings),
        sbc_pct_of_fcf=sbc_pct,
        rd_research_asset=rd_asset,
        rd_net_ebit_adjustment=rd_net_adj,
        rd_adjusted_ebit=rd_ebit,
        rd_adjusted_operating_margin_pct=rd_margin,
        rd_adjusted_invested_capital=rd_ic,
        rd_adjusted_roic_after_tax_pct=rd_roic,
        stress_shock_pct=stress.shock_pct if stress else None,
        stressed_revenue=stress.stressed_revenue if stress else None,
        stressed_ebit=stress.stressed_ebit if stress else None,
        stressed_ebit_change_pct=stress.ebit_change_pct if stress else None,
        stressed_operating_margin_pct=stress.stressed_operating_margin_pct if stress else None,
        degree_of_operating_leverage=stress.degree_of_operating_leverage if stress else None,
        stressed_gross_interest_coverage=stress.stressed_gross_interest_coverage if stress else None,
        stressed_all_in_interest_coverage=stress.stressed_all_in_interest_coverage if stress else None,
        stress_breaks_operating_profit=stress.breaks_operating_profit if stress else None,
        stress_breaks_all_in_coverage=stress.breaks_all_in_coverage if stress else None,
    )
