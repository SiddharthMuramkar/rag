"""Pydantic props, typed event, and real-benchmark fixture for BondBuilder (§6.3)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from core.finance.tvm_bonds import price_bond

TITLE = "Bond Builder"
TEACHES = "What a bond is, how coupons and principal produce its price, and why prices move inversely to yields"
LEVEL = 2
INTERACTION_HINT = "move the yield, coupon, maturity, and face-value sliders to see bond price react"
CONCEPT_IDS = (
    "concept.bond_basics",
    "concept.bond_price_yield_inverse",
)


class BondBuilderProps(BaseModel):
    """Props contract for BondBuilder, single source of truth for interactive bond pricing."""

    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1)
    explanation: str = Field(min_length=1)
    issuer_label: str = Field(min_length=1)
    currency_symbol: str = Field(default="$", min_length=1, max_length=4)
    face_value: float = Field(ge=100.0, le=1_000_000.0)
    coupon_rate_pct: float = Field(ge=0.0, le=20.0)
    maturity_years: int = Field(ge=1, le=30)
    yield_pct: float = Field(ge=0.0, le=20.0)


class BondBuilderSnapshot(BaseModel):
    """Deterministic bond price and rate-shock sensitivity snapshot."""

    model_config = ConfigDict(extra="forbid")

    face_value: float = Field(gt=0.0)
    coupon_rate_pct: float = Field(ge=0.0, le=20.0)
    maturity_years: int = Field(ge=1, le=30)
    yield_pct: float = Field(ge=0.0, le=20.0)
    annual_coupon: float = Field(ge=0.0)
    price: float = Field(gt=0.0)
    price_as_pct_of_par: float = Field(gt=0.0)
    pricing_status: Literal["discount", "par", "premium"]
    price_if_yield_up_1pct: float = Field(gt=0.0)


class BondBuilderEvent(BaseModel):
    """Typed control-change event emitted when a learner edits bond terms or market yield."""

    model_config = ConfigDict(extra="forbid")

    control: Literal["face_value", "coupon_rate_pct", "maturity_years", "yield_pct"]
    old_value: float
    new_value: float
    output_snapshot: BondBuilderSnapshot


PROPS_MODEL = BondBuilderProps
EVENT_MODEL = BondBuilderEvent


def compute_bond_snapshot(
    *,
    face_value: float,
    coupon_rate_pct: float,
    maturity_years: int,
    yield_pct: float,
) -> BondBuilderSnapshot:
    """Compute exact bond valuation and +1% yield shock via core.finance.tvm_bonds."""
    priced = price_bond(
        face_value=face_value,
        coupon_rate_pct=coupon_rate_pct,
        maturity_years=maturity_years,
        yield_pct=yield_pct,
    )
    shocked = price_bond(
        face_value=face_value,
        coupon_rate_pct=coupon_rate_pct,
        maturity_years=maturity_years,
        yield_pct=yield_pct + 1.0,
    )
    status: Literal["discount", "par", "premium"]
    if abs(priced.price - face_value) < 0.5:
        status = "par"
    elif priced.price > face_value:
        status = "premium"
    else:
        status = "discount"

    return BondBuilderSnapshot(
        face_value=priced.face_value,
        coupon_rate_pct=priced.coupon_rate_pct,
        maturity_years=priced.maturity_years,
        yield_pct=priced.yield_pct,
        annual_coupon=priced.annual_coupon,
        price=priced.price,
        price_as_pct_of_par=priced.price_as_pct_of_par,
        pricing_status=status,
        price_if_yield_up_1pct=shocked.price,
    )


def build_fixture() -> BondBuilderProps:
    """Build canonical U.S. Treasury 10-Year benchmark bond fixture."""
    return BondBuilderProps(
        title="How a Bond Prices Its Cash Flows",
        explanation=(
            "Set the coupon rate, maturity, and market yield to inspect every promised payment "
            "and see why rising market interest rates push existing bond prices down."
        ),
        issuer_label="U.S. Treasury 10-Year Note Benchmark ($1,000 Face Value)",
        currency_symbol="$",
        face_value=1000.0,
        coupon_rate_pct=4.5,
        maturity_years=10,
        yield_pct=4.25,
    )
