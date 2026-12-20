"""Unified deterministic finance calculation dispatch for Visuals and POST /api/finance/compute."""

from __future__ import annotations

import math
from collections.abc import Callable, Mapping
from dataclasses import asdict, is_dataclass
from typing import Any, cast

from pydantic import BaseModel, ConfigDict

from core.domain.visuals import DataModelEntry, VisualScalar
from core.finance import (
    FcffModelInputs,
    compute_accounting_ratios,
    compute_balance_sheet,
    compute_cash_flow_statement,
    compute_cash_flow_waterfall,
    compute_clean_risk_free_rate,
    compute_cost_of_equity,
    compute_fcff_model,
    compute_fcff_tornado,
    compute_income_statement,
    compute_lab1_1_cash_check,
    compute_lab1_2_screen,
    compute_lease_capitalization,
    compute_multiples,
    compute_rd_capitalization,
    compute_revenue_stress,
    compute_simple_pnl,
    compute_wacc,
    future_value,
    present_value,
    price_bond,
    stress_test_revenue_shock,
)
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
    FINANCE_PARAM_MODELS,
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


class FinanceComputeResult(BaseModel):
    """Typed deterministic result payload plus flattened A2UI /computed/* data-model entries."""

    model_config = ConfigDict(extra="forbid")

    operation: FinanceOperation
    result: dict[str, Any]
    computed_entries: list[DataModelEntry]
    unit_scale: str | None = None


def _is_scalar(value: Any) -> bool:
    return value is None or isinstance(value, (str, int, float, bool))


def _to_json_value(value: Any) -> Any:
    if isinstance(value, float) and not math.isfinite(value):
        raise OverflowError("Calculation produced a non-finite numeric output")
    if is_dataclass(value) and not isinstance(value, type):
        return _to_json_value(asdict(value))
    if isinstance(value, tuple):
        return [_to_json_value(v) for v in value]
    if isinstance(value, list):
        return [_to_json_value(v) for v in value]
    if isinstance(value, dict):
        return {str(k): _to_json_value(v) for k, v in value.items()}
    if isinstance(value, float) and not math.isfinite(value):
        raise ValueError("Calculation produced non-finite value")
    return value


def flatten_computed_entries(payload: Mapping[str, Any], *, prefix: str = "/computed") -> list[DataModelEntry]:
    """Flatten a deterministic calculation dict into valid RFC 6901 /computed/* DataModelEntry rows."""
    base = prefix.rstrip("/")
    entries: list[DataModelEntry] = []

    def _walk(path: str, value: Any) -> None:
        if _is_scalar(value):
            entries.append(DataModelEntry(path=path, value=cast(VisualScalar, value)))
        elif isinstance(value, (list, tuple)):
            if all(_is_scalar(item) for item in value):
                entries.append(DataModelEntry(path=path, value=cast(list[VisualScalar], list(value))))
            else:
                for idx, item in enumerate(value):
                    _walk(f"{path}/{idx}", item)
        elif isinstance(value, Mapping):
            for key, sub in value.items():
                _walk(f"{path}/{key}", sub)

    for key, val in payload.items():
        _walk(f"{base}/{key}", val)
    return entries


def _fcff_inputs(p: FcffModelParams) -> FcffModelInputs:
    return FcffModelInputs(
        base_revenue=p.base_revenue,
        revenue_growth_yr1_5_pct=p.revenue_growth_yr1_5_pct,
        target_operating_margin_pct=p.target_operating_margin_pct,
        tax_rate_pct=p.tax_rate_pct,
        sales_to_capital_ratio=p.sales_to_capital_ratio,
        wacc_pct=p.wacc_pct,
        terminal_growth_pct=p.terminal_growth_pct,
        terminal_roic_pct=p.wacc_pct if p.terminal_roic_pct is None else p.terminal_roic_pct,
        excess_cash=p.excess_cash,
        debt=p.debt,
        shares_outstanding=p.shares_outstanding,
        current_market_price=p.current_market_price,
        projection_years=p.projection_years,
    )


