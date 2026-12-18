"""Pydantic props, typed event, and Damodaran Jan 2026 fixture for RiskFreePicker (§6.3)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from widgets.schemas._datasets import load_damodaran_market_data

TITLE = "Risk-Free Rate Picker"
TEACHES = "Deriving a clean local-currency risk-free rate by subtracting sovereign default spread from bond yields"
LEVEL = 2
INTERACTION_HINT = (
    "pick a country, adjust the government bond yield slider, or toggle subtracting the sovereign default spread"
)
CONCEPT_IDS = (
    "concept.risk_free_rate",
    "concept.default_spread",
    "concept.currency_consistency",
)

# Representative 10-year local-currency sovereign bond yields (Jan 2026 reference) paired with
# exact Moody's sovereign ratings and default spreads from content/datasets/damodaran_2026.json.
_CURATED_SOVEREIGNS: tuple[tuple[str, str, float, str], ...] = (
    (
        "United States",
        "USD",
        4.48,
        "Even U.S. Treasuries carry a small Aa1 sovereign spread (0.23%) in Jan 2026, putting clean USD Rf near 4.25%.",
    ),
    (
        "Germany",
        "EUR",
        2.55,
        "Aaa-rated Bunds carry 0.00% default spread, making the 10-year German Bund the clean Euro risk-free benchmark.",
    ),
    (
        "United Kingdom",
        "GBP",
        4.55,
        "UK 10-year Gilts include a modest Aa3 default spread (0.51%); stripping it yields the clean GBP risk-free rate.",
    ),
    (
        "Japan",
        "JPY",
        1.18,
        "Low expected Yen inflation keeps JGB yields low; subtracting Japan's A1 default spread leaves a low nominal JPY Rf.",
    ),
    (
        "India",
        "INR",
        6.85,
        "India's 10-year rupee bond yield embeds a Baa3 sovereign default spread (1.87%); subtracting it prevents double-counting default risk.",
    ),
    (
        "Mexico",
        "MXN",
        9.40,
        "High local peso yields reflect both higher expected inflation and Mexico's Baa2 sovereign default spread (1.62%).",
    ),
    (
        "Brazil",
        "BRL",
        13.20,
        "Brazilian 10-year real bonds price elevated inflation plus a Ba1 default spread (2.13%); never plug raw 13.2% into a USD DCF.",
    ),
    (
        "Turkey",
        "TRY",
        27.50,
        "Very high lira yields reflect high expected Turkish inflation plus Ba3 default risk (3.06%); cash flows must be in TRY to match.",
    ),
)


class RiskFreeCountryOption(BaseModel):
    """One sovereign market entry grounded in Damodaran Jan 2026 ratings and default spreads."""

    model_config = ConfigDict(extra="forbid")

    country: str = Field(min_length=1)
    currency: str = Field(min_length=3, max_length=3)
    moodys_rating: str = Field(min_length=1)
    govt_bond_yield_pct: float = Field(ge=0.0, le=50.0)
    default_spread_pct: float = Field(ge=0.0, le=25.0)
    reasoning: str = Field(min_length=1)


class RiskFreePickerProps(BaseModel):
    """Props contract for RiskFreePicker, single source of truth for mount validation and React rendering."""

    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1)
    explanation: str = Field(min_length=1)
    as_of: str = Field(min_length=1)
    countries: list[RiskFreeCountryOption] = Field(min_length=3)
    initial_country: str = Field(min_length=1)
    deduct_default_spread: bool = True


class RiskFreePickerSnapshot(BaseModel):
    """Deterministic risk-free rate decomposition emitted on every learner change."""

    model_config = ConfigDict(extra="forbid")

    country: str = Field(min_length=1)
    currency: str = Field(min_length=3, max_length=3)
    moodys_rating: str = Field(min_length=1)
    govt_bond_yield_pct: float
    default_spread_pct: float
    clean_risk_free_rate_pct: float
    deduct_default_spread: bool


class RiskFreePickerEvent(BaseModel):
    """Typed interaction event emitted when a learner switches country, tweaks yield, or toggles spread deduction."""

    model_config = ConfigDict(extra="forbid")

    control: Literal["country_select", "govt_bond_yield_pct", "deduct_default_spread"]
    old_value: str | float | bool
    new_value: str | float | bool
    output_snapshot: RiskFreePickerSnapshot


PROPS_MODEL = RiskFreePickerProps
EVENT_MODEL = RiskFreePickerEvent


def build_fixture() -> RiskFreePickerProps:
    """Build canonical RiskFreePicker fixture directly from Damodaran January 2026 sovereign data."""
    market = load_damodaran_market_data()
    by_name = {entry["name"]: entry for entry in market["countries"]}
    options: list[RiskFreeCountryOption] = []
    for country_name, currency, yield_pct, reasoning in _CURATED_SOVEREIGNS:
        row = by_name[country_name]
        options.append(
            RiskFreeCountryOption(
                country=country_name,
                currency=currency,
                moodys_rating=str(row["moodysRating"]),
                govt_bond_yield_pct=yield_pct,
                default_spread_pct=round(float(row["defaultSpread"]) * 100.0, 2),
                reasoning=reasoning,
            )
        )
    return RiskFreePickerProps(
        title="Clean Risk-Free Rate by Currency",
        explanation=(
            "Pick a currency and country to see why the risk-free rate differs across currencies "
            "and why sovereign default spread must be stripped from the local 10-year government bond yield."
        ),
        as_of=str(market["as_of"]),
        countries=options,
        initial_country="India",
        deduct_default_spread=True,
    )
