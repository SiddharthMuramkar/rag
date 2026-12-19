"""@macro builder for Class 1 — Accounting Cleanup (R&D Capitalization & Post-ASC 842 Leases)."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from core.domain.visuals import (
    AnnotationBinding,
    Callout,
    ComparisonTable,
    ComputedBinding,
    ControlGroup,
    DataModelEntry,
    FlowLinkSpec,
    InputBinding,
    MetricItem,
    MetricStrip,
    TableRowSpec,
    VisualControl,
    VisualStage,
    VisualSurfaceSnapshot,
)
from core.finance import (
    LeaseCapitalizationResult,
    compute_lease_capitalization,
    compute_rd_capitalization,
)
from visuals.builders.company_data import CLEANUP_BASELINES, CleanupBaseline
from visuals.catalog import VISUAL_CATALOG_ID
from visuals.macros import macro
from visuals.validator import VisualValidationError


def _compute_lease_cleanup(
    base: CleanupBaseline,
    *,
    cost_of_debt_pct: float,
    post_asc842: bool,
) -> tuple[LeaseCapitalizationResult, float, float]:
    """Compute operating lease PV & debt/EBIT adjustments without post-ASC 842 double-counting.

    HOOK(#89): Pass `post_asc842=post_asc842` directly to `core.finance.adjustments.compute_lease_capitalization`
    once issue #89 lands on `feat/diversified-v2`.
    """
    raw = compute_lease_capitalization(
        base.lease_commitments,
        cost_of_debt_pct,
        stated_debt=base.stated_debt,
        stated_ebit=base.stated_ebit,
        current_lease_expense=base.current_lease_expense,
    )
    # Post-ASC 842 (FY2019+): operating lease liabilities are already recognized on the balance sheet.
    # Re-adding PV of commitments would double-count debt; only EBIT receives the imputed interest add-back.
    adjusted_debt = round(base.stated_debt, 2) if post_asc842 else raw.adjusted_debt
    lease_ebit_adj = round(raw.adjusted_ebit - raw.stated_ebit, 2)
    return raw, adjusted_debt, lease_ebit_adj


@macro(
    name="accounting_cleanup",
    title="Accounting Cleanup: R&D & Leases",
    summary="Capitalize R&D into a Research Asset and apply post-ASC 842 lease cleanup without double-counting debt.",
    mode="lesson",
    concept_ids=("concept.rd_and_lease_capitalization", "concept.roe_and_roic", "concept.accounting_ratios"),
    default_params={
        "company": "AMGN",
        "amort_life": 5,
        "cost_of_debt_pct": 4.5,
        "post_asc842": True,
    },
    pending_hooks=("core.finance.adjustments.compute_lease_capitalization(post_asc842=...) (#89)",),
)
def build_accounting_cleanup(params: Mapping[str, Any]) -> VisualSurfaceSnapshot:
    """Build the R&D + Lease Accounting Cleanup A2UI v1.0 VisualSurfaceSnapshot."""
    company = str(params["company"]).upper()
    if company not in CLEANUP_BASELINES:
        raise VisualValidationError([f"accounting_cleanup unsupported company {company!r}"])
    base = CLEANUP_BASELINES[company]

    raw_life = params["amort_life"]
    if isinstance(raw_life, bool) or not isinstance(raw_life, (int, float)) or int(raw_life) < 1:
        raise VisualValidationError(["accounting_cleanup amort_life must be a positive integer"])
    amort_life = int(raw_life)

    raw_kd = params["cost_of_debt_pct"]
    if isinstance(raw_kd, bool) or not isinstance(raw_kd, (int, float)) or float(raw_kd) <= 0:
        raise VisualValidationError(["accounting_cleanup cost_of_debt_pct must be > 0"])
    cost_of_debt_pct = float(raw_kd)
    post_asc842 = bool(params["post_asc842"])

    rd = compute_rd_capitalization(
        base.current_rd,
        base.past_rd_by_year,
        amort_life,
        stated_ebit=base.stated_ebit,
        stated_book_equity=base.stated_book_equity,
    )
    lease_raw, adjusted_debt, lease_ebit_adj = _compute_lease_cleanup(
        base,
        cost_of_debt_pct=cost_of_debt_pct,
        post_asc842=post_asc842,
    )
    combined_ebit = round(rd.adjusted_ebit + lease_ebit_adj, 2)
    stated_ic = round(base.stated_book_equity + base.stated_debt - base.cash, 2)
    adjusted_ic = round(rd.adjusted_book_equity + adjusted_debt - base.cash, 2)
    stated_roic = round((base.stated_ebit / stated_ic) * 100.0, 2) if stated_ic > 0 else 0.0
    adjusted_roic = round((combined_ebit / adjusted_ic) * 100.0, 2) if adjusted_ic > 0 else 0.0

    regime_note = (
        f"Post-ASC 842 active: {base.ticker}'s operating lease liability (${base.reported_lease_liability:,.0f}M) "
        f"is already inside stated debt (${base.stated_debt:,.0f}M), so we add zero duplicate debt and only "
        f"reclassify +${lease_ebit_adj:,.1f}M lease interest out of operating expenses. Capitalizing R&D over "
        f"{amort_life} yrs creates a ${rd.unamortized_research_asset:,.1f}M Research Asset."
        if post_asc842
        else f"Pre-ASC 842 mode: PV of lease commitments (${lease_raw.pv_leases:,.1f}M) is capitalized onto debt "
        f"(total debt rises to ${adjusted_debt:,.1f}M). Capitalizing R&D adds ${rd.unamortized_research_asset:,.1f}M "
        f"to Book Equity and +${rd.net_rd_adjustment:,.1f}M to EBIT."
    )

    return VisualSurfaceSnapshot(
        surface_id="surf.accounting_cleanup",
        catalog_id=VISUAL_CATALOG_ID,
        mode="lesson",
        title=f"{base.name} — R&D & Lease Cleanup",
        components=[
            VisualStage(
                id="stage_cleanup",
                title=f"{base.name} — R&D & Lease Cleanup",
                subtitle=base.filing_label,
                mode="lesson",
                children=["metrics_cleanup", "tbl_cleanup", "ctrl_cleanup", "note_cleanup"],
            ),
            MetricStrip(
                id="metrics_cleanup",
                items=[
                    MetricItem(
                        label="Research Asset ($M)",
                        value=ComputedBinding(path="/computed/research_asset"),
                        unit="$M",
                        tone="info",
                    ),
                    MetricItem(
                        label="Adjusted EBIT ($M)",
                        value=ComputedBinding(path="/computed/combined_adjusted_ebit"),
                        delta=ComputedBinding(path="/computed/rd_net_ebit_adj"),
                        unit="$M",
                        tone="positive",
                    ),
                    MetricItem(
                        label="Adjusted Equity ($M)",
                        value=ComputedBinding(path="/computed/adjusted_book_equity"),
                        unit="$M",
                    ),
                    MetricItem(
                        label="Adjusted Pre-Tax ROIC",
                        value=ComputedBinding(path="/computed/adjusted_roic_pretax_pct"),
                        unit="%",
                    ),
                ],
            ),
            ComparisonTable(
                id="tbl_cleanup",
                title="Stated Accounting vs. Economic Cleanup ($M)",
                columns=["Metric", "Stated Filing", "Adjusted (Economic)"],
                rows=[
                    TableRowSpec(
                        row_id="row.ebit",
                        label="Operating Income (EBIT)",
                        cells=[
                            ComputedBinding(path="/computed/stated_ebit"),
                            ComputedBinding(path="/computed/combined_adjusted_ebit"),
                        ],
                    ),
                    TableRowSpec(
                        row_id="row.research_asset",
                        label="Unamortized Research Asset",
                        cells=[
                            ComputedBinding(path="/computed/stated_research_asset"),
                            ComputedBinding(path="/computed/research_asset"),
                        ],
                    ),
                    TableRowSpec(
                        row_id="row.book_equity",
                        label="Book Equity",
                        cells=[
                            ComputedBinding(path="/computed/stated_book_equity"),
                            ComputedBinding(path="/computed/adjusted_book_equity"),
                        ],
                    ),
                    TableRowSpec(
                        row_id="row.debt",
                        label="Total Debt (incl. Leases)",
                        cells=[
                            ComputedBinding(path="/computed/stated_debt"),
                            ComputedBinding(path="/computed/adjusted_debt"),
                        ],
                    ),
                    TableRowSpec(
                        row_id="row.roic",
                        label="Pre-Tax ROIC (%)",
                        cells=[
                            ComputedBinding(path="/computed/stated_roic_pretax_pct"),
                            ComputedBinding(path="/computed/adjusted_roic_pretax_pct"),
                        ],
                    ),
                ],
                flow_links=[
                    FlowLinkSpec(
                        from_row_id="row.research_asset",
                        to_row_id="row.book_equity",
                        label="Capitalized into Equity",
                    ),
                ],
            ),
            ControlGroup(
                id="ctrl_cleanup",
                title="Cleanup Assumptions",
                controls=[
                    VisualControl(
                        control_id="ctrl.cleanup_company",
                        control_kind="segmented",
                        label="Company",
                        binding=InputBinding(path="/inputs/company"),
                        options=["AMGN", "NVDA"],
                    ),
                    VisualControl(
                        control_id="ctrl.amort_life",
                        control_kind="slider",
                        label="R&D Amortizable Life (Yrs)",
                        binding=InputBinding(path="/inputs/amort_life"),
                        min_value=3.0,
                        max_value=10.0,
                        step=1.0,
                        unit="yrs",
                    ),
                    VisualControl(
                        control_id="ctrl.post_asc842",
                        control_kind="toggle",
                        label="Post-ASC 842 (No Debt Double-Count)",
                        binding=InputBinding(path="/inputs/post_asc842"),
                    ),
                ],
            ),
            Callout(
                id="note_cleanup",
                tone="info" if post_asc842 else "warning",
                title="Accounting Regime Check",
                body=AnnotationBinding(path="/annotations/cleanup_note"),
            ),
        ],
        data_model=[
            DataModelEntry(path="/inputs/company", value=company),
            DataModelEntry(path="/inputs/amort_life", value=amort_life),
            DataModelEntry(path="/inputs/cost_of_debt_pct", value=cost_of_debt_pct),
            DataModelEntry(path="/inputs/post_asc842", value=post_asc842),
            DataModelEntry(path="/computed/stated_research_asset", value=0.0),
            DataModelEntry(path="/computed/research_asset", value=rd.unamortized_research_asset),
            DataModelEntry(path="/computed/rd_current_amort", value=rd.current_amortization),
            DataModelEntry(path="/computed/rd_net_ebit_adj", value=rd.net_rd_adjustment),
            DataModelEntry(path="/computed/lease_pv", value=lease_raw.pv_leases),
            DataModelEntry(path="/computed/stated_ebit", value=base.stated_ebit),
            DataModelEntry(path="/computed/combined_adjusted_ebit", value=combined_ebit),
            DataModelEntry(path="/computed/stated_book_equity", value=base.stated_book_equity),
            DataModelEntry(path="/computed/adjusted_book_equity", value=rd.adjusted_book_equity),
            DataModelEntry(path="/computed/stated_debt", value=base.stated_debt),
            DataModelEntry(path="/computed/adjusted_debt", value=adjusted_debt),
            DataModelEntry(path="/computed/stated_roic_pretax_pct", value=stated_roic),
            DataModelEntry(path="/computed/adjusted_roic_pretax_pct", value=adjusted_roic),
            DataModelEntry(path="/annotations/cleanup_note", value=regime_note),
        ],
    )
