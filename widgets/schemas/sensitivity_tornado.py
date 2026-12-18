"""Pydantic props, typed event, and real-company fixture for SensitivityTornado (§6.3)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from core.finance.sensitivity import DEFAULT_TORNADO_DRIVERS, FcffModelInputs, compute_fcff_tornado

TITLE = "Sensitivity Tornado"
TEACHES = "Ranking valuation assumptions by dollar swing so judgment focuses on the 2-3 inputs that matter most"
LEVEL = 3
INTERACTION_HINT = "click a driver bar or move the shock scale slider to compare which assumption moves value most"
CONCEPT_IDS = (
    "concept.sensitivity_and_value_drivers",
    "concept.intrinsic_value_foundation",
    "concept.capstone_business_valuation",
)

TornadoDriverKey = Literal[
    "wacc_pct",
    "target_operating_margin_pct",
    "revenue_growth_yr1_5_pct",
    "terminal_growth_pct",
    "sales_to_capital_ratio",
    "tax_rate_pct",
]


class SensitivityTornadoProps(BaseModel):
    """Props contract for SensitivityTornado, single source of truth for mount validation and React rendering."""

    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1)
    explanation: str = Field(min_length=1)
    company_label: str = Field(min_length=1)
    currency_symbol: str = Field(default="$", min_length=1, max_length=4)
    share_unit_label: str = Field(default="per share", min_length=1)
    base_revenue: float = Field(gt=0.0)
    revenue_growth_yr1_5_pct: float = Field(ge=-10.0, le=50.0)
    target_operating_margin_pct: float = Field(ge=-10.0, le=60.0)
    tax_rate_pct: float = Field(ge=0.0, le=50.0)
    sales_to_capital_ratio: float = Field(ge=0.3, le=10.0)
    wacc_pct: float = Field(ge=2.0, le=25.0)
    terminal_growth_pct: float = Field(ge=-2.0, le=10.0)
    terminal_roic_pct: float = Field(ge=1.0, le=40.0)
    excess_cash: float = Field(ge=0.0)
    debt: float = Field(ge=0.0)
    shares_outstanding: float = Field(gt=0.0)
    current_market_price: float = Field(gt=0.0)
    shock_scale: float = Field(default=1.0, ge=0.25, le=2.5)
    selected_driver: TornadoDriverKey = "wacc_pct"


class SensitivityTornadoSnapshot(BaseModel):
    """Deterministic top-driver ranking and selected-driver swing returned on every user interaction."""

    model_config = ConfigDict(extra="forbid")

    base_value_per_share: float
    top_driver_key: str
    top_driver_label: str
    top_driver_swing_dollars: float
    selected_driver_key: TornadoDriverKey
    selected_low_value: float
    selected_high_value: float
    shock_scale: float


class SensitivityTornadoEvent(BaseModel):
    """Typed interaction event emitted when a learner inspects a value driver or scales uncertainty shocks."""

    model_config = ConfigDict(extra="forbid")

    control: Literal["select_driver", "shock_scale", "what_if_delta"]
    old_value: str | float
    new_value: str | float
    output_snapshot: SensitivityTornadoSnapshot


PROPS_MODEL = SensitivityTornadoProps
EVENT_MODEL = SensitivityTornadoEvent


def compute_tornado_snapshot(props: SensitivityTornadoProps) -> SensitivityTornadoSnapshot:
    """Compute exact ranked tornado sensitivity snapshot via core.finance.sensitivity."""
    inputs = FcffModelInputs(
        base_revenue=props.base_revenue,
        revenue_growth_yr1_5_pct=props.revenue_growth_yr1_5_pct,
        target_operating_margin_pct=props.target_operating_margin_pct,
        tax_rate_pct=props.tax_rate_pct,
        sales_to_capital_ratio=props.sales_to_capital_ratio,
        wacc_pct=props.wacc_pct,
        terminal_growth_pct=props.terminal_growth_pct,
        terminal_roic_pct=props.terminal_roic_pct,
        excess_cash=props.excess_cash,
        debt=props.debt,
        shares_outstanding=props.shares_outstanding,
        current_market_price=props.current_market_price,
    )
    overrides = {key: round(delta * props.shock_scale, 4) for key, _, _, delta in DEFAULT_TORNADO_DRIVERS}
    result = compute_fcff_tornado(inputs, shock_overrides=overrides)
    top = result.bars[0]
    selected = next((b for b in result.bars if b.driver_key == props.selected_driver), top)
    return SensitivityTornadoSnapshot(
        base_value_per_share=result.base_value_per_share or 0.0,
        top_driver_key=top.driver_key,
        top_driver_label=top.label,
        top_driver_swing_dollars=top.swing_dollars,
        selected_driver_key=props.selected_driver,
        selected_low_value=selected.low_value_per_share or 0.0,
        selected_high_value=selected.high_value_per_share or 0.0,
        shock_scale=props.shock_scale,
    )


def build_fixture() -> SensitivityTornadoProps:
    """Build canonical Coca-Cola SensitivityTornado fixture synchronized with ValuationModel."""
    return SensitivityTornadoProps(
        title="What Actually Drives Intrinsic Value?",
        explanation=(
            "Inputs are ranked from widest to narrowest dollar impact on Coca-Cola's value per share. "
            "Select any driver and scale the uncertainty band to see which three assumptions you must defend."
        ),
        company_label="The Coca-Cola Company (KO) — 5-Year FCFF Sensitivity",
        currency_symbol="$",
        share_unit_label="per share",
        base_revenue=37266.0,
        revenue_growth_yr1_5_pct=4.5,
        target_operating_margin_pct=27.5,
        tax_rate_pct=25.0,
        sales_to_capital_ratio=1.8,
        wacc_pct=6.5,
        terminal_growth_pct=2.5,
        terminal_roic_pct=15.0,
        excess_cash=11175.0,
        debt=42763.0,
        shares_outstanding=4314.0,
        current_market_price=55.35,
        shock_scale=1.0,
        selected_driver="wacc_pct",
    )
