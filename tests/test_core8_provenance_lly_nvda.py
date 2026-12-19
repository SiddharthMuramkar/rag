"""Permanent SEC 10-K & market provenance verification for Core-8 Shard 3: LLY + NVDA.

Verifies primary EDGAR filing metadata, multi-year financial statement line items,
exact accounting identities, deterministic core/finance adjustments (ASC 842 leases,
Damodaran R&D capitalization, all-in interest coverage, -20% revenue shock),
60-month total-return statistics, baseline snapshot neutrality, Trap Card numerical
grounding, and zero placeholder data for Eli Lilly (LLY) and NVIDIA (NVDA).
"""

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
from core.finance.lab_checks import stress_test_revenue_shock
from core.finance.statements import compute_balance_sheet
from labs import (
    get_baseline_snapshot,
    get_company,
    get_contrast_peer,
    load_real_world_lab_library,
    verify_company_lab1_1,
    verify_company_lab1_2,
)
from labs.library_models import Core8CompanyEntry, FilingTrapSpec

ACCESSION_RE = re.compile(r"^\d{10}-\d{2}-\d{6}$")
REPORT_REF_RE = re.compile(r"^R\d+\.htm$")
FORBIDDEN_OPINION_RE = re.compile(
    r"\b(?:strong\s+buy|buy\s+rating|sell\s+rating|price\s+target|overvalued|undervalued|"
    r"we\s+recommend|should\s+buy|should\s+sell|invest\s+in|avoid\s+the\s+stock)\b",
    re.IGNORECASE,
)
PLACEHOLDER_RE = re.compile(
    r"\b(?:foo|bar|baz|todo|tbd|placeholder|lorem|ipsum|dummy|mocked|example\.com)\b",
    re.IGNORECASE,
)


def _lly() -> Core8CompanyEntry:
    return get_company("LLY")


def _nvda() -> Core8CompanyEntry:
    return get_company("NVDA")


def _traps_for(ticker: str) -> dict[str, FilingTrapSpec]:
    library = load_real_world_lab_library()
    return {trap.trap_id: trap for trap in library.trap_cards if trap.ticker == ticker}


# ---------------------------------------------------------------------------
# 1. Authoritative SEC EDGAR Filing Provenance & Metadata
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("ticker", "expected"),
    [
        (
            "LLY",
            {
                "cik": "0000059478",
                "legal_name": "Eli Lilly and Company",
                "fy_label": "FY2025",
                "fye": "2025-12-31",
                "filing_date": "2026-02-12",
                "accession": "0000059478-26-000013",
                "doc": "lly-20251231.htm",
                "key_reports": {
                    "income_statement": "R3.htm",
                    "balance_sheet": "R5.htm",
                    "cash_flow": "R9.htm",
                    "borrowings": "R20.htm, R39.htm, R75.htm",
                    "leases": "R19.htm, R71.htm",
                },
            },
        ),
        (
            "NVDA",
            {
                "cik": "0001045810",
                "legal_name": "NVIDIA Corporation",
                "fy_label": "FY2026",
                "fye": "2026-01-25",
                "filing_date": "2026-02-25",
                "accession": "0001045810-26-000021",
                "doc": "nvda-20260125.htm",
                "key_reports": {
                    "income_statement": "R3.htm",
                    "balance_sheet": "R5.htm",
                    "cash_flow": "R9.htm",
                    "debt": "R20.htm, R39.htm",
                    "leases": "R26.htm, R86.htm-R88.htm",
                },
            },
        ),
    ],
)
def test_sec_edgar_filing_metadata_and_url_provenance(ticker: str, expected: dict[str, Any]) -> None:
    company = get_company(ticker)
    filing = company.filing

    assert filing.cik == expected["cik"]
    assert filing.company_legal_name == expected["legal_name"]
    assert filing.fiscal_year_label == expected["fy_label"]
    assert filing.fiscal_year_end == expected["fye"]
    assert filing.filing_date == expected["filing_date"]
    assert ACCESSION_RE.match(filing.accession_number)
    assert filing.accession_number == expected["accession"]
    assert filing.units_note == "USD millions"

    cik_int = str(int(filing.cik))
    accession_nodash = filing.accession_number.replace("-", "")
    expected_url = f"https://www.sec.gov/Archives/edgar/data/{cik_int}/{accession_nodash}/{expected['doc']}"
    assert filing.edgar_url == expected_url
    assert filing.key_reports == expected["key_reports"]


# ---------------------------------------------------------------------------
# 2. Exact Verified Multi-Year Financial Statement Anchors
# ---------------------------------------------------------------------------


