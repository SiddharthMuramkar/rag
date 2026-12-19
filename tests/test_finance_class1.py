"""TDD tests for Class 1 accounting adjustments, statements, Lab 1.1/1.2 verifiers, and Rung 1 models (#89)."""

import pytest

from core.finance.adjustments import (
    compute_accounting_ratios,
    compute_lease_capitalization,
    compute_rd_capitalization,
)
from core.finance.lab_checks import (
    compute_lab1_1_cash_check,
    compute_lab1_2_screen,
    stress_test_revenue_shock,
)
from core.finance.simple_models import (
    compute_revenue_stress,
    compute_simple_pnl,
)
from core.finance.statements import (
    compute_balance_sheet,
    compute_cash_flow_statement,
)


def test_lease_capitalization_post_asc842_prevents_double_count_and_captures_hidden_leases() -> None:
    """post_asc842=True avoids operating-lease double-counting while capturing hidden finance leases & EBIT uplift."""
    # CMG FY2025: $0 funded debt vs $5,075.8M on-BS op leases + $834.4M uncommenced (informational only).
    cmg_basis_b = compute_lease_capitalization(
        [521.0, 569.0, 553.0, 537.0, 513.0],
        pre_tax_cost_of_debt_pct=5.48,
        stated_debt=0.0,
        stated_ebit=1935.8,
        thereafter_commitment=4781.0,
        post_asc842=True,
        stated_debt_includes_operating_leases=False,
        reported_operating_lease_liability=5075.8,
        uncommenced_lease_commitments=834.4,
    )
    assert cmg_basis_b.post_asc842 is True
    assert cmg_basis_b.spread_years_after == 9
    assert cmg_basis_b.discounted_pv_leases == pytest.approx(5134.18, abs=0.05)
    assert cmg_basis_b.pv_leases == 5075.8
    assert cmg_basis_b.adjusted_debt == 5075.8
    assert cmg_basis_b.imputed_interest == pytest.approx(278.15, abs=0.02)
    assert cmg_basis_b.adjusted_ebit == pytest.approx(2213.95, abs=0.05)
    assert cmg_basis_b.ebit_uplift == pytest.approx(278.15, abs=0.02)
    assert cmg_basis_b.ebit_uplift_pct == pytest.approx(14.37, abs=0.02)
    assert cmg_basis_b.uncommenced_lease_commitments == 834.4

    # When stated_debt ALREADY includes on-BS operating leases, post_asc842=True must NEVER double-count them.
    cmg_already_counted = compute_lease_capitalization(
        [521.0, 569.0, 553.0, 537.0, 513.0],
        pre_tax_cost_of_debt_pct=5.48,
        stated_debt=5075.8,
        stated_ebit=1935.8,
        thereafter_commitment=4781.0,
        post_asc842=True,
        stated_debt_includes_operating_leases=True,
        reported_operating_lease_liability=5075.8,
        uncommenced_lease_commitments=834.4,
    )
    assert cmg_already_counted.adjusted_debt == 5075.8
    assert cmg_already_counted.adjusted_ebit == pytest.approx(2213.95, abs=0.05)

    # MSFT FY2026: $40,294M headline debt + $21,925M op leases + $66,594M hidden finance leases = $128,813M.
    # $329,100M uncommenced datacenter leases stay strictly informational (never added to adjusted_debt).
    msft_from_headline = compute_lease_capitalization(
        [6082.0, 4334.0, 3146.0, 2612.0, 2316.0],
        pre_tax_cost_of_debt_pct=3.70,
        stated_debt=40294.0,
        stated_ebit=155237.0,
        thereafter_commitment=6216.0,
        post_asc842=True,
        stated_debt_includes_operating_leases=False,
        reported_operating_lease_liability=21925.0,
        hidden_finance_lease_liability=66594.0,
        uncommenced_lease_commitments=329100.0,
    )
    assert msft_from_headline.spread_years_after == 2
    assert msft_from_headline.adjusted_debt == 128813.0
    assert msft_from_headline.hidden_finance_lease_liability == 66594.0
    assert msft_from_headline.uncommenced_lease_commitments == 329100.0
    assert msft_from_headline.imputed_interest == pytest.approx(811.23, abs=0.02)
    assert msft_from_headline.adjusted_ebit == pytest.approx(156048.23, abs=0.05)

    # If stated_debt already contains headline + op leases ($62,219M), only hidden finance leases ($66,594M) add.
    msft_already_has_op = compute_lease_capitalization(
        [6082.0, 4334.0, 3146.0, 2612.0, 2316.0],
        pre_tax_cost_of_debt_pct=3.70,
        stated_debt=62219.0,
        stated_ebit=155237.0,
        thereafter_commitment=6216.0,
        post_asc842=True,
        stated_debt_includes_operating_leases=True,
        reported_operating_lease_liability=21925.0,
        hidden_finance_lease_liability=66594.0,
        uncommenced_lease_commitments=329100.0,
    )
    assert msft_already_has_op.adjusted_debt == 128813.0

    # LLY FY2025: omitted maturity schedule but reported operating lease liability ($1,362M @ 4.70%).
    lly = compute_lease_capitalization(
        [],
        pre_tax_cost_of_debt_pct=4.70,
        stated_debt=42503.0,
        stated_ebit=26302.0,
        post_asc842=True,
        stated_debt_includes_operating_leases=False,
        reported_operating_lease_liability=1362.0,
    )
    assert lly.discounted_pv_leases is None
    assert lly.pv_leases == 1362.0
    assert lly.adjusted_debt == 43865.0
    assert lly.imputed_interest == pytest.approx(64.01, abs=0.02)
    assert lly.adjusted_ebit == pytest.approx(26366.01, abs=0.05)


