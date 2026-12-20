"""@macro builder for Class 1 Real-World Lab Workspaces (Lab 1.1 Cash Quality & Lab 1.2 Cleanup)."""

from __future__ import annotations

import math
from collections.abc import Mapping
from typing import Any

from core.domain.visuals import (
    ChartPointSpec,
    ChartSeries,
    ComparisonTable,
    ControlGroup,
    DataModelEntry,
    DecisionPrompt,
    FlowLinkSpec,
    MetricItem,
    MetricStrip,
    TableRowSpec,
    VisualControl,
    VisualStage,
    VisualSurfaceSnapshot,
)
from visuals.builders.lab_data import LAB_COMPANIES, compute_lab_diagnostics
from visuals.catalog import VISUAL_CATALOG_ID
from visuals.macros import macro
from visuals.pointers import computed_ref, input_ref
from visuals.validator import VisualValidationError

_LAB_ALIASES: dict[str, str] = {
    "lab.1_1": "lab.1_1",
    "lab_1_1": "lab.1_1",
    "lab.1_2": "lab.1_2",
    "lab_1_2": "lab.1_2",
}
_LAB_TITLES: dict[str, str] = {
    "lab.1_1": "Lab 1.1 · Real-Filing Cash Quality & Earning Power",
    "lab.1_2": "Lab 1.2 · Economic Cleanup & Downside Resilience",
}
_LAB_SHORT_LABELS: dict[str, str] = {
    "lab.1_1": "Lab 1.1",
    "lab.1_2": "Lab 1.2",
}
_PRESET_DEFAULTS: dict[str, tuple[float, float]] = {
    "Base Filing": (0.0, 0.0),
    "Downside -20%": (-20.0, 0.0),
    "Rate Shock +200bps": (0.0, 200.0),
}
_VERDICT_OPTIONS: tuple[str, ...] = (
    "Quality Compounder",
    "Capital-Intensive Cyclical",
    "Leverage / Accounting Watch",
)
_TABLE_ROWS: tuple[tuple[str, str, str], ...] = (
    ("row.revenue", "Revenue", "/computed/revenue"),
    ("row.ebit", "Adjusted Operating Income (EBIT)", "/computed/ebit"),
    ("row.net_income", "Net Income", "/computed/net_income"),
    ("row.ocf", "Operating Cash Flow (OCF)", "/computed/ocf"),
    ("row.fcf", "Free Cash Flow (OCF - CapEx)", "/computed/fcf"),
    ("row.fcf_ex_sbc", "FCF ex-SBC", "/computed/fcf_ex_sbc"),
    ("row.net_debt", "Net Debt incl. Leases", "/computed/net_debt_leases"),
)
_WATERFALL_POINTS: tuple[tuple[str, str, str], ...] = (
    ("Net Income", "/computed/net_income", "total"),
    ("Non-Cash & WC", "/computed/ni_to_ocf_bridge", "delta"),
    ("OCF", "/computed/ocf", "subtotal"),
    ("CapEx", "/computed/capex_outflow", "delta"),
    ("FCF", "/computed/fcf", "subtotal"),
    ("SBC", "/computed/sbc_deduction", "delta"),
    ("FCF ex-SBC", "/computed/fcf_ex_sbc", "total"),
)