def test_lly_exact_verified_statements_fy2023_to_fy2025() -> None:
    """Every LLY line item matches Eli Lilly FY2025 Form 10-K (0000059478-26-000013)."""
    lly = _lly()

    # Income Statements (R3.htm + Note 11 R75.htm gross borrowing interest)
    is_by_fy = {row.fiscal_year: row for row in lly.income_statements}
    assert list(is_by_fy) == ["FY2023", "FY2024", "FY2025"]

    expected_is = {
        "FY2023": (34124.0, 7082.0, 9313.0, 6457.0, 0.0, 486.0, 0.0, 6554.0, 1314.0, 5240.0),
        "FY2024": (45043.0, 8418.0, 10991.0, 12899.0, 0.0, 781.0, 0.0, 12680.0, 2090.0, 10590.0),
        "FY2025": (65179.0, 11052.0, 13337.0, 26302.0, 0.0, 895.0, 0.0, 25731.0, 5091.0, 20640.0),
    }
    for fy, vals in expected_is.items():
        row = is_by_fy[fy]
        assert (
            row.revenue,
            row.cogs_or_variable_primary,
            row.rd_expense,
            row.ebit,
            row.interest_expense_is,
            row.gross_interest_expense,
            row.capitalized_interest,
            row.pretax_income,
            row.income_tax_expense,
            row.net_income_consolidated,
        ) == vals
        assert row.net_income_parent == row.net_income_consolidated
        assert row.noncontrolling_interest_income == 0.0
        assert row.non_cash_investment_gains == 0.0

    assert is_by_fy["FY2025"].notes == {
        "sga": 11094.0,
        "acquired_iprd": 2910.0,
        "impairment_restructuring": 484.0,
        "other_net": 571.0,
    }

    # Balance Sheets (R5.htm + Note 10 Leases R19/R71)
    bs_by_fy = {row.fiscal_year: row for row in lly.balance_sheets}
    assert list(bs_by_fy) == ["FY2024", "FY2025"]

    bs24 = bs_by_fy["FY2024"]
    assert (bs24.cash, bs24.accounts_receivable, bs24.inventories, bs24.current_assets) == (
        3268.0,
        11006.0,
        7589.0,
        32740.0,
    )
    assert (bs24.ppe_net, bs24.rou_assets, bs24.goodwill_and_intangibles, bs24.total_assets) == (
        17102.0,
        1050.0,
        11936.0,
        78715.0,
    )
    assert (
        bs24.short_term_debt,
        bs24.long_term_debt,
        bs24.operating_lease_current,
        bs24.operating_lease_noncurrent,
    ) == (
        5117.0,
        28527.0,
        176.0,
        971.0,
    )
    assert (bs24.current_liabilities, bs24.total_liabilities, bs24.book_equity) == (28376.0, 64443.0, 14272.0)
    assert bs24.notes["sales_rebates"] == 11539.0

    bs25 = bs_by_fy["FY2025"]
    assert (bs25.cash, bs25.accounts_receivable, bs25.inventories, bs25.current_assets) == (
        7268.0,
        17760.0,
        13744.0,
        55629.0,
    )
    assert (bs25.ppe_net, bs25.rou_assets, bs25.goodwill_and_intangibles, bs25.total_assets) == (
        24675.0,
        1260.0,
        12419.0,
        112476.0,
    )
    assert (
        bs25.short_term_debt,
        bs25.long_term_debt,
        bs25.operating_lease_current,
        bs25.operating_lease_noncurrent,
    ) == (
        1635.0,
        40868.0,
        222.0,
        1140.0,
    )
    assert (bs25.current_liabilities, bs25.total_liabilities, bs25.book_equity) == (35228.0, 85941.0, 26535.0)
    assert bs25.notes == {"sales_rebates": 17382.0, "goodwill": 5898.0, "intangibles": 6521.0}

    # Cash Flows (R9.htm + Note 11 R75.htm cash interest paid)
    cf_by_fy = {row.fiscal_year: row for row in lly.cash_flows}
    assert list(cf_by_fy) == ["FY2023", "FY2024", "FY2025"]
    expected_cf = {
        "FY2023": (5240.0, 1527.0, 629.0, 4240.0, 3448.0, 792.0, 4069.0, 750.0, 0.0, 2819.0, 404.0),
        "FY2024": (10590.0, 1767.0, 646.0, 8818.0, 5058.0, 3760.0, 4680.0, 2500.0, 0.0, 3268.0, 578.0),
        "FY2025": (20640.0, 1997.0, 626.0, 16813.0, 7841.0, 8972.0, 5384.0, 4108.0, 0.0, 7268.0, 633.0),
    }
    for fy, cf_vals in expected_cf.items():
        cf_row = cf_by_fy[fy]
        assert (
            cf_row.net_income,
            cf_row.depreciation_amortization,
            cf_row.stock_based_compensation,
            cf_row.operating_cash_flow,
            cf_row.capex,
            cf_row.free_cash_flow,
            cf_row.dividends_paid,
            cf_row.buybacks,
            cf_row.rsu_tax_withholdings,
            cf_row.ending_cash_and_restricted,
            cf_row.cash_interest_paid,
        ) == cf_vals


