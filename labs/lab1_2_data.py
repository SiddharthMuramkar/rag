"""Deterministic Lab 1.2 (First-Pass Stock Screen) constants, /computed/* metrics, and workspace builder."""

from __future__ import annotations

from core.domain import EvidencePill
from core.finance.lab_screen import Lab12ScreenResult
from labs.lab1_1_data import format_pct, format_usd_millions
from labs.lab1_2_lines import (
    build_lab1_2_filing_lines,
    build_lab1_2_screen_params,
)
from labs.library import verify_company_lab1_2
from labs.library_models import Core8CompanyEntry
from labs.models import (
    ClinicTiebackOption,
    LabComputedMetric,
    LabMetricTone,
    LabPhase1Inputs,
    LabWorkspaceData,
)

LAB1_2_ID = "lab.1_2"
LAB1_2_AFTER_SESSION_ID = "session.1_06a_financial_ratios_illustrations"
LAB1_2_NEXT_SESSION_ID = "session.2_00_preview"

LAB1_2_LENDER_VERDICTS: tuple[str, ...] = ("Safe Cushion", "Watch Leverage", "Fragile Credit")
LAB1_2_OWNER_VERDICTS: tuple[str, ...] = ("Watchlist", "Dig Deeper", "Pass")

LAB1_2_REQUIRED_TAG_LINES: tuple[str, ...] = (
    "line.ebit",
    "line.operating_leases",
    "line.gross_interest",
    "line.cash_and_st_investments",
)

LAB1_2_DIAGNOSTIC_PROMPT = (
    "When separating a Lender verdict from an Owner verdict on a real filing, "
    "what is the sharpest analytical distinction?"
)

LAB1_2_DIAGNOSTIC_CORRECT_OPTION = "lender_downside_owner_roic"

LAB1_2_DIAGNOSTIC_OPTIONS: tuple[ClinicTiebackOption, ...] = (
    ClinicTiebackOption(
        option_id="lender_downside_owner_roic",
        label=(
            "Lenders focus on downside debt-service cushion under stress (all-in coverage, leases, liquidity), "
            "while owners focus on after-tax ROIC, reinvestment durability, and SBC-adjusted free cash flow."
        ),
    ),
    ClinicTiebackOption(
        option_id="high_roe_guarantees_safety",
        label="A high reported ROE guarantees both a safe credit cushion and superior underlying business returns.",
    ),
    ClinicTiebackOption(
        option_id="ignore_leases_and_rd",
        label="Only headline bonds and reported GAAP net income matter; operating leases and R&D never change ROIC or debt.",
    ),
)


def format_multiple(value: float | None) -> str:
    """Format a deterministic ratio/coverage multiple cleanly for client cards and pills."""
    return "N/A" if value is None else f"{value:.2f}x"


def _clamp_shock(shock_pct: float) -> float:
    return max(-30.0, min(0.0, float(shock_pct)))


def _tone_roic(val: float | None) -> LabMetricTone:
    if val is None:
        return "neutral"
    return "positive" if val >= 15.0 else ("caution" if val >= 8.0 else "danger")


def _tone_cov(val: float | None) -> LabMetricTone:
    if val is None:
        return "neutral"
    return "positive" if val >= 8.0 else ("caution" if val >= 2.0 else "danger")


def _metric_specs(shock_label: str) -> tuple[tuple[str, str, str, str], ...]:
    return (
        ("/computed/basis_a_roic_after_tax_pct", "Basis A After-Tax ROIC", "basis_a_roic_after_tax_pct", "pct"),
        ("/computed/basis_b_roic_after_tax_pct", "Basis B After-Tax ROIC", "basis_b_roic_after_tax_pct", "pct"),
        ("/computed/rd_adjusted_roic_after_tax_pct", "R&D-Adjusted ROIC", "rd_adjusted_roic_after_tax_pct", "pct"),
        ("/computed/roe_pct", "Return on Equity (ROE)", "roe_pct", "pct"),
        ("/computed/operating_margin_pct", "Operating Margin", "operating_margin_pct", "pct"),
        ("/computed/basis_b_capital_turnover", "Basis B Capital Turnover", "basis_b_capital_turnover", "mult"),
        ("/computed/basis_a_net_debt", "Basis A Net Debt", "basis_a_net_debt", "usd"),
        ("/computed/basis_b_debt", "Basis B Total Debt", "basis_b_debt", "usd"),
        ("/computed/basis_b_net_debt", "Basis B Net Debt", "basis_b_net_debt", "usd"),
        ("/computed/basis_b_debt_to_ebitda", "Basis B Debt / EBITDA", "basis_b_debt_to_ebitda", "mult"),
        (
            "/computed/uncommenced_lease_commitments",
            "Uncommenced Leases (Off-BS)",
            "uncommenced_lease_commitments",
            "usd",
        ),
        ("/computed/gross_interest_coverage", "Gross Interest Coverage", "gross_interest_coverage", "mult"),
        ("/computed/all_in_interest_coverage", "All-In Interest Coverage", "all_in_interest_coverage", "mult"),
        ("/computed/current_ratio", "Current Ratio", "current_ratio", "mult"),
        ("/computed/headline_fcf", "Headline Free Cash Flow", "headline_fcf", "usd"),
        ("/computed/sbc_adjusted_fcf", "SBC-Adjusted FCF", "sbc_adjusted_fcf", "usd"),
        ("/computed/rsu_tax_adjusted_fcf", "RSU-Tax-Adjusted FCF", "rsu_tax_adjusted_fcf", "usd"),
        ("/computed/rd_research_asset", "Capitalized R&D Asset", "rd_research_asset", "usd"),
        ("/computed/lease_adjusted_ebit", "Lease-Adjusted EBIT", "lease_adjusted_ebit", "usd"),
        ("/computed/stressed_ebit", f"Stressed EBIT ({shock_label})", "stressed_ebit", "usd"),
        (
            "/computed/stressed_ebit_change_pct",
            f"Stressed EBIT % Change ({shock_label})",
            "stressed_ebit_change_pct",
            "pct",
        ),
        (
            "/computed/stressed_all_in_interest_coverage",
            f"Stressed All-In Coverage ({shock_label})",
            "stressed_all_in_interest_coverage",
            "mult",
        ),
        ("/computed/degree_of_operating_leverage", "Operating Leverage (DOL)", "degree_of_operating_leverage", "mult"),
    )


