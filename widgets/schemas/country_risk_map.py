"""Pydantic props, typed event, and Damodaran Jan 2026 fixture for CountryRiskMap (§6.3)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from widgets.schemas._datasets import load_damodaran_market_data

TITLE = "Country Risk & ERP Map"
TEACHES = (
    "Building total Equity Risk Premium from mature-market ERP plus country risk premium weighted by revenue exposure"
)
LEVEL = 2
INTERACTION_HINT = "pick a country and move the revenue exposure slider to inspect its country risk premium"
CONCEPT_IDS = (
    "concept.equity_risk_premium",
    "concept.country_risk_premium",
    "concept.default_spread",
)

_SELECTED_COUNTRIES: tuple[tuple[str, str], ...] = (
    ("Germany", "Europe"),
    ("United States", "North America"),
    ("United Kingdom", "Europe"),
    ("Japan", "Asia"),
    ("China", "Asia"),
    ("Mexico", "Latin America"),
    ("India", "Asia"),
    ("Brazil", "Latin America"),
    ("South Africa", "Africa"),
    ("Turkey", "Europe / MENA"),
)


class CountryRiskEntry(BaseModel):
    """One country's Damodaran January 2026 sovereign rating, CRP, total ERP, and statutory tax rate."""

    model_config = ConfigDict(extra="forbid")

    country: str = Field(min_length=1)
    region: str = Field(min_length=1)
    moodys_rating: str = Field(min_length=1)
    default_spread_pct: float = Field(ge=0.0)
    country_risk_premium_pct: float = Field(ge=0.0)
    total_erp_pct: float = Field(ge=0.0)
    corporate_tax_rate_pct: float = Field(ge=0.0, le=60.0)


class CountryRiskMapProps(BaseModel):
    """Props contract for CountryRiskMap, single source of truth for mount validation and React rendering."""

    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1)
    explanation: str = Field(min_length=1)
    as_of: str = Field(min_length=1)
    mature_market_erp_pct: float = Field(ge=1.0, le=12.0)
    countries: list[CountryRiskEntry] = Field(min_length=4)
    initial_country: str = Field(min_length=1)
    initial_revenue_exposure_pct: float = Field(default=100.0, ge=0.0, le=100.0)


class CountryRiskMapSnapshot(BaseModel):
    """Deterministic ERP buildup snapshot reflecting selected market and revenue-exposure weight."""

    model_config = ConfigDict(extra="forbid")

    country: str = Field(min_length=1)
    moodys_rating: str = Field(min_length=1)
    mature_market_erp_pct: float
    country_risk_premium_pct: float
    revenue_exposure_pct: float = Field(ge=0.0, le=100.0)
    blended_erp_pct: float


class CountryRiskMapEvent(BaseModel):
    """Typed event emitted when a learner picks a country or shifts operating revenue exposure."""

    model_config = ConfigDict(extra="forbid")

    control: Literal["country_select", "revenue_exposure_pct"]
    old_value: str | float
    new_value: str | float
    output_snapshot: CountryRiskMapSnapshot


PROPS_MODEL = CountryRiskMapProps
EVENT_MODEL = CountryRiskMapEvent


def build_fixture() -> CountryRiskMapProps:
    """Build canonical CountryRiskMap fixture directly from Damodaran January 2026 ERP dataset."""
    market = load_damodaran_market_data()
    mature_erp_pct = round(float(market["mature_market_erp"]) * 100.0, 2)
    by_name = {entry["name"]: entry for entry in market["countries"]}
    entries: list[CountryRiskEntry] = []
    for name, region in _SELECTED_COUNTRIES:
        row = by_name[name]
        entries.append(
            CountryRiskEntry(
                country=name,
                region=region,
                moodys_rating=str(row["moodysRating"]),
                default_spread_pct=round(float(row["defaultSpread"]) * 100.0, 2),
                country_risk_premium_pct=round(float(row["crp"]) * 100.0, 2),
                total_erp_pct=round(float(row["erp"]) * 100.0, 2),
                corporate_tax_rate_pct=round(float(row["corporateTaxRate"]) * 100.0, 2),
            )
        )
    return CountryRiskMapProps(
        title="Country Risk Premium & Equity Risk Premium Buildup",
        explanation=(
            "Pick a country to inspect its Moody's rating and how its Equity Risk Premium builds up from "
            "the mature-market base (4.23%). Slide revenue exposure to see why risk follows where a company operates, "
            "not where it is headquartered."
        ),
        as_of=str(market["as_of"]),
        mature_market_erp_pct=mature_erp_pct,
        countries=entries,
        initial_country="Brazil",
        initial_revenue_exposure_pct=100.0,
    )
