"""Real-World Lab library container schemas, neutral baseline snapshots, Trap Card specs, and cross-reference guards."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from core.domain import (
    ConceptId,
    EvidencePill,
    LabId,
    LabVerdict,
    SessionId,
    TickerSymbol,
    TrackId,
    TrapCard,
    TrapCardId,
)
from core.domain.labs import ClassNumber
from labs.filing_models import (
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


class BaselineSnapshot(BaseModel):
    """Deterministic neutral Lab handoff snapshot (verified computed metrics + 2 filing truths, zero opinions)."""

    model_config = ConfigDict(extra="forbid")

    lab_id: LabId
    ticker: TickerSymbol
    peer_ticker: TickerSymbol
    verdict: LabVerdict
    evidence_pills: list[EvidencePill] = Field(min_length=2, max_length=3)
    neutral_filing_truths: list[str] = Field(min_length=2, max_length=2)
    computed_metrics: dict[str, float | None] = Field(min_length=2)

    @model_validator(mode="after")
    def _validate_neutral_snapshot(self) -> BaselineSnapshot:
        if not self.verdict.is_baseline_snapshot or self.verdict.primary_call != "baseline_snapshot":
            raise ValueError("BaselineSnapshot must carry neutral primary_call='baseline_snapshot'")
        if self.verdict.secondary_call is not None:
            raise ValueError("BaselineSnapshot must not fabricate secondary_call opinions")
        for pill in self.evidence_pills:
            key = pill.computed_path.removeprefix("/computed/")
            if key not in self.computed_metrics:
                raise ValueError(f"Evidence pill path {pill.computed_path!r} missing from computed_metrics")
        return self


class FilingTrapSpec(BaseModel):
    """Server-only filing-anchored Class 1 Trap Card separating [ERR] concept errors from [OP] opinion challenges."""

    model_config = ConfigDict(extra="forbid")

    trap_id: TrapCardId
    lab_id: LabId
    ticker: TickerSymbol
    peer_ticker: TickerSymbol
    title: str = Field(min_length=1)
    concept_id: ConceptId
    remediation_session_id: SessionId
    filing_refs: list[str] = Field(min_length=1)
    deterministic_truth: str = Field(min_length=1)
    concept_error_trigger: str = Field(min_length=1)
    concept_error_prompt: str = Field(min_length=1)
    opinion_stress_trigger: str = Field(min_length=1)
    opinion_stress_prompt: str = Field(min_length=1)

    def to_concept_error_card(self) -> TrapCard:
        return TrapCard(
            trap_id=f"{self.trap_id}.err",
            lab_id=self.lab_id,
            ticker=self.ticker,
            peer_ticker=self.peer_ticker,
            concept_id=self.concept_id,
            severity="concept_error",
            trigger_condition=self.concept_error_trigger,
            challenge_prompt=self.concept_error_prompt,
            remediation_session_id=self.remediation_session_id,
        )

    def to_opinion_stress_card(self) -> TrapCard:
        return TrapCard(
            trap_id=f"{self.trap_id}.op",
            lab_id=self.lab_id,
            ticker=self.ticker,
            peer_ticker=self.peer_ticker,
            concept_id=self.concept_id,
            severity="opinion_stress",
            trigger_condition=self.opinion_stress_trigger,
            challenge_prompt=self.opinion_stress_prompt,
            remediation_session_id=self.remediation_session_id,
        )

    def to_trap_cards(self) -> tuple[TrapCard, TrapCard]:
        return (self.to_concept_error_card(), self.to_opinion_stress_card())


class LabSpecEntry(BaseModel):
    model_config = ConfigDict(extra="forbid")

    lab_id: LabId
    track_id: TrackId
    class_number: ClassNumber
    after_session_id: SessionId
    title: str = Field(min_length=1)
    summary: str = Field(min_length=1)
    is_class_gate: bool
    allowed_concept_ids: list[ConceptId] = Field(min_length=1)
    starter_macro: str = Field(default="lab_workspace", min_length=1)


class Core8CompanyEntry(BaseModel):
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
    contrast_peers: dict[LabId, TickerSymbol] = Field(min_length=2)
    baseline_snapshots: dict[LabId, BaselineSnapshot] = Field(min_length=2)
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

    @model_validator(mode="after")
    def _validate_accounting_and_metadata(self) -> Core8CompanyEntry:
        latest_bs = self.balance_sheets[-1]
        if abs(latest_bs.total_assets - (latest_bs.total_liabilities + latest_bs.book_equity)) > 1e-6:
            raise ValueError(f"{self.ticker} latest balance sheet breaks accounting identity")
        for bs in self.balance_sheets:
            if bs.book_equity <= 0.0:
                raise ValueError(f"{self.ticker} {bs.fiscal_year} must have positive book equity")
            if abs(bs.total_assets - (bs.total_liabilities + bs.book_equity)) > 1.0:
                raise ValueError(f"{self.ticker} {bs.fiscal_year} exceeds SEC rounding identity bound")
        for inc, cf in zip(self.income_statements, self.cash_flows, strict=True):
            if inc.fiscal_year != cf.fiscal_year:
                raise ValueError(f"{self.ticker} IS/CF fiscal year mismatch: {inc.fiscal_year} vs {cf.fiscal_year}")
            if abs(inc.net_income_consolidated - cf.net_income) > 1e-6:
                raise ValueError(f"{self.ticker} {inc.fiscal_year} IS/CF net income mismatch")
            if abs(cf.free_cash_flow - (cf.operating_cash_flow - cf.capex)) > 1e-3:
                raise ValueError(f"{self.ticker} {inc.fiscal_year} FCF != OCF - CapEx")
        latest_cf = self.cash_flows[-1]
        if abs(latest_cf.ending_cash_and_restricted - (latest_bs.cash + latest_bs.restricted_cash)) > 1e-6:
            raise ValueError(f"{self.ticker} CF ending cash does not equal BS cash + restricted cash")
        if self.is_starter and self.starter_order not in {1, 2, 3, 4}:
            raise ValueError(f"{self.ticker} starter_order must be 1..4")
        if not self.is_starter and (self.starter_order is not None or not (self.complexity_note or "").strip()):
            raise ValueError(f"{self.ticker} non-starter requires starter_order=None and complexity_note")
        if self.monthly_returns_60m.ticker != self.ticker:
            raise ValueError(f"{self.ticker} monthly_returns_60m ticker mismatch")
        for lab_id, snap in self.baseline_snapshots.items():
            if (
                snap.ticker != self.ticker
                or snap.lab_id != lab_id
                or snap.peer_ticker != self.contrast_peers.get(lab_id)
            ):
                raise ValueError(f"{self.ticker} baseline snapshot mismatch for {lab_id}")
        return self


class RealWorldLabLibrary(BaseModel):
    model_config = ConfigDict(extra="forbid")

    schema_version: str = Field(min_length=1)
    vintage_note: str = Field(min_length=1)
    pinecone_excluded: Literal[True] = True
    excluded_demo_tickers: list[TickerSymbol] = Field(min_length=3)
    benchmark_returns_60m: MonthlyReturnsSeries
    labs: list[LabSpecEntry] = Field(min_length=2)
    companies: list[Core8CompanyEntry] = Field(min_length=8, max_length=8)
    trap_cards: list[FilingTrapSpec] = Field(min_length=24, max_length=24)

    @model_validator(mode="after")
    def _validate_cross_references(self) -> RealWorldLabLibrary:
        by_ticker = {c.ticker: c for c in self.companies}
        if len(by_ticker) != 8:
            raise ValueError("Core-8 library must contain exactly 8 unique tickers")
        overlap = set(by_ticker) & set(self.excluded_demo_tickers)
        if overlap:
            raise ValueError(f"Core-8 library overlaps excluded Class 1 demo tickers: {sorted(overlap)}")
        starters = [c for c in self.companies if c.is_starter]
        if len(starters) != 4 or {c.starter_order for c in starters} != {1, 2, 3, 4}:
            raise ValueError("Core-8 library must feature exactly 4 starters ordered 1..4")
        labs_by_id = {lab.lab_id: lab for lab in self.labs}
        for co in self.companies:
            for lab_id, peer in co.contrast_peers.items():
                if lab_id not in labs_by_id or peer not in by_ticker or peer == co.ticker:
                    raise ValueError(f"Invalid contrast peer {peer!r} for {co.ticker} in {lab_id}")
        seen_traps: set[str] = set()
        for trap in self.trap_cards:
            if trap.trap_id in seen_traps:
                raise ValueError(f"Duplicate trap_id {trap.trap_id!r}")
            seen_traps.add(trap.trap_id)
            lab = labs_by_id.get(trap.lab_id)
            trap_co = by_ticker.get(trap.ticker)
            if lab is None or trap_co is None:
                raise ValueError(f"Trap {trap.trap_id!r} references unknown lab or ticker")
            if trap.concept_id not in lab.allowed_concept_ids:
                raise ValueError(
                    f"Trap {trap.trap_id!r} concept {trap.concept_id!r} violates syllabus firewall for {lab.lab_id}"
                )
            if trap.peer_ticker != trap_co.contrast_peers.get(trap.lab_id):
                raise ValueError(f"Trap {trap.trap_id!r} peer {trap.peer_ticker!r} disagrees with fixed contrast peer")
        return self
