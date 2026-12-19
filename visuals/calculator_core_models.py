"""Strict Pydantic input models for Classes 2-5 calculators and the unified FinanceOperation registry."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel

from visuals.calculator_class1_models import (
    AccountingRatiosParams,
    BalanceSheetParams,
    CashFlowStatementParams,
    FiniteFloat,
    IncomeStatementParams,
    Lab11CashCheckParams,
    Lab12ScreenParams,
    Lab12StressTestParams,
    LeaseCapitalizationParams,
    MaturityYearsInt,
    NonNegFloat,
    ProjectionYearsInt,
    RdCapitalizationParams,
    RevenueStressParams,
    SimplePnlParams,
    StrictCalcParams,
    TvmYearsFloat,
)

FinanceOperation = Literal[
    "simple_pnl",
    "revenue_stress",
    "income_statement",
    "balance_sheet",
    "cash_flow_statement",
    "rd_capitalization",
    "lease_capitalization",
    "accounting_ratios",
    "lab1_1_cash_check",
    "lab1_2_stress_test",
    "lab1_2_screen",
    "present_value",
    "future_value",
    "price_bond",
    "clean_risk_free_rate",
    "cost_of_equity",
    "wacc",
    "cash_flow_waterfall",
    "fcff_valuation",
    "fcff_tornado",
    "multiples",
]


class PresentValueParams(StrictCalcParams):
    future_cash_flow: FiniteFloat
    discount_rate_pct: FiniteFloat
    years: TvmYearsFloat


class FutureValueParams(StrictCalcParams):
    present_cash_flow: FiniteFloat
    annual_rate_pct: FiniteFloat
    years: TvmYearsFloat


class PriceBondParams(StrictCalcParams):
    face_value: NonNegFloat
    coupon_rate_pct: NonNegFloat
    maturity_years: MaturityYearsInt
    yield_pct: FiniteFloat


class CleanRiskFreeRateParams(StrictCalcParams):
    government_bond_yield_pct: FiniteFloat
    sovereign_default_spread_pct: NonNegFloat


class CostOfEquityParams(StrictCalcParams):
    risk_free_rate_pct: FiniteFloat
    beta: FiniteFloat
    equity_risk_premium_pct: FiniteFloat


class WaccParams(StrictCalcParams):
    risk_free_rate_pct: FiniteFloat
    beta: FiniteFloat
    equity_risk_premium_pct: FiniteFloat
    pre_tax_cost_of_debt_pct: NonNegFloat
    tax_rate_pct: FiniteFloat
    debt_weight_pct: FiniteFloat


class CashFlowWaterfallParams(StrictCalcParams):
    revenue: FiniteFloat
    operating_margin_pct: FiniteFloat
    tax_rate_pct: FiniteFloat
    da_pct_of_revenue: FiniteFloat
    capex_pct_of_revenue: FiniteFloat
    wc_change_pct_of_revenue: FiniteFloat


class FcffModelParams(StrictCalcParams):
    base_revenue: NonNegFloat
    revenue_growth_yr1_5_pct: FiniteFloat
    target_operating_margin_pct: FiniteFloat
    tax_rate_pct: FiniteFloat
    sales_to_capital_ratio: FiniteFloat
    wacc_pct: FiniteFloat
    terminal_growth_pct: FiniteFloat
    terminal_roic_pct: FiniteFloat | None = None
    excess_cash: FiniteFloat = 0.0
    debt: FiniteFloat = 0.0
    shares_outstanding: FiniteFloat
    current_market_price: FiniteFloat = 0.0
    projection_years: ProjectionYearsInt = 5


class MultiplesParams(StrictCalcParams):
    market_cap: FiniteFloat
    total_debt: FiniteFloat
    cash: FiniteFloat
    net_income: FiniteFloat
    ebitda: FiniteFloat
    revenue: FiniteFloat
    book_equity: FiniteFloat
    minority_interest: FiniteFloat = 0.0


FINANCE_PARAM_MODELS: dict[str, type[BaseModel]] = {
    "simple_pnl": SimplePnlParams,
    "revenue_stress": RevenueStressParams,
    "income_statement": IncomeStatementParams,
    "balance_sheet": BalanceSheetParams,
    "cash_flow_statement": CashFlowStatementParams,
    "rd_capitalization": RdCapitalizationParams,
    "lease_capitalization": LeaseCapitalizationParams,
    "accounting_ratios": AccountingRatiosParams,
    "lab1_1_cash_check": Lab11CashCheckParams,
    "lab1_2_stress_test": Lab12StressTestParams,
    "lab1_2_screen": Lab12ScreenParams,
    "present_value": PresentValueParams,
    "future_value": FutureValueParams,
    "price_bond": PriceBondParams,
    "clean_risk_free_rate": CleanRiskFreeRateParams,
    "cost_of_equity": CostOfEquityParams,
    "wacc": WaccParams,
    "cash_flow_waterfall": CashFlowWaterfallParams,
    "fcff_valuation": FcffModelParams,
    "fcff_tornado": FcffModelParams,
    "multiples": MultiplesParams,
}
