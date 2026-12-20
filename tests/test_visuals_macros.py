"""Tests for @macro registry, all 7 #89-wired Class 1 & Lab builders, and 36 Class 1 step openers."""

from __future__ import annotations

import pytest

from core.domain import (
    ComparisonTable,
    ControlGroup,
    DecisionPrompt,
    VisualSurfaceSnapshot,
)
from core.finance import compute_rd_capitalization, compute_simple_pnl
from visuals import (
    CLASS1_STEP_OPENERS,
    INITIAL_MACRO_NAMES,
    UnknownMacroError,
    UnknownStepOpenerError,
    VisualValidationError,
    apply_envelopes,
    build_macro_envelopes,
    build_macro_snapshot,
    build_step_opener_envelopes,
    build_step_opener_snapshot,
    get_macro,
    list_macros,
    list_step_openers,
    resolve_step_opener,
    snapshot_to_envelopes,
    validate_snapshot,
)


def _dm(snap: VisualSurfaceSnapshot) -> dict[str, object]:
    return {entry.path: entry.value for entry in snap.data_model}


def test_macro_registry_contains_all_7_wired_macros_and_round_trips_wire_envelopes() -> None:
    specs = list_macros()
    names = [spec.name for spec in specs]
    assert names == list(INITIAL_MACRO_NAMES)

    for name in INITIAL_MACRO_NAMES:
        spec = get_macro(name)
        assert spec.title
        assert spec.summary
        assert spec.pending_hooks == (), f"macro {name!r} still has pending hooks: {spec.pending_hooks}"
        snap = build_macro_snapshot(name)
        validate_snapshot(snap)
        envelopes = build_macro_envelopes(name)
        assert envelopes == snapshot_to_envelopes(snap)
        rebuilt = apply_envelopes(envelopes)
        assert rebuilt[snap.surface_id] == snap

    with pytest.raises(UnknownMacroError, match="nonexistent_macro"):
        build_macro_snapshot("nonexistent_macro")


def test_clinic_scenario_macro_uses_simple_pnl_and_balances_with_optional_loan_and_variable_costs() -> None:
    unpaid = build_macro_snapshot("clinic_scenario")
    dm_unpaid = _dm(unpaid)
    expected_pnl = compute_simple_pnl(revenue=30000.0, variable_costs=0.0, fixed_costs=12000.0)
    assert dm_unpaid["/computed/revenue"] == expected_pnl.revenue
    assert dm_unpaid["/computed/net_income"] == expected_pnl.net_profit
    assert dm_unpaid["/computed/contribution_margin"] == expected_pnl.contribution_margin
    assert dm_unpaid["/computed/breakeven_revenue"] == expected_pnl.breakeven_revenue
    assert dm_unpaid["/computed/accounts_receivable"] == 20000.0
    assert dm_unpaid["/computed/operating_cash_flow"] == -2000.0
    assert dm_unpaid["/computed/investing_cash_flow"] == -15000.0
    assert dm_unpaid["/computed/financing_cash_flow"] == 0.0
    assert dm_unpaid["/computed/change_in_cash"] == -17000.0
    assert dm_unpaid["/computed/ending_cash"] == 83000.0
    assert dm_unpaid["/computed/total_assets"] == 118000.0
    assert dm_unpaid["/computed/book_equity"] == 118000.0
    assert dm_unpaid["/computed/bs_balanced"] is True

    collected = build_macro_snapshot("clinic_scenario", {"collect_invoice": True})
    dm_col = _dm(collected)
    assert dm_col["/computed/net_income"] == 18000.0
    assert dm_col["/computed/accounts_receivable"] == 0.0
    assert dm_col["/computed/operating_cash_flow"] == 18000.0
    assert dm_col["/computed/ending_cash"] == 103000.0
    assert dm_col["/computed/total_assets"] == 118000.0
    assert dm_col["/computed/bs_balanced"] is True

    levered = build_macro_snapshot(
        "clinic_scenario",
        {
            "starting_cash": 50000.0,
            "bank_loan": 30000.0,
            "cash_sales": 75000.0,
            "billed_invoice": 45000.0,
            "variable_costs": 36000.0,
            "operating_expenses": 44000.0,
            "equipment_purchase": 12000.0,
        },
    )
    validate_snapshot(levered)
    dm_lev = _dm(levered)
    exp_lev = compute_simple_pnl(revenue=120000.0, variable_costs=36000.0, fixed_costs=44000.0)
    assert dm_lev["/computed/contribution_margin"] == exp_lev.contribution_margin == 84000.0
    assert dm_lev["/computed/net_income"] == exp_lev.net_profit == 40000.0
    assert dm_lev["/computed/breakeven_revenue"] == exp_lev.breakeven_revenue
    assert dm_lev["/computed/total_liabilities"] == 30000.0
    assert dm_lev["/computed/bs_balanced"] is True


