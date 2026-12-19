"""Permanent SEC Form 10-K & market provenance tests for Core-8 Shard 2: PG and MSFT."""

from __future__ import annotations

import json
import math
import re
import statistics
from typing import Any

import pytest

from core.finance.adjustments import (
    compute_lease_capitalization,
    compute_rd_capitalization,
)
from core.finance.statements import compute_balance_sheet, compute_cash_flow_statement
from labs import (
    get_baseline_snapshot,
    get_company,
    get_contrast_peer,
    get_filing_traps_for_pair,
    load_real_world_lab_library,
    verify_company_lab1_1,
    verify_company_lab1_2,
)

ACCESSION_RE = re.compile(r"^\d{10}-\d{2}-\d{6}$")
CIK_RE = re.compile(r"^\d{10}$")
RFILE_RE = re.compile(r"^R\d+\.htm(?:-R\d+\.htm)?$")
PLACEHOLDER_RE = re.compile(r"\b(?:foo|bar|baz|lorem|ipsum|todo|tbd|placeholder|dummy|fake)\b", re.IGNORECASE)
OPINION_BANNED_PHRASES = (
    "strong buy",
    "buy rating",
    "sell rating",
    "should buy",
    "should sell",
    "cash mirage",
    "cash-backed",
    "safe cushion",
    "fragile credit",
    "watch leverage",
    "watchlist",
    "dig deeper",
)

# Authoritative SEC EDGAR Form 10-K filing metadata verified live against data.sec.gov.
EXPECTED_FILING_METADATA: dict[str, dict[str, Any]] = {
    "PG": {
        "cik": "0000080424",
        "company_legal_name": "The Procter & Gamble Company",
        "fiscal_year_label": "FY2026",
        "fiscal_year_end": "2026-06-30",
        "filing_date": "2026-08-04",
        "accession_number": "0000080424-26-000103",
        "edgar_url": "https://www.sec.gov/Archives/edgar/data/80424/000008042426000103/pg-20260630.htm",
        "key_reports": {
            "income_statement": "R3.htm",
            "balance_sheet": "R6.htm",
            "cash_flow": "R10.htm",
            "supplemental_leases": "R13.htm",
            "debt": "R38.htm",
            "leases": "R92.htm-R95.htm",
        },
    },
    "MSFT": {
        "cik": "0000789019",
        "company_legal_name": "Microsoft Corporation",
        "fiscal_year_label": "FY2026",
        "fiscal_year_end": "2026-06-30",
        "filing_date": "2026-07-29",
        "accession_number": "0001193125-26-323660",
        "edgar_url": "https://www.sec.gov/Archives/edgar/data/789019/000119312526323660/msft-20260630.htm",
        "key_reports": {
            "income_statement": "R2.htm",
            "balance_sheet": "R4.htm",
            "cash_flow": "R6.htm",
            "debt": "R38.htm",
            "other_income": "R48.htm",
            "leases": "R89.htm-R93.htm",
        },
    },
}

# Verified 3-year Income Statement anchors ($ millions) from PG R3/R11 and MSFT R2/R48.
EXPECTED_IS: dict[str, list[dict[str, float | str]]] = {
    "PG": [
        {
            "fiscal_year": "FY2024",
            "revenue": 84039.0,
            "cogs": 40848.0,
            "rd": 2000.0,
            "ebit": 18545.0,
            "interest_is": 925.0,
            "gross_interest": 925.0,
            "cap_interest": 0.0,
            "pretax": 18761.0,
            "tax": 3787.0,
            "ni_cons": 14974.0,
            "ni_parent": 14879.0,
            "nci": 95.0,
            "non_cash_gains": 0.0,
            "sga": 23305.0,
            "impairment": 1341.0,
            "interest_income": 473.0,
        },
        {
            "fiscal_year": "FY2025",
            "revenue": 84284.0,
            "cogs": 41164.0,
            "rd": 2100.0,
            "ebit": 20451.0,
            "interest_is": 907.0,
            "gross_interest": 907.0,
            "cap_interest": 0.0,
            "pretax": 20167.0,
            "tax": 4102.0,
            "ni_cons": 16065.0,
            "ni_parent": 15974.0,
            "nci": 91.0,
            "non_cash_gains": 0.0,
            "sga": 22669.0,
            "impairment": 0.0,
            "interest_income": 469.0,
        },
        {
            "fiscal_year": "FY2026",
            "revenue": 87032.0,
            "cogs": 43362.0,
            "rd": 2100.0,
            "ebit": 19748.0,
            "interest_is": 877.0,
            "gross_interest": 877.0,
            "cap_interest": 0.0,
            "pretax": 20377.0,
            "tax": 4233.0,
            "ni_cons": 16144.0,
            "ni_parent": 16046.0,
            "nci": 98.0,
            "non_cash_gains": 0.0,
            "sga": 23922.0,
            "impairment": 0.0,
            "interest_income": 430.0,
        },
    ],
    "MSFT": [
        {
            "fiscal_year": "FY2024",
            "revenue": 245122.0,
            "cogs": 74114.0,
            "rd": 29510.0,
            "ebit": 109433.0,
            "interest_is": 2935.0,
            "gross_interest": 2935.0,
            "cap_interest": 0.0,
            "pretax": 107787.0,
            "tax": 19651.0,
            "ni_cons": 88136.0,
            "ni_parent": 88136.0,
            "nci": 0.0,
            "non_cash_gains": -1634.0,
            "sales_marketing": 24456.0,
            "ga": 7609.0,
            "other_income_net": -1646.0,
        },
        {
            "fiscal_year": "FY2025",
            "revenue": 281724.0,
            "cogs": 87831.0,
            "rd": 32488.0,
            "ebit": 128528.0,
            "interest_is": 2385.0,
            "gross_interest": 2385.0,
            "cap_interest": 0.0,
            "pretax": 123627.0,
            "tax": 21795.0,
            "ni_cons": 101832.0,
            "ni_parent": 101832.0,
            "nci": 0.0,
            "non_cash_gains": -5329.0,
            "sales_marketing": 25654.0,
            "ga": 7223.0,
            "other_income_net": -4901.0,
        },
        {
            "fiscal_year": "FY2026",
            "revenue": 331839.0,
            "cogs": 106374.0,
            "rd": 35562.0,
            "ebit": 155237.0,
            "interest_is": 3051.0,
            "gross_interest": 3051.0,
            "cap_interest": 0.0,
            "pretax": 165934.0,
            "tax": 32185.0,
            "ni_cons": 133749.0,
            "ni_parent": 133749.0,
            "nci": 0.0,
            "non_cash_gains": 11047.0,
            "sales_marketing": 26710.0,
            "ga": 7956.0,
            "other_income_net": 10697.0,
        },
    ],
}

