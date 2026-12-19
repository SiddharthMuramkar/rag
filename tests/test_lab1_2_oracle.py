"""Permanent mathematical oracle for #105 Lab 1.2 across all Core-8 companies, Trap Cards, snapshots, and progression gate."""

from __future__ import annotations

import math
from dataclasses import fields
from itertools import pairwise

import pytest

from core.finance.adjustments import (
    compute_accounting_ratios,
    compute_lease_capitalization,
    compute_rd_capitalization,
)
from core.finance.lab_screen import (
    Lab12ScreenResult,
    compute_lab1_2_screen,
    stress_test_revenue_shock,
)
from core.finance.statements import compute_balance_sheet, compute_income_statement
from core.loader import load_curriculum
from core.progression import compute_curriculum_progression, ordered_catalog_sessions
from labs.firewall import select_phase2_trap_cards, strip_trap_cards_for_client
from labs.library import (
    get_baseline_snapshot,
    get_company,
    get_contrast_peer,
    get_filing_traps_for_pair,
    get_lab_definition,
    list_all_companies,
    load_real_world_lab_library,
    verify_company_lab1_2,
)
from labs.library_models import Core8CompanyEntry

CORE8_TICKERS: tuple[str, ...] = ("COST", "CMG", "PG", "MSFT", "LLY", "NVDA", "XOM", "DAL")
RD_APPLICABLE_TICKERS: tuple[str, ...] = ("LLY", "NVDA", "MSFT", "XOM", "PG")
NON_RD_TICKERS: tuple[str, ...] = ("COST", "CMG", "DAL")

BANNED_OPINION_OR_SPOILER_PHRASES: tuple[str, ...] = (
    "cash-backed",
    "cash mirage",
    "mixed — watch closely",
    "safe cushion",
    "watch leverage",
    "fragile credit",
    "watchlist",
    "dig deeper",
    "strong buy",
    "should buy",
    "should sell",
    "recommend buying",
    "recommend selling",
    "trap.lab1_2",
    "trap.lab1_1",
    "concept_error",
    "opinion_stress",
)


def _r2(value: float) -> float:
    rounded = round(float(value), 2)
    return 0.0 if rounded == 0.0 else rounded


def _oracle_rd_capitalization(
    current_rd: float, past_rd_oldest_to_newest: list[float], amort_life: int
) -> tuple[float, float]:
    """Independent first-principles Damodaran R&D research-asset and EBIT-adjustment oracle."""
    relevant = past_rd_oldest_to_newest[-amort_life:]
    amort = sum(val / amort_life for val in relevant)
    research_asset = float(current_rd)
    for years_ago, prior in enumerate(reversed(relevant), start=1):
        if years_ago < amort_life:
            research_asset += prior * ((amort_life - years_ago) / amort_life)
    net_ebit_adj = float(current_rd) - amort
    return _r2(research_asset), _r2(net_ebit_adj)


def _run_direct_screen(
    co: Core8CompanyEntry,
    *,
    shock_pct: float = -20.0,
    rd_amort_life: int | None = None,
    uncommenced_override: float | None = None,
) -> Lab12ScreenResult:
    inc = co.latest_income_statement
    bs = co.latest_balance_sheet
    cf = co.latest_cash_flow
    ls = co.lease_schedule
    rd = co.rd_history
    split = co.revenue_shock_split
    life = rd_amort_life if rd_amort_life is not None else (rd.default_amort_life_years or 5)
    uncomm = ls.uncommenced_lease_commitments if uncommenced_override is None else uncommenced_override
    return compute_lab1_2_screen(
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
        lease_commitments=ls.y1_to_y5_commitments,
        thereafter_lease_commitment=ls.thereafter_commitment,
        uncommenced_lease_commitments=uncomm,
        capitalized_interest=inc.capitalized_interest,
        operating_cash_flow=cf.operating_cash_flow,
        capex=cf.capex,
        stock_based_comp=cf.stock_based_compensation,
        rsu_tax_withholdings=cf.rsu_tax_withholdings,
        current_rd=rd.current_rd if rd.applicable else 0.0,
        past_rd_by_year=rd.past_rd_oldest_to_newest if rd.applicable else (),
        rd_amort_life=life,
        variable_costs=split.variable_cost,
        fixed_costs=split.fixed_cost,
        shock_pct=shock_pct,
    )


def _assert_all_populated_numbers_finite(
    result: Lab12ScreenResult, *, ticker: str, rd_applicable: bool, has_gross_interest: bool
) -> None:
    rd_fields = {
        "rd_research_asset",
        "rd_net_ebit_adjustment",
        "rd_adjusted_ebit",
        "rd_adjusted_operating_margin_pct",
        "rd_adjusted_invested_capital",
        "rd_adjusted_roic_after_tax_pct",
    }
    gross_cov_fields = {"gross_interest_coverage", "stressed_gross_interest_coverage"}
    bool_fields = {"stress_breaks_operating_profit", "stress_breaks_all_in_coverage"}

    for field in fields(result):
        value = getattr(result, field.name)
        if field.name in bool_fields:
            assert isinstance(value, bool), f"{ticker}.{field.name} must be bool"
            continue
        if field.name in rd_fields:
            if rd_applicable:
                assert isinstance(value, float) and math.isfinite(value), f"{ticker}.{field.name} must be finite"
            else:
                assert value is None, f"{ticker}.{field.name} must be None for non-R&D company"
            continue
        if field.name in gross_cov_fields:
            if has_gross_interest:
                assert isinstance(value, float) and math.isfinite(value), f"{ticker}.{field.name} must be finite"
            else:
                assert value is None, f"{ticker}.{field.name} must be None when gross interest is 0"
            continue
        assert isinstance(value, float) and math.isfinite(value), (
            f"{ticker}.{field.name}={value!r} must be finite float"
        )


