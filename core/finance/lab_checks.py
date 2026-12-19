"""Deterministic Real-World Lab verifiers for Lab 1.1 (Cash) and Lab 1.2 (re-exports screen & stress)."""

import math
from dataclasses import dataclass

from core.finance.lab_screen import (
    Lab12ScreenResult,
    compute_lab1_2_screen,
    stress_test_revenue_shock,
)

__all__ = [
    "Lab11CashCheckResult",
    "Lab12ScreenResult",
    "compute_lab1_1_cash_check",
    "compute_lab1_2_screen",
    "stress_test_revenue_shock",
]


@dataclass(frozen=True)
class Lab11CashCheckResult:
    net_income: float
    operating_cash_flow: float
    ocf_minus_ni: float
    ocf_to_ni_pct: float | None
    bridge_reconstructed_ocf: float
    ocf_bridge_gap: float
    capex: float
    headline_fcf: float
    dividends: float
    buybacks: float
    total_shareholder_payout: float
    payout_to_fcf_pct: float | None
    payout_funding_gap: float
    payout_exceeds_fcf: bool
    bs_cash_and_restricted: float
    cf_ending_cash_and_restricted: float
    cash_reconciliation_diff: float
    cash_reconciles: bool


def _r(value: float, digits: int = 2) -> float:
    rounded = round(float(value), digits)
    return 0.0 if rounded == 0.0 else rounded


def _safe_div(num: float, den: float, scale: float = 1.0) -> float | None:
    if not math.isfinite(num) or not math.isfinite(den) or abs(den) < 1e-12:
        return None
    return _r((num / den) * scale, 2)


def compute_lab1_1_cash_check(
    *,
    net_income: float,
    operating_cash_flow: float,
    capex: float,
    dividends: float = 0.0,
    buybacks: float = 0.0,
    bs_cash: float = 0.0,
    bs_restricted_cash: float = 0.0,
    cf_ending_cash_and_restricted: float | None = None,
    depreciation: float = 0.0,
    stock_based_comp: float = 0.0,
    non_cash_gains: float = 0.0,
    delta_ncwc: float = 0.0,
    other_operating_cash: float = 0.0,
) -> Lab11CashCheckResult:
    """Verify Lab 1.1 NI->OCF bridge, headline FCF, payout funding gap, and cash reconciliation."""
    for name, val in (
        ("capex", capex),
        ("dividends", dividends),
        ("buybacks", buybacks),
        ("bs_cash", bs_cash),
        ("bs_restricted_cash", bs_restricted_cash),
    ):
        if not math.isfinite(val) or val < 0.0:
            raise ValueError(f"{name} must be finite and non-negative")

    ocf_minus_ni = operating_cash_flow - net_income
    ocf_to_ni = _safe_div(operating_cash_flow, net_income, scale=100.0) if net_income > 1e-12 else None
    bridge_ocf = net_income + depreciation + stock_based_comp - non_cash_gains - delta_ncwc + other_operating_cash
    fcf = operating_cash_flow - capex
    payout = dividends + buybacks
    payout_pct = _safe_div(payout, fcf, scale=100.0) if fcf > 1e-12 else None
    funding_gap = payout - fcf
    bs_total_cash = bs_cash + bs_restricted_cash
    cf_ending = bs_total_cash if cf_ending_cash_and_restricted is None else float(cf_ending_cash_and_restricted)
    recon_diff = bs_total_cash - cf_ending

    return Lab11CashCheckResult(
        net_income=_r(net_income),
        operating_cash_flow=_r(operating_cash_flow),
        ocf_minus_ni=_r(ocf_minus_ni),
        ocf_to_ni_pct=ocf_to_ni,
        bridge_reconstructed_ocf=_r(bridge_ocf),
        ocf_bridge_gap=_r(operating_cash_flow - bridge_ocf),
        capex=_r(capex),
        headline_fcf=_r(fcf),
        dividends=_r(dividends),
        buybacks=_r(buybacks),
        total_shareholder_payout=_r(payout),
        payout_to_fcf_pct=payout_pct,
        payout_funding_gap=_r(funding_gap),
        payout_exceeds_fcf=payout > fcf + 1e-9,
        bs_cash_and_restricted=_r(bs_total_cash),
        cf_ending_cash_and_restricted=_r(cf_ending),
        cash_reconciliation_diff=_r(recon_diff),
        cash_reconciles=abs(recon_diff) <= 1.0,
    )