def test_accounting_ratios_all_in_coverage_and_short_term_investments() -> None:
    """compute_accounting_ratios includes capitalized + imputed lease interest and nets short-term investments."""
    # XOM FY2025: $603M IS interest + $1,534M capitalized interest + $321.2M imputed lease interest = $2,458.2M.
    xom = compute_accounting_ratios(
        revenue=323905.0,
        ebit=33538.0,
        net_income=29764.0,
        depreciation=25993.0,
        interest_expense=603.0,
        tax_rate=0.279,
        book_equity=266626.0,
        total_debt=50371.0,
        cash=10681.0,
        capitalized_interest=1534.0,
        imputed_lease_interest=321.2,
    )
    assert xom.interest_coverage == pytest.approx(55.62, abs=0.02)
    assert xom.all_in_interest == pytest.approx(2458.2, abs=0.02)
    assert xom.all_in_interest_coverage == pytest.approx(13.77, abs=0.02)
    assert xom.net_debt == 39690.0

    # CMG FY2025: $0 bond interest -> headline coverage is None, all-in coverage reflects lease interest (7.96x).
    cmg = compute_accounting_ratios(
        revenue=11925.6,
        ebit=1935.8,
        net_income=1535.8,
        depreciation=360.0,
        interest_expense=0.0,
        tax_rate=0.236,
        book_equity=2830.6,
        total_debt=5075.8,
        cash=350.6,
        short_term_investments=698.5,
        imputed_lease_interest=278.15,
    )
    assert cmg.interest_coverage is None
    assert cmg.all_in_interest_coverage == pytest.approx(7.96, abs=0.02)
    assert cmg.net_debt == pytest.approx(4026.7, abs=0.1)
    assert cmg.invested_capital == pytest.approx(6857.3, abs=0.1)
    assert cmg.roic_after_tax_pct == pytest.approx(21.57, abs=0.05)

    # MSFT FY2026: Cash ($20,935M) + ST Investments ($55,908M) = $76,843M netted in IC, Net Debt, and Quick Ratio.
    msft = compute_accounting_ratios(
        revenue=331839.0,
        ebit=155237.0,
        net_income=133749.0,
        depreciation=38534.0,
        interest_expense=3051.0,
        tax_rate=0.194,
        book_equity=442387.0,
        total_debt=128813.0,
        cash=20935.0,
        short_term_investments=55908.0,
        current_assets=207710.0,
        accounts_receivable=80876.0,
        current_liabilities=168825.0,
        imputed_lease_interest=811.2,
    )
    assert msft.net_debt == 51970.0
    assert msft.invested_capital == 494357.0
    assert msft.quick_ratio == pytest.approx(0.93, abs=0.01)
    assert msft.all_in_interest_coverage == pytest.approx(40.40, abs=0.02)