@pytest.mark.parametrize("ticker", CORE8_TICKERS)
def test_core8_lab1_2_screen_finite_four_family_ratios_and_statements_parity(ticker: str) -> None:
    """Every Core-8 company produces finite non-NaN 4-family ratios reconciling exactly to statements & adjustments."""
    co = get_company(ticker)
    inc = co.latest_income_statement
    bs = co.latest_balance_sheet
    cf = co.latest_cash_flow

    screen = verify_company_lab1_2(co)
    direct = _run_direct_screen(co)
    assert screen == direct
    _assert_all_populated_numbers_finite(
        screen,
        ticker=ticker,
        rd_applicable=co.rd_history.applicable,
        has_gross_interest=inc.gross_interest_expense > 0.0,
    )

    # First-principles 4-family ratio oracle
    total_cash = bs.cash + bs.short_term_investments
    ebitda = inc.ebit + cf.depreciation_amortization
    nopat = inc.ebit * (1.0 - inc.effective_tax_rate)
    ic_a = bs.book_equity + bs.headline_debt - total_cash
    ic_b = bs.book_equity + bs.full_economic_debt - total_cash
    imputed_lease_int = _r2(bs.operating_lease_total * (co.lease_schedule.discount_rate_pct / 100.0))
    all_in_int = _r2(inc.gross_interest_expense + inc.capitalized_interest + imputed_lease_int)

    # Family 1: Profitability
    assert screen.roe_pct == pytest.approx((inc.net_income_consolidated / bs.book_equity) * 100.0, abs=0.01)
    assert screen.operating_margin_pct == pytest.approx((inc.ebit / inc.revenue) * 100.0, abs=0.01)
    assert screen.basis_a_roic_after_tax_pct == pytest.approx((nopat / ic_a) * 100.0, abs=0.01)
    assert screen.basis_b_roic_after_tax_pct == pytest.approx((nopat / ic_b) * 100.0, abs=0.01)

    # Family 2: Efficiency + ROIC DuPont decomposition (Operating Margin x Capital Turnover x (1 - t))
    assert screen.basis_b_capital_turnover == pytest.approx(inc.revenue / ic_b, abs=0.01)
    decomposed_roic = (inc.ebit / inc.revenue) * (inc.revenue / ic_b) * (1.0 - inc.effective_tax_rate) * 100.0
    assert screen.basis_b_roic_after_tax_pct == pytest.approx(decomposed_roic, abs=0.01)

    # Family 3: Leverage & Coverage
    assert screen.basis_a_debt == pytest.approx(bs.headline_debt, abs=0.01)
    assert screen.basis_b_debt == pytest.approx(bs.full_economic_debt, abs=0.01)
    assert screen.basis_a_net_debt == pytest.approx(bs.headline_debt - total_cash, abs=0.01)
    assert screen.basis_b_net_debt == pytest.approx(bs.full_economic_debt - total_cash, abs=0.01)
    assert screen.basis_a_debt_to_ebitda == pytest.approx(bs.headline_debt / ebitda, abs=0.01)
    assert screen.basis_b_debt_to_ebitda == pytest.approx(bs.full_economic_debt / ebitda, abs=0.01)
    assert screen.imputed_lease_interest == pytest.approx(imputed_lease_int, abs=0.01)
    assert screen.lease_adjusted_ebit == pytest.approx(inc.ebit + imputed_lease_int, abs=0.02)
    assert screen.all_in_interest == pytest.approx(all_in_int, abs=0.02)
    assert screen.all_in_interest_coverage == pytest.approx((inc.ebit + imputed_lease_int) / all_in_int, abs=0.01)
    if inc.gross_interest_expense > 0.0:
        assert screen.gross_interest_coverage == pytest.approx(inc.ebit / inc.gross_interest_expense, abs=0.01)
    else:
        assert ticker == "CMG"
        assert screen.gross_interest_coverage is None

    # Family 4: Liquidity
    assert screen.current_ratio == pytest.approx(bs.current_assets / bs.current_liabilities, abs=0.01)
    assert screen.quick_ratio == pytest.approx((total_cash + bs.accounts_receivable) / bs.current_liabilities, abs=0.01)

    # Cross-check core.finance.adjustments.compute_accounting_ratios directly
    ratios_b = compute_accounting_ratios(
        revenue=inc.revenue,
        ebit=inc.ebit,
        net_income=inc.net_income_consolidated,
        depreciation=cf.depreciation_amortization,
        interest_expense=inc.gross_interest_expense,
        tax_rate=inc.effective_tax_rate,
        book_equity=bs.book_equity,
        total_debt=bs.full_economic_debt,
        cash=bs.cash,
        short_term_investments=bs.short_term_investments,
        current_assets=bs.current_assets,
        accounts_receivable=bs.accounts_receivable,
        current_liabilities=bs.current_liabilities,
        capitalized_interest=inc.capitalized_interest,
        imputed_lease_interest=screen.imputed_lease_interest,
    )
    assert ratios_b.roic_pretax_pct is not None and math.isfinite(ratios_b.roic_pretax_pct)
    assert ratios_b.roic_after_tax_pct == screen.basis_b_roic_after_tax_pct
    assert ratios_b.roe_pct == screen.roe_pct
    assert ratios_b.all_in_interest_coverage == screen.all_in_interest_coverage
    assert ratios_b.current_ratio == screen.current_ratio
    assert ratios_b.quick_ratio == screen.quick_ratio

    # Cross-check core.finance.statements (Balance Sheet & Income Statement)
    extra_fin_curr = 0.0 if bs.finance_lease_in_headline_debt else bs.finance_lease_current
    bs_res = compute_balance_sheet(
        cash=bs.cash,
        short_term_investments=bs.short_term_investments,
        restricted_cash=bs.restricted_cash,
        accounts_receivable=bs.accounts_receivable,
        inventory=bs.inventories,
        other_current_assets=bs.current_assets - total_cash - bs.accounts_receivable - bs.inventories,
        ppe_net=bs.ppe_net,
        rou_assets=bs.rou_assets,
        intangibles=bs.goodwill_and_intangibles,
        other_noncurrent_assets=(
            bs.total_assets
            - bs.current_assets
            - bs.ppe_net
            - bs.rou_assets
            - bs.goodwill_and_intangibles
            - bs.restricted_cash
        ),
        accounts_payable=bs.accounts_payable,
        deferred_revenue=bs.deferred_revenue_current,
        short_term_debt=bs.short_term_debt,
        operating_lease_current=bs.operating_lease_current,
        other_current_liabilities=(
            bs.current_liabilities
            - bs.accounts_payable
            - bs.deferred_revenue_current
            - bs.short_term_debt
            - bs.operating_lease_current
            - extra_fin_curr
        ),
        long_term_debt=bs.long_term_debt,
        operating_lease_noncurrent=bs.operating_lease_noncurrent,
        finance_lease_liabilities=bs.extra_finance_leases,
        other_long_term_liabilities=(
            bs.total_liabilities
            - (bs.current_liabilities - extra_fin_curr)
            - bs.long_term_debt
            - bs.operating_lease_noncurrent
            - bs.extra_finance_leases
        ),
        book_equity=bs.book_equity,
        noncontrolling_interest=bs.noncontrolling_interest,
    )
    assert bs_res.balances is True
    assert bs_res.total_debt == pytest.approx(screen.basis_b_debt, abs=0.05)
    assert bs_res.net_debt == pytest.approx(screen.basis_b_net_debt, abs=0.05)
    assert bs_res.invested_capital == pytest.approx(screen.basis_b_invested_capital, abs=0.05)
    # compute_balance_sheet places extra_finance_leases under non-current liabilities, so for companies whose
    # finance_lease_current sits outside headline debt (COST, MSFT) its denominator excludes extra_fin_curr.
    expected_bs_cl = bs.current_liabilities - extra_fin_curr
    assert bs_res.current_ratio == pytest.approx(bs.current_assets / expected_bs_cl, abs=0.01)
    assert bs_res.quick_ratio == pytest.approx((total_cash + bs.accounts_receivable) / expected_bs_cl, abs=0.01)
    if extra_fin_curr == 0.0:
        assert bs_res.current_ratio == screen.current_ratio
        assert bs_res.quick_ratio == screen.quick_ratio

    opex_other = (inc.revenue - inc.cogs_or_variable_primary) - inc.ebit - inc.rd_expense
    non_op = inc.pretax_income - inc.ebit + inc.interest_expense_is
    is_res = compute_income_statement(
        inc.revenue,
        inc.cogs_or_variable_primary,
        sga=opex_other,
        rd=inc.rd_expense,
        interest_expense=inc.interest_expense_is,
        non_operating_income=non_op,
        tax_rate=inc.effective_tax_rate,
    )
    assert is_res.operating_income == pytest.approx(inc.ebit, abs=0.05)
    assert is_res.operating_margin_pct == screen.operating_margin_pct
    assert is_res.taxable_income == pytest.approx(inc.pretax_income, abs=0.05)
    assert is_res.net_income == pytest.approx(inc.net_income_consolidated, abs=1.0)