def _run_validated(operation: FinanceOperation, model: BaseModel) -> dict[str, Any]:
    handlers: dict[FinanceOperation, Callable[[Any], Any]] = {
        "simple_pnl": lambda p: compute_simple_pnl(
            p.revenue,
            p.variable_costs,
            p.fixed_costs,
            interest_expense=p.interest_expense,
            tax_rate=p.tax_rate,
            units_sold=p.units_sold,
        ),
        "revenue_stress": lambda p: compute_revenue_stress(
            p.revenue,
            p.variable_costs,
            p.fixed_costs,
            shock_pct=p.shock_pct,
            interest_expense=p.interest_expense,
            capitalized_interest=p.capitalized_interest,
            imputed_lease_interest=p.imputed_lease_interest,
        ),
        "income_statement": lambda p: compute_income_statement(
            p.revenue,
            p.cogs,
            sga=p.sga,
            depreciation=p.depreciation,
            rd=p.rd,
            interest_expense=p.interest_expense,
            non_operating_income=p.non_operating_income,
            tax_rate=p.tax_rate,
        ),
        "balance_sheet": lambda p: compute_balance_sheet(**p.model_dump()),
        "cash_flow_statement": lambda p: compute_cash_flow_statement(**p.model_dump()),
        "rd_capitalization": lambda p: compute_rd_capitalization(
            p.current_rd,
            p.past_rd_by_year,
            p.amort_life,
            stated_ebit=p.stated_ebit,
            stated_book_equity=p.stated_book_equity,
        ),
        "lease_capitalization": lambda p: compute_lease_capitalization(
            p.annual_commitments,
            p.pre_tax_cost_of_debt_pct,
            stated_debt=p.stated_debt,
            stated_ebit=p.stated_ebit,
            current_lease_expense=p.current_lease_expense,
            thereafter_commitment=p.thereafter_commitment,
            post_asc842=p.post_asc842,
            stated_debt_includes_operating_leases=p.stated_debt_includes_operating_leases,
            reported_operating_lease_liability=p.reported_operating_lease_liability,
            hidden_finance_lease_liability=p.hidden_finance_lease_liability,
            uncommenced_lease_commitments=p.uncommenced_lease_commitments,
        ),
        "accounting_ratios": lambda p: compute_accounting_ratios(**p.model_dump()),
        "lab1_1_cash_check": lambda p: compute_lab1_1_cash_check(**p.model_dump()),
        "lab1_2_stress_test": lambda p: stress_test_revenue_shock(
            p.revenue,
            p.variable_costs,
            p.fixed_costs,
            shock_pct=p.shock_pct,
            interest_expense=p.interest_expense,
            capitalized_interest=p.capitalized_interest,
            imputed_lease_interest=p.imputed_lease_interest,
        ),
        "lab1_2_screen": lambda p: compute_lab1_2_screen(**p.model_dump()),
        "present_value": lambda p: {
            "present_value": present_value(p.future_cash_flow, p.discount_rate_pct, p.years),
        },
        "future_value": lambda p: {
            "future_value": future_value(p.present_cash_flow, p.annual_rate_pct, p.years),
        },
        "price_bond": lambda p: price_bond(**p.model_dump()),
        "clean_risk_free_rate": lambda p: compute_clean_risk_free_rate(**p.model_dump()),
        "cost_of_equity": lambda p: {"cost_of_equity_pct": compute_cost_of_equity(**p.model_dump())},
        "wacc": lambda p: compute_wacc(**p.model_dump()),
        "cash_flow_waterfall": lambda p: compute_cash_flow_waterfall(**p.model_dump()),
        "fcff_valuation": lambda p: compute_fcff_model(_fcff_inputs(p)),
        "fcff_tornado": lambda p: compute_fcff_tornado(_fcff_inputs(p)),
        "multiples": lambda p: compute_multiples(**p.model_dump()),
    }
    raw = handlers[operation](model)
    result = _to_json_value(raw)
    assert isinstance(result, dict)
    return result


def dispatch_finance_calculation(
    operation: str,
    params: Mapping[str, Any],
    *,
    unit_scale: str | None = None,
) -> FinanceComputeResult:
    """Validate operation + params and compute authoritative deterministic finance output."""
    param_model = FINANCE_PARAM_MODELS.get(operation)
    if param_model is None:
        raise ValueError(f"Unsupported finance operation: {operation!r}")
    validated = param_model.model_validate(dict(params))
    op = cast(FinanceOperation, operation)
    result = _run_validated(op, validated)
    clean_scale = unit_scale.strip() if isinstance(unit_scale, str) and unit_scale.strip() else None
    return FinanceComputeResult(
        operation=op,
        result=result,
        computed_entries=flatten_computed_entries(result),
        unit_scale=clean_scale,
    )


__all__ = [
    "AccountingRatiosParams",
    "BalanceSheetParams",
    "CashFlowStatementParams",
    "CashFlowWaterfallParams",
    "CleanRiskFreeRateParams",
    "CostOfEquityParams",
    "FINANCE_PARAM_MODELS",
    "FcffModelParams",
    "FinanceComputeResult",
    "FinanceOperation",
    "FutureValueParams",
    "IncomeStatementParams",
    "Lab11CashCheckParams",
    "Lab12ScreenParams",
    "Lab12StressTestParams",
    "LeaseCapitalizationParams",
    "MultiplesParams",
    "PresentValueParams",
    "PriceBondParams",
    "RdCapitalizationParams",
    "RevenueStressParams",
    "SimplePnlParams",
    "WaccParams",
    "dispatch_finance_calculation",
    "flatten_computed_entries",
]