# Verified 2-year Balance Sheet anchors ($ millions) from PG R6/R13/R93 and MSFT R4/R23/R92.
EXPECTED_BS: dict[str, list[dict[str, Any]]] = {
    "PG": [
        {
            "fiscal_year": "FY2025",
            "cash": 9556.0,
            "restricted_cash": 0.0,
            "st_inv": 0.0,
            "ar": 6185.0,
            "inv": 7551.0,
            "ca": 25392.0,
            "ppe": 23897.0,
            "rou": 925.0,
            "gw_int": 63560.0,
            "assets": 125231.0,
            "ap": 15227.0,
            "def_rev": 0.0,
            "st_debt": 9513.0,
            "cl": 36058.0,
            "lt_debt": 24995.0,
            "op_lease_curr": 255.0,
            "op_lease_nc": 701.0,
            "fin_lease_curr": 0.0,
            "fin_lease_nc": 0.0,
            "fin_in_headline": True,
            "liab": 72946.0,
            "re": 129973.0,
            "nci": 272.0,
            "equity": 52284.0,
            "goodwill": 41650.0,
            "intangibles": 21910.0,
            "treasury_stock": -138702.0,
        },
        {
            "fiscal_year": "FY2026",
            "cash": 9942.0,
            "restricted_cash": 0.0,
            "st_inv": 0.0,
            "ar": 6056.0,
            "inv": 8170.0,
            "ca": 26208.0,
            "ppe": 25360.0,
            "rou": 846.0,
            "gw_int": 62720.0,
            "assets": 126521.0,
            "ap": 16306.0,
            "def_rev": 0.0,
            "st_debt": 11296.0,
            "cl": 38694.0,
            "lt_debt": 22842.0,
            "op_lease_curr": 246.0,
            "op_lease_nc": 641.0,
            "fin_lease_curr": 0.0,
            "fin_lease_nc": 0.0,
            "fin_in_headline": True,
            "liab": 72210.0,
            "re": 135852.0,
            "nci": 230.0,
            "equity": 54311.0,
            "goodwill": 41276.0,
            "intangibles": 21444.0,
            "treasury_stock": -143008.0,
        },
    ],
    "MSFT": [
        {
            "fiscal_year": "FY2025",
            "cash": 30242.0,
            "restricted_cash": 0.0,
            "st_inv": 64323.0,
            "ar": 69905.0,
            "inv": 938.0,
            "ca": 191131.0,
            "ppe": 204966.0,
            "rou": 24823.0,
            "gw_int": 142113.0,
            "assets": 619003.0,
            "ap": 27724.0,
            "def_rev": 64555.0,
            "st_debt": 2999.0,
            "cl": 141218.0,
            "lt_debt": 40152.0,
            "op_lease_curr": 5424.0,
            "op_lease_nc": 17437.0,
            "fin_lease_curr": 3172.0,
            "fin_lease_nc": 43000.0,
            "fin_in_headline": False,
            "liab": 275524.0,
            "re": 237731.0,
            "nci": 0.0,
            "equity": 343479.0,
            "goodwill": 119509.0,
            "intangibles": 22604.0,
        },
        {
            "fiscal_year": "FY2026",
            "cash": 20935.0,
            "restricted_cash": 0.0,
            "st_inv": 55908.0,
            "ar": 80876.0,
            "inv": 1397.0,
            "ca": 207710.0,
            "ppe": 313076.0,
            "rou": 24177.0,
            "gw_int": 138260.0,
            "assets": 758376.0,
            "ap": 42416.0,
            "def_rev": 72965.0,
            "st_debt": 9227.0,
            "cl": 168825.0,
            "lt_debt": 31067.0,
            "op_lease_curr": 5393.0,
            "op_lease_nc": 16532.0,
            "fin_lease_curr": 4290.0,
            "fin_lease_nc": 62304.0,
            "fin_in_headline": False,
            "liab": 315989.0,
            "re": 328265.0,
            "nci": 0.0,
            "equity": 442387.0,
            "goodwill": 119651.0,
            "intangibles": 18609.0,
        },
    ],
}