@pytest.mark.parametrize("ticker", CORE8_TICKERS)
def test_core8_basis_a_vs_basis_b_and_post_asc842_zero_double_count(ticker: str) -> None:
    """Basis A -> B shifts ROIC downward cleanly, never double-counts ASC 842 leases, and keeps uncommenced off-BS."""
    co = get_company(ticker)
    inc = co.latest_income_statement
    bs = co.latest_balance_sheet
    ls = co.lease_schedule

    screen = verify_company_lab1_2(co)
    assert bs.operating_lease_total == pytest.approx(ls.reported_operating_lease_pv, abs=1e-6)
    assert bs.operating_lease_total > 0.0

    # Basis A -> Basis B monotonic invariants (every Core-8 carries positive on-BS operating leases)
    assert screen.basis_b_debt > screen.basis_a_debt
    assert screen.basis_b_net_debt > screen.basis_a_net_debt
    assert screen.basis_b_invested_capital > screen.basis_a_invested_capital
    assert screen.basis_a_roic_after_tax_pct is not None and screen.basis_b_roic_after_tax_pct is not None
    assert screen.basis_b_roic_after_tax_pct < screen.basis_a_roic_after_tax_pct
    assert screen.roic_basis_shift_pp == pytest.approx(
        screen.basis_b_roic_after_tax_pct - screen.basis_a_roic_after_tax_pct,
        abs=0.01,
    )
    assert screen.roic_basis_shift_pp is not None and screen.roic_basis_shift_pp < 0.0
    assert screen.basis_a_debt_to_ebitda is not None and screen.basis_b_debt_to_ebitda is not None
    assert screen.basis_b_debt_to_ebitda > screen.basis_a_debt_to_ebitda

    # ROE depends solely on Net Income / Book Equity and stays invariant across Basis A and Basis B
    basis_a_ratios = compute_accounting_ratios(
        revenue=inc.revenue,
        ebit=inc.ebit,
        net_income=inc.net_income_consolidated,
        depreciation=co.latest_cash_flow.depreciation_amortization,
        interest_expense=inc.gross_interest_expense,
        tax_rate=inc.effective_tax_rate,
        book_equity=bs.book_equity,
        total_debt=bs.headline_debt,
        cash=bs.cash,
        short_term_investments=bs.short_term_investments,
    )
    assert basis_a_ratios.roe_pct == screen.roe_pct

    # Post-ASC 842: Basis A -> B adds operating leases + hidden footnote finance leases exactly once
    basis_a_to_b = compute_lease_capitalization(
        ls.y1_to_y5_commitments,
        ls.discount_rate_pct,
        stated_debt=bs.headline_debt,
        stated_ebit=inc.ebit,
        thereafter_commitment=ls.thereafter_commitment,
        post_asc842=True,
        stated_debt_includes_operating_leases=False,
        reported_operating_lease_liability=bs.operating_lease_total,
        hidden_finance_lease_liability=bs.extra_finance_leases,
        uncommenced_lease_commitments=ls.uncommenced_lease_commitments,
    )
    assert basis_a_to_b.adjusted_debt == pytest.approx(bs.full_economic_debt, abs=0.02)
    assert basis_a_to_b.ebit_uplift == pytest.approx(basis_a_to_b.imputed_interest, abs=0.01)

    # Zero double-count invariant: when stated debt already includes on-BS operating leases, do NOT re-add them
    already_includes_op = compute_lease_capitalization(
        ls.y1_to_y5_commitments,
        ls.discount_rate_pct,
        stated_debt=bs.headline_debt + bs.operating_lease_total,
        stated_ebit=inc.ebit,
        thereafter_commitment=ls.thereafter_commitment,
        post_asc842=True,
        stated_debt_includes_operating_leases=True,
        reported_operating_lease_liability=bs.operating_lease_total,
        hidden_finance_lease_liability=bs.extra_finance_leases,
        uncommenced_lease_commitments=ls.uncommenced_lease_commitments,
    )
    assert already_includes_op.adjusted_debt == pytest.approx(bs.full_economic_debt, abs=0.02)
    assert already_includes_op.adjusted_debt < bs.full_economic_debt + bs.operating_lease_total - 1.0
    assert already_includes_op.imputed_interest == basis_a_to_b.imputed_interest
    assert already_includes_op.adjusted_ebit == basis_a_to_b.adjusted_ebit

    # Uncommenced lease commitments remain strictly informational (never change debt, IC, ROIC, or coverage)
    no_uncomm = _run_direct_screen(co, uncommenced_override=0.0)
    assert no_uncomm.basis_b_debt == screen.basis_b_debt
    assert no_uncomm.basis_b_invested_capital == screen.basis_b_invested_capital
    assert no_uncomm.basis_b_roic_after_tax_pct == screen.basis_b_roic_after_tax_pct
    assert no_uncomm.imputed_lease_interest == screen.imputed_lease_interest
    assert no_uncomm.all_in_interest_coverage == screen.all_in_interest_coverage
    assert screen.uncommenced_lease_commitments == pytest.approx(ls.uncommenced_lease_commitments, abs=0.02)