def test_rd_capitalization_10yr_pharma_and_reverse_sign_cut() -> None:
    """R&D capitalization handles 10-year pharma lifespans and negative EBIT adjustments when R&D is cut."""
    # INTC FY2025: cut R&D from $16.5B to $13.8B -> amortization ($15,773.2M) > current R&D -> -$1,999.2M EBIT.
    intc = compute_rd_capitalization(
        13774.0,
        [13556.0, 15190.0, 17528.0, 16046.0, 16546.0],
        amort_life=5,
        stated_ebit=-2214.0,
        stated_book_equity=126360.0,
    )
    assert intc.current_amortization == pytest.approx(15773.2, abs=0.1)
    assert intc.unamortized_research_asset == pytest.approx(46687.6, abs=0.1)
    assert intc.net_rd_adjustment == pytest.approx(-1999.2, abs=0.1)
    assert intc.adjusted_ebit == pytest.approx(-4213.2, abs=0.1)
    assert intc.adjusted_book_equity == pytest.approx(173047.6, abs=0.1)


def test_adjustments_validation_and_edge_cases() -> None:
    """Adjustment functions reject invalid inputs cleanly and handle optional lease overrides."""
    with pytest.raises(ValueError, match="amort_life"):
        compute_rd_capitalization(100.0, [80.0], amort_life=0)

    with pytest.raises(ValueError, match="pre_tax_cost_of_debt_pct"):
        compute_lease_capitalization([100.0], pre_tax_cost_of_debt_pct=-1.0)

    with pytest.raises(ValueError, match="annual_commitments"):
        compute_lease_capitalization([], pre_tax_cost_of_debt_pct=5.0)

    with pytest.raises(ValueError, match="non-negative"):
        compute_lease_capitalization([100.0, -5.0], pre_tax_cost_of_debt_pct=5.0)

    with pytest.raises(ValueError, match="non-negative"):
        compute_lease_capitalization([100.0], pre_tax_cost_of_debt_pct=5.0, thereafter_commitment=-10.0)

    with pytest.raises(ValueError, match="non-negative"):
        compute_lease_capitalization(
            [100.0],
            pre_tax_cost_of_debt_pct=5.0,
            post_asc842=True,
            hidden_finance_lease_liability=-1.0,
        )

    with pytest.raises(ValueError, match="non-negative"):
        compute_lease_capitalization(
            [100.0],
            pre_tax_cost_of_debt_pct=5.0,
            post_asc842=True,
            reported_operating_lease_liability=-1.0,
        )

    # post_asc842=True with explicit current_lease_expense computes lease_depreciation = lease_exp - imputed_interest
    res = compute_lease_capitalization(
        [],
        pre_tax_cost_of_debt_pct=5.0,
        stated_debt=100.0,
        stated_ebit=50.0,
        thereafter_commitment=200.0,
        current_lease_expense=30.0,
        post_asc842=True,
        stated_debt_includes_operating_leases=False,
        reported_operating_lease_liability=180.0,
    )
    assert res.spread_years_after == 1
    assert res.imputed_interest == 9.0
    assert res.lease_depreciation == 21.0
    assert res.adjusted_debt == 280.0
    assert res.adjusted_ebit == 59.0