# Verified 3-year Cash Flow anchors ($ millions) from PG R10 and MSFT R6.
EXPECTED_CF: dict[str, list[dict[str, float | str | None]]] = {
    "PG": [
        {
            "fiscal_year": "FY2024",
            "ni": 14974.0,
            "da": 2896.0,
            "sbc": 562.0,
            "ocf": 19846.0,
            "capex": 3322.0,
            "fcf": 16524.0,
            "div": 9312.0,
            "buybacks": 5006.0,
            "rsu_tax": 0.0,
            "end_cash": 9482.0,
            "cash_int": 878.0,
        },
        {
            "fiscal_year": "FY2025",
            "ni": 16065.0,
            "da": 2847.0,
            "sbc": 476.0,
            "ocf": 17817.0,
            "capex": 3773.0,
            "fcf": 14044.0,
            "div": 9872.0,
            "buybacks": 6500.0,
            "rsu_tax": 0.0,
            "end_cash": 9556.0,
            "cash_int": 896.0,
        },
        {
            "fiscal_year": "FY2026",
            "ni": 16144.0,
            "da": 3160.0,
            "sbc": 524.0,
            "ocf": 19556.0,
            "capex": 4409.0,
            "fcf": 15147.0,
            "div": 10232.0,
            "buybacks": 5028.0,
            "rsu_tax": 0.0,
            "end_cash": 9942.0,
            "cash_int": 866.0,
        },
    ],
    "MSFT": [
        {
            "fiscal_year": "FY2024",
            "ni": 88136.0,
            "da": 20958.0,
            "sbc": 10734.0,
            "ocf": 118548.0,
            "capex": 44477.0,
            "fcf": 74071.0,
            "div": 21771.0,
            "buybacks": 17254.0,
            "rsu_tax": 0.0,
            "end_cash": 18315.0,
            "cash_int": None,
        },
        {
            "fiscal_year": "FY2025",
            "ni": 101832.0,
            "da": 29433.0,
            "sbc": 11974.0,
            "ocf": 136162.0,
            "capex": 64551.0,
            "fcf": 71611.0,
            "div": 24082.0,
            "buybacks": 18420.0,
            "rsu_tax": 0.0,
            "end_cash": 30242.0,
            "cash_int": None,
        },
        {
            "fiscal_year": "FY2026",
            "ni": 133749.0,
            "da": 38534.0,
            "sbc": 12405.0,
            "ocf": 182935.0,
            "capex": 115948.0,
            "fcf": 66987.0,
            "div": 26445.0,
            "buybacks": 22271.0,
            "rsu_tax": 0.0,
            "end_cash": 20935.0,
            "cash_int": None,
        },
    ],
}


@pytest.mark.parametrize("ticker", ["PG", "MSFT"])
def test_pg_msft_sec_10k_filing_metadata_and_url_provenance(ticker: str) -> None:
    co = get_company(ticker)
    exp = EXPECTED_FILING_METADATA[ticker]
    filing = co.filing

    assert CIK_RE.fullmatch(filing.cik)
    assert ACCESSION_RE.fullmatch(filing.accession_number)
    assert filing.cik != "0000000000"
    assert filing.cik == exp["cik"]
    assert filing.company_legal_name == exp["company_legal_name"]
    assert filing.fiscal_year_label == exp["fiscal_year_label"]
    assert filing.fiscal_year_end == exp["fiscal_year_end"]
    assert filing.filing_date == exp["filing_date"]
    assert filing.accession_number == exp["accession_number"]
    assert filing.edgar_url == exp["edgar_url"]
    assert filing.units_note == "USD millions"

    cik_int = str(int(filing.cik))
    acc_nodash = filing.accession_number.replace("-", "")
    assert f"/data/{cik_int}/{acc_nodash}/" in filing.edgar_url

    assert filing.key_reports == exp["key_reports"]
    for report_ref in filing.key_reports.values():
        assert RFILE_RE.fullmatch(report_ref), f"Malformed SEC R-report pointer: {report_ref}"


