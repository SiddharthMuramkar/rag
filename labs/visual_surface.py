"""A2UI v1.0 VisualSurfaceSnapshot builder for Lab 1.1 (strict 1_00-1_04a firewall, validated by visuals/)."""

from __future__ import annotations

from core.domain.visuals import (
    ChartPointSpec,
    ChartSeries,
    ComparisonTable,
    DataModelEntry,
    DecisionPrompt,
    FlowLinkSpec,
    MetricItem,
    MetricStrip,
    SemanticTone,
    TableRowSpec,
    VisualStage,
    VisualSurfaceSnapshot,
)
from labs.library import verify_company_lab1_1
from labs.library_models import Core8CompanyEntry
from labs.models import LabPhase1Inputs, LabWorkspaceData
from labs.phase1 import LAB1_1_VERDICT_OPTIONS
from visuals.catalog import VISUAL_CATALOG_ID
from visuals.pointers import computed_ref, input_ref
from visuals.validator import validate_snapshot

_TABLE_LINE_IDS: tuple[str, ...] = (
    "line.net_income",
    "line.operating_cash_flow",
    "line.capex",
    "line.dividends_paid",
    "line.buybacks",
    "line.bs_cash",
    "line.restricted_cash",
    "line.ending_cash_and_restricted",
)


