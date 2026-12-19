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

LAB1_1_VERDICT_OPTIONS: tuple[str, ...] = (
    "Cash-Backed",
    "Mixed — Watch Closely",
    "Cash Mirage",
)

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


def format_usd_millions(value: float) -> str:
    """Format a USD-millions figure cleanly with commas (preserving one decimal on fractional filings)."""
    sign = "-" if value < 0 else ""
    magnitude = abs(value)
    if abs(magnitude - round(magnitude)) < 0.05 or magnitude >= 10000.0:
        return f"{sign}${round(magnitude):,.0f}M"
    return f"{sign}${magnitude:,.1f}M"


def format_pct(value: float | None) -> str:
    """Format a deterministic percentage figure for client pills and tables."""
    if value is None:
        return "N/A"
    return f"{value:.2f}%"


def to_company_card_view(company: Core8CompanyEntry) -> CompanyCardView:
    """Project a frozen Core-8 company entry into its client-safe onboarding card view."""
    return CompanyCardView(
        ticker=company.ticker,
        name=company.name,
        archetype=company.archetype,
        sector=company.sector,
        is_starter=company.is_starter,
        starter_order=company.starter_order,
        complexity_note=company.complexity_note,
        fiscal_year_label=company.filing.fiscal_year_label,
        filing_date=company.filing.filing_date,
        accession_number=company.filing.accession_number,
        edgar_url=company.filing.edgar_url,
        units_note=company.filing.units_note,
        contrast_peer_1_1=company.contrast_peers["lab.1_1"],
        contrast_peer_1_2=company.contrast_peers["lab.1_2"],
    )


def _tone_ocf_ratio(ratio: float | None) -> LabMetricTone:
    if ratio is None:
        return "neutral"
    if ratio >= 100.0:
        return "positive"
    if ratio >= 80.0:
        return "caution"
    return "danger"


def _tone_payout_gap(chk: Lab11CashCheckResult) -> LabMetricTone:
    return "caution" if chk.payout_exceeds_fcf else "positive"


def _build_filing_lines(anchor: Core8CompanyEntry, peer: Core8CompanyEntry) -> list[LabFilingLine]:
    a_inc, p_inc = anchor.latest_income_statement, peer.latest_income_statement
    a_bs, p_bs = anchor.latest_balance_sheet, peer.latest_balance_sheet
    a_cf, p_cf = anchor.latest_cash_flow, peer.latest_cash_flow
    refs = anchor.filing.key_reports

    specs: tuple[tuple[str, LabStatementKind, str, float, float, str, bool], ...] = (
        ("line.net_income", "income_statement", "Net Income (Consolidated)", a_inc.net_income_consolidated, p_inc.net_income_consolidated, "/computed/net_income_m", True),
        ("line.non_cash_gains", "income_statement", "Non-Cash Investment Gains", a_inc.non_cash_investment_gains, p_inc.non_cash_investment_gains, "/computed/non_cash_gains_m", False),
        ("line.bs_cash", "balance_sheet", "Cash and Cash Equivalents (Balance Sheet)", a_bs.cash, p_bs.cash, "/computed/bs_cash_m", False),
        ("line.restricted_cash", "balance_sheet", "Restricted Cash (Balance Sheet)", a_bs.restricted_cash, p_bs.restricted_cash, "/computed/bs_restricted_cash_m", False),
        ("line.accounts_receivable", "balance_sheet", "Accounts Receivable", a_bs.accounts_receivable, p_bs.accounts_receivable, "/computed/accounts_receivable_m", False),
        ("line.inventories", "balance_sheet", "Inventories", a_bs.inventories, p_bs.inventories, "/computed/inventories_m", False),
        ("line.accounts_payable", "balance_sheet", "Accounts Payable", a_bs.accounts_payable, p_bs.accounts_payable, "/computed/accounts_payable_m", False),
        ("line.operating_cash_flow", "cash_flow", "Operating Cash Flow (OCF)", a_cf.operating_cash_flow, p_cf.operating_cash_flow, "/computed/operating_cash_flow_m", True),
        ("line.capex", "cash_flow", "Capital Expenditures (CapEx)", a_cf.capex, p_cf.capex, "/computed/capex_m", True),
        ("line.dividends_paid", "cash_flow", "Cash Dividends Paid", a_cf.dividends_paid, p_cf.dividends_paid, "/computed/dividends_paid_m", False),
        ("line.buybacks", "cash_flow", "Share Repurchases (Buybacks)", a_cf.buybacks, p_cf.buybacks, "/computed/buybacks_m", False),
        ("line.ending_cash_and_restricted", "cash_flow", "Ending Cash & Restricted Cash (Cash Flow Statement)", a_cf.ending_cash_and_restricted, p_cf.ending_cash_and_restricted, "/computed/cf_ending_cash_and_restricted_m", True),
    )
    return [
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
        for line_id, stmt, label, a_val, p_val, path, req in specs
    ]


