"""Strict Pydantic input models for Rung 1, Class 1, and Real-World Lab deterministic calculators."""

from __future__ import annotations

import math
from typing import Annotated, Any

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, StrictBool


def _reject_bool_float(value: Any) -> Any:
    if isinstance(value, bool):
        raise ValueError("boolean is not valid for numeric field")
    if isinstance(value, (int, float)) and not math.isfinite(float(value)):
        raise ValueError("numeric field must be finite")
    return value


def _reject_bool_int(value: Any) -> Any:
    if isinstance(value, bool):
        raise ValueError("boolean is not valid for integer field")
    return value


FiniteFloat = Annotated[float, BeforeValidator(_reject_bool_float), Field(allow_inf_nan=False)]
NonNegFloat = Annotated[float, BeforeValidator(_reject_bool_float), Field(ge=0.0, allow_inf_nan=False)]
TaxRateFloat = Annotated[float, BeforeValidator(_reject_bool_float), Field(ge=0.0, le=1.0, allow_inf_nan=False)]
PosInt = Annotated[int, BeforeValidator(_reject_bool_int), Field(ge=1)]
AmortLifeInt = Annotated[int, BeforeValidator(_reject_bool_int), Field(ge=1, le=50)]
TvmYearsFloat = Annotated[float, BeforeValidator(_reject_bool_float), Field(ge=0.0, le=200.0, allow_inf_nan=False)]
MaturityYearsInt = Annotated[int, BeforeValidator(_reject_bool_int), Field(ge=1, le=100)]
ProjectionYearsInt = Annotated[int, BeforeValidator(_reject_bool_int), Field(ge=1, le=50)]

MAX_FINANCE_SERIES_LEN = 100


class StrictCalcParams(BaseModel):
    """Base model forbidding extra fields on all deterministic finance RPC payloads."""

    model_config = ConfigDict(extra="forbid")


class SimplePnlParams(StrictCalcParams):
    revenue: NonNegFloat
    variable_costs: NonNegFloat
    fixed_costs: NonNegFloat
    interest_expense: NonNegFloat = 0.0
    tax_rate: TaxRateFloat = 0.0
    units_sold: Annotated[float, BeforeValidator(_reject_bool_float), Field(gt=0.0, allow_inf_nan=False)] | None = None


class RevenueStressParams(StrictCalcParams):
    revenue: NonNegFloat
    variable_costs: NonNegFloat
    fixed_costs: NonNegFloat
    shock_pct: Annotated[
        float, BeforeValidator(_reject_bool_float), Field(ge=-100.0, le=100.0, allow_inf_nan=False)
    ] = -20.0
    interest_expense: NonNegFloat = 0.0
    capitalized_interest: NonNegFloat = 0.0
    imputed_lease_interest: NonNegFloat = 0.0


class IncomeStatementParams(StrictCalcParams):
    revenue: FiniteFloat
    cogs: FiniteFloat
    sga: FiniteFloat = 0.0
    depreciation: FiniteFloat = 0.0
    rd: FiniteFloat = 0.0
    interest_expense: FiniteFloat = 0.0
    non_operating_income: FiniteFloat = 0.0
    tax_rate: TaxRateFloat = 0.25


class BalanceSheetParams(StrictCalcParams):
    cash: FiniteFloat = 0.0
    short_term_investments: FiniteFloat = 0.0
    restricted_cash: FiniteFloat = 0.0
    accounts_receivable: FiniteFloat = 0.0
    inventory: FiniteFloat = 0.0
    other_current_assets: FiniteFloat = 0.0
    ppe_net: FiniteFloat = 0.0
    rou_assets: FiniteFloat = 0.0
    intangibles: FiniteFloat = 0.0
    goodwill: FiniteFloat = 0.0
    other_noncurrent_assets: FiniteFloat = 0.0
    accounts_payable: FiniteFloat = 0.0
    deferred_revenue: FiniteFloat = 0.0
    short_term_debt: FiniteFloat = 0.0
    operating_lease_current: FiniteFloat = 0.0
    other_current_liabilities: FiniteFloat = 0.0
    long_term_debt: FiniteFloat = 0.0
    operating_lease_noncurrent: FiniteFloat = 0.0
    finance_lease_liabilities: FiniteFloat = 0.0
    other_long_term_liabilities: FiniteFloat = 0.0
    mezzanine_equity: FiniteFloat = 0.0
    book_equity: FiniteFloat | None = None
    noncontrolling_interest: FiniteFloat = 0.0


class CashFlowStatementParams(StrictCalcParams):
    net_income: FiniteFloat
    depreciation: FiniteFloat = 0.0
    amortization: FiniteFloat = 0.0
    stock_based_comp: FiniteFloat = 0.0
    non_cash_gains: FiniteFloat = 0.0
    delta_ncwc: FiniteFloat = 0.0
    other_operating_cash: FiniteFloat = 0.0
    capex: FiniteFloat = 0.0
    acquisitions: FiniteFloat = 0.0
    other_investing_cash: FiniteFloat = 0.0
    debt_issued: FiniteFloat = 0.0
    debt_repaid: FiniteFloat = 0.0
    equity_issued: FiniteFloat = 0.0
    dividends: FiniteFloat = 0.0
    buybacks: FiniteFloat = 0.0
    rsu_tax_withholdings: FiniteFloat = 0.0
    other_financing_cash: FiniteFloat = 0.0
    beginning_cash_and_restricted: FiniteFloat = 0.0
    fx_effect_on_cash: FiniteFloat = 0.0