def build_lab1_1_visual_surface(
    *,
    anchor: Core8CompanyEntry,
    peer: Core8CompanyEntry,
    workspace: LabWorkspaceData,
    inputs: LabPhase1Inputs,
) -> VisualSurfaceSnapshot:
    """Build and validate a Lab 1.1 A2UI v1.0 VisualSurfaceSnapshot across Anchor & Contrast Peer."""
    a_chk = verify_company_lab1_1(anchor)
    p_chk = verify_company_lab1_1(peer)
    lines_by_id = {line.line_id: line for line in workspace.filing_lines}

    table_rows: list[TableRowSpec] = []
    data_entries: list[DataModelEntry] = [
        DataModelEntry(path="/inputs/lab_id", value="lab.1_1"),
        DataModelEntry(path="/inputs/anchor_ticker", value=anchor.ticker),
        DataModelEntry(path="/inputs/peer_ticker", value=peer.ticker),
        DataModelEntry(path="/inputs/verdict", value=inputs.primary_call or ""),
        DataModelEntry(path="/inputs/falsifier", value=inputs.falsifier),
        DataModelEntry(path="/inputs/tagged_line_ids", value=list(inputs.tagged_line_ids)),
        DataModelEntry(
            path="/inputs/tagged_rows",
            value=[f"row.{lid.removeprefix('line.')}" for lid in inputs.tagged_line_ids],
        ),
        DataModelEntry(path="/annotations/labels/ocf_to_net_income_pct", value="OCF / Net Income (%)"),
        DataModelEntry(path="/annotations/labels/free_cash_flow_m", value="Headline Free Cash Flow ($M)"),
        DataModelEntry(path="/annotations/labels/payout_pct_of_fcf", value="Payout % of FCF"),
    ]

    seen_paths: set[str] = set()

    def _add_computed(path: str, value: float | int | str | bool | None) -> None:
        if path in seen_paths:
            return
        seen_paths.add(path)
        data_entries.append(DataModelEntry(path=path, value=value))

    for metric in workspace.computed_metrics:
        _add_computed(metric.path, metric.value)
        peer_path = f"/computed/peer/{metric.path.removeprefix('/computed/')}"
        _add_computed(peer_path, metric.peer_value)

    _add_computed("/computed/anchor_capex_outflow_m", round(-a_chk.capex, 2))
    _add_computed("/computed/anchor_total_payout_outflow_m", round(-a_chk.total_shareholder_payout, 2))
    _add_computed("/computed/peer_ocf_to_ni_pct", p_chk.ocf_to_ni_pct)

    for line_id in _TABLE_LINE_IDS:
        line = lines_by_id[line_id]
        slug = line_id.removeprefix("line.")
        a_path = f"/computed/line_{slug}_anchor_m"
        p_path = f"/computed/line_{slug}_peer_m"
        _add_computed(a_path, line.anchor_value)
        _add_computed(p_path, line.peer_value)
        table_rows.append(
            TableRowSpec(
                row_id=f"row.{slug}",
                label=line.label,
                cells=[computed_ref(a_path), computed_ref(p_path)],
                taggable=True,
            )
        )

    ocf_tone: SemanticTone = "positive" if (a_chk.ocf_to_ni_pct or 0.0) >= 100.0 else "neutral"
    fcf_tone: SemanticTone = "positive" if a_chk.headline_fcf > 0 else "negative"
    payout_tone: SemanticTone = "negative" if a_chk.payout_exceeds_fcf else "positive"
    cash_tone: SemanticTone = "positive" if a_chk.cash_reconciles else "negative"

    snapshot = VisualSurfaceSnapshot(
        surface_id=f"surf.lab_1_1_{anchor.ticker.lower()}_{peer.ticker.lower()}",
        catalog_id=VISUAL_CATALOG_ID,
        mode="lab",
        title=f"Follow the Cash — {anchor.name} ({anchor.ticker}) vs. {peer.ticker}",
        components=[
            VisualStage(
                id="stage_lab1_1",
                title=f"Follow the Cash — {anchor.name} ({anchor.ticker}) vs. {peer.name} ({peer.ticker})",
                subtitle=f"{anchor.filing.fiscal_year_label} · {anchor.filing.units_note}",
                mode="lab",
                children=["metrics_lab1_1", "tbl_lab1_1", "chart_lab1_1", "decision_lab1_1"],
            ),
            MetricStrip(
                id="metrics_lab1_1",
                items=[
                    MetricItem(
                        label="OCF / Net Income",
                        value=computed_ref("/computed/ocf_to_net_income_pct"),
                        unit="%",
                        tone=ocf_tone,
                    ),
                    MetricItem(
                        label="Headline FCF ($M)",
                        value=computed_ref("/computed/free_cash_flow_m"),
                        unit="$M",
                        tone=fcf_tone,
                    ),
                    MetricItem(
                        label="Payout % of FCF",
                        value=computed_ref("/computed/payout_pct_of_fcf"),
                        unit="%",
                        tone=payout_tone,
                    ),
                    MetricItem(
                        label="Cash + Restricted ($M)",
                        value=computed_ref("/computed/bs_cash_and_restricted_m"),
                        unit="$M",
                        tone=cash_tone,
                    ),
                ],
            ),
            ComparisonTable(
                id="tbl_lab1_1",
                title="Audited SEC Form 10-K Lines (Click to Tag Cash-Bridge Evidence)",
                columns=["10-K Line Item ($M)", anchor.ticker, peer.ticker],
                rows=table_rows,
                flow_links=[
                    FlowLinkSpec(
                        from_row_id="row.net_income",
                        to_row_id="row.operating_cash_flow",
                        label="Working Capital & Non-Cash Bridge",
                    ),
                    FlowLinkSpec(
                        from_row_id="row.operating_cash_flow",
                        to_row_id="row.capex",
                        label="Less CapEx -> Headline FCF",
                    ),
                    FlowLinkSpec(
                        from_row_id="row.bs_cash",
                        to_row_id="row.ending_cash_and_restricted",
                        label="Plus Restricted Cash Reconciles",
                    ),
                ],
            ),
            ChartSeries(
                id="chart_lab1_1",
                title=f"{anchor.ticker} Cash Reality Bridge ($M)",
                chart_mode="waterfall",
                points=[
                    ChartPointSpec(label="Net Income", value=computed_ref("/computed/net_income_m")),
                    ChartPointSpec(label="Operating Cash Flow", value=computed_ref("/computed/operating_cash_flow_m")),
                    ChartPointSpec(label="CapEx Outflow", value=computed_ref("/computed/anchor_capex_outflow_m")),
                    ChartPointSpec(label="Headline FCF", value=computed_ref("/computed/free_cash_flow_m")),
                    ChartPointSpec(
                        label="Dividends + Buybacks",
                        value=computed_ref("/computed/anchor_total_payout_outflow_m"),
                    ),
                ],
            ),
            DecisionPrompt(
                id="decision_lab1_1",
                prompt=f"Commit your Follow the Cash verdict for {anchor.ticker} and name what would change your mind:",
                verdict_options=list(LAB1_1_VERDICT_OPTIONS),
                verdict_binding=input_ref("/inputs/verdict"),
                evidence_paths=[
                    computed_ref("/computed/ocf_to_net_income_pct"),
                    computed_ref("/computed/free_cash_flow_m"),
                    computed_ref("/computed/payout_pct_of_fcf"),
                ],
                falsifier_binding=input_ref("/inputs/falsifier"),
                action_name="commit_lab_verdict",
            ),
        ],
        data_model=data_entries,
    )
    validate_snapshot(snapshot)
    return snapshot
