"""Pure cached loader and lookup helpers for the frozen Core-8 SEC Form 10-K Real-World Lab library."""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

from core.domain import LabDefinition, LabId, TickerSymbol, TrapCard
from core.finance.lab_checks import (
    Lab11CashCheckResult,
    Lab12ScreenResult,
    compute_lab1_1_cash_check,
    compute_lab1_2_screen,
)
from labs.library_models import (
    BaselineSnapshot,
    Core8CompanyEntry,
    FilingTrapSpec,
    RealWorldLabLibrary,
)

DEFAULT_LAB_LIBRARY_PATH: Path = (
    Path(__file__).resolve().parents[1] / "content" / "datasets" / "real_world_lab_library.json"
)


@lru_cache(maxsize=4)
def load_real_world_lab_library(path: Path = DEFAULT_LAB_LIBRARY_PATH) -> RealWorldLabLibrary:
    """Load and strictly validate the frozen Core-8 SEC Form 10-K library (never indexed in Pinecone)."""
    raw = json.loads(path.read_text(encoding="utf-8"))
    return RealWorldLabLibrary.model_validate(raw)


def list_starter_companies(path: Path = DEFAULT_LAB_LIBRARY_PATH) -> list[Core8CompanyEntry]:
    """Return the 4 featured beginner starter Anchor Companies sorted by starter_order (1..4)."""
    library = load_real_world_lab_library(path)
    starters = [company for company in library.companies if company.is_starter]
    return sorted(starters, key=lambda c: c.starter_order or 99)


def list_all_companies(path: Path = DEFAULT_LAB_LIBRARY_PATH) -> list[Core8CompanyEntry]:
    """Return all 8 curated Core-8 companies (4 featured starters first, then 4 all-8 toggle companies)."""
    library = load_real_world_lab_library(path)
    starters = list_starter_companies(path)
    toggle = [company for company in library.companies if not company.is_starter]
    return [*starters, *toggle]


def get_company(ticker: str, path: Path = DEFAULT_LAB_LIBRARY_PATH) -> Core8CompanyEntry:
    """Fetch a single curated Core-8 company entry by ticker symbol (case-insensitive)."""
    normalized = ticker.strip().upper()
    library = load_real_world_lab_library(path)
    for company in library.companies:
        if company.ticker == normalized:
            return company
    raise KeyError(f"Ticker {ticker!r} is not in the curated Core-8 Real-World Lab library")


def get_contrast_peer(
    ticker: str,
    lab_id: LabId,
    path: Path = DEFAULT_LAB_LIBRARY_PATH,
) -> TickerSymbol:
    """Return the fixed authored contrast peer ticker for an Anchor Company in a specific Lab."""
    company = get_company(ticker, path)
    peer = company.contrast_peers.get(lab_id)
    if peer is None:
        raise KeyError(f"No contrast peer configured for {company.ticker!r} in {lab_id!r}")
    return peer


def get_baseline_snapshot(
    ticker: str,
    lab_id: LabId,
    path: Path = DEFAULT_LAB_LIBRARY_PATH,
) -> BaselineSnapshot:
    """Return the deterministic neutral baseline_snapshot for skipped Lab 1.1 or Anchor switches."""
    company = get_company(ticker, path)
    snapshot = company.baseline_snapshots.get(lab_id)
    if snapshot is None:
        raise KeyError(f"No baseline_snapshot configured for {company.ticker!r} in {lab_id!r}")
    return snapshot


def get_lab_definition(lab_id: LabId, path: Path = DEFAULT_LAB_LIBRARY_PATH) -> LabDefinition:
    """Assemble a domain LabDefinition populated with server-only [ERR] and [OP] Trap Cards."""
    library = load_real_world_lab_library(path)
    spec = next((entry for entry in library.labs if entry.lab_id == lab_id), None)
    if spec is None:
        raise KeyError(f"Unknown Real-World Lab id: {lab_id!r}")
    cards: list[TrapCard] = []
    for trap in library.trap_cards:
        if trap.lab_id == lab_id:
            cards.extend(trap.to_trap_cards())
    return LabDefinition(
        lab_id=spec.lab_id,
        track_id=spec.track_id,
        class_number=spec.class_number,
        after_session_id=spec.after_session_id,
        title=spec.title,
        summary=spec.summary,
        is_class_gate=spec.is_class_gate,
        allowed_concept_ids=list(spec.allowed_concept_ids),
        starter_macro=spec.starter_macro,
        trap_cards=cards,
    )


