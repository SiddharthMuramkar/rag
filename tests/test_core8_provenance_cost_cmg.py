"""Permanent SEC Form 10-K & market provenance verification tests for Core-8 Shard 1: COST + CMG."""

from __future__ import annotations

import math
import re
import statistics

import pytest

from core.finance.adjustments import compute_lease_capitalization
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

ACCESSION_PATTERN = re.compile(r"^\d{10}-\d{2}-\d{6}$")
PLACEHOLDER_TOKENS = ("todo", "tbd", "placeholder", "lorem", "ipsum", "0000000000", "999999", "foo", "bar")
BANNED_BASELINE_TOKENS = (
    "strong buy",
    "should buy",
    "should sell",
    "buy rating",
    "sell rating",
    "watchlist",
    "cash-backed",
    "cash mirage",
    "fragile credit",
    "fortress credit",
    "zero-debt mirage",
    "double-count trap",
    "trap card",
)


def _traps_for(ticker: str) -> dict[str, FilingTrapSpec]:
    library = load_real_world_lab_library()
    return {trap.trap_id: trap for trap in library.trap_cards if trap.ticker == ticker}


def test_cost_and_cmg_sec_filing_metadata_and_accession_provenance() -> None:
    cost = get_company("COST")
    assert cost.filing.cik == "0000909832"
    assert cost.filing.company_legal_name == "Costco Wholesale Corporation"
    assert cost.filing.fiscal_year_label == "FY2026"
    assert cost.filing.fiscal_year_end == "2026-08-30"
    assert cost.filing.filing_date == "2026-10-07"
    assert cost.filing.accession_number == "0000909832-26-000093"
    assert ACCESSION_PATTERN.fullmatch(cost.filing.accession_number)
    assert cost.filing.edgar_url == (
        "https://www.sec.gov/Archives/edgar/data/909832/000090983226000093/cost-20260830.htm"
    )
    assert cost.filing.units_note == "USD millions"
    assert cost.filing.key_reports == {
        "income_statement": "R3.htm",
        "balance_sheet": "R5.htm",
        "cash_flow": "R8.htm",
        "debt": "R27.htm",
        "leases": "R51.htm, R52.htm, R54.htm",
    }

    cmg = get_company("CMG")
    assert cmg.filing.cik == "0001058090"
    assert cmg.filing.company_legal_name == "Chipotle Mexican Grill, Inc."
    assert cmg.filing.fiscal_year_label == "FY2025"
    assert cmg.filing.fiscal_year_end == "2025-12-31"
    assert cmg.filing.filing_date == "2026-02-04"
    assert cmg.filing.accession_number == "0001058090-26-000009"
    assert ACCESSION_PATTERN.fullmatch(cmg.filing.accession_number)
    assert cmg.filing.edgar_url == (
        "https://www.sec.gov/Archives/edgar/data/1058090/000105809026000009/cmg-20251231.htm"
    )
    assert cmg.filing.units_note == "USD millions (converted verbatim from 10-K USD thousands)"
    assert cmg.filing.key_reports == {
        "balance_sheet": "R3.htm",
        "income_statement": "R5.htm",
        "cash_flow": "R7.htm",
        "revolver": "R19.htm, R73.htm",
        "leases": "R65.htm-R69.htm",
    }


