"""Pydantic props, typed event, and real-world fixture for AccrualVsCash (§6.3)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

TITLE = "Accrual vs. Cash Accounting"
TEACHES = "Seeing how the exact same transactions produce different accrual profit and cash flow period by period"
LEVEL = 1
INTERACTION_HINT = "click quarter buttons to step through time or toggle single-quarter vs cumulative view"
CONCEPT_IDS = (
    "concept.accrual_vs_cash",
    "concept.revenue_recognition",
    "concept.working_capital",
    "concept.depreciation_amortization",
)


class AccrualPeriodRecord(BaseModel):
    """One quarter showing side-by-side accrual profit and cash flow for identical business events."""

    model_config = ConfigDict(extra="forbid")

    period_id: str = Field(min_length=1)
    label: str = Field(min_length=1)
    headline: str = Field(min_length=1)
    transactions: list[str] = Field(min_length=1)
    accrual_revenue: float
    accrual_expense: float
    accrual_profit: float
    cash_inflow: float
    cash_outflow: float
    net_cash_flow: float
    ending_cash: float
    ending_receivables: float
    ending_deferred_revenue: float
    gap_explanation: str = Field(min_length=1)
    consequence_note: str = Field(min_length=1)


class AccrualVsCashProps(BaseModel):
    """Props contract for AccrualVsCash, single source of truth for mount validation and React rendering."""

    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1)
    explanation: str = Field(min_length=1)
    business_label: str = Field(min_length=1)
    unit_label: str = Field(min_length=1)
    periods: list[AccrualPeriodRecord] = Field(min_length=3)
    initial_period_index: int = Field(default=0, ge=0)


class AccrualVsCashSnapshot(BaseModel):
    """Deterministic accrual-vs-cash timing bridge snapshot at the learner's selected period."""

    model_config = ConfigDict(extra="forbid")

    period_id: str = Field(min_length=1)
    period_index: int = Field(ge=0)
    cumulative_mode: bool
    accrual_profit: float
    net_cash_flow: float
    timing_gap: float


class AccrualVsCashEvent(BaseModel):
    """Typed interaction event emitted when the learner steps through periods or toggles cumulative view."""

    model_config = ConfigDict(extra="forbid")

    control: Literal["step_period", "toggle_cumulative"]
    old_value: int | bool
    new_value: int | bool
    output_snapshot: AccrualVsCashSnapshot


PROPS_MODEL = AccrualVsCashProps
EVENT_MODEL = AccrualVsCashEvent


