"""SEC Form 10-K provenance & accounting verification tests for Core-8 Shard 4 (XOM & DAL).

Locks down verified primary-filing anchors from:
- Exxon Mobil Corporation (CIK 0000034088) FY2025 Form 10-K (filed 2026-02-18, acc 0000034088-26-000045)
- Delta Air Lines, Inc. (CIK 0000027904) FY2025 Form 10-K (filed 2026-02-11, acc 0000027904-26-000013)
and 60-month Yahoo Finance return windows (2021-12..2026-11). Runs 100% offline.
"""

from __future__ import annotations

import json
import math
import re
import statistics

import pytest

from core.finance.adjustments import compute_lease_capitalization, compute_rd_capitalization
from core.finance.lab_checks import stress_test_revenue_shock
from labs import (
    get_baseline_snapshot,
    get_company,
    get_contrast_peer,
    load_real_world_lab_library,
    verify_company_lab1_1,
    verify_company_lab1_2,
)
from labs.library_models import FilingTrapSpec

ACCESSION_RE = re.compile(r"^\d{10}-\d{2}-\d{6}$")

BANNED_OPINION_AND_SPOILER_TOKENS: tuple[str, ...] = (
    "strong buy",
    "should buy",
    "should sell",
    "sell rating",
    "buy rating",
    "overvalued",
    "undervalued",
    "cash mirage",
    "fragile credit",
    "safe cushion",
    "fortress",
    "watchlist",
    "trap card",
    "concept_error",
    "opinion_stress",
)

BANNED_PLACEHOLDER_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"\bfoo\b", re.IGNORECASE),
    re.compile(r"\bbar\b", re.IGNORECASE),
    re.compile(r"\btodo\b", re.IGNORECASE),
    re.compile(r"\btbd\b", re.IGNORECASE),
    re.compile(r"\bplaceholder\b", re.IGNORECASE),
    re.compile(r"\blorem\b", re.IGNORECASE),
    re.compile(r"\bfixme\b", re.IGNORECASE),
    re.compile(r"\bstreak\b", re.IGNORECASE),
    re.compile(r"\bleaderboard\b", re.IGNORECASE),
    re.compile(r"\bbadge\b", re.IGNORECASE),
    re.compile(r"\bcountdown\b", re.IGNORECASE),
)


def _return_series_metrics(returns: list[float], bench: list[float]) -> tuple[float, float, float, float, float, float]:
    wealth = 1.0
    peak = 1.0
    max_dd = 0.0
    for r in returns:
        wealth *= 1.0 + r
        peak = max(peak, wealth)
        max_dd = min(max_dd, wealth / peak - 1.0)
    cum_ret_pct = (wealth - 1.0) * 100.0
    cagr_pct = (wealth ** (12.0 / len(returns)) - 1.0) * 100.0
    ann_vol_pct = statistics.stdev(returns) * math.sqrt(12.0) * 100.0
    mean_r = statistics.mean(returns)
    mean_b = statistics.mean(bench)
    cov = sum((x - mean_r) * (y - mean_b) for x, y in zip(returns, bench, strict=True)) / (len(returns) - 1)
    beta = cov / statistics.variance(bench)
    corr = cov / (statistics.stdev(returns) * statistics.stdev(bench))
    return cum_ret_pct, cagr_pct, ann_vol_pct, max_dd * 100.0, beta, corr


def _traps_by_id(ticker: str) -> dict[str, FilingTrapSpec]:
    library = load_real_world_lab_library()
    return {trap.trap_id: trap for trap in library.trap_cards if trap.ticker == ticker}


def test_xom_and_dal_sec_10k_filing_provenance_and_accession_format() -> None:
    expected = {
        "XOM": {
            "cik": "0000034088",
            "legal_name": "Exxon Mobil Corporation",
            "fy_label": "FY2025",
            "fy_end": "2025-12-31",
            "filing_date": "2026-02-18",
            "accession": "0000034088-26-000045",
            "doc": "xom-20251231.htm",
            "key_reports": {
                "income_statement": "R3.htm",
                "balance_sheet": "R5.htm",
                "cash_flow": "R7.htm",
                "rd": "R24.htm",
                "leases": "R90.htm-R92.htm",
                "supplemental_interest": "R109.htm",
                "sbc": "R110.htm",
            },
        },
        "DAL": {
            "cik": "0000027904",
            "legal_name": "Delta Air Lines, Inc.",
            "fy_label": "FY2025",
            "fy_end": "2025-12-31",
            "filing_date": "2026-02-11",
            "accession": "0000027904-26-000013",
            "doc": "dal-20251231.htm",
            "key_reports": {
                "balance_sheet": "R3.htm",
                "income_statement": "R5.htm",
                "cash_flow": "R7.htm",
                "restricted_cash": "R42.htm",
                "leases": "R66.htm-R70.htm",
                "sbc": "R88.htm",
            },
        },
    }

    for ticker, exp in expected.items():
        co = get_company(ticker)
        filing = co.filing
        assert filing.cik == exp["cik"]
        assert filing.company_legal_name == exp["legal_name"]
        assert filing.fiscal_year_label == exp["fy_label"]
        assert filing.fiscal_year_end == exp["fy_end"]
        assert filing.filing_date == exp["filing_date"]
        assert ACCESSION_RE.fullmatch(filing.accession_number), f"Malformed accession for {ticker}"
        assert filing.accession_number == exp["accession"]
        cik_int = str(int(filing.cik))
        acc_nodash = filing.accession_number.replace("-", "")
        expected_url = f"https://www.sec.gov/Archives/edgar/data/{cik_int}/{acc_nodash}/{exp['doc']}"
        assert filing.edgar_url == expected_url
        assert filing.units_note == "USD millions"
        assert filing.key_reports == exp["key_reports"]