def test_cost_audited_financial_statements_and_accounting_identities() -> None:
    cost = get_company("COST")

    # 3-year Income Statements (R3.htm, USD millions)
    is_by_fy = {row.fiscal_year: row for row in cost.income_statements}
    assert list(is_by_fy) == ["FY2024", "FY2025", "FY2026"]
    expected_is = {
        "FY2024": (254453.0, 222358.0, 9285.0, 169.0, 9740.0, 2373.0, 7367.0, 249625.0, 4828.0, 22810.0),
        "FY2025": (275235.0, 239886.0, 10383.0, 154.0, 10818.0, 2719.0, 8099.0, 269912.0, 5323.0, 24966.0),
        "FY2026": (303154.0, 264279.0, 11685.0, 145.0, 12251.0, 3025.0, 9226.0, 297247.0, 5907.0, 27190.0),
    }
    for fy, (rev, cogs, ebit, intr, pretax, tax, ni, net_sales, mem_fees, sga) in expected_is.items():
        inc = is_by_fy[fy]
        assert inc.revenue == rev
        assert inc.cogs_or_variable_primary == cogs
        assert inc.rd_expense == 0.0
        assert inc.ebit == ebit
        assert inc.interest_expense_is == intr
        assert inc.gross_interest_expense == intr
        assert inc.capitalized_interest == 0.0
        assert inc.pretax_income == pretax
        assert inc.income_tax_expense == tax
        assert inc.net_income_consolidated == ni == inc.net_income_parent
        assert inc.notes["net_sales"] == net_sales
        assert inc.notes["membership_fees"] == mem_fees
        assert inc.notes["sga"] == sga
        assert net_sales + mem_fees == rev
        assert rev - cogs - sga == ebit
        assert inc.effective_tax_rate == pytest.approx(tax / pretax, abs=1e-6)

    # 2-year Balance Sheets (R5.htm + Note 5 R51.htm + Note 1 R38.htm)
    bs_by_fy = {row.fiscal_year: row for row in cost.balance_sheets}
    assert list(bs_by_fy) == ["FY2025", "FY2026"]

    bs25 = bs_by_fy["FY2025"]
    assert bs25.total_assets == 77099.0
    assert bs25.total_liabilities == 47935.0
    assert bs25.book_equity == 29164.0
    assert bs25.total_assets - bs25.total_liabilities - bs25.book_equity == 0.0
    assert (bs25.cash, bs25.short_term_investments, bs25.accounts_receivable, bs25.inventories) == (
        14161.0,
        1123.0,
        3203.0,
        18116.0,
    )
    assert (bs25.short_term_debt, bs25.long_term_debt) == (75.0, 5713.0)
    # Exact Note 5 (R51.htm) & R5.htm FY2025 current/noncurrent lease splits
    assert (bs25.operating_lease_current, bs25.operating_lease_noncurrent) == (208.0, 2460.0)
    assert (bs25.finance_lease_current, bs25.finance_lease_noncurrent) == (78.0, 1401.0)
    assert bs25.operating_lease_total == 2668.0
    assert bs25.finance_lease_total == 1479.0
    assert bs25.finance_lease_in_headline_debt is False
    assert bs25.full_economic_debt == 9935.0
    assert bs25.notes["goodwill_in_other_lt_assets"] == 994.0

    bs26 = bs_by_fy["FY2026"]
    assert bs26.total_assets == 89045.0
    assert bs26.total_liabilities == 53242.0
    assert bs26.book_equity == 35803.0
    assert bs26.total_assets - bs26.total_liabilities - bs26.book_equity == 0.0
    assert (bs26.cash, bs26.restricted_cash, bs26.short_term_investments) == (20207.0, 0.0, 1094.0)
    assert (bs26.accounts_receivable, bs26.inventories, bs26.current_assets) == (3959.0, 19324.0, 46582.0)
    assert (bs26.ppe_net, bs26.rou_assets, bs26.goodwill_and_intangibles) == (35633.0, 2697.0, 0.0)
    assert (bs26.accounts_payable, bs26.deferred_revenue_current, bs26.current_liabilities) == (
        22591.0,
        3006.0,
        43952.0,
    )
    assert (bs26.short_term_debt, bs26.long_term_debt) == (2248.0, 3914.0)
    assert (bs26.operating_lease_current, bs26.operating_lease_noncurrent) == (192.0, 2414.0)
    assert (bs26.finance_lease_current, bs26.finance_lease_noncurrent) == (94.0, 1319.0)
    assert bs26.retained_earnings == 28591.0
    assert bs26.headline_debt == 6162.0
    assert bs26.operating_lease_total == 2606.0
    assert bs26.extra_finance_leases == 1413.0
    assert bs26.full_economic_debt == 10181.0
    assert bs26.non_cash_working_capital == -16137.0
    assert bs26.notes["deferred_membership_fees"] == 3006.0
    assert bs26.notes["goodwill_in_other_lt_assets"] == 994.0

    # 3-year Cash Flows (R8.htm, USD millions)
    cf_by_fy = {row.fiscal_year: row for row in cost.cash_flows}
    expected_cf = {
        "FY2024": (7367.0, 2237.0, 818.0, 11339.0, 4710.0, 6629.0, 9041.0, 700.0, 315.0, 9906.0, 129.0),
        "FY2025": (8099.0, 2426.0, 860.0, 13335.0, 5498.0, 7837.0, 2183.0, 903.0, 393.0, 14161.0, 106.0),
        "FY2026": (9226.0, 2674.0, 924.0, 15817.0, 6435.0, 9382.0, 2458.0, 848.0, 361.0, 20207.0, 103.0),
    }
    for fy, (ni, da, sbc, ocf, capex, fcf, div, buyb, rsu, end_c, cash_int) in expected_cf.items():
        cf = cf_by_fy[fy]
        assert cf.net_income == ni == is_by_fy[fy].net_income_consolidated
        assert (cf.depreciation_amortization, cf.stock_based_compensation) == (da, sbc)
        assert (cf.operating_cash_flow, cf.capex, cf.free_cash_flow) == (ocf, capex, fcf)
        assert cf.operating_cash_flow - cf.capex == cf.free_cash_flow
        assert (cf.dividends_paid, cf.buybacks, cf.rsu_tax_withholdings) == (div, buyb, rsu)
        assert (cf.ending_cash_and_restricted, cf.cash_interest_paid) == (end_c, cash_int)
    assert cf_by_fy["FY2025"].ending_cash_and_restricted == bs25.cash + bs25.restricted_cash
    assert cf_by_fy["FY2026"].ending_cash_and_restricted == bs26.cash + bs26.restricted_cash

    # Revenue shock split ties to R3.htm EBIT
    sp = cost.revenue_shock_split
    assert (sp.variable_cost, sp.fixed_cost) == (264279.0, 27190.0)
    assert is_by_fy["FY2026"].revenue - sp.variable_cost - sp.fixed_cost == is_by_fy["FY2026"].ebit


