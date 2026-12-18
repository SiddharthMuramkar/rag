"""Pydantic props, typed event, and real-scenario fixture for TimeValueLine (§6.3)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from core.finance.tvm_bonds import discount_cash_flows

TITLE = "Time Value Line"
TEACHES = "Discounting future cash flows across rates and time horizons"
LEVEL = 1
INTERACTION_HINT = "move the discount rate, years, and annual cash flow sliders to watch present value update"
CONCEPT_IDS = (
    "concept.time_value_of_money",
    "concept.discounting_compounding",
)


class TimeValueLineProps(BaseModel):
    """Props contract for TimeValueLine, single source of truth for discounting timeline widgets."""

    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1)
    explanation: str = Field(min_length=1)
    scenario_label: str = Field(min_length=1)
    currency_symbol: str = Field(default="$", min_length=1, max_length=4)
    unit_label: str = Field(default="USD", min_length=1)
    annual_cash_flow: float = Field(gt=0.0, le=100_000_000.0)
    discount_rate_pct: float = Field(ge=0.0, le=30.0)
    horizon_years: int = Field(ge=1, le=20)
    min_rate_pct: float = Field(default=0.0, ge=0.0, le=20.0)
    max_rate_pct: float = Field(default=20.0, ge=1.0, le=35.0)
    min_horizon_years: int = Field(default=1, ge=1, le=10)
    max_horizon_years: int = Field(default=15, ge=2, le=30)


class TimeValueLineSnapshot(BaseModel):
    """Deterministic present-value summary computed from the active timeline controls."""

    model_config = ConfigDict(extra="forbid")

    discount_rate_pct: float = Field(ge=0.0, le=35.0)
    horizon_years: int = Field(ge=1, le=30)
    annual_cash_flow: float = Field(gt=0.0)
    nominal_total: float = Field(gt=0.0)
    present_value_total: float = Field(ge=0.0)
    discount_loss_pct: float = Field(ge=0.0, le=100.0)
    final_year_pv: float = Field(ge=0.0)


class TimeValueLineEvent(BaseModel):
    """Typed control-change event emitted when a learner drags discount rate, horizon, or cash flow."""

    model_config = ConfigDict(extra="forbid")

    control: Literal["discount_rate_pct", "horizon_years", "annual_cash_flow"]
    old_value: float
    new_value: float
    output_snapshot: TimeValueLineSnapshot


PROPS_MODEL = TimeValueLineProps
EVENT_MODEL = TimeValueLineEvent


def compute_tvm_snapshot(
    *,
    annual_cash_flow: float,
    discount_rate_pct: float,
    horizon_years: int,
) -> TimeValueLineSnapshot:
    """Compute exact discounting metrics via core.finance.tvm_bonds (never model math)."""
    cash_flows = [annual_cash_flow] * horizon_years
    pv_total, rows = discount_cash_flows(cash_flows, discount_rate_pct)
    nominal_total = round(annual_cash_flow * horizon_years, 2)
    loss_pct = round(((nominal_total - pv_total) / nominal_total) * 100.0, 2) if nominal_total > 0 else 0.0
    return TimeValueLineSnapshot(
        discount_rate_pct=round(discount_rate_pct, 2),
        horizon_years=horizon_years,
        annual_cash_flow=round(annual_cash_flow, 2),
        nominal_total=nominal_total,
        present_value_total=pv_total,
        discount_loss_pct=max(0.0, loss_pct),
        final_year_pv=rows[-1].present_value,
    )


def build_fixture() -> TimeValueLineProps:
    """Build canonical real-world clinic equipment cash flow fixture."""
    return TimeValueLineProps(
        title="Why Future Cash Is Worth Less Today",
        explanation=(
            "Drag the discount rate and time horizon to watch each year's expected cash flow shrink back "
            "to today's dollars — and see the cost of ignoring discounting."
        ),
        scenario_label="Outpatient Practice Diagnostic Equipment (Expected Annual Cash Flows)",
        currency_symbol="$",
        unit_label="USD",
        annual_cash_flow=120000.0,
        discount_rate_pct=8.5,
        horizon_years=10,
        min_rate_pct=0.0,
        max_rate_pct=20.0,
        min_horizon_years=1,
        max_horizon_years=15,
    )