def test_xom_audited_statements_ebit_vs_pretax_capitalized_interest_and_leases() -> None:
    xom = get_company("XOM")

    # 3-year audited Income Statements (R3.htm) + Note 17 (R109.htm) capitalized interest
    expected_is = {
        "FY2023": (334697.0, 43747.0, 849.0, 1152.0, 52783.0, 15429.0, 37354.0, 36010.0, 1344.0),
        "FY2024": (339247.0, 39531.0, 996.0, 1276.0, 48873.0, 13810.0, 35063.0, 33680.0, 1383.0),
        "FY2025": (323905.0, 33538.0, 603.0, 1534.0, 41268.0, 11504.0, 29764.0, 28844.0, 920.0),
    }
    assert [inc.fiscal_year for inc in xom.income_statements] == ["FY2023", "FY2024", "FY2025"]
    for inc in xom.income_statements:
        rev, ebit, int_is, cap_int, pretax, tax, ni_c, ni_p, nci = expected_is[inc.fiscal_year]
        assert inc.revenue == rev
        assert inc.ebit == ebit
        assert inc.interest_expense_is == int_is
        assert inc.gross_interest_expense == int_is
        assert inc.capitalized_interest == cap_int
        assert inc.pretax_income == pretax
        assert inc.income_tax_expense == tax
        assert inc.net_income_consolidated == ni_c
        assert inc.net_income_parent == ni_p
        assert inc.noncontrolling_interest_income == nci
        assert inc.pretax_income - inc.income_tax_expense == inc.net_income_consolidated
        assert inc.net_income_parent + inc.noncontrolling_interest_income == inc.net_income_consolidated
        assert inc.effective_tax_rate == pytest.approx(inc.income_tax_expense / inc.pretax_income, abs=1e-5)
        # Core consolidated EBIT identity: Pretax + Interest - Equity Affiliates - Other Income
        eq_aff = float(inc.notes["equity_affiliates"])
        other_inc = float(inc.notes["other_income"])
        total_rev_other = float(inc.notes["total_rev_and_other"])
        assert total_rev_other == inc.revenue + eq_aff + other_inc
        assert inc.ebit == inc.pretax_income + inc.interest_expense_is - eq_aff - other_inc

    # Explicitly lock down FY2025 XOM core EBIT ($33,538M) vs audited pretax ($41,268M, NOT $42,516M)
    fy25_is = xom.latest_income_statement
    assert fy25_is.pretax_income == 41268.0
    assert fy25_is.pretax_income != 42516.0
    assert xom.revenue_shock_split.variable_cost == 209415.0
    assert xom.revenue_shock_split.fixed_cost == 80952.0
    # R3.htm Total costs & other deductions ($290,970M) minus Interest ($603M) == $290,367M
    assert xom.revenue_shock_split.variable_cost + xom.revenue_shock_split.fixed_cost == 290367.0
    assert fy25_is.revenue - (xom.revenue_shock_split.variable_cost + xom.revenue_shock_split.fixed_cost) == 33538.0

    # 2-year Balance Sheets (R5.htm) + Note 13 (R90.htm-R92.htm) lease splits
    bs24, bs25 = xom.balance_sheets
    assert (bs24.fiscal_year, bs25.fiscal_year) == ("FY2024", "FY2025")
    assert bs24.total_assets == 453475.0
    assert bs24.total_liabilities == 182869.0
    assert bs24.book_equity == 270606.0
    assert bs24.total_assets - bs24.total_liabilities - bs24.book_equity == 0.0
    assert (bs24.cash, bs24.restricted_cash) == (23029.0, 158.0)
    assert (bs24.short_term_debt, bs24.long_term_debt) == (4955.0, 36755.0)
    assert (bs24.operating_lease_current, bs24.operating_lease_noncurrent) == (1852.0, 4626.0)
    assert bs24.operating_lease_total == 6478.0
    assert (bs24.finance_lease_current, bs24.finance_lease_noncurrent) == (123.0, 2238.0)
    assert bs24.finance_lease_total == 2361.0
    assert bs24.finance_lease_in_headline_debt is True

    assert bs25.total_assets == 448980.0
    assert bs25.total_liabilities == 182354.0
    assert bs25.book_equity == 266626.0
    assert bs25.total_assets - bs25.total_liabilities - bs25.book_equity == 0.0
    assert (bs25.cash, bs25.restricted_cash) == (10681.0, 0.0)
    assert (bs25.short_term_debt, bs25.long_term_debt) == (9296.0, 34241.0)
    assert bs25.headline_debt == 43537.0
    assert (bs25.operating_lease_current, bs25.operating_lease_noncurrent) == (1942.0, 4892.0)
    assert bs25.operating_lease_total == 6834.0
    assert (bs25.finance_lease_current, bs25.finance_lease_noncurrent) == (144.0, 2515.0)
    assert bs25.finance_lease_total == 2659.0
    assert bs25.finance_lease_in_headline_debt is True
    assert bs25.extra_finance_leases == 0.0
    assert bs25.full_economic_debt == 50371.0
    assert bs25.noncontrolling_interest == 7240.0

    # 3-year Cash Flows (R7.htm) + Note 17 cash interest paid (R109.htm) + Note 18 SBC (R110.htm)
    expected_cf = {
        "FY2023": (37354.0, 20641.0, 600.0, 55369.0, 21919.0, 33450.0, 14941.0, 17748.0, 31568.0, 1736.0),
        "FY2024": (35063.0, 23442.0, 800.0, 55022.0, 24306.0, 30716.0, 16704.0, 19629.0, 23187.0, 1900.0),
        "FY2025": (29764.0, 25993.0, 1000.0, 51970.0, 28358.0, 23612.0, 17231.0, 20273.0, 10681.0, 1752.0),
    }
    for cf in xom.cash_flows:
        ni, da, sbc, ocf, capex, fcf, div, buyb, end_cash, cash_int = expected_cf[cf.fiscal_year]
        assert (cf.net_income, cf.depreciation_amortization, cf.stock_based_compensation) == (ni, da, sbc)
        assert (cf.operating_cash_flow, cf.capex, cf.free_cash_flow) == (ocf, capex, fcf)
        assert cf.operating_cash_flow - cf.capex == cf.free_cash_flow
        assert (cf.dividends_paid, cf.buybacks, cf.rsu_tax_withholdings) == (div, buyb, 0.0)
        assert cf.ending_cash_and_restricted == end_cash
        assert cf.cash_interest_paid == cash_int
    assert xom.cash_flows[1].ending_cash_and_restricted == bs24.cash + bs24.restricted_cash
    assert xom.cash_flows[2].ending_cash_and_restricted == bs25.cash + bs25.restricted_cash

    # R&D (Note 14 / R24) and Leases (Note 13 / R90-R92)
    assert xom.rd_history.applicable is True
    assert xom.rd_history.default_amort_life_years == 5
    assert xom.rd_history.current_rd == 1200.0
    assert xom.rd_history.past_rd_oldest_to_newest == [1016.0, 843.0, 824.0, 900.0, 1000.0]
    assert xom.lease_schedule.discount_rate_pct == 4.7
    assert xom.lease_schedule.weighted_avg_term_years == 8.0
    assert xom.lease_schedule.reported_operating_lease_pv == 6834.0
    assert xom.lease_schedule.y1_to_y5_commitments == [2189.0, 1609.0, 1042.0, 502.0, 402.0]
    assert xom.lease_schedule.thereafter_commitment == 2237.0
    assert xom.lease_schedule.uncommenced_lease_commitments == 3800.0


