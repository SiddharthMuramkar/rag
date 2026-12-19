"""Client-safe Pydantic models for Lab 1.1->1.2 carryover context and Lab 1.2 browser math parameters."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from core.domain import EvidencePill, LabId, TickerSymbol

LabCarryoverSource = Literal["prior_brief", "baseline_snapshot"]


class LabCarryoverContext(BaseModel):
    """Compact Lab 1.1 context carried into Lab 1.2 (learner brief digest or neutral baseline_snapshot)."""

    model_config = ConfigDict(extra="forbid")

    source: LabCarryoverSource
    source_lab_id: LabId
    ticker: TickerSymbol
    peer_ticker: TickerSymbol
    headline_call: str = Field(min_length=1)
    summary: str = Field(min_length=1)
    switched_from_ticker: TickerSymbol | None = None
    evidence_pills: list[EvidencePill] = Field(default_factory=list)
    falsifier_or_truths: str = ""


class Lab12ClientScreenParams(BaseModel):
    """Audited SEC filing inputs powering Lab 1.2's live 60 fps browser screen & stress slider."""

    model_config = ConfigDict(extra="forbid")

    revenue: float
    ebit: float
    net_income: float
    depreciation: float
    interest_expense: float
    tax_rate: float
    book_equity: float
    headline_debt: float
    cash: float
    short_term_investments: float = 0.0
    current_assets: float = 0.0
    accounts_receivable: float = 0.0
    current_liabilities: float = 0.0
    operating_lease_liability: float = 0.0
    hidden_finance_lease_liability: float = 0.0
    lease_discount_rate_pct: float = 0.0
    lease_commitments: list[float] = Field(default_factory=list)
    thereafter_lease_commitment: float = 0.0
    uncommenced_lease_commitments: float = 0.0
    capitalized_interest: float = 0.0
    operating_cash_flow: float = 0.0
    capex: float = 0.0
    stock_based_comp: float = 0.0
    rsu_tax_withholdings: float = 0.0
    rd_applicable: bool = False
    current_rd: float = 0.0
    past_rd_by_year: list[float] = Field(default_factory=list)
    default_rd_amort_life: int = 5
    variable_costs: float = 0.0
    fixed_costs: float = 0.0