def build_fixture() -> AccrualVsCashProps:
    """Build canonical 4-quarter clinic & subscription stream contrasting accrual earnings with cash flow."""
    periods = [
        AccrualPeriodRecord(
            period_id="q1",
            label="Q1 · Launch & Upfront Cash",
            headline="Annual contracts paid upfront, imaging scanner bought for cash",
            transactions=[
                "Collect $480k upfront for 12-month corporate wellness memberships ($120k earned per quarter).",
                "Buy diagnostic scanner for $200k cash (depreciated evenly over 4 quarters: $50k/quarter).",
                "Pay $60k cash for Q1 clinical staff and supplies.",
            ],
            accrual_revenue=120.0,
            accrual_expense=110.0,
            accrual_profit=10.0,
            cash_inflow=480.0,
            cash_outflow=260.0,
            net_cash_flow=220.0,
            ending_cash=220.0,
            ending_receivables=0.0,
            ending_deferred_revenue=360.0,
            gap_explanation=(
                "Cash jumps by +$220k because annual members paid upfront, while accrual profit is only +$10k "
                "because $360k sits in Deferred Revenue and only one quarter of the scanner ($50k) was expensed."
            ),
            consequence_note=(
                "Mistaking upfront deferred-revenue cash for Q1 profit would lead an owner to overspend "
                "cash already obligated to deliver Q2–Q4 care."
            ),
        ),
        AccrualPeriodRecord(
            period_id="q2",
            label="Q2 · Billed Credit Growth",
            headline="Services delivered on 60-day insurance billing; cash lags behind earnings",
            transactions=[
                "Deliver $120k of prepaid annual memberships (no new cash collected).",
                "Bill insurers $150k for outpatient procedures; payment arrives in Q3 (Accounts Receivable +$150k).",
                "Pay $90k cash for Q2 staff/supplies and record $50k scanner depreciation.",
            ],
            accrual_revenue=270.0,
            accrual_expense=140.0,
            accrual_profit=130.0,
            cash_inflow=0.0,
            cash_outflow=90.0,
            net_cash_flow=-90.0,
            ending_cash=130.0,
            ending_receivables=150.0,
            ending_deferred_revenue=240.0,
            gap_explanation=(
                "Accrual profit surges to +$130k, yet bank cash drops by -$90k because $150k of billed "
                "revenue is still waiting in Accounts Receivable and $120k was collected back in Q1."
            ),
            consequence_note=(
                "Profitable businesses can still run out of cash when receivables grow faster than collections."
            ),
        ),
        AccrualPeriodRecord(
            period_id="q3",
            label="Q3 · Collections Catch Up",
            headline="Insurer checks clear while supplier bills wait until Q4",
            transactions=[
                "Deliver $120k of prepaid memberships and collect the $150k Q2 insurer receivables in cash.",
                "Incur $85k in lab supplies billed on 45-day credit (payable in Q4); pay $55k cash wages.",
                "Record $50k quarterly depreciation on the scanner.",
            ],
            accrual_revenue=120.0,
            accrual_expense=190.0,
            accrual_profit=-70.0,
            cash_inflow=150.0,
            cash_outflow=55.0,
            net_cash_flow=95.0,
            ending_cash=225.0,
            ending_receivables=0.0,
            ending_deferred_revenue=120.0,
            gap_explanation=(
                "Cash rises +$95k while accrual shows a -$70k loss: old receivables finally turned into cash, "
                "and $85k of lab expenses have not left the bank account yet."
            ),
            consequence_note=(
                "Looking only at Q3 cash flow hides an unprofitable operating quarter masked by delayed vendor bills."
            ),
        ),
        AccrualPeriodRecord(
            period_id="q4",
            label="Q4 · Full-Year Convergence",
            headline="Final quarter finishes delivery and pays remaining bills — totals converge",
            transactions=[
                "Deliver the final $120k of annual memberships (Deferred Revenue reaches $0).",
                "Pay Q3's $85k lab bill plus $55k Q4 staff wages ($140k total cash out).",
                "Record the final $50k scanner depreciation (full $200k cost now matched over the year).",
            ],
            accrual_revenue=120.0,
            accrual_expense=105.0,
            accrual_profit=15.0,
            cash_inflow=0.0,
            cash_outflow=140.0,
            net_cash_flow=-140.0,
            ending_cash=85.0,
            ending_receivables=0.0,
            ending_deferred_revenue=0.0,
            gap_explanation=(
                "Over the full 4 quarters, cumulative accrual profit ($10 + $130 - $70 + $15 = $85k) "
                "equals cumulative net cash flow ($220 - $90 + $95 - $140 = $85k) to the exact dollar."
            ),
            consequence_note=(
                "Accrual and cash accounting disagree on timing every quarter, but over the full life "
                "of a completed cycle total profit equals total net cash."
            ),
        ),
    ]
    return AccrualVsCashProps(
        title="Accrual Earnings vs. Cash Flow Over Four Quarters",
        explanation=(
            "Advance quarter by quarter through the exact same clinic transactions. Compare accrual profit "
            "against bank cash flow — then toggle Full-Year Cumulative to watch the two reconcile."
        ),
        business_label="Harborview Outpatient Clinic — Annual Wellness & Diagnostic Cycle",
        unit_label="$ in thousands",
        periods=periods,
        initial_period_index=0,
    )
