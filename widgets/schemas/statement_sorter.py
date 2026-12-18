"""Pydantic props, typed event, and real-filing fixture for StatementSorter (§6.3)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from widgets.schemas.statement_explorer import StatementKind

TITLE = "Statement Sorter"
TEACHES = "Classifying unfamiliar real-filing line items onto the right financial statement and section"
LEVEL = 2
INTERACTION_HINT = "click a line item, then click the statement bucket where it belongs"
CONCEPT_IDS = (
    "concept.income_statement",
    "concept.balance_sheet",
    "concept.cash_flow_statement",
    "concept.accounting_identity",
)


class SorterBucketOption(BaseModel):
    """One valid destination bucket inside a financial statement."""

    model_config = ConfigDict(extra="forbid")

    bucket_id: str = Field(min_length=1)
    statement: StatementKind
    label: str = Field(min_length=1)
    short_hint: str = Field(min_length=1)


class SorterLineCard(BaseModel):
    """One unfamiliar real-company line item for the learner to place with explanation."""

    model_config = ConfigDict(extra="forbid")

    item_id: str = Field(min_length=1)
    label: str = Field(min_length=1)
    company_context: str = Field(min_length=1)
    amount_label: str = Field(min_length=1)
    correct_statement: StatementKind
    correct_bucket_id: str = Field(min_length=1)
    why_here: str = Field(min_length=1)
    common_trap: str = Field(min_length=1)


class StatementSorterProps(BaseModel):
    """Props contract for StatementSorter, single source of truth for mount validation and React rendering."""

    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1)
    explanation: str = Field(min_length=1)
    buckets: list[SorterBucketOption] = Field(min_length=3)
    items: list[SorterLineCard] = Field(min_length=3)
    initial_placements: dict[str, str] = Field(default_factory=dict)


class StatementSorterSnapshot(BaseModel):
    """Deterministic placement feedback captured on every classification attempt."""

    model_config = ConfigDict(extra="forbid")

    item_id: str
    chosen_bucket_id: str | None = None
    is_correct: bool
    correct_count: int = Field(ge=0)
    placed_count: int = Field(ge=0)
    total_count: int = Field(ge=1)


class StatementSorterEvent(BaseModel):
    """Typed interaction event emitted when a learner places a line item or resets the sorter."""

    model_config = ConfigDict(extra="forbid")

    control: Literal["place_item", "reset"]
    old_value: str | None = None
    new_value: str = Field(min_length=1)
    output_snapshot: StatementSorterSnapshot


PROPS_MODEL = StatementSorterProps
EVENT_MODEL = StatementSorterEvent


def build_fixture() -> StatementSorterProps:
    """Build canonical real-filing line-item sorting fixture from Coca-Cola, Netflix, and Peloton."""
    buckets = [
        SorterBucketOption(
            bucket_id="is_operating",
            statement="income_statement",
            label="Income Statement · Operating",
            short_hint="Revenues and operating expenses earned or incurred during the period",
        ),
        SorterBucketOption(
            bucket_id="is_financing",
            statement="income_statement",
            label="Income Statement · Financing & Tax",
            short_hint="Interest expense, interest income, and income taxes for the period",
        ),
        SorterBucketOption(
            bucket_id="bs_asset",
            statement="balance_sheet",
            label="Balance Sheet · Asset",
            short_hint="Economic resources owned at a point in time (cash, receivables, PP&E, goodwill)",
        ),
        SorterBucketOption(
            bucket_id="bs_liability",
            statement="balance_sheet",
            label="Balance Sheet · Liability",
            short_hint="Obligations owed to lenders, suppliers, or customers at a point in time",
        ),
        SorterBucketOption(
            bucket_id="cf_investing",
            statement="cash_flow",
            label="Cash Flow · Investing",
            short_hint="Actual cash spent on or received from long-lived assets and acquisitions",
        ),
        SorterBucketOption(
            bucket_id="cf_financing",
            statement="cash_flow",
            label="Cash Flow · Financing",
            short_hint="Actual cash exchanged with lenders and shareholders (debt, dividends, buybacks)",
        ),
    ]
    items = [
        SorterLineCard(
            item_id="deferred_revenue",
            label="Deferred revenue",
            company_context="Netflix FY2019 10-K",
            amount_label="$924.7M",
            correct_statement="balance_sheet",
            correct_bucket_id="bs_liability",
            why_here=(
                "Customers already paid cash for upcoming months of streaming, so Netflix owes them "
                "future service — an obligation on the balance sheet until earned."
            ),
            common_trap="Calling it revenue immediately just because the word 'revenue' appears in the name.",
        ),
        SorterLineCard(
            item_id="capex_ppe",
            label="Purchases of property, plant & equipment (CapEx)",
            company_context="Coca-Cola FY2019 10-K",
            amount_label="-$2,054M",
            correct_statement="cash_flow",
            correct_bucket_id="cf_investing",
            why_here=(
                "Buying bottling equipment is a cash outflow for long-lived assets, shown as a negative "
                "investing cash flow rather than an immediate income-statement expense."
            ),
            common_trap="Placing capital expenditures on the income statement instead of depreciating them over time.",
        ),
        SorterLineCard(
            item_id="goodwill",
            label="Goodwill",
            company_context="Coca-Cola Dec 31, 2019 10-K",
            amount_label="$16,764M",
            correct_statement="balance_sheet",
            correct_bucket_id="bs_asset",
            why_here=(
                "Goodwill records the acquisition premium paid above identifiable net assets; it sits on "
                "the balance sheet as a non-current intangible asset."
            ),
            common_trap="Treating goodwill as an operating expense or confusing it with brand reputation.",
        ),
        SorterLineCard(
            item_id="dividends_paid",
            label="Dividends paid to shareowners",
            company_context="Coca-Cola FY2019 10-K",
            amount_label="-$6,845M",
            correct_statement="cash_flow",
            correct_bucket_id="cf_financing",
            why_here=(
                "Dividends return cash to equity owners, making them a financing cash outflow — never an "
                "expense that lowers net income."
            ),
            common_trap="Subtracting dividends as an expense on the income statement.",
        ),
        SorterLineCard(
            item_id="cost_of_revenues",
            label="Cost of goods sold (COGS)",
            company_context="Coca-Cola FY2019 10-K",
            amount_label="$14,619M",
            correct_statement="income_statement",
            correct_bucket_id="is_operating",
            why_here=(
                "Direct concentrate, packaging, and manufacturing costs matched against 2019 sales sit in "
                "operating lines of the income statement to compute gross profit."
            ),
            common_trap="Confusing Cost of Goods Sold (an expense) with Inventory (unsold stock on the balance sheet).",
        ),
        SorterLineCard(
            item_id="interest_expense",
            label="Interest expense",
            company_context="Netflix FY2019 10-K",
            amount_label="$626.0M",
            correct_statement="income_statement",
            correct_bucket_id="is_financing",
            why_here=(
                "Interest on borrowed notes is a financing cost charged below Operating Income (EBIT) "
                "on the income statement before taxes."
            ),
            common_trap="Mixing interest expense into operating costs, which would distort EBIT and ROIC.",
        ),
        SorterLineCard(
            item_id="trade_receivables",
            label="Trade accounts receivable",
            company_context="Coca-Cola Dec 31, 2019 10-K",
            amount_label="$3,971M",
            correct_statement="balance_sheet",
            correct_bucket_id="bs_asset",
            why_here=(
                "Bottlers and retailers owe Coca-Cola for delivered goods; that unpaid claim is a current "
                "asset on the balance sheet until cash arrives."
            ),
            common_trap="Treating receivables as cash received on the cash flow statement before payment clears.",
        ),
    ]
    return StatementSorterProps(
        title="Sort Unfamiliar Filing Line Items",
        explanation=(
            "Place each real SEC filing line item onto the financial statement and section where it belongs. "
            "Every placement explains why it lives there and the mistake it prevents."
        ),
        buckets=buckets,
        items=items,
    )