def test_cmg_audited_financial_statements_and_accounting_identities() -> None:
    cmg = get_company("CMG")

    # 3-year Income Statements (R5.htm, converted verbatim from USD thousands)
    is_by_fy = {row.fiscal_year: row for row in cmg.income_statements}
    assert list(is_by_fy) == ["FY2023", "FY2024", "FY2025"]
    expected_is = {
        "FY2023": (9871.649, 2912.564, 1557.813, 1620.506, 391.769, 1228.737),
        "FY2024": (11313.853, 3374.516, 1916.333, 2010.230, 476.120, 1534.110),
        "FY2025": (11925.601, 3526.992, 1935.798, 2009.519, 473.758, 1535.761),
    }
    for fy, (rev, food, ebit, pretax, tax, ni) in expected_is.items():
        inc = is_by_fy[fy]
        assert inc.revenue == rev
        assert inc.cogs_or_variable_primary == food
        assert inc.rd_expense == 0.0
        assert inc.ebit == ebit
        assert inc.interest_expense_is == 0.0
        assert inc.gross_interest_expense == 0.0
        assert inc.capitalized_interest == 0.0
        assert inc.pretax_income == pretax
        assert inc.income_tax_expense == tax
        assert inc.net_income_consolidated == ni == inc.net_income_parent
        assert inc.effective_tax_rate == pytest.approx(tax / pretax, abs=1e-6)
    assert is_by_fy["FY2025"].notes == {
        "labor": 2991.68,
        "occupancy": 624.898,
        "other_op": 1755.824,
        "ga": 652.017,
    }

    # 2-year Balance Sheets (R3.htm, converted verbatim from USD thousands)
    bs_by_fy = {row.fiscal_year: row for row in cmg.balance_sheets}
    assert list(bs_by_fy) == ["FY2024", "FY2025"]

    bs24 = bs_by_fy["FY2024"]
    assert bs24.total_assets == 9204.374
    assert bs24.total_liabilities == 5548.828
    assert bs24.book_equity == 3655.546
    assert abs(bs24.total_assets - bs24.total_liabilities - bs24.book_equity) <= 1e-9
    assert (bs24.cash, bs24.restricted_cash, bs24.short_term_investments) == (748.537, 29.842, 674.378)
    assert (bs24.operating_lease_current, bs24.operating_lease_noncurrent) == (277.836, 4262.782)
    assert bs24.operating_lease_total == pytest.approx(4540.618, abs=1e-6)
    assert bs24.retained_earnings == 1574.232
    assert bs24.notes["long_term_investments"] == 868.025

    bs25 = bs_by_fy["FY2025"]
    assert bs25.total_assets == 8994.531
    assert bs25.total_liabilities == 6163.924
    assert bs25.book_equity == 2830.607
    assert abs(bs25.total_assets - bs25.total_liabilities - bs25.book_equity) <= 1e-9
    assert (bs25.cash, bs25.restricted_cash, bs25.short_term_investments) == (350.545, 35.364, 698.591)
    assert (bs25.accounts_receivable, bs25.inventories, bs25.current_assets) == (156.466, 49.508, 1466.953)
    assert (bs25.ppe_net, bs25.rou_assets, bs25.goodwill_and_intangibles) == (2679.361, 4463.01, 21.939)
    assert (bs25.accounts_payable, bs25.deferred_revenue_current, bs25.current_liabilities) == (
        212.813,
        240.375,
        1188.142,
    )
    assert (bs25.short_term_debt, bs25.long_term_debt) == (0.0, 0.0)
    assert (bs25.operating_lease_current, bs25.operating_lease_noncurrent) == (302.38, 4773.434)
    assert (bs25.finance_lease_current, bs25.finance_lease_noncurrent) == (0.0, 0.0)
    assert bs25.headline_debt == 0.0
    assert bs25.operating_lease_total == pytest.approx(5075.814, abs=1e-6)
    assert bs25.full_economic_debt == pytest.approx(5075.814, abs=1e-6)
    assert bs25.retained_earnings == 619.908
    assert bs25.notes["long_term_investments"] == 197.123
    assert bs25.non_cash_working_capital == pytest.approx(-467.95, abs=0.01)

    # 3-year Cash Flows (R7.htm, converted verbatim from USD thousands)
    cf_by_fy = {row.fiscal_year: row for row in cmg.cash_flows}
    expected_cf = {
        "FY2023": (1228.737, 319.394, 124.016, 1783.477, 560.731, 1222.746, 0.0, 592.349, 69.146, 586.163),
        "FY2024": (1534.110, 335.030, 131.730, 2105.076, 593.603, 1511.473, 0.0, 1001.559, 74.229, 778.379),
        "FY2025": (1535.761, 361.382, 119.543, 2113.926, 666.336, 1447.590, 0.0, 2425.516, 49.458, 385.909),
    }
    for fy, (ni, da, sbc, ocf, capex, fcf, div, buyb, rsu, end_c) in expected_cf.items():
        cf = cf_by_fy[fy]
        assert cf.net_income == ni == is_by_fy[fy].net_income_consolidated
        assert (cf.depreciation_amortization, cf.stock_based_compensation) == (da, sbc)
        assert (cf.operating_cash_flow, cf.capex, cf.free_cash_flow) == (ocf, capex, fcf)
        assert cf.operating_cash_flow - cf.capex == pytest.approx(cf.free_cash_flow, abs=1e-6)
        assert (cf.dividends_paid, cf.buybacks, cf.rsu_tax_withholdings) == (div, buyb, rsu)
        assert cf.ending_cash_and_restricted == end_c
        assert cf.cash_interest_paid is None  # CMG R7.htm does not report cash interest paid
    assert cf_by_fy["FY2024"].ending_cash_and_restricted == pytest.approx(bs24.cash + bs24.restricted_cash, abs=1e-6)
    assert cf_by_fy["FY2025"].ending_cash_and_restricted == pytest.approx(bs25.cash + bs25.restricted_cash, abs=1e-6)

    # Revenue shock split ties exactly to R5.htm operating expenses & EBIT
    sp = cmg.revenue_shock_split
    assert (sp.variable_cost, sp.fixed_cost) == (5900.744, 4089.059)
    assert sp.variable_cost + sp.fixed_cost == pytest.approx(9989.803, abs=1e-6)
    assert is_by_fy["FY2025"].revenue - sp.variable_cost - sp.fixed_cost == pytest.approx(
        is_by_fy["FY2025"].ebit, abs=1e-6
    )