@pytest.mark.parametrize("ticker", ["PG", "MSFT"])
def test_pg_msft_income_statement_anchors_and_identities(ticker: str) -> None:
    co = get_company(ticker)
    expected_rows = EXPECTED_IS[ticker]
    assert len(co.income_statements) == 3

    for inc, exp in zip(co.income_statements, expected_rows, strict=True):
        assert inc.fiscal_year == exp["fiscal_year"]
        assert inc.revenue == exp["revenue"]
        assert inc.cogs_or_variable_primary == exp["cogs"]
        assert inc.rd_expense == exp["rd"]
        assert inc.ebit == exp["ebit"]
        assert inc.interest_expense_is == exp["interest_is"]
        assert inc.gross_interest_expense == exp["gross_interest"]
        assert inc.capitalized_interest == exp["cap_interest"]
        assert inc.pretax_income == exp["pretax"]
        assert inc.income_tax_expense == exp["tax"]
        assert inc.net_income_consolidated == exp["ni_cons"]
        assert inc.net_income_parent == exp["ni_parent"]
        assert inc.noncontrolling_interest_income == exp["nci"]
        assert inc.non_cash_investment_gains == exp["non_cash_gains"]

        # Exact IS accounting identities
        assert inc.pretax_income - inc.income_tax_expense == pytest.approx(inc.net_income_consolidated, abs=1e-6)
        assert inc.net_income_parent + inc.noncontrolling_interest_income == pytest.approx(
            inc.net_income_consolidated, abs=1e-6
        )
        assert inc.interest_expense_is + inc.capitalized_interest == pytest.approx(inc.gross_interest_expense, abs=1e-6)
        assert inc.effective_tax_rate == pytest.approx(inc.income_tax_expense / inc.pretax_income, abs=1e-6)

        if ticker == "PG":
            assert inc.notes == {
                "sga": exp["sga"],
                "impairment": exp["impairment"],
                "interest_income": exp["interest_income"],
            }
            assert inc.revenue - inc.cogs_or_variable_primary - inc.notes["sga"] - inc.notes[
                "impairment"
            ] == pytest.approx(inc.ebit, abs=1e-6)
        else:
            assert inc.notes == {
                "sales_marketing": exp["sales_marketing"],
                "ga": exp["ga"],
                "other_income_net": exp["other_income_net"],
            }
            assert inc.revenue - inc.cogs_or_variable_primary - inc.rd_expense - inc.notes["sales_marketing"] - (
                inc.notes["ga"]
            ) == pytest.approx(inc.ebit, abs=1e-6)
            assert inc.ebit + inc.notes["other_income_net"] == pytest.approx(inc.pretax_income, abs=1e-6)


@pytest.mark.parametrize("ticker", ["PG", "MSFT"])
def test_pg_msft_balance_sheet_anchors_leases_and_identity(ticker: str) -> None:
    co = get_company(ticker)
    expected_rows = EXPECTED_BS[ticker]
    assert len(co.balance_sheets) == 2

    for idx, (bs, exp) in enumerate(zip(co.balance_sheets, expected_rows, strict=True)):
        assert bs.fiscal_year == exp["fiscal_year"]
        assert bs.cash == exp["cash"]
        assert bs.restricted_cash == exp["restricted_cash"]
        assert bs.short_term_investments == exp["st_inv"]
        assert bs.accounts_receivable == exp["ar"]
        assert bs.inventories == exp["inv"]
        assert bs.current_assets == exp["ca"]
        assert bs.ppe_net == exp["ppe"]
        assert bs.rou_assets == exp["rou"]
        assert bs.goodwill_and_intangibles == exp["gw_int"]
        assert bs.total_assets == exp["assets"]
        assert bs.accounts_payable == exp["ap"]
        assert bs.deferred_revenue_current == exp["def_rev"]
        assert bs.short_term_debt == exp["st_debt"]
        assert bs.current_liabilities == exp["cl"]
        assert bs.long_term_debt == exp["lt_debt"]
        assert bs.operating_lease_current == exp["op_lease_curr"]
        assert bs.operating_lease_noncurrent == exp["op_lease_nc"]
        assert bs.finance_lease_current == exp["fin_lease_curr"]
        assert bs.finance_lease_noncurrent == exp["fin_lease_nc"]
        assert bs.finance_lease_in_headline_debt is exp["fin_in_headline"]
        assert bs.total_liabilities == exp["liab"]
        assert bs.retained_earnings == exp["re"]
        assert bs.noncontrolling_interest == exp["nci"]
        assert bs.book_equity == exp["equity"]
        assert bs.notes["goodwill"] == exp["goodwill"]
        assert bs.notes["intangibles"] == exp["intangibles"]
        assert bs.notes["goodwill"] + bs.notes["intangibles"] == pytest.approx(bs.goodwill_and_intangibles, abs=1e-6)
        if ticker == "PG":
            assert bs.notes["treasury_stock"] == exp["treasury_stock"]

        # Latest FY identity exact $0; prior FY within SEC $1M table-rounding bound (PG FY25: 125231 vs 72946+52284)
        identity_gap = abs(bs.total_assets - bs.total_liabilities - bs.book_equity)
        if idx == 1:
            assert identity_gap == 0.0
        else:
            expected_prior_gap = 1.0 if ticker == "PG" else 0.0
            assert identity_gap == expected_prior_gap

    # Latest FY full tie-out through core.finance.statements.compute_balance_sheet
    latest = co.latest_balance_sheet
    extra_fin_curr = 0.0 if latest.finance_lease_in_headline_debt else latest.finance_lease_current
    bs_res = compute_balance_sheet(
        cash=latest.cash,
        short_term_investments=latest.short_term_investments,
        restricted_cash=latest.restricted_cash,
        accounts_receivable=latest.accounts_receivable,
        inventory=latest.inventories,
        other_current_assets=latest.current_assets
        - latest.cash_and_st_investments
        - latest.accounts_receivable
        - latest.inventories,
        ppe_net=latest.ppe_net,
        rou_assets=latest.rou_assets,
        intangibles=latest.goodwill_and_intangibles,
        other_noncurrent_assets=latest.total_assets
        - latest.current_assets
        - latest.ppe_net
        - latest.rou_assets
        - latest.goodwill_and_intangibles
        - latest.restricted_cash,
        accounts_payable=latest.accounts_payable,
        deferred_revenue=latest.deferred_revenue_current,
        short_term_debt=latest.short_term_debt,
        operating_lease_current=latest.operating_lease_current,
        other_current_liabilities=latest.current_liabilities
        - latest.accounts_payable
        - latest.deferred_revenue_current
        - latest.short_term_debt
        - latest.operating_lease_current
        - extra_fin_curr,
        long_term_debt=latest.long_term_debt,
        operating_lease_noncurrent=latest.operating_lease_noncurrent,
        finance_lease_liabilities=latest.extra_finance_leases,
        other_long_term_liabilities=latest.total_liabilities
        - (latest.current_liabilities - extra_fin_curr)
        - latest.long_term_debt
        - latest.operating_lease_noncurrent
        - latest.extra_finance_leases,
        book_equity=latest.book_equity,
        noncontrolling_interest=latest.noncontrolling_interest,
    )
    assert bs_res.balances is True
    assert bs_res.total_debt == pytest.approx(35025.0 if ticker == "PG" else 128813.0, abs=0.05)
    assert bs_res.non_cash_working_capital == pytest.approx(-10886.0 if ticker == "PG" else -19048.0, abs=0.05)


