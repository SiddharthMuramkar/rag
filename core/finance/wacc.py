"""Deterministic cost of equity, cost of debt, Hamada beta, and WACC calculations."""

import math
from dataclasses import dataclass


@dataclass(frozen=True)
class WaccResult:
    cost_of_equity_pct: float
    pre_tax_cost_of_debt_pct: float
    after_tax_cost_of_debt_pct: float
    equity_weight_pct: float
    debt_weight_pct: float
    wacc_pct: float


def compute_levered_beta(
    *,
    unlevered_beta: float,
    debt_to_equity_ratio: float,
    marginal_tax_rate_pct: float,
) -> float:
    """Hamada equation: Beta_L = Beta_U * (1 + (1 - tax_rate) * D/E)."""
    if unlevered_beta < 0:
        raise ValueError("unlevered_beta cannot be negative")
    if debt_to_equity_ratio < 0:
        raise ValueError("debt_to_equity_ratio cannot be negative")
    tax = marginal_tax_rate_pct / 100.0
    return round(unlevered_beta * (1.0 + (1.0 - tax) * debt_to_equity_ratio), 4)


def compute_cost_of_equity(
    *,
    risk_free_rate_pct: float,
    beta: float,
    equity_risk_premium_pct: float,
) -> float:
    """CAPM cost of equity in whole percentage points: Rf + Beta * ERP."""
    return round(risk_free_rate_pct + beta * equity_risk_premium_pct, 4)


def compute_market_value_of_debt(
    *,
    book_debt: float,
    interest_expense: float,
    pre_tax_cost_of_debt_pct: float,
    average_maturity_years: float,
) -> float:
    """Convert book debt to market value by treating total debt as a synthetic coupon bond."""
    if book_debt <= 0:
        return 0.0
    kd = pre_tax_cost_of_debt_pct / 100.0
    if kd <= 1e-6 or average_maturity_years <= 0:
        return round(book_debt, 2)
    pv_factor = (1.0 + kd) ** (-average_maturity_years)
    mv = max(0.0, interest_expense) * ((1.0 - pv_factor) / kd) + book_debt * pv_factor
    return round(mv, 2)


def compute_wacc(
    *,
    risk_free_rate_pct: float,
    beta: float,
    equity_risk_premium_pct: float,
    pre_tax_cost_of_debt_pct: float,
    tax_rate_pct: float,
    debt_weight_pct: float,
) -> WaccResult:
    """Compute CAPM cost of equity, after-tax cost of debt, and WACC (all percent units)."""
    if not (0.0 <= debt_weight_pct <= 100.0):
        raise ValueError("debt_weight_pct must be between 0 and 100")
    if not (0.0 <= tax_rate_pct <= 100.0):
        raise ValueError("tax_rate_pct must be between 0 and 100")
    ke = risk_free_rate_pct + beta * equity_risk_premium_pct
    kd_after = pre_tax_cost_of_debt_pct * (1.0 - tax_rate_pct / 100.0)
    w_d = debt_weight_pct / 100.0
    w_e = 1.0 - w_d
    wacc = w_e * ke + w_d * kd_after
    if not math.isfinite(wacc):
        raise ValueError("non-finite WACC")
    return WaccResult(
        cost_of_equity_pct=round(ke, 4),
        pre_tax_cost_of_debt_pct=round(pre_tax_cost_of_debt_pct, 4),
        after_tax_cost_of_debt_pct=round(kd_after, 4),
        equity_weight_pct=round(w_e * 100.0, 2),
        debt_weight_pct=round(w_d * 100.0, 2),
        wacc_pct=round(wacc, 4),
    )