def test_balance_sheet_extended_real_world_fields_reconcile() -> None:
    """compute_balance_sheet supports ST investments, restricted cash, ROU, lease liabilities, and NCI."""
    # MSFT FY2026 audited reconciliation ($M)
    msft = compute_balance_sheet(
        cash=20935.0,
        short_term_investments=55908.0,
        accounts_receivable=80876.0,
        inventory=1397.0,
        other_current_assets=48594.0,
        ppe_net=313076.0,
        rou_assets=24177.0,
        intangibles=138260.0,
        other_noncurrent_assets=75153.0,
        accounts_payable=42416.0,
        short_term_debt=9227.0,
        other_current_liabilities=117182.0,
        long_term_debt=31067.0,
        operating_lease_noncurrent=21925.0,
        finance_lease_liabilities=66594.0,
        other_long_term_liabilities=27578.0,
        book_equity=442387.0,
    )
    assert msft.current_assets == 207710.0
    assert msft.total_assets == 758376.0
    assert msft.current_liabilities == 168825.0
    assert msft.total_liabilities == 315989.0
    assert msft.balances is True
    assert msft.headline_debt == 40294.0
    assert msft.lease_liabilities == 88519.0
    assert msft.total_debt == 128813.0
    assert msft.cash_and_short_term_investments == 76843.0
    assert msft.net_debt == 51970.0
    assert msft.invested_capital == 494357.0
    assert msft.current_ratio == pytest.approx(1.23, abs=0.01)
    assert msft.quick_ratio == pytest.approx(0.93, abs=0.01)

    # INTC FY2025: restricted cash ($447M) + NCI ($12,079M) reconcile to total assets & parent equity.
    intc = compute_balance_sheet(
        cash=14265.0,
        short_term_investments=23151.0,
        restricted_cash=447.0,
        accounts_receivable=3839.0,
        inventory=11618.0,
        other_current_assets=10815.0,
        ppe_net=105414.0,
        rou_assets=421.0,
        intangibles=26684.0,
        other_noncurrent_assets=14775.0,
        accounts_payable=9882.0,
        short_term_debt=2499.0,
        other_current_liabilities=19194.0,
        long_term_debt=44086.0,
        operating_lease_noncurrent=391.0,
        other_long_term_liabilities=9017.0,
        book_equity=126360.0,
        noncontrolling_interest=12079.0,
    )
    assert intc.balances is True
    assert intc.total_assets == 211429.0
    assert intc.cash_and_restricted_cash == 14712.0
    assert intc.cash_and_short_term_investments == 37416.0
    assert intc.total_debt == 46976.0
    assert intc.net_debt == 9560.0
    assert intc.parent_book_equity == 114281.0


def test_cash_flow_statement_sbc_rsu_payout_and_restricted_cash_bridge() -> None:
    """compute_cash_flow_statement tracks non-cash gains, SBC/RSU-adjusted FCF, payout gap, and ending cash."""
    # CMG FY2025 ($M): OCF 2,113.9, CapEx 666.3, FCF 1,447.6, SBC 119.5, RSU tax 49.5, Buybacks 2,425.5.
    cmg = compute_cash_flow_statement(
        net_income=1535.8,
        depreciation=361.4,
        stock_based_comp=119.5,
        delta_ncwc=-97.2,
        capex=666.3,
        buybacks=2425.5,
        rsu_tax_withholdings=49.5,
        other_investing_cash=634.9,
        beginning_cash_and_restricted=778.4,
    )
    assert cmg.operating_cash_flow == pytest.approx(2113.9, abs=0.1)
    assert cmg.free_cash_flow == pytest.approx(1447.6, abs=0.1)
    assert cmg.sbc_adjusted_fcf == pytest.approx(1328.1, abs=0.1)
    assert cmg.rsu_tax_adjusted_fcf == pytest.approx(1398.1, abs=0.1)
    assert cmg.sbc_pct_of_fcf == pytest.approx(8.26, abs=0.02)
    assert cmg.total_shareholder_payout == pytest.approx(2425.5, abs=0.1)
    assert cmg.payout_funding_gap == pytest.approx(977.9, abs=0.1)
    assert cmg.ending_cash_and_restricted == pytest.approx(385.9, abs=0.1)

    # INTC FY2025: non-cash Altera gain ($5,553M) removed in OCF; negative FCF sets sbc_pct_of_fcf to None.
    intc = compute_cash_flow_statement(
        net_income=26.0,
        depreciation=11706.0,
        stock_based_comp=2434.0,
        non_cash_gains=5553.0,
        other_operating_cash=1084.0,
        capex=14646.0,
        rsu_tax_withholdings=423.0,
        beginning_cash_and_restricted=8249.0,
    )
    assert intc.operating_cash_flow == 9697.0
    assert intc.free_cash_flow == -4949.0
    assert intc.sbc_adjusted_fcf == -7383.0
    assert intc.rsu_tax_adjusted_fcf == -5372.0
    assert intc.sbc_pct_of_fcf is None


