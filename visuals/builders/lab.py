"""@macro builder for Class 1 Real-World Lab Workspaces (Lab 1.1 Cash Quality & Lab 1.2 Cleanup)."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from core.domain.visuals import (
    ChartPointSpec,
    ChartSeries,
    ComparisonTable,
    ComputedBinding,
    ControlGroup,
    DataModelEntry,
    DecisionPrompt,
    FlowLinkSpec,
    InputBinding,
    MetricItem,
    MetricStrip,
    TableRowSpec,
    VisualControl,
    VisualStage,
    VisualSurfaceSnapshot,
)
from core.finance import compute_accounting_ratios, compute_rd_capitalization
from visuals.builders.lab_data import LAB_COMPANIES, LabCompanyBaseline
from visuals.catalog import VISUAL_CATALOG_ID
from visuals.macros import macro
from visuals.validator import VisualValidationError

_LAB_TITLES: dict[str, str] = {
    "lab_1_1": "Lab 1.1 · Real-Filing Cash Quality & Earning Power",
    "lab_1_2": "Lab 1.2 · Economic Cleanup & Downside Resilience",
}

_PRESET_DEFAULTS: dict[str, tuple[float, float]] = {
    "Base Filing": (0.0, 0.0),
    "Downside -20%": (-20.0, 0.0),
    "Rate Shock +200bps": (0.0, 200.0),
}

_VERDICT_OPTIONS: list[str] = [
    "Quality Compounder",
    "Capital-Intensive Cyclical",
    "Leverage / Accounting Watch",
]


def _compute_lab_diagnostics(
    base: LabCompanyBaseline,
    *,
    revenue_shock_pct: float,
    rate_bump_bps: float,
    rd_amort_life: int,
    post_asc842: bool,
) -> dict[str, float | str]:
    """Compute Real-World Lab 1.1 & 1.2 deterministic diagnostics from audited SEC 10-K inputs.

    HOOK(#89): Delegate FCF conversion, payout sustainability, and all-in coverage checks to
    `core.finance.lab_checks` once issue #89 lands on `feat/diversified-v2`.
    """
    shock = revenue_shock_pct / 100.0
    total_costs = base.revenue - base.ebit
    var_costs = total_costs * base.variable_cost_share
    stressed_rev = round(max(1.0, base.revenue * (1.0 + shock)), 2)
    stressed_ebit = round(stressed_rev - var_costs * (1.0 + shock) - (total_costs - var_costs), 2)

    rd_asset, rd_ebit_adj = 0.0, 0.0
    if base.current_rd > 0 and base.past_rd_by_year:
        rd_res = compute_rd_capitalization(
            base.current_rd,
            base.past_rd_by_year,
            rd_amort_life,
            stated_ebit=stressed_ebit,
            stated_book_equity=base.book_equity,
        )
        rd_asset, rd_ebit_adj = rd_res.unamortized_research_asset, rd_res.net_rd_adjustment

    adj_ebit = round(stressed_ebit + rd_ebit_adj, 2)
    adj_equity = round(base.book_equity + rd_asset, 2)
    total_debt = round(
        base.financial_debt + (base.lease_liabilities if post_asc842 else base.lease_liabilities * 2.0), 2
    )
    net_debt_leases = round(total_debt - base.cash_and_st, 2)

    ebit_delta = stressed_ebit - base.ebit
    stressed_ni = round(base.net_income + ebit_delta * (1.0 - base.tax_rate), 2)
    stressed_ocf = round(base.ocf + ebit_delta * (1.0 - base.tax_rate), 2)
    fcf = round(stressed_ocf - base.capex, 2)
    fcf_ex_sbc = round(fcf - base.sbc, 2)
    fcf_to_ni_pct = round((fcf / stressed_ni) * 100.0, 2) if abs(stressed_ni) > 1e-6 else 0.0

    ratios = compute_accounting_ratios(
        revenue=stressed_rev,
        ebit=adj_ebit,
        net_income=stressed_ni,
        depreciation=base.depreciation,
        interest_expense=base.stated_interest,
        tax_rate=base.tax_rate,
        book_equity=adj_equity,
        total_debt=total_debt,
        cash=base.cash_and_st,
    )
    all_in_int = (
        base.stated_interest
        + base.lease_imputed_interest
        + base.capitalized_interest
        + total_debt * (rate_bump_bps / 10000.0)
    )
    all_in_cov: float | str = round(adj_ebit / all_in_int, 2) if all_in_int > 0 else "N/A"
    return {
        "revenue": stressed_rev,
        "ebit": adj_ebit,
        "net_income": stressed_ni,
        "ocf": stressed_ocf,
        "fcf": fcf,
        "fcf_ex_sbc": fcf_ex_sbc,
        "fcf_to_ni_pct": fcf_to_ni_pct,
        "net_debt_leases": net_debt_leases,
        "roic_after_tax_pct": ratios.roic_after_tax_pct if ratios.roic_after_tax_pct is not None else 0.0,
        "all_in_coverage": all_in_cov,
    }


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
        "lab_id": "lab_1_1",
        "company": "COST",
        "scenario_preset": "Base Filing",
        "revenue_shock_pct": None,
        "rd_amort_life": 5,
        "post_asc842": True,
        "verdict": "Quality Compounder",
        "falsifier": "",
    },
    pending_hooks=("core.finance.lab_checks (#89)",),
)
def build_lab_workspace(params: Mapping[str, Any]) -> VisualSurfaceSnapshot:
    """Build the Class 1 Real-World Lab A2UI v1.0 VisualSurfaceSnapshot (mode='lab')."""
    lab_id = str(params["lab_id"])
    if lab_id not in _LAB_TITLES:
        raise VisualValidationError([f"lab_workspace unsupported lab_id {lab_id!r}"])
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

    raw_life = params["rd_amort_life"]
    if isinstance(raw_life, bool) or not isinstance(raw_life, (int, float)) or int(raw_life) < 1:
        raise VisualValidationError(["lab_workspace rd_amort_life must be a positive integer"])
    rd_amort_life = int(raw_life)
    post_asc842 = bool(params["post_asc842"])
    verdict, falsifier = str(params["verdict"]), str(params["falsifier"])

    base = LAB_COMPANIES[company]
    diag = _compute_lab_diagnostics(
        base,
        revenue_shock_pct=revenue_shock_pct,
        rate_bump_bps=preset_rate_bump,
        rd_amort_life=rd_amort_life,
        post_asc842=post_asc842,
    )
    lab_title = _LAB_TITLES[lab_id]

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
                        value=ComputedBinding(path="/computed/roic_after_tax_pct"),
                        unit="%",
                        tone="positive" if float(diag["roic_after_tax_pct"]) >= 12.0 else "neutral",
                    ),
                    MetricItem(
                        label="FCF / Net Income", value=ComputedBinding(path="/computed/fcf_to_ni_pct"), unit="%"
                    ),
                    MetricItem(
                        label="FCF ex-SBC ($M)",
                        value=ComputedBinding(path="/computed/fcf_ex_sbc"),
                        unit="$M",
                        tone="positive" if float(diag["fcf_ex_sbc"]) >= 0 else "negative",
                    ),
                    MetricItem(
                        label="All-In Coverage", value=ComputedBinding(path="/computed/all_in_coverage"), unit="x"
                    ),
                ],
            ),
            ComparisonTable(
                id="tbl_lab",
                title="Audited SEC Filing Lines (Click to Tag Evidence)",
                columns=["SEC Line Item ($M)", f"{base.ticker} ({preset})"],
                rows=[
                    TableRowSpec(
                        row_id="row.revenue",
                        label="Revenue",
                        cells=[ComputedBinding(path="/computed/revenue")],
                        taggable=True,
                    ),
                    TableRowSpec(
                        row_id="row.ebit",
                        label="Adjusted Operating Income (EBIT)",
                        cells=[ComputedBinding(path="/computed/ebit")],
                        taggable=True,
                    ),
                    TableRowSpec(
                        row_id="row.net_income",
                        label="Net Income",
                        cells=[ComputedBinding(path="/computed/net_income")],
                        taggable=True,
                    ),
                    TableRowSpec(
                        row_id="row.ocf",
                        label="Operating Cash Flow (OCF)",
                        cells=[ComputedBinding(path="/computed/ocf")],
                        taggable=True,
                    ),
                    TableRowSpec(
                        row_id="row.fcf",
                        label="Free Cash Flow (OCF - CapEx)",
                        cells=[ComputedBinding(path="/computed/fcf")],
                        taggable=True,
                    ),
                    TableRowSpec(
                        row_id="row.fcf_ex_sbc",
                        label="FCF ex-SBC",
                        cells=[ComputedBinding(path="/computed/fcf_ex_sbc")],
                        taggable=True,
                    ),
                    TableRowSpec(
                        row_id="row.net_debt",
                        label="Net Debt incl. Leases",
                        cells=[ComputedBinding(path="/computed/net_debt_leases")],
                        taggable=True,
                    ),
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
                    ChartPointSpec(label="Net Income", value=ComputedBinding(path="/computed/net_income")),
                    ChartPointSpec(label="OCF", value=ComputedBinding(path="/computed/ocf")),
                    ChartPointSpec(label="FCF", value=ComputedBinding(path="/computed/fcf")),
                    ChartPointSpec(label="FCF ex-SBC", value=ComputedBinding(path="/computed/fcf_ex_sbc")),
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
                        binding=InputBinding(path="/inputs/scenario_preset"),
                        options=list(_PRESET_DEFAULTS),
                    ),
                    VisualControl(
                        control_id="ctrl.lab_company",
                        control_kind="segmented",
                        label="Company Filing",
                        binding=InputBinding(path="/inputs/company"),
                        options=list(LAB_COMPANIES),
                    ),
                    VisualControl(
                        control_id="ctrl.lab_rev_shock",
                        control_kind="slider",
                        label="Revenue Stress (%)",
                        binding=InputBinding(path="/inputs/revenue_shock_pct"),
                        min_value=-40.0,
                        max_value=20.0,
                        step=5.0,
                        unit="%",
                    ),
                    VisualControl(
                        control_id="ctrl.lab_rd_life",
                        control_kind="slider",
                        label="R&D Amort. Life (Yrs)",
                        binding=InputBinding(path="/inputs/rd_amort_life"),
                        min_value=3.0,
                        max_value=10.0,
                        step=1.0,
                        unit="yrs",
                    ),
                    VisualControl(
                        control_id="ctrl.lab_asc842",
                        control_kind="toggle",
                        label="Post-ASC 842 Lease Hygiene",
                        binding=InputBinding(path="/inputs/post_asc842"),
                    ),
                ],
            ),
            DecisionPrompt(
                id="decision_lab",
                prompt=f"Commit your {lab_id.replace('_', ' ').upper()} verdict for {base.ticker} and name one metric that would falsify it:",
                verdict_options=list(_VERDICT_OPTIONS),
                verdict_binding=InputBinding(path="/inputs/verdict"),
                evidence_paths=[
                    ComputedBinding(path="/computed/roic_after_tax_pct"),
                    ComputedBinding(path="/computed/fcf_to_ni_pct"),
                    ComputedBinding(path="/computed/all_in_coverage"),
                ],
                falsifier_binding=InputBinding(path="/inputs/falsifier"),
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
        ],
    )