def test_cost_and_cmg_lease_schedules_post_asc842_and_note_citations() -> None:
    cost = get_company("COST")
    cost_ls = cost.lease_schedule
    assert cost_ls.discount_rate_pct == 3.2
    assert cost_ls.weighted_avg_term_years == 19.0
    assert cost_ls.reported_operating_lease_pv == 2606.0
    assert cost_ls.y1_to_y5_commitments == [252.0, 258.0, 226.0, 204.0, 186.0]
    assert cost_ls.thereafter_commitment == 2399.0
    assert sum(cost_ls.y1_to_y5_commitments) + cost_ls.thereafter_commitment == 3525.0  # R54.htm total undiscounted
    assert cost_ls.uncommenced_lease_commitments == 1667.0
    assert cost_ls.variable_lease_cost == 195.0  # Note 5 / R52.htm FY2026 Variable Lease Cost
    assert "Note 5" in cost_ls.bs_location_note
    assert "Note 6" not in cost_ls.bs_location_note

    cmg = get_company("CMG")
    cmg_ls = cmg.lease_schedule
    assert cmg_ls.discount_rate_pct == 5.48
    assert cmg_ls.weighted_avg_term_years == 14.1
    assert cmg_ls.reported_operating_lease_pv == 5075.814
    assert cmg_ls.y1_to_y5_commitments == [521.413, 569.2, 553.401, 536.731, 513.146]
    assert cmg_ls.thereafter_commitment == 4780.639
    assert sum(cmg_ls.y1_to_y5_commitments) + cmg_ls.thereafter_commitment == pytest.approx(
        7474.530, abs=1e-6
    )  # R68.htm total undiscounted lease payments
    assert cmg_ls.uncommenced_lease_commitments == 834.442  # R69.htm
    assert cmg_ls.variable_lease_cost == 129.31  # R66.htm
    assert "Note 9" in cmg_ls.bs_location_note
    assert "Note 8" not in cmg_ls.bs_location_note

    # Post-ASC 842 capitalization & anti-double-count verification via core/finance
    cmg_bs = cmg.latest_balance_sheet
    cmg_inc = cmg.latest_income_statement
    cmg_post = compute_lease_capitalization(
        cmg_ls.y1_to_y5_commitments,
        cmg_ls.discount_rate_pct,
        stated_debt=0.0,
        stated_ebit=cmg_inc.ebit,
        thereafter_commitment=cmg_ls.thereafter_commitment,
        post_asc842=True,
        stated_debt_includes_operating_leases=False,
        reported_operating_lease_liability=cmg_bs.operating_lease_total,
    )
    assert cmg_post.discounted_pv_leases == pytest.approx(5134.78, abs=0.05)
    assert cmg_post.adjusted_debt == pytest.approx(5075.81, abs=0.05)
    assert cmg_post.imputed_interest == pytest.approx(278.15, abs=0.05)

    cmg_no_double = compute_lease_capitalization(
        cmg_ls.y1_to_y5_commitments,
        cmg_ls.discount_rate_pct,
        stated_debt=cmg_bs.operating_lease_total,
        stated_ebit=cmg_inc.ebit,
        thereafter_commitment=cmg_ls.thereafter_commitment,
        post_asc842=True,
        stated_debt_includes_operating_leases=True,
        reported_operating_lease_liability=cmg_bs.operating_lease_total,
    )
    assert cmg_no_double.adjusted_debt == pytest.approx(5075.81, abs=0.05)

    # Verify the naive pre-ASC 842 double-count bug reaches ~$10.2B
    cmg_double = compute_lease_capitalization(
        cmg_ls.y1_to_y5_commitments,
        cmg_ls.discount_rate_pct,
        stated_debt=cmg_bs.operating_lease_total,
        stated_ebit=cmg_inc.ebit,
        thereafter_commitment=cmg_ls.thereafter_commitment,
        post_asc842=False,
    )
    assert cmg_double.adjusted_debt == pytest.approx(10210.59, abs=1.0)


