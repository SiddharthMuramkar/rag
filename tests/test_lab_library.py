"""TDD test suite for the Core-8 Real-World Lab library, #89 deterministic verifiers, 24 Trap Cards, and Pinecone exclusion."""

from __future__ import annotations

import json
import math
import statistics
from pathlib import Path

import pytest
from pydantic import ValidationError

from core.finance.adjustments import (
    compute_lease_capitalization,
    compute_rd_capitalization,
)
from core.finance.lab_checks import stress_test_revenue_shock
from core.finance.statements import compute_balance_sheet, compute_cash_flow_statement
from core.loader import load_curriculum
from labs import (
    DEFAULT_LAB_LIBRARY_PATH,
    assert_not_lab_filing_source,
    build_lab_guide_query,
    get_baseline_snapshot,
    get_company,
    get_contrast_peer,
    get_filing_traps_for_pair,
    get_lab_definition,
    is_concept_allowed_in_lab,
    list_all_companies,
    list_starter_companies,
    load_real_world_lab_library,
    select_phase2_trap_cards,
    strip_trap_cards_for_client,
    verify_company_lab1_1,
    verify_company_lab1_2,
)
from labs.library_models import RealWorldLabLibrary
from retrieval.pipeline.sources import CORE_SOURCES, discover_source_files

REPO_ROOT = Path(__file__).resolve().parents[1]

CORE8_STARTERS = ["COST", "CMG", "PG", "MSFT"]
CORE8_TOGGLE = ["LLY", "NVDA", "XOM", "DAL"]
CORE8_ALL = CORE8_STARTERS + CORE8_TOGGLE

EXPECTED_FILINGS: dict[str, tuple[str, str, str]] = {
    "COST": ("0000909832", "FY2026", "0000909832-26-000093"),
    "CMG": ("0001058090", "FY2025", "0001058090-26-000009"),
    "PG": ("0000080424", "FY2026", "0000080424-26-000103"),
    "MSFT": ("0000789019", "FY2026", "0001193125-26-323660"),
    "LLY": ("0000059478", "FY2025", "0000059478-26-000013"),
    "NVDA": ("0001045810", "FY2026", "0001045810-26-000021"),
    "XOM": ("0000034088", "FY2025", "0000034088-26-000045"),
    "DAL": ("0000027904", "FY2025", "0000027904-26-000013"),
}

EXPECTED_PEERS: dict[str, dict[str, str]] = {
    "COST": {"lab.1_1": "NVDA", "lab.1_2": "XOM"},
    "CMG": {"lab.1_1": "LLY", "lab.1_2": "DAL"},
    "PG": {"lab.1_1": "MSFT", "lab.1_2": "DAL"},
    "MSFT": {"lab.1_1": "COST", "lab.1_2": "PG"},
    "LLY": {"lab.1_1": "COST", "lab.1_2": "NVDA"},
    "NVDA": {"lab.1_1": "COST", "lab.1_2": "LLY"},
    "XOM": {"lab.1_1": "PG", "lab.1_2": "COST"},
    "DAL": {"lab.1_1": "PG", "lab.1_2": "CMG"},
}

LAB_1_1_ALLOWED_CONCEPTS = frozenset(
    {
        "concept.accounting_identity",
        "concept.three_statement_links",
        "concept.income_statement",
        "concept.accrual_vs_cash",
        "concept.revenue_recognition",
        "concept.operating_income_ebit",
        "concept.ebitda",
        "concept.cogs_and_gross_margin",
        "concept.balance_sheet",
        "concept.depreciation_amortization",
        "concept.working_capital",
        "concept.debt_vs_equity",
        "concept.cash_flow_statement",
        "concept.capex_and_reinvestment",
    }
)

LAB_1_2_ONLY_CONCEPTS = frozenset(
    {
        "concept.rd_and_lease_capitalization",
        "concept.effective_vs_marginal_tax",
        "concept.accounting_ratios",
        "concept.roe_and_roic",
    }
)

LAB_1_1_SESSIONS = frozenset(
    {
        "session.1_00_preview",
        "session.1_01_financial_statements_overview",
        "session.1_02_income_statements",
        "session.1_02a_income_statements_illustrations",
        "session.1_03_balance_sheets",
        "session.1_03a_balance_sheets_illustrations",
        "session.1_04_cashflow_statements",
        "session.1_04a_cashflow_statements_illustrations",
    }
)

