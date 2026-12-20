"""@macro builder for Class 1 Lesson 1.00 — Clinic business scenario (Cash vs Profit)."""

from __future__ import annotations

import math
from collections.abc import Mapping
from typing import Any

from core.domain.visuals import (
    Callout,
    ControlGroup,
    DataModelEntry,
    EquationBar,
    EquationTerm,
    MetricItem,
    MetricStrip,
    VisualControl,
    VisualStage,
    VisualSurfaceSnapshot,
)
from core.finance import (
    SimplePnlResult,
    compute_balance_sheet,
    compute_cash_flow_statement,
    compute_simple_pnl,
)
from visuals.catalog import VISUAL_CATALOG_ID
from visuals.macros import macro
from visuals.pointers import annotation_ref, computed_ref, input_ref
from visuals.validator import VisualValidationError


def _compute_clinic_pnl(
    *,
    cash_sales: float,
    billed_invoice: float,
    variable_costs: float,
    operating_expenses: float,
) -> SimplePnlResult:
    """Compute clinic P&L deterministically via core.finance.compute_simple_pnl."""
    return compute_simple_pnl(
        revenue=cash_sales + billed_invoice,
        variable_costs=variable_costs,
        fixed_costs=operating_expenses,
        tax_rate=0.0,
    )


def _as_non_neg_float(params: Mapping[str, Any], key: str) -> float:
    raw = params[key]
    if isinstance(raw, bool) or not isinstance(raw, (int, float)):
        raise VisualValidationError([f"clinic_scenario param {key!r} must be numeric"])
    val = float(raw)
    if not math.isfinite(val) or val < 0 or val > 1e15:
        raise VisualValidationError([f"clinic_scenario param {key!r} must be finite and in [0, 1e15]"])
    return val


