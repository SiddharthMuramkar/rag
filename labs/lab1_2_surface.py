"""A2UI v1.0 VisualSurfaceSnapshot builder for Lab 1.2 (First-Pass Stock Screen, validated by visuals/)."""

from __future__ import annotations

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
    SemanticTone,
    TableRowSpec,
    VisualControl,
    VisualStage,
    VisualSurfaceSnapshot,
)
from labs.lab1_2_data import LAB1_2_LENDER_VERDICTS
from labs.library import verify_company_lab1_2
from labs.library_models import Core8CompanyEntry
from labs.models import LabPhase1Inputs, LabWorkspaceData
from visuals.catalog import VISUAL_CATALOG_ID
from visuals.pointers import computed_ref, input_ref
from visuals.validator import validate_snapshot

_TABLE_LINE_IDS: tuple[str, ...] = (
    "line.revenue",
    "line.ebit",
    "line.gross_interest",
    "line.capitalized_interest",
    "line.headline_debt",
    "line.operating_leases",
    "line.hidden_finance_leases",
    "line.cash_and_st_investments",
)


def build_lab1_2_visual_surface(
    *,
    anchor: Core8CompanyEntry,
    peer: Core8CompanyEntry,
    workspace: LabWorkspaceData,
    inputs: LabPhase1Inputs,
) -> VisualSurfaceSnapshot:
    """Build and validate a Lab 1.2 A2UI v1.0 VisualSurfaceSnapshot (zero Trap Cards)."""
    shock_pct = max(-30.0, min(0.0, float(inputs.stress_shock_pct)))
    a_res = verify_company_lab1_2(anchor, shock_pct=shock_pct, rd_amort_life=inputs.rd_amort_life_years)
    lines_by_id = {line.line_id: line for line in workspace.filing_lines}

    table_rows: list[TableRowSpec] = []
    data_entries: list[DataModelEntry] = [
        DataModelEntry(path="/inputs/lab_id", value="lab.1_2"),
        DataModelEntry(path="/inputs/anchor_ticker", value=anchor.ticker),
        DataModelEntry(path="/inputs/peer_ticker", value=peer.ticker),
        DataModelEntry(path="/inputs/shock_pct", value=shock_pct),
        DataModelEntry(path="/inputs/include_lease_basis_b", value=inputs.include_lease_basis_b),
        DataModelEntry(path="/inputs/capitalize_rd", value=inputs.capitalize_rd),
        DataModelEntry(path="/inputs/deduct_sbc_from_fcf", value=inputs.deduct_sbc_from_fcf),
        DataModelEntry(path="/inputs/verdict", value=inputs.primary_call or ""),
        DataModelEntry(path="/inputs/secondary_verdict", value=inputs.secondary_call or ""),
        DataModelEntry(path="/inputs/falsifier", value=inputs.falsifier),
        DataModelEntry(path="/inputs/tagged_line_ids", value=list(inputs.tagged_line_ids)),
        DataModelEntry(
            path="/inputs/tagged_rows",
            value=[f"row.{lid.removeprefix('line.')}" for lid in inputs.tagged_line_ids],
        ),
        DataModelEntry(path="/annotations/labels/basis_b_roic_after_tax_pct", value="Basis B After-Tax ROIC (%)"),
        DataModelEntry(path="/annotations/labels/all_in_interest_coverage", value="All-In Interest Coverage (x)"),
        DataModelEntry(
            path="/annotations/labels/stressed_all_in_interest_coverage",
            value="Stressed All-In Coverage (x)",
        ),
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

    roic_tone: SemanticTone = "positive" if (a_res.basis_b_roic_after_tax_pct or 0.0) >= 15.0 else "neutral"
    cov_tone: SemanticTone = "positive" if (a_res.all_in_interest_coverage or 0.0) >= 8.0 else "neutral"
    stress_tone: SemanticTone = "negative" if a_res.stress_breaks_all_in_coverage else "positive"
    fcf_tone: SemanticTone = "positive" if a_res.sbc_adjusted_fcf > 0 else "negative"

    controls: list[VisualControl] = [
        VisualControl(
            control_id="ctrl_shock_pct",
            label="Revenue Shock (%)",
            control_kind="slider",
            binding=input_ref("/inputs/shock_pct"),
            min_value=-30.0,
            max_value=0.0,
            step=5.0,
            unit="%",
        ),
        VisualControl(
            control_id="ctrl_basis_b",
            label="Include ASC 842 Leases (Basis B)",
            control_kind="toggle",
            binding=input_ref("/inputs/include_lease_basis_b"),
        ),
        VisualControl(
            control_id="ctrl_sbc",
            label="Deduct SBC from FCF",
            control_kind="toggle",
            binding=input_ref("/inputs/deduct_sbc_from_fcf"),
        ),
    ]
    if anchor.rd_history.applicable:
        controls.append(
            VisualControl(
                control_id="ctrl_rd",
                label="Capitalize Multi-Year R&D",
                control_kind="toggle",
                binding=input_ref("/inputs/capitalize_rd"),
            )
        )

    snapshot = VisualSurfaceSnapshot(
        surface_id=f"surf.lab_1_2_{anchor.ticker.lower()}_{peer.ticker.lower()}",
        catalog_id=VISUAL_CATALOG_ID,
        mode="lab",
        title=f"First-Pass Stock Screen — {anchor.name} ({anchor.ticker}) vs. {peer.ticker}",
        components=[
            VisualStage(
                id="stage_lab1_2",
                title=f"First-Pass Stock Screen — {anchor.name} ({anchor.ticker}) vs. {peer.name} ({peer.ticker})",
                subtitle=f"{anchor.filing.fiscal_year_label} · {anchor.filing.units_note}",
                mode="lab",
                children=[
                    "metrics_lab1_2",
                    "controls_lab1_2",
                    "tbl_lab1_2",
                    "chart_lab1_2",
                    "decision_lab1_2",
                ],
            ),
            MetricStrip(
                id="metrics_lab1_2",
                items=[
                    MetricItem(
                        label="Basis B ROIC",
                        value=computed_ref("/computed/basis_b_roic_after_tax_pct"),
                        unit="%",
                        tone=roic_tone,
                    ),
                    MetricItem(
                        label="All-In Coverage",
                        value=computed_ref("/computed/all_in_interest_coverage"),
                        unit="x",
                        tone=cov_tone,
                    ),
                    MetricItem(
                        label="Stressed Coverage",
                        value=computed_ref("/computed/stressed_all_in_interest_coverage"),
                        unit="x",
                        tone=stress_tone,
                    ),
                    MetricItem(
                        label="SBC-Adj FCF ($M)",
                        value=computed_ref("/computed/sbc_adjusted_fcf"),
                        unit="$M",
                        tone=fcf_tone,
                    ),
                ],
            ),
            ControlGroup(
                id="controls_lab1_2",
                title="Stress-Test & Accounting Cleanup Controls",
                controls=controls,
            ),
            ComparisonTable(
                id="tbl_lab1_2",
                title="Audited SEC Form 10-K Screen Lines (Click to Tag Evidence)",
                columns=["10-K Line Item ($M)", anchor.ticker, peer.ticker],
                rows=table_rows,
                flow_links=[
                    FlowLinkSpec(
                        from_row_id="row.operating_leases",
                        to_row_id="row.headline_debt",
                        label="Post-ASC 842 Basis B Debt Stack",
                    ),
                    FlowLinkSpec(
                        from_row_id="row.ebit",
                        to_row_id="row.gross_interest",
                        label="All-In Interest Coverage",
                    ),
                    FlowLinkSpec(
                        from_row_id="row.revenue",
                        to_row_id="row.ebit",
                        label="Revenue Shock Operating Leverage",
                    ),
                ],
            ),
            ChartSeries(
                id="chart_lab1_2",
                title=f"{anchor.ticker} Baseline vs. Shocked Earnings & Cash Flow ($M)",
                chart_mode="grouped",
                points=[
                    ChartPointSpec(label="Lease-Adj EBIT", value=computed_ref("/computed/lease_adjusted_ebit")),
                    ChartPointSpec(label="Stressed EBIT", value=computed_ref("/computed/stressed_ebit")),
                    ChartPointSpec(label="Headline FCF", value=computed_ref("/computed/headline_fcf")),
                    ChartPointSpec(label="SBC-Adj FCF", value=computed_ref("/computed/sbc_adjusted_fcf")),
                ],
            ),
            DecisionPrompt(
                id="decision_lab1_2",
                prompt=f"Commit your Lender verdict for {anchor.ticker} (pair with your Owner verdict below):",
                verdict_options=list(LAB1_2_LENDER_VERDICTS),
                verdict_binding=input_ref("/inputs/verdict"),
                evidence_paths=[
                    computed_ref("/computed/basis_b_roic_after_tax_pct"),
                    computed_ref("/computed/all_in_interest_coverage"),
                    computed_ref("/computed/stressed_all_in_interest_coverage"),
                ],
                falsifier_binding=input_ref("/inputs/falsifier"),
                action_name="commit_lab_verdict",
            ),
        ],
        data_model=data_entries,
    )
    validate_snapshot(snapshot)
    return snapshot