OPINIONATED_VERDICT_PHRASES = (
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
)


def test_core8_roster_starters_metadata_and_zero_demo_overlap() -> None:
    library = load_real_world_lab_library()
    assert library.pinecone_excluded is True
    assert [c.ticker for c in list_starter_companies()] == CORE8_STARTERS
    assert [c.ticker for c in list_all_companies()] == CORE8_ALL

    demo_statements = json.loads((REPO_ROOT / "content" / "datasets" / "real_statements.json").read_text("utf-8"))
    demo_tickers = {entry["ticker"] for entry in demo_statements["companies"]}
    demo_tickers |= {"KO", "NFLX", "PTON"}
    assert set(CORE8_ALL).isdisjoint(demo_tickers)

    for entry in list_all_companies():
        cik, fy_label, acc = EXPECTED_FILINGS[entry.ticker]
        assert entry.filing.cik == cik
        assert entry.filing.fiscal_year_label == fy_label
        assert entry.filing.accession_number == acc
        assert entry.filing.edgar_url.startswith("https://www.sec.gov/Archives/edgar/data/")
        if entry.ticker in CORE8_STARTERS:
            assert entry.is_starter is True
            assert entry.starter_order == CORE8_STARTERS.index(entry.ticker) + 1
        else:
            assert entry.is_starter is False
            assert entry.starter_order is None
            assert entry.complexity_note is not None and len(entry.complexity_note.strip()) >= 15


