"""@macro builder for Class 1 — Profitability, ROIC & All-In Coverage Ratio Stress Test."""

from __future__ import annotations

import math
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from core.domain.visuals import (
    Callout,
    ChartPointSpec,
    ChartSeries,
    ControlGroup,
    DataModelEntry,
    MetricItem,
    MetricStrip,
    SemanticTone,
    VisualControl,
    VisualStage,
    VisualSurfaceSnapshot,
)
from core.finance import (
    AccountingRatiosResult,
    RevenueStressResult,
    compute_accounting_ratios,
    compute_revenue_stress,
)
from visuals.builders.company_data import STATEMENT_BASELINES, compute_baseline_income_and_bs
from visuals.builders.lab_data import LAB_COMPANIES
from visuals.catalog import VISUAL_CATALOG_ID
from visuals.macros import macro
from visuals.pointers import annotation_ref, computed_ref, input_ref
from visuals.validator import VisualValidationError

_CHART_SPEC: tuple[tuple[str, str, str], ...] = (
    ("Op Margin %", "/computed/base_op_margin_pct", "Baseline"),
    ("ROIC %", "/computed/base_roic_pct", "Baseline"),
    ("All-In Cov (x)", "/computed/base_all_in_coverage", "Baseline"),
    ("Op Margin %", "/computed/stressed_op_margin_pct", "Stressed"),
    ("ROIC %", "/computed/stressed_roic_pct", "Stressed"),
    ("All-In Cov (x)", "/computed/stressed_all_in_coverage", "Stressed"),
)


@dataclass(frozen=True)
class _RatioProfile:
    ticker: str
    name: str
    filing_label: str
    revenue: float
    variable_costs: float
    fixed_costs: float
    ebit: float
    net_income: float
    depreciation: float
    stated_interest: float
    lease_interest: float
    capitalized_interest: float
    tax_rate: float
    book_equity: float
    total_debt: float
    cash: float
    short_term_investments: float


def _get_ratio_profile(ticker: str) -> _RatioProfile:
    if ticker in ("KO", "NFLX"):
        b = STATEMENT_BASELINES[ticker]
        is_r, bs_r = compute_baseline_income_and_bs(b)
        costs = round(b.revenue - is_r.operating_income, 2)
        var = round(costs * b.variable_cost_share, 2)
        return _RatioProfile(
            b.ticker,
            b.name,
            b.filing_label,
            b.revenue,
            var,
            round(costs - var, 2),
            is_r.operating_income,
            is_r.net_income,
            b.depreciation,
            b.interest_expense,
            b.lease_imputed_interest,
            0.0,
            b.tax_rate,
            bs_r.book_equity,
            bs_r.total_debt,
            b.cash,
            b.short_term_investments,
        )
    if ticker == "CMG":
        c = LAB_COMPANIES["CMG"]
        return _RatioProfile(
            c.ticker,
            c.name,
            c.filing_label,
            c.revenue,
            c.variable_costs,
            c.fixed_costs,
            c.ebit,
            c.net_income,
            c.depreciation,
            c.stated_interest,
            c.lease_imputed_interest,
            c.capitalized_interest,
            c.tax_rate,
            c.book_equity,
            round(c.financial_debt + c.lease_liabilities, 2),
            c.cash,
            c.short_term_investments,
        )
    raise VisualValidationError([f"ratio_stress unsupported company {ticker!r}"])


