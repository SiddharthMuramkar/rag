"""Audited SEC Form 10-K filing line builders and client 60 fps screen parameters for Lab 1.2."""

from __future__ import annotations

from collections.abc import Callable

from labs.lab1_1_data import format_usd_millions
from labs.library_models import Core8CompanyEntry
from labs.models import (
    Lab12ClientScreenParams,
    LabFilingLine,
    LabStatementKind,
)


def build_lab1_2_screen_params(anchor: Core8CompanyEntry) -> Lab12ClientScreenParams:
    """Extract audited Anchor Company inputs powering Lab 1.2's live browser 60 fps screen & stress slider."""
    inc = anchor.latest_income_statement
    bs = anchor.latest_balance_sheet
    cf = anchor.latest_cash_flow
    ls = anchor.lease_schedule
    rd = anchor.rd_history
    split = anchor.revenue_shock_split
    return Lab12ClientScreenParams(
        revenue=inc.revenue,
        ebit=inc.ebit,
        net_income=inc.net_income_consolidated,
        depreciation=cf.depreciation_amortization,
        interest_expense=inc.gross_interest_expense,
        tax_rate=inc.effective_tax_rate,
        book_equity=bs.book_equity,
        headline_debt=bs.headline_debt,
        cash=bs.cash,
        short_term_investments=bs.short_term_investments,
        current_assets=bs.current_assets,
        accounts_receivable=bs.accounts_receivable,
        current_liabilities=bs.current_liabilities,
        operating_lease_liability=bs.operating_lease_total,
        hidden_finance_lease_liability=bs.extra_finance_leases,
        lease_discount_rate_pct=ls.discount_rate_pct,
        lease_commitments=list(ls.y1_to_y5_commitments),
        thereafter_lease_commitment=ls.thereafter_commitment,
        uncommenced_lease_commitments=ls.uncommenced_lease_commitments,
        capitalized_interest=inc.capitalized_interest,
        operating_cash_flow=cf.operating_cash_flow,
        capex=cf.capex,
        stock_based_comp=cf.stock_based_compensation,
        rsu_tax_withholdings=cf.rsu_tax_withholdings,
        rd_applicable=rd.applicable,
        current_rd=rd.current_rd if rd.applicable else 0.0,
        past_rd_by_year=list(rd.past_rd_oldest_to_newest) if rd.applicable else [],
        default_rd_amort_life=rd.default_amort_life_years or 5,
        variable_costs=split.variable_cost,
        fixed_costs=split.fixed_cost,
    )


_LineExtractor = Callable[[Core8CompanyEntry], float]

_LAB1_2_LINE_SPECS: tuple[tuple[str, LabStatementKind, str, str, bool, _LineExtractor], ...] = (
    (
        "line.revenue",
        "income_statement",
        "Revenue",
        "/computed/line_revenue_m",
        False,
        lambda c: c.latest_income_statement.revenue,
    ),
    (
        "line.ebit",
        "income_statement",
        "Operating Income (EBIT)",
        "/computed/line_ebit_m",
        True,
        lambda c: c.latest_income_statement.ebit,
    ),
    (
        "line.gross_interest",
        "income_statement",
        "Gross Interest Expense",
        "/computed/line_gross_interest_m",
        True,
        lambda c: c.latest_income_statement.gross_interest_expense,
    ),
    (
        "line.capitalized_interest",
        "income_statement",
        "Capitalized Interest (Footnote)",
        "/computed/line_capitalized_interest_m",
        False,
        lambda c: c.latest_income_statement.capitalized_interest,
    ),
    (
        "line.rd_expense",
        "income_statement",
        "Research & Development (R&D)",
        "/computed/line_rd_expense_m",
        False,
        lambda c: c.latest_income_statement.rd_expense,
    ),
    (
        "line.headline_debt",
        "balance_sheet",
        "Headline Debt (ST + LT Borrowings)",
        "/computed/line_headline_debt_m",
        False,
        lambda c: c.latest_balance_sheet.headline_debt,
    ),
    (
        "line.operating_leases",
        "balance_sheet",
        "ASC 842 Operating Lease Liabilities",
        "/computed/line_operating_leases_m",
        True,
        lambda c: c.latest_balance_sheet.operating_lease_total,
    ),
    (
        "line.hidden_finance_leases",
        "balance_sheet",
        "Hidden Footnote Finance Leases",
        "/computed/line_hidden_finance_leases_m",
        False,
        lambda c: c.latest_balance_sheet.extra_finance_leases,
    ),
    (
        "line.uncommenced_leases",
        "balance_sheet",
        "Uncommenced Leases (Informational)",
        "/computed/line_uncommenced_leases_m",
        False,
        lambda c: c.lease_schedule.uncommenced_lease_commitments,
    ),
    (
        "line.cash_and_st_investments",
        "balance_sheet",
        "Cash & Short-Term Investments",
        "/computed/line_cash_st_inv_m",
        True,
        lambda c: c.latest_balance_sheet.cash_and_st_investments,
    ),
    (
        "line.book_equity",
        "balance_sheet",
        "Book Equity",
        "/computed/line_book_equity_m",
        False,
        lambda c: c.latest_balance_sheet.book_equity,
    ),
    (
        "line.sbc",
        "cash_flow",
        "Stock-Based Compensation (SBC)",
        "/computed/line_sbc_m",
        False,
        lambda c: c.latest_cash_flow.stock_based_compensation,
    ),
    (
        "line.rsu_tax_withholdings",
        "cash_flow",
        "RSU Tax Withholdings (Financing CF)",
        "/computed/line_rsu_tax_m",
        False,
        lambda c: c.latest_cash_flow.rsu_tax_withholdings,
    ),
)


def build_lab1_2_filing_lines(anchor: Core8CompanyEntry, peer: Core8CompanyEntry) -> list[LabFilingLine]:
    """Build client-safe audited 10-K filing lines comparing the Anchor Company and Lab 1.2 contrast peer."""
    refs = anchor.filing.key_reports
    lines: list[LabFilingLine] = []
    for line_id, stmt, label, path, req, extract in _LAB1_2_LINE_SPECS:
        a_val = float(extract(anchor))
        p_val = float(extract(peer))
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