def test_accounting_identities_positive_equity_and_statements_verifiers() -> None:
    expected_ncwc: dict[str, float] = {
        "PG": -10886.0,
        "MSFT": -19048.0,
        "NVDA": 32257.0,
        "LLY": 14990.0,
        "COST": -16137.0,
        "CMG": -467.95,
        "XOM": 11609.0,
        "DAL": -18552.0,
    }
    for ticker in CORE8_ALL:
        company = get_company(ticker)
        latest_bs = company.latest_balance_sheet
        latest_is = company.latest_income_statement
        latest_cf = company.latest_cash_flow

        # $0 audited latest-FY accounting identity discrepancy
        assert abs(latest_bs.total_assets - (latest_bs.total_liabilities + latest_bs.book_equity)) <= 1e-6, ticker
        for bs in company.balance_sheets:
            assert bs.book_equity > 0.0, f"{ticker} {bs.fiscal_year}"
            assert abs(bs.total_assets - (bs.total_liabilities + bs.book_equity)) <= 1.0, f"{ticker} {bs.fiscal_year}"
        for inc, cf in zip(company.income_statements, company.cash_flows, strict=True):
            assert inc.fiscal_year == cf.fiscal_year
            assert abs(inc.net_income_consolidated - cf.net_income) <= 1e-6, f"{ticker} {inc.fiscal_year}"
            assert abs(cf.free_cash_flow - (cf.operating_cash_flow - cf.capex)) <= 1e-3, f"{ticker} {inc.fiscal_year}"
        assert abs(latest_cf.ending_cash_and_restricted - (latest_bs.cash + latest_bs.restricted_cash)) <= 1e-6, ticker
        assert latest_is.fiscal_year == latest_bs.fiscal_year == latest_cf.fiscal_year

        # Verify against #89 core.finance.statements.compute_balance_sheet additive fields
        extra_fin_curr = 0.0 if latest_bs.finance_lease_in_headline_debt else latest_bs.finance_lease_current
        other_ca = (
            latest_bs.current_assets
            - latest_bs.cash_and_st_investments
            - latest_bs.accounts_receivable
            - latest_bs.inventories
        )
        other_nca = (
            latest_bs.total_assets
            - latest_bs.current_assets
            - latest_bs.ppe_net
            - latest_bs.rou_assets
            - latest_bs.goodwill_and_intangibles
            - latest_bs.restricted_cash
        )
        other_cl = (
            latest_bs.current_liabilities
            - latest_bs.accounts_payable
            - latest_bs.deferred_revenue_current
            - latest_bs.short_term_debt
            - latest_bs.operating_lease_current
            - extra_fin_curr
        )
        other_ltl = (
            latest_bs.total_liabilities
            - (latest_bs.current_liabilities - extra_fin_curr)
            - latest_bs.long_term_debt
            - latest_bs.operating_lease_noncurrent
            - latest_bs.extra_finance_leases
        )
        bs_res = compute_balance_sheet(
            cash=latest_bs.cash,
            short_term_investments=latest_bs.short_term_investments,
            restricted_cash=latest_bs.restricted_cash,
            accounts_receivable=latest_bs.accounts_receivable,
            inventory=latest_bs.inventories,
            other_current_assets=other_ca,
            ppe_net=latest_bs.ppe_net,
            rou_assets=latest_bs.rou_assets,
            intangibles=latest_bs.goodwill_and_intangibles,
            other_noncurrent_assets=other_nca,
            accounts_payable=latest_bs.accounts_payable,
            deferred_revenue=latest_bs.deferred_revenue_current,
            short_term_debt=latest_bs.short_term_debt,
            operating_lease_current=latest_bs.operating_lease_current,
            other_current_liabilities=other_cl,
            long_term_debt=latest_bs.long_term_debt,
            operating_lease_noncurrent=latest_bs.operating_lease_noncurrent,
            finance_lease_liabilities=latest_bs.extra_finance_leases,
            other_long_term_liabilities=other_ltl,
            book_equity=latest_bs.book_equity,
            noncontrolling_interest=latest_bs.noncontrolling_interest,
        )
        assert bs_res.balances is True, ticker
        assert bs_res.total_debt == pytest.approx(latest_bs.full_economic_debt, abs=0.05), ticker
        assert bs_res.non_cash_working_capital == pytest.approx(expected_ncwc[ticker], abs=0.1), ticker
        assert bs_res.cash_and_short_term_investments == pytest.approx(latest_bs.cash_and_st_investments, abs=0.05)
        assert bs_res.cash_and_restricted_cash == pytest.approx(latest_cf.ending_cash_and_restricted, abs=0.05)
        assert bs_res.parent_book_equity == pytest.approx(
            latest_bs.book_equity - latest_bs.noncontrolling_interest, abs=0.05
        )

        # Verify against #89 core.finance.statements.compute_cash_flow_statement additive fields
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
        assert cf_res.free_cash_flow == pytest.approx(latest_cf.free_cash_flow, abs=0.05)
        assert cf_res.sbc_adjusted_fcf == pytest.approx(
            latest_cf.free_cash_flow - latest_cf.stock_based_compensation, abs=0.05
        )
        assert cf_res.rsu_tax_adjusted_fcf == pytest.approx(
            latest_cf.free_cash_flow - latest_cf.rsu_tax_withholdings, abs=0.05
        )


def test_fixed_contrast_peers_match_canonical_matrix() -> None:
    for anchor, lab_map in EXPECTED_PEERS.items():
        for lab_id, expected_peer in lab_map.items():
            peer = get_contrast_peer(anchor, lab_id)
            assert peer == expected_peer
            assert peer in CORE8_ALL
            assert peer != anchor