def _format_val(val: float | None, fmt: str) -> str:
    if val is None:
        return "N/A"
    if fmt == "usd":
        return format_usd_millions(val)
    if fmt == "pct":
        return format_pct(val)
    return format_multiple(val)


def _build_lab1_2_computed_metrics(
    a: Lab12ScreenResult,
    p: Lab12ScreenResult,
    *,
    shock_pct: float,
) -> list[LabComputedMetric]:
    shock_label = f"{shock_pct:.0f}% rev" if shock_pct < 0 else "0% rev"
    tones: dict[str, LabMetricTone] = {
        "/computed/basis_b_roic_after_tax_pct": _tone_roic(a.basis_b_roic_after_tax_pct),
        "/computed/rd_adjusted_roic_after_tax_pct": _tone_roic(a.rd_adjusted_roic_after_tax_pct),
        "/computed/all_in_interest_coverage": _tone_cov(a.all_in_interest_coverage),
        "/computed/stressed_all_in_interest_coverage": (
            "danger" if a.stress_breaks_all_in_coverage else _tone_cov(a.stressed_all_in_interest_coverage)
        ),
        "/computed/stressed_ebit": "danger" if a.stress_breaks_operating_profit else "positive",
        "/computed/sbc_adjusted_fcf": "positive" if a.sbc_adjusted_fcf > 0 else "danger",
        "/computed/basis_b_debt_to_ebitda": ("positive" if (a.basis_b_debt_to_ebitda or 0.0) <= 2.0 else "caution"),
    }
    metrics: list[LabComputedMetric] = []
    for path, label, attr, fmt in _metric_specs(shock_label):
        av = getattr(a, attr)
        pv = getattr(p, attr)
        metrics.append(
            LabComputedMetric(
                path=path,
                label=label,
                value=av,
                formatted_value=_format_val(av, fmt),
                peer_value=pv,
                peer_formatted_value=_format_val(pv, fmt),
                tone=tones.get(path, "neutral"),
            )
        )
    return metrics


def build_lab1_2_workspace_data(
    *,
    anchor: Core8CompanyEntry,
    peer: Core8CompanyEntry,
    inputs: LabPhase1Inputs | None = None,
) -> LabWorkspaceData:
    """Build deterministic Lab 1.2 filing lines, /computed/* metrics, dual verdicts, and screen params."""
    shock_pct = _clamp_shock(inputs.stress_shock_pct) if inputs is not None else -20.0
    rd_life = inputs.rd_amort_life_years if inputs is not None else None
    a_res = verify_company_lab1_2(anchor, shock_pct=shock_pct, rd_amort_life=rd_life)
    p_res = verify_company_lab1_2(peer, shock_pct=shock_pct)
    computed_metrics = _build_lab1_2_computed_metrics(a_res, p_res, shock_pct=shock_pct)
    by_path = {m.path: m for m in computed_metrics}

    pill_paths = [
        "/computed/basis_b_roic_after_tax_pct",
        "/computed/rd_adjusted_roic_after_tax_pct" if anchor.rd_history.applicable else "/computed/roe_pct",
        "/computed/all_in_interest_coverage",
        "/computed/stressed_all_in_interest_coverage",
        "/computed/basis_b_debt_to_ebitda",
        "/computed/sbc_adjusted_fcf",
        "/computed/current_ratio",
    ]
    available_pills = [
        EvidencePill(label=by_path[p].label, computed_path=p, formatted_value=by_path[p].formatted_value)
        for p in pill_paths
    ]
    return LabWorkspaceData(
        filing_lines=build_lab1_2_filing_lines(anchor, peer),
        computed_metrics=computed_metrics,
        available_evidence_pills=available_pills,
        verdict_options=list(LAB1_2_LENDER_VERDICTS),
        primary_verdict_label="Lender Verdict (Credit Safety)",
        secondary_verdict_label="Owner Verdict (Business Quality)",
        secondary_verdict_options=list(LAB1_2_OWNER_VERDICTS),
        clinic_tieback_prompt=LAB1_2_DIAGNOSTIC_PROMPT,
        clinic_tieback_options=list(LAB1_2_DIAGNOSTIC_OPTIONS),
        required_tag_line_ids=list(LAB1_2_REQUIRED_TAG_LINES),
        screen_params=build_lab1_2_screen_params(anchor),
    )


__all__ = [
    "LAB1_2_AFTER_SESSION_ID",
    "LAB1_2_DIAGNOSTIC_CORRECT_OPTION",
    "LAB1_2_DIAGNOSTIC_OPTIONS",
    "LAB1_2_DIAGNOSTIC_PROMPT",
    "LAB1_2_ID",
    "LAB1_2_LENDER_VERDICTS",
    "LAB1_2_NEXT_SESSION_ID",
    "LAB1_2_OWNER_VERDICTS",
    "LAB1_2_REQUIRED_TAG_LINES",
    "build_lab1_2_filing_lines",
    "build_lab1_2_screen_params",
    "build_lab1_2_workspace_data",
    "format_multiple",
]