def test_nvda_exact_verified_statements_fy2024_to_fy2026() -> None:
    """Every NVDA line item matches NVIDIA FY2026 Form 10-K (0001045810-26-000021) + FY25 Note 17."""
    nvda = _nvda()

    # Income Statements (R3.htm + R9.htm non-cash equity gains)
    is_by_fy = {row.fiscal_year: row for row in nvda.income_statements}
    assert list(is_by_fy) == ["FY2024", "FY2025", "FY2026"]

    expected_is = {
        "FY2024": (60922.0, 16621.0, 8675.0, 32972.0, 257.0, 257.0, 33818.0, 4058.0, 29760.0, 238.0),
        "FY2025": (130497.0, 32639.0, 12914.0, 81453.0, 247.0, 247.0, 84026.0, 11146.0, 72880.0, 1030.0),
        "FY2026": (215938.0, 62475.0, 18497.0, 130387.0, 259.0, 259.0, 141450.0, 21383.0, 120067.0, 8918.0),
    }
    for fy, vals in expected_is.items():
        row = is_by_fy[fy]
        assert (
            row.revenue,
            row.cogs_or_variable_primary,
            row.rd_expense,
            row.ebit,
            row.interest_expense_is,
            row.gross_interest_expense,
            row.pretax_income,
            row.income_tax_expense,
            row.net_income_consolidated,
            row.non_cash_investment_gains,
        ) == vals
        assert row.capitalized_interest == 0.0
        assert row.net_income_parent == row.net_income_consolidated

    assert is_by_fy["FY2026"].notes == {"sga": 4579.0}

    # Balance Sheets (R5.htm + Note 17 Leases R26/R86/R88 & FY25 10-K 0001045810-25-000023)
    bs_by_fy = {row.fiscal_year: row for row in nvda.balance_sheets}
    assert list(bs_by_fy) == ["FY2025", "FY2026"]

    bs25 = bs_by_fy["FY2025"]
    assert (
        bs25.cash,
        bs25.short_term_investments,
        bs25.accounts_receivable,
        bs25.inventories,
        bs25.current_assets,
    ) == (
        8589.0,
        34621.0,
        23065.0,
        10080.0,
        80126.0,
    )
    assert (bs25.ppe_net, bs25.rou_assets, bs25.goodwill_and_intangibles, bs25.total_assets) == (
        6283.0,
        1793.0,
        5995.0,
        111601.0,
    )
    assert (
        bs25.short_term_debt,
        bs25.long_term_debt,
        bs25.operating_lease_current,
        bs25.operating_lease_noncurrent,
    ) == (
        0.0,
        8463.0,
        288.0,
        1519.0,
    )
    assert (bs25.current_liabilities, bs25.total_liabilities, bs25.book_equity) == (18047.0, 32274.0, 79327.0)

    bs26 = bs_by_fy["FY2026"]
    assert (
        bs26.cash,
        bs26.short_term_investments,
        bs26.accounts_receivable,
        bs26.inventories,
        bs26.current_assets,
    ) == (
        10605.0,
        51951.0,
        38466.0,
        21403.0,
        125605.0,
    )
    assert (bs26.ppe_net, bs26.rou_assets, bs26.goodwill_and_intangibles, bs26.total_assets) == (
        10383.0,
        2867.0,
        24138.0,
        206803.0,
    )
    assert (
        bs26.short_term_debt,
        bs26.long_term_debt,
        bs26.operating_lease_current,
        bs26.operating_lease_noncurrent,
    ) == (
        999.0,
        7469.0,
        372.0,
        2572.0,
    )
    assert (bs26.current_liabilities, bs26.total_liabilities, bs26.book_equity) == (32163.0, 49510.0, 157293.0)
    assert bs26.notes == {"goodwill": 20832.0, "intangibles": 3306.0}

    # Cash Flows (R9.htm — including verbatim RSU tax withholdings: $2,783M / $6,930M / $7,948M)
    cf_by_fy = {row.fiscal_year: row for row in nvda.cash_flows}
    assert list(cf_by_fy) == ["FY2024", "FY2025", "FY2026"]
    expected_cf = {
        "FY2024": (29760.0, 1508.0, 3549.0, 28090.0, 1069.0, 27021.0, 395.0, 9533.0, 2783.0, 7280.0),
        "FY2025": (72880.0, 1864.0, 4737.0, 64089.0, 3236.0, 60853.0, 834.0, 33706.0, 6930.0, 8589.0),
        "FY2026": (120067.0, 2843.0, 6386.0, 102718.0, 6042.0, 96676.0, 974.0, 40086.0, 7948.0, 10605.0),
    }
    for fy, cf_vals in expected_cf.items():
        cf_row = cf_by_fy[fy]
        assert (
            cf_row.net_income,
            cf_row.depreciation_amortization,
            cf_row.stock_based_compensation,
            cf_row.operating_cash_flow,
            cf_row.capex,
            cf_row.free_cash_flow,
            cf_row.dividends_paid,
            cf_row.buybacks,
            cf_row.rsu_tax_withholdings,
            cf_row.ending_cash_and_restricted,
        ) == cf_vals
        assert cf_row.cash_interest_paid is None