def test_three_statements_macro_supports_real_companies_comparison_and_shock() -> None:
    ko = build_macro_snapshot("three_statements", {"company": "KO"})
    dm_ko = _dm(ko)
    assert dm_ko["/computed/revenue"] == 37266.0
    assert dm_ko["/computed/operating_income"] == 10086.0
    assert dm_ko["/computed/total_assets"] == 86381.0
    assert dm_ko["/computed/bs_balanced"] is True

    compared = build_macro_snapshot(
        "three_statements",
        {"company": "KO", "compare_with": "NFLX", "revenue_delta_pct": 10.0},
    )
    dm_cmp = _dm(compared)
    assert dm_cmp["/computed/revenue"] == pytest.approx(40992.6, abs=0.1)
    assert dm_cmp["/computed/peer_revenue"] == pytest.approx(20156.45, abs=0.1)
    tables = [c for c in compared.components if isinstance(c, ComparisonTable)]
    assert len(tables) == 1
    assert len(tables[0].columns) == 3
    assert len(tables[0].flow_links) >= 2

    pton = build_macro_snapshot("three_statements", {"company": "PTON"})
    assert _dm(pton)["/computed/revenue"] == 915.0


def test_accrual_vs_cash_macro_diverges_in_q1_and_converges_over_4_quarters() -> None:
    snap = build_macro_snapshot(
        "accrual_vs_cash",
        {"upfront_equipment": 15000.0, "collection_lag_quarters": 1, "view_mode": "grouped"},
    )
    dm = _dm(snap)
    assert dm["/computed/q1_net_income"] == 14250.0
    assert dm["/computed/q1_fcf"] == -12000.0
    assert dm["/computed/cum_net_income"] == 75000.0
    assert dm["/computed/cum_fcf"] == 75000.0

    wf = build_macro_snapshot("accrual_vs_cash", {"view_mode": "waterfall"})
    validate_snapshot(wf)


def test_statement_sorter_macro_scores_real_line_items_deterministically() -> None:
    initial = build_macro_snapshot("statement_sorter", {"preset": "KO"})
    dm0 = _dm(initial)
    assert dm0["/computed/total_cards"] == 6
    assert dm0["/computed/sorted_count"] == 0
    assert dm0["/computed/correct_count"] == 0

    scored = build_macro_snapshot(
        "statement_sorter",
        {
            "preset": "KO",
            "assignments": {
                "card.revenues": "Income Statement",
                "card.cogs": "Income Statement",
                "card.receivables": "Balance Sheet",
                "card.lt_debt": "Balance Sheet",
                "card.capex": "Cash Flow Statement",
                "card.dividends": "Income Statement",
            },
        },
    )
    dm1 = _dm(scored)
    assert dm1["/computed/sorted_count"] == 6
    assert dm1["/computed/correct_count"] == 5
    assert dm1["/computed/accuracy_pct"] == pytest.approx(83.33, abs=0.05)

    nflx = build_macro_snapshot("statement_sorter", {"preset": "NFLX"})
    assert _dm(nflx)["/computed/total_cards"] == 6