@pytest.mark.parametrize("ticker", ["PG", "MSFT"])
def test_pg_msft_cash_flow_anchors_and_fcf_arithmetic(ticker: str) -> None:
    co = get_company(ticker)
    expected_rows = EXPECTED_CF[ticker]
    assert len(co.cash_flows) == 3

    for inc, cf, exp in zip(co.income_statements, co.cash_flows, expected_rows, strict=True):
        assert cf.fiscal_year == exp["fiscal_year"] == inc.fiscal_year
        assert cf.net_income == exp["ni"] == inc.net_income_consolidated
        assert cf.depreciation_amortization == exp["da"]
        assert cf.stock_based_compensation == exp["sbc"]
        assert cf.operating_cash_flow == exp["ocf"]
        assert cf.capex == exp["capex"]
        assert cf.free_cash_flow == exp["fcf"]
        assert cf.dividends_paid == exp["div"]
        assert cf.buybacks == exp["buybacks"]
        assert cf.rsu_tax_withholdings == exp["rsu_tax"]
        assert cf.ending_cash_and_restricted == exp["end_cash"]
        assert cf.cash_interest_paid == exp["cash_int"]
        assert cf.operating_cash_flow - cf.capex == pytest.approx(cf.free_cash_flow, abs=1e-6)

    latest_bs = co.latest_balance_sheet
    latest_is = co.latest_income_statement
    latest_cf = co.latest_cash_flow
    assert latest_cf.ending_cash_and_restricted == pytest.approx(latest_bs.cash + latest_bs.restricted_cash, abs=1e-6)

    other_op = (
        latest_cf.operating_cash_flow
        - latest_is.net_income_consolidated
        - latest_cf.depreciation_amortization
        - latest_cf.stock_based_compensation
        + latest_is.non_cash_investment_gains
    )
    cf_res = compute_cash_flow_statement(
        latest_is.net_income_consolidated,
        depreciation=latest_cf.depreciation_amortization,
        stock_based_comp=latest_cf.stock_based_compensation,
        non_cash_gains=latest_is.non_cash_investment_gains,
        other_operating_cash=other_op,
        capex=latest_cf.capex,
        dividends=latest_cf.dividends_paid,
        buybacks=latest_cf.buybacks,
        rsu_tax_withholdings=latest_cf.rsu_tax_withholdings,
    )
    assert cf_res.free_cash_flow == pytest.approx(latest_cf.free_cash_flow, abs=1e-6)
    if ticker == "PG":
        assert cf_res.sbc_adjusted_fcf == pytest.approx(14623.0, abs=0.05)
        assert cf_res.total_shareholder_payout == pytest.approx(15260.0, abs=0.05)
    else:
        # MSFT R6 embeds ~$5.6B RSU tax withholding inside Common stock repurchased ($22,271M); rsu_tax=0 prevents double-count.
        assert cf_res.sbc_adjusted_fcf == pytest.approx(54582.0, abs=0.05)
        assert cf_res.rsu_tax_adjusted_fcf == pytest.approx(66987.0, abs=0.05)
        assert cf_res.total_shareholder_payout == pytest.approx(48716.0, abs=0.05)