def _compute_stressed_ratios(
    p: _RatioProfile, *, revenue_shock_pct: float, interest_rate_bump_bps: float
) -> tuple[AccountingRatiosResult, AccountingRatiosResult, RevenueStressResult]:
    """Compute baseline & stressed ratios + all-in coverage via core.finance."""
    shared = {
        "depreciation": p.depreciation,
        "tax_rate": p.tax_rate,
        "book_equity": p.book_equity,
        "total_debt": p.total_debt,
        "cash": p.cash,
        "short_term_investments": p.short_term_investments,
        "capitalized_interest": p.capitalized_interest,
        "imputed_lease_interest": p.lease_interest,
    }
    base = compute_accounting_ratios(
        revenue=p.revenue, ebit=p.ebit, net_income=p.net_income, interest_expense=p.stated_interest, **shared
    )
    stressed_int = p.stated_interest + p.total_debt * (interest_rate_bump_bps / 10000.0)
    stress = compute_revenue_stress(
        p.revenue,
        p.variable_costs,
        p.fixed_costs,
        shock_pct=revenue_shock_pct,
        interest_expense=stressed_int,
        capitalized_interest=p.capitalized_interest,
        imputed_lease_interest=p.lease_interest,
    )
    taxable = stress.stressed_ebit - stressed_int
    stressed_ni = taxable - max(0.0, taxable * p.tax_rate)
    stressed = compute_accounting_ratios(
        revenue=stress.stressed_revenue,
        ebit=stress.stressed_ebit,
        net_income=stressed_ni,
        interest_expense=stressed_int,
        **shared,
    )
    return base, stressed, stress


def _ratio_controls() -> ControlGroup:
    return ControlGroup(
        id="ctrl_ratios",
        title="Stress Operating Leverage & Rates",
        controls=[
            VisualControl(
                control_id="ctrl.ratio_company",
                control_kind="segmented",
                label="Company",
                binding=input_ref("/inputs/company"),
                options=["KO", "NFLX", "CMG"],
            ),
            VisualControl(
                control_id="ctrl.revenue_shock_pct",
                control_kind="slider",
                label="Revenue Shock (%)",
                binding=input_ref("/inputs/revenue_shock_pct"),
                min_value=-40.0,
                max_value=20.0,
                step=5.0,
                unit="%",
            ),
            VisualControl(
                control_id="ctrl.interest_rate_bump_bps",
                control_kind="slider",
                label="Borrowing Rate Bump (bps)",
                binding=input_ref("/inputs/interest_rate_bump_bps"),
                min_value=0.0,
                max_value=400.0,
                step=50.0,
                unit="bps",
            ),
        ],
    )


