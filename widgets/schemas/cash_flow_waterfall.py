"""Pydantic props, typed event, and real-filing fixture for CashFlowWaterfall (§6.3)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from core.finance.sensitivity import compute_cash_flow_waterfall

TITLE = "Cash Flow Waterfall"
TEACHES = "Stepping from revenue through operating taxes and net reinvestment down to Free Cash Flow to the Firm"
LEVEL = 2
INTERACTION_HINT = (
    "move the revenue, margin, tax, depreciation, capex, and working-capital sliders to trace profit to free cash flow"
)
CONCEPT_IDS = (
    "concept.fcff_reinvestment",
    "concept.operating_income_ebit",
    "concept.capex_and_reinvestment",
    "concept.working_capital",
)


class CashFlowWaterfallProps(BaseModel):
    """Props contract for CashFlowWaterfall, single source of truth for mount validation and React rendering."""

    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1)
    explanation: str = Field(min_length=1)
    company_label: str = Field(min_length=1)
    unit_label: str = Field(min_length=1)
    revenue: float = Field(gt=0.0, le=500000.0)
    operating_margin_pct: float = Field(ge=-10.0, le=60.0)
    tax_rate_pct: float = Field(ge=0.0, le=50.0)
    da_pct_of_revenue: float = Field(ge=0.0, le=35.0)
    capex_pct_of_revenue: float = Field(ge=0.0, le=50.0)
    wc_change_pct_of_revenue: float = Field(ge=-15.0, le=25.0)


class CashFlowWaterfallSnapshot(BaseModel):
    """Deterministic FCFF bridge returned with every learner adjustment."""

    model_config = ConfigDict(extra="forbid")

    ebit: float
    taxes_on_ebit: float
    after_tax_ebit: float
    net_reinvestment: float
    fcff: float
    fcff_margin_pct: float
    reinvestment_rate_pct: float


class CashFlowWaterfallEvent(BaseModel):
    """Typed event emitted when a learner adjusts any step in the Revenue -> FCFF waterfall."""

    model_config = ConfigDict(extra="forbid")

    control: Literal[
        "revenue",
        "operating_margin_pct",
        "tax_rate_pct",
        "da_pct_of_revenue",
        "capex_pct_of_revenue",
        "wc_change_pct_of_revenue",
    ]
    old_value: float
    new_value: float
    output_snapshot: CashFlowWaterfallSnapshot


PROPS_MODEL = CashFlowWaterfallProps
EVENT_MODEL = CashFlowWaterfallEvent


def compute_waterfall_snapshot(
    *,
    revenue: float,
    operating_margin_pct: float,
    tax_rate_pct: float,
    da_pct_of_revenue: float,
    capex_pct_of_revenue: float,
    wc_change_pct_of_revenue: float,
) -> CashFlowWaterfallSnapshot:
    """Compute exact Revenue -> FCFF bridge via core.finance.sensitivity."""
    result = compute_cash_flow_waterfall(
        revenue=revenue,
        operating_margin_pct=operating_margin_pct,
        tax_rate_pct=tax_rate_pct,
        da_pct_of_revenue=da_pct_of_revenue,
        capex_pct_of_revenue=capex_pct_of_revenue,
        wc_change_pct_of_revenue=wc_change_pct_of_revenue,
    )
    return CashFlowWaterfallSnapshot(
        ebit=result.ebit,
        taxes_on_ebit=result.taxes_on_ebit,
        after_tax_ebit=result.after_tax_ebit,
        net_reinvestment=result.net_reinvestment,
        fcff=result.fcff,
        fcff_margin_pct=result.fcff_margin_pct,
        reinvestment_rate_pct=result.reinvestment_rate_pct,
    )


def build_fixture() -> CashFlowWaterfallProps:
    """Build canonical Coca-Cola FY2019 Form 10-K FCFF waterfall fixture ($ in millions)."""
    return CashFlowWaterfallProps(
        title="From Revenue to Free Cash Flow to the Firm (FCFF)",
        explanation=(
            "Walk step by step from Coca-Cola's FY2019 revenue down to spendable pre-debt cash flow. "
            "Adjust operating margin, tax rate, CapEx, or working capital to see what consumes or frees cash."
        ),
        company_label="The Coca-Cola Company (KO) — FY2019 Form 10-K",
        unit_label="$ in millions",
        revenue=37266.0,
        operating_margin_pct=27.06,
        tax_rate_pct=25.0,
        da_pct_of_revenue=3.66,
        capex_pct_of_revenue=5.51,
        wc_change_pct_of_revenue=0.94,
    )
