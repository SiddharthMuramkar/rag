"""@macro builder for Class 1 — Accounting Cleanup (R&D Capitalization & Post-ASC 842 Leases)."""

from __future__ import annotations

import math
from collections.abc import Mapping
from typing import Any

from core.domain.visuals import (
    Callout,
    ComparisonTable,
    ControlGroup,
    DataModelEntry,
    FlowLinkSpec,
    MetricItem,
    MetricStrip,
    TableRowSpec,
    VisualControl,
    VisualStage,
    VisualSurfaceSnapshot,
)
from core.finance import (
    compute_lease_capitalization,
    compute_rd_capitalization,
)
from visuals.builders.company_data import CLEANUP_BASELINES, CleanupBaseline
from visuals.catalog import VISUAL_CATALOG_ID
from visuals.macros import macro
from visuals.pointers import annotation_ref, computed_ref, input_ref
from visuals.validator import VisualValidationError


def _compute_lease_cleanup(
    base: CleanupBaseline,
    *,
    cost_of_debt_pct: float,
    post_asc842: bool,
) -> tuple[float, float, float]:
    """Compute operating lease PV, EBIT uplift, and adjusted debt via core.finance."""
    if not base.lease_commitments and base.reported_lease_liability == 0.0:
        return 0.0, 0.0, base.stated_debt
    res = compute_lease_capitalization(
        base.lease_commitments,
        cost_of_debt_pct,
        stated_debt=base.stated_debt,
        stated_ebit=base.stated_ebit,
        current_lease_expense=base.current_lease_expense,
        thereafter_commitment=base.thereafter_commitment,
        post_asc842=post_asc842,
        stated_debt_includes_operating_leases=post_asc842,
        reported_operating_lease_liability=base.reported_lease_liability if post_asc842 else None,
    )
    return res.pv_leases, res.ebit_uplift, res.adjusted_debt


_CLEANUP_ROWS: tuple[tuple[str, str, str, str], ...] = (
    ("row.ebit", "Operating Income (EBIT)", "/computed/stated_ebit", "/computed/combined_adjusted_ebit"),
    ("row.research_asset", "Unamortized Research Asset", "/computed/stated_research_asset", "/computed/research_asset"),
    ("row.book_equity", "Book Equity", "/computed/stated_book_equity", "/computed/adjusted_book_equity"),
    ("row.debt", "Total Debt (incl. Leases)", "/computed/stated_debt", "/computed/adjusted_debt"),
    ("row.roic", "Pre-Tax ROIC (%)", "/computed/stated_roic_pretax_pct", "/computed/adjusted_roic_pretax_pct"),
)