def test_cost_and_cmg_deterministic_lab_verifiers_roic_coverage_and_shock() -> None:
    cost_11 = verify_company_lab1_1("COST")
    assert cost_11.ocf_to_ni_pct == pytest.approx(171.44, abs=0.01)
    assert cost_11.headline_fcf == pytest.approx(9382.0, abs=0.01)
    assert cost_11.total_shareholder_payout == pytest.approx(3306.0, abs=0.01)
    assert cost_11.payout_to_fcf_pct == pytest.approx(35.24, abs=0.01)
    assert cost_11.payout_exceeds_fcf is False
    assert cost_11.cash_reconciles is True

    cost_12 = verify_company_lab1_2("COST")
    assert cost_12.operating_margin_pct == pytest.approx(3.85, abs=0.01)
    assert cost_12.roe_pct == pytest.approx(25.77, abs=0.01)
    assert cost_12.basis_a_debt == pytest.approx(6162.0, abs=0.01)
    assert cost_12.basis_b_debt == pytest.approx(10181.0, abs=0.01)
    assert cost_12.basis_a_roic_after_tax_pct == pytest.approx(42.58, abs=0.01)
    assert cost_12.basis_b_roic_after_tax_pct == pytest.approx(35.65, abs=0.01)
    assert cost_12.basis_b_capital_turnover == pytest.approx(12.28, abs=0.01)
    assert cost_12.basis_a_debt_to_ebitda == pytest.approx(0.43, abs=0.01)
    assert cost_12.basis_b_debt_to_ebitda == pytest.approx(0.71, abs=0.01)
    assert cost_12.gross_interest_coverage == pytest.approx(80.59, abs=0.01)
    assert cost_12.all_in_interest_coverage == pytest.approx(51.53, abs=0.01)
    assert cost_12.sbc_adjusted_fcf == pytest.approx(8458.0, abs=0.01)
    assert cost_12.rsu_tax_adjusted_fcf == pytest.approx(9021.0, abs=0.01)
    assert cost_12.rd_adjusted_roic_after_tax_pct is None
    assert cost_12.stressed_ebit == pytest.approx(3910.0, abs=0.05)
    assert cost_12.stressed_ebit_change_pct == pytest.approx(-66.54, abs=0.02)
    assert cost_12.degree_of_operating_leverage == pytest.approx(3.33, abs=0.01)
    assert cost_12.stressed_gross_interest_coverage == pytest.approx(26.97, abs=0.02)
    assert cost_12.stressed_all_in_interest_coverage == pytest.approx(17.48, abs=0.02)

    cmg_11 = verify_company_lab1_1("CMG")
    assert cmg_11.ocf_to_ni_pct == pytest.approx(137.65, abs=0.01)
    assert cmg_11.headline_fcf == pytest.approx(1447.59, abs=0.01)
    assert cmg_11.total_shareholder_payout == pytest.approx(2425.52, abs=0.01)
    assert cmg_11.payout_to_fcf_pct == pytest.approx(167.56, abs=0.01)
    assert cmg_11.payout_funding_gap == pytest.approx(977.93, abs=0.01)
    assert cmg_11.payout_exceeds_fcf is True
    assert cmg_11.cash_reconciles is True

    cmg_12 = verify_company_lab1_2("CMG")
    assert cmg_12.operating_margin_pct == pytest.approx(16.23, abs=0.01)
    assert cmg_12.roe_pct == pytest.approx(54.26, abs=0.01)
    assert cmg_12.basis_a_debt == 0.0
    assert cmg_12.basis_b_debt == pytest.approx(5075.81, abs=0.01)
    assert cmg_12.basis_a_roic_after_tax_pct == pytest.approx(83.04, abs=0.01)
    assert cmg_12.basis_b_roic_after_tax_pct == pytest.approx(21.57, abs=0.01)
    assert cmg_12.roic_basis_shift_pp == pytest.approx(-61.47, abs=0.01)
    assert cmg_12.basis_b_capital_turnover == pytest.approx(1.74, abs=0.01)
    assert cmg_12.basis_a_debt_to_ebitda == 0.0
    assert cmg_12.basis_b_debt_to_ebitda == pytest.approx(2.21, abs=0.01)
    assert cmg_12.gross_interest_coverage is None
    assert cmg_12.imputed_lease_interest == pytest.approx(278.15, abs=0.02)
    assert cmg_12.all_in_interest_coverage == pytest.approx(7.96, abs=0.01)
    assert cmg_12.sbc_adjusted_fcf == pytest.approx(1328.05, abs=0.01)
    assert cmg_12.rsu_tax_adjusted_fcf == pytest.approx(1398.13, abs=0.01)
    assert cmg_12.rd_adjusted_roic_after_tax_pct is None
    assert cmg_12.stressed_ebit == pytest.approx(730.83, abs=0.05)
    assert cmg_12.stressed_ebit_change_pct == pytest.approx(-62.25, abs=0.02)
    assert cmg_12.degree_of_operating_leverage == pytest.approx(3.11, abs=0.01)
    assert cmg_12.stressed_gross_interest_coverage is None
    assert cmg_12.stressed_all_in_interest_coverage == pytest.approx(3.63, abs=0.01)

    # Confirm direct stress_test_revenue_shock agrees with verify_company_lab1_2
    for ticker, expected_ebit in (("COST", 3910.0), ("CMG", 730.83)):
        co = get_company(ticker)
        shock = stress_test_revenue_shock(
            co.latest_income_statement.revenue,
            co.revenue_shock_split.variable_cost,
            co.revenue_shock_split.fixed_cost,
            shock_pct=-20.0,
        )
        assert shock.stressed_ebit == pytest.approx(expected_ebit, abs=0.05)
        assert co.rd_history.applicable is False