@macro(
    name="lab_workspace",
    title="Real-World Lab Financial Workspace",
    summary="Interactive SEC 10-K lab workspace with presets, taggable filing lines, cash-conversion waterfall, and verdict commitment.",
    mode="lab",
    concept_ids=(
        "concept.cash_flows_vs_earnings",
        "concept.rd_and_lease_capitalization",
        "concept.roe_and_roic",
        "concept.accounting_ratios",
    ),
    default_params={
        "lab_id": "lab.1_1",
        "company": "COST",
        "scenario_preset": "Base Filing",
        "revenue_shock_pct": None,
        "rd_amort_life": 5,
        "post_asc842": True,
        "verdict": "Quality Compounder",
        "falsifier": "",
    },
    pending_hooks=(),
)
def build_lab_workspace(params: Mapping[str, Any]) -> VisualSurfaceSnapshot:
    """Build the Class 1 Real-World Lab A2UI v1.0 VisualSurfaceSnapshot (mode='lab')."""
    raw_lab_id = str(params["lab_id"])
    lab_id = _LAB_ALIASES.get(raw_lab_id)
    if lab_id is None:
        raise VisualValidationError([f"lab_workspace unsupported lab_id {raw_lab_id!r}"])
    company = str(params["company"]).upper()
    if company not in LAB_COMPANIES:
        raise VisualValidationError([f"lab_workspace unsupported company {company!r}"])
    preset = str(params["scenario_preset"])
    if preset not in _PRESET_DEFAULTS:
        raise VisualValidationError([f"lab_workspace unsupported scenario_preset {preset!r}"])

    preset_shock, preset_rate_bump = _PRESET_DEFAULTS[preset]
    raw_shock = params["revenue_shock_pct"]
    if raw_shock is None:
        revenue_shock_pct = preset_shock
    elif isinstance(raw_shock, bool) or not isinstance(raw_shock, (int, float)):
        raise VisualValidationError(["lab_workspace revenue_shock_pct must be numeric"])
    else:
        revenue_shock_pct = float(raw_shock)
    if not (-30.0 <= revenue_shock_pct <= 0.0):
        raise VisualValidationError(["lab_workspace revenue_shock_pct must be between -30.0 and 0.0"])

    raw_life = params["rd_amort_life"]
    if (
        isinstance(raw_life, bool)
        or not isinstance(raw_life, (int, float))
        or not math.isfinite(float(raw_life))
        or not (1 <= int(raw_life) <= 50)
    ):
        raise VisualValidationError(["lab_workspace rd_amort_life must be an integer between 1 and 50"])
    rd_amort_life = int(raw_life)
    post_asc842 = bool(params["post_asc842"])
    verdict, falsifier = str(params["verdict"]), str(params["falsifier"])

    base = LAB_COMPANIES[company]
    diag = compute_lab_diagnostics(
        base,
        revenue_shock_pct=revenue_shock_pct,
        rate_bump_bps=preset_rate_bump,
        rd_amort_life=rd_amort_life,
        post_asc842=post_asc842,
    )
    lab_title = _LAB_TITLES[lab_id]
    lab_short = _LAB_SHORT_LABELS[lab_id]
    waterfall_deltas: dict[str, float] = {
        "ni_to_ocf_bridge": round(float(diag["ocf"]) - float(diag["net_income"]), 2),
        "capex_outflow": round(float(diag["fcf"]) - float(diag["ocf"]), 2),
        "sbc_deduction": round(float(diag["fcf_ex_sbc"]) - float(diag["fcf"]), 2),
    }

    return VisualSurfaceSnapshot(
        surface_id=f"surf.{lab_id}_{company.lower()}",
        catalog_id=VISUAL_CATALOG_ID,
        mode="lab",
        title=f"{lab_title} — {base.name} ({base.ticker})",
        components=[
            VisualStage(
                id="stage_lab",
                title=f"{lab_title} — {base.name} ({base.ticker})",
                subtitle=f"{base.filing_label} · {base.sector_note}",
                mode="lab",
                children=["metrics_lab", "tbl_lab", "chart_lab", "ctrl_lab", "decision_lab"],
            ),
            MetricStrip(
                id="metrics_lab",
                items=[
                    MetricItem(
                        label="After-Tax ROIC",
                        value=computed_ref("/computed/roic_after_tax_pct"),
                        unit="%",
                        tone="positive" if float(diag["roic_after_tax_pct"]) >= 12.0 else "neutral",
                    ),
                    MetricItem(label="FCF / Net Income", value=computed_ref("/computed/fcf_to_ni_pct"), unit="%"),
                    MetricItem(
                        label="FCF ex-SBC ($M)",
                        value=computed_ref("/computed/fcf_ex_sbc"),
                        unit="$M",
                        tone="positive" if float(diag["fcf_ex_sbc"]) >= 0 else "negative",
                    ),
                    MetricItem(label="All-In Coverage", value=computed_ref("/computed/all_in_coverage"), unit="x"),
                ],
            ),
            ComparisonTable(
                id="tbl_lab",
                title="Audited SEC Filing Lines (Click to Tag Evidence)",
                columns=["SEC Line Item ($M)", f"{base.ticker} ({preset})"],
                rows=[
                    TableRowSpec(row_id=rid, label=lbl, cells=[computed_ref(path)], taggable=True)
                    for rid, lbl, path in _TABLE_ROWS
                ],
                flow_links=[
                    FlowLinkSpec(from_row_id="row.net_income", to_row_id="row.ocf", label="Cash Conversion"),
                    FlowLinkSpec(from_row_id="row.ocf", to_row_id="row.fcf", label="Less CapEx"),
                ],
            ),
            ChartSeries(
                id="chart_lab",
                title="Earnings -> OCF -> FCF -> FCF ex-SBC Bridge ($M)",
                chart_mode="waterfall",
                points=[
                    ChartPointSpec(label=lbl, value=computed_ref(p), series=kind) for lbl, p, kind in _WATERFALL_POINTS
                ],
            ),
            ControlGroup(
                id="ctrl_lab",
                title="Lab Controls & Scenario Presets",
                controls=[
                    VisualControl(
                        control_id="ctrl.lab_preset",
                        control_kind="preset",
                        label="Scenario Preset",
                        binding=input_ref("/inputs/scenario_preset"),
                        options=list(_PRESET_DEFAULTS),
                    ),
                    VisualControl(
                        control_id="ctrl.lab_company",
                        control_kind="segmented",
                        label="Company Filing",
                        binding=input_ref("/inputs/company"),
                        options=list(LAB_COMPANIES),
                    ),
                    VisualControl(
                        control_id="ctrl.lab_rev_shock",
                        control_kind="slider",
                        label="Revenue Stress (%)",
                        binding=input_ref("/inputs/revenue_shock_pct"),
                        min_value=-30.0,
                        max_value=0.0,
                        step=5.0,
                        unit="%",
                    ),
                    VisualControl(
                        control_id="ctrl.lab_rd_life",
                        control_kind="slider",
                        label="R&D Amort. Life (Yrs)",
                        binding=input_ref("/inputs/rd_amort_life"),
                        min_value=3.0,
                        max_value=10.0,
                        step=1.0,
                        unit="yrs",
                    ),
                    VisualControl(
                        control_id="ctrl.lab_asc842",
                        control_kind="toggle",
                        label="Post-ASC 842 Lease Hygiene",
                        binding=input_ref("/inputs/post_asc842"),
                    ),
                ],
            ),
            DecisionPrompt(
                id="decision_lab",
                prompt=f"Commit your {lab_short} verdict for {base.ticker} and name one metric that would falsify it:",
                verdict_options=list(_VERDICT_OPTIONS),
                verdict_binding=input_ref("/inputs/verdict"),
                evidence_paths=[
                    computed_ref("/computed/roic_after_tax_pct"),
                    computed_ref("/computed/fcf_to_ni_pct"),
                    computed_ref("/computed/all_in_coverage"),
                ],
                falsifier_binding=input_ref("/inputs/falsifier"),
                action_name="commit_lab_verdict",
            ),
        ],
        data_model=[
            DataModelEntry(path="/inputs/lab_id", value=lab_id),
            DataModelEntry(path="/inputs/company", value=company),
            DataModelEntry(path="/inputs/scenario_preset", value=preset),
            DataModelEntry(path="/inputs/revenue_shock_pct", value=revenue_shock_pct),
            DataModelEntry(path="/inputs/rd_amort_life", value=rd_amort_life),
            DataModelEntry(path="/inputs/post_asc842", value=post_asc842),
            DataModelEntry(path="/inputs/verdict", value=verdict),
            DataModelEntry(path="/inputs/falsifier", value=falsifier),
            *[DataModelEntry(path=f"/computed/{k}", value=v) for k, v in diag.items()],
            *[DataModelEntry(path=f"/computed/{k}", value=v) for k, v in waterfall_deltas.items()],
        ],
    )