def test_accounting_cleanup_macro_amgn_10yr_rd_jwn_post_asc842_and_nvda_golden() -> None:
    # Amgen 10-year R&D schedule (Damodaran session5A#p8).
    expected_amgn = compute_rd_capitalization(
        3030.0,
        [663.0, 823.0, 845.0, 864.0, 1117.0, 1655.0, 2028.0, 2314.0, 3366.0, 3266.0],
        10,
        stated_ebit=5594.0,
        stated_book_equity=17869.0,
    )
    amgn_post = build_macro_snapshot(
        "accounting_cleanup",
        {"company": "AMGN", "amort_life": 10, "post_asc842": True},
    )
    dm_amgn = _dm(amgn_post)
    assert dm_amgn["/computed/research_asset"] == expected_amgn.unamortized_research_asset == 13283.6
    assert dm_amgn["/computed/rd_current_amort"] == expected_amgn.current_amortization == 1694.1
    assert dm_amgn["/computed/rd_net_ebit_adj"] == expected_amgn.net_rd_adjustment == 1335.9
    assert dm_amgn["/computed/rd_adjusted_ebit"] == expected_amgn.adjusted_ebit == 6929.9
    assert dm_amgn["/computed/adjusted_book_equity"] == expected_amgn.adjusted_book_equity == 31152.6
    assert dm_amgn["/computed/stated_roic_pretax_pct"] == pytest.approx(25.44, abs=0.02)
    assert dm_amgn["/computed/rd_only_roic_pretax_pct"] == pytest.approx(19.65, abs=0.02)
    # Post-ASC 842: stated_debt already includes operating lease liabilities -> zero double-count.
    assert dm_amgn["/computed/adjusted_debt"] == dm_amgn["/computed/stated_debt"] == 9784.0

    # Nordstrom FY2019 post-ASC 842 lease cleanup (zero R&D, default 4.7% pre-tax cost of debt).
    jwn_post = build_macro_snapshot("accounting_cleanup", {"company": "JWN", "post_asc842": True})
    dm_jwn = _dm(jwn_post)
    assert dm_jwn["/computed/research_asset"] == 0.0
    assert dm_jwn["/computed/stated_debt"] == 4795.0
    assert dm_jwn["/computed/adjusted_debt"] == 4795.0
    assert dm_jwn["/computed/lease_pv"] == 2119.0
    assert dm_jwn["/computed/lease_ebit_uplift"] == pytest.approx(99.59, abs=0.02)
    assert dm_jwn["/computed/combined_adjusted_ebit"] == pytest.approx(883.59, abs=0.02)

    # Pre-ASC 842 legacy toggle adds discounted lease PV on top of stated debt (demonstrates double-count trap).
    jwn_pre = build_macro_snapshot("accounting_cleanup", {"company": "JWN", "post_asc842": False})
    assert float(_dm(jwn_pre)["/computed/adjusted_debt"]) > float(_dm(jwn_pre)["/computed/stated_debt"])

    # NVIDIA FY2026 5-yr R&D matches finance_golden.json `rd_capitalization_nvda_5yr`.
    nvda_snap = build_macro_snapshot("accounting_cleanup", {"company": "NVDA", "amort_life": 5})
    assert _dm(nvda_snap)["/computed/research_asset"] == 38022.4


def test_ratio_stress_macro_matches_golden_all_in_coverage_and_revenue_stress() -> None:
    base = build_macro_snapshot("ratio_stress", {"company": "KO", "revenue_shock_pct": 0.0})
    stressed = build_macro_snapshot(
        "ratio_stress",
        {"company": "KO", "revenue_shock_pct": -20.0, "interest_rate_bump_bps": 200.0},
    )
    dm_base = _dm(base)
    dm_stress = _dm(stressed)
    assert float(dm_stress["/computed/stressed_op_margin_pct"]) < float(dm_base["/computed/base_op_margin_pct"])
    assert float(dm_stress["/computed/stressed_all_in_coverage"]) < float(dm_base["/computed/base_all_in_coverage"])
    assert float(dm_stress["/computed/degree_of_operating_leverage"]) > 1.0

    # CMG FY2025 golden parity (`accounting_ratios_cmg_zero_bond_interest` + `-20%` revenue stress).
    cmg = build_macro_snapshot("ratio_stress", {"company": "CMG"})
    dm_cmg = _dm(cmg)
    assert dm_cmg["/computed/stated_interest_coverage"] == "N/A"
    assert dm_cmg["/computed/base_all_in_coverage"] == 7.96

    cmg_down = build_macro_snapshot("ratio_stress", {"company": "CMG", "revenue_shock_pct": -20.0})
    dm_cmg_down = _dm(cmg_down)
    assert dm_cmg_down["/computed/stressed_all_in_coverage"] == 3.63