def test_60_month_returns_stats_and_class2_diversification_baskets() -> None:
    library = load_real_world_lab_library()
    spy = library.benchmark_returns_60m
    assert spy.ticker == "SPY"
    assert spy.window_start == "2021-11"
    assert spy.window_end == "2026-11"
    assert len(spy.months) == 60
    assert spy.months[0] == "2021-12"
    assert spy.months[-1] == "2026-11"

    def _stats(rets: list[float], bench: list[float]) -> tuple[float, float, float, float, float]:
        wealth = 1.0
        peak = 1.0
        max_dd = 0.0
        for r in rets:
            wealth *= 1.0 + r
            peak = max(peak, wealth)
            max_dd = min(max_dd, wealth / peak - 1.0)
        cagr = (wealth ** (12.0 / len(rets)) - 1.0) * 100.0
        vol = statistics.stdev(rets) * math.sqrt(12.0) * 100.0
        m_r = statistics.mean(rets)
        m_b = statistics.mean(bench)
        cov = sum((x - m_r) * (y - m_b) for x, y in zip(rets, bench, strict=True)) / (len(rets) - 1)
        var_b = statistics.variance(bench)
        beta = cov / var_b
        corr = cov / (statistics.stdev(rets) * statistics.stdev(bench))
        return cagr, vol, max_dd * 100.0, beta, corr

    by_ticker: dict[str, list[float]] = {"SPY": spy.returns}
    for ticker in CORE8_ALL:
        series = get_company(ticker).monthly_returns_60m
        assert series.months == spy.months
        cagr, vol, mdd, beta, corr = _stats(series.returns, spy.returns)
        assert cagr == pytest.approx(series.cagr_pct, abs=0.05), ticker
        assert vol == pytest.approx(series.ann_vol_pct, abs=0.05), ticker
        assert mdd == pytest.approx(series.max_drawdown_pct, abs=0.05), ticker
        assert beta == pytest.approx(series.beta_vs_spy, abs=0.02), ticker
        assert corr == pytest.approx(series.corr_vs_spy, abs=0.02), ticker
        by_ticker[ticker] = series.returns

    def _ew_vol(tickers: list[str]) -> float:
        port = [sum(by_ticker[t][i] for t in tickers) / len(tickers) for i in range(60)]
        return statistics.stdev(port) * math.sqrt(12.0) * 100.0

    flagship = ["MSFT", "LLY", "COST", "XOM"]
    flagship_vol = _ew_vol(flagship)
    avg_single = sum(get_company(t).monthly_returns_60m.ann_vol_pct for t in flagship) / 4.0
    vol_reduction_pct = (flagship_vol / avg_single - 1.0) * 100.0
    assert flagship_vol == pytest.approx(15.53, abs=0.06)
    assert vol_reduction_pct == pytest.approx(-43.8, abs=0.2)

    false_div = ["MSFT", "NVDA", "COST", "CMG"]
    assert _ew_vol(false_div) == pytest.approx(25.11, abs=0.06)


def test_neutral_baseline_snapshots_match_verifiers_and_have_no_opinions() -> None:
    for ticker in CORE8_ALL:
        check_1_1 = verify_company_lab1_1(ticker)
        screen_1_2 = verify_company_lab1_2(ticker)

        snap_1_1 = get_baseline_snapshot(ticker, "lab.1_1")
        snap_1_2 = get_baseline_snapshot(ticker, "lab.1_2")

        assert snap_1_1.computed_metrics["ocf_to_net_income_pct"] == check_1_1.ocf_to_ni_pct
        assert snap_1_1.computed_metrics["free_cash_flow_m"] == check_1_1.headline_fcf
        assert snap_1_1.computed_metrics["payout_pct_of_fcf"] == check_1_1.payout_to_fcf_pct

        assert snap_1_2.computed_metrics["roic_after_tax_basis_b_pct"] == screen_1_2.basis_b_roic_after_tax_pct
        assert snap_1_2.computed_metrics["debt_to_ebitda_basis_b"] == screen_1_2.basis_b_debt_to_ebitda
        assert snap_1_2.computed_metrics["stressed_all_in_coverage"] == screen_1_2.stressed_all_in_interest_coverage

        for lab_id, snap in (("lab.1_1", snap_1_1), ("lab.1_2", snap_1_2)):
            assert snap.ticker == ticker
            assert snap.peer_ticker == EXPECTED_PEERS[ticker][lab_id]
            assert snap.verdict.primary_call == "baseline_snapshot"
            assert snap.verdict.is_baseline_snapshot is True
            assert snap.verdict.secondary_call is None
            assert 2 <= len(snap.evidence_pills) <= 3
            assert len(snap.neutral_filing_truths) == 2

            for pill in snap.evidence_pills:
                assert pill.computed_path.startswith("/computed/")
                key = pill.computed_path.removeprefix("/computed/")
                assert key in snap.computed_metrics

            combined_text = " ".join(snap.neutral_filing_truths).lower()
            for banned in OPINIONATED_VERDICT_PHRASES:
                assert banned not in combined_text, f"Opinionated phrase {banned!r} in {ticker} {lab_id} baseline"