def test_cost_and_cmg_60m_returns_cumulative_cagr_and_contrast_peers() -> None:
    library = load_real_world_lab_library()
    spy = library.benchmark_returns_60m

    expected_market = {
        "COST": (117.14, 16.77, 23.46, -20.32, 0.82, 0.54),
        "CMG": (13.24, 2.52, 33.48, -49.85, 0.92, 0.43),
    }
    for ticker, (exp_cum, exp_cagr, exp_vol, exp_mdd, exp_beta, exp_corr) in expected_market.items():
        series = get_company(ticker).monthly_returns_60m
        assert series.window_start == "2021-11"
        assert series.window_end == "2026-11"
        assert len(series.months) == 60
        assert len(series.returns) == 60
        assert series.months == spy.months

        wealth = 1.0
        peak = 1.0
        max_dd = 0.0
        for r in series.returns:
            wealth *= 1.0 + r
            peak = max(peak, wealth)
            max_dd = min(max_dd, wealth / peak - 1.0)
        cum_ret_pct = (wealth - 1.0) * 100.0
        cagr_pct = (wealth ** (12.0 / 60.0) - 1.0) * 100.0
        ann_vol_pct = statistics.stdev(series.returns) * math.sqrt(12.0) * 100.0
        mean_r = statistics.mean(series.returns)
        mean_b = statistics.mean(spy.returns)
        cov = sum((x - mean_r) * (y - mean_b) for x, y in zip(series.returns, spy.returns, strict=True)) / 59.0
        beta = cov / statistics.variance(spy.returns)
        corr = cov / (statistics.stdev(series.returns) * statistics.stdev(spy.returns))

        assert cum_ret_pct == pytest.approx(exp_cum, abs=0.05)
        assert cagr_pct == pytest.approx(series.cagr_pct, abs=0.02) == pytest.approx(exp_cagr, abs=0.02)
        assert ann_vol_pct == pytest.approx(series.ann_vol_pct, abs=0.02) == pytest.approx(exp_vol, abs=0.02)
        assert (max_dd * 100.0) == pytest.approx(series.max_drawdown_pct, abs=0.02) == pytest.approx(exp_mdd, abs=0.02)
        assert beta == pytest.approx(series.beta_vs_spy, abs=0.01) == pytest.approx(exp_beta, abs=0.01)
        assert corr == pytest.approx(series.corr_vs_spy, abs=0.01) == pytest.approx(exp_corr, abs=0.01)

    # Contrast peer appropriateness: distinct tickers, distinct sectors, and pedagogically contrasting archetypes
    assert get_contrast_peer("COST", "lab.1_1") == "NVDA"
    assert get_contrast_peer("COST", "lab.1_2") == "XOM"
    assert get_contrast_peer("CMG", "lab.1_1") == "LLY"
    assert get_contrast_peer("CMG", "lab.1_2") == "DAL"
    for anchor in ("COST", "CMG"):
        anchor_co = get_company(anchor)
        for lab_id in ("lab.1_1", "lab.1_2"):
            peer_co = get_company(get_contrast_peer(anchor, lab_id))
            assert peer_co.ticker != anchor_co.ticker
            assert peer_co.sector != anchor_co.sector
            assert peer_co.archetype != anchor_co.archetype