@macro(
    name="clinic_scenario",
    title="Clinic Cash vs. Accrual Profit",
    summary="Interactive neighborhood clinic illustrating why accrual profit, cash flow, and balance-sheet equity move differently.",
    mode="lesson",
    concept_ids=("concept.accrual_vs_cash", "concept.accounting_identity", "concept.three_statement_links"),
    default_params={
        "starting_cash": 100000.0,
        "bank_loan": 0.0,
        "cash_sales": 10000.0,
        "billed_invoice": 20000.0,
        "variable_costs": 0.0,
        "operating_expenses": 12000.0,
        "equipment_purchase": 15000.0,
        "collect_invoice": False,
    },
    pending_hooks=(),
)
def build_clinic_scenario(params: Mapping[str, Any]) -> VisualSurfaceSnapshot:
    """Build the Clinic Cash vs Profit A2UI v1.0 VisualSurfaceSnapshot."""
    starting_cash = _as_non_neg_float(params, "starting_cash")
    bank_loan = _as_non_neg_float(params, "bank_loan")
    cash_sales = _as_non_neg_float(params, "cash_sales")
    billed_invoice = _as_non_neg_float(params, "billed_invoice")
    variable_costs = _as_non_neg_float(params, "variable_costs")
    operating_expenses = _as_non_neg_float(params, "operating_expenses")
    equipment_purchase = _as_non_neg_float(params, "equipment_purchase")
    collect_invoice = bool(params["collect_invoice"])

    pnl = _compute_clinic_pnl(
        cash_sales=cash_sales,
        billed_invoice=billed_invoice,
        variable_costs=variable_costs,
        operating_expenses=operating_expenses,
    )
    accounts_receivable = 0.0 if collect_invoice else billed_invoice
    cf = compute_cash_flow_statement(
        net_income=pnl.net_profit,
        delta_ncwc=accounts_receivable,
        capex=equipment_purchase,
        debt_issued=bank_loan,
    )
    ending_cash = round(starting_cash + cf.change_in_cash, 2)
    bs = compute_balance_sheet(
        cash=ending_cash,
        accounts_receivable=accounts_receivable,
        ppe_net=equipment_purchase,
        long_term_debt=bank_loan,
        book_equity=round(starting_cash + pnl.net_profit, 2),
    )

    if collect_invoice:
        takeaway = (
            f"Collecting the ${billed_invoice:,.0f} invoice turned Accounts Receivable into bank cash "
            f"(Ending Cash ${ending_cash:,.0f}) without changing Accrual Profit (${pnl.net_profit:,.0f})."
        )
    else:
        takeaway = (
            f"The clinic earned ${pnl.net_profit:,.0f} in accrual profit, yet bank cash ended at "
            f"${ending_cash:,.0f} because ${accounts_receivable:,.0f} sits uncollected in Receivables and "
            f"${equipment_purchase:,.0f} funded diagnostic equipment."
        )

    return VisualSurfaceSnapshot(
        surface_id="surf.clinic_scenario",
        catalog_id=VISUAL_CATALOG_ID,
        mode="lesson",
        title="Clinic Cash vs. Accrual Profit",
        components=[
            VisualStage(
                id="stage_clinic",
                title="Clinic Cash vs. Accrual Profit",
                subtitle="Month 1 of a neighborhood clinic starting with $100,000 owner equity",
                mode="lesson",
                children=["metrics_clinic", "eq_clinic", "ctrl_clinic", "note_clinic"],
            ),
            MetricStrip(
                id="metrics_clinic",
                items=[
                    MetricItem(label="Ending Cash", value=computed_ref("/computed/ending_cash"), unit="USD"),
                    MetricItem(
                        label="Accrual Profit",
                        value=computed_ref("/computed/net_income"),
                        unit="USD",
                        tone="positive" if pnl.net_profit >= 0 else "negative",
                    ),
                    MetricItem(
                        label="Receivables (AR)",
                        value=computed_ref("/computed/accounts_receivable"),
                        unit="USD",
                        tone="warning" if accounts_receivable > 0 else "neutral",
                    ),
                    MetricItem(
                        label="Operating Cash Flow",
                        value=computed_ref("/computed/operating_cash_flow"),
                        unit="USD",
                        tone="positive" if cf.operating_cash_flow >= 0 else "negative",
                    ),
                ],
            ),
            EquationBar(
                id="eq_clinic",
                left_label="Total Assets",
                left_value=computed_ref("/computed/total_assets"),
                operator="=",
                right_terms=[
                    EquationTerm(label="Liabilities", value=computed_ref("/computed/total_liabilities")),
                    EquationTerm(label="Owner Equity", value=computed_ref("/computed/book_equity")),
                ],
                balanced=computed_ref("/computed/bs_balanced"),
            ),
            ControlGroup(
                id="ctrl_clinic",
                title="Test Month-1 Events",
                controls=[
                    VisualControl(
                        control_id="ctrl.billed_invoice",
                        control_kind="slider",
                        label="Billed Invoices ($)",
                        binding=input_ref("/inputs/billed_invoice"),
                        min_value=0.0,
                        max_value=max(50000.0, billed_invoice),
                        step=1000.0,
                        unit="USD",
                    ),
                    VisualControl(
                        control_id="ctrl.equipment_purchase",
                        control_kind="slider",
                        label="Equipment CapEx ($)",
                        binding=input_ref("/inputs/equipment_purchase"),
                        min_value=0.0,
                        max_value=max(40000.0, equipment_purchase),
                        step=1000.0,
                        unit="USD",
                    ),
                    VisualControl(
                        control_id="ctrl.collect_invoice",
                        control_kind="toggle",
                        label="Collect Billed Invoice Now",
                        binding=input_ref("/inputs/collect_invoice"),
                    ),
                ],
            ),
            Callout(
                id="note_clinic",
                tone="info" if collect_invoice else "warning",
                title="Why Cash and Profit Diverge",
                body=annotation_ref("/annotations/takeaway"),
            ),
        ],
        data_model=[
            DataModelEntry(path="/inputs/starting_cash", value=starting_cash),
            DataModelEntry(path="/inputs/bank_loan", value=bank_loan),
            DataModelEntry(path="/inputs/cash_sales", value=cash_sales),
            DataModelEntry(path="/inputs/billed_invoice", value=billed_invoice),
            DataModelEntry(path="/inputs/variable_costs", value=variable_costs),
            DataModelEntry(path="/inputs/operating_expenses", value=operating_expenses),
            DataModelEntry(path="/inputs/equipment_purchase", value=equipment_purchase),
            DataModelEntry(path="/inputs/collect_invoice", value=collect_invoice),
            DataModelEntry(path="/computed/revenue", value=pnl.revenue),
            DataModelEntry(path="/computed/contribution_margin", value=pnl.contribution_margin),
            DataModelEntry(path="/computed/breakeven_revenue", value=pnl.breakeven_revenue or 0.0),
            DataModelEntry(path="/computed/net_income", value=pnl.net_profit),
            DataModelEntry(path="/computed/accounts_receivable", value=bs.accounts_receivable),
            DataModelEntry(path="/computed/operating_cash_flow", value=cf.operating_cash_flow),
            DataModelEntry(path="/computed/investing_cash_flow", value=cf.investing_cash_flow),
            DataModelEntry(path="/computed/financing_cash_flow", value=cf.financing_cash_flow),
            DataModelEntry(path="/computed/change_in_cash", value=cf.change_in_cash),
            DataModelEntry(path="/computed/ending_cash", value=ending_cash),
            DataModelEntry(path="/computed/total_assets", value=bs.total_assets),
            DataModelEntry(path="/computed/total_liabilities", value=bs.total_liabilities),
            DataModelEntry(path="/computed/book_equity", value=bs.book_equity),
            DataModelEntry(path="/computed/bs_balanced", value=bs.balances),
            DataModelEntry(path="/annotations/takeaway", value=takeaway),
        ],
    )
