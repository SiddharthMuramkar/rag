"""Canonical catalog of all 17 Real-World Lab milestones across Classes 1-7 (§3.1)."""

from __future__ import annotations

from dataclasses import dataclass

from core.domain import LabId, SessionId, TrackId
from core.domain.labs import ClassNumber


@dataclass(frozen=True)
class LabMilestone:
    """One authored Real-World Lab anchor along the seven-Class progression spine."""

    lab_id: LabId
    track_id: TrackId
    class_number: ClassNumber
    after_session_id: SessionId
    title: str
    summary: str
    is_class_gate: bool = False
    enabled: bool = False


REAL_WORLD_LAB_MILESTONES: tuple[LabMilestone, ...] = (
    # Class 1: Accounting (2 Labs)
    LabMilestone(
        lab_id="lab.1_1",
        track_id="track.1_accounting",
        class_number=1,
        after_session_id="session.1_04a_cashflow_statements_illustrations",
        title="Lab 1.1: Follow the Cash — Is This Profit Real?",
        summary=(
            "Compare reported net profit against real operating and free cash flow using audited company filings."
        ),
        is_class_gate=False,
        enabled=True,
    ),
    LabMilestone(
        lab_id="lab.1_2",
        track_id="track.1_accounting",
        class_number=1,
        after_session_id="session.1_06a_financial_ratios_illustrations",
        title="Lab 1.2: First-Pass Stock Screen — Would You Lend or Own?",
        summary=(
            "Clean up research spending, lease commitments, and cash ratios on real filings "
            "before making a lender and owner call."
        ),
        is_class_gate=True,
        enabled=True,
    ),
    # Class 2: Statistics (2 Labs)
    LabMilestone(
        lab_id="lab.2_1",
        track_id="track.2_statistics",
        class_number=2,
        after_session_id="session.2_04a_data_distributions_applications",
        title="Lab 2.1: Signal vs. Noise in Real Company Data",
        summary=(
            "Separate real business trends from outliers and skewed distributions across company returns and margins."
        ),
        is_class_gate=False,
        enabled=False,
    ),
    LabMilestone(
        lab_id="lab.2_2",
        track_id="track.2_statistics",
        class_number=2,
        after_session_id="session.2_06b_simulations_applications",
        title="Lab 2.2: Correlation, Risk & Diversification",
        summary=(
            "Measure how companies move together over five years of monthly returns "
            "and test how much risk diversification removes."
        ),
        is_class_gate=True,
        enabled=False,
    ),
    # Class 3: Foundations of Finance (2 Labs)
    LabMilestone(
        lab_id="lab.3_1",
        track_id="track.3_foundations",
        class_number=3,
        after_session_id="session.3_08_valuing_equity",
        title="Lab 3.1: Time Value, Bonds vs. Equity Claims",
        summary=("Value contractual bond promises beside residual owner claims under shifting required returns."),
        is_class_gate=False,
        enabled=False,
    ),
    LabMilestone(
        lab_id="lab.3_2",
        track_id="track.3_foundations",
        class_number=3,
        after_session_id="session.3_12_exchange_rates",
        title="Lab 3.2: Inflation, Interest Rate & Currency Shocks",
        summary=("Stress-test your anchor business under higher inflation, steeper rates, and currency swings."),
        is_class_gate=True,
        enabled=False,
    ),
    # Class 4: Corporate Finance (3 Labs)
    LabMilestone(
        lab_id="lab.4_1",
        track_id="track.4_corporate_finance",
        class_number=4,
        after_session_id="session.4_13_hurdle_rates_weights_and_wacc",
        title="Lab 4.1: Building Your Company's Hurdle Rate",
        summary=(
            "Assemble a bottom-up beta, country risk premium, cost of debt, and weighted average cost of capital."
        ),
        is_class_gate=False,
        enabled=False,
    ),
    LabMilestone(
        lab_id="lab.4_2",
        track_id="track.4_corporate_finance",
        class_number=4,
        after_session_id="session.4_16_investment_returns_loose_ends",
        title="Lab 4.2: Investment Returns vs. Cost of Capital",
        summary=("Test whether new capital projects earn more than the hurdle rate or quietly destroy owner value."),
        is_class_gate=False,
        enabled=False,
    ),
    LabMilestone(
        lab_id="lab.4_3",
        track_id="track.4_corporate_finance",
        class_number=4,
        after_session_id="session.4_36_closing_thoughts",
        title="Lab 4.3: Capital Structure & Cash Return Mix",
        summary=(
            "Decide how much debt fits the business and whether excess cash "
            "belongs in reinvestment, dividends, or buybacks."
        ),
        is_class_gate=True,
        enabled=False,
    ),
    # Class 5: Valuation (3 Labs)
    LabMilestone(
        lab_id="lab.5_1",
        track_id="track.5_valuation",
        class_number=5,
        after_session_id="session.5_13_distress_dilution_illiquidity",
        title="Lab 5.1: Intrinsic Value vs. Market Price",
        summary=(
            "Build a full discounted cash flow estimate from filings and compare "
            "intrinsic value per share against today's market price."
        ),
        is_class_gate=False,
        enabled=False,
    ),
    LabMilestone(
        lab_id="lab.5_2",
        track_id="track.5_valuation",
        class_number=5,
        after_session_id="session.5_20_private_company_valuation",
        title="Lab 5.2: Peer Multiples & Pricing Reality Check",
        summary=(
            "Cross-check what the market pays for comparable peers while controlling for growth, margins, and risk."
        ),
        is_class_gate=False,
        enabled=False,
    ),
    LabMilestone(
        lab_id="lab.5_3",
        track_id="track.5_valuation",
        class_number=5,
        after_session_id="session.5_25_closing_thoughts",
        title="Lab 5.3: Valuation Sensitivity & Reconciliation",
        summary=(
            "Identify which two assumptions drive the entire valuation range and reconcile value with market pricing."
        ),
        is_class_gate=True,
        enabled=False,
    ),
    # Class 6: Investment Philosophies (3 Labs)
    LabMilestone(
        lab_id="lab.6_1",
        track_id="track.6_investment_philosophies",
        class_number=6,
        after_session_id="session.6_21_growth_tide_of_history",
        title="Lab 6.1: Value vs. Growth Through a Real Filing",
        summary=(
            "Judge whether the business fits a disciplined value thesis, a growth thesis, "
            "or a story priced for perfection."
        ),
        is_class_gate=False,
        enabled=False,
    ),
    LabMilestone(
        lab_id="lab.6_2",
        track_id="track.6_investment_philosophies",
        class_number=6,
        after_session_id="session.6_34_market_timing_does_it_work",
        title="Lab 6.2: Active Edge, Costs & Market Efficiency",
        summary=("Weigh trading frictions, taxes, and market efficiency against the case for taking an active view."),
        is_class_gate=False,
        enabled=False,
    ),
    LabMilestone(
        lab_id="lab.6_3",
        track_id="track.6_investment_philosophies",
        class_number=6,
        after_session_id="session.6_42_grand_finale",
        title="Lab 6.3: Portfolio Fit, Sizing & Index Benchmark",
        summary=("Decide how a conviction call should be sized alongside a low-cost index core."),
        is_class_gate=True,
        enabled=False,
    ),
    # Class 7: The Corporate Life Cycle (2 Labs)
    LabMilestone(
        lab_id="lab.7_1",
        track_id="track.7_corporate_life_cycle",
        class_number=7,
        after_session_id="session.7_13_valuing_declining_distressed",
        title="Lab 7.1: Life-Cycle Stage Diagnosis & Mismatch",
        summary=(
            "Diagnose where the company sits on the corporate life cycle and spot management or valuation mismatches."
        ),
        is_class_gate=False,
        enabled=False,
    ),
    LabMilestone(
        lab_id="lab.7_2",
        track_id="track.7_corporate_life_cycle",
        class_number=7,
        after_session_id="session.7_20_aging_gracefully",
        title="Lab 7.2: Full-Cycle Diversified Portfolio Brief",
        summary=(
            "Bring accounting, risk, corporate finance, valuation, philosophy, and life cycle "
            "together into one final investment brief."
        ),
        is_class_gate=True,
        enabled=False,
    ),
)

