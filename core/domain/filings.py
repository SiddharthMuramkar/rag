"""Pure Pydantic schemas for frozen audited SEC Form 10-K financial statements, schedules, and 60-month returns."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from core.domain.ids import TickerSymbol

CompanyArchetype = Literal[
    "mature_cash_cow",
    "rd_heavy_growth",
    "inventory_lease_heavy",
    "cyclical_transition",
]


class FilingMetadata(BaseModel):
    """Provenance metadata identifying one audited SEC Form 10-K filing."""

    model_config = ConfigDict(extra="forbid")

    cik: str = Field(pattern=r"^\d{10}$")
    company_legal_name: str = Field(min_length=1)
    fiscal_year_label: str = Field(pattern=r"^FY\d{4}$")
    fiscal_year_end: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    filing_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    accession_number: str = Field(pattern=r"^\d{10}-\d{2}-\d{6}$")
    edgar_url: str = Field(pattern=r"^https://www\.sec\.gov/Archives/edgar/data/")
    units_note: str = Field(default="USD millions", min_length=1)
    key_reports: dict[str, str] = Field(min_length=3)


class AnnualIncomeStatement(BaseModel):
    """Audited annual income statement figures for one fiscal year."""

    model_config = ConfigDict(extra="forbid")

    fiscal_year: str = Field(pattern=r"^FY\d{4}$")
    revenue: float
    cogs_or_variable_primary: float
    rd_expense: float = 0.0
    ebit: float
    interest_expense_is: float = 0.0
    gross_interest_expense: float = 0.0
    capitalized_interest: float = 0.0
    pretax_income: float
    income_tax_expense: float
    net_income_consolidated: float
    net_income_parent: float
    noncontrolling_interest_income: float = 0.0
    non_cash_investment_gains: float = 0.0
    effective_tax_rate: float
    notes: dict[str, float] = Field(default_factory=dict)


class AnnualBalanceSheet(BaseModel):
    """Audited annual balance sheet snapshot with derived debt and working-capital properties."""

    model_config = ConfigDict(extra="forbid")

    fiscal_year: str = Field(pattern=r"^FY\d{4}$")
    cash: float
    restricted_cash: float = 0.0
    short_term_investments: float = 0.0
    accounts_receivable: float
    inventories: float
    current_assets: float
    ppe_net: float
    rou_assets: float = 0.0
    goodwill_and_intangibles: float = 0.0
    total_assets: float
    accounts_payable: float
    deferred_revenue_current: float = 0.0
    short_term_debt: float = 0.0
    current_liabilities: float
    long_term_debt: float = 0.0
    operating_lease_current: float = 0.0
    operating_lease_noncurrent: float = 0.0
    finance_lease_current: float = 0.0
    finance_lease_noncurrent: float = 0.0
    finance_lease_in_headline_debt: bool = True
    total_liabilities: float
    retained_earnings: float
    noncontrolling_interest: float = 0.0
    book_equity: float
    notes: dict[str, float] = Field(default_factory=dict)

    @property
    def cash_and_st_investments(self) -> float:
        return self.cash + self.short_term_investments

    @property
    def headline_debt(self) -> float:
        return self.short_term_debt + self.long_term_debt

    @property
    def operating_lease_total(self) -> float:
        return self.operating_lease_current + self.operating_lease_noncurrent

    @property
    def finance_lease_total(self) -> float:
        return self.finance_lease_current + self.finance_lease_noncurrent

    @property
    def extra_finance_leases(self) -> float:
        return 0.0 if self.finance_lease_in_headline_debt else self.finance_lease_total

    @property
    def full_economic_debt(self) -> float:
        return self.headline_debt + self.operating_lease_total + self.extra_finance_leases

    @property
    def non_cash_working_capital(self) -> float:
        extra_fin_curr = 0.0 if self.finance_lease_in_headline_debt else self.finance_lease_current
        op_ca = self.current_assets - self.cash - self.short_term_investments
        op_cl = self.current_liabilities - self.short_term_debt - self.operating_lease_current - extra_fin_curr
        return op_ca - op_cl


class AnnualCashFlow(BaseModel):
    """Audited annual cash flow statement figures for one fiscal year."""

    model_config = ConfigDict(extra="forbid")

    fiscal_year: str = Field(pattern=r"^FY\d{4}$")
    net_income: float
    depreciation_amortization: float
    stock_based_compensation: float
    operating_cash_flow: float
    capex: float
    free_cash_flow: float
    dividends_paid: float
    buybacks: float
    rsu_tax_withholdings: float = 0.0
    ending_cash_and_restricted: float
    cash_interest_paid: float | None = None


class RdHistory(BaseModel):
    """Historical research and development spending series for capitalization adjustments."""

    model_config = ConfigDict(extra="forbid")

    applicable: bool
    default_amort_life_years: int | None = None
    alternate_amort_life_years: int | None = None
    current_rd: float = 0.0
    past_rd_oldest_to_newest: list[float] = Field(default_factory=list)
    note: str = ""


class LeaseSchedule(BaseModel):
    """Footnote operating lease commitment schedule and discount assumptions."""

    model_config = ConfigDict(extra="forbid")

    discount_rate_pct: float = Field(ge=0.0)
    weighted_avg_term_years: float = Field(ge=0.0)
    reported_operating_lease_pv: float = Field(ge=0.0)
    y1_to_y5_commitments: list[float] = Field(default_factory=list)
    thereafter_commitment: float = Field(default=0.0, ge=0.0)
    uncommenced_lease_commitments: float = Field(default=0.0, ge=0.0)
    variable_lease_cost: float = Field(default=0.0, ge=0.0)
    bs_location_note: str = Field(min_length=1)


class RevenueShockSplit(BaseModel):
    """Audited fixed versus variable cost split used for revenue stress testing."""

    model_config = ConfigDict(extra="forbid")

    variable_cost: float = Field(ge=0.0)
    fixed_cost: float = Field(ge=0.0)
    methodology_note: str = Field(min_length=1)


class MonthlyReturnsSeries(BaseModel):
    """Frozen 60-month total return series and summary risk statistics."""

    model_config = ConfigDict(extra="forbid")

    ticker: TickerSymbol
    window_start: str = Field(pattern=r"^\d{4}-\d{2}$")
    window_end: str = Field(pattern=r"^\d{4}-\d{2}$")
    months: list[str] = Field(min_length=60, max_length=60)
    returns: list[float] = Field(min_length=60, max_length=60)
    cagr_pct: float
    ann_vol_pct: float
    max_drawdown_pct: float
    beta_vs_spy: float
    corr_vs_spy: float