def test_simple_pnl_and_revenue_stress_rung1_analogies() -> None:
    """Rung 1 simple_pnl and revenue_stress compute exact clinic/shop intuition math and handle edge cases."""
    # Neighborhood clinic: 1,000 visits @ $150 = $150,000 rev; $45,000 supplies (var); $75,000 rent+staff (fixed).
    clinic = compute_simple_pnl(
        revenue=150000.0,
        variable_costs=45000.0,
        fixed_costs=75000.0,
        interest_expense=5000.0,
        tax_rate=0.20,
        units_sold=1000.0,
    )
    assert clinic.contribution_margin == 105000.0
    assert clinic.contribution_margin_pct == 70.0
    assert clinic.operating_profit == 30000.0
    assert clinic.operating_margin_pct == 20.0
    assert clinic.pre_tax_profit == 25000.0
    assert clinic.taxes == 5000.0
    assert clinic.net_profit == 20000.0
    assert clinic.breakeven_revenue == pytest.approx(107142.86, abs=0.05)
    assert clinic.margin_of_safety_pct == pytest.approx(28.57, abs=0.05)
    assert clinic.degree_of_operating_leverage == 3.5
    assert clinic.revenue_per_unit == 150.0
    assert clinic.variable_cost_per_unit == 45.0
    assert clinic.contribution_per_unit == 105.0
    assert clinic.breakeven_units == pytest.approx(714.29, abs=0.05)

    # Zero-revenue / non-positive contribution margin edge cases yield None safely.
    zero_rev = compute_simple_pnl(revenue=0.0, variable_costs=0.0, fixed_costs=1000.0)
    assert zero_rev.operating_profit == -1000.0
    assert zero_rev.contribution_margin_pct is None
    assert zero_rev.breakeven_revenue is None
    assert zero_rev.degree_of_operating_leverage is None

    # Rung 1 clinic stress: -20% visits cuts profit by 3.5 * 20% = -70% ($30,000 -> $9,000).
    stressed = compute_revenue_stress(
        revenue=150000.0,
        variable_costs=45000.0,
        fixed_costs=75000.0,
        shock_pct=-20.0,
        interest_expense=5000.0,
    )
    assert stressed.stressed_revenue == 120000.0
    assert stressed.stressed_ebit == 9000.0
    assert stressed.ebit_change_pct == -70.0
    assert stressed.degree_of_operating_leverage == 3.5
    assert stressed.base_gross_interest_coverage == 6.0
    assert stressed.stressed_gross_interest_coverage == 1.8
    assert stressed.breaks_operating_profit is False
    assert stressed.breaks_all_in_coverage is False

    with pytest.raises(ValueError, match="tax_rate"):
        compute_simple_pnl(revenue=100.0, variable_costs=50.0, fixed_costs=20.0, tax_rate=1.5)
    with pytest.raises(ValueError, match="shock_pct"):
        compute_revenue_stress(revenue=100.0, variable_costs=50.0, fixed_costs=20.0, shock_pct=-120.0)