# ---------------------------------------------------------------------------
# 3. Exact Accounting Identities, Lease & R&D Math, Coverage & Stress Checks
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("ticker", ["LLY", "NVDA"])
def test_exact_accounting_identities_across_all_years(ticker: str) -> None:
    company = get_company(ticker)

    # Balance Sheet: Assets - Liabilities - Equity == 0 for every year
    for bs in company.balance_sheets:
        assert bs.total_assets - bs.total_liabilities - bs.book_equity == 0.0
        other_ca = bs.current_assets - (bs.cash + bs.short_term_investments + bs.accounts_receivable + bs.inventories)
        other_nca = bs.total_assets - (
            bs.current_assets + bs.ppe_net + bs.rou_assets + bs.goodwill_and_intangibles + bs.restricted_cash
        )
        other_cl = bs.current_liabilities - (
            bs.accounts_payable + bs.deferred_revenue_current + bs.short_term_debt + bs.operating_lease_current
        )
        other_ltl = bs.total_liabilities - (
            bs.current_liabilities
            + bs.long_term_debt
            + bs.operating_lease_noncurrent
            + bs.finance_lease_current
            + bs.finance_lease_noncurrent
        )
        computed = compute_balance_sheet(
            cash=bs.cash,
            short_term_investments=bs.short_term_investments,
            restricted_cash=bs.restricted_cash,
            accounts_receivable=bs.accounts_receivable,
            inventory=bs.inventories,
            other_current_assets=other_ca,
            ppe_net=bs.ppe_net,
            rou_assets=bs.rou_assets,
            intangibles=bs.goodwill_and_intangibles,
            other_noncurrent_assets=other_nca,
            accounts_payable=bs.accounts_payable,
            deferred_revenue=bs.deferred_revenue_current,
            short_term_debt=bs.short_term_debt,
            operating_lease_current=bs.operating_lease_current,
            other_current_liabilities=other_cl,
            long_term_debt=bs.long_term_debt,
            operating_lease_noncurrent=bs.operating_lease_noncurrent,
            finance_lease_liabilities=bs.finance_lease_current + bs.finance_lease_noncurrent,
            other_long_term_liabilities=other_ltl,
            book_equity=bs.book_equity,
            noncontrolling_interest=bs.noncontrolling_interest,
        )
        assert computed.balances is True
        assert computed.total_assets == bs.total_assets
        assert computed.total_liabilities == bs.total_liabilities
        assert computed.total_liabilities_and_equity == bs.total_assets

    # Income Statement: Pretax - Tax == NI, ETR matches, Revenue - Var - Fix == EBIT
    for inc in company.income_statements:
        assert inc.pretax_income - inc.income_tax_expense == inc.net_income_consolidated
        assert math.isclose(inc.effective_tax_rate, inc.income_tax_expense / inc.pretax_income, abs_tol=1e-5)

    latest_is = company.latest_income_statement
    split = company.revenue_shock_split
    assert latest_is.revenue - split.variable_cost - split.fixed_cost == latest_is.ebit

    # Cash Flow: OCF - CapEx == FCF and ending cash ties to BS cash + restricted cash
    for cf in company.cash_flows:
        assert cf.operating_cash_flow - cf.capex == cf.free_cash_flow
    latest_bs = company.latest_balance_sheet
    latest_cf = company.latest_cash_flow
    assert latest_cf.ending_cash_and_restricted == latest_bs.cash + latest_bs.restricted_cash