def test_dal_audited_statements_post_asc842_leases_restricted_cash_and_cost_split() -> None:
    dal = get_company("DAL")

    # 3-year audited Income Statements (R5.htm) + R7.htm supplemental cash interest paid proxy
    expected_is = {
        "FY2023": (58048.0, 23089.5, 5521.0, 834.0, 1164.0, 5608.0, 999.0, 4609.0, 1263.0, 52527.0),
        "FY2024": (61643.0, 24383.0, 5995.0, 747.0, 1001.0, 4658.0, 1201.0, 3457.0, -319.0, 55648.0),
        "FY2025": (63364.0, 24541.5, 5822.0, 679.0, 850.0, 6185.0, 1180.0, 5005.0, 1212.0, 57542.0),
    }
    assert [inc.fiscal_year for inc in dal.income_statements] == ["FY2023", "FY2024", "FY2025"]
    for inc in dal.income_statements:
        rev, var_c, ebit, int_is, gross_int, pretax, tax, ni, gains, tot_opex = expected_is[inc.fiscal_year]
        assert inc.revenue == rev
        assert inc.cogs_or_variable_primary == var_c
        assert inc.rd_expense == 0.0
        assert inc.ebit == ebit
        assert inc.revenue - float(inc.notes["total_opex"]) == inc.ebit
        assert float(inc.notes["total_opex"]) == tot_opex
        assert (inc.interest_expense_is, inc.gross_interest_expense, inc.capitalized_interest) == (
            int_is,
            gross_int,
            0.0,
        )
        assert (inc.pretax_income, inc.income_tax_expense, inc.net_income_consolidated, inc.net_income_parent) == (
            pretax,
            tax,
            ni,
            ni,
        )
        assert inc.pretax_income - inc.income_tax_expense == inc.net_income_consolidated
        assert inc.non_cash_investment_gains == gains
        assert inc.effective_tax_rate == pytest.approx(inc.income_tax_expense / inc.pretax_income, abs=1e-5)

    # Exact FY2025 R5.htm cost split: fuel 9819 + ancillary 5987 + comm 2485 + pax 1855 + profit share 1337 + 0.5*(3564+2553)
    assert dal.revenue_shock_split.variable_cost == 24541.5
    assert dal.revenue_shock_split.fixed_cost == 33000.5
    assert dal.revenue_shock_split.variable_cost + dal.revenue_shock_split.fixed_cost == 57542.0
    assert dal.latest_income_statement.revenue - 57542.0 == 5822.0

    # 2-year Balance Sheets (R3.htm) + Note 1 restricted cash (R42.htm) + Note 7 leases (R66-R70)
    bs24, bs25 = dal.balance_sheets
    assert (bs24.fiscal_year, bs25.fiscal_year) == ("FY2024", "FY2025")
    assert bs24.total_assets == 75372.0
    assert bs24.total_liabilities == 60079.0
    assert bs24.book_equity == 15293.0
    assert bs24.total_assets - bs24.total_liabilities - bs24.book_equity == 0.0
    assert (bs24.cash, bs24.restricted_cash) == (3069.0, 352.0)
    assert (bs24.short_term_debt, bs24.long_term_debt) == (2175.0, 14019.0)
    assert (bs24.operating_lease_current, bs24.operating_lease_noncurrent) == (763.0, 5814.0)
    assert bs24.operating_lease_total == 6577.0
    assert (bs24.finance_lease_current, bs24.finance_lease_noncurrent) == (374.0, 473.0)
    assert bs24.finance_lease_total == 847.0
    assert bs24.finance_lease_in_headline_debt is True
    assert float(bs24.notes["air_traffic_liability"]) + float(bs24.notes["loyalty_deferred_current"]) == 11408.0
    assert bs24.deferred_revenue_current == 11408.0

    assert bs25.total_assets == 81317.0
    assert bs25.total_liabilities == 60464.0
    assert bs25.book_equity == 20853.0
    assert bs25.total_assets - bs25.total_liabilities - bs25.book_equity == 0.0
    assert (bs25.cash, bs25.restricted_cash) == (4310.0, 191.0)
    assert (bs25.short_term_debt, bs25.long_term_debt) == (1605.0, 12507.0)
    assert bs25.headline_debt == 14112.0
    assert (bs25.operating_lease_current, bs25.operating_lease_noncurrent) == (809.0, 5353.0)
    assert bs25.operating_lease_total == 6162.0
    assert (bs25.finance_lease_current, bs25.finance_lease_noncurrent) == (233.0, 572.0)
    assert bs25.finance_lease_total == 805.0
    assert bs25.finance_lease_in_headline_debt is True
    assert bs25.extra_finance_leases == 0.0
    assert bs25.full_economic_debt == 20274.0
    assert float(bs25.notes["air_traffic_liability"]) == 7157.0
    assert float(bs25.notes["loyalty_deferred_current"]) == 4876.0
    assert float(bs25.notes["loyalty_deferred_noncurrent"]) == 4386.0
    assert bs25.deferred_revenue_current == 7157.0 + 4876.0 == 12033.0

    # 3-year Cash Flows (R7.htm) + Note 11 footnote-only SBC (R88.htm)
    expected_cf = {
        "FY2023": (4609.0, 2341.0, 180.0, 6464.0, 5323.0, 1141.0, 128.0, 0.0, 3395.0, 1164.0),
        "FY2024": (3457.0, 2513.0, 236.0, 8025.0, 5140.0, 2885.0, 321.0, 0.0, 3421.0, 1001.0),
        "FY2025": (5005.0, 2443.0, 313.0, 8342.0, 4499.0, 3843.0, 440.0, 0.0, 4501.0, 850.0),
    }
    for cf in dal.cash_flows:
        ni, da, sbc, ocf, capex, fcf, div, buyb, end_cash, cash_int = expected_cf[cf.fiscal_year]
        assert (cf.net_income, cf.depreciation_amortization, cf.stock_based_compensation) == (ni, da, sbc)
        assert (cf.operating_cash_flow, cf.capex, cf.free_cash_flow) == (ocf, capex, fcf)
        assert cf.operating_cash_flow - cf.capex == cf.free_cash_flow
        assert (cf.dividends_paid, cf.buybacks, cf.rsu_tax_withholdings) == (div, buyb, 0.0)
        assert cf.ending_cash_and_restricted == end_cash
        assert cf.cash_interest_paid == cash_int
    assert dal.cash_flows[1].ending_cash_and_restricted == bs24.cash + bs24.restricted_cash
    assert dal.cash_flows[2].ending_cash_and_restricted == bs25.cash + bs25.restricted_cash

    # R&D N/A & Post-ASC 842 Note 7 lease details (including $122M uncommenced regional aircraft leases)
    assert dal.rd_history.applicable is False
    assert dal.rd_history.current_rd == 0.0
    assert dal.rd_history.past_rd_oldest_to_newest == []
    assert dal.lease_schedule.discount_rate_pct == 4.21
    assert dal.lease_schedule.weighted_avg_term_years == 12.0
    assert dal.lease_schedule.reported_operating_lease_pv == 6162.0
    assert dal.lease_schedule.y1_to_y5_commitments == [1020.0, 967.0, 846.0, 641.0, 508.0]
    assert dal.lease_schedule.thereafter_commitment == 3784.0
    assert dal.lease_schedule.uncommenced_lease_commitments == 122.0
    assert dal.lease_schedule.variable_lease_cost == 3343.0