def test_lab_workspace_macro_matches_golden_lab1_1_and_lab1_2_and_cognitive_caps() -> None:
    # Costco FY2026 audited golden parity (from content/datasets/real_world_lab_library.json).
    cost_lab = build_macro_snapshot("lab_workspace", {"lab_id": "lab_1_1", "company": "COST"})
    assert cost_lab.mode == "lab"
    dm_cost = _dm(cost_lab)
    assert dm_cost["/computed/fcf"] == 9382.0
    assert dm_cost["/computed/fcf_ex_sbc"] == 8458.0
    assert dm_cost["/computed/fcf_ex_rsu_tax"] == 9021.0
    assert dm_cost["/computed/fcf_to_ni_pct"] == 101.69
    assert dm_cost["/computed/basis_a_roic_pct"] == 42.58
    assert dm_cost["/computed/basis_b_roic_pct"] == 35.65
    assert dm_cost["/computed/roic_basis_shift_pp"] == -6.93
    assert dm_cost["/computed/all_in_coverage"] == 51.53
    assert dm_cost["/computed/cash_reconciles"] is True

    # Chipotle FY2025 audited golden parity (Basis A 83.04% -> Basis B 21.57%, payout exceeds FCF, all-in cov 7.96x -> 3.63x).
    cmg_lab = build_macro_snapshot("lab_workspace", {"lab_id": "lab_1_2", "company": "CMG"})
    dm_cmg = _dm(cmg_lab)
    assert dm_cmg["/computed/fcf"] == 1447.59
    assert dm_cmg["/computed/fcf_ex_sbc"] == 1328.05
    assert dm_cmg["/computed/fcf_ex_rsu_tax"] == 1398.13
    assert dm_cmg["/computed/basis_a_roic_pct"] == 83.04
    assert dm_cmg["/computed/basis_b_roic_pct"] == 21.57
    assert dm_cmg["/computed/roic_basis_shift_pp"] == -61.47
    assert dm_cmg["/computed/roic_after_tax_pct"] == 21.57
    assert dm_cmg["/computed/all_in_coverage"] == 7.96
    assert dm_cmg["/computed/payout_funding_gap"] == 977.93
    assert dm_cmg["/computed/payout_exceeds_fcf"] is True
    assert dm_cmg["/computed/cash_reconciles"] is True

    cmg_basis_a = build_macro_snapshot("lab_workspace", {"lab_id": "lab_1_2", "company": "CMG", "post_asc842": False})
    assert _dm(cmg_basis_a)["/computed/roic_after_tax_pct"] == 83.04
    assert _dm(cmg_basis_a)["/computed/all_in_coverage"] == "N/A"

    cmg_down = build_macro_snapshot(
        "lab_workspace",
        {"lab_id": "lab_1_2", "company": "CMG", "scenario_preset": "Downside -20%"},
    )
    assert _dm(cmg_down)["/computed/all_in_coverage"] == 3.63

    # Lab cognitive caps: DecisionPrompt (3 evidence paths), taggable ComparisonTable, <= 6 controls with preset.
    decisions = [c for c in cost_lab.components if isinstance(c, DecisionPrompt)]
    tables = [c for c in cost_lab.components if isinstance(c, ComparisonTable)]
    controls = [c for c in cost_lab.components if isinstance(c, ControlGroup)]
    assert len(decisions) == 1
    assert len(decisions[0].evidence_paths) == 3
    assert len(tables) == 1
    assert any(row.taggable for row in tables[0].rows)
    all_ctrls = [ctrl for grp in controls for ctrl in grp.controls]
    assert len(all_ctrls) <= 6
    assert any(ctrl.control_kind == "preset" for ctrl in all_ctrls)

    for company in ("COST", "CMG", "PG", "MSFT", "LLY", "NVDA", "XOM", "DAL"):
        for lab_id in ("lab_1_1", "lab_1_2"):
            snap = build_macro_snapshot(
                "lab_workspace",
                {"lab_id": lab_id, "company": company, "scenario_preset": "Downside -20%"},
            )
            validate_snapshot(snap)

    with pytest.raises(VisualValidationError):
        build_macro_snapshot("lab_workspace", {"company": "INVALID_TICKER"})
    with pytest.raises(VisualValidationError):
        build_macro_snapshot("lab_workspace", {"company": "COST", "revenue_shock_pct": 10.0})


