"""Deterministic finance computation tool (v1 dict + v3 strict discriminated union, §7.5)."""

from __future__ import annotations

from typing import Annotated, Any, Literal

from pydantic import Field

from visuals.calculator_class1_models import (
    AccountingRatiosParams,
    BalanceSheetParams,
    CashFlowStatementParams,
    IncomeStatementParams,
    Lab11CashCheckParams,
    Lab12ScreenParams,
    Lab12StressTestParams,
    LeaseCapitalizationParams,
    RdCapitalizationParams,
    RevenueStressParams,
    SimplePnlParams,
)
from visuals.calculator_core_models import (
    CashFlowWaterfallParams,
    CleanRiskFreeRateParams,
    CostOfEquityParams,
    FcffModelParams,
    FinanceOperation,
    FutureValueParams,
    MultiplesParams,
    PresentValueParams,
    PriceBondParams,
    WaccParams,
)
from visuals.calculators import FinanceComputeResult, dispatch_finance_calculation

_UNIT_META_KEYS = frozenset({"unit_scale", "unit_label", "share_unit_label"})


class SimplePnlRequest(SimplePnlParams):
    operation: Literal["simple_pnl"] = "simple_pnl"
    unit_scale: str | None = None


class RevenueStressRequest(RevenueStressParams):
    operation: Literal["revenue_stress"] = "revenue_stress"
    unit_scale: str | None = None


class IncomeStatementRequest(IncomeStatementParams):
    operation: Literal["income_statement"] = "income_statement"
    unit_scale: str | None = None


class BalanceSheetRequest(BalanceSheetParams):
    operation: Literal["balance_sheet"] = "balance_sheet"
    unit_scale: str | None = None


class CashFlowStatementRequest(CashFlowStatementParams):
    operation: Literal["cash_flow_statement"] = "cash_flow_statement"
    unit_scale: str | None = None


class RdCapitalizationRequest(RdCapitalizationParams):
    operation: Literal["rd_capitalization"] = "rd_capitalization"
    unit_scale: str | None = None


class LeaseCapitalizationRequest(LeaseCapitalizationParams):
    operation: Literal["lease_capitalization"] = "lease_capitalization"
    unit_scale: str | None = None


class AccountingRatiosRequest(AccountingRatiosParams):
    operation: Literal["accounting_ratios"] = "accounting_ratios"
    unit_scale: str | None = None


class Lab11CashCheckRequest(Lab11CashCheckParams):
    operation: Literal["lab1_1_cash_check"] = "lab1_1_cash_check"
    unit_scale: str | None = None


class Lab12StressTestRequest(Lab12StressTestParams):
    operation: Literal["lab1_2_stress_test"] = "lab1_2_stress_test"
    unit_scale: str | None = None


class Lab12ScreenRequest(Lab12ScreenParams):
    operation: Literal["lab1_2_screen"] = "lab1_2_screen"
    unit_scale: str | None = None


class PresentValueRequest(PresentValueParams):
    operation: Literal["present_value"] = "present_value"
    unit_scale: str | None = None


class FutureValueRequest(FutureValueParams):
    operation: Literal["future_value"] = "future_value"
    unit_scale: str | None = None


class PriceBondRequest(PriceBondParams):
    operation: Literal["price_bond"] = "price_bond"
    unit_scale: str | None = None


class CleanRiskFreeRateRequest(CleanRiskFreeRateParams):
    operation: Literal["clean_risk_free_rate"] = "clean_risk_free_rate"
    unit_scale: str | None = None


class CostOfEquityRequest(CostOfEquityParams):
    operation: Literal["cost_of_equity"] = "cost_of_equity"
    unit_scale: str | None = None


class WaccRequest(WaccParams):
    operation: Literal["wacc"] = "wacc"
    unit_scale: str | None = None


class CashFlowWaterfallRequest(CashFlowWaterfallParams):
    operation: Literal["cash_flow_waterfall"] = "cash_flow_waterfall"
    unit_scale: str | None = None


class FcffValuationRequest(FcffModelParams):
    operation: Literal["fcff_valuation"] = "fcff_valuation"
    unit_scale: str | None = None


class FcffTornadoRequest(FcffModelParams):
    operation: Literal["fcff_tornado"] = "fcff_tornado"
    unit_scale: str | None = None


class MultiplesRequest(MultiplesParams):
    operation: Literal["multiples"] = "multiples"
    unit_scale: str | None = None


ComputeFinanceRequest = Annotated[
    SimplePnlRequest
    | RevenueStressRequest
    | IncomeStatementRequest
    | BalanceSheetRequest
    | CashFlowStatementRequest
    | RdCapitalizationRequest
    | LeaseCapitalizationRequest
    | AccountingRatiosRequest
    | Lab11CashCheckRequest
    | Lab12StressTestRequest
    | Lab12ScreenRequest
    | PresentValueRequest
    | FutureValueRequest
    | PriceBondRequest
    | CleanRiskFreeRateRequest
    | CostOfEquityRequest
    | WaccRequest
    | CashFlowWaterfallRequest
    | FcffValuationRequest
    | FcffTornadoRequest
    | MultiplesRequest,
    Field(discriminator="operation"),
]


def _with_unit_meta(result: dict[str, Any], params: dict[str, Any]) -> dict[str, Any]:
    scale = params.get("unit_scale") or params.get("unit_label")
    if isinstance(scale, str) and scale.strip():
        result["unit_scale"] = scale.strip()
    share_unit = params.get("share_unit_label")
    if isinstance(share_unit, str) and share_unit.strip():
        result["share_unit_label"] = share_unit.strip()
    return result


def tool_compute_finance(operation: FinanceOperation, params: dict[str, Any]) -> dict[str, Any]:
    """Execute legacy v1 deterministic finance math in Python so the LLM never invents arithmetic."""
    calc_params = {k: v for k, v in params.items() if k not in _UNIT_META_KEYS}
    unit_scale = params.get("unit_scale") or params.get("unit_label")
    scale_arg = unit_scale if isinstance(unit_scale, str) else None
    computed = dispatch_finance_calculation(operation, calc_params, unit_scale=scale_arg)
    return _with_unit_meta({"operation": computed.operation, **computed.result}, params)


def tool_compute_finance_strict(request: ComputeFinanceRequest) -> FinanceComputeResult:
    """Execute strict discriminated-union finance calculation for Tutor v3 (`strict=True`)."""
    calc_params = request.model_dump(exclude={"operation", "unit_scale"})
    return dispatch_finance_calculation(request.operation, calc_params, unit_scale=request.unit_scale)


__all__ = [
    "ComputeFinanceRequest",
    "FinanceComputeResult",
    "FinanceOperation",
    "tool_compute_finance",
    "tool_compute_finance_strict",
]
