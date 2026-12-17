"""Reviewed lesson exercises assembled into the existing A2UI catalog."""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from ragbot.a2ui_composer import _surface_messages, validate_messages
from ragbot.a2ui_contract import WIDGETS_SURFACE_ID
from ragbot.course.guided_cases import (
    CLINIC_INVOICE,
    CLINIC_INVOICE_STEP_ID,
    CaseQuestion,
    clinic_invoice_snapshot,
    guided_case_for,
)
from ragbot.course.models import WidgetInteractionEvent


def _question_widget(
    question: CaseQuestion,
    *,
    transfer: bool,
    scenario: str = "",
    source_id: str | None = None,
) -> dict[str, Any]:
    prefix = "transfer" if transfer else "guided"
    return {
        "id": prefix,
        "component": "PredictCheckCard",
        "mode": "predict",
        "title": "Try it somewhere new" if transfer else "Make a prediction",
        "prompt": question.prompt,
        "scenario": scenario,
        "options": [
            {"id": f"{prefix}-{index}", "label": chr(65 + index), "text": option}
            for index, option in enumerate(question.options)
        ],
        "correctOptionId": f"{prefix}-{question.correct_index}",
        "revealExplanation": question.explanation,
        **({"sourceChunkId": source_id} if source_id else {}),
    }


def _clinic_statements(source_id: str | None) -> dict[str, Any]:
    invoice = CLINIC_INVOICE
    unpaid = clinic_invoice_snapshot(False)

    def row(key: str, label: str, value: float, *, total: bool = False) -> dict[str, Any]:
        return {"key": key, "label": label, "values": [value, value], **({"role": "total"} if total else {})}

    periods = ["Paid next month", "Your scenario"]
    return {
        "id": "clinic",
        "component": "FinancialStatementViewer",
        "companyName": "Your clinic",
        "filingBadge": "Fictional practice case",
        "isIllustrative": True,
        "unitLabel": "USD for the month",
        "mode": "what_if",
        "prompt": "Change when the customer pays. Follow the invoice through all three statements.",
        "explanation": "Payment changes bank cash and what you are owed. Profit stays the same.",
        "scenarioKey": "clinic-invoice",
        "scenarioBaseline": {
            "revenue": invoice.cash_sales + invoice.invoice_amount,
            "cogs": 0,
            "sga": invoice.operating_costs,
            "depreciation": 0,
            "interestExpense": 0,
            "taxRate": 0,
            "beginningCash": invoice.opening_cash,
            "beginningPpe": 0,
            "beginningDebt": 0,
            "beginningEquity": invoice.opening_cash,
            "inventoryIncrease": 0,
            "upfrontGiftCardsCash": 0,
            "capex": invoice.equipment_spending,
            "dividends": 0,
        },
        "drivers": [
            {
                "key": "creditSalesUncollected",
                "label": "When does the customer pay?",
                "value": invoice.invoice_amount,
                "min": 0,
                "max": invoice.invoice_amount,
                "step": invoice.invoice_amount,
                "unit": "USD",
            }
        ],
        "statements": [
            {
                "id": "income",
                "label": "Income statement",
                "periods": periods,
                "rows": [
                    row("revenue", "Work earned", invoice.cash_sales + invoice.invoice_amount),
                    row("sga", "Operating costs", invoice.operating_costs),
                    row("profit", "Profit", unpaid.profit, total=True),
                ],
            },
            {
                "id": "balance",
                "label": "Balance sheet",
                "periods": periods,
                "rows": [
                    row("cash", "Closing bank cash", unpaid.closing_cash),
                    row("ar", "Money customers owe", unpaid.receivables),
                    row("ppe_net", "Equipment", invoice.equipment_spending),
                    row("total_assets", "Total assets", unpaid.assets, total=True),
                    row("book_equity", "Owner equity", unpaid.equity),
                ],
            },
            {
                "id": "cash-flow",
                "label": "Cash flow statement",
                "periods": periods,
                "rows": [
                    row("opening_cash", "Opening bank cash", invoice.opening_cash),
                    row("cfo", "Cash from operations", unpaid.operating_cash_flow),
                    row("cfi", "Cash spent on equipment", unpaid.investing_cash_flow),
                    row("cash", "Closing bank cash", unpaid.closing_cash, total=True),
                ],
            },
        ],
        **({"sourceChunkIds": [source_id]} if source_id else {}),
    }


def clinic_cash_bridge(source_ids: Sequence[str]) -> dict[str, Any]:
    """The exact bank arithmetic shown when the learner asks about the clinic's numbers."""
    invoice = CLINIC_INVOICE
    closing = clinic_invoice_snapshot(False)
    steps = [
        ("opening", "Cash in the bank at the start", invoice.opening_cash, "start", "This is the opening balance."),
        ("received", "Cash received for visits", invoice.cash_sales, "add", "Only add the amount actually received."),
        ("running", "Cash paid to run the clinic", invoice.operating_costs, "subtract", "Subtract the bills paid."),
        (
            "equipment",
            "Cash paid for equipment",
            invoice.equipment_spending,
            "subtract",
            "The purchase used bank cash.",
        ),
        ("closing", "Cash in the bank at the end", closing.closing_cash, "total", "The unpaid invoice stays separate."),
    ]
    return {
        "component": "FinancialStatementBridge",
        "title": "How the bank balance changed",
        "subtitle": "The clinic paid bills and bought equipment while it waited for the customer to pay.",
        "unit": "USD",
        "modeLabel": "Bank cash",
        "experimentPrompt": "Follow the money that moved this month.",
        "steps": [
            {"id": key, "label": label, "amount": amount, "kind": kind, "explanation": explanation}
            for key, label, amount, kind, explanation in steps
        ],
        "sourceChunkIds": list(source_ids),
    }