def test_class1_step_openers_cover_all_12_sessions_36_rungs_and_single_company_rule() -> None:
    expected_sessions = (
        "session.1_00_preview",
        "session.1_01_financial_statements_overview",
        "session.1_02_income_statements",
        "session.1_02a_income_statements_illustrations",
        "session.1_03_balance_sheets",
        "session.1_03a_balance_sheets_illustrations",
        "session.1_04_cashflow_statements",
        "session.1_04a_cashflow_statements_illustrations",
        "session.1_05_accounting_inconsistencies",
        "session.1_05a_accounting_inconsistencies_illustrations",
        "session.1_06_financial_ratios",
        "session.1_06a_financial_ratios_illustrations",
    )
    assert len(CLASS1_STEP_OPENERS) == 36
    assert len(list_step_openers()) == 36

    for sid in expected_sessions:
        per_session = list_step_openers(sid)
        assert [s.rung for s in per_session] == [1, 2, 3]
        for spec in per_session:
            resolved = resolve_step_opener(sid, spec.rung, starter_macro=spec.starter_macro)
            assert resolved == spec
            snap = build_step_opener_snapshot(sid, spec.rung, starter_macro=spec.starter_macro)
            assert snap.mode == "lesson"
            validate_snapshot(snap)
            envelopes = build_step_opener_envelopes(sid, spec.rung, starter_macro=spec.starter_macro)
            assert apply_envelopes(envelopes)[snap.surface_id] == snap

    # Lesson 1.00 uses Neighborhood Clinic only (zero SEC filings across all 3 rungs).
    for spec in list_step_openers("session.1_00_preview"):
        assert spec.starter_macro == "clinic_scenario"

    # All 5 Illustrations lessons open single-company on R1 & R2 and introduce contrast only on R3.
    illustrations = (
        "session.1_02a_income_statements_illustrations",
        "session.1_03a_balance_sheets_illustrations",
        "session.1_04a_cashflow_statements_illustrations",
        "session.1_05a_accounting_inconsistencies_illustrations",
        "session.1_06a_financial_ratios_illustrations",
    )
    for sid in illustrations:
        r1 = resolve_step_opener(sid, 1)
        r2 = resolve_step_opener(sid, 2)
        r3 = resolve_step_opener(sid, 3)
        assert r1.single_company_only is True
        assert r2.single_company_only is True
        assert r3.single_company_only is False
        for early in (r1, r2):
            if early.starter_macro == "three_statements":
                assert early.params["compare_with"] == "NONE"

    # Overrides & error handling.
    overridden = build_step_opener_snapshot("session.1_00_preview", 2, overrides={"collect_invoice": True})
    assert _dm(overridden)["/computed/accounts_receivable"] == 0.0

    with pytest.raises(UnknownStepOpenerError):
        resolve_step_opener("session.9_99_missing", 1)
    with pytest.raises(UnknownStepOpenerError):
        resolve_step_opener("session.1_00_preview", 1, starter_macro="three_statements")
