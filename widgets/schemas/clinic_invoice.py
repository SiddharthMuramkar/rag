"""Pydantic props, typed event, and real-world fixture for ClinicInvoice (§6.3)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

TITLE = "Your Clinic Made a Profit — Where Did the Cash Go?"
TEACHES = (
    "Seeing why monthly profit stays fixed while bank cash and unpaid customer bills move when payment timing changes"
)
LEVEL = 1
INTERACTION_HINT = (
    "choose whether the customer pays this month or next month to see profit stay fixed while bank cash "
    "and unpaid customer bills move"
)
CONCEPT_IDS = (
    "concept.accrual_vs_cash",
    "concept.accounting_identity",
    "concept.three_statement_links",
)


class ClinicInvoiceProps(BaseModel):
    """Props contract for ClinicInvoice — everyday opening exercise bridging profit, cash, and what the business owns."""

    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1)
    explanation: str = Field(min_length=1)
    business_label: str = Field(min_length=1)
    opening_cash: float = Field(gt=0)
    cash_sales: float = Field(ge=0)
    billed_invoice: float = Field(gt=0)
    operating_expenses: float = Field(ge=0)
    equipment_purchase: float = Field(ge=0)
    initial_paid: bool = Field(default=False)


class ClinicInvoiceSnapshot(BaseModel):
    """Deterministic reconciled snapshot for the clinic month under paid vs. unpaid invoice timing."""

    model_config = ConfigDict(extra="forbid")

    paid: bool
    profit: float
    ending_cash: float
    customer_owes: float
    equipment_bought: float
    total_assets: float
    owner_equity: float


class ClinicInvoiceEvent(BaseModel):
    """Typed interaction event emitted when the learner switches when the customer pays the invoice."""

    model_config = ConfigDict(extra="forbid")

    control: Literal["payment_timing"]
    old_value: bool
    new_value: bool
    output_snapshot: ClinicInvoiceSnapshot


PROPS_MODEL = ClinicInvoiceProps
EVENT_MODEL = ClinicInvoiceEvent


def compute_clinic_invoice_snapshot(props: ClinicInvoiceProps, *, paid: bool) -> ClinicInvoiceSnapshot:
    """Compute reconciled profit, cash, receivables, equipment, total assets, and owner's stake."""
    revenue = props.cash_sales + props.billed_invoice
    profit = round(revenue - props.operating_expenses, 2)
    customer_owes = 0.0 if paid else round(props.billed_invoice, 2)
    cash_collected = props.cash_sales + (props.billed_invoice if paid else 0.0)
    ending_cash = round(
        props.opening_cash + cash_collected - props.operating_expenses - props.equipment_purchase,
        2,
    )
    equipment_bought = round(props.equipment_purchase, 2)
    total_assets = round(ending_cash + customer_owes + equipment_bought, 2)
    owner_equity = round(props.opening_cash + profit, 2)
    return ClinicInvoiceSnapshot(
        paid=paid,
        profit=profit,
        ending_cash=ending_cash,
        customer_owes=customer_owes,
        equipment_bought=equipment_bought,
        total_assets=total_assets,
        owner_equity=owner_equity,
    )


def build_fixture() -> ClinicInvoiceProps:
    """Build the canonical neighborhood clinic exercise shared by /how-it-works and Accounting Lesson 1."""
    return ClinicInvoiceProps(
        title="Your Clinic Made a Profit — Where Did the Cash Go?",
        explanation=(
            "Start with $100,000 in the bank, $10,000 in cash visits, a $20,000 billed invoice, "
            "$12,000 in running costs, and $15,000 spent on equipment. Switch when the customer pays."
        ),
        business_label="Neighborhood Clinic · Month 1",
        opening_cash=100_000.0,
        cash_sales=10_000.0,
        billed_invoice=20_000.0,
        operating_expenses=12_000.0,
        equipment_purchase=15_000.0,
        initial_paid=False,
    )
