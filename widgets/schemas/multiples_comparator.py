"""Pydantic props, typed event, and real-comparable fixture for MultiplesComparator (§6.3)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from widgets.schemas._datasets import load_damodaran_market_data

TITLE = "Multiples Comparator"
TEACHES = (
    "Comparing P/E and EV/EBITDA across real peers and surfacing the companion fundamentals that expose cheap traps"
)
LEVEL = 3
INTERACTION_HINT = "switch between P/E and EV/EBITDA, pick a target company, and toggle adjusting for fundamentals"
CONCEPT_IDS = (
    "concept.pe_ratio_fundamentals",
    "concept.ev_ebitda_multiple",
    "concept.companion_variables_mismatch",
    "concept.peer_group_comparables",
    "concept.mean_vs_median",
)

MultipleMetricKey = Literal["pe", "ev_ebitda"]


class MultiplesPeerEntry(BaseModel):
    """One real comparable company with its observed multiples and companion fundamentals."""

    model_config = ConfigDict(extra="forbid")

    ticker: str = Field(min_length=1)
    name: str = Field(min_length=1)
    pe_ratio: float = Field(gt=0.0)
    ev_ebitda: float = Field(gt=0.0)
    expected_growth_pct: float = Field(ge=0.0, le=50.0)
    roic_pct: float = Field(ge=0.0, le=80.0)
    wacc_pct: float = Field(ge=3.0, le=20.0)
    payout_ratio_pct: float = Field(ge=0.0, le=100.0)
    story_note: str = Field(min_length=1)


class MultiplesComparatorProps(BaseModel):
    """Props contract for MultiplesComparator, single source of truth for mount validation and React rendering."""

    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1)
    explanation: str = Field(min_length=1)
    sector_label: str = Field(min_length=1)
    as_of: str = Field(min_length=1)
    initial_metric: MultipleMetricKey = "pe"
    initial_target_ticker: str = Field(min_length=1)
    adjust_for_fundamentals: bool = False
    target_growth_override_pct: float = Field(default=3.0, ge=0.5, le=30.0)
    target_wacc_override_pct: float = Field(default=7.2, ge=4.0, le=18.0)
    peers: list[MultiplesPeerEntry] = Field(min_length=4)


class MultiplesComparatorSnapshot(BaseModel):
    """Deterministic peer comparison summary showing raw multiple vs. companion-adjusted verdict."""

    model_config = ConfigDict(extra="forbid")

    metric: MultipleMetricKey
    target_ticker: str = Field(min_length=1)
    target_multiple: float
    peer_median_multiple: float
    peer_mean_multiple: float
    target_peg_or_ev_adj: float
    peer_median_adjusted: float
    looks_cheap_raw: bool
    looks_cheap_adjusted: bool


class MultiplesComparatorEvent(BaseModel):
    """Typed interaction event emitted when a learner switches metric, peer, or fundamental adjustments."""

    model_config = ConfigDict(extra="forbid")

    control: Literal[
        "metric_toggle",
        "target_ticker",
        "adjust_for_fundamentals",
        "target_growth_override_pct",
        "target_wacc_override_pct",
    ]
    old_value: str | float | bool
    new_value: str | float | bool
    output_snapshot: MultiplesComparatorSnapshot


PROPS_MODEL = MultiplesComparatorProps
EVENT_MODEL = MultiplesComparatorEvent


def build_fixture() -> MultiplesComparatorProps:
    """Build canonical Beverages & Packaged Consumer peer comparator anchored to Damodaran Jan 2026 benchmarks."""
    market = load_damodaran_market_data()
    as_of = str(market["as_of"])
    peers = [
        MultiplesPeerEntry(
            ticker="KHC",
            name="The Kraft Heinz Company",
            pe_ratio=12.4,
            ev_ebitda=9.1,
            expected_growth_pct=2.2,
            roic_pct=6.8,
            wacc_pct=7.4,
            payout_ratio_pct=58.0,
            story_note="Lowest headline P/E (12.4x) and EV/EBITDA (9.1x), but weak 2.2% growth and ROIC below WACC.",
        ),
        MultiplesPeerEntry(
            ticker="KDP",
            name="Keurig Dr Pepper Inc.",
            pe_ratio=18.8,
            ev_ebitda=12.9,
            expected_growth_pct=6.5,
            roic_pct=11.4,
            wacc_pct=6.8,
            payout_ratio_pct=45.0,
            story_note="Mid-tier beverage multiple paired with steady mid-single-digit volume and pricing growth.",
        ),
        MultiplesPeerEntry(
            ticker="PEP",
            name="PepsiCo, Inc.",
            pe_ratio=21.2,
            ev_ebitda=14.6,
            expected_growth_pct=6.2,
            roic_pct=16.8,
            wacc_pct=6.6,
            payout_ratio_pct=67.0,
            story_note="Strong snack-and-beverage ROIC supports a multiple near the peer group median.",
        ),
        MultiplesPeerEntry(
            ticker="KO",
            name="The Coca-Cola Company",
            pe_ratio=23.6,
            ev_ebitda=19.8,
            expected_growth_pct=5.8,
            roic_pct=19.5,
            wacc_pct=6.5,
            payout_ratio_pct=72.0,
            story_note="Asset-light concentrate model earns high ROIC and cash payout, commanding a quality premium.",
        ),
        MultiplesPeerEntry(
            ticker="MNST",
            name="Monster Beverage Corp.",
            pe_ratio=34.5,
            ev_ebitda=25.4,
            expected_growth_pct=13.5,
            roic_pct=24.2,
            wacc_pct=7.6,
            payout_ratio_pct=0.0,
            story_note="Highest headline multiple, yet faster expected growth keeps its PEG ratio below slower peers.",
        ),
    ]
    return MultiplesComparatorProps(
        title="When a 'Cheap' Multiple Stops Looking Cheap",
        explanation=(
            "Compare P/E and EV/EBITDA across five real consumer-beverage peers. Select Kraft Heinz (KHC) "
            "and toggle Adjust for Companion Variables to see how low growth and low ROIC explain its low multiple."
        ),
        sector_label="Beverages & Branded Consumer Peers (Damodaran Jan 2026 Companion Benchmark)",
        as_of=as_of,
        initial_metric="pe",
        initial_target_ticker="KHC",
        adjust_for_fundamentals=False,
        target_growth_override_pct=2.2,
        target_wacc_override_pct=7.4,
        peers=peers,
    )