def _build_computed_metrics(a_chk: Lab11CashCheckResult, p_chk: Lab11CashCheckResult) -> list[LabComputedMetric]:
    usd_specs: tuple[tuple[str, str, float, float, LabMetricTone], ...] = (
        ("/computed/net_income_m", "Net Income", a_chk.net_income, p_chk.net_income, "neutral"),
        ("/computed/operating_cash_flow_m", "Operating Cash Flow", a_chk.operating_cash_flow, p_chk.operating_cash_flow, "positive" if a_chk.operating_cash_flow > 0 else "danger"),
        ("/computed/capex_m", "Capital Expenditures", a_chk.capex, p_chk.capex, "neutral"),
        ("/computed/free_cash_flow_m", "Headline Free Cash Flow", a_chk.headline_fcf, p_chk.headline_fcf, "positive" if a_chk.headline_fcf > 0 else "danger"),
        ("/computed/total_shareholder_payout_m", "Dividends + Buybacks", a_chk.total_shareholder_payout, p_chk.total_shareholder_payout, "neutral"),
        ("/computed/payout_funding_gap_m", "Payout Funding Gap (Payout - FCF)", a_chk.payout_funding_gap, p_chk.payout_funding_gap, _tone_payout_gap(a_chk)),
        ("/computed/bs_cash_and_restricted_m", "BS Cash + Restricted Cash", a_chk.bs_cash_and_restricted, p_chk.bs_cash_and_restricted, "neutral"),
        ("/computed/cf_ending_cash_and_restricted_m", "CF Ending Cash & Restricted Cash", a_chk.cf_ending_cash_and_restricted, p_chk.cf_ending_cash_and_restricted, "positive" if a_chk.cash_reconciles else "danger"),
    )
    pct_specs: tuple[tuple[str, str, float | None, float | None, LabMetricTone], ...] = (
        ("/computed/ocf_to_net_income_pct", "OCF / Net Income", a_chk.ocf_to_ni_pct, p_chk.ocf_to_ni_pct, _tone_ocf_ratio(a_chk.ocf_to_ni_pct)),
        ("/computed/payout_pct_of_fcf", "Payout % of FCF", a_chk.payout_to_fcf_pct, p_chk.payout_to_fcf_pct, _tone_payout_gap(a_chk)),
    )
    metrics = [
        LabComputedMetric(
            path=path,
            label=label,
            value=a_val,
            formatted_value=format_usd_millions(a_val),
            peer_value=p_val,
            peer_formatted_value=format_usd_millions(p_val),
            tone=tone,
        )
        for path, label, a_val, p_val, tone in usd_specs
    ]
    metrics.extend(
        LabComputedMetric(
            path=path,
            label=label,
            value=a_val,
            formatted_value=format_pct(a_val),
            peer_value=p_val,
            peer_formatted_value=format_pct(p_val),
            tone=tone,
        )
        for path, label, a_val, p_val, tone in pct_specs
    )
    return metrics


def build_lab1_1_workspace_data(*, anchor: Core8CompanyEntry, peer: Core8CompanyEntry) -> LabWorkspaceData:
    """Build deterministic Lab 1.1 filing lines, /computed/* metrics, and evidence pills (1_00-1_04a firewall)."""
    a_chk = verify_company_lab1_1(anchor)
    p_chk = verify_company_lab1_1(peer)
    computed_metrics = _build_computed_metrics(a_chk, p_chk)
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