def test_all_24_trap_cards_syllabus_firewall_and_client_stripping() -> None:
    library = load_real_world_lab_library()
    catalog = load_curriculum()
    known_concepts = {c.concept_id for c in catalog.concept_graph.all_concepts()}
    known_sessions = {s.session_id for s in catalog.sessions}

    assert len(library.trap_cards) == 24
    lab1_1_traps = [t for t in library.trap_cards if t.lab_id == "lab.1_1"]
    lab1_2_traps = [t for t in library.trap_cards if t.lab_id == "lab.1_2"]
    assert len(lab1_1_traps) == 8
    assert len(lab1_2_traps) == 16

    for ticker in CORE8_ALL:
        assert len([t for t in lab1_1_traps if t.ticker == ticker]) == 1
        assert len([t for t in lab1_2_traps if t.ticker == ticker]) == 2

    lab_1_1_def = get_lab_definition("lab.1_1")
    lab_1_2_def = get_lab_definition("lab.1_2")
    assert lab_1_1_def.is_class_gate is False
    assert lab_1_2_def.is_class_gate is True
    assert set(lab_1_1_def.allowed_concept_ids) == LAB_1_1_ALLOWED_CONCEPTS
    assert set(lab_1_1_def.allowed_concept_ids).isdisjoint(LAB_1_2_ONLY_CONCEPTS)
    assert set(lab_1_2_def.allowed_concept_ids) == LAB_1_1_ALLOWED_CONCEPTS | LAB_1_2_ONLY_CONCEPTS

    for spec in library.trap_cards:
        assert spec.concept_id in known_concepts
        assert spec.remediation_session_id in known_sessions
        assert spec.peer_ticker == EXPECTED_PEERS[spec.ticker][spec.lab_id]
        assert any(ref.startswith("R") and ref.endswith(".htm") for ref in spec.filing_refs), spec.trap_id

        err_card = spec.to_concept_error_card()
        op_card = spec.to_opinion_stress_card()
        assert err_card.severity == "concept_error"
        assert op_card.severity == "opinion_stress"
        assert err_card.challenge_prompt != op_card.challenge_prompt

        if spec.lab_id == "lab.1_1":
            assert spec.concept_id in LAB_1_1_ALLOWED_CONCEPTS
            assert spec.concept_id not in LAB_1_2_ONLY_CONCEPTS
            assert spec.remediation_session_id in LAB_1_1_SESSIONS
            assert is_concept_allowed_in_lab(lab_1_1_def, spec.concept_id) is True

    for lab_def, expected_per_pair in ((lab_1_1_def, 2), (lab_1_2_def, 4)):
        client_view = strip_trap_cards_for_client(lab_def)
        assert "trap_cards" not in client_view.model_dump()
        for ticker in CORE8_ALL:
            peer = EXPECTED_PEERS[ticker][lab_def.lab_id]
            selected = select_phase2_trap_cards(lab_def, anchor_ticker=ticker, peer_ticker=peer)
            assert len(selected) == expected_per_pair
            assert {c.severity for c in selected} == {"concept_error", "opinion_stress"}
            specs = get_filing_traps_for_pair(lab_def.lab_id, anchor_ticker=ticker, peer_ticker=peer)
            assert len(specs) == expected_per_pair // 2

    for leak_concept in LAB_1_2_ONLY_CONCEPTS:
        with pytest.raises(ValueError, match="outside lab"):
            build_lab_guide_query(lab_1_1_def, text="Explain ratios", concept_ids=[leak_concept])


def test_lab1_1_deterministic_cash_verifier_all_core8() -> None:
    # (ocf_to_ni_pct, headline_fcf, payout_exceeds_fcf)
    expected_lab1_1: dict[str, tuple[float, float, bool]] = {
        "COST": (171.44, 9382.0, False),
        "CMG": (137.65, 1447.59, True),
        "PG": (121.13, 15147.0, True),
        "MSFT": (136.77, 66987.0, False),
        "LLY": (81.46, 8972.0, True),
        "NVDA": (85.55, 96676.0, False),
        "XOM": (174.61, 23612.0, True),
        "DAL": (166.67, 3843.0, False),
    }
    for ticker, (exp_ocf_ni, exp_fcf, exp_exceeds) in expected_lab1_1.items():
        res = verify_company_lab1_1(ticker)
        assert res.ocf_to_ni_pct == pytest.approx(exp_ocf_ni, abs=0.05), ticker
        assert res.headline_fcf == pytest.approx(exp_fcf, abs=0.05), ticker
        assert res.payout_exceeds_fcf is exp_exceeds, ticker
        assert res.cash_reconciles is True, f"{ticker} cash reconciliation"
        assert res.cash_reconciliation_diff == pytest.approx(0.0, abs=1e-6), ticker