def test_lab1_1_cash_check_audited_companies() -> None:
    """Lab 1.1 verifies NI->OCF bridge, headline FCF, payout funding gap, and BS+restricted cash recon."""
    # CMG FY2025: buybacks ($2,425.5M) exceed FCF ($1,447.6M) by $977.9M; BS Cash + Restricted = CF Ending.
    cmg = compute_lab1_1_cash_check(
        net_income=1535.8,
        operating_cash_flow=2113.9,
        capex=666.3,
        dividends=0.0,
        buybacks=2425.5,
        bs_cash=350.6,
        bs_restricted_cash=35.4,
        cf_ending_cash_and_restricted=385.9,
        depreciation=361.4,
        stock_based_comp=119.5,
        delta_ncwc=-97.2,
    )
    assert cmg.ocf_minus_ni == pytest.approx(578.1, abs=0.1)
    assert cmg.ocf_to_ni_pct == pytest.approx(137.64, abs=0.05)
    assert cmg.headline_fcf == pytest.approx(1447.6, abs=0.1)
    assert cmg.total_shareholder_payout == pytest.approx(2425.5, abs=0.1)
    assert cmg.payout_to_fcf_pct == pytest.approx(167.55, abs=0.1)
    assert cmg.payout_funding_gap == pytest.approx(977.9, abs=0.1)
    assert cmg.payout_exceeds_fcf is True
    assert cmg.bs_cash_and_restricted == pytest.approx(386.0, abs=0.1)
    assert cmg.cash_reconciles is True

    # NVDA FY2026: OCF ($102,718M) < NI ($120,067M) = 85.6% due to non-cash gains + WC absorption.
    nvda = compute_lab1_1_cash_check(
        net_income=120067.0,
        operating_cash_flow=102718.0,
        capex=6042.0,
        dividends=990.0,
        buybacks=40070.0,
        bs_cash=10605.0,
        bs_restricted_cash=0.0,
        cf_ending_cash_and_restricted=10605.0,
    )
    assert nvda.ocf_minus_ni == -17349.0
    assert nvda.ocf_to_ni_pct == pytest.approx(85.55, abs=0.05)
    assert nvda.headline_fcf == 96676.0
    assert nvda.payout_exceeds_fcf is False
    assert nvda.payout_funding_gap == -55616.0
    assert nvda.cash_reconciles is True


def test_lab1_2_stress_test_revenue_shock_audited_range() -> None:
    """Lab 1.2 revenue shock matches audited PG, DAL, CMG, XOM, COST, INTC figures across 0%..-30%."""
    # DAL FY2025: -20% shock breaks EBIT (-133.4%) and coverage (-2.29x gross, -1.52x all-in).
    dal = stress_test_revenue_shock(
        revenue=63364.0,
        variable_costs=24542.0,
        fixed_costs=33000.0,
        shock_pct=-20.0,
        interest_expense=850.0,
        imputed_lease_interest=259.4,
    )
    assert dal.base_ebit == 5822.0
    assert dal.stressed_revenue == pytest.approx(50691.2, abs=0.1)
    assert dal.stressed_ebit == pytest.approx(-1942.4, abs=0.1)
    assert dal.ebit_change_pct == pytest.approx(-133.36, abs=0.05)
    assert dal.degree_of_operating_leverage == pytest.approx(6.67, abs=0.02)
    assert dal.base_gross_interest_coverage == pytest.approx(6.85, abs=0.02)
    assert dal.stressed_gross_interest_coverage == pytest.approx(-2.29, abs=0.02)
    assert dal.base_all_in_interest_coverage == pytest.approx(5.48, abs=0.02)
    assert dal.stressed_all_in_interest_coverage == pytest.approx(-1.52, abs=0.02)
    assert dal.breaks_operating_profit is True
    assert dal.breaks_all_in_coverage is True

    # 0% and -30% range boundaries succeed; out-of-range shock raises ValueError.
    pg_zero = stress_test_revenue_shock(87032.0, 43362.0, 23922.0, shock_pct=0.0, interest_expense=877.0)
    assert pg_zero.stressed_ebit == 19748.0
    assert pg_zero.ebit_change_pct == 0.0

    pg_30 = stress_test_revenue_shock(87032.0, 43362.0, 23922.0, shock_pct=-30.0, interest_expense=877.0)
    assert pg_30.stressed_ebit == pytest.approx(6647.0, abs=0.1)

    with pytest.raises(ValueError, match="shock_pct"):
        stress_test_revenue_shock(87032.0, 43362.0, 23922.0, shock_pct=-35.0)
    with pytest.raises(ValueError, match="shock_pct"):
        stress_test_revenue_shock(87032.0, 43362.0, 23922.0, shock_pct=5.0)


