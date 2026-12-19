"""Deterministic Lab 1.1 (Follow the Cash) 10-K filing lines, /computed/* metrics, and company cards."""

from __future__ import annotations

from core.domain import EvidencePill
from core.finance.lab_checks import Lab11CashCheckResult
from labs.library import verify_company_lab1_1
from labs.library_models import Core8CompanyEntry
from labs.models import (
    ClinicTiebackOption,
    CompanyCardView,
    LabComputedMetric,
    LabFilingLine,
    LabMetricTone,
    LabStatementKind,
    LabWorkspaceData,
)

LAB1_1_ID = "lab.1_1"
LAB1_1_AFTER_SESSION_ID = "session.1_04a_cashflow_statements_illustrations"
LAB1_1_NEXT_SESSION_ID = "session.1_05_accounting_inconsistencies"

LAB1_1_VERDICT_OPTIONS: tuple[str, ...] = ("Cash-Backed", "Mixed — Watch Closely", "Cash Mirage")

LAB1_1_REQUIRED_TAG_LINES: tuple[str, ...] = (
    "line.net_income",
    "line.operating_cash_flow",
    "line.capex",
    "line.ending_cash_and_restricted",
)

LAB1_1_CLINIC_TIEBACK_PROMPT = (
    "Think back to the neighborhood clinic treating a patient today and collecting payment next month. "
    "What explains the gap between reported Net Income and cash arriving in the bank?"
)

LAB1_1_CLINIC_CORRECT_OPTION = "timing_and_noncash"

LAB1_1_CLINIC_OPTIONS: tuple[ClinicTiebackOption, ...] = (
    ClinicTiebackOption(
        option_id="timing_and_noncash",
        label="Payment timing (working capital) and non-cash charges or gains separate profit from cash.",
    ),
    ClinicTiebackOption(
        option_id="profit_equals_cash",
        label="Reported Net Income always lands in the bank account dollar-for-dollar in the same year.",
    ),
    ClinicTiebackOption(
        option_id="capex_in_net_income",
        label="Capital expenditures are deducted in full inside Net Income before Operating Cash Flow.",
    ),
)

_PILL_PATHS: tuple[str, ...] = (
    "/computed/ocf_to_net_income_pct",
    "/computed/free_cash_flow_m",
    "/computed/payout_pct_of_fcf",
    "/computed/payout_funding_gap_m",
    "/computed/bs_cash_and_restricted_m",
)

_LINE_SPECS: tuple[tuple[str, LabStatementKind, str, str, str, bool], ...] = (
    (
        "line.net_income",
        "income_statement",
        "Net Income (Consolidated)",
        "net_income_consolidated",
        "/computed/net_income_m",
        True,
    ),
    (
        "line.non_cash_gains",
        "income_statement",
        "Non-Cash Investment Gains",
        "non_cash_investment_gains",
        "/computed/non_cash_gains_m",
        False,
    ),
    (
        "line.bs_cash",
        "balance_sheet",
        "Cash and Cash Equivalents (Balance Sheet)",
        "cash",
        "/computed/bs_cash_m",
        False,
    ),
    (
        "line.restricted_cash",
        "balance_sheet",
        "Restricted Cash (Balance Sheet)",
        "restricted_cash",
        "/computed/bs_restricted_cash_m",
        False,
    ),
    (
        "line.accounts_receivable",
        "balance_sheet",
        "Accounts Receivable",
        "accounts_receivable",
        "/computed/accounts_receivable_m",
        False,
    ),
    ("line.inventories", "balance_sheet", "Inventories", "inventories", "/computed/inventories_m", False),
    (
        "line.accounts_payable",
        "balance_sheet",
        "Accounts Payable",
        "accounts_payable",
        "/computed/accounts_payable_m",
        False,
    ),
    (
        "line.operating_cash_flow",
        "cash_flow",
        "Operating Cash Flow (OCF)",
        "operating_cash_flow",
        "/computed/operating_cash_flow_m",
        True,
    ),
    ("line.capex", "cash_flow", "Capital Expenditures (CapEx)", "capex", "/computed/capex_m", True),
    ("line.dividends_paid", "cash_flow", "Cash Dividends Paid", "dividends_paid", "/computed/dividends_paid_m", False),
    ("line.buybacks", "cash_flow", "Share Repurchases (Buybacks)", "buybacks", "/computed/buybacks_m", False),
    (
        "line.ending_cash_and_restricted",
        "cash_flow",
        "Ending Cash & Restricted Cash (Cash Flow Statement)",
        "ending_cash_and_restricted",
        "/computed/cf_ending_cash_and_restricted_m",
        True,
    ),
)


def format_usd_millions(value: float) -> str:
    """Format a USD-millions figure cleanly with commas (preserving one decimal on fractional filings)."""
    sign = "-" if value < 0 else ""
    magnitude = abs(value)
    if abs(magnitude - round(magnitude)) < 0.05 or magnitude >= 10000.0:
        return f"{sign}${round(magnitude):,.0f}M"
    return f"{sign}${magnitude:,.1f}M"


def format_pct(value: float | None) -> str:
    """Format a deterministic percentage figure for client pills and tables."""
    return "N/A" if value is None else f"{value:.2f}%"


def to_company_card_view(company: Core8CompanyEntry) -> CompanyCardView:
    """Project a frozen Core-8 company entry into its client-safe onboarding card view."""
    f = company.filing
    return CompanyCardView(
        ticker=company.ticker,
        name=company.name,
        archetype=company.archetype,
        sector=company.sector,
        is_starter=company.is_starter,
        starter_order=company.starter_order,
        complexity_note=company.complexity_note,
        fiscal_year_label=f.fiscal_year_label,
        filing_date=f.filing_date,
        accession_number=f.accession_number,
        edgar_url=f.edgar_url,
        units_note=f.units_note,
        contrast_peer_1_1=company.contrast_peers["lab.1_1"],
        contrast_peer_1_2=company.contrast_peers["lab.1_2"],
    )


