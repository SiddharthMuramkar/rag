"""@macro builder for Class 1 — Profitability, ROIC & All-In Coverage Ratio Stress Test."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from core.domain.visuals import (
    AnnotationBinding,
    Callout,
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
from core.finance import AccountingRatiosResult, compute_accounting_ratios
from visuals.builders.company_data import STATEMENT_BASELINES
from visuals.builders.lab_data import LAB_COMPANIES
from visuals.catalog import VISUAL_CATALOG_ID
from visuals.macros import macro
from visuals.validator import VisualValidationError


@dataclass(frozen=True)
class _RatioProfile:
    ticker: str
    name: str
    filing_label: str
    revenue: float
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
    variable_cost_share: float


def _get_ratio_profile(ticker: str) -> _RatioProfile:
    if ticker in ("KO", "NFLX"):
        b = STATEMENT_BASELINES[ticker]
        ebit = round(b.revenue - b.cogs - b.sga, 2)
        taxable = ebit - b.interest_expense
        ni = round(taxable - max(0.0, taxable * b.tax_rate), 2)
        assets = (
            b.cash
            + b.accounts_receivable
            + b.inventory
            + b.other_current_assets
            + b.ppe_net
            + b.intangibles
            + b.goodwill
        )
        liab = (
            b.accounts_payable
            + b.deferred_revenue
            + b.short_term_debt
            + b.other_current_liabilities
            + b.long_term_debt
            + b.other_long_term_liabilities
        )
        return _RatioProfile(
            b.ticker,
            b.name,
            b.filing_label,
            b.revenue,
            ebit,
            ni,
            b.depreciation,
            b.interest_expense,
            b.lease_imputed_interest,
            0.0,
            b.tax_rate,
            round(assets - liab, 2),
            round(b.short_term_debt + b.long_term_debt, 2),
            b.cash,
            b.variable_cost_share,
        )
    if ticker == "CMG":
        c = LAB_COMPANIES["CMG"]
        return _RatioProfile(
            c.ticker,
            c.name,
            c.filing_label,
            c.revenue,
            c.ebit,
            c.net_income,
            c.depreciation,
            c.stated_interest,
            c.lease_imputed_interest,
            c.capitalized_interest,
            c.tax_rate,
            c.book_equity,
            round(c.financial_debt + c.lease_liabilities, 2),
            c.cash_and_st,
            c.variable_cost_share,
        )
    raise VisualValidationError([f"ratio_stress unsupported company {ticker!r}"])


def _compute_stressed_ratios(
    p: _RatioProfile,
    *,
    revenue_shock_pct: float,
    interest_rate_bump_bps: float,
) -> tuple[AccountingRatiosResult, AccountingRatiosResult, float, float]:
    """Compute baseline & stressed ratios plus all-in interest coverage (stated + lease + capitalized).

    HOOK(#89): Swap to `core.finance.adjustments.revenue_stress` and all-in coverage helper once #89 merges.
    """
    base = compute_accounting_ratios(
        revenue=p.revenue,
        ebit=p.ebit,
        net_income=p.net_income,
        depreciation=p.depreciation,
        interest_expense=p.stated_interest,
        tax_rate=p.tax_rate,
        book_equity=p.book_equity,
        total_debt=p.total_debt,
        cash=p.cash,
    )
    shock = revenue_shock_pct / 100.0
    total_costs = p.revenue - p.ebit
    var_costs = total_costs * p.variable_cost_share
    stressed_rev = max(1.0, p.revenue * (1.0 + shock))
    stressed_ebit = stressed_rev - (var_costs * (1.0 + shock)) - (total_costs - var_costs)
    extra_int = p.total_debt * (interest_rate_bump_bps / 10000.0)
    stressed_int = p.stated_interest + extra_int
    stressed_taxable = stressed_ebit - stressed_int
    stressed_ni = stressed_taxable - max(0.0, stressed_taxable * p.tax_rate)

    stressed = compute_accounting_ratios(
        revenue=stressed_rev,
        ebit=stressed_ebit,
        net_income=stressed_ni,
        depreciation=p.depreciation,
        interest_expense=stressed_int,
        tax_rate=p.tax_rate,
        book_equity=p.book_equity,
        total_debt=p.total_debt,
        cash=p.cash,
    )
    base_all_in = p.stated_interest + p.lease_interest + p.capitalized_interest
    stressed_all_in = base_all_in + extra_int
    base_cov = round(p.ebit / base_all_in, 2) if base_all_in > 0 else 0.0
    stressed_cov = round(stressed_ebit / stressed_all_in, 2) if stressed_all_in > 0 else 0.0
    return base, stressed, base_cov, stressed_cov


@macro(
    name="ratio_stress",
    title="Ratio Stress Test: Operating Leverage & Coverage",
    summary="Stress revenue and borrowing rates on KO, NFLX, and debt-free-yet-leased CMG to inspect margin, ROIC, and all-in coverage.",
    mode="lesson",
    concept_ids=("concept.accounting_ratios", "concept.roe_and_roic", "concept.rd_and_lease_capitalization"),
    default_params={"company": "KO", "revenue_shock_pct": 0.0, "interest_rate_bump_bps": 0.0},
    pending_hooks=(
        "core.finance.adjustments.revenue_stress (#89)",
        "core.finance.adjustments.compute_accounting_ratios all-in coverage (#89)",
    ),
)
def build_ratio_stress(params: Mapping[str, Any]) -> VisualSurfaceSnapshot:
    """Build the Ratio Stress Test A2UI v1.0 VisualSurfaceSnapshot."""
    company = str(params["company"]).upper()
    profile = _get_ratio_profile(company)
    raw_shock, raw_bump = params["revenue_shock_pct"], params["interest_rate_bump_bps"]
    if isinstance(raw_shock, bool) or not isinstance(raw_shock, (int, float)):
        raise VisualValidationError(["ratio_stress revenue_shock_pct must be numeric"])
    if isinstance(raw_bump, bool) or not isinstance(raw_bump, (int, float)) or float(raw_bump) < 0:
        raise VisualValidationError(["ratio_stress interest_rate_bump_bps must be >= 0"])
    revenue_shock_pct, interest_rate_bump_bps = float(raw_shock), float(raw_bump)

    base, stressed, base_all_in_cov, stressed_all_in_cov = _compute_stressed_ratios(
        profile, revenue_shock_pct=revenue_shock_pct, interest_rate_bump_bps=interest_rate_bump_bps
    )
    stated_cov_display: float | str = base.interest_coverage if base.interest_coverage is not None else "N/A"
    debt_ebitda_display: float | str = stressed.debt_to_ebitda if stressed.debt_to_ebitda is not None else "N/A"

    if company == "CMG" and base.interest_coverage is None:
        note = (
            f"CMG carries $0 financial debt (stated coverage = N/A), but $5,076M of ASC 842 restaurant leases "
            f"imply ${profile.lease_interest:,.1f}M lease interest -> All-In Coverage is {stressed_all_in_cov:.2f}x."
        )
    else:
        note = (
            f"With {revenue_shock_pct:+.0f}% revenue shock and +{interest_rate_bump_bps:.0f} bps rate bump, "
            f"{profile.ticker}'s operating margin moves from {base.operating_margin_pct or 0.0:.1f}% to "
            f"{stressed.operating_margin_pct or 0.0:.1f}% and All-In Coverage shifts to {stressed_all_in_cov:.2f}x."
        )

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
                items=[
                    MetricItem(
                        label="Stressed Op. Margin",
                        value=ComputedBinding(path="/computed/stressed_op_margin_pct"),
                        unit="%",
                    ),
                    MetricItem(
                        label="Stressed After-Tax ROIC",
                        value=ComputedBinding(path="/computed/stressed_roic_pct"),
                        unit="%",
                    ),
                    MetricItem(
                        label="All-In Coverage",
                        value=ComputedBinding(path="/computed/stressed_all_in_coverage"),
                        unit="x",
                        tone="warning" if stressed_all_in_cov < 3.0 else "positive",
                    ),
                    MetricItem(
                        label="Debt / EBITDA", value=ComputedBinding(path="/computed/stressed_debt_to_ebitda"), unit="x"
                    ),
                ],
            ),
            ChartSeries(
                id="chart_ratios",
                title="Baseline vs. Stressed Profitability & Coverage",
                chart_mode="grouped",
                points=[
                    ChartPointSpec(
                        label="Op Margin %",
                        value=ComputedBinding(path="/computed/base_op_margin_pct"),
                        series="Baseline",
                    ),
                    ChartPointSpec(
                        label="ROIC %", value=ComputedBinding(path="/computed/base_roic_pct"), series="Baseline"
                    ),
                    ChartPointSpec(
                        label="All-In Cov (x)",
                        value=ComputedBinding(path="/computed/base_all_in_coverage"),
                        series="Baseline",
                    ),
                    ChartPointSpec(
                        label="Op Margin %",
                        value=ComputedBinding(path="/computed/stressed_op_margin_pct"),
                        series="Stressed",
                    ),
                    ChartPointSpec(
                        label="ROIC %", value=ComputedBinding(path="/computed/stressed_roic_pct"), series="Stressed"
                    ),
                    ChartPointSpec(
                        label="All-In Cov (x)",
                        value=ComputedBinding(path="/computed/stressed_all_in_coverage"),
                        series="Stressed",
                    ),
                ],
            ),
            ControlGroup(
                id="ctrl_ratios",
                title="Stress Operating Leverage & Rates",
                controls=[
                    VisualControl(
                        control_id="ctrl.ratio_company",
                        control_kind="segmented",
                        label="Company",
                        binding=InputBinding(path="/inputs/company"),
                        options=["KO", "NFLX", "CMG"],
                    ),
                    VisualControl(
                        control_id="ctrl.revenue_shock_pct",
                        control_kind="slider",
                        label="Revenue Shock (%)",
                        binding=InputBinding(path="/inputs/revenue_shock_pct"),
                        min_value=-40.0,
                        max_value=20.0,
                        step=5.0,
                        unit="%",
                    ),
                    VisualControl(
                        control_id="ctrl.interest_rate_bump_bps",
                        control_kind="slider",
                        label="Borrowing Rate Bump (bps)",
                        binding=InputBinding(path="/inputs/interest_rate_bump_bps"),
                        min_value=0.0,
                        max_value=400.0,
                        step=50.0,
                        unit="bps",
                    ),
                ],
            ),
            Callout(
                id="note_ratios",
                tone="warning" if stressed_all_in_cov < 3.0 else "info",
                title="Leverage & Coverage Diagnosis",
                body=AnnotationBinding(path="/annotations/stress_note"),
            ),
        ],
        data_model=[
            DataModelEntry(path="/inputs/company", value=company),
            DataModelEntry(path="/inputs/revenue_shock_pct", value=revenue_shock_pct),
            DataModelEntry(path="/inputs/interest_rate_bump_bps", value=interest_rate_bump_bps),
            DataModelEntry(path="/computed/base_op_margin_pct", value=base.operating_margin_pct or 0.0),
            DataModelEntry(path="/computed/base_roic_pct", value=base.roic_after_tax_pct or 0.0),
            DataModelEntry(path="/computed/base_all_in_coverage", value=base_all_in_cov),
            DataModelEntry(path="/computed/stated_interest_coverage", value=stated_cov_display),
            DataModelEntry(path="/computed/stressed_op_margin_pct", value=stressed.operating_margin_pct or 0.0),
            DataModelEntry(path="/computed/stressed_roic_pct", value=stressed.roic_after_tax_pct or 0.0),
            DataModelEntry(path="/computed/stressed_all_in_coverage", value=stressed_all_in_cov),
            DataModelEntry(path="/computed/stressed_debt_to_ebitda", value=debt_ebitda_display),
            DataModelEntry(path="/annotations/stress_note", value=note),
        ],
    )
