"""Pydantic props, typed event, and Damodaran-grounded fixture for CostOfEquityBuilder (§6.3)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from widgets.schemas._datasets import load_damodaran_market_data

TITLE = "Cost of Equity Builder"
TEACHES = "Assembling CAPM cost of equity from risk-free rate, beta, and ERP with explicit provenance for every input"
LEVEL = 2
INTERACTION_HINT = "move the risk-free rate, beta, and equity risk premium sliders to watch required return change"
CONCEPT_IDS = (
    "concept.cost_of_equity",
    "concept.risk_free_rate",
    "concept.beta_systematic_risk",
    "concept.equity_risk_premium",
)


class CapmInputGuide(BaseModel):
    """Provenance card explaining where one CAPM input comes from and how people misuse it."""

    model_config = ConfigDict(extra="forbid")

    control: Literal["risk_free_rate_pct", "beta", "equity_risk_premium_pct"]
    label: str = Field(min_length=1)
    where_it_comes_from: str = Field(min_length=1)
    common_mistake: str = Field(min_length=1)


class CostOfEquityBuilderProps(BaseModel):
    """Props contract for CostOfEquityBuilder, single source of truth for mount validation and React rendering."""

    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1)
    explanation: str = Field(min_length=1)
    company_label: str = Field(min_length=1)
    risk_free_rate_pct: float = Field(ge=0.0, le=15.0)
    beta: float = Field(ge=0.1, le=3.0)
    equity_risk_premium_pct: float = Field(ge=1.0, le=15.0)
    guides: list[CapmInputGuide] = Field(min_length=3, max_length=3)


class CostOfEquitySnapshot(BaseModel):
    """Deterministic CAPM output emitted with every learner interaction."""

    model_config = ConfigDict(extra="forbid")

    risk_free_rate_pct: float
    beta: float
    equity_risk_premium_pct: float
    risk_premium_component_pct: float
    cost_of_equity_pct: float


class CostOfEquityBuilderEvent(BaseModel):
    """Typed event emitted when a learner adjusts Rf, beta, or ERP or opens a source guide."""

    model_config = ConfigDict(extra="forbid")

    control: Literal["risk_free_rate_pct", "beta", "equity_risk_premium_pct", "inspect_guide"]
    old_value: float | str
    new_value: float | str
    output_snapshot: CostOfEquitySnapshot


PROPS_MODEL = CostOfEquityBuilderProps
EVENT_MODEL = CostOfEquityBuilderEvent


def build_fixture() -> CostOfEquityBuilderProps:
    """Build canonical Netflix Cost of Equity fixture anchored to Damodaran Jan 2026 mature market ERP."""
    market = load_damodaran_market_data()
    mature_erp_pct = round(float(market["mature_market_erp"]) * 100.0, 2)
    return CostOfEquityBuilderProps(
        title="Build Cost of Equity (CAPM)",
        explanation=(
            "Assemble shareholders' required return by combining the risk-free baseline with systematic "
            "market risk (Beta × ERP). Click 'Where does this come from?' on any input to trace its source."
        ),
        company_label="Netflix, Inc. (NFLX) — Bottom-Up Entertainment Beta & Damodaran Jan 2026 ERP",
        risk_free_rate_pct=4.25,
        beta=1.18,
        equity_risk_premium_pct=mature_erp_pct,
        guides=[
            CapmInputGuide(
                control="risk_free_rate_pct",
                label="Risk-Free Rate (Rf)",
                where_it_comes_from=(
                    "10-year sovereign bond yield in the valuation currency minus that government's default spread "
                    "(4.48% U.S. 10-yr Treasury - 0.23% Aa1 spread = 4.25% in Jan 2026)."
                ),
                common_mistake="Mixing a local emerging-market bond yield with USD cash flows.",
            ),
            CapmInputGuide(
                control="beta",
                label="Levered Bottom-Up Beta",
                where_it_comes_from=(
                    "Start from the median unlevered beta of comparable pure-play businesses in Damodaran's "
                    "Entertainment sector, then re-lever for the firm's own Debt-to-Equity ratio."
                ),
                common_mistake=(
                    "Trusting a noisy single-company historical regression beta with a wide standard error."
                ),
            ),
            CapmInputGuide(
                control="equity_risk_premium_pct",
                label="Equity Risk Premium (ERP)",
                where_it_comes_from=(
                    "Forward-looking implied ERP backed out from current S&P 500 prices and expected cash flows "
                    "(4.23% mature-market base in Jan 2026), plus revenue-weighted country risk premium."
                ),
                common_mistake="Using a stale textbook 8% historical arithmetic average or ignoring geographic revenue mix.",
            ),
        ],
    )