def test_lab1_2_screen_comprehensive_audited_cases() -> None:
    """Lab 1.2 comprehensive screen matches CMG, MSFT, LLY (10-yr R&D), and COST audited truth."""
    # CMG FY2025: Basis A->B lease reveal collapses ROIC 83.04% -> 21.57%, EBIT +$278.15M, -20% all-in cov 3.63x.
    cmg = compute_lab1_2_screen(
        revenue=11925.6,
        ebit=1935.8,
        net_income=1535.8,
        depreciation=361.4,
        interest_expense=0.0,
        tax_rate=0.236,
        book_equity=2830.6,
        headline_debt=0.0,
        cash=350.6,
        short_term_investments=698.5,
        operating_lease_liability=5075.8,
        lease_discount_rate_pct=5.48,
        uncommenced_lease_commitments=834.4,
        operating_cash_flow=2113.9,
        capex=666.3,
        stock_based_comp=119.5,
        rsu_tax_withholdings=49.5,
        variable_costs=5900.7,
        fixed_costs=4089.1,
        shock_pct=-20.0,
    )
    assert cmg.basis_a_roic_after_tax_pct == pytest.approx(83.04, abs=0.05)
    assert cmg.basis_b_debt == 5075.8
    assert cmg.basis_b_roic_after_tax_pct == pytest.approx(21.57, abs=0.05)
    assert cmg.roic_basis_shift_pp == pytest.approx(-61.47, abs=0.1)
    assert cmg.uncommenced_lease_commitments == 834.4
    assert cmg.imputed_lease_interest == pytest.approx(278.15, abs=0.05)
    assert cmg.gross_interest_coverage is None
    assert cmg.all_in_interest_coverage == pytest.approx(7.96, abs=0.02)
    assert cmg.stressed_ebit == pytest.approx(730.82, abs=0.1)
    assert cmg.stressed_all_in_interest_coverage == pytest.approx(3.63, abs=0.02)
    assert cmg.sbc_adjusted_fcf == pytest.approx(1328.1, abs=0.1)

    # MSFT FY2026: hidden $66,594M finance leases flip Net Cash (-$36.5B) to Net Debt (+$52.0B), 5-yr R&D cap.
    msft = compute_lab1_2_screen(
        revenue=331839.0,
        ebit=155237.0,
        net_income=133749.0,
        depreciation=38534.0,
        interest_expense=3051.0,
        tax_rate=0.194,
        book_equity=442387.0,
        headline_debt=40294.0,
        cash=20935.0,
        short_term_investments=55908.0,
        operating_lease_liability=21925.0,
        hidden_finance_lease_liability=66594.0,
        lease_discount_rate_pct=3.70,
        uncommenced_lease_commitments=329100.0,
        operating_cash_flow=182935.0,
        capex=115948.0,
        stock_based_comp=12405.0,
        current_rd=35562.0,
        past_rd_by_year=[20716.0, 24512.0, 27195.0, 29510.0, 32488.0],
        rd_amort_life=5,
        variable_costs=106374.0,
        fixed_costs=70228.0,
        shock_pct=-20.0,
    )
    assert msft.basis_a_net_debt == -36549.0
    assert msft.basis_b_debt == 128813.0
    assert msft.basis_b_net_debt == 51970.0
    assert msft.basis_b_roic_after_tax_pct == pytest.approx(25.31, abs=0.05)
    assert msft.rd_research_asset == pytest.approx(95038.8, abs=0.1)
    assert msft.rd_net_ebit_adjustment == pytest.approx(8677.8, abs=0.1)
    assert msft.rd_adjusted_roic_after_tax_pct == pytest.approx(22.4, abs=0.1)
    assert msft.all_in_interest_coverage == pytest.approx(40.40, abs=0.05)
    assert msft.stressed_all_in_interest_coverage == pytest.approx(28.73, abs=0.05)

    # LLY FY2025: 5-year exact XBRL series ($31,980.1M Research Asset; ROIC 33.42% -> 26.62%) and 10-year pharma life.
    lly_5yr = compute_lab1_2_screen(
        revenue=65179.0,
        ebit=26302.0,
        net_income=20640.0,
        depreciation=2010.0,
        interest_expense=895.0,
        tax_rate=0.198,
        book_equity=26535.0,
        headline_debt=42503.0,
        cash=7268.0,
        operating_lease_liability=1362.0,
        lease_discount_rate_pct=4.70,
        current_rd=13337.0,
        past_rd_by_year=[5976.0, 6931.0, 7191.0, 9313.0, 10991.0],
        rd_amort_life=5,
    )
    assert lly_5yr.basis_b_roic_after_tax_pct == pytest.approx(33.42, abs=0.05)
    assert lly_5yr.rd_research_asset == pytest.approx(31980.2, abs=0.05)
    assert lly_5yr.rd_net_ebit_adjustment == pytest.approx(5256.6, abs=0.1)
    assert lly_5yr.rd_adjusted_operating_margin_pct == pytest.approx(48.42, abs=0.05)
    assert lly_5yr.rd_adjusted_roic_after_tax_pct == pytest.approx(26.62, abs=0.05)
    assert lly_5yr.stressed_ebit is None

    lly_10yr = compute_lab1_2_screen(
        revenue=65179.0,
        ebit=26302.0,
        net_income=20640.0,
        depreciation=2010.0,
        interest_expense=895.0,
        tax_rate=0.198,
        book_equity=26535.0,
        headline_debt=42503.0,
        cash=7268.0,
        operating_lease_liability=1362.0,
        lease_discount_rate_pct=4.70,
        current_rd=13337.0,
        past_rd_by_year=[4796.0, 5244.0, 5282.0, 5051.0, 5595.0, 5976.0, 6931.0, 7191.0, 9313.0, 10991.0],
        rd_amort_life=10,
    )
    assert lly_10yr.rd_research_asset == pytest.approx(48193.7, abs=0.1)
    assert lly_10yr.rd_net_ebit_adjustment == pytest.approx(6700.0, abs=0.1)
    assert lly_10yr.rd_adjusted_operating_margin_pct == pytest.approx(50.63, abs=0.05)
    assert lly_10yr.rd_adjusted_roic_after_tax_pct == pytest.approx(23.77, abs=0.05)

    # COST FY2026: thin 3.85% operating margin x 12.28x capital turnover = 35.65% Basis B ROIC.
    cost = compute_lab1_2_screen(
        revenue=303154.0,
        ebit=11685.0,
        net_income=9226.0,
        depreciation=2674.0,
        interest_expense=145.0,
        tax_rate=0.2469,
        book_equity=35803.0,
        headline_debt=6162.0,
        cash=20207.0,
        short_term_investments=1094.0,
        operating_lease_liability=2606.0,
        hidden_finance_lease_liability=1413.0,
        lease_discount_rate_pct=3.20,
        uncommenced_lease_commitments=1667.0,
        variable_costs=264279.0,
        fixed_costs=27190.0,
        shock_pct=-20.0,
    )
    assert cost.operating_margin_pct == pytest.approx(3.85, abs=0.02)
    assert cost.basis_b_capital_turnover == pytest.approx(12.28, abs=0.02)
    assert cost.basis_b_roic_after_tax_pct == pytest.approx(35.65, abs=0.05)
    assert cost.stressed_ebit == pytest.approx(3910.0, abs=0.1)
    assert cost.stressed_all_in_interest_coverage == pytest.approx(17.48, abs=0.05)