def get_filing_traps_for_pair(
    lab_id: LabId,
    *,
    anchor_ticker: str,
    peer_ticker: str | None = None,
    path: Path = DEFAULT_LAB_LIBRARY_PATH,
) -> list[FilingTrapSpec]:
    """Return the rich server-only FilingTrapSpecs matching an active (anchor, peer) pair."""
    normalized_anchor = anchor_ticker.strip().upper()
    normalized_peer = peer_ticker.strip().upper() if peer_ticker is not None else None
    library = load_real_world_lab_library(path)
    return [
        trap
        for trap in library.trap_cards
        if trap.lab_id == lab_id
        and trap.ticker == normalized_anchor
        and (normalized_peer is None or trap.peer_ticker == normalized_peer)
    ]


def verify_company_lab1_1(
    company_or_ticker: Core8CompanyEntry | str,
    *,
    path: Path = DEFAULT_LAB_LIBRARY_PATH,
) -> Lab11CashCheckResult:
    """Run the deterministic Lab 1.1 cash-reality verifier on a curated Core-8 company."""
    company = get_company(company_or_ticker, path) if isinstance(company_or_ticker, str) else company_or_ticker
    inc = company.latest_income_statement
    bs = company.latest_balance_sheet
    cf = company.latest_cash_flow
    return compute_lab1_1_cash_check(
        net_income=inc.net_income_consolidated,
        operating_cash_flow=cf.operating_cash_flow,
        capex=cf.capex,
        dividends=cf.dividends_paid,
        buybacks=cf.buybacks,
        bs_cash=bs.cash,
        bs_restricted_cash=bs.restricted_cash,
        cf_ending_cash_and_restricted=cf.ending_cash_and_restricted,
        depreciation=cf.depreciation_amortization,
        stock_based_comp=cf.stock_based_compensation,
        non_cash_gains=inc.non_cash_investment_gains,
    )


def verify_company_lab1_2(
    company_or_ticker: Core8CompanyEntry | str,
    *,
    shock_pct: float = -20.0,
    rd_amort_life: int | None = None,
    path: Path = DEFAULT_LAB_LIBRARY_PATH,
) -> Lab12ScreenResult:
    """Run the deterministic Lab 1.2 stock-screen verifier (Basis A->B, R&D, SBC, -20% stress) on a Core-8 company."""
    company = get_company(company_or_ticker, path) if isinstance(company_or_ticker, str) else company_or_ticker
    inc = company.latest_income_statement
    bs = company.latest_balance_sheet
    cf = company.latest_cash_flow
    ls = company.lease_schedule
    rd = company.rd_history
    split = company.revenue_shock_split
    life = rd_amort_life if rd_amort_life is not None else (rd.default_amort_life_years or 5)
    return compute_lab1_2_screen(
        revenue=inc.revenue,
        ebit=inc.ebit,
        net_income=inc.net_income_consolidated,
        depreciation=cf.depreciation_amortization,
        interest_expense=inc.gross_interest_expense,
        tax_rate=inc.effective_tax_rate,
        book_equity=bs.book_equity,
        headline_debt=bs.headline_debt,
        cash=bs.cash,
        short_term_investments=bs.short_term_investments,
        current_assets=bs.current_assets,
        accounts_receivable=bs.accounts_receivable,
        current_liabilities=bs.current_liabilities,
        operating_lease_liability=bs.operating_lease_total,
        hidden_finance_lease_liability=bs.extra_finance_leases,
        lease_discount_rate_pct=ls.discount_rate_pct,
        lease_commitments=ls.y1_to_y5_commitments,
        thereafter_lease_commitment=ls.thereafter_commitment,
        uncommenced_lease_commitments=ls.uncommenced_lease_commitments,
        capitalized_interest=inc.capitalized_interest,
        operating_cash_flow=cf.operating_cash_flow,
        capex=cf.capex,
        stock_based_comp=cf.stock_based_compensation,
        rsu_tax_withholdings=cf.rsu_tax_withholdings,
        current_rd=rd.current_rd if rd.applicable else 0.0,
        past_rd_by_year=rd.past_rd_oldest_to_newest if rd.applicable else (),
        rd_amort_life=life,
        variable_costs=split.variable_cost,
        fixed_costs=split.fixed_cost,
        shock_pct=shock_pct,
    )
