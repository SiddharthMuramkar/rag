"""Pydantic props, typed event, and real-company/practice presets for ValuationModel (§6.3)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from core.finance.sensitivity import FcffModelInputs, compute_fcff_model

TITLE = "FCFF Intrinsic Valuation Model"
TEACHES = "Building an end-to-end 5-year FCFF DCF valuation with reinvestment, terminal value, and equity bridge"
LEVEL = 3
INTERACTION_HINT = "pick a company preset or adjust growth, margin, reinvestment, WACC, and terminal sliders to see value per share update"
CONCEPT_IDS = (
    "concept.intrinsic_value_foundation",
    "concept.fcff_reinvestment",
    "concept.growth_from_reinvestment",
    "concept.terminal_value_gordon",
    "concept.operating_to_equity_bridge",
    "concept.capstone_business_valuation",
)


class ValuationCompanyPreset(BaseModel):
    """One real company or owner-operated practice preset for the interactive FCFF valuation model."""

    model_config = ConfigDict(extra="forbid")

    preset_id: str = Field(min_length=1)
    company_name: str = Field(min_length=1)
    ticker: str = Field(min_length=1)
    filing_source: str = Field(min_length=1)
    unit_label: str = Field(min_length=1)
    share_unit_label: str = Field(min_length=1)
    base_revenue: float = Field(gt=0.0)
    revenue_growth_yr1_5_pct: float = Field(ge=-10.0, le=50.0)
    target_operating_margin_pct: float = Field(ge=-10.0, le=60.0)
    tax_rate_pct: float = Field(ge=0.0, le=50.0)
    sales_to_capital_ratio: float = Field(ge=0.3, le=10.0)
    wacc_pct: float = Field(ge=2.0, le=25.0)
    terminal_growth_pct: float = Field(ge=-2.0, le=15.0)
    terminal_roic_pct: float = Field(ge=1.0, le=40.0)
    excess_cash: float = Field(ge=0.0)
    debt: float = Field(ge=0.0)
    shares_outstanding: float = Field(gt=0.0)
    current_market_price: float = Field(gt=0.0)


class ValuationModelProps(BaseModel):
    """Props contract for ValuationModel, the spreadsheet-equivalent FCFF engine (§6.3)."""

    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1)
    explanation: str = Field(min_length=1)
    currency_symbol: str = Field(default="$", min_length=1, max_length=4)
    unit_label: str = Field(min_length=1)
    share_unit_label: str = Field(default="per share", min_length=1)
    risk_free_rate_reference_pct: float = Field(default=4.25, ge=0.0, le=20.0)
    active_preset_id: str = Field(min_length=1)
    company_name: str = Field(min_length=1)
    ticker: str = Field(min_length=1)
    filing_source: str = Field(min_length=1)
    base_revenue: float = Field(gt=0.0)
    revenue_growth_yr1_5_pct: float = Field(ge=-10.0, le=50.0)
    target_operating_margin_pct: float = Field(ge=-10.0, le=60.0)
    tax_rate_pct: float = Field(ge=0.0, le=50.0)
    sales_to_capital_ratio: float = Field(ge=0.3, le=10.0)
    wacc_pct: float = Field(ge=2.0, le=25.0)
    terminal_growth_pct: float = Field(ge=-2.0, le=15.0)
    terminal_roic_pct: float = Field(ge=1.0, le=40.0)
    excess_cash: float = Field(ge=0.0)
    debt: float = Field(ge=0.0)
    shares_outstanding: float = Field(gt=0.0)
    current_market_price: float = Field(gt=0.0)
    presets: list[ValuationCompanyPreset] = Field(min_length=1)


class ValuationModelSnapshot(BaseModel):
    """Deterministic FCFF valuation summary emitted with every learner assumption edit."""

    model_config = ConfigDict(extra="forbid")

    valid_model: bool
    pv_explicit_fcff: float
    pv_terminal_value: float
    operating_value: float
    equity_value: float
    value_per_share: float
    current_market_price: float
    gap_to_price_pct: float
    terminal_share_pct: float
    valuation_status: Literal["undervalued", "fairly_valued", "overvalued", "invalid_terminal_growth"]


class ValuationModelEvent(BaseModel):
    """Typed interaction event emitted whenever a learner changes a ValuationModel assumption or preset."""

    model_config = ConfigDict(extra="forbid")

    control: Literal[
        "preset_id",
        "revenue_growth_yr1_5_pct",
        "target_operating_margin_pct",
        "tax_rate_pct",
        "sales_to_capital_ratio",
        "wacc_pct",
        "terminal_growth_pct",
        "terminal_roic_pct",
        "excess_cash",
        "debt",
    ]
    old_value: str | float
    new_value: str | float
    output_snapshot: ValuationModelSnapshot


PROPS_MODEL = ValuationModelProps
EVENT_MODEL = ValuationModelEvent


def compute_valuation_snapshot(inputs: FcffModelInputs) -> ValuationModelSnapshot:
    """Compute exact FCFF valuation snapshot via core.finance.sensitivity.compute_fcff_model."""
    detail = compute_fcff_model(inputs)
    if (
        detail.value_per_share is None
        or detail.pv_terminal_value is None
        or detail.operating_value is None
        or detail.equity_value is None
        or detail.terminal_share_pct is None
        or detail.gap_to_price_pct is None
    ):
        return ValuationModelSnapshot(
            valid_model=False,
            pv_explicit_fcff=detail.pv_explicit_fcff,
            pv_terminal_value=0.0,
            operating_value=0.0,
            equity_value=0.0,
            value_per_share=0.0,
            current_market_price=inputs.current_market_price,
            gap_to_price_pct=-100.0,
            terminal_share_pct=0.0,
            valuation_status="invalid_terminal_growth",
        )
    status = detail.valuation_status
    typed_status: Literal["undervalued", "fairly_valued", "overvalued", "invalid_terminal_growth"]
    if status == "undervalued":
        typed_status = "undervalued"
    elif status == "overvalued":
        typed_status = "overvalued"
    else:
        typed_status = "fairly_valued"
    return ValuationModelSnapshot(
        valid_model=True,
        pv_explicit_fcff=detail.pv_explicit_fcff,
        pv_terminal_value=detail.pv_terminal_value,
        operating_value=detail.operating_value,
        equity_value=detail.equity_value,
        value_per_share=detail.value_per_share,
        current_market_price=inputs.current_market_price,
        gap_to_price_pct=detail.gap_to_price_pct,
        terminal_share_pct=detail.terminal_share_pct,
        valuation_status=typed_status,
    )


def default_valuation_presets() -> list[ValuationCompanyPreset]:
    """Return verified real-filing presets (Coca-Cola, Netflix) plus a realistic owner-operated medical practice."""
    return [
        ValuationCompanyPreset(
            preset_id="coca_cola",
            company_name="The Coca-Cola Company",
            ticker="KO",
            filing_source="FY2019 Form 10-K + Damodaran Jan 2026 Market Inputs",
            unit_label="$ in millions",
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
        ),
        ValuationCompanyPreset(
            preset_id="netflix",
            company_name="Netflix, Inc.",
            ticker="NFLX",
            filing_source="FY2019 Form 10-K ($M normalized) + Damodaran Entertainment Beta",
            unit_label="$ in millions",
            share_unit_label="per share",
            base_revenue=20156.0,
            revenue_growth_yr1_5_pct=16.0,
            target_operating_margin_pct=22.0,
            tax_rate_pct=25.0,
            sales_to_capital_ratio=1.6,
            wacc_pct=8.4,
            terminal_growth_pct=3.0,
            terminal_roic_pct=18.0,
            excess_cash=5018.0,
            debt=14759.0,
            shares_outstanding=451.8,
            current_market_price=323.57,
        ),
        ValuationCompanyPreset(
            preset_id="harborview_clinic",
            company_name="Harborview Outpatient Orthopedic Clinic",
            ticker="PRIVATE",
            filing_source="Owner-Operated Practice P&L & Equipment Schedule (Outcome #7 Case)",
            unit_label="$ in thousands",
            share_unit_label="per 1% stake",
            base_revenue=4800.0,
            revenue_growth_yr1_5_pct=6.0,
            target_operating_margin_pct=24.0,
            tax_rate_pct=26.0,
            sales_to_capital_ratio=2.2,
            wacc_pct=10.8,
            terminal_growth_pct=2.5,
            terminal_roic_pct=14.0,
            excess_cash=620.0,
            debt=1450.0,
            shares_outstanding=100.0,
            current_market_price=68.0,
        ),
    ]


def build_fixture() -> ValuationModelProps:
    """Build canonical Coca-Cola end-to-end FCFF ValuationModel fixture with all 3 real-world presets."""
    presets = default_valuation_presets()
    ko = presets[0]
    return ValuationModelProps(
        title="Intrinsic Valuation Model (5-Year FCFF DCF)",
        explanation=(
            "Build a complete free-cash-flow valuation from revenue to intrinsic value per share. "
            "Hover or click any row for plain-language formulas, test what happens when terminal growth "
            "breaks economic limits, and compare intrinsic value against market price or buyout offer."
        ),
        currency_symbol="$",
        unit_label=ko.unit_label,
        share_unit_label=ko.share_unit_label,
        risk_free_rate_reference_pct=4.25,
        active_preset_id=ko.preset_id,
        company_name=ko.company_name,
        ticker=ko.ticker,
        filing_source=ko.filing_source,
        base_revenue=ko.base_revenue,
        revenue_growth_yr1_5_pct=ko.revenue_growth_yr1_5_pct,
        target_operating_margin_pct=ko.target_operating_margin_pct,
        tax_rate_pct=ko.tax_rate_pct,
        sales_to_capital_ratio=ko.sales_to_capital_ratio,
        wacc_pct=ko.wacc_pct,
        terminal_growth_pct=ko.terminal_growth_pct,
        terminal_roic_pct=ko.terminal_roic_pct,
        excess_cash=ko.excess_cash,
        debt=ko.debt,
        shares_outstanding=ko.shares_outstanding,
        current_market_price=ko.current_market_price,
        presets=presets,
    )