def test_xom_and_dal_deterministic_finance_identities_leases_coverage_roic_and_shock() -> None:
    # XOM Lab 1.1 & Lab 1.2 deterministic outputs
    xom = get_company("XOM")
    xom_1_1 = verify_company_lab1_1(xom)
    assert xom_1_1.ocf_to_ni_pct == pytest.approx(174.61, abs=1e-6)
    assert xom_1_1.headline_fcf == pytest.approx(23612.0, abs=1e-6)
    assert xom_1_1.total_shareholder_payout == pytest.approx(37504.0, abs=1e-6)
    assert xom_1_1.payout_to_fcf_pct == pytest.approx(158.83, abs=1e-6)
    assert xom_1_1.payout_funding_gap == pytest.approx(13892.0, abs=1e-6)
    assert xom_1_1.payout_exceeds_fcf is True
    assert xom_1_1.cash_reconciles is True
    assert xom_1_1.cash_reconciliation_diff == 0.0

    xom_1_2 = verify_company_lab1_2(xom)
    assert xom_1_2.roe_pct == pytest.approx(11.16, abs=0.01)
    assert xom_1_2.operating_margin_pct == pytest.approx(10.35, abs=0.01)
    assert xom_1_2.basis_a_debt == pytest.approx(43537.0, abs=0.01)
    assert xom_1_2.basis_b_debt == pytest.approx(50371.0, abs=0.01)
    assert xom_1_2.basis_b_invested_capital == pytest.approx(306316.0, abs=0.01)
    assert xom_1_2.basis_a_roic_after_tax_pct == pytest.approx(8.08, abs=0.01)
    assert xom_1_2.basis_b_roic_after_tax_pct == pytest.approx(7.90, abs=0.01)
    assert xom_1_2.basis_b_capital_turnover == pytest.approx(1.06, abs=0.01)
    assert xom_1_2.basis_a_debt_to_ebitda == pytest.approx(0.73, abs=0.01)
    assert xom_1_2.basis_b_debt_to_ebitda == pytest.approx(0.85, abs=0.01)
    assert xom_1_2.imputed_lease_interest == pytest.approx(321.2, abs=0.05)
    assert xom_1_2.uncommenced_lease_commitments == pytest.approx(3800.0, abs=0.01)
    assert xom_1_2.gross_interest_coverage == pytest.approx(55.62, abs=0.01)
    assert xom_1_2.all_in_interest == pytest.approx(2458.2, abs=0.05)
    assert xom_1_2.all_in_interest_coverage == pytest.approx(13.77, abs=0.01)
    assert xom_1_2.sbc_adjusted_fcf == pytest.approx(22612.0, abs=0.01)
    assert xom_1_2.rd_research_asset == pytest.approx(3038.2, abs=0.1)
    assert xom_1_2.rd_net_ebit_adjustment == pytest.approx(283.4, abs=0.1)
    assert xom_1_2.rd_adjusted_roic_after_tax_pct == pytest.approx(7.89, abs=0.01)
    assert xom_1_2.stressed_ebit == pytest.approx(10640.0, abs=0.01)
    assert xom_1_2.stressed_gross_interest_coverage == pytest.approx(17.65, abs=0.01)
    assert xom_1_2.stressed_all_in_interest_coverage == pytest.approx(4.46, abs=0.01)
    assert xom_1_2.stress_breaks_operating_profit is False
    assert xom_1_2.stress_breaks_all_in_coverage is False

    # Direct core.finance R&D capitalization check for XOM
    xom_rd = compute_rd_capitalization(
        xom.rd_history.current_rd,
        xom.rd_history.past_rd_oldest_to_newest,
        5,
        stated_ebit=xom.latest_income_statement.ebit,
        stated_book_equity=xom.latest_balance_sheet.book_equity,
    )
    assert xom_rd.unamortized_research_asset == pytest.approx(3038.2, abs=0.1)
    assert xom_rd.net_rd_adjustment == pytest.approx(283.4, abs=0.1)

    # DAL Lab 1.1 & Lab 1.2 deterministic outputs
    dal = get_company("DAL")
    dal_1_1 = verify_company_lab1_1(dal)
    assert dal_1_1.ocf_to_ni_pct == pytest.approx(166.67, abs=1e-6)
    assert dal_1_1.headline_fcf == pytest.approx(3843.0, abs=1e-6)
    assert dal_1_1.total_shareholder_payout == pytest.approx(440.0, abs=1e-6)
    assert dal_1_1.payout_to_fcf_pct == pytest.approx(11.45, abs=1e-6)
    assert dal_1_1.payout_exceeds_fcf is False
    assert dal_1_1.bs_cash_and_restricted == pytest.approx(4501.0, abs=1e-6)
    assert dal_1_1.cash_reconciles is True
    assert dal_1_1.cash_reconciliation_diff == 0.0

    dal_1_2 = verify_company_lab1_2(dal)
    assert dal_1_2.roe_pct == pytest.approx(24.0, abs=0.01)
    assert dal_1_2.operating_margin_pct == pytest.approx(9.19, abs=0.01)
    assert dal_1_2.basis_a_debt == pytest.approx(14112.0, abs=0.01)
    assert dal_1_2.basis_b_debt == pytest.approx(20274.0, abs=0.01)
    assert dal_1_2.basis_a_roic_after_tax_pct == pytest.approx(15.37, abs=0.01)
    assert dal_1_2.basis_b_roic_after_tax_pct == pytest.approx(12.80, abs=0.01)
    assert dal_1_2.basis_b_capital_turnover == pytest.approx(1.72, abs=0.01)
    assert dal_1_2.basis_a_debt_to_ebitda == pytest.approx(1.71, abs=0.01)
    assert dal_1_2.basis_b_debt_to_ebitda == pytest.approx(2.45, abs=0.01)
    assert dal_1_2.imputed_lease_interest == pytest.approx(259.42, abs=0.05)
    assert dal_1_2.uncommenced_lease_commitments == pytest.approx(122.0, abs=0.01)
    assert dal_1_2.gross_interest_coverage == pytest.approx(6.85, abs=0.01)
    assert dal_1_2.all_in_interest == pytest.approx(1109.42, abs=0.05)
    assert dal_1_2.all_in_interest_coverage == pytest.approx(5.48, abs=0.01)
    assert dal_1_2.current_ratio == pytest.approx(0.40, abs=0.01)
    assert dal_1_2.quick_ratio == pytest.approx(0.26, abs=0.01)
    assert dal_1_2.sbc_adjusted_fcf == pytest.approx(3530.0, abs=0.01)
    assert dal_1_2.rd_research_asset is None
    # Exact R5.htm cost split reconciles modeled -20% stressed EBIT to exact -$1,942.5M
    assert dal_1_2.stressed_ebit == pytest.approx(-1942.5, abs=1e-6)
    assert dal_1_2.stressed_ebit_change_pct == pytest.approx(-133.37, abs=0.02)
    assert dal_1_2.degree_of_operating_leverage == pytest.approx(6.67, abs=0.01)
    assert dal_1_2.stressed_gross_interest_coverage == pytest.approx(-2.29, abs=0.01)
    assert dal_1_2.stressed_all_in_interest_coverage == pytest.approx(-1.52, abs=0.01)
    assert dal_1_2.stress_breaks_operating_profit is True
    assert dal_1_2.stress_breaks_all_in_coverage is True

    # Direct post-ASC 842 lease anti-double-count verification for both XOM and DAL
    for co, exp_pv in ((xom, 6864.0), (dal, 6299.0)):
        bs = co.latest_balance_sheet
        ls = co.lease_schedule
        added = compute_lease_capitalization(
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
        no_double = compute_lease_capitalization(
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
        assert added.discounted_pv_leases == pytest.approx(exp_pv, abs=2.0)
        assert added.adjusted_debt == pytest.approx(bs.full_economic_debt, abs=1e-6)
        assert no_double.adjusted_debt == pytest.approx(bs.full_economic_debt, abs=1e-6)

    # Direct stress_test_revenue_shock check on DAL (-20% shock)
    dal_shock = stress_test_revenue_shock(
        dal.latest_income_statement.revenue,
        dal.revenue_shock_split.variable_cost,
        dal.revenue_shock_split.fixed_cost,
        shock_pct=-20.0,
        interest_expense=dal.latest_income_statement.gross_interest_expense,
        imputed_lease_interest=dal_1_2.imputed_lease_interest,
    )
    assert dal_shock.stressed_ebit == pytest.approx(-1942.5, abs=1e-6)
    assert dal_shock.breaks_operating_profit is True
    assert dal_shock.breaks_all_in_coverage is True


def test_xom_and_dal_60m_returns_cumulative_and_cagr_provenance() -> None:
    library = load_real_world_lab_library()
    spy = library.benchmark_returns_60m
    assert (spy.window_start, spy.window_end) == ("2021-11", "2026-11")
    assert len(spy.months) == 60

    # (cum_ret_pct, cagr_pct, ann_vol_pct, max_dd_pct, beta, corr)
    expected_market = {
        "XOM": (219.33, 26.14, 28.02, -18.87, 0.20, 0.11),
        "DAL": (140.59, 19.19, 39.77, -37.96, 1.39, 0.54),
    }
    for ticker, (exp_cum, exp_cagr, exp_vol, exp_mdd, exp_beta, exp_corr) in expected_market.items():
        series = get_company(ticker).monthly_returns_60m
        assert series.months == spy.months
        assert len(series.returns) == 60
        assert all(math.isfinite(r) for r in series.returns)
        cum_ret, cagr, vol, mdd, beta, corr = _return_series_metrics(series.returns, spy.returns)
        assert cum_ret == pytest.approx(exp_cum, abs=0.05), ticker
        assert cagr == pytest.approx(exp_cagr, abs=0.02), ticker
        assert series.cagr_pct == pytest.approx(exp_cagr, abs=1e-6), ticker
        assert vol == pytest.approx(exp_vol, abs=0.02), ticker
        assert series.ann_vol_pct == pytest.approx(exp_vol, abs=1e-6), ticker
        assert mdd == pytest.approx(exp_mdd, abs=0.02), ticker
        assert series.max_drawdown_pct == pytest.approx(exp_mdd, abs=1e-6), ticker
        assert beta == pytest.approx(exp_beta, abs=0.02), ticker
        assert series.beta_vs_spy == pytest.approx(exp_beta, abs=1e-6), ticker
        assert corr == pytest.approx(exp_corr, abs=0.02), ticker
        assert series.corr_vs_spy == pytest.approx(exp_corr, abs=1e-6), ticker


def test_xom_and_dal_contrast_peers_baseline_neutrality_and_trap_card_grounding() -> None:
    # 1. Contrast peer appropriateness
    assert get_contrast_peer("XOM", "lab.1_1") == "PG"
    assert get_contrast_peer("XOM", "lab.1_2") == "COST"
    assert get_contrast_peer("DAL", "lab.1_1") == "PG"
    assert get_contrast_peer("DAL", "lab.1_2") == "CMG"

    # 2. Baseline snapshot neutrality, computed-metric sync, and zero spoilers
    for ticker in ("XOM", "DAL"):
        check_1_1 = verify_company_lab1_1(ticker)
        screen_1_2 = verify_company_lab1_2(ticker)
        snap_1_1 = get_baseline_snapshot(ticker, "lab.1_1")
        snap_1_2 = get_baseline_snapshot(ticker, "lab.1_2")

        assert snap_1_1.computed_metrics == {
            "ocf_to_net_income_pct": check_1_1.ocf_to_ni_pct,
            "free_cash_flow_m": check_1_1.headline_fcf,
            "payout_pct_of_fcf": check_1_1.payout_to_fcf_pct,
        }
        assert snap_1_2.computed_metrics == {
            "roic_after_tax_basis_b_pct": screen_1_2.basis_b_roic_after_tax_pct,
            "debt_to_ebitda_basis_b": screen_1_2.basis_b_debt_to_ebitda,
            "stressed_all_in_coverage": screen_1_2.stressed_all_in_interest_coverage,
        }
        for snap in (snap_1_1, snap_1_2):
            assert snap.verdict.primary_call == "baseline_snapshot"
            assert snap.verdict.is_baseline_snapshot is True
            assert snap.verdict.secondary_call is None
            lowered = " ".join(snap.neutral_filing_truths).lower()
            for banned in BANNED_OPINION_AND_SPOILER_TOKENS:
                assert banned not in lowered, f"Banned token {banned!r} in {ticker} {snap.lab_id} baseline"

    # 3. Trap Card numeric & SEC Note provenance grounding (3 XOM + 3 DAL)
    xom_traps = _traps_by_id("XOM")
    assert set(xom_traps) == {
        "trap.lab1_1.xom.dd_cash_vs_payout_drain",
        "trap.lab1_2.xom.capitalized_interest_coverage",
        "trap.lab1_2.xom.equity_affiliates_capital_roic",
    }
    xom_t1 = xom_traps["trap.lab1_1.xom.dd_cash_vs_payout_drain"]
    for token in ("$25,993M", "$51,970M", "174.6%", "$29,764M", "$28,358M", "$23,612M", "$37,504M", "158.8%"):
        assert token in xom_t1.deterministic_truth
    xom_t2 = xom_traps["trap.lab1_2.xom.capitalized_interest_coverage"]
    for token in (
        "$1,534M",
        "Note 17",
        "$1,752M",
        "$321.2M",
        "$603M",
        "$2,458.2M",
        "55.62x",
        "13.77x",
        "17.65x",
        "4.46x",
    ):
        assert token in xom_t2.deterministic_truth
    assert "Note 17" in xom_t2.concept_error_prompt
    xom_t3 = xom_traps["trap.lab1_2.xom.equity_affiliates_capital_roic"]
    for token in ("$5,064M", "$332,238M", "$323,905M", "$306,316M", "7.90%", "1.06x"):
        assert token in xom_t3.deterministic_truth

    dal_traps = _traps_by_id("DAL")
    assert set(dal_traps) == {
        "trap.lab1_1.dal.noncash_gain_ticket_float",
        "trap.lab1_2.dal.revenue_shock_breaks_coverage",
        "trap.lab1_2.dal.current_ratio_var_leases_sbc",
    }
    dal_t1 = dal_traps["trap.lab1_1.dal.noncash_gain_ticket_float"]
    assert "R42.htm" in dal_t1.filing_refs
    for token in ("$5,995M", "$5,822M", "$3,457M", "$5,005M", "$1,212M", "$4,501M", "$4,310M", "$191M", "Note 1 R42"):
        assert token in dal_t1.deterministic_truth
    dal_t2 = dal_traps["trap.lab1_2.dal.revenue_shock_breaks_coverage"]
    for token in ("$33.0B", "6.67x", "-133.4%", "$5,822M", "-$1,942.5M", "6.85x", "-2.29x", "5.48x", "-1.52x"):
        assert token in dal_t2.deterministic_truth
    dal_t3 = dal_traps["trap.lab1_2.dal.current_ratio_var_leases_sbc"]
    assert {"R3.htm", "R66.htm", "R68.htm", "R88.htm"}.issubset(set(dal_t3.filing_refs))
    for token in (
        "$6,162M",
        "$14,112M",
        "2.45x",
        "15.37%",
        "12.80%",
        "Note 7",
        "$3,343M",
        "$122M",
        "0.40x",
        "Note 11",
        "$313M",
        "$3,530M",
    ):
        assert token in dal_t3.deterministic_truth
    assert "Note 7" in dal_t3.concept_error_prompt
    assert "Note 11" in dal_t3.concept_error_prompt

    # 4. Assert stale Note mis-citations are completely eliminated and zero fabricated placeholders exist
    xom_blob = json.dumps(
        {
            "company": get_company("XOM").model_dump(mode="json"),
            "traps": [t.model_dump(mode="json") for t in xom_traps.values()],
        }
    )
    dal_blob = json.dumps(
        {
            "company": get_company("DAL").model_dump(mode="json"),
            "traps": [t.model_dump(mode="json") for t in dal_traps.values()],
        }
    )
    assert "Note 27" not in xom_blob
    assert "Note 17" in xom_blob
    assert "Note 14" in xom_blob
    assert "Note 13" in xom_blob

    assert "Note 8" not in dal_blob
    assert "Note 15" not in dal_blob
    assert "Note 1 R42" in dal_blob
    assert "Note 7" in dal_blob
    assert "Note 11" in dal_blob

    for ticker, blob in (("XOM", xom_blob), ("DAL", dal_blob)):
        for pattern in BANNED_PLACEHOLDER_PATTERNS:
            assert pattern.search(blob) is None, f"Banned pattern {pattern.pattern!r} matched in {ticker}"
