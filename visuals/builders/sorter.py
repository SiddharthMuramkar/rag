"""@macro builder for Class 1 — Real Filing Statement Sorter (KO & NFLX line items)."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from core.domain.visuals import (
    AnnotationBinding,
    Callout,
    ComputedBinding,
    ConceptSorter,
    ControlGroup,
    DataModelEntry,
    InputBinding,
    MetricItem,
    MetricStrip,
    SorterCardSpec,
    VisualControl,
    VisualStage,
    VisualSurfaceSnapshot,
)
from visuals.catalog import VISUAL_CATALOG_ID
from visuals.macros import macro
from visuals.validator import VisualValidationError

_BUCKETS: list[str] = ["Income Statement", "Balance Sheet", "Cash Flow Statement"]

_SORTER_PRESETS: dict[str, tuple[tuple[str, str, str], ...]] = {
    "KO": (
        ("card.revenues", "Net Operating Revenues ($37,266M)", "Income Statement"),
        ("card.cogs", "Cost of Goods Sold ($14,619M)", "Income Statement"),
        ("card.receivables", "Trade Accounts Receivable ($3,971M)", "Balance Sheet"),
        ("card.lt_debt", "Long-Term Debt ($27,516M)", "Balance Sheet"),
        ("card.capex", "Purchases of PP&E — CapEx (-$2,054M)", "Cash Flow Statement"),
        ("card.dividends", "Dividends Paid (-$6,845M)", "Cash Flow Statement"),
    ),
    "NFLX": (
        ("card.revenues", "Streaming Revenues ($20,156M)", "Income Statement"),
        ("card.interest", "Interest Expense ($626M)", "Income Statement"),
        ("card.deferred_rev", "Deferred Revenue ($925M)", "Balance Sheet"),
        ("card.content_assets", "Non-Current Content Assets ($24,505M)", "Balance Sheet"),
        ("card.content_adds", "Additions to Streaming Content (-$13,917M)", "Cash Flow Statement"),
        ("card.debt_proceeds", "Proceeds from Debt Issuance ($4,469M)", "Cash Flow Statement"),
    ),
}


@macro(
    name="statement_sorter",
    title="Classify Real Filing Line Items",
    summary="Sort 6 real Coca-Cola or Netflix 10-K items into Income Statement, Balance Sheet, or Cash Flow Statement.",
    mode="lesson",
    concept_ids=(
        "concept.income_statement",
        "concept.balance_sheet",
        "concept.cash_flow_statement",
        "concept.accounting_identity",
    ),
    default_params={
        "preset": "KO",
        "assignments": {},
    },
)
def build_statement_sorter(params: Mapping[str, Any]) -> VisualSurfaceSnapshot:
    """Build the Statement Sorter A2UI v1.0 VisualSurfaceSnapshot."""
    preset = str(params["preset"]).upper()
    if preset not in _SORTER_PRESETS:
        raise VisualValidationError([f"statement_sorter unsupported preset {preset!r}"])
    raw_assignments = params["assignments"]
    if not isinstance(raw_assignments, Mapping):
        raise VisualValidationError(["statement_sorter assignments must be a mapping"])

    items = _SORTER_PRESETS[preset]
    cards: list[SorterCardSpec] = []
    data_entries: list[DataModelEntry] = [DataModelEntry(path="/inputs/preset", value=preset)]

    sorted_count = 0
    correct_count = 0
    for card_id, label, expected_bucket in items:
        slug = card_id.split(".", 1)[1]
        input_path = f"/inputs/card_{slug}"
        cards.append(SorterCardSpec(card_id=card_id, label=label, binding=InputBinding(path=input_path)))
        chosen = raw_assignments.get(card_id, "")
        chosen_str = str(chosen) if chosen else ""
        data_entries.append(DataModelEntry(path=input_path, value=chosen_str))
        if chosen_str:
            sorted_count += 1
            if chosen_str == expected_bucket:
                correct_count += 1

    total_cards = len(items)
    accuracy_pct = round((correct_count / sorted_count * 100.0), 2) if sorted_count > 0 else 0.0
    if sorted_count == 0:
        feedback = (
            f"Assign each {preset} filing line item: flow of earned revenue/costs goes to Income Statement, "
            "point-in-time stocks go to Balance Sheet, and bank cash movements go to Cash Flow Statement."
        )
    elif correct_count == total_cards:
        feedback = f"All {total_cards} {preset} line items are placed in the right financial statement."
    else:
        feedback = (
            f"{correct_count} of {sorted_count} placed items match the {preset} Form 10-K. "
            "Check whether each line measures a period flow, a point-in-time balance, or a cash check."
        )

    data_entries.extend(
        [
            DataModelEntry(path="/computed/sorted_count", value=sorted_count),
            DataModelEntry(path="/computed/correct_count", value=correct_count),
            DataModelEntry(path="/computed/total_cards", value=total_cards),
            DataModelEntry(path="/computed/accuracy_pct", value=accuracy_pct),
            DataModelEntry(path="/annotations/sorter_feedback", value=feedback),
        ]
    )

    return VisualSurfaceSnapshot(
        surface_id="surf.statement_sorter",
        catalog_id=VISUAL_CATALOG_ID,
        mode="lesson",
        title=f"Statement Sorter — {preset} Form 10-K",
        components=[
            VisualStage(
                id="stage_sorter",
                title=f"Statement Sorter — {preset} Form 10-K",
                subtitle="Distinguish period earnings, point-in-time stock balances, and cash flows",
                mode="lesson",
                children=["metrics_sorter", "board_sorter", "ctrl_sorter", "note_sorter"],
            ),
            MetricStrip(
                id="metrics_sorter",
                items=[
                    MetricItem(label="Placed", value=ComputedBinding(path="/computed/sorted_count")),
                    MetricItem(label="Total Cards", value=ComputedBinding(path="/computed/total_cards")),
                    MetricItem(
                        label="Correct",
                        value=ComputedBinding(path="/computed/correct_count"),
                        tone="positive" if correct_count == total_cards else "neutral",
                    ),
                    MetricItem(label="Accuracy", value=ComputedBinding(path="/computed/accuracy_pct"), unit="%"),
                ],
            ),
            ConceptSorter(
                id="board_sorter",
                prompt=f"Place each {preset} 10-K line item into the statement where it belongs:",
                buckets=list(_BUCKETS),
                cards=cards,
            ),
            ControlGroup(
                id="ctrl_sorter",
                title="Filing Preset",
                controls=[
                    VisualControl(
                        control_id="ctrl.preset",
                        control_kind="segmented",
                        label="Company Filing",
                        binding=InputBinding(path="/inputs/preset"),
                        options=["KO", "NFLX"],
                    )
                ],
            ),
            Callout(
                id="note_sorter",
                tone="positive" if correct_count == total_cards else "info",
                title="Classification Check",
                body=AnnotationBinding(path="/annotations/sorter_feedback"),
            ),
        ],
        data_model=data_entries,
    )
