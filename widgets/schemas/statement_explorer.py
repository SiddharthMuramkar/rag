"""Pydantic props, typed event, and real-filing fixture for StatementExplorer (§6.3)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from widgets.schemas._datasets import load_real_statements

StatementKind = Literal["income_statement", "balance_sheet", "cash_flow"]
StatementRowRole = Literal["header", "line", "subtotal", "total"]

TITLE = "Statement Explorer"
TEACHES = "The three financial statements and how line items link across them"
LEVEL = 2
INTERACTION_HINT = "click company buttons, switch statement tabs, and click rows to trace links across statements"
CONCEPT_IDS = (
    "concept.income_statement",
    "concept.balance_sheet",
    "concept.cash_flow_statement",
    "concept.three_statement_links",
)


class StatementLineItem(BaseModel):
    """One reported line item in a company filing, authored from real SEC filings."""

    model_config = ConfigDict(extra="forbid")

    key: str = Field(min_length=1)
    label: str = Field(min_length=1)
    values: list[float | None] = Field(min_length=1)
    role: StatementRowRole
    indent: int = Field(default=0, ge=0, le=3)
    plain_meaning: str = Field(min_length=1)
    flows_to: list[str] = Field(default_factory=list)


class FinancialStatementTable(BaseModel):
    """One financial statement table (income statement, balance sheet, or cash flow) across periods."""

    model_config = ConfigDict(extra="forbid")

    id: StatementKind
    label: str = Field(min_length=1)
    periods: list[str] = Field(min_length=1)
    rows: list[StatementLineItem] = Field(min_length=1)


class CompanyFiling(BaseModel):
    """Verified three-statement extract for a real public company from SEC filings."""

    model_config = ConfigDict(extra="forbid")

    company_id: str = Field(min_length=1)
    name: str = Field(min_length=1)
    ticker: str = Field(min_length=1)
    filing_label: str = Field(min_length=1)
    unit_label: str = Field(min_length=1)
    currency: str = Field(min_length=1)
    statements: list[FinancialStatementTable] = Field(min_length=3, max_length=3)


class StatementExplorerProps(BaseModel):
    """Props contract for StatementExplorer, single source of truth for server mount validation and React rendering."""

    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1)
    explanation: str = Field(min_length=1)
    companies: list[CompanyFiling] = Field(min_length=1)
    initial_company_id: str = Field(min_length=1)
    initial_statement_id: StatementKind = "income_statement"
    initial_row_key: str | None = "net_income"


class StatementExplorerSnapshot(BaseModel):
    """Structured state snapshot captured whenever the learner explores a statement or cross-link."""

    model_config = ConfigDict(extra="forbid")

    company_id: str = Field(min_length=1)
    statement_id: StatementKind
    selected_row_key: str | None = None
    linked_targets: list[str] = Field(default_factory=list)


class StatementExplorerEvent(BaseModel):
    """Typed user interaction event emitted by StatementExplorer back to the server and tutor."""

    model_config = ConfigDict(extra="forbid")

    control: Literal["company_select", "statement_tab", "row_select", "follow_link"]
    old_value: str | None = None
    new_value: str = Field(min_length=1)
    output_snapshot: StatementExplorerSnapshot


PROPS_MODEL = StatementExplorerProps
EVENT_MODEL = StatementExplorerEvent


def build_fixture() -> StatementExplorerProps:
    """Build canonical real-company fixture props from verified Damodaran Accounting 101 filings."""
    raw = load_real_statements()
    companies = [CompanyFiling.model_validate(item) for item in raw["companies"]]
    return StatementExplorerProps(
        title="How the Three Financial Statements Connect",
        explanation=(
            "Switch between Coca-Cola, Netflix, and Peloton filings. Click any line to read what it means "
            "in plain English and trace where it flows into the other two statements."
        ),
        companies=companies,
        initial_company_id="coca_cola",
        initial_statement_id="income_statement",
        initial_row_key="net_income",
    )