class RdCapitalizationParams(StrictCalcParams):
    current_rd: NonNegFloat
    past_rd_by_year: list[NonNegFloat] = Field(max_length=MAX_FINANCE_SERIES_LEN)
    amort_life: AmortLifeInt
    stated_ebit: FiniteFloat = 0.0
    stated_book_equity: FiniteFloat = 0.0


class LeaseCapitalizationParams(StrictCalcParams):
    annual_commitments: list[NonNegFloat] = Field(max_length=MAX_FINANCE_SERIES_LEN)
    pre_tax_cost_of_debt_pct: NonNegFloat
    stated_debt: FiniteFloat = 0.0
    stated_ebit: FiniteFloat = 0.0
    current_lease_expense: FiniteFloat | None = None
    thereafter_commitment: NonNegFloat = 0.0
    post_asc842: StrictBool = False
    stated_debt_includes_operating_leases: StrictBool = True
    reported_operating_lease_liability: NonNegFloat | None = None
    hidden_finance_lease_liability: NonNegFloat = 0.0
    uncommenced_lease_commitments: NonNegFloat = 0.0


class AccountingRatiosParams(StrictCalcParams):
    revenue: FiniteFloat
    ebit: FiniteFloat
    net_income: FiniteFloat
    depreciation: FiniteFloat
    interest_expense: FiniteFloat
    tax_rate: TaxRateFloat
    book_equity: FiniteFloat
    total_debt: FiniteFloat
    cash: FiniteFloat
    short_term_investments: FiniteFloat = 0.0
    current_assets: FiniteFloat | None = None
    accounts_receivable: FiniteFloat | None = None
    current_liabilities: FiniteFloat | None = None
    capitalized_interest: NonNegFloat = 0.0
    imputed_lease_interest: NonNegFloat = 0.0


class Lab11CashCheckParams(StrictCalcParams):
    net_income: FiniteFloat
    operating_cash_flow: FiniteFloat
    capex: NonNegFloat
    dividends: NonNegFloat = 0.0
    buybacks: NonNegFloat = 0.0
    bs_cash: NonNegFloat = 0.0
    bs_restricted_cash: NonNegFloat = 0.0
    cf_ending_cash_and_restricted: FiniteFloat | None = None
    depreciation: FiniteFloat = 0.0
    stock_based_comp: FiniteFloat = 0.0
    non_cash_gains: FiniteFloat = 0.0
    delta_ncwc: FiniteFloat = 0.0
    other_operating_cash: FiniteFloat = 0.0


class Lab12StressTestParams(StrictCalcParams):
    revenue: NonNegFloat
    variable_costs: NonNegFloat
    fixed_costs: NonNegFloat
    shock_pct: Annotated[
        float, BeforeValidator(_reject_bool_float), Field(ge=-30.0, le=0.0, allow_inf_nan=False)
    ] = -20.0
    interest_expense: NonNegFloat = 0.0
    capitalized_interest: NonNegFloat = 0.0
    imputed_lease_interest: NonNegFloat = 0.0


class Lab12ScreenParams(StrictCalcParams):
    revenue: NonNegFloat
    ebit: FiniteFloat
    net_income: FiniteFloat
    depreciation: FiniteFloat
    interest_expense: NonNegFloat
    tax_rate: TaxRateFloat
    book_equity: FiniteFloat
    headline_debt: NonNegFloat
    cash: NonNegFloat
    short_term_investments: NonNegFloat = 0.0
    current_assets: FiniteFloat | None = None
    accounts_receivable: FiniteFloat | None = None
    current_liabilities: FiniteFloat | None = None
    operating_lease_liability: NonNegFloat = 0.0
    hidden_finance_lease_liability: NonNegFloat = 0.0
    lease_discount_rate_pct: NonNegFloat = 0.0
    lease_commitments: list[NonNegFloat] = Field(default_factory=list, max_length=MAX_FINANCE_SERIES_LEN)
    thereafter_lease_commitment: NonNegFloat = 0.0
    uncommenced_lease_commitments: NonNegFloat = 0.0
    capitalized_interest: NonNegFloat = 0.0
    operating_cash_flow: FiniteFloat = 0.0
    capex: NonNegFloat = 0.0
    stock_based_comp: NonNegFloat = 0.0
    rsu_tax_withholdings: NonNegFloat = 0.0
    current_rd: NonNegFloat = 0.0
    past_rd_by_year: list[NonNegFloat] = Field(default_factory=list, max_length=MAX_FINANCE_SERIES_LEN)
    rd_amort_life: AmortLifeInt = 5
    variable_costs: NonNegFloat | None = None
    fixed_costs: NonNegFloat | None = None
    shock_pct: Annotated[
        float, BeforeValidator(_reject_bool_float), Field(ge=-30.0, le=0.0, allow_inf_nan=False)
    ] = -20.0