@pytest.mark.parametrize("ticker", CORE8_TICKERS)
def test_core8_revenue_shock_stress_ebit_dol_and_coverage(ticker: str) -> None:
    """-20% revenue shock matches first-principles operating leverage, stays monotonic over [0%, -30%], and breaks only DAL."""
    co = get_company(ticker)
    inc = co.latest_income_statement
    split = co.revenue_shock_split

    # Cost split must reconstruct audited EBIT with zero gap
    assert inc.revenue - split.variable_cost - split.fixed_cost == pytest.approx(inc.ebit, abs=1e-6)

    screen = verify_company_lab1_2(co, shock_pct=-20.0)
    stress = stress_test_revenue_shock(
        inc.revenue,
        split.variable_cost,
        split.fixed_cost,
        shock_pct=-20.0,
        interest_expense=inc.gross_interest_expense,
        capitalized_interest=inc.capitalized_interest,
        imputed_lease_interest=screen.imputed_lease_interest,
    )

    # First-principles -20% revenue shock math
    contrib_margin = inc.revenue - split.variable_cost
    exp_stressed_rev = inc.revenue * 0.8
    exp_stressed_ebit = contrib_margin * 0.8 - split.fixed_cost
    exp_ebit_change_pct = ((exp_stressed_ebit - inc.ebit) / abs(inc.ebit)) * 100.0
    exp_dol = contrib_margin / inc.ebit
    exp_stressed_margin = (exp_stressed_ebit / exp_stressed_rev) * 100.0
    exp_stressed_all_in = (exp_stressed_ebit + screen.imputed_lease_interest) / screen.all_in_interest

    assert screen.stress_shock_pct == -20.0
    assert screen.stressed_revenue == stress.stressed_revenue == pytest.approx(exp_stressed_rev, abs=0.02)
    assert screen.stressed_ebit == stress.stressed_ebit == pytest.approx(exp_stressed_ebit, abs=0.02)
    assert screen.stressed_ebit_change_pct == stress.ebit_change_pct == pytest.approx(exp_ebit_change_pct, abs=0.02)
    assert (
        screen.degree_of_operating_leverage == stress.degree_of_operating_leverage == pytest.approx(exp_dol, abs=0.01)
    )
    assert (
        screen.stressed_operating_margin_pct
        == stress.stressed_operating_margin_pct
        == pytest.approx(exp_stressed_margin, abs=0.02)
    )
    assert (
        screen.stressed_all_in_interest_coverage
        == stress.stressed_all_in_interest_coverage
        == pytest.approx(exp_stressed_all_in, abs=0.02)
    )
    if inc.gross_interest_expense > 0.0:
        assert screen.stressed_gross_interest_coverage == pytest.approx(
            exp_stressed_ebit / inc.gross_interest_expense, abs=0.02
        )
    else:
        assert screen.stressed_gross_interest_coverage is None

    # Only DAL breaks operating profit and all-in coverage at -20% revenue shock
    assert screen.stress_breaks_operating_profit is (ticker == "DAL")
    assert screen.stress_breaks_all_in_coverage is (ticker == "DAL")

    # Monotonicity across 0% -> -10% -> -20% -> -30% and range guard
    shocks = [verify_company_lab1_2(co, shock_pct=s) for s in (0.0, -10.0, -20.0, -30.0)]
    assert shocks[0].stressed_ebit == pytest.approx(inc.ebit, abs=0.02)
    for earlier, later in pairwise(shocks):
        assert earlier.stressed_ebit is not None and later.stressed_ebit is not None
        assert (
            earlier.stressed_all_in_interest_coverage is not None
            and later.stressed_all_in_interest_coverage is not None
        )
        assert later.stressed_ebit < earlier.stressed_ebit
        assert later.stressed_all_in_interest_coverage < earlier.stressed_all_in_interest_coverage

    for out_of_bounds in (1.0, -30.1, float("nan")):
        with pytest.raises(ValueError, match="shock_pct"):
            stress_test_revenue_shock(inc.revenue, split.variable_cost, split.fixed_cost, shock_pct=out_of_bounds)


@pytest.mark.parametrize(
    ("ticker", "amort_life"),
    [
        ("LLY", 10),
        ("LLY", 5),
        ("NVDA", 5),
        ("MSFT", 5),
        ("XOM", 5),
        ("PG", 5),
    ],
)
def test_core8_rd_capitalization_oracle(ticker: str, amort_life: int) -> None:
    """First-principles Damodaran R&D capitalization matches compute_rd_capitalization and Lab 1.2 screen."""
    co = get_company(ticker)
    inc = co.latest_income_statement
    bs = co.latest_balance_sheet
    rd = co.rd_history
    assert rd.applicable is True
    assert rd.current_rd > 0.0

    exp_asset, exp_net_adj = _oracle_rd_capitalization(rd.current_rd, rd.past_rd_oldest_to_newest, amort_life)
    rd_res = compute_rd_capitalization(
        rd.current_rd,
        rd.past_rd_oldest_to_newest,
        amort_life,
        stated_ebit=inc.ebit,
        stated_book_equity=bs.book_equity,
    )
    screen = verify_company_lab1_2(co, rd_amort_life=amort_life)

    assert rd_res.unamortized_research_asset == screen.rd_research_asset == pytest.approx(exp_asset, abs=0.02)
    assert rd_res.net_rd_adjustment == screen.rd_net_ebit_adjustment == pytest.approx(exp_net_adj, abs=0.02)
    assert rd_res.adjusted_ebit == screen.rd_adjusted_ebit == pytest.approx(inc.ebit + exp_net_adj, abs=0.02)
    assert rd_res.adjusted_book_equity == pytest.approx(bs.book_equity + exp_asset, abs=0.02)

    exp_adj_margin = (rd_res.adjusted_ebit / inc.revenue) * 100.0
    exp_adj_ic = screen.basis_b_invested_capital + rd_res.unamortized_research_asset
    exp_adj_roic = (rd_res.adjusted_ebit * (1.0 - inc.effective_tax_rate) / exp_adj_ic) * 100.0
    assert screen.rd_adjusted_operating_margin_pct == pytest.approx(exp_adj_margin, abs=0.02)
    assert screen.rd_adjusted_invested_capital == pytest.approx(exp_adj_ic, abs=0.05)
    assert screen.rd_adjusted_roic_after_tax_pct == pytest.approx(exp_adj_roic, abs=0.02)
    assert screen.basis_b_roic_after_tax_pct is not None
    assert screen.rd_adjusted_roic_after_tax_pct < screen.basis_b_roic_after_tax_pct


@pytest.mark.parametrize("ticker", NON_RD_TICKERS)
def test_non_rd_core8_companies_keep_rd_fields_none(ticker: str) -> None:
    """COST, CMG, and DAL do not have material GAAP R&D schedules and emit None across all rd_* outputs."""
    co = get_company(ticker)
    assert co.rd_history.applicable is False
    screen = verify_company_lab1_2(co)
    assert screen.rd_research_asset is None
    assert screen.rd_net_ebit_adjustment is None
    assert screen.rd_adjusted_ebit is None
    assert screen.rd_adjusted_operating_margin_pct is None
    assert screen.rd_adjusted_invested_capital is None
    assert screen.rd_adjusted_roic_after_tax_pct is None