def test_rd_capitalization_and_post_asc842_leases_via_core_finance() -> None:
    lly = _lly()
    nvda = _nvda()

    # LLY 10-year prior R&D (FY2015..FY2024 XBRL companyfacts) + FY2025 ($13,337M)
    assert lly.rd_history.default_amort_life_years == 10
    assert lly.rd_history.alternate_amort_life_years == 5
    assert lly.rd_history.current_rd == 13337.0
    assert lly.rd_history.past_rd_oldest_to_newest == [
        4796.4,
        5310.3,
        5096.2,
        5051.2,
        5595.0,
        5976.3,
        6930.7,
        7190.8,
        9313.0,
        10991.0,
    ]

    lly_is = lly.latest_income_statement
    lly_bs = lly.latest_balance_sheet
    lly_rd_10 = compute_rd_capitalization(
        lly.rd_history.current_rd,
        lly.rd_history.past_rd_oldest_to_newest,
        10,
        stated_ebit=lly_is.ebit,
        stated_book_equity=lly_bs.book_equity,
    )
    assert lly_rd_10.unamortized_research_asset == 48163.06
    assert lly_rd_10.net_rd_adjustment == 6711.91
    assert lly_rd_10.adjusted_ebit == 33013.91
    assert round(lly_rd_10.unamortized_research_asset / lly_bs.book_equity, 2) == 1.82
    assert round((lly_rd_10.adjusted_ebit / lly_is.revenue) * 100.0, 1) == 50.7

    lly_rd_5 = compute_rd_capitalization(
        lly.rd_history.current_rd,
        lly.rd_history.past_rd_oldest_to_newest,
        5,
        stated_ebit=lly_is.ebit,
        stated_book_equity=lly_bs.book_equity,
    )
    assert lly_rd_5.unamortized_research_asset == 31980.06
    assert lly_rd_5.net_rd_adjustment == 5256.64

    # LLY post-ASC 842 lease anti-double-count
    lly_lease = compute_lease_capitalization(
        lly.lease_schedule.y1_to_y5_commitments,
        lly.lease_schedule.discount_rate_pct,
        stated_debt=lly_bs.full_economic_debt,
        stated_ebit=lly_is.ebit,
        thereafter_commitment=lly.lease_schedule.thereafter_commitment,
        post_asc842=True,
        stated_debt_includes_operating_leases=True,
        reported_operating_lease_liability=lly.lease_schedule.reported_operating_lease_pv,
        uncommenced_lease_commitments=lly.lease_schedule.uncommenced_lease_commitments,
    )
    assert lly_lease.pv_leases == 1362.0
    assert lly_lease.imputed_interest == 64.01
    assert lly_lease.adjusted_debt == lly_bs.full_economic_debt == 43865.0
    assert lly_bs.non_cash_working_capital == 14990.0

    # NVDA 5-year prior R&D (FY2021..FY2025 XBRL companyfacts) + FY2026 ($18,497M)
    assert nvda.rd_history.default_amort_life_years == 5
    assert nvda.rd_history.current_rd == 18497.0
    assert nvda.rd_history.past_rd_oldest_to_newest == [3924.0, 5268.0, 7339.0, 8675.0, 12914.0]

    nvda_is = nvda.latest_income_statement
    nvda_bs = nvda.latest_balance_sheet
    nvda_rd = compute_rd_capitalization(
        nvda.rd_history.current_rd,
        nvda.rd_history.past_rd_oldest_to_newest,
        5,
        stated_ebit=nvda_is.ebit,
        stated_book_equity=nvda_bs.book_equity,
    )
    assert nvda_rd.unamortized_research_asset == 38022.4
    assert nvda_rd.net_rd_adjustment == 10873.0
    assert nvda_rd.adjusted_ebit == 141260.0

    # NVDA Note 17 lease schedule & post-ASC 842 anti-double-count
    sched = nvda.lease_schedule
    assert sched.y1_to_y5_commitments == [493.0, 485.0, 457.0, 381.0, 314.0]
    assert sched.thereafter_commitment == 1494.0
    assert sum(sched.y1_to_y5_commitments) + sched.thereafter_commitment == 3624.0
    assert sched.reported_operating_lease_pv == 2944.0
    assert sched.discount_rate_pct == 4.38
    assert sched.weighted_avg_term_years == 8.8
    assert sched.uncommenced_lease_commitments == 22700.0
    assert "Note 17" in sched.bs_location_note
    assert "Note 14" not in sched.bs_location_note

    nvda_lease = compute_lease_capitalization(
        sched.y1_to_y5_commitments,
        sched.discount_rate_pct,
        stated_debt=nvda_bs.full_economic_debt,
        stated_ebit=nvda_is.ebit,
        thereafter_commitment=sched.thereafter_commitment,
        post_asc842=True,
        stated_debt_includes_operating_leases=True,
        reported_operating_lease_liability=sched.reported_operating_lease_pv,
        uncommenced_lease_commitments=sched.uncommenced_lease_commitments,
    )
    assert nvda_lease.pv_leases == 2944.0
    assert nvda_lease.imputed_interest == 128.95
    assert nvda_lease.adjusted_debt == nvda_bs.full_economic_debt == 11412.0
    assert nvda_lease.uncommenced_lease_commitments == 22700.0
    assert nvda_bs.non_cash_working_capital == 32257.0