def test_cost_and_cmg_baseline_snapshots_neutrality_and_zero_spoilers() -> None:
    for ticker in ("COST", "CMG"):
        v1 = verify_company_lab1_1(ticker)
        v2 = verify_company_lab1_2(ticker)
        snap1 = get_baseline_snapshot(ticker, "lab.1_1")
        snap2 = get_baseline_snapshot(ticker, "lab.1_2")

        assert snap1.computed_metrics == {
            "ocf_to_net_income_pct": v1.ocf_to_ni_pct,
            "free_cash_flow_m": v1.headline_fcf,
            "payout_pct_of_fcf": v1.payout_to_fcf_pct,
        }
        assert snap2.computed_metrics == {
            "roic_after_tax_basis_b_pct": v2.basis_b_roic_after_tax_pct,
            "debt_to_ebitda_basis_b": v2.basis_b_debt_to_ebitda,
            "stressed_all_in_coverage": v2.stressed_all_in_interest_coverage,
        }

        for snap in (snap1, snap2):
            assert snap.verdict.primary_call == "baseline_snapshot"
            assert snap.verdict.is_baseline_snapshot is True
            assert snap.verdict.secondary_call is None
            joined = " ".join(snap.neutral_filing_truths).lower()
            for banned in BANNED_BASELINE_TOKENS:
                assert banned not in joined, f"Banned phrase {banned!r} in {ticker} {snap.lab_id}"

    # CMG Lab 1.1 baseline accurately reflects combined cash + marketable (ST & LT) investments reduction
    cmg_truth = get_baseline_snapshot("CMG", "lab.1_1").neutral_filing_truths[0]
    assert "cash and marketable investments" in cmg_truth