def test_pg_msft_rd_leases_shock_and_core_finance_verifiers() -> None:
    pg = get_company("PG")
    msft = get_company("MSFT")

    # Verified 6-year XBRL R&D histories (FY2021-FY2026)
    assert pg.rd_history.current_rd == 2100.0
    assert pg.rd_history.past_rd_oldest_to_newest == [1900.0, 2000.0, 2000.0, 2000.0, 2100.0]
    assert msft.rd_history.current_rd == 35562.0
    assert msft.rd_history.past_rd_oldest_to_newest == [20716.0, 24512.0, 27195.0, 29510.0, 32488.0]

    pg_rd = compute_rd_capitalization(
        pg.rd_history.current_rd,
        pg.rd_history.past_rd_oldest_to_newest,
        5,
        stated_ebit=pg.latest_income_statement.ebit,
        stated_book_equity=pg.latest_balance_sheet.book_equity,
    )
    assert pg_rd.unamortized_research_asset == pytest.approx(6180.0, abs=0.05)
    assert pg_rd.net_rd_adjustment == pytest.approx(100.0, abs=0.05)

    msft_rd = compute_rd_capitalization(
        msft.rd_history.current_rd,
        msft.rd_history.past_rd_oldest_to_newest,
        5,
        stated_ebit=msft.latest_income_statement.ebit,
        stated_book_equity=msft.latest_balance_sheet.book_equity,
    )
    assert msft_rd.unamortized_research_asset == pytest.approx(95038.8, abs=0.05)
    assert msft_rd.net_rd_adjustment == pytest.approx(8677.8, abs=0.05)

    # Verified Lease Schedules (PG Note 12 R22/R92-R95; MSFT Note 13 R23/R89-R93)
    assert pg.lease_schedule.discount_rate_pct == 5.6
    assert pg.lease_schedule.weighted_avg_term_years == 6.0
    assert pg.lease_schedule.reported_operating_lease_pv == 887.0
    assert pg.lease_schedule.y1_to_y5_commitments == [246.0, 205.0, 171.0, 126.0, 82.0]
    assert pg.lease_schedule.thereafter_commitment == 198.0
    assert sum(pg.lease_schedule.y1_to_y5_commitments) + pg.lease_schedule.thereafter_commitment == 1028.0
    assert pg.lease_schedule.uncommenced_lease_commitments == 0.0
    assert pg.lease_schedule.variable_lease_cost == 85.0

    assert msft.lease_schedule.discount_rate_pct == 3.7
    assert msft.lease_schedule.weighted_avg_term_years == 6.0
    assert msft.lease_schedule.reported_operating_lease_pv == 21925.0
    assert msft.lease_schedule.y1_to_y5_commitments == [6082.0, 4334.0, 3146.0, 2612.0, 2316.0]
    assert msft.lease_schedule.thereafter_commitment == 6216.0
    assert sum(msft.lease_schedule.y1_to_y5_commitments) + msft.lease_schedule.thereafter_commitment == 24706.0
    assert msft.lease_schedule.uncommenced_lease_commitments == 329100.0
    assert msft.lease_schedule.variable_lease_cost == 0.0
    assert "Note 13" in msft.lease_schedule.bs_location_note
    assert "Note 14" not in msft.lease_schedule.bs_location_note

    # Post-ASC 842 lease anti-double-count verification
    for co, exp_debt, exp_imp_int in ((pg, 35025.0, 49.67), (msft, 128813.0, 811.23)):
        bs = co.latest_balance_sheet
        ls = co.lease_schedule
        res_add = compute_lease_capitalization(
            ls.y1_to_y5_commitments,
            ls.discount_rate_pct,
            stated_debt=bs.headline_debt,
            stated_ebit=co.latest_income_statement.ebit,
            thereafter_commitment=ls.thereafter_commitment,
            post_asc842=True,
            stated_debt_includes_operating_leases=False,
            reported_operating_lease_liability=bs.operating_lease_total,
            hidden_finance_lease_liability=bs.extra_finance_leases,
            uncommenced_lease_commitments=ls.uncommenced_lease_commitments,
        )
        res_nodouble = compute_lease_capitalization(
            ls.y1_to_y5_commitments,
            ls.discount_rate_pct,
            stated_debt=bs.headline_debt + bs.operating_lease_total,
            stated_ebit=co.latest_income_statement.ebit,
            thereafter_commitment=ls.thereafter_commitment,
            post_asc842=True,
            stated_debt_includes_operating_leases=True,
            reported_operating_lease_liability=bs.operating_lease_total,
            hidden_finance_lease_liability=bs.extra_finance_leases,
            uncommenced_lease_commitments=ls.uncommenced_lease_commitments,
        )
        assert res_add.adjusted_debt == pytest.approx(exp_debt, abs=0.05)
        assert res_nodouble.adjusted_debt == pytest.approx(exp_debt, abs=0.05)
        assert res_add.imputed_interest == pytest.approx(exp_imp_int, abs=0.02)

    # Revenue shock cost-split identity: Revenue - Variable - Fixed == EBIT
    for co in (pg, msft):
        inc = co.latest_income_statement
        sp = co.revenue_shock_split
        assert inc.revenue - sp.variable_cost - sp.fixed_cost == pytest.approx(inc.ebit, abs=1e-6)

    # Full Lab 1.1 & Lab 1.2 deterministic verifier anchors
    pg_l1 = verify_company_lab1_1(pg)
    assert pg_l1.ocf_to_ni_pct == 121.13
    assert pg_l1.headline_fcf == 15147.0
    assert pg_l1.payout_to_fcf_pct == 100.75
    assert pg_l1.payout_exceeds_fcf is True

    pg_l2 = verify_company_lab1_2(pg)
    assert pg_l2.roe_pct == 29.73
    assert pg_l2.basis_a_roic_after_tax_pct == 19.93
    assert pg_l2.basis_b_roic_after_tax_pct == 19.71
    assert pg_l2.rd_adjusted_roic_after_tax_pct == 18.38
    assert pg_l2.basis_b_debt_to_ebitda == 1.53
    assert pg_l2.all_in_interest_coverage == 21.36
    assert pg_l2.stressed_ebit == 11014.0
    assert pg_l2.stressed_all_in_interest_coverage == 11.94
    assert pg_l2.current_ratio == 0.68
    assert pg_l2.quick_ratio == 0.41

    msft_l1 = verify_company_lab1_1(msft)
    assert msft_l1.ocf_to_ni_pct == 136.77
    assert msft_l1.headline_fcf == 66987.0
    assert msft_l1.payout_to_fcf_pct == 72.72
    assert msft_l1.payout_exceeds_fcf is False

    msft_l2 = verify_company_lab1_2(msft)
    assert msft_l2.roe_pct == 30.23
    assert msft_l2.basis_a_net_debt == -36549.0
    assert msft_l2.basis_b_net_debt == 51970.0
    assert msft_l2.basis_a_roic_after_tax_pct == 30.83
    assert msft_l2.basis_b_roic_after_tax_pct == 25.31
    assert msft_l2.rd_adjusted_roic_after_tax_pct == 22.42
    assert msft_l2.basis_a_debt_to_ebitda == 0.21
    assert msft_l2.basis_b_debt_to_ebitda == 0.66
    assert msft_l2.all_in_interest_coverage == 40.4
    assert msft_l2.stressed_ebit == 110144.0
    assert msft_l2.stressed_all_in_interest_coverage == 28.73