def _tone_ocf_ratio(ratio: float | None) -> LabMetricTone:
    if ratio is None:
        return "neutral"
    return "positive" if ratio >= 100.0 else ("caution" if ratio >= 80.0 else "danger")


def _stmt_obj(company: Core8CompanyEntry, stmt: LabStatementKind) -> object:
    if stmt == "income_statement":
        return company.latest_income_statement
    if stmt == "balance_sheet":
        return company.latest_balance_sheet
    return company.latest_cash_flow


def _build_filing_lines(anchor: Core8CompanyEntry, peer: Core8CompanyEntry) -> list[LabFilingLine]:
    refs = anchor.filing.key_reports
    lines: list[LabFilingLine] = []
    for line_id, stmt, label, attr, path, req in _LINE_SPECS:
        a_val = float(getattr(_stmt_obj(anchor, stmt), attr))
        p_val = float(getattr(_stmt_obj(peer, stmt), attr))
        lines.append(
            LabFilingLine(
                line_id=line_id,
                statement=stmt,
                label=label,
                anchor_value=a_val,
                peer_value=p_val,
                formatted_anchor=format_usd_millions(a_val),
                formatted_peer=format_usd_millions(p_val),
                computed_path=path,
                taggable=True,
                required_tag=req,
                filing_ref=refs.get(stmt),
            )
        )
    return lines


_USD_SPECS: tuple[tuple[str, str, str], ...] = (
    ("/computed/net_income_m", "Net Income", "net_income"),
    ("/computed/operating_cash_flow_m", "Operating Cash Flow", "operating_cash_flow"),
    ("/computed/capex_m", "Capital Expenditures", "capex"),
    ("/computed/free_cash_flow_m", "Headline Free Cash Flow", "headline_fcf"),
    ("/computed/total_shareholder_payout_m", "Dividends + Buybacks", "total_shareholder_payout"),
    ("/computed/payout_funding_gap_m", "Payout Funding Gap (Payout - FCF)", "payout_funding_gap"),
    ("/computed/bs_cash_and_restricted_m", "BS Cash + Restricted Cash", "bs_cash_and_restricted"),
    ("/computed/cf_ending_cash_and_restricted_m", "CF Ending Cash & Restricted Cash", "cf_ending_cash_and_restricted"),
)

_PCT_SPECS: tuple[tuple[str, str, str], ...] = (
    ("/computed/ocf_to_net_income_pct", "OCF / Net Income", "ocf_to_ni_pct"),
    ("/computed/payout_pct_of_fcf", "Payout % of FCF", "payout_to_fcf_pct"),
)


def _metric_tones(a: Lab11CashCheckResult) -> dict[str, LabMetricTone]:
    pay_tone: LabMetricTone = "caution" if a.payout_exceeds_fcf else "positive"
    return {
        "/computed/operating_cash_flow_m": "positive" if a.operating_cash_flow > 0 else "danger",
        "/computed/free_cash_flow_m": "positive" if a.headline_fcf > 0 else "danger",
        "/computed/payout_funding_gap_m": pay_tone,
        "/computed/cf_ending_cash_and_restricted_m": "positive" if a.cash_reconciles else "danger",
        "/computed/ocf_to_net_income_pct": _tone_ocf_ratio(a.ocf_to_ni_pct),
        "/computed/payout_pct_of_fcf": pay_tone,
    }


def _build_computed_metrics(a: Lab11CashCheckResult, p: Lab11CashCheckResult) -> list[LabComputedMetric]:
    tones = _metric_tones(a)
    metrics: list[LabComputedMetric] = []
    for path, label, attr in _USD_SPECS:
        av, pv = float(getattr(a, attr)), float(getattr(p, attr))
        metrics.append(
            LabComputedMetric(
                path=path,
                label=label,
                value=av,
                formatted_value=format_usd_millions(av),
                peer_value=pv,
                peer_formatted_value=format_usd_millions(pv),
                tone=tones.get(path, "neutral"),
            )
        )
    for path, label, attr in _PCT_SPECS:
        av_opt, pv_opt = getattr(a, attr), getattr(p, attr)
        metrics.append(
            LabComputedMetric(
                path=path,
                label=label,
                value=av_opt,
                formatted_value=format_pct(av_opt),
                peer_value=pv_opt,
                peer_formatted_value=format_pct(pv_opt),
                tone=tones.get(path, "neutral"),
            )
        )
    return metrics


def build_lab1_1_workspace_data(*, anchor: Core8CompanyEntry, peer: Core8CompanyEntry) -> LabWorkspaceData:
    """Build deterministic Lab 1.1 filing lines, /computed/* metrics, and evidence pills (1_00-1_04a firewall)."""
    computed_metrics = _build_computed_metrics(verify_company_lab1_1(anchor), verify_company_lab1_1(peer))
    by_path = {m.path: m for m in computed_metrics}
    available_pills = [
        EvidencePill(label=by_path[p].label, computed_path=p, formatted_value=by_path[p].formatted_value)
        for p in _PILL_PATHS
    ]
    return LabWorkspaceData(
        filing_lines=_build_filing_lines(anchor, peer),
        computed_metrics=computed_metrics,
        available_evidence_pills=available_pills,
        verdict_options=list(LAB1_1_VERDICT_OPTIONS),
        clinic_tieback_prompt=LAB1_1_CLINIC_TIEBACK_PROMPT,
        clinic_tieback_options=list(LAB1_1_CLINIC_OPTIONS),
        required_tag_line_ids=list(LAB1_1_REQUIRED_TAG_LINES),
    )
