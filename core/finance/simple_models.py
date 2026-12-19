"""Lightweight Rung 1 deterministic calculators (simple P&L and revenue stress)."""

import math
from dataclasses import dataclass


@dataclass(frozen=True)
class SimplePnlResult:
    revenue: float
    variable_costs: float
    fixed_costs: float
    contribution_margin: float
    contribution_margin_pct: float | None
    operating_profit: float
    operating_margin_pct: float | None
    interest_expense: float
    pre_tax_profit: float
    taxes: float
    net_profit: float
    net_margin_pct: float | None
    breakeven_revenue: float | None
    margin_of_safety_pct: float | None
    degree_of_operating_leverage: float | None
    revenue_per_unit: float | None
    variable_cost_per_unit: float | None
    contribution_per_unit: float | None
    breakeven_units: float | None


@dataclass(frozen=True)
class RevenueStressResult:
    base_revenue: float
    shock_pct: float
    stressed_revenue: float
    variable_costs: float
    stressed_variable_costs: float
    fixed_costs: float
    base_ebit: float
    stressed_ebit: float
    ebit_change: float
    ebit_change_pct: float | None
    base_operating_margin_pct: float | None
    stressed_operating_margin_pct: float | None
    degree_of_operating_leverage: float | None
    interest_expense: float
    all_in_interest: float
    base_gross_interest_coverage: float | None
    stressed_gross_interest_coverage: float | None
    base_all_in_interest_coverage: float | None
    stressed_all_in_interest_coverage: float | None
    breaks_operating_profit: bool
    breaks_all_in_coverage: bool


def _r(value: float, digits: int = 2) -> float:
    rounded = round(float(value), digits)
    return 0.0 if rounded == 0.0 else rounded


def _safe_div(num: float, den: float, scale: float = 1.0, digits: int = 2) -> float | None:
    if not math.isfinite(num) or not math.isfinite(den) or abs(den) < 1e-12:
        return None
    return _r((num / den) * scale, digits)


def _require_non_negative(name: str, value: float) -> float:
    val = float(value)
    if not math.isfinite(val) or val < 0.0:
        raise ValueError(f"{name} must be finite and non-negative")
    return val


def compute_simple_pnl(
    revenue: float,
    variable_costs: float,
    fixed_costs: float,
    *,
    interest_expense: float = 0.0,
    tax_rate: float = 0.0,
    units_sold: float | None = None,
) -> SimplePnlResult:
    """Compute a plain-English Rung 1 P&L with contribution margin, breakeven, and operating leverage."""
    rev = _require_non_negative("revenue", revenue)
    var = _require_non_negative("variable_costs", variable_costs)
    fix = _require_non_negative("fixed_costs", fixed_costs)
    interest = _require_non_negative("interest_expense", interest_expense)
    if not math.isfinite(tax_rate) or not (0.0 <= tax_rate <= 1.0):
        raise ValueError("tax_rate must be between 0.0 and 1.0")
    if units_sold is not None and (not math.isfinite(units_sold) or units_sold <= 0.0):
        raise ValueError("units_sold must be positive when provided")

    cm = rev - var
    cm_ratio = (cm / rev) if rev > 1e-12 else None
    ebit = cm - fix
    pre_tax = ebit - interest
    taxes = max(0.0, pre_tax * tax_rate)
    net = pre_tax - taxes

    breakeven_rev: float | None = None
    margin_of_safety: float | None = None
    if cm_ratio is not None and cm_ratio > 1e-12:
        breakeven_rev = fix / cm_ratio
        margin_of_safety = ((rev - breakeven_rev) / rev) * 100.0

    dol = _safe_div(cm, ebit) if ebit > 1e-12 else None

    rev_unit: float | None = None
    var_unit: float | None = None
    cm_unit: float | None = None
    be_units: float | None = None
    if units_sold is not None:
        rev_unit = _r(rev / units_sold)
        var_unit = _r(var / units_sold)
        cm_per_unit = cm / units_sold
        cm_unit = _r(cm_per_unit)
        if cm_per_unit > 1e-12:
            be_units = _r(fix / cm_per_unit)

    return SimplePnlResult(
        revenue=_r(rev),
        variable_costs=_r(var),
        fixed_costs=_r(fix),
        contribution_margin=_r(cm),
        contribution_margin_pct=_safe_div(cm, rev, scale=100.0),
        operating_profit=_r(ebit),
        operating_margin_pct=_safe_div(ebit, rev, scale=100.0),
        interest_expense=_r(interest),
        pre_tax_profit=_r(pre_tax),
        taxes=_r(taxes),
        net_profit=_r(net),
        net_margin_pct=_safe_div(net, rev, scale=100.0),
        breakeven_revenue=_r(breakeven_rev) if breakeven_rev is not None else None,
        margin_of_safety_pct=_r(margin_of_safety) if margin_of_safety is not None else None,
        degree_of_operating_leverage=dol,
        revenue_per_unit=rev_unit,
        variable_cost_per_unit=var_unit,
        contribution_per_unit=cm_unit,
        breakeven_units=be_units,
    )