def test_lab1_2_deterministic_screen_leases_rd_sbc_and_revenue_shock_all_core8() -> None:
    # (roic_a, roic_b, turn_b, de_a, de_b, all_in_cov, stressed_ebit, stressed_cov, breaks_profit, breaks_cov)
    expected_screen: dict[str, tuple[float, float, float, float, float, float, float, float, bool, bool]] = {
        "PG": (19.93, 19.71, 1.10, 1.49, 1.53, 21.36, 11014.0, 11.94, False, False),
        "MSFT": (30.83, 25.31, 0.67, 0.21, 0.66, 40.40, 110144.0, 28.73, False, False),
        "NVDA": (107.24, 104.27, 2.03, 0.06, 0.09, 336.42, 99694.4, 257.31, False, False),
        "LLY": (34.16, 33.42, 1.03, 1.50, 1.55, 27.49, 15476.6, 16.20, False, False),
        "COST": (42.58, 35.65, 12.28, 0.43, 0.71, 51.53, 3910.0, 17.48, False, False),
        "CMG": (83.04, 21.57, 1.74, 0.00, 2.21, 7.96, 730.83, 3.63, False, False),
        "XOM": (8.08, 7.90, 1.06, 0.73, 0.85, 13.77, 10640.0, 4.46, False, False),
        "DAL": (15.37, 12.80, 1.72, 1.71, 2.45, 5.48, -1942.3, -1.52, True, True),
    }
    for ticker, exp in expected_screen.items():
        (
            roic_a,
            roic_b,
            turn_b,
            de_a,
            de_b,
            all_in_cov,
            stressed_ebit,
            stressed_cov,
            breaks_profit,
            breaks_cov,
        ) = exp
        co = get_company(ticker)
        res = verify_company_lab1_2(co)
        assert res.basis_a_roic_after_tax_pct == pytest.approx(roic_a, abs=0.05), f"{ticker} ROIC A"
        assert res.basis_b_roic_after_tax_pct == pytest.approx(roic_b, abs=0.05), f"{ticker} ROIC B"
        assert res.roic_basis_shift_pp == pytest.approx(roic_b - roic_a, abs=0.05), f"{ticker} ROIC shift"
        assert res.basis_b_capital_turnover == pytest.approx(turn_b, abs=0.02), f"{ticker} Turnover B"
        assert res.basis_a_debt_to_ebitda == pytest.approx(de_a, abs=0.02), f"{ticker} D/EBITDA A"
        assert res.basis_b_debt_to_ebitda == pytest.approx(de_b, abs=0.02), f"{ticker} D/EBITDA B"
        assert res.basis_b_debt == pytest.approx(co.latest_balance_sheet.full_economic_debt, abs=0.05), ticker
        assert res.all_in_interest_coverage == pytest.approx(all_in_cov, abs=0.05), f"{ticker} all-in cov"
        assert res.stressed_ebit == pytest.approx(stressed_ebit, abs=0.5), f"{ticker} stressed EBIT"
        assert res.stressed_all_in_interest_coverage == pytest.approx(stressed_cov, abs=0.05), f"{ticker} stressed cov"
        assert res.stress_breaks_operating_profit is breaks_profit, ticker
        assert res.stress_breaks_all_in_coverage is breaks_cov, ticker
        assert res.uncommenced_lease_commitments == pytest.approx(
            co.lease_schedule.uncommenced_lease_commitments, abs=0.1
        )

    # Signature Core-8 traps verified through Lab 1.2 screen
    cmg = verify_company_lab1_2("CMG")
    assert cmg.roic_basis_shift_pp == pytest.approx(-61.47, abs=0.05)

    msft = verify_company_lab1_2("MSFT")
    assert msft.basis_a_net_debt < 0.0 and msft.basis_b_net_debt > 50000.0
    assert msft.uncommenced_lease_commitments == pytest.approx(329100.0, abs=0.1)

    nvda = verify_company_lab1_2("NVDA")
    assert nvda.rsu_tax_adjusted_fcf < nvda.sbc_adjusted_fcf < nvda.headline_fcf
    assert nvda.rd_adjusted_roic_after_tax_pct == pytest.approx(83.17, abs=0.05)
    assert nvda.uncommenced_lease_commitments == pytest.approx(22700.0, abs=0.1)

    xom = verify_company_lab1_2("XOM")
    assert xom.gross_interest_coverage == pytest.approx(55.62, abs=0.05)
    assert xom.all_in_interest_coverage == pytest.approx(13.77, abs=0.05)

    # R&D capitalization: default + LLY 5-year alternate sensitivity
    expected_rd: dict[tuple[str, int], tuple[float, float, float]] = {
        ("NVDA", 5): (38022.4, 10873.0, 83.17),
        ("LLY", 10): (48163.1, 6711.9, 23.79),
        ("LLY", 5): (31980.1, 5256.6, 26.62),
        ("MSFT", 5): (95038.8, 8677.8, 22.42),
        ("PG", 5): (6180.0, 100.0, 18.38),
        ("XOM", 5): (3038.2, 283.4, 7.89),
    }
    for (ticker, life), (exp_asset, exp_ebit_adj, exp_rd_roic) in expected_rd.items():
        co = get_company(ticker)
        rd_res = compute_rd_capitalization(
            co.rd_history.current_rd,
            co.rd_history.past_rd_oldest_to_newest,
            life,
            stated_ebit=co.latest_income_statement.ebit,
            stated_book_equity=co.latest_balance_sheet.book_equity,
        )
        assert rd_res.unamortized_research_asset == pytest.approx(exp_asset, abs=0.2), f"{ticker} {life}y asset"
        assert rd_res.net_rd_adjustment == pytest.approx(exp_ebit_adj, abs=0.2), f"{ticker} {life}y ebit adj"
        screen = verify_company_lab1_2(co, rd_amort_life=life)
        assert screen.rd_adjusted_roic_after_tax_pct == pytest.approx(exp_rd_roic, abs=0.05), f"{ticker} {life}y ROIC"

    # Post-ASC 842 lease anti-double-count + thereafter spread PV across all 7 maturity-table companies
    expected_lease_pv: dict[str, float] = {
        "PG": 869.0,
        "MSFT": 21816.0,
        "NVDA": 2978.0,
        "COST": 2736.0,
        "CMG": 5134.8,
        "XOM": 6864.0,
        "DAL": 6299.0,
    }
    for ticker, exp_pv in expected_lease_pv.items():
        co = get_company(ticker)
        bs = co.latest_balance_sheet
        ls = co.lease_schedule
        # Basis A -> B (stated debt excludes operating leases)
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
        assert added.discounted_pv_leases == pytest.approx(exp_pv, abs=2.0), ticker
        assert added.adjusted_debt == pytest.approx(bs.full_economic_debt, abs=0.05), ticker
        assert added.ebit_uplift == pytest.approx(added.imputed_interest, abs=0.02), ticker

        # Anti-double-count when stated debt already includes operating leases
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
        )
        assert no_double.adjusted_debt == pytest.approx(bs.full_economic_debt, abs=0.05), ticker

    # Revenue shock range guard (0% to -30% allowed; outside rejected)
    dal = get_company("DAL")
    zero_shock = verify_company_lab1_2(dal, shock_pct=0.0)
    assert zero_shock.stressed_ebit == pytest.approx(dal.latest_income_statement.ebit, abs=0.5)
    assert zero_shock.stress_breaks_operating_profit is False
    max_shock = verify_company_lab1_2(dal, shock_pct=-30.0)
    assert max_shock.stressed_ebit is not None and max_shock.stressed_ebit < -5000.0
    with pytest.raises(ValueError, match="shock_pct"):
        stress_test_revenue_shock(
            dal.latest_income_statement.revenue,
            dal.revenue_shock_split.variable_cost,
            dal.revenue_shock_split.fixed_cost,
            shock_pct=-35.0,
        )


