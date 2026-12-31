"""Pure Pydantic schemas for read-only Core-8 10-K snapshots, Damodaran statements, and market benchmarks."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from core.domain.filings import (
    AnnualBalanceSheet,
    AnnualCashFlow,
    AnnualIncomeStatement,
    CompanyArchetype,
    FilingMetadata,
    LeaseSchedule,
    MonthlyReturnsSeries,
    RdHistory,
    RevenueShockSplit,
)
from core.domain.ids import TickerSymbol


class Core8CompanySnapshot(BaseModel):
    """Read-only Core-8 audited financial snapshot shared outside Real-World Labs without lab trap metadata."""

    model_config = ConfigDict(extra="forbid")

    ticker: TickerSymbol
    name: str = Field(min_length=1)
    archetype: CompanyArchetype
    sector: str = Field(min_length=1)
    is_starter: bool
    starter_order: int | None = None
    complexity_note: str | None = None
    filing: FilingMetadata
    income_statements: list[AnnualIncomeStatement] = Field(min_length=3, max_length=3)
    balance_sheets: list[AnnualBalanceSheet] = Field(min_length=2, max_length=2)
    cash_flows: list[AnnualCashFlow] = Field(min_length=3, max_length=3)
    rd_history: RdHistory
    lease_schedule: LeaseSchedule
    revenue_shock_split: RevenueShockSplit
    monthly_returns_60m: MonthlyReturnsSeries

    @property
    def latest_income_statement(self) -> AnnualIncomeStatement:
        return self.income_statements[-1]

    @property
    def latest_balance_sheet(self) -> AnnualBalanceSheet:
        return self.balance_sheets[-1]

    @property
    def latest_cash_flow(self) -> AnnualCashFlow:
        return self.cash_flows[-1]


class StatementRow(BaseModel):
    """One line item inside a historical Damodaran teaching financial statement table."""

    model_config = ConfigDict(extra="forbid")

    key: str = Field(min_length=1)
    label: str = Field(min_length=1)
    values: list[float | None] = Field(min_length=1)
    role: Literal["header", "line", "subtotal", "total"] = "line"
    indent: int = 0
    plain_meaning: str = ""
    flows_to: list[str] = Field(default_factory=list)


class StatementTable(BaseModel):
    """One multi-year financial statement table for a Damodaran classroom company."""

    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1)
    label: str = Field(min_length=1)
    periods: list[str] = Field(min_length=1)
    rows: list[StatementRow] = Field(min_length=1)


class DamodaranCompanyStatements(BaseModel):
    """Audited multi-year financial statements for one Prof. Damodaran lecture company."""

    model_config = ConfigDict(extra="forbid")

    company_id: str = Field(min_length=1)
    name: str = Field(min_length=1)
    ticker: TickerSymbol
    filing_label: str = Field(min_length=1)
    unit_label: str = Field(min_length=1)
    currency: str = Field(min_length=1)
    statements: list[StatementTable] = Field(min_length=1)


class CountryBenchmark(BaseModel):
    """Country risk premium, default spread, and statutory tax benchmark from Damodaran data."""

    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1)
    moodysRating: str
    defaultSpread: float
    erp: float
    crp: float
    corporateTaxRate: float


class IndustryMetrics(BaseModel):
    """Regional industry averages for growth, margins, return on capital, beta, and cost of capital."""

    model_config = ConfigDict(extra="forbid")

    firms: int = Field(ge=0)
    revGrowth: float
    operatingMargin: float
    roic: float
    effectiveTax: float
    unleveredBeta: float
    stdDev: float
    wacc: float
    salesToCapital: float


class IndustryQuartiles(BaseModel):
    """First, second, and third quartile industry benchmarks for key operating metrics."""

    model_config = ConfigDict(extra="forbid")

    revGrowth: list[float] = Field(min_length=3, max_length=3)
    operatingMargin: list[float] = Field(min_length=3, max_length=3)
    salesToCapital: list[float] = Field(min_length=3, max_length=3)
    wacc: list[float] = Field(min_length=3, max_length=3)


class IndustryBenchmark(BaseModel):
    """Global, US, and quartile benchmarks for one Damodaran industry group."""

    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    name: str = Field(min_length=1)
    global_metrics: IndustryMetrics = Field(alias="global")
    us: IndustryMetrics
    quartiles: IndustryQuartiles


class SyntheticRatingRow(BaseModel):
    """One interest-coverage band mapping coverage ratios to synthetic credit ratings and spreads."""

    model_config = ConfigDict(extra="forbid")

    minCoverage: float
    maxCoverage: float
    rating: str = Field(min_length=1)
    spread: float


class DamodaranMarketBenchmark(BaseModel):
    """Frozen Damodaran market dataset of country risks, industry averages, and synthetic credit ratings."""

    model_config = ConfigDict(extra="forbid")

    as_of: str = Field(min_length=1)
    source: str = Field(min_length=1)
    mature_market_erp: float
    countries: list[CountryBenchmark] = Field(min_length=1)
    industries: list[IndustryBenchmark] = Field(min_length=1)
    synthetic_rating_large: list[SyntheticRatingRow] = Field(min_length=1)
    synthetic_rating_small: list[SyntheticRatingRow] = Field(min_length=1)
    credit_rating_order: list[str] = Field(min_length=1)
    credit_rating_spreads: dict[str, float] = Field(min_length=1)
