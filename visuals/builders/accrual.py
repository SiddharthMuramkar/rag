"""@macro builder for Class 1 — 4-Quarter Accrual Profit vs. Free Cash Flow Convergence."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from core.domain.visuals import (
    AnnotationBinding,
    Callout,
    ChartMode,
    ChartPointSpec,
    ChartSeries,
    ComputedBinding,
    ControlGroup,
    DataModelEntry,
    InputBinding,
    MetricItem,
    MetricStrip,
    VisualControl,
    VisualStage,
    VisualSurfaceSnapshot,
)
from core.finance import compute_cash_flow_statement, compute_income_statement
from visuals.catalog import VISUAL_CATALOG_ID
from visuals.macros import macro
from visuals.validator import VisualValidationError

_QUARTER_REVENUES: tuple[float, ...] = (30000.0, 35000.0, 40000.0, 45000.0)
_QUARTER_OPEX: tuple[float, ...] = (12000.0, 14000.0, 16000.0, 18000.0)


@macro(
    name="accrual_vs_cash",
    title="Accrual Profit vs. Cash Flow Over 4 Quarters",
    summary="Shows single-quarter timing divergence from receivables and upfront CapEx, followed by exact 4-quarter convergence.",
    mode="lesson",
    concept_ids=(
        "concept.accrual_vs_cash",
        "concept.revenue_recognition",
        "concept.working_capital",
        "concept.depreciation_amortization",
    ),
    default_params={
        "view_mode": "grouped",
        "upfront_equipment": 15000.0,
        "collection_lag_quarters": 1,
    },
)
def build_accrual_vs_cash(params: Mapping[str, Any]) -> VisualSurfaceSnapshot:
    """Build the 4-quarter Accrual vs Cash convergence A2UI v1.0 VisualSurfaceSnapshot."""
    view_mode = str(params["view_mode"])
    if view_mode not in ("grouped", "waterfall"):
        raise VisualValidationError([f"accrual_vs_cash view_mode must be 'grouped' or 'waterfall' (got {view_mode!r})"])
    chart_mode: ChartMode = view_mode  # type: ignore[assignment]

    raw_eq = params["upfront_equipment"]
    if isinstance(raw_eq, bool) or not isinstance(raw_eq, (int, float)) or float(raw_eq) < 0:
        raise VisualValidationError(["accrual_vs_cash upfront_equipment must be a non-negative number"])
    upfront_equipment = float(raw_eq)

    raw_lag = params["collection_lag_quarters"]
    if isinstance(raw_lag, str) and raw_lag.isdigit():
        collection_lag = int(raw_lag)
    elif not isinstance(raw_lag, bool) and isinstance(raw_lag, int):
        collection_lag = raw_lag
    else:
        raise VisualValidationError(["accrual_vs_cash collection_lag_quarters must be 0 or 1"])
    if collection_lag not in (0, 1):
        raise VisualValidationError(["accrual_vs_cash collection_lag_quarters must be 0 or 1"])

    quarterly_dep = upfront_equipment / 4.0
    prior_ar = 0.0
    ni_list: list[float] = []
    fcf_list: list[float] = []

    for idx, (rev, opex) in enumerate(zip(_QUARTER_REVENUES, _QUARTER_OPEX, strict=True), start=1):
        ending_ar = (rev * 0.5) if (collection_lag == 1 and idx < 4) else 0.0
        delta_ar = ending_ar - prior_ar
        prior_ar = ending_ar
        capex = upfront_equipment if idx == 1 else 0.0

        pnl = compute_income_statement(revenue=rev, cogs=0.0, sga=opex, depreciation=quarterly_dep, tax_rate=0.0)
        cf = compute_cash_flow_statement(
            net_income=pnl.net_income,
            depreciation=quarterly_dep,
            delta_ncwc=delta_ar,
            capex=capex,
        )
        ni_list.append(pnl.net_income)
        fcf_list.append(cf.free_cash_flow)

    cum_ni = round(sum(ni_list), 2)
    cum_fcf = round(sum(fcf_list), 2)

    if chart_mode == "grouped":
        points = [
            ChartPointSpec(
                label=f"Q{i}", value=ComputedBinding(path=f"/computed/q{i}_net_income"), series="Accrual Profit"
            )
            for i in range(1, 5)
        ] + [
            ChartPointSpec(label=f"Q{i}", value=ComputedBinding(path=f"/computed/q{i}_fcf"), series="Free Cash Flow")
            for i in range(1, 5)
        ]
    else:
        points = [
            ChartPointSpec(label="Q1 FCF", value=ComputedBinding(path="/computed/q1_fcf")),
            ChartPointSpec(label="Q2 FCF", value=ComputedBinding(path="/computed/q2_fcf")),
            ChartPointSpec(label="Q3 FCF", value=ComputedBinding(path="/computed/q3_fcf")),
            ChartPointSpec(label="Q4 FCF", value=ComputedBinding(path="/computed/q4_fcf")),
            ChartPointSpec(label="4Q Cumulative Profit", value=ComputedBinding(path="/computed/cum_net_income")),
        ]

    note = (
        f"In Q1, upfront CapEx (${upfront_equipment:,.0f}) and receivable timing push Free Cash Flow to "
        f"${fcf_list[0]:,.0f} vs. ${ni_list[0]:,.0f} Accrual Profit. Over all 4 quarters, both converge "
        f"exactly to ${cum_ni:,.0f}."
    )

    return VisualSurfaceSnapshot(
        surface_id="surf.accrual_vs_cash",
        catalog_id=VISUAL_CATALOG_ID,
        mode="lesson",
        title="Accrual Profit vs. Cash Flow Over 4 Quarters",
        components=[
            VisualStage(
                id="stage_accrual",
                title="Accrual Profit vs. Cash Flow Over 4 Quarters",
                subtitle="Timing drives quarterly gaps; multi-period cash and profit converge",
                mode="lesson",
                children=["metrics_accrual", "chart_accrual", "ctrl_accrual", "note_accrual"],
            ),
            MetricStrip(
                id="metrics_accrual",
                items=[
                    MetricItem(
                        label="Q1 Accrual Profit", value=ComputedBinding(path="/computed/q1_net_income"), unit="USD"
                    ),
                    MetricItem(
                        label="Q1 Free Cash Flow",
                        value=ComputedBinding(path="/computed/q1_fcf"),
                        unit="USD",
                        tone="negative" if fcf_list[0] < 0 else "positive",
                    ),
                    MetricItem(
                        label="4Q Cumulative Profit",
                        value=ComputedBinding(path="/computed/cum_net_income"),
                        unit="USD",
                        tone="positive",
                    ),
                    MetricItem(
                        label="4Q Cumulative FCF",
                        value=ComputedBinding(path="/computed/cum_fcf"),
                        unit="USD",
                        tone="positive",
                    ),
                ],
            ),
            ChartSeries(
                id="chart_accrual",
                title="Quarterly Accrual Profit vs. Free Cash Flow ($)",
                chart_mode=chart_mode,
                points=points,
            ),
            ControlGroup(
                id="ctrl_accrual",
                title="Adjust Cash Timing Drivers",
                controls=[
                    VisualControl(
                        control_id="ctrl.view_mode",
                        control_kind="segmented",
                        label="Chart View",
                        binding=InputBinding(path="/inputs/view_mode"),
                        options=["grouped", "waterfall"],
                    ),
                    VisualControl(
                        control_id="ctrl.upfront_equipment",
                        control_kind="slider",
                        label="Q1 Equipment CapEx ($)",
                        binding=InputBinding(path="/inputs/upfront_equipment"),
                        min_value=0.0,
                        max_value=40000.0,
                        step=5000.0,
                        unit="USD",
                    ),
                    VisualControl(
                        control_id="ctrl.collection_lag_quarters",
                        control_kind="segmented",
                        label="Receivables Lag (Qtrs)",
                        binding=InputBinding(path="/inputs/collection_lag_quarters"),
                        options=["0", "1"],
                    ),
                ],
            ),
            Callout(
                id="note_accrual",
                tone="info",
                title="Timing vs. Economics",
                body=AnnotationBinding(path="/annotations/convergence_note"),
            ),
        ],
        data_model=[
            DataModelEntry(path="/inputs/view_mode", value=view_mode),
            DataModelEntry(path="/inputs/upfront_equipment", value=upfront_equipment),
            DataModelEntry(path="/inputs/collection_lag_quarters", value=str(collection_lag)),
            DataModelEntry(path="/computed/q1_net_income", value=ni_list[0]),
            DataModelEntry(path="/computed/q2_net_income", value=ni_list[1]),
            DataModelEntry(path="/computed/q3_net_income", value=ni_list[2]),
            DataModelEntry(path="/computed/q4_net_income", value=ni_list[3]),
            DataModelEntry(path="/computed/q1_fcf", value=fcf_list[0]),
            DataModelEntry(path="/computed/q2_fcf", value=fcf_list[1]),
            DataModelEntry(path="/computed/q3_fcf", value=fcf_list[2]),
            DataModelEntry(path="/computed/q4_fcf", value=fcf_list[3]),
            DataModelEntry(path="/computed/cum_net_income", value=cum_ni),
            DataModelEntry(path="/computed/cum_fcf", value=cum_fcf),
            DataModelEntry(path="/annotations/convergence_note", value=note),
        ],
    )