def test_deterministic_verifiers_and_minus_20pct_shock() -> None:
    lly = _lly()
    lly_1 = verify_company_lab1_1(lly)
    lly_2 = verify_company_lab1_2(lly)
    lly_2_5yr = verify_company_lab1_2(lly, rd_amort_life=5)
    lly_shock = stress_test_revenue_shock(
        revenue=lly.latest_income_statement.revenue,
        variable_costs=lly.revenue_shock_split.variable_cost,
        fixed_costs=lly.revenue_shock_split.fixed_cost,
        shock_pct=-20.0,
        interest_expense=lly.latest_income_statement.gross_interest_expense,
        imputed_lease_interest=lly_2.imputed_lease_interest,
    )

    assert (lly_1.ocf_to_ni_pct, lly_1.headline_fcf, lly_1.payout_to_fcf_pct, lly_1.cash_reconciles) == (
        81.46,
        8972.0,
        105.8,
        True,
    )
    assert (
        lly_2.roe_pct,
        lly_2.basis_b_roic_after_tax_pct,
        lly_2.rd_adjusted_roic_after_tax_pct,
        lly_2_5yr.rd_adjusted_roic_after_tax_pct,
        lly_2.basis_b_debt_to_ebitda,
        lly_2.gross_interest_coverage,
        lly_2.all_in_interest_coverage,
        lly_2.stressed_all_in_interest_coverage,
    ) == (77.78, 33.42, 23.79, 26.62, 1.55, 29.39, 27.49, 16.2)
    assert lly_shock.stressed_all_in_interest_coverage == lly_2.stressed_all_in_interest_coverage

    nvda = _nvda()
    nvda_1 = verify_company_lab1_1(nvda)
    nvda_2 = verify_company_lab1_2(nvda)
    nvda_shock = stress_test_revenue_shock(
        revenue=nvda.latest_income_statement.revenue,
        variable_costs=nvda.revenue_shock_split.variable_cost,
        fixed_costs=nvda.revenue_shock_split.fixed_cost,
        shock_pct=-20.0,
        interest_expense=nvda.latest_income_statement.gross_interest_expense,
        imputed_lease_interest=nvda_2.imputed_lease_interest,
    )

    assert (nvda_1.ocf_to_ni_pct, nvda_1.headline_fcf, nvda_1.payout_to_fcf_pct, nvda_1.cash_reconciles) == (
        85.55,
        96676.0,
        42.47,
        True,
    )
    assert (
        nvda_2.roe_pct,
        nvda_2.basis_b_roic_after_tax_pct,
        nvda_2.rd_adjusted_roic_after_tax_pct,
        nvda_2.basis_b_debt_to_ebitda,
        nvda_2.all_in_interest_coverage,
        nvda_2.stressed_all_in_interest_coverage,
        nvda_2.sbc_adjusted_fcf,
        nvda_2.rsu_tax_adjusted_fcf,
    ) == (76.33, 104.27, 83.17, 0.09, 336.42, 257.31, 90290.0, 88728.0)
    assert nvda_shock.stressed_all_in_interest_coverage == nvda_2.stressed_all_in_interest_coverage