def test_pinecone_and_retrieval_pipeline_permanently_exclude_lab_library() -> None:
    assert DEFAULT_LAB_LIBRARY_PATH.is_file()
    with pytest.raises(ValueError, match="real_world_lab_library"):
        assert_not_lab_filing_source(str(DEFAULT_LAB_LIBRARY_PATH))

    source_specs = [f"{s.rel_dir}/{s.pattern}".lower() for s in CORE_SOURCES]
    assert all("real_world_lab_library" not in s and "content/labs" not in s for s in source_specs)

    discovered = [path for _, path in discover_source_files(REPO_ROOT)]
    assert DEFAULT_LAB_LIBRARY_PATH.resolve() not in {p.resolve() for p in discovered}
    assert all("real_world_lab_library" not in str(p).lower() for p in discovered)
    assert all("content/labs" not in str(p).lower() for p in discovered)


def test_loader_error_paths_and_schema_integrity_validators() -> None:
    with pytest.raises(KeyError):
        get_company("KO")
    with pytest.raises(KeyError):
        get_lab_definition("lab.9_9")
    with pytest.raises(KeyError):
        get_contrast_peer("COST", "lab.9_9")
    with pytest.raises(KeyError):
        get_baseline_snapshot("COST", "lab.9_9")
    assert get_company("cost").ticker == "COST"

    raw = json.loads(DEFAULT_LAB_LIBRARY_PATH.read_text("utf-8"))

    with pytest.raises(ValidationError):
        RealWorldLabLibrary.model_validate(dict(raw, unexpected_field="boom"))

    # Corrupted BS accounting identity rejected
    bad_identity = json.loads(json.dumps(raw))
    bad_identity["companies"][0]["balance_sheets"][-1]["total_assets"] += 10.0
    with pytest.raises(ValidationError, match="identity"):
        RealWorldLabLibrary.model_validate(bad_identity)

    # Negative book equity rejected (even when Assets == Liabilities + Equity)
    bad_equity = json.loads(json.dumps(raw))
    bs_neg = bad_equity["companies"][0]["balance_sheets"][-1]
    bs_neg["book_equity"] = -50.0
    bs_neg["total_liabilities"] = bs_neg["total_assets"] - bs_neg["book_equity"]
    with pytest.raises(ValidationError, match="positive book equity"):
        RealWorldLabLibrary.model_validate(bad_equity)

    # IS/CF Net Income mismatch rejected
    bad_ni = json.loads(json.dumps(raw))
    bad_ni["companies"][0]["cash_flows"][-1]["net_income"] += 5.0
    with pytest.raises(ValidationError, match="net income mismatch"):
        RealWorldLabLibrary.model_validate(bad_ni)

    # CF Ending Cash != BS Cash + Restricted Cash rejected
    bad_cash = json.loads(json.dumps(raw))
    bad_cash["companies"][0]["cash_flows"][-1]["ending_cash_and_restricted"] += 5.0
    with pytest.raises(ValidationError, match="ending cash"):
        RealWorldLabLibrary.model_validate(bad_cash)

    # Non-neutral BaselineSnapshot rejected
    bad_snap = json.loads(json.dumps(raw))
    bad_snap["companies"][0]["baseline_snapshots"]["lab.1_1"]["verdict"]["primary_call"] = "cash_backed"
    with pytest.raises(ValidationError, match="baseline_snapshot"):
        RealWorldLabLibrary.model_validate(bad_snap)

    # Lab 1.1 Trap Card referencing a 1_05-1_06a concept rejected
    bad_firewall = json.loads(json.dumps(raw))
    for trap in bad_firewall["trap_cards"]:
        if trap["lab_id"] == "lab.1_1":
            trap["concept_id"] = "concept.roe_and_roic"
            break
    with pytest.raises(ValidationError, match="syllabus firewall"):
        RealWorldLabLibrary.model_validate(bad_firewall)

    # Overlap with excluded demo tickers rejected
    bad_overlap = json.loads(json.dumps(raw))
    bad_overlap["excluded_demo_tickers"].append("COST")
    with pytest.raises(ValidationError, match="overlaps excluded"):
        RealWorldLabLibrary.model_validate(bad_overlap)