@pytest.mark.parametrize(
    ("ticker", "exp_cum_pct", "exp_cagr", "exp_vol", "exp_mdd", "exp_beta", "exp_corr", "first_r", "last_r"),
    [
        ("PG", 36.08, 6.36, 19.24, -21.46, 0.34, 0.27, 0.131414, 0.070496),
        ("MSFT", 53.57, 8.96, 26.50, -30.53, 1.06, 0.62, 0.017333, -0.064702),
    ],
)
def test_pg_msft_60_month_returns_cumulative_and_risk_stats(
    ticker: str,
    exp_cum_pct: float,
    exp_cagr: float,
    exp_vol: float,
    exp_mdd: float,
    exp_beta: float,
    exp_corr: float,
    first_r: float,
    last_r: float,
) -> None:
    lib = load_real_world_lab_library()
    spy = lib.benchmark_returns_60m
    series = get_company(ticker).monthly_returns_60m

    assert series.window_start == "2021-11"
    assert series.window_end == "2026-11"
    assert len(series.months) == 60
    assert len(series.returns) == 60
    assert series.months == spy.months
    assert series.returns[0] == pytest.approx(first_r, abs=1e-6)
    assert series.returns[-1] == pytest.approx(last_r, abs=1e-6)

    wealth = 1.0
    peak = 1.0
    max_dd = 0.0
    for r in series.returns:
        assert math.isfinite(r)
        wealth *= 1.0 + r
        peak = max(peak, wealth)
        max_dd = min(max_dd, wealth / peak - 1.0)

    cum_pct = (wealth - 1.0) * 100.0
    cagr_pct = (wealth ** (12.0 / 60.0) - 1.0) * 100.0
    ann_vol_pct = statistics.stdev(series.returns) * math.sqrt(12.0) * 100.0
    m_r = statistics.mean(series.returns)
    m_b = statistics.mean(spy.returns)
    cov = sum((x - m_r) * (y - m_b) for x, y in zip(series.returns, spy.returns, strict=True)) / 59.0
    beta = cov / statistics.variance(spy.returns)
    corr = cov / (statistics.stdev(series.returns) * statistics.stdev(spy.returns))

    assert cum_pct == pytest.approx(exp_cum_pct, abs=0.05)
    assert cagr_pct == pytest.approx(exp_cagr, abs=0.02)
    assert series.cagr_pct == exp_cagr
    assert ann_vol_pct == pytest.approx(exp_vol, abs=0.02)
    assert series.ann_vol_pct == exp_vol
    assert max_dd * 100.0 == pytest.approx(exp_mdd, abs=0.02)
    assert series.max_drawdown_pct == exp_mdd
    assert beta == pytest.approx(exp_beta, abs=0.01)
    assert series.beta_vs_spy == exp_beta
    assert corr == pytest.approx(exp_corr, abs=0.01)
    assert series.corr_vs_spy == exp_corr