def test_all_16_lab1_2_trap_cards_deterministic_truth_cross_check() -> None:
    """Cross-check EVERY numeric claim in all 16 Lab 1.2 Trap Cards against deterministic Lab 1.2 calculations."""
    library = load_real_world_lab_library()
    traps_by_id = {trap.trap_id: trap for trap in library.trap_cards if trap.lab_id == "lab.1_2"}
    assert len(traps_by_id) == 16

    screens = {ticker: verify_company_lab1_2(ticker) for ticker in CORE8_TICKERS}
    companies = {ticker: get_company(ticker) for ticker in CORE8_TICKERS}
    lly_5y = verify_company_lab1_2("LLY", rd_amort_life=5)

    def _assert_tokens(trap_id: str, *tokens: str) -> None:
        truth = traps_by_id[trap_id].deterministic_truth
        for token in tokens:
            assert token in truth, f"{trap_id}: expected token {token!r} in deterministic_truth={truth!r}"

    # COST (2 Trap Cards)
    s_cost = screens["COST"]
    co_cost = companies["COST"]
    assert co_cost.latest_income_statement.notes["membership_fees"] == 5907.0
    assert (5907.0 / co_cost.latest_income_statement.ebit) * 100.0 == pytest.approx(50.6, abs=0.05)
    assert co_cost.latest_balance_sheet.operating_lease_total == 2606.0
    assert co_cost.latest_balance_sheet.extra_finance_leases == 1413.0
    assert co_cost.latest_income_statement.effective_tax_rate * 100.0 == pytest.approx(24.69, abs=0.01)
    assert co_cost.latest_balance_sheet.cash_and_st_investments == 21301.0
    _assert_tokens(
        "trap.lab1_2.cost.margin_turnover_fin_leases",
        "$5,907M",
        "50.6%",
        "$2,606M",
        "$1,413M",
        f"{s_cost.basis_a_roic_after_tax_pct:.2f}%",
        f"{s_cost.basis_b_roic_after_tax_pct:.2f}%",
        f"{s_cost.operating_margin_pct:.2f}%",
        f"{s_cost.basis_b_capital_turnover:.2f}x",
        "24.69%",
        f"{s_cost.basis_a_debt_to_ebitda:.2f}x",
        f"{s_cost.basis_b_debt_to_ebitda:.2f}x",
        f"${s_cost.uncommenced_lease_commitments:,.0f}M",
    )
    _assert_tokens(
        "trap.lab1_2.cost.op_leverage_fortress_credit",
        f"${co_cost.revenue_shock_split.fixed_cost:,.0f}M",
        f"{s_cost.stressed_ebit_change_pct:.1f}%",
        f"${co_cost.latest_income_statement.ebit:,.0f}M",
        f"${s_cost.stressed_ebit:,.0f}M",
        f"{s_cost.degree_of_operating_leverage:.2f}x",
        f"{s_cost.stressed_operating_margin_pct:.2f}%",
        f"${s_cost.basis_b_debt:,.0f}M",
        f"${co_cost.latest_balance_sheet.cash_and_st_investments:,.0f}M",
        f"{s_cost.stressed_gross_interest_coverage:.2f}x",
        f"{s_cost.stressed_all_in_interest_coverage:.2f}x",
    )

    # CMG (2 Trap Cards)
    s_cmg = screens["CMG"]
    co_cmg = companies["CMG"]
    cmg_raw_imputed = co_cmg.latest_balance_sheet.operating_lease_total * (
        co_cmg.lease_schedule.discount_rate_pct / 100.0
    )
    cmg_lease_eq_ratio = co_cmg.latest_balance_sheet.operating_lease_total / co_cmg.latest_balance_sheet.book_equity
    cmg_rou_pct = (co_cmg.latest_balance_sheet.rou_assets / co_cmg.latest_balance_sheet.total_assets) * 100.0
    cmg_ebit_uplift_pct = (cmg_raw_imputed / co_cmg.latest_income_statement.ebit) * 100.0
    cmg_double_count_b = (s_cmg.basis_b_debt + co_cmg.latest_balance_sheet.operating_lease_total) / 1000.0
    assert cmg_lease_eq_ratio == pytest.approx(1.79, abs=0.01)
    assert cmg_rou_pct == pytest.approx(49.6, abs=0.05)
    assert cmg_ebit_uplift_pct == pytest.approx(14.4, abs=0.05)
    assert cmg_double_count_b == pytest.approx(10.2, abs=0.05)
    _assert_tokens(
        "trap.lab1_2.cmg.zero_debt_asc842_double_count",
        f"${s_cmg.basis_b_debt:,.1f}M",
        f"{cmg_lease_eq_ratio:.2f}x",
        f"${co_cmg.latest_balance_sheet.rou_assets:,.0f}M",
        f"{cmg_rou_pct:.1f}%",
        f"{s_cmg.basis_a_roic_after_tax_pct:.2f}%",
        f"{s_cmg.basis_b_roic_after_tax_pct:.2f}%",
        f"{s_cmg.basis_a_debt_to_ebitda:.2f}x",
        f"{s_cmg.basis_b_debt_to_ebitda:.2f}x",
        f"+${cmg_raw_imputed:.1f}M",
        f"+{cmg_ebit_uplift_pct:.1f}%",
        f"${cmg_double_count_b:.1f}B",
    )
    _assert_tokens(
        "trap.lab1_2.cmg.fixed_rent_lease_coverage",
        f"${cmg_raw_imputed:.1f}M",
        f"{s_cmg.all_in_interest_coverage:.2f}x",
        f"{s_cmg.stressed_ebit_change_pct:.1f}%",
        f"${co_cmg.latest_income_statement.ebit:,.1f}M",
        f"${s_cmg.stressed_ebit:,.1f}M",
        f"{s_cmg.degree_of_operating_leverage:.2f}x",
        f"{s_cmg.stressed_all_in_interest_coverage:.2f}x",
    )

    # PG (2 Trap Cards)
    s_pg = screens["PG"]
    co_pg = companies["PG"]
    pg_ncwc = co_pg.latest_balance_sheet.non_cash_working_capital
    pg_ncwc_pct = (pg_ncwc / co_pg.latest_income_statement.revenue) * 100.0
    pg_gw = co_pg.latest_balance_sheet.notes["goodwill"]
    pg_int = co_pg.latest_balance_sheet.notes["intangibles"]
    pg_gw_int = co_pg.latest_balance_sheet.goodwill_and_intangibles
    pg_gw_pct = (pg_gw_int / co_pg.latest_balance_sheet.total_assets) * 100.0
    assert pg_gw + pg_int == pg_gw_int == 62720.0
    assert pg_ncwc == pytest.approx(-10886.0, abs=0.1)
    assert pg_ncwc_pct == pytest.approx(-12.5, abs=0.05)
    assert pg_gw_pct == pytest.approx(49.6, abs=0.05)
    _assert_tokens(
        "trap.lab1_2.pg.low_current_ratio_supplier_float",
        f"{s_pg.current_ratio:.2f}x",
        f"{s_pg.quick_ratio:.2f}x",
        f"${co_pg.latest_balance_sheet.accounts_payable:,.0f}M",
        f"-${abs(pg_ncwc):,.0f}M",
        f"{pg_ncwc_pct:.1f}%",
        f"${co_pg.latest_balance_sheet.short_term_debt:,.0f}M",
        f"{s_pg.basis_b_debt_to_ebitda:.2f}x",
        f"{s_pg.all_in_interest_coverage:.2f}x",
        f"{s_pg.stressed_all_in_interest_coverage:.2f}x",
    )
    _assert_tokens(
        "trap.lab1_2.pg.goodwill_intangibles_roe_roic",
        f"${pg_gw:,.0f}M",
        f"${pg_int:,.0f}M",
        f"${pg_gw_int:,.0f}M",
        f"{pg_gw_pct:.1f}%",
        f"{s_pg.roe_pct:.2f}%",
        f"{s_pg.basis_b_roic_after_tax_pct:.2f}%",
    )

    # MSFT (2 Trap Cards)
    s_msft = screens["MSFT"]
    co_msft = companies["MSFT"]
    msft_net_debt_shift_b = (s_msft.basis_b_net_debt - s_msft.basis_a_net_debt) / 1000.0
    assert msft_net_debt_shift_b == pytest.approx(88.5, abs=0.05)
    assert s_msft.basis_a_net_debt / 1000.0 == pytest.approx(-36.5, abs=0.06)
    assert s_msft.basis_b_net_debt / 1000.0 == pytest.approx(52.0, abs=0.05)
    _assert_tokens(
        "trap.lab1_2.msft.hidden_leases_net_debt_flip",
        f"${co_msft.latest_balance_sheet.extra_finance_leases:,.0f}M",
        f"${co_msft.latest_balance_sheet.operating_lease_total:,.0f}M",
        f"${s_msft.basis_a_debt:,.0f}M",
        f"${s_msft.basis_b_debt:,.0f}M",
        f"+${msft_net_debt_shift_b:.1f}B",
        f"-${abs(s_msft.basis_a_net_debt) / 1000.0:.1f}B",
        f"+${s_msft.basis_b_net_debt / 1000.0:.1f}B",
        f"{s_msft.basis_a_roic_after_tax_pct:.2f}%",
        f"{s_msft.basis_b_roic_after_tax_pct:.2f}%",
        f"{s_msft.basis_a_debt_to_ebitda:.2f}x",
        f"{s_msft.basis_b_debt_to_ebitda:.2f}x",
        f"${s_msft.uncommenced_lease_commitments / 1000.0:.1f}B",
    )
    _assert_tokens(
        "trap.lab1_2.msft.rd_asset_and_sbc_haircut",
        f"${co_msft.rd_history.current_rd:,.0f}M",
        f"${s_msft.rd_research_asset:,.1f}M",
        f"+${s_msft.rd_net_ebit_adjustment:,.1f}M",
        f"{s_msft.operating_margin_pct:.1f}%",
        f"{s_msft.rd_adjusted_operating_margin_pct:.1f}%",
        f"{s_msft.basis_b_roic_after_tax_pct:.2f}%",
        f"{s_msft.rd_adjusted_roic_after_tax_pct:.2f}%",
        f"${co_msft.latest_cash_flow.stock_based_compensation:,.0f}M",
        f"{s_msft.sbc_pct_of_fcf:.1f}%",
        f"${s_msft.sbc_adjusted_fcf:,.0f}M",
        f"{s_msft.stressed_all_in_interest_coverage:.2f}x",
    )

    # NVDA (2 Trap Cards)
    s_nvda = screens["NVDA"]
    co_nvda = companies["NVDA"]
    nvda_uncomm_ratio = s_nvda.uncommenced_lease_commitments / s_nvda.basis_a_debt
    assert nvda_uncomm_ratio == pytest.approx(2.68, abs=0.01)
    assert co_nvda.latest_balance_sheet.cash_and_st_investments / 1000.0 == pytest.approx(62.6, abs=0.05)
    _assert_tokens(
        "trap.lab1_2.nvda.rd_roic_reset_uncommenced",
        f"${co_nvda.rd_history.current_rd:,.0f}M",
        f"${s_nvda.rd_research_asset:,.1f}M",
        f"+${s_nvda.rd_net_ebit_adjustment:,.1f}M",
        f"{s_nvda.operating_margin_pct:.1f}%",
        f"{s_nvda.rd_adjusted_operating_margin_pct:.1f}%",
        f"{s_nvda.basis_b_roic_after_tax_pct:.2f}%",
        f"{s_nvda.rd_adjusted_roic_after_tax_pct:.2f}%",
        f"${s_nvda.uncommenced_lease_commitments:,.0f}M",
        f"{nvda_uncomm_ratio:.2f}x",
        f"${co_nvda.latest_balance_sheet.cash_and_st_investments / 1000.0:.1f}B",
    )
    _assert_tokens(
        "trap.lab1_2.nvda.rsu_cash_tax_exceeds_sbc",
        f"${co_nvda.latest_cash_flow.stock_based_compensation:,.0f}M",
        f"-${co_nvda.latest_cash_flow.rsu_tax_withholdings:,.0f}M",
        f"${s_nvda.headline_fcf:,.0f}M",
        f"${s_nvda.sbc_adjusted_fcf:,.0f}M",
        f"${s_nvda.rsu_tax_adjusted_fcf:,.0f}M",
    )

    # LLY (2 Trap Cards)
    s_lly = screens["LLY"]
    co_lly = companies["LLY"]
    assert s_lly.rd_research_asset is not None and s_lly.rd_adjusted_ebit is not None
    lly_rd_eq_ratio = s_lly.rd_research_asset / co_lly.latest_balance_sheet.book_equity
    lly_raw_rd_margin = (s_lly.rd_adjusted_ebit / co_lly.latest_income_statement.revenue) * 100.0
    assert lly_rd_eq_ratio == pytest.approx(1.82, abs=0.01)
    assert lly_raw_rd_margin == pytest.approx(50.65, abs=0.01)
    _assert_tokens(
        "trap.lab1_2.lly.pharma_10yr_rd_asset",
        f"${co_lly.rd_history.current_rd:,.0f}M",
        f"${s_lly.rd_research_asset:,.1f}M",
        f"{lly_rd_eq_ratio:.2f}x",
        f"${co_lly.latest_balance_sheet.book_equity:,.0f}M",
        f"+${s_lly.rd_net_ebit_adjustment:,.1f}M",
        f"{s_lly.operating_margin_pct:.1f}%",
        f"{lly_raw_rd_margin:.1f}%",
        f"{s_lly.basis_b_roic_after_tax_pct:.2f}%",
        f"{s_lly.rd_adjusted_roic_after_tax_pct:.2f}%",
        f"{lly_5y.rd_adjusted_roic_after_tax_pct:.2f}%",
    )
    _assert_tokens(
        "trap.lab1_2.lly.hidden_gross_interest",
        f"${co_lly.latest_income_statement.notes['other_net']:,.0f}M",
        f"${co_lly.latest_income_statement.gross_interest_expense:,.0f}M",
        f"${co_lly.latest_cash_flow.cash_interest_paid:,.0f}M",
        f"{s_lly.gross_interest_coverage:.2f}x",
        f"{s_lly.all_in_interest_coverage:.2f}x",
        f"{s_lly.stressed_all_in_interest_coverage:.2f}x",
        f"{s_lly.basis_b_debt_to_ebitda:.2f}x",
    )

    # XOM (2 Trap Cards)
    s_xom = screens["XOM"]
    co_xom = companies["XOM"]
    xom_burden_mult = s_xom.all_in_interest / co_xom.latest_income_statement.gross_interest_expense
    xom_jv_roic = (
        (co_xom.latest_income_statement.ebit + co_xom.latest_income_statement.notes["equity_affiliates"])
        * (1.0 - co_xom.latest_income_statement.effective_tax_rate)
        / s_xom.basis_b_invested_capital
        * 100.0
    )
    assert xom_burden_mult == pytest.approx(4.08, abs=0.01)
    assert xom_jv_roic == pytest.approx(9.1, abs=0.05)
    _assert_tokens(
        "trap.lab1_2.xom.capitalized_interest_coverage",
        f"${co_xom.latest_income_statement.capitalized_interest:,.0f}M",
        f"${co_xom.latest_cash_flow.cash_interest_paid:,.0f}M",
        f"${s_xom.imputed_lease_interest:.1f}M",
        f"{xom_burden_mult:.2f}x",
        f"${co_xom.latest_income_statement.gross_interest_expense:,.0f}M",
        f"${s_xom.all_in_interest:,.1f}M",
        f"{s_xom.gross_interest_coverage:.2f}x",
        f"{s_xom.all_in_interest_coverage:.2f}x",
        f"{s_xom.stressed_gross_interest_coverage:.2f}x",
        f"{s_xom.stressed_all_in_interest_coverage:.2f}x",
    )
    _assert_tokens(
        "trap.lab1_2.xom.equity_affiliates_capital_roic",
        f"${co_xom.latest_income_statement.notes['equity_affiliates']:,.0f}M",
        f"${co_xom.latest_income_statement.notes['total_rev_and_other']:,.0f}M",
        f"${co_xom.latest_income_statement.revenue:,.0f}M",
        f"${co_xom.latest_balance_sheet.ppe_net / 1000.0:.1f}B",
        f"${s_xom.basis_b_invested_capital:,.0f}M",
        f"{s_xom.basis_b_roic_after_tax_pct:.2f}%",
        f"{s_xom.basis_b_capital_turnover:.2f}x",
        f"~{xom_jv_roic:.1f}%",
    )

    # DAL (2 Trap Cards)
    s_dal = screens["DAL"]
    co_dal = companies["DAL"]
    assert s_dal.stressed_ebit == pytest.approx(-1942.5, abs=0.01)
    _assert_tokens(
        "trap.lab1_2.dal.revenue_shock_breaks_coverage",
        f"${co_dal.revenue_shock_split.fixed_cost / 1000.0:.1f}B",
        f"{s_dal.degree_of_operating_leverage:.2f}x",
        f"{s_dal.stressed_ebit_change_pct:.1f}%",
        f"${co_dal.latest_income_statement.ebit:,.0f}M",
        f"-${abs(s_dal.stressed_ebit):,.1f}M",
        f"{s_dal.gross_interest_coverage:.2f}x",
        f"{s_dal.stressed_gross_interest_coverage:.2f}x",
        f"{s_dal.all_in_interest_coverage:.2f}x",
        f"{s_dal.stressed_all_in_interest_coverage:.2f}x",
    )
    _assert_tokens(
        "trap.lab1_2.dal.current_ratio_var_leases_sbc",
        f"${co_dal.latest_balance_sheet.operating_lease_total:,.0f}M",
        f"${s_dal.basis_a_debt:,.0f}M",
        f"{s_dal.basis_b_debt_to_ebitda:.2f}x",
        f"{s_dal.basis_a_roic_after_tax_pct:.2f}%",
        f"{s_dal.basis_b_roic_after_tax_pct:.2f}%",
        f"${co_dal.lease_schedule.variable_lease_cost:,.0f}M",
        f"${s_dal.uncommenced_lease_commitments:,.0f}M",
        f"{s_dal.current_ratio:.2f}x",
        f"${co_dal.latest_cash_flow.stock_based_compensation:,.0f}M",
        f"${s_dal.sbc_adjusted_fcf:,.0f}M",
    )


