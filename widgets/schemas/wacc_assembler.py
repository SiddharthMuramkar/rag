"""Pydantic props, typed event, and Damodaran-grounded fixture for WaccAssembler (§6.3)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from core.finance.wacc import compute_wacc
from widgets.schemas._datasets import load_damodaran_market_data

TITLE = "WACC Assembler"
TEACHES = "Blending cost of equity and after-tax cost of debt by market-value weights into WACC"
LEVEL = 2
INTERACTION_HINT = "move the sliders for beta, debt cost, tax rate, and debt weight to see how WACC changes"
CONCEPT_IDS = (
    "concept.wacc",
    "concept.cost_of_equity",
    "concept.after_tax_cost_of_debt",
    "concept.capital_structure_weights",
)


class WaccAssemblerProps(BaseModel):
    """Props contract for WaccAssembler, single source of truth for interactive WACC assembly."""

    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1)
    explanation: str = Field(min_length=1)
    company_label: str = Field(min_length=1)
    risk_free_rate_pct: float = Field(ge=0.0, le=15.0)
    beta: float = Field(ge=0.1, le=3.0)
    equity_risk_premium_pct: float = Field(ge=1.0, le=15.0)
    pre_tax_cost_of_debt_pct: float = Field(ge=0.5, le=20.0)
    tax_rate_pct: float = Field(ge=0.0, le=50.0)
    debt_weight_pct: float = Field(ge=0.0, le=90.0)


class WaccAssemblerSnapshot(BaseModel):
    """Deterministic WACC breakdown returned with every learner slider adjustment."""

    model_config = ConfigDict(extra="forbid")

    cost_of_equity_pct: float
    pre_tax_cost_of_debt_pct: float
    after_tax_cost_of_debt_pct: float
    equity_weight_pct: float = Field(ge=0.0, le=100.0)
    debt_weight_pct: float = Field(ge=0.0, le=100.0)
    wacc_pct: float
    tax_shield_benefit_pct: float = Field(ge=0.0)


class WaccAssemblerEvent(BaseModel):
    """Typed control-change event emitted when a learner adjusts capital cost inputs or leverage weights."""

    model_config = ConfigDict(extra="forbid")

    control: Literal[
        "risk_free_rate_pct",
        "beta",
        "equity_risk_premium_pct",
        "pre_tax_cost_of_debt_pct",
        "tax_rate_pct",
        "debt_weight_pct",
    ]
    old_value: float
    new_value: float
    output_snapshot: WaccAssemblerSnapshot


PROPS_MODEL = WaccAssemblerProps
EVENT_MODEL = WaccAssemblerEvent


def compute_wacc_snapshot(
    *,
    risk_free_rate_pct: float,
    beta: float,
    equity_risk_premium_pct: float,
    pre_tax_cost_of_debt_pct: float,
    tax_rate_pct: float,
    debt_weight_pct: float,
) -> WaccAssemblerSnapshot:
    """Compute CAPM cost of equity, after-tax debt cost, tax shield, and WACC via core.finance.wacc."""
    result = compute_wacc(
        risk_free_rate_pct=risk_free_rate_pct,
        beta=beta,
        equity_risk_premium_pct=equity_risk_premium_pct,
        pre_tax_cost_of_debt_pct=pre_tax_cost_of_debt_pct,
        tax_rate_pct=tax_rate_pct,
        debt_weight_pct=debt_weight_pct,
    )
    tax_shield = round(result.pre_tax_cost_of_debt_pct - result.after_tax_cost_of_debt_pct, 4)
    return WaccAssemblerSnapshot(
        cost_of_equity_pct=result.cost_of_equity_pct,
        pre_tax_cost_of_debt_pct=result.pre_tax_cost_of_debt_pct,
        after_tax_cost_of_debt_pct=result.after_tax_cost_of_debt_pct,
        equity_weight_pct=result.equity_weight_pct,
        debt_weight_pct=result.debt_weight_pct,
        wacc_pct=result.wacc_pct,
        tax_shield_benefit_pct=max(0.0, tax_shield),
    )


def build_fixture() -> WaccAssemblerProps:
    """Build canonical Coca-Cola WACC fixture anchored to Damodaran January 2026 mature market ERP."""
    market = load_damodaran_market_data()
    mature_erp_pct = round(float(market["mature_market_erp"]) * 100.0, 2)
    return WaccAssemblerProps(
        title="Assembling the Weighted Average Cost of Capital",
        explanation=(
            "Blend shareholders' required return and lenders' after-tax rate by market-value weight. "
            "Watch the formula fill in live as capital structure shifts."
        ),
        company_label="The Coca-Cola Company (KO) — Damodaran Jan 2026 Market Inputs",
        risk_free_rate_pct=4.25,
        beta=0.65,
        equity_risk_premium_pct=mature_erp_pct,
        pre_tax_cost_of_debt_pct=5.1,
        tax_rate_pct=25.0,
        debt_weight_pct=18.0,
    )