def test_pg_msft_contrast_peers_baseline_neutrality_trap_grounding_and_zero_placeholders() -> None:
    assert get_contrast_peer("PG", "lab.1_1") == "MSFT"
    assert get_contrast_peer("PG", "lab.1_2") == "DAL"
    assert get_contrast_peer("MSFT", "lab.1_1") == "COST"
    assert get_contrast_peer("MSFT", "lab.1_2") == "PG"

    for ticker in ("PG", "MSFT"):
        co = get_company(ticker)
        serialized = json.dumps(co.model_dump())
        assert not PLACEHOLDER_RE.search(serialized), f"Placeholder token detected in {ticker}"

        for lab_id in ("lab.1_1", "lab.1_2"):
            snap = get_baseline_snapshot(ticker, lab_id)
            assert snap.verdict.is_baseline_snapshot is True
            assert snap.verdict.primary_call == "baseline_snapshot"
            assert snap.verdict.secondary_call is None
            joined = " ".join(snap.neutral_filing_truths).lower()
            for banned in OPINION_BANNED_PHRASES:
                assert banned not in joined, f"Banned opinion phrase {banned!r} in {ticker} {lab_id} baseline"
            # Baseline snapshots must remain declarative filing truths, never copying Trap Card prompt questions
            for truth in snap.neutral_filing_truths:
                assert "?" not in truth

    # Verify all 3 PG Trap Cards are numerically grounded in PG FY2026 10-K facts
    pg_traps = {
        t.trap_id: t
        for t in (
            *get_filing_traps_for_pair("lab.1_1", anchor_ticker="PG", peer_ticker="MSFT"),
            *get_filing_traps_for_pair("lab.1_2", anchor_ticker="PG", peer_ticker="DAL"),
        )
    }
    assert set(pg_traps) == {
        "trap.lab1_1.pg.fcf_payout_treasury_stock",
        "trap.lab1_2.pg.low_current_ratio_supplier_float",
        "trap.lab1_2.pg.goodwill_intangibles_roe_roic",
    }
    for trap in pg_traps.values():
        assert not PLACEHOLDER_RE.search(json.dumps(trap.model_dump()))
        assert all(RFILE_RE.fullmatch(ref) for ref in trap.filing_refs)

    t_pg_fcf = pg_traps["trap.lab1_1.pg.fcf_payout_treasury_stock"]
    for token in ("$19,556M", "$4,409M", "$15,147M", "$15,260M", "$10,232M", "$5,028M", "-$143,008M", "$54,311M"):
        assert token in t_pg_fcf.deterministic_truth

    t_pg_cr = pg_traps["trap.lab1_2.pg.low_current_ratio_supplier_float"]
    for token in (
        "0.68x",
        "0.41x",
        "$16,306M",
        "-$10,886M",
        "$11,296M",
        "$4,837M",
        "$6,457M",
        "1.53x",
        "21.36x",
        "11.94x",
    ):
        assert token in t_pg_cr.deterministic_truth
    # Must accurately break out commercial paper ($4.8B) vs current LT debt ($6.5B), never mislabeling full $11.3B as CP
    assert "$11,296M commercial paper" not in t_pg_cr.deterministic_truth
    assert "$11.3B of short-term commercial paper" not in t_pg_cr.opinion_stress_prompt
    assert "$4.8B commercial paper" in t_pg_cr.opinion_stress_prompt

    t_pg_gw = pg_traps["trap.lab1_2.pg.goodwill_intangibles_roe_roic"]
    assert "R14.htm" in t_pg_gw.filing_refs
    for token in ("$41,276M", "$21,444M", "$62,720M", "49.6%", "$1,341M", "29.73%", "19.71%"):
        assert token in t_pg_gw.deterministic_truth

    # Verify all 3 MSFT Trap Cards are numerically grounded in MSFT FY2026 10-K facts
    msft_traps = {
        t.trap_id: t
        for t in (
            *get_filing_traps_for_pair("lab.1_1", anchor_ticker="MSFT", peer_ticker="COST"),
            *get_filing_traps_for_pair("lab.1_2", anchor_ticker="MSFT", peer_ticker="PG"),
        )
    }
    assert set(msft_traps) == {
        "trap.lab1_1.msft.ai_capex_noncash_gains",
        "trap.lab1_2.msft.hidden_leases_net_debt_flip",
        "trap.lab1_2.msft.rd_asset_and_sbc_haircut",
    }
    for trap in msft_traps.values():
        assert not PLACEHOLDER_RE.search(json.dumps(trap.model_dump()))
        assert all(RFILE_RE.fullmatch(ref) for ref in trap.filing_refs)

    t_msft_capex = msft_traps["trap.lab1_1.msft.ai_capex_noncash_gains"]
    for token in ("$133,749M", "$11,047M", "$44,477M", "$115,948M", "$66,987M", "50.1%", "$108.1B"):
        assert token in t_msft_capex.deterministic_truth

    t_msft_lease = msft_traps["trap.lab1_2.msft.hidden_leases_net_debt_flip"]
    for token in ("$66,594M", "$21,925M", "$40,294M", "$128,813M", "30.83%", "25.31%", "0.21x", "0.66x", "$329.1B"):
        assert token in t_msft_lease.deterministic_truth
    # MSFT FY2026 10-K Leases footnote is Note 13 (R23/R89-R93); Note 14 is Contingencies
    assert "Note 13 (R92)" in t_msft_lease.concept_error_prompt
    assert "Note 14" not in t_msft_lease.concept_error_prompt

    t_msft_rd = msft_traps["trap.lab1_2.msft.rd_asset_and_sbc_haircut"]
    for token in (
        "$35,562M",
        "$95,038.8M",
        "+$8,677.8M",
        "46.8%",
        "49.4%",
        "25.31%",
        "22.42%",
        "$12,405M",
        "$54,582M",
        "28.73x",
    ):
        assert token in t_msft_rd.deterministic_truth