def guided_surface(
    messages: list[dict[str, Any]],
    step_id: str,
    *,
    tried: bool,
    excerpt_ids: Sequence[str],
) -> list[dict[str, Any]]:
    """Keep a supported lesson visual and pair it with a reviewed prediction or transfer."""
    case = guided_case_for(step_id)
    if case is None:
        return messages
    source_id = excerpt_ids[0] if excerpt_ids else None
    scenario = case.hook
    if step_id == CLINIC_INVOICE_STEP_ID:
        invoice = CLINIC_INVOICE
        scenario = (
            f"The clinic starts with ${invoice.opening_cash:,}. It receives ${invoice.cash_sales:,} in cash sales, "
            f"sends a ${invoice.invoice_amount:,} invoice, pays ${invoice.operating_costs:,} in running costs, "
            f"and spends ${invoice.equipment_spending:,} on equipment."
        )
    question = _question_widget(
        case.transfer if tried else case.practice,
        transfer=tried,
        scenario="" if tried else scenario,
        source_id=source_id,
    )
    if step_id == CLINIC_INVOICE_STEP_ID:
        content = [_clinic_statements(source_id), question] if tried else [question]
    else:
        # Keep the original visual and the reviewed exercise on the same turn.
        content = [dict(component) for component in messages[1]["updateComponents"]["components"]]
        old_root = (
            content[0]
            if content[0]["id"] == "root"
            else next(component for component in content if component["id"] == "root")
        )
        if not tried and old_root["component"] in {
            "ClassifySortActivity",
            "ConceptQuizCard",
            "FinancialStatementViewer",
        }:
            return messages
        if old_root["component"] == "PredictCheckCard":
            content = [question]
        else:
            old_root["id"] = "lesson_visual"
            content.append(question)
    if len(content) == 1:
        surface = [{**content[0], "id": "root"}]
    else:
        children = (
            ["clinic", question["id"]] if step_id == CLINIC_INVOICE_STEP_ID else ["lesson_visual", question["id"]]
        )
        surface = [{"id": "root", "component": "Column", "children": children}, *content]
    resolved = _surface_messages(WIDGETS_SURFACE_ID, surface)
    validate_messages(resolved)
    return resolved


def reviewed_interaction(step_id: str, event: WidgetInteractionEvent) -> WidgetInteractionEvent:
    """Recompute what the learner sent from the approved practice data."""
    if step_id == CLINIC_INVOICE_STEP_ID and event.interaction_type == "statement_what_if":
        outstanding = event.inputs.get("creditSalesUncollected")
        if type(outstanding) not in (int, float) or outstanding not in (0, CLINIC_INVOICE.invoice_amount):
            raise ValueError("Choose whether the clinic invoice was paid this month.")
        paid = outstanding == 0
        result = clinic_invoice_snapshot(paid)
        baseline = clinic_invoice_snapshot(False)
        return event.model_copy(
            update={
                "summary": (
                    f"The customer pays {'this month' if paid else 'next month'}. "
                    f"Bank cash is ${result.closing_cash:,.0f}. Profit is ${result.profit:,.0f}."
                ),
                "inputs": {"creditSalesUncollected": outstanding},
                "outputs": {
                    "net_income": result.profit,
                    "operating_cash_flow": result.operating_cash_flow,
                    "end_cash": result.closing_cash,
                    "is_correct": 1.0,
                },
                "baseline_outputs": {
                    "net_income": baseline.profit,
                    "operating_cash_flow": baseline.operating_cash_flow,
                    "end_cash": baseline.closing_cash,
                },
            }
        )
    option_id = event.inputs.get("selected_option_id")
    case = guided_case_for(step_id)
    if case is None or event.interaction_type != "predict_answer" or not isinstance(option_id, str):
        return event
    prefix, _, index = option_id.partition("-")
    if prefix not in {"guided", "transfer"}:
        return event
    question = case.transfer if prefix == "transfer" else case.practice
    if index not in {str(i) for i in range(len(question.options))}:
        raise ValueError("That practice answer is no longer available. Choose an option from this exercise.")
    chosen = int(index)
    correct = chosen == question.correct_index
    return event.model_copy(
        update={
            "summary": f"Selected {question.options[chosen]} {'(correct)' if correct else '(incorrect)'}.",
            "inputs": {"selected_option_id": option_id},
            "outputs": {"is_correct": float(correct)},
            "baseline_outputs": {},
        }
    )