@macro(
    name="ratio_stress",
    title="Ratio Stress Test: Operating Leverage & Coverage",
    summary="Stress revenue and borrowing rates on KO, NFLX, and debt-free-yet-leased CMG to inspect margin, ROIC, and all-in coverage.",
    mode="lesson",
    concept_ids=("concept.accounting_ratios", "concept.roe_and_roic", "concept.rd_and_lease_capitalization"),
    default_params={"company": "KO", "revenue_shock_pct": 0.0, "interest_rate_bump_bps": 0.0},
    pending_hooks=(),
)
def build_ratio_stress(params: Mapping[str, Any]) -> VisualSurfaceSnapshot:
    """Build the Ratio Stress Test A2UI v1.0 VisualSurfaceSnapshot."""
    company = str(params["company"]).upper()
    profile = _get_ratio_profile(company)
    raw_shock, raw_bump = params["revenue_shock_pct"], params["interest_rate_bump_bps"]
    if (
        isinstance(raw_shock, bool)
        or not isinstance(raw_shock, (int, float))
        or not math.isfinite(float(raw_shock))
        or not (-100.0 <= float(raw_shock) <= 100.0)
    ):
        raise VisualValidationError(["ratio_stress revenue_shock_pct must be finite and in [-100, 100]"])
    if (
        isinstance(raw_bump, bool)
        or not isinstance(raw_bump, (int, float))
        or not math.isfinite(float(raw_bump))
        or not (0.0 <= float(raw_bump) <= 10000.0)
    ):
        raise VisualValidationError(["ratio_stress interest_rate_bump_bps must be finite and in [0, 10000]"])
    shock_pct, bump_bps = float(raw_shock), float(raw_bump)

    base, stressed, stress = _compute_stressed_ratios(
        profile, revenue_shock_pct=shock_pct, interest_rate_bump_bps=bump_bps
    )
    base_cov, stressed_cov = base.all_in_interest_coverage or 0.0, stress.stressed_all_in_interest_coverage or 0.0
    note = (
        f"CMG carries $0 financial debt (stated coverage = N/A), but $5,075.8M of ASC 842 restaurant leases "
        f"imply ${profile.lease_interest:,.2f}M lease interest -> All-In Coverage is {stressed_cov:.2f}x."
        if company == "CMG" and base.interest_coverage is None
        else f"With {shock_pct:+.0f}% revenue shock and +{bump_bps:.0f} bps rate bump, {profile.ticker}'s "
        f"operating margin moves from {base.operating_margin_pct or 0.0:.1f}% to "
        f"{stressed.operating_margin_pct or 0.0:.1f}% and All-In Coverage shifts to {stressed_cov:.2f}x."
    )
    computed: dict[str, float | str] = {
        "base_op_margin_pct": base.operating_margin_pct or 0.0,
        "base_roic_pct": base.roic_after_tax_pct or 0.0,
        "base_all_in_coverage": base_cov,
        "stated_interest_coverage": base.interest_coverage if base.interest_coverage is not None else "N/A",
        "stressed_op_margin_pct": stressed.operating_margin_pct or 0.0,
        "stressed_roic_pct": stressed.roic_after_tax_pct or 0.0,
        "stressed_all_in_coverage": stressed_cov,
        "stressed_debt_to_ebitda": stressed.debt_to_ebitda if stressed.debt_to_ebitda is not None else "N/A",
        "degree_of_operating_leverage": stress.degree_of_operating_leverage or 0.0,
    }
    cov_tone: SemanticTone = "warning" if stressed_cov < 3.0 else "positive"
    metrics: list[tuple[str, str, str, SemanticTone]] = [
        ("Stressed Op. Margin", "/computed/stressed_op_margin_pct", "%", "neutral"),
        ("Stressed After-Tax ROIC", "/computed/stressed_roic_pct", "%", "neutral"),
        ("All-In Coverage", "/computed/stressed_all_in_coverage", "x", cov_tone),
        ("Debt / EBITDA", "/computed/stressed_debt_to_ebitda", "x", "neutral"),
    ]
    return VisualSurfaceSnapshot(
        surface_id="surf.ratio_stress",
        catalog_id=VISUAL_CATALOG_ID,
        mode="lesson",
        title=f"{profile.name} — Ratio Stress Test",
        components=[
            VisualStage(
                id="stage_ratios",
                title=f"{profile.name} — Ratio Stress Test",
                subtitle=profile.filing_label,
                mode="lesson",
                children=["metrics_ratios", "chart_ratios", "ctrl_ratios", "note_ratios"],
            ),
            MetricStrip(
                id="metrics_ratios",
                items=[MetricItem(label=lbl, value=computed_ref(p), unit=u, tone=t) for lbl, p, u, t in metrics],
            ),
            ChartSeries(
                id="chart_ratios",
                title="Baseline vs. Stressed Profitability & Coverage",
                chart_mode="grouped",
                points=[ChartPointSpec(label=lbl, value=computed_ref(p), series=s) for lbl, p, s in _CHART_SPEC],
            ),
            _ratio_controls(),
            Callout(
                id="note_ratios",
                tone="warning" if stressed_cov < 3.0 else "info",
                title="Leverage & Coverage Diagnosis",
                body=annotation_ref("/annotations/stress_note"),
            ),
        ],
        data_model=[
            DataModelEntry(path="/inputs/company", value=company),
            DataModelEntry(path="/inputs/revenue_shock_pct", value=shock_pct),
            DataModelEntry(path="/inputs/interest_rate_bump_bps", value=bump_bps),
            *[DataModelEntry(path=f"/computed/{k}", value=v) for k, v in computed.items()],
            DataModelEntry(path="/annotations/stress_note", value=note),
        ],
    )