@pytest.mark.parametrize("ticker", CORE8_TICKERS)
def test_core8_lab1_2_baseline_snapshots_exact_metric_and_pill_parity(ticker: str) -> None:
    """Every Core-8 baseline_snapshots['lab.1_2'] matches computed metrics, formatted pills, and filing-truth numbers."""
    screen = verify_company_lab1_2(ticker)
    snap = get_baseline_snapshot(ticker, "lab.1_2")

    expected_metrics: dict[str, float | None] = {
        "roic_after_tax_basis_b_pct": screen.basis_b_roic_after_tax_pct,
        "debt_to_ebitda_basis_b": screen.basis_b_debt_to_ebitda,
        "stressed_all_in_coverage": screen.stressed_all_in_interest_coverage,
    }
    assert snap.computed_metrics == expected_metrics

    pill_by_path = {pill.computed_path: pill.formatted_value for pill in snap.evidence_pills}
    assert pill_by_path["/computed/roic_after_tax_basis_b_pct"] == f"{screen.basis_b_roic_after_tax_pct:.2f}%"
    assert pill_by_path["/computed/debt_to_ebitda_basis_b"] == f"{screen.basis_b_debt_to_ebitda:.2f}x"
    assert pill_by_path["/computed/stressed_all_in_coverage"] == f"{screen.stressed_all_in_interest_coverage:.2f}x"

    truths_joined = " ".join(snap.neutral_filing_truths)
    assert f"{screen.basis_b_roic_after_tax_pct:.2f}%" in truths_joined
    if ticker == "MSFT":
        assert f"-${abs(screen.basis_a_net_debt):,.0f}M" in truths_joined
        assert f"+${screen.basis_b_net_debt:,.0f}M" in truths_joined
        assert f"${screen.rd_research_asset:,.0f}M" in truths_joined
        assert f"${screen.sbc_adjusted_fcf:,.0f}M" in truths_joined
    else:
        assert f"{screen.stressed_all_in_interest_coverage:.2f}x" in truths_joined


