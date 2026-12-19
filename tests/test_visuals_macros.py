"""Tests for @macro registry and all 7 deterministic Class 1 & Lab A2UI surface builders."""

from __future__ import annotations

import pytest

from core.domain import (
    ComparisonTable,
    ControlGroup,
    DecisionPrompt,
    VisualSurfaceSnapshot,
)
from core.finance import compute_rd_capitalization
from visuals import (
    INITIAL_MACRO_NAMES,
    UnknownMacroError,
    VisualValidationError,
    apply_envelopes,
    build_macro_envelopes,
    build_macro_snapshot,
    get_macro,
    list_macros,
    snapshot_to_envelopes,
    validate_snapshot,
)


def _dm(snap: VisualSurfaceSnapshot) -> dict[str, object]:
    return {entry.path: entry.value for entry in snap.data_model}


def test_macro_registry_contains_all_7_initial_macros_and_round_trips_wire_envelopes() -> None:
    specs = list_macros()
    names = [spec.name for spec in specs]
    assert set(INITIAL_MACRO_NAMES).issubset(set(names))
    assert len(names) == len(INITIAL_MACRO_NAMES)

    for name in INITIAL_MACRO_NAMES:
        spec = get_macro(name)
        assert spec.title
        assert spec.summary
        snap = build_macro_snapshot(name)
        validate_snapshot(snap)
        envelopes = build_macro_envelopes(name)
        assert envelopes == snapshot_to_envelopes(snap)
        rebuilt = apply_envelopes(envelopes)
        assert rebuilt[snap.surface_id] == snap

    with pytest.raises(UnknownMacroError, match="nonexistent_macro"):
        build_macro_snapshot("nonexistent_macro")


def test_clinic_scenario_macro_cash_vs_profit_and_invoice_collection() -> None:
    unpaid = build_macro_snapshot("clinic_scenario")
    dm_unpaid = _dm(unpaid)
    assert dm_unpaid["/computed/revenue"] == 30000.0
    assert dm_unpaid["/computed/net_income"] == 18000.0
    assert dm_unpaid["/computed/accounts_receivable"] == 20000.0
    assert dm_unpaid["/computed/operating_cash_flow"] == -2000.0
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
    # Q1: rev 30k, opex 12k, dep 3.75k -> NI = 14,250; AR build 15k + CapEx 15k -> FCF = -12,000.
    assert dm["/computed/q1_net_income"] == 14250.0
    assert dm["/computed/q1_fcf"] == -12000.0
    # 4-quarter cumulative NI == 4-quarter cumulative FCF == 90,000 - 15,000 = 75,000!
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
                "card.dividends": "Income Statement",  # intentionally wrong
            },
        },
    )
    dm1 = _dm(scored)
    assert dm1["/computed/sorted_count"] == 6
    assert dm1["/computed/correct_count"] == 5
    assert dm1["/computed/accuracy_pct"] == pytest.approx(83.33, abs=0.05)

    nflx = build_macro_snapshot("statement_sorter", {"preset": "NFLX"})
    assert _dm(nflx)["/computed/total_cards"] == 6


def test_accounting_cleanup_macro_rd_capitalization_and_post_asc842_no_double_count() -> None:
    expected_rd = compute_rd_capitalization(
        4116.0,
        [3840.0, 3737.0, 3562.0, 3840.0, 4070.0],
        5,
        stated_ebit=9665.0,
        stated_book_equity=9673.0,
    )
    post_snap = build_macro_snapshot(
        "accounting_cleanup",
        {"company": "AMGN", "amort_life": 5, "post_asc842": True},
    )
    dm_post = _dm(post_snap)
    assert dm_post["/computed/research_asset"] == expected_rd.unamortized_research_asset
    assert dm_post["/computed/rd_net_ebit_adj"] == expected_rd.net_rd_adjustment
    assert dm_post["/computed/adjusted_book_equity"] == expected_rd.adjusted_book_equity
    # Post-ASC 842: lease liabilities are already on the balance sheet -> no double-counting onto debt!
    assert dm_post["/computed/adjusted_debt"] == dm_post["/computed/stated_debt"]

    pre_snap = build_macro_snapshot(
        "accounting_cleanup",
        {"company": "AMGN", "amort_life": 5, "post_asc842": False},
    )
    dm_pre = _dm(pre_snap)
    assert float(dm_pre["/computed/adjusted_debt"]) > float(dm_pre["/computed/stated_debt"])

    nvda_snap = build_macro_snapshot("accounting_cleanup", {"company": "NVDA", "amort_life": 5})
    assert float(_dm(nvda_snap)["/computed/research_asset"]) > 18497.0


def test_ratio_stress_macro_computes_shock_and_handles_debt_free_lease_company() -> None:
    base = build_macro_snapshot("ratio_stress", {"company": "KO", "revenue_shock_pct": 0.0})
    stressed = build_macro_snapshot(
        "ratio_stress",
        {"company": "KO", "revenue_shock_pct": -20.0, "interest_rate_bump_bps": 200.0},
    )
    dm_base = _dm(base)
    dm_stress = _dm(stressed)
    assert float(dm_stress["/computed/stressed_op_margin_pct"]) < float(dm_base["/computed/base_op_margin_pct"])
    assert float(dm_stress["/computed/stressed_all_in_coverage"]) < float(dm_base["/computed/base_all_in_coverage"])

    # CMG has zero financial debt (stated interest = 0) but $5,075.8M ASC 842 leases ($278.1M imputed interest).
    cmg = build_macro_snapshot("ratio_stress", {"company": "CMG"})
    dm_cmg = _dm(cmg)
    assert dm_cmg["/computed/stated_interest_coverage"] == "N/A"
    assert dm_cmg["/computed/base_all_in_coverage"] == pytest.approx(6.96, abs=0.05)


def test_lab_workspace_macro_meets_lab_caps_and_real_sec_diagnostics() -> None:
    cost_lab = build_macro_snapshot("lab_workspace", {"lab_id": "lab_1_1", "company": "COST"})
    assert cost_lab.mode == "lab"
    dm = _dm(cost_lab)
    # Costco FY2025: OCF 15817 - CapEx 6435 = 9382 FCF; FCF ex-SBC = 9382 - 924 = 8458.
    assert dm["/computed/fcf"] == 9382.0
    assert dm["/computed/fcf_ex_sbc"] == 8458.0
    assert dm["/computed/fcf_to_ni_pct"] == pytest.approx(9382.0 / 9226.0 * 100.0, abs=0.1)

    # Lab workspace must have DecisionPrompt, taggable ComparisonTable, and preset ControlGroup <= 6 controls.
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

    # All 4 real-world starter companies & Lab 1.2 validate cleanly.
    for company in ("COST", "NVDA", "XOM", "CMG"):
        for lab_id in ("lab_1_1", "lab_1_2"):
            snap = build_macro_snapshot(
                "lab_workspace",
                {"lab_id": lab_id, "company": company, "scenario_preset": "Downside -20%"},
            )
            validate_snapshot(snap)

    # Invalid param value raises VisualValidationError cleanly.
    with pytest.raises(VisualValidationError):
        build_macro_snapshot("lab_workspace", {"company": "INVALID_TICKER"})