def test_cost_and_cmg_all_six_trap_cards_grounded_and_placeholder_free() -> None:
    cost_traps = _traps_for("COST")
    assert set(cost_traps) == {
        "trap.lab1_1.cost.neg_wc_float",
        "trap.lab1_2.cost.margin_turnover_fin_leases",
        "trap.lab1_2.cost.op_leverage_fortress_credit",
    }

    t_cost_1 = cost_traps["trap.lab1_1.cost.neg_wc_float"]
    assert t_cost_1.filing_refs == ["R3.htm", "R5.htm", "R8.htm"]
    for anchor in (
        "$15,817M",
        "171.4%",
        "$9,226M",
        "$22,591M",
        "$19,324M",
        "$3,006M",
        "-$16,137M",
        "$9,382M",
        "$3,306M",
    ):
        assert anchor in t_cost_1.deterministic_truth

    t_cost_2 = cost_traps["trap.lab1_2.cost.margin_turnover_fin_leases"]
    assert t_cost_2.filing_refs == ["R3.htm", "R5.htm", "R51.htm", "R54.htm"]
    for anchor in (
        "$5,907M",
        "50.6%",
        "$2,606M",
        "$1,413M",
        "42.58%",
        "35.65%",
        "3.85%",
        "12.28x",
        "24.69%",
        "0.43x",
        "0.71x",
        "$1,667M",
    ):
        assert anchor in t_cost_2.deterministic_truth
    assert "42.59%" not in t_cost_2.deterministic_truth
    assert "Note 5 (R51)" in t_cost_2.concept_error_prompt
    assert "Note 6" not in t_cost_2.concept_error_prompt

    t_cost_3 = cost_traps["trap.lab1_2.cost.op_leverage_fortress_credit"]
    assert t_cost_3.filing_refs == ["R3.htm", "R51.htm"]
    for anchor in (
        "-20%",
        "$27,190M",
        "-66.5%",
        "$11,685M",
        "$3,910M",
        "3.33x",
        "1.61%",
        "$10,181M",
        "$21,301M",
        "26.97x",
        "17.48x",
    ):
        assert anchor in t_cost_3.deterministic_truth

    cmg_traps = _traps_for("CMG")
    assert set(cmg_traps) == {
        "trap.lab1_1.cmg.buybacks_restricted_cash",
        "trap.lab1_2.cmg.zero_debt_asc842_double_count",
        "trap.lab1_2.cmg.fixed_rent_lease_coverage",
    }

    t_cmg_1 = cmg_traps["trap.lab1_1.cmg.buybacks_restricted_cash"]
    assert t_cmg_1.filing_refs == ["R3.htm", "R7.htm"]
    for anchor in (
        "$2,425.5M",
        "167.6%",
        "$1,447.6M",
        "-22.6%",
        "$3,655.5M",
        "$2,830.6M",
        "+0.1%",
        "$385.9M",
        "$350.5M",
        "$35.4M",
    ):
        assert anchor in t_cmg_1.deterministic_truth
    assert "$978M" in t_cmg_1.concept_error_prompt

    t_cmg_2 = cmg_traps["trap.lab1_2.cmg.zero_debt_asc842_double_count"]
    assert t_cmg_2.filing_refs == ["R3.htm", "R65.htm", "R66.htm", "R68.htm"]
    for anchor in (
        "$0 bonds",
        "$5,075.8M",
        "1.79x",
        "$4,463M",
        "49.6%",
        "83.04%",
        "21.57%",
        "0.00x",
        "2.21x",
        "+$278.2M",
        "+14.4%",
        "$10.2B",
    ):
        assert anchor in t_cmg_2.deterministic_truth
    assert "Note 9 (R65-R68)" in t_cmg_2.concept_error_prompt
    assert "Note 8" not in t_cmg_2.concept_error_prompt

    t_cmg_3 = cmg_traps["trap.lab1_2.cmg.fixed_rent_lease_coverage"]
    assert t_cmg_3.filing_refs == ["R5.htm", "R66.htm", "R73.htm"]
    for anchor in ("$0 IS interest", "$278.2M", "7.96x", "-20%", "-62.2%", "$1,935.8M", "$730.8M", "3.11x", "3.63x"):
        assert anchor in t_cmg_3.deterministic_truth

    # Zero fabricated placeholder tokens anywhere in COST/CMG entries or Trap Cards
    for ticker in ("COST", "CMG"):
        co_blob = get_company(ticker).model_dump_json().lower()
        traps_blob = " ".join(t.model_dump_json() for t in _traps_for(ticker).values()).lower()
        for blob in (co_blob, traps_blob):
            for token in PLACEHOLDER_TOKENS:
                assert not re.search(rf"\b{re.escape(token)}\b", blob), f"Placeholder {token!r} in {ticker}"