# ---------------------------------------------------------------------------
# 4. 60-Month Market Returns Provenance & Contrast Peer Appropriateness
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("ticker", "expected_stats"),
    [
        (
            "LLY",
            {
                "cumulative_return_pct": 487.04,
                "cagr_pct": 42.47,
                "ann_vol_pct": 32.49,
                "max_drawdown_pct": -23.11,
                "beta_vs_spy": 0.4,
                "corr_vs_spy": 0.19,
            },
        ),
        (
            "NVDA",
            {
                "cumulative_return_pct": 368.91,
                "cagr_pct": 36.21,
                "ann_vol_pct": 50.48,
                "max_drawdown_pct": -62.82,
                "beta_vs_spy": 2.32,
                "corr_vs_spy": 0.71,
            },
        ),
    ],
)
def test_60m_total_return_series_and_recomputed_stats(ticker: str, expected_stats: dict[str, float]) -> None:
    library = load_real_world_lab_library()
    series = get_company(ticker).monthly_returns_60m
    spy = library.benchmark_returns_60m

    assert series.window_start == "2021-11"
    assert series.window_end == "2026-11"
    assert len(series.months) == 60
    assert len(series.returns) == 60
    assert series.months == spy.months
    assert all(math.isfinite(r) and -1.0 < r < 5.0 for r in series.returns)

    wealth = 1.0
    peak = 1.0
    max_dd = 0.0
    for r in series.returns:
        wealth *= 1.0 + r
        peak = max(peak, wealth)
        max_dd = min(max_dd, (wealth / peak) - 1.0)

    cum_pct = (wealth - 1.0) * 100.0
    cagr_pct = ((wealth ** (12.0 / 60.0)) - 1.0) * 100.0
    ann_vol_pct = statistics.stdev(series.returns) * math.sqrt(12.0) * 100.0
    max_dd_pct = max_dd * 100.0

    cov = statistics.covariance(series.returns, spy.returns)
    spy_var = statistics.variance(spy.returns)
    beta = cov / spy_var
    corr = statistics.correlation(series.returns, spy.returns)

    assert math.isclose(cum_pct, expected_stats["cumulative_return_pct"], abs_tol=0.02)
    assert math.isclose(series.cagr_pct, expected_stats["cagr_pct"], abs_tol=1e-6)
    assert math.isclose(series.cagr_pct, cagr_pct, abs_tol=0.02)
    assert math.isclose(series.ann_vol_pct, expected_stats["ann_vol_pct"], abs_tol=1e-6)
    assert math.isclose(series.ann_vol_pct, ann_vol_pct, abs_tol=0.02)
    assert math.isclose(series.max_drawdown_pct, expected_stats["max_drawdown_pct"], abs_tol=1e-6)
    assert math.isclose(series.max_drawdown_pct, max_dd_pct, abs_tol=0.02)
    assert math.isclose(series.beta_vs_spy, expected_stats["beta_vs_spy"], abs_tol=1e-6)
    assert math.isclose(series.beta_vs_spy, beta, abs_tol=0.01)
    assert math.isclose(series.corr_vs_spy, expected_stats["corr_vs_spy"], abs_tol=1e-6)
    assert math.isclose(series.corr_vs_spy, corr, abs_tol=0.01)


def test_contrast_peers_pedagogical_fit() -> None:
    # Lab 1.1: positive-NCWC growth companies contrasted against negative-WC COST
    assert get_contrast_peer("LLY", "lab.1_1") == "COST"
    assert get_contrast_peer("NVDA", "lab.1_1") == "COST"
    # Lab 1.2: 10-year pharma R&D (LLY) contrasted directly against 5-year semiconductor R&D (NVDA)
    assert get_contrast_peer("LLY", "lab.1_2") == "NVDA"
    assert get_contrast_peer("NVDA", "lab.1_2") == "LLY"


# ---------------------------------------------------------------------------
# 5. Baseline Snapshot Neutrality, Accuracy & Zero Trap Spoilers
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("ticker", ["LLY", "NVDA"])
@pytest.mark.parametrize("lab_id", ["lab.1_1", "lab.1_2"])
def test_baseline_snapshots_are_neutral_accurate_and_spoiler_free(ticker: str, lab_id: str) -> None:
    company = get_company(ticker)
    snap = get_baseline_snapshot(ticker, lab_id)
    traps = _traps_for(ticker)

    assert snap.verdict.primary_call == "baseline_snapshot"
    assert snap.verdict.secondary_call is None
    assert snap.verdict.is_baseline_snapshot is True
    assert len(snap.evidence_pills) == 3
    assert len(snap.neutral_filing_truths) == 2

    if lab_id == "lab.1_1":
        v1 = verify_company_lab1_1(company)
        assert snap.computed_metrics == {
            "ocf_to_net_income_pct": v1.ocf_to_ni_pct,
            "free_cash_flow_m": v1.headline_fcf,
            "payout_pct_of_fcf": v1.payout_to_fcf_pct,
        }
    else:
        v2 = verify_company_lab1_2(company)
        assert snap.computed_metrics == {
            "roic_after_tax_basis_b_pct": v2.basis_b_roic_after_tax_pct,
            "debt_to_ebitda_basis_b": v2.basis_b_debt_to_ebitda,
            "stressed_all_in_coverage": v2.stressed_all_in_interest_coverage,
        }

    combined = " ".join(snap.neutral_filing_truths)
    assert not FORBIDDEN_OPINION_RE.search(combined), f"Opinionated copy in {ticker}/{lab_id}: {combined}"
    for trap in traps.values():
        assert trap.trap_id not in combined
        assert trap.concept_error_prompt not in combined
        assert trap.opinion_stress_prompt not in combined


# ---------------------------------------------------------------------------
# 6. All 6 Trap Cards Numerical Grounding, Citations & Zero Placeholders
# ---------------------------------------------------------------------------


