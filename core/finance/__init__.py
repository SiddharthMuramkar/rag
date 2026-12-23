"""The finance sums. A model never does one of these, and neither does a prompt."""

from core.finance.adjustments import (
    AccountingRatiosResult,
    LeaseCapitalizationResult,
    RdCapitalizationResult,
    compute_accounting_ratios,
    compute_lease_capitalization,
    compute_rd_capitalization,
)
from core.finance.lab_checks import (
    Lab11CashCheckResult,
    Lab12ScreenResult,
    compute_lab1_1_cash_check,
    compute_lab1_2_screen,
    stress_test_revenue_shock,
)
from core.finance.revenue_stress import RevenueStressResult, compute_revenue_stress
from core.finance.tvm_bonds import discount_cash_flows, price_bond
from core.finance.wacc import WaccResult, compute_cost_of_equity, compute_wacc

__all__ = [
    "AccountingRatiosResult",
    "Lab11CashCheckResult",
    "Lab12ScreenResult",
    "LeaseCapitalizationResult",
    "RdCapitalizationResult",
    "RevenueStressResult",
    "WaccResult",
    "compute_accounting_ratios",
    "compute_cost_of_equity",
    "compute_lab1_1_cash_check",
    "compute_lab1_2_screen",
    "compute_lease_capitalization",
    "compute_rd_capitalization",
    "compute_revenue_stress",
    "compute_wacc",
    "discount_cash_flows",
    "price_bond",
    "stress_test_revenue_shock",
]