def compute_revenue_stress(
    revenue: float,
    variable_costs: float,
    fixed_costs: float,
    *,
    shock_pct: float = -20.0,
    interest_expense: float = 0.0,
    capitalized_interest: float = 0.0,
    imputed_lease_interest: float = 0.0,
) -> RevenueStressResult:
    """Apply a proportional revenue shock holding short-run fixed costs constant."""
    rev = _require_non_negative("revenue", revenue)
    var = _require_non_negative("variable_costs", variable_costs)
    fix = _require_non_negative("fixed_costs", fixed_costs)
    interest = _require_non_negative("interest_expense", interest_expense)
    cap_int = _require_non_negative("capitalized_interest", capitalized_interest)
    lease_int = _require_non_negative("imputed_lease_interest", imputed_lease_interest)
    if not math.isfinite(shock_pct) or not (-100.0 <= shock_pct <= 100.0):
        raise ValueError("shock_pct must be between -100.0 and 100.0")

    factor = 1.0 + shock_pct / 100.0
    stressed_rev = rev * factor
    stressed_var = var * factor
    base_ebit = rev - var - fix
    stressed_ebit = stressed_rev - stressed_var - fix
    ebit_change = stressed_ebit - base_ebit
    ebit_change_pct = _safe_div(ebit_change, abs(base_ebit), scale=100.0) if abs(base_ebit) > 1e-12 else None
    dol = _safe_div(rev - var, base_ebit) if base_ebit > 1e-12 else None

    all_in_int = interest + cap_int + lease_int
    base_gross_cov = _safe_div(base_ebit, interest)
    stressed_gross_cov = _safe_div(stressed_ebit, interest)
    base_all_in_cov = _safe_div(base_ebit + lease_int, all_in_int)
    stressed_all_in_cov = _safe_div(stressed_ebit + lease_int, all_in_int)

    return RevenueStressResult(
        base_revenue=_r(rev),
        shock_pct=_r(shock_pct),
        stressed_revenue=_r(stressed_rev),
        variable_costs=_r(var),
        stressed_variable_costs=_r(stressed_var),
        fixed_costs=_r(fix),
        base_ebit=_r(base_ebit),
        stressed_ebit=_r(stressed_ebit),
        ebit_change=_r(ebit_change),
        ebit_change_pct=ebit_change_pct,
        base_operating_margin_pct=_safe_div(base_ebit, rev, scale=100.0),
        stressed_operating_margin_pct=_safe_div(stressed_ebit, stressed_rev, scale=100.0),
        degree_of_operating_leverage=dol,
        interest_expense=_r(interest),
        all_in_interest=_r(all_in_int),
        base_gross_interest_coverage=base_gross_cov,
        stressed_gross_interest_coverage=stressed_gross_cov,
        base_all_in_interest_coverage=base_all_in_cov,
        stressed_all_in_interest_coverage=stressed_all_in_cov,
        breaks_operating_profit=stressed_ebit < 0.0,
        breaks_all_in_coverage=stressed_all_in_cov is not None and stressed_all_in_cov < 1.0,
    )