def test_lly_trap_cards_grounded_in_verified_10k_facts() -> None:
    traps = _traps_for("LLY")
    assert set(traps) == {
        "trap.lab1_1.lly.glp1_wc_rebates_bonds",
        "trap.lab1_2.lly.pharma_10yr_rd_asset",
        "trap.lab1_2.lly.hidden_gross_interest",
    }

    t1 = traps["trap.lab1_1.lly.glp1_wc_rebates_bonds"]
    assert t1.filing_refs == ["R5.htm", "R9.htm", "R20.htm"]
    for token in (
        "$16,813M",
        "$20,640M",
        "81.5%",
        "$17,760M",
        "$13,744M",
        "+$14,990M",
        "$17,382M",
        "$7,841M",
        "$8,972M",
        "$9,492M",
        "$13,250M face",
        "$13,167M net proceeds",
    ):
        assert token in t1.deterministic_truth
    assert "$13,167M net bond proceeds on R9 ($13,250M face in Note 11 / R20)" in t1.concept_error_prompt

    t2 = traps["trap.lab1_2.lly.pharma_10yr_rd_asset"]
    assert t2.filing_refs == ["R3.htm", "R5.htm"]
    assert "1.82x" in t2.title
    assert "1.81x" not in t2.title
    for token in (
        "$13,337M",
        "$48,163.1M",
        "1.82x",
        "$26,535M",
        "+$6,711.9M",
        "40.4% -> 50.7%",
        "33.42%",
        "23.79%",
        "26.62%",
    ):
        assert token in t2.deterministic_truth
    assert "1.81x" not in t2.deterministic_truth
    assert "50.6%" not in t2.deterministic_truth

    t3 = traps["trap.lab1_2.lly.hidden_gross_interest"]
    assert t3.filing_refs == ["R3.htm", "R75.htm"]
    for token in (
        "Other\u2014net, (income) expense",
        "$571M net expense",
        "Note 11 (R75)",
        "$895M",
        "$633M",
        "29.39x",
        "27.49x",
        "16.20x",
        "1.55x",
    ):
        assert token in t3.deterministic_truth
    assert "-$571M" not in t3.deterministic_truth
    assert "-$571M" not in t3.concept_error_trigger
    assert "-$571M" not in t3.concept_error_prompt


def test_nvda_trap_cards_grounded_in_verified_10k_facts() -> None:
    traps = _traps_for("NVDA")
    assert set(traps) == {
        "trap.lab1_1.nvda.ocf_below_ni_gains_wc",
        "trap.lab1_2.nvda.rd_roic_reset_uncommenced",
        "trap.lab1_2.nvda.rsu_cash_tax_exceeds_sbc",
    }

    t1 = traps["trap.lab1_1.nvda.ocf_below_ni_gains_wc"]
    assert t1.filing_refs == ["R5.htm", "R9.htm"]
    for token in (
        "$102,718M",
        "$120,067M",
        "-$17,349M",
        "-$8,918M",
        "-$15,399M",
        "-$11,324M",
        "+$32,257M",
        "$6,042M",
        "$96,676M",
    ):
        assert token in t1.deterministic_truth

    t2 = traps["trap.lab1_2.nvda.rd_roic_reset_uncommenced"]
    assert t2.filing_refs == ["R3.htm", "R26.htm", "R86.htm", "R87.htm"]
    for token in (
        "$18,497M",
        "$38,022.4M",
        "+$10,873.0M",
        "60.4% -> 65.4%",
        "104.27%",
        "83.17%",
        "$22,700M",
        "2.68x",
        "$62.6B",
    ):
        assert token in t2.deterministic_truth
    # Note 17 is Leases in NVDA FY2026 10-K (Note 14 is Shareholders' Equity)
    assert "Note 17" in t2.concept_error_trigger
    assert "Note 17 (R87)" in t2.concept_error_prompt
    assert "Note 14" not in t2.concept_error_trigger
    assert "Note 14" not in t2.concept_error_prompt

    t3 = traps["trap.lab1_2.nvda.rsu_cash_tax_exceeds_sbc"]
    assert t3.filing_refs == ["R9.htm"]
    for token in ("$6,386M", "-$7,948M", "$96,676M", "$90,290M", "$88,728M"):
        assert token in t3.deterministic_truth


@pytest.mark.parametrize("ticker", ["LLY", "NVDA"])
def test_zero_placeholders_and_valid_filing_refs(ticker: str) -> None:
    company = get_company(ticker)
    traps = _traps_for(ticker)

    for trap in traps.values():
        assert trap.filing_refs, f"{trap.trap_id} must cite SEC filing reports"
        assert all(REPORT_REF_RE.match(ref) for ref in trap.filing_refs)

    serialized = json.dumps(
        {
            "company": company.model_dump(mode="json"),
            "traps": [trap.model_dump(mode="json") for trap in traps.values()],
        }
    )
    assert not PLACEHOLDER_RE.search(serialized), f"Placeholder token found in {ticker} data"