_BY_ID: dict[str, LabMilestone] = {m.lab_id: m for m in REAL_WORLD_LAB_MILESTONES}
_BY_AFTER_SESSION: dict[SessionId, LabMilestone] = {m.after_session_id: m for m in REAL_WORLD_LAB_MILESTONES}
_BY_TRACK: dict[str, tuple[LabMilestone, ...]] = {
    track_id: tuple(m for m in REAL_WORLD_LAB_MILESTONES if m.track_id == track_id)
    for track_id in dict.fromkeys(m.track_id for m in REAL_WORLD_LAB_MILESTONES)
}


def lab_milestone_by_id(lab_id: str) -> LabMilestone | None:
    """Return one Real-World Lab milestone definition by LabId, or None if unknown."""
    return _BY_ID.get(lab_id)


def lab_milestone_after_session(session_id: SessionId) -> LabMilestone | None:
    """Return the Real-World Lab milestone anchored directly after one Session, if any."""
    return _BY_AFTER_SESSION.get(session_id)


def lab_milestones_for_track(track_id: TrackId) -> tuple[LabMilestone, ...]:
    """Return all Real-World Lab milestones anchored to one Class in order."""
    return _BY_TRACK.get(track_id, ())


def class_gate_for_track(track_id: TrackId) -> LabMilestone | None:
    """Return the Class-end gate Lab milestone for one Class, if defined."""
    for milestone in _BY_TRACK.get(track_id, ()):
        if milestone.is_class_gate:
            return milestone
    return None


def default_enabled_lab_ids() -> frozenset[LabId]:
    """Return the LabIds whose runtime workspaces are currently enabled."""
    return frozenset(m.lab_id for m in REAL_WORLD_LAB_MILESTONES if m.enabled)