@macro(
    name="accounting_cleanup",
    title="Accounting Cleanup: R&D & Leases",
    summary="Capitalize R&D into a Research Asset and apply post-ASC 842 lease cleanup without double-counting debt.",
    mode="lesson",
    concept_ids=("concept.rd_and_lease_capitalization", "concept.roe_and_roic", "concept.accounting_ratios"),
    default_params={
        "company": "AMGN",
        "amort_life": 5,
        "cost_of_debt_pct": None,
        "post_asc842": True,
    },
    pending_hooks=(),
)
def build_accounting_cleanup(params: Mapping[str, Any]) -> VisualSurfaceSnapshot:
    """Build the R&D + Lease Accounting Cleanup A2UI v1.0 VisualSurfaceSnapshot."""
    company = str(params["company"]).upper()
    if company not in CLEANUP_BASELINES:
        raise VisualValidationError([f"accounting_cleanup unsupported company {company!r}"])
    base = CLEANUP_BASELINES[company]

    raw_life = params["amort_life"]
    if (
        isinstance(raw_life, bool)
        or not isinstance(raw_life, (int, float))
        or not math.isfinite(float(raw_life))
        or not (1 <= int(raw_life) <= 50)
    ):
        raise VisualValidationError(["accounting_cleanup amort_life must be an integer between 1 and 50"])
    amort_life = int(raw_life)

    raw_kd = params["cost_of_debt_pct"]
    if raw_kd is None:
        cost_of_debt_pct = base.default_cost_of_debt_pct
    elif (
        isinstance(raw_kd, bool)
        or not isinstance(raw_kd, (int, float))
        or not math.isfinite(float(raw_kd))
        or not (0.0 < float(raw_kd) <= 1000.0)
    ):
        raise VisualValidationError(["accounting_cleanup cost_of_debt_pct must be finite and in (0, 1000]"])
    else:
        cost_of_debt_pct = float(raw_kd)
    post_asc842 = bool(params["post_asc842"])

    if base.current_rd > 0.0 or base.past_rd_by_year:
        rd = compute_rd_capitalization(
            base.current_rd,
            base.past_rd_by_year,
            amort_life,
            stated_ebit=base.stated_ebit,
            stated_book_equity=base.stated_book_equity,
        )
        research_asset, rd_current_amort = rd.unamortized_research_asset, rd.current_amortization
        rd_net_adj, rd_adj_ebit, adj_equity = rd.net_rd_adjustment, rd.adjusted_ebit, rd.adjusted_book_equity
    else:
        research_asset = rd_current_amort = rd_net_adj = 0.0
        rd_adj_ebit, adj_equity = base.stated_ebit, base.stated_book_equity

    lease_pv, lease_ebit_uplift, lease_adj_debt = _compute_lease_cleanup(
        base, cost_of_debt_pct=cost_of_debt_pct, post_asc842=post_asc842
    )
    combined_ebit = round(rd_adj_ebit + lease_ebit_uplift, 2)
    stated_ic = round(base.stated_book_equity + base.stated_debt - base.cash, 2)
    rd_only_ic = round(adj_equity + base.stated_debt - base.cash, 2)
    adjusted_ic = round(adj_equity + lease_adj_debt - base.cash, 2)
    stated_roic = round((base.stated_ebit / stated_ic) * 100.0, 2) if stated_ic > 0 else 0.0
    rd_only_roic = round((rd_adj_ebit / rd_only_ic) * 100.0, 2) if rd_only_ic > 0 else 0.0
    adjusted_roic = round((combined_ebit / adjusted_ic) * 100.0, 2) if adjusted_ic > 0 else 0.0

    has_leases = bool(base.lease_commitments) or base.reported_lease_liability > 0.0
    if not has_leases:
        regime_note = (
            f"{base.ticker} exhibit models R&D capitalization only (no operating lease schedule in this case). "
            f"Capitalizing R&D over {amort_life} yrs creates a ${research_asset:,.1f}M Research Asset and "
            f"adds +${rd_net_adj:,.1f}M to EBIT."
        )
    elif post_asc842:
        regime_note = (
            f"Post-ASC 842 active: {base.ticker}'s operating lease liability (${base.reported_lease_liability:,.0f}M) "
            f"is already inside stated debt (${base.stated_debt:,.0f}M), so we add zero duplicate debt and only "
            f"reclassify +${lease_ebit_uplift:,.1f}M lease interest out of operating expenses. Capitalizing R&D over "
            f"{amort_life} yrs creates a ${research_asset:,.1f}M Research Asset."
        )
    else:
        regime_note = (
            f"Pre-ASC 842 mode: PV of lease commitments (${lease_pv:,.1f}M) is capitalized onto debt "
            f"(total debt rises to ${lease_adj_debt:,.1f}M). Capitalizing R&D adds ${research_asset:,.1f}M "
            f"to Book Equity and +${rd_net_adj:,.1f}M to EBIT."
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
                        value=computed_ref("/computed/research_asset"),
                        unit="$M",
                        tone="info",
                    ),
                    MetricItem(
                        label="Adjusted EBIT ($M)",
                        value=computed_ref("/computed/combined_adjusted_ebit"),
                        delta=computed_ref("/computed/rd_net_ebit_adj"),
                        unit="$M",
                        tone="positive",
                    ),
                    MetricItem(
                        label="Adjusted Equity ($M)",
                        value=computed_ref("/computed/adjusted_book_equity"),
                        unit="$M",
                    ),
                    MetricItem(
                        label="Adjusted Pre-Tax ROIC",
                        value=computed_ref("/computed/adjusted_roic_pretax_pct"),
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
                        row_id=row_id,
                        label=label,
                        cells=[computed_ref(stated_p), computed_ref(adj_p)],
                    )
                    for row_id, label, stated_p, adj_p in _CLEANUP_ROWS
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
                        binding=input_ref("/inputs/company"),
                        options=["AMGN", "JWN", "NVDA"],
                    ),
                    VisualControl(
                        control_id="ctrl.amort_life",
                        control_kind="slider",
                        label="R&D Amortizable Life (Yrs)",
                        binding=input_ref("/inputs/amort_life"),
                        min_value=3.0,
                        max_value=10.0,
                        step=1.0,
                        unit="yrs",
                    ),
                    VisualControl(
                        control_id="ctrl.post_asc842",
                        control_kind="toggle",
                        label="Post-ASC 842 (No Debt Double-Count)",
                        binding=input_ref("/inputs/post_asc842"),
                    ),
                ],
            ),
            Callout(
                id="note_cleanup",
                tone="info" if post_asc842 else "warning",
                title="Accounting Regime Check",
                body=annotation_ref("/annotations/cleanup_note"),
            ),
        ],
        data_model=[
            DataModelEntry(path="/inputs/company", value=company),
            DataModelEntry(path="/inputs/amort_life", value=amort_life),
            DataModelEntry(path="/inputs/cost_of_debt_pct", value=cost_of_debt_pct),
            DataModelEntry(path="/inputs/post_asc842", value=post_asc842),
            DataModelEntry(path="/computed/stated_research_asset", value=0.0),
            DataModelEntry(path="/computed/research_asset", value=research_asset),
            DataModelEntry(path="/computed/rd_current_amort", value=rd_current_amort),
            DataModelEntry(path="/computed/rd_net_ebit_adj", value=rd_net_adj),
            DataModelEntry(path="/computed/rd_adjusted_ebit", value=rd_adj_ebit),
            DataModelEntry(path="/computed/rd_only_roic_pretax_pct", value=rd_only_roic),
            DataModelEntry(path="/computed/lease_pv", value=lease_pv),
            DataModelEntry(path="/computed/lease_ebit_uplift", value=lease_ebit_uplift),
            DataModelEntry(path="/computed/stated_ebit", value=base.stated_ebit),
            DataModelEntry(path="/computed/combined_adjusted_ebit", value=combined_ebit),
            DataModelEntry(path="/computed/stated_book_equity", value=base.stated_book_equity),
            DataModelEntry(path="/computed/adjusted_book_equity", value=adj_equity),
            DataModelEntry(path="/computed/stated_debt", value=base.stated_debt),
            DataModelEntry(path="/computed/adjusted_debt", value=lease_adj_debt),
            DataModelEntry(path="/computed/stated_roic_pretax_pct", value=stated_roic),
            DataModelEntry(path="/computed/adjusted_roic_pretax_pct", value=adjusted_roic),
            DataModelEntry(path="/annotations/cleanup_note", value=regime_note),
        ],
    )
