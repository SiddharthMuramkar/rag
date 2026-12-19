"""Lab 1.1 -> Lab 1.2 Decision Brief digest carryover and Anchor Company switch baseline resolver."""

from __future__ import annotations

from collections.abc import Sequence

from core.domain import DecisionBrief, LabId, TickerSymbol, UserId
from labs.dispatch import SUPPORTED_RUNTIME_LAB_IDS
from labs.library import get_baseline_snapshot, get_contrast_peer, get_lab_definition
from labs.library_models import Core8CompanyEntry
from labs.models_screen import LabCarryoverContext
from labs.ports import LabRepositoryPort
from labs.state import build_baseline_decision_brief, build_new_lab_session

_LAB1_1_ID: LabId = "lab.1_1"
_LAB1_2_ID: LabId = "lab.1_2"


def resolve_lab_carryover(
    *,
    lab_id: LabId,
    anchor: Core8CompanyEntry,
    briefs: Sequence[DecisionBrief],
) -> LabCarryoverContext | None:
    """Resolve concise Lab 1.1 brief digest for the same Anchor, or neutral baseline_snapshot on skip/switch."""
    if lab_id != _LAB1_2_ID:
        return None

    prior_lab11 = [b for b in briefs if b.lab_id == _LAB1_1_ID and not b.verdict.is_baseline_snapshot]
    same_anchor = [b for b in prior_lab11 if b.ticker == anchor.ticker]
    if same_anchor:
        latest = same_anchor[-1]
        return LabCarryoverContext(
            source="prior_brief",
            source_lab_id=_LAB1_1_ID,
            ticker=anchor.ticker,
            peer_ticker=latest.peer_ticker,
            headline_call=latest.verdict.primary_call,
            summary=(
                f"Carried over from your Lab 1.1 Follow the Cash brief on "
                f"{anchor.name} ({anchor.ticker}) vs. {latest.peer_ticker}."
            ),
            switched_from_ticker=None,
            evidence_pills=list(latest.evidence_pills),
            falsifier_or_truths=latest.falsifier,
        )

    switched_from: TickerSymbol | None = None
    other_anchor = [b for b in prior_lab11 if b.ticker != anchor.ticker]
    if other_anchor:
        switched_from = other_anchor[-1].ticker
    else:
        prior_baselines = [
            b for b in briefs if b.lab_id == _LAB1_1_ID and b.verdict.is_baseline_snapshot and b.ticker != anchor.ticker
        ]
        if prior_baselines:
            switched_from = prior_baselines[-1].ticker

    snap = get_baseline_snapshot(anchor.ticker, _LAB1_1_ID)
    if switched_from is not None:
        summary = (
            f"Switched Anchor Company from {switched_from} to {anchor.name} ({anchor.ticker}). "
            f"Loaded verified neutral Lab 1.1 filing figures with no assumed prior verdict."
        )
    else:
        summary = (
            f"Loaded verified neutral Lab 1.1 cash-flow figures for {anchor.name} ({anchor.ticker}) "
            f"so you can screen the full filing cleanly."
        )

    return LabCarryoverContext(
        source="baseline_snapshot",
        source_lab_id=_LAB1_1_ID,
        ticker=anchor.ticker,
        peer_ticker=snap.peer_ticker,
        headline_call="Neutral Filing Baseline",
        summary=summary,
        switched_from_ticker=switched_from,
        evidence_pills=list(snap.evidence_pills),
        falsifier_or_truths=" ".join(snap.neutral_filing_truths),
    )


def format_carryover_prompt_block(carryover: LabCarryoverContext | None) -> str:
    """Format a compact plain-text Lab 1.1 carryover block for Lab 1.2 Phase 1 and Phase 2 prompts."""
    if carryover is None:
        return ""
    pills = "; ".join(f"{p.label}: {p.formatted_value}" for p in carryover.evidence_pills) or "none"
    if carryover.source == "prior_brief":
        return "\n".join(
            [
                "Prior Lab 1.1 Decision Brief Digest (Same Anchor Company):",
                f"- Prior Lab 1.1 Verdict on {carryover.ticker}: {carryover.headline_call}",
                f"- Prior Lab 1.1 Pinned Metrics: {pills}",
                f"- Prior Lab 1.1 Falsifier: {carryover.falsifier_or_truths}",
            ]
        )
    switch_note = (
        f" (switched Anchor from {carryover.switched_from_ticker}; do NOT claim they held a prior opinion on {carryover.ticker})"
        if carryover.switched_from_ticker
        else " (Lab 1.1 skipped; do NOT fabricate a prior learner opinion)"
    )
    return "\n".join(
        [
            f"Neutral Lab 1.1 Filing Baseline for {carryover.ticker}{switch_note}:",
            f"- Verified Lab 1.1 Metrics: {pills}",
            f"- Neutral Filing Truths: {carryover.falsifier_or_truths}",
        ]
    )


def sync_sessions_on_anchor_switch(
    *,
    repository: LabRepositoryPort,
    user_id: UserId,
    new_ticker: TickerSymbol,
) -> None:
    """Reset in-progress Class 1 Lab sessions on Anchor switch and seed a neutral Lab 1.1 baseline if absent."""
    for active_lab_id in sorted(SUPPORTED_RUNTIME_LAB_IDS):
        existing = repository.get_lab_session(user_id=user_id, lab_id=active_lab_id)
        if existing is not None and existing.status != "completed":
            peer = get_contrast_peer(new_ticker, active_lab_id)
            repository.save_lab_session(
                build_new_lab_session(user_id=user_id, lab_id=active_lab_id, anchor_ticker=new_ticker, peer_ticker=peer)
            )
    briefs = repository.list_decision_briefs(user_id=user_id)
    if not any(b.lab_id == _LAB1_1_ID and b.ticker == new_ticker for b in briefs):
        lab11 = get_lab_definition(_LAB1_1_ID)
        repository.save_decision_brief(build_baseline_decision_brief(user_id=user_id, lab=lab11, ticker=new_ticker))