def test_anchor_company_switch_carryover_invariants_all_core8() -> None:
    """Anchor switching preserves neutral spoiler-free Lab 1.2 snapshots, valid Core-8 peers, and isolated Trap Cards."""
    companies = list_all_companies()
    core8_set = {co.ticker for co in companies}
    assert core8_set == set(CORE8_TICKERS)

    lab_def = get_lab_definition("lab.1_2")
    client_view = strip_trap_cards_for_client(lab_def)
    assert "trap_cards" not in client_view.model_dump()

    for co in companies:
        peer = get_contrast_peer(co.ticker, "lab.1_2")
        assert peer in core8_set
        assert peer != co.ticker

        snap = get_baseline_snapshot(co.ticker, "lab.1_2")
        assert snap.lab_id == "lab.1_2"
        assert snap.ticker == co.ticker
        assert snap.peer_ticker == peer
        assert snap.verdict.is_baseline_snapshot is True
        assert snap.verdict.primary_call == "baseline_snapshot"
        assert snap.verdict.secondary_call is None
        assert len(snap.evidence_pills) == 3
        assert len(snap.neutral_filing_truths) == 2
        assert all(len(t.strip()) >= 30 for t in snap.neutral_filing_truths)

        # Ensure Lab 1.1 carryover snapshot also exists cleanly for every Anchor switch
        snap_1_1 = get_baseline_snapshot(co.ticker, "lab.1_1")
        assert snap_1_1.ticker == co.ticker
        assert snap_1_1.verdict.is_baseline_snapshot is True

        # Spoiler-free check: no opinionated verdicts and no leaked Trap Card prompts or IDs
        surface_text = " ".join([*snap.neutral_filing_truths, *(p.label for p in snap.evidence_pills)]).lower()
        for banned in BANNED_OPINION_OR_SPOILER_PHRASES:
            assert banned not in surface_text, f"{co.ticker} baseline snapshot leaked banned phrase {banned!r}"

        traps = get_filing_traps_for_pair("lab.1_2", anchor_ticker=co.ticker, peer_ticker=peer)
        assert len(traps) == 2
        for trap in traps:
            assert trap.concept_error_prompt.lower() not in surface_text
            assert trap.opinion_stress_prompt.lower() not in surface_text

        # Switching to this anchor selects strictly its 4 Phase 2 Trap Cards (2 [ERR] + 2 [OP]) with zero bleed
        phase2_cards = select_phase2_trap_cards(lab_def, anchor_ticker=co.ticker, peer_ticker=peer)
        assert len(phase2_cards) == 4
        assert all(card.ticker == co.ticker and card.peer_ticker == peer for card in phase2_cards)
        assert sum(1 for card in phase2_cards if card.severity == "concept_error") == 2
        assert sum(1 for card in phase2_cards if card.severity == "opinion_stress") == 2


def test_progression_lab1_2_gate_unlocks_class2_and_unlock_all_bypasses() -> None:
    """lab.1_2 gates Class 2 once Class 1 finishes, unlocks Class 2 on completion, and unlock_all bypasses cleanly."""
    catalog = load_curriculum()
    ordered = ordered_catalog_sessions(catalog)
    class1_sessions = [s.session_id for s in ordered if s.track_id == "track.1_accounting"]
    class2_first = next(s for s in ordered if s.track_id == "track.2_statistics")
    assert class1_sessions[-1] == "session.1_06a_financial_ratios_illustrations"

    # 1. Incomplete Class 1 (missing final objective) keeps both lab.1_2 and Class 2 locked
    p_incomplete = compute_curriculum_progression(
        catalog,
        completed_session_ids=class1_sessions[:-1],
        enabled_lab_ids={"lab.1_1", "lab.1_2"},
    )
    assert p_incomplete.get_lab("lab.1_2").unlocked is False
    assert p_incomplete.get_lab("lab.1_2").is_class_gate is True
    assert p_incomplete.get_track("track.2_statistics").unlocked is False
    assert p_incomplete.get_session(class2_first.session_id).unlocked is False

    # 2. All Class 1 objectives finished (even with lab.1_1 complete) unlocks lab.1_2 but holds Class 2 gated
    p_gated = compute_curriculum_progression(
        catalog,
        completed_session_ids=class1_sessions,
        completed_lab_ids={"lab.1_1"},
        enabled_lab_ids={"lab.1_1", "lab.1_2"},
    )
    assert p_gated.get_lab("lab.1_2").enabled is True
    assert p_gated.get_lab("lab.1_2").unlocked is True
    assert p_gated.get_lab("lab.1_2").completed is False
    assert p_gated.get_track("track.2_statistics").unlocked is False
    assert p_gated.get_session(class2_first.session_id).unlocked is False
    assert "Lab 1.2" in (p_gated.get_session(class2_first.session_id).locked_reason or "")

    # 3. Class 1 objectives + lab.1_2 complete -> Class 2 unlocks and resume advances to Class 2 session 1
    p_unlocked = compute_curriculum_progression(
        catalog,
        completed_session_ids=class1_sessions,
        completed_lab_ids={"lab.1_2"},
        enabled_lab_ids={"lab.1_1", "lab.1_2"},
    )
    assert p_unlocked.get_lab("lab.1_2").completed is True
    assert p_unlocked.get_track("track.1_accounting").lab_completed_count == 1
    assert p_unlocked.get_track("track.2_statistics").unlocked is True
    assert p_unlocked.get_session(class2_first.session_id).unlocked is True
    assert p_unlocked.get_session(class2_first.session_id).locked_reason is None
    assert p_unlocked.resume_session_id == class2_first.session_id

    # 4. unlock_all=True cleanly bypasses both Class 1 session prerequisites and the enabled lab.1_2 gate
    p_bypass = compute_curriculum_progression(
        catalog,
        completed_session_ids=(),
        completed_lab_ids=(),
        enabled_lab_ids={"lab.1_1", "lab.1_2"},
        unlock_all=True,
    )
    assert p_bypass.unlock_all is True
    assert p_bypass.get_lab("lab.1_2").unlocked is True
    assert p_bypass.get_lab("lab.1_2").locked_reason is None
    assert p_bypass.get_track("track.2_statistics").unlocked is True
    assert p_bypass.get_session(class2_first.session_id).unlocked is True
    assert p_bypass.get_session(class2_first.session_id).locked_reason is None
    assert all(p_bypass.get_track(t.track_id).unlocked for t in catalog.tracks)
    assert all(p_bypass.get_lab(lid).unlocked for lid in p_bypass.ordered_lab_ids)
    assert len(p_bypass.ordered_lab_ids) == 17
