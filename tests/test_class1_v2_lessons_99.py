"""Dedicated verification suite for Ticket #99: Class 1 v2_ladder lessons (1_05, 1_05a, 1_06, 1_06a)."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from agent.plain_language import find_internal_terms
from assessment.item_bank import load_seed_items
from core.domain import Lesson, Objective, Session
from core.domain.visuals import ControlGroup, VisualStage
from core.finance import (
    compute_accounting_ratios,
    compute_lease_capitalization,
    compute_rd_capitalization,
    compute_revenue_stress,
)
from core.lab_milestones import lab_milestone_by_id
from core.loader import _SessionBundleSeed, load_concept_graph, load_curriculum
from core.progression import compute_curriculum_progression, ordered_catalog_sessions
from visuals.builders.company_data import STATEMENT_BASELINES, compute_baseline_income_and_bs
from visuals.envelopes import apply_envelopes
from visuals.step_openers import build_step_opener_envelopes, build_step_opener_snapshot, resolve_step_opener
from visuals.validator import validate_snapshot

REPO_ROOT = Path(__file__).resolve().parents[1]
TRACK1_PATH = REPO_ROOT / "content" / "sessions" / "track_1_accounting.json"
STATEMENTS_PATH = REPO_ROOT / "content" / "datasets" / "real_statements.json"
BANNED_JARGON_PATH = REPO_ROOT / "web" / "src" / "copy" / "bannedJargon.json"

TICKET_99_SESSIONS: tuple[str, ...] = (
    "session.1_05_accounting_inconsistencies",
    "session.1_05a_accounting_inconsistencies_illustrations",
    "session.1_06_financial_ratios",
    "session.1_06a_financial_ratios_illustrations",
)

EXPECTED_MACROS: dict[str, str] = {
    "session.1_05_accounting_inconsistencies": "accounting_cleanup",
    "session.1_05a_accounting_inconsistencies_illustrations": "accounting_cleanup",
    "session.1_06_financial_ratios": "ratio_stress",
    "session.1_06a_financial_ratios_illustrations": "ratio_stress",
}

GAMIFICATION_RE = re.compile(
    r"\b(streaks?|badges?|leaderboards?|points|countdown|timers?|xp|gamif\w*)\b", re.IGNORECASE
)
DEBRIS_RE = re.compile(r"EsImaIng|ObjecFves|https?://|www\.|[\ufffd\xad]", re.IGNORECASE)
LEAK_RE = re.compile(r"\b(google|alphabet|navistar)\b", re.IGNORECASE)


def _load_track1_bundles() -> dict[str, dict[str, Any]]:
    raw = json.loads(TRACK1_PATH.read_text(encoding="utf-8"))
    bundles: dict[str, dict[str, Any]] = {}
    for module_entry in raw["modules"]:
        for bundle in module_entry["sessions"]:
            bundles[bundle["session"]["session_id"]] = bundle
    return bundles


def _load_real_statements() -> dict[str, Any]:
    data: dict[str, Any] = json.loads(STATEMENTS_PATH.read_text(encoding="utf-8"))
    return data


def _statement_row(company: dict[str, Any], statement_id: str, key: str) -> list[float | None]:
    for stmt in company["statements"]:
        if stmt["id"] == statement_id:
            for row in stmt["rows"]:
                if row["key"] == key:
                    vals: list[float | None] = row["values"]
                    return vals
    raise KeyError(f"{company['ticker']}.{statement_id}.{key}")


def _data_map(snapshot: Any) -> dict[str, Any]:
    return {entry.path: entry.value for entry in snapshot.data_model}


def _bundle_prose_strings(bundle: dict[str, Any]) -> list[tuple[str, str]]:
    """Collect every learner-facing prose string in a session bundle (skipping technical IDs)."""
    skip_keys = {
        "session_id",
        "module_id",
        "track_id",
        "lesson_id",
        "objective_id",
        "objective_ids",
        "goal_id",
        "practice_id",
        "concept_id",
        "concept_ids",
        "callbacks",
        "pedagogy_version",
        "starter_macro",
    }
    found: list[tuple[str, str]] = []

    def walk(node: Any, path: str) -> None:
        if isinstance(node, str):
            found.append((path, node))
        elif isinstance(node, dict):
            for key, value in node.items():
                if key in skip_keys:
                    continue
                walk(value, f"{path}.{key}")
        elif isinstance(node, list):
            for idx, item in enumerate(node):
                walk(item, f"{path}[{idx}]")

    walk(bundle, bundle["session"]["session_id"])
    return found


def test_ticket_99_lessons_validate_against_domain_schemas_and_concept_graph() -> None:
    """All 4 #99 sessions validate strictly as v2_ladder Session/Objective/Lesson bundles with complete DAG coverage."""
    bundles = _load_track1_bundles()
    catalog = load_curriculum()
    graph = load_concept_graph()

    for sid in TICKET_99_SESSIONS:
        raw_bundle = bundles[sid]
        parsed = _SessionBundleSeed.model_validate(raw_bundle)
        session = Session.model_validate(raw_bundle["session"])
        objectives = [Objective.model_validate(o) for o in raw_bundle["objectives"]]
        lesson = Lesson.model_validate(raw_bundle["lesson"])

        assert parsed.session == session
        assert parsed.objectives == objectives
        assert parsed.lesson == lesson
        assert catalog.get_session(sid) == session
        assert catalog.get_lesson(sid) == lesson

        assert lesson.pedagogy_version == "v2_ladder"
        assert lesson.beats == []
        assert [r.rung for r in lesson.rungs] == [1, 2, 3]
        assert 2 <= len(lesson.learning_goals) <= 4
        assert 1 <= len(lesson.optional_practice) <= 2

        objective_ids = {o.objective_id for o in objectives}
        objective_concepts = {cid for o in objectives for cid in o.concept_ids}
        rung_concepts: set[str] = set()
        for rung in lesson.rungs:
            assert rung.starter_macro == EXPECTED_MACROS[sid]
            for cid in rung.concept_ids:
                graph.get(cid)
                rung_concepts.add(cid)
        assert objective_concepts <= rung_concepts, f"{sid} missing objective concepts in rungs"

        for goal in lesson.learning_goals:
            assert goal.objective_id in objective_ids
            graph.get(goal.concept_id)

        practice_ids = [p.practice_id for p in lesson.optional_practice]
        assert len(set(practice_ids)) == len(practice_ids)
        for prac in lesson.optional_practice:
            graph.get(prac.concept_id)
            assert prac.choices is not None and len(prac.choices) == 4
            assert len(set(prac.choices)) == 4
            assert prac.correct_choice in prac.choices

    # Classes 2-7 remain untouched on v1_beats.
    for session in catalog.sessions:
        if session.track_id != "track.1_accounting":
            assert catalog.get_lesson(session.session_id).pedagogy_version == "v1_beats"


def test_ticket_99_twelve_step_openers_resolve_validate_and_respect_visual_budget() -> None:
    """All 12 (session_id, rung, starter_macro) openers resolve, pass A2UI validation, and keep <=4 blocks & <=3 controls."""
    catalog = load_curriculum()
    checked = 0
    for sid in TICKET_99_SESSIONS:
        lesson = catalog.get_lesson(sid)
        for rung in lesson.rungs:
            spec = resolve_step_opener(sid, rung.rung, starter_macro=rung.starter_macro)
            assert spec.starter_macro == EXPECTED_MACROS[sid]
            snap = build_step_opener_snapshot(sid, rung.rung, starter_macro=rung.starter_macro)
            assert snap.mode == "lesson"
            validate_snapshot(snap)
            envelopes = build_step_opener_envelopes(sid, rung.rung, starter_macro=rung.starter_macro)
            assert apply_envelopes(envelopes)[snap.surface_id] == snap

            stages = [c for c in snap.components if isinstance(c, VisualStage)]
            stage_blocks = [child_id for st in stages for child_id in st.children]
            controls = [ctrl for c in snap.components if isinstance(c, ControlGroup) for ctrl in c.controls]
            assert 1 <= len(stage_blocks) <= 4, f"{sid} R{rung.rung} exceeded 4 stage blocks: {len(stage_blocks)}"
            assert 1 <= len(controls) <= 3, f"{sid} R{rung.rung} exceeded 3 controls: {len(controls)}"
            checked += 1

        if sid in (
            "session.1_05a_accounting_inconsistencies_illustrations",
            "session.1_06a_financial_ratios_illustrations",
        ):
            assert resolve_step_opener(sid, 1).single_company_only is True
            assert resolve_step_opener(sid, 2).single_company_only is True
            assert resolve_step_opener(sid, 3).single_company_only is False

    assert checked == 12


def test_amgen_rd_capitalization_and_nordstrom_post_asc842_match_core_finance_and_exhibits() -> None:
    """Amgen 5-yr/10-yr R&D and Nordstrom post-ASC 842 lease numbers match core/finance, exhibits, and openers."""
    rs = _load_real_statements()
    exhibits = rs["adjustments_exhibits"]
    catalog = load_curriculum()
    l_105 = catalog.get_lesson("session.1_05_accounting_inconsistencies")
    l_105a = catalog.get_lesson("session.1_05a_accounting_inconsistencies_illustrations")

    # --- Amgen 10-year R&D capitalization (1_05a) ---
    amgn_ex = exhibits["amgen_rd_capitalization"]
    rd10 = compute_rd_capitalization(
        amgn_ex["current_rd"],
        amgn_ex["past_rd_oldest_first"],
        amgn_ex["amort_life"],
        stated_ebit=amgn_ex["stated_ebit"],
        stated_book_equity=amgn_ex["stated_book_equity"],
    )
    assert rd10.unamortized_research_asset == 13283.6
    assert rd10.current_amortization == 1694.1
    assert rd10.net_rd_adjustment == 1335.9
    assert rd10.adjusted_ebit == 6929.9
    assert rd10.adjusted_book_equity == 31152.6

    stated_ic = amgn_ex["stated_invested_capital"]
    adj_ic = round(stated_ic + rd10.unamortized_research_asset, 2)
    assert round((amgn_ex["stated_ebit"] / stated_ic) * 100.0, 2) == 25.44
    assert round((rd10.adjusted_ebit / adj_ic) * 100.0, 2) == 19.65
    assert round((amgn_ex["stated_net_income"] / amgn_ex["stated_book_equity"]) * 100.0, 2) == 23.48
    assert (
        round(((amgn_ex["stated_net_income"] + rd10.net_rd_adjustment) / rd10.adjusted_book_equity) * 100.0, 2) == 17.76
    )

    snap_105a_r1 = _data_map(build_step_opener_snapshot("session.1_05a_accounting_inconsistencies_illustrations", 1))
    assert snap_105a_r1["/computed/research_asset"] == 13283.6
    assert snap_105a_r1["/computed/rd_current_amort"] == 1694.1
    assert snap_105a_r1["/computed/rd_adjusted_ebit"] == 6929.9
    assert snap_105a_r1["/computed/combined_adjusted_ebit"] == 6929.9
    assert snap_105a_r1["/computed/lease_pv"] == 0.0
    assert snap_105a_r1["/computed/adjusted_book_equity"] == 31152.6
    assert snap_105a_r1["/computed/stated_roic_pretax_pct"] == 25.44
    assert snap_105a_r1["/computed/rd_only_roic_pretax_pct"] == 19.65
    assert snap_105a_r1["/computed/adjusted_roic_pretax_pct"] == 19.65

    text_105a_r12 = f"{l_105a.rungs[0].summary} {l_105a.rungs[1].summary}"
    for token in (
        "$3,030.0M",
        "$1,694.1M",
        "$13,283.6M",
        "$6,929.9M",
        "$31,152.6M",
        "25.44%",
        "19.65%",
        "23.48%",
        "17.76%",
    ):
        assert token in text_105a_r12, f"Missing verified Amgen 10-yr figure {token} in 1_05a R1/R2"

    # --- Amgen 5-year R&D & post/pre-ASC 842 toggle (1_05) ---
    snap_105_r1 = _data_map(build_step_opener_snapshot("session.1_05_accounting_inconsistencies", 1))
    snap_105_r2 = _data_map(build_step_opener_snapshot("session.1_05_accounting_inconsistencies", 2))
    assert snap_105_r1["/computed/research_asset"] == 8993.6
    assert snap_105_r1["/computed/rd_adjusted_ebit"] == 6098.2
    assert snap_105_r1["/computed/combined_adjusted_ebit"] == 6098.2
    assert snap_105_r1["/computed/adjusted_book_equity"] == 26862.6
    assert snap_105_r1["/computed/adjusted_roic_pretax_pct"] == 19.69
    assert snap_105_r2["/inputs/post_asc842"] is False
    assert snap_105_r2["/computed/lease_pv"] == 0.0
    assert snap_105_r2["/computed/adjusted_debt"] == 9784.0
    assert snap_105_r2["/computed/adjusted_roic_pretax_pct"] == 19.69

    text_105_r12 = f"{l_105.rungs[0].summary} {l_105.rungs[1].summary}"
    for token in ("$8,993.6M", "$6,098.2M", "$26,862.6M", "25.44%", "19.69%"):
        assert token in text_105_r12, f"Missing verified Amgen 5-yr figure {token} in 1_05 R1/R2"

    # --- Nordstrom post-ASC 842 leases (zero double-count) ---
    jwn_ex = exhibits["nordstrom_post_asc842_leases"]
    assert jwn_ex["current_operating_lease_liability"] == 244.0
    assert jwn_ex["noncurrent_operating_lease_liability"] == 1875.0
    assert jwn_ex["current_operating_lease_liability"] + jwn_ex["noncurrent_operating_lease_liability"] == 2119.0
    assert jwn_ex["reported_operating_lease_liability"] == 2119.0
    assert jwn_ex["lt_debt"] == 2676.0
    assert jwn_ex["lt_debt"] + jwn_ex["reported_operating_lease_liability"] == 4795.0

    lease = compute_lease_capitalization(
        jwn_ex["annual_commitments"],
        jwn_ex["pre_tax_cost_of_debt_pct"],
        stated_debt=jwn_ex["stated_debt_incl_leases"],
        stated_ebit=jwn_ex["stated_ebit"],
        thereafter_commitment=jwn_ex["thereafter_commitment"],
        post_asc842=True,
        stated_debt_includes_operating_leases=True,
        reported_operating_lease_liability=jwn_ex["reported_operating_lease_liability"],
    )
    assert lease.pv_leases == 2119.0
    assert lease.adjusted_debt == 4795.0  # Zero double-count!
    assert lease.ebit_uplift == 99.59
    assert lease.adjusted_ebit == 883.59

    snap_jwn = _data_map(build_step_opener_snapshot("session.1_05a_accounting_inconsistencies_illustrations", 3))
    assert snap_jwn["/computed/lease_pv"] == 2119.0
    assert snap_jwn["/computed/adjusted_debt"] == 4795.0
    assert snap_jwn["/computed/lease_ebit_uplift"] == 99.59
    assert snap_jwn["/computed/combined_adjusted_ebit"] == 883.59
    assert snap_jwn["/computed/stated_roic_pretax_pct"] == 15.93
    assert snap_jwn["/computed/adjusted_roic_pretax_pct"] == 17.96

    for token in (
        "$244M",
        "$1,875M",
        "$2,119M",
        "$2,676M",
        "$4,795M",
        "+$99.59M",
        "$784.0M",
        "$883.59M",
        "15.93%",
        "17.96%",
    ):
        assert token in l_105a.rungs[2].summary, f"Missing Nordstrom post-ASC 842 figure {token} in 1_05a R3"


def test_peloton_sbc_netflix_content_and_global_taxes_match_real_statements() -> None:
    """Peloton SBC ($89.5M), Netflix content obligations ($19.49B vs $14.76B LT debt), and global tax rates match exhibits."""
    exhibits = _load_real_statements()["adjustments_exhibits"]
    catalog = load_curriculum()
    r3_text = catalog.get_lesson("session.1_05a_accounting_inconsistencies_illustrations").rungs[2].summary
    summary_105a = catalog.get_session("session.1_05a_accounting_inconsistencies_illustrations").summary

    # Peloton SBC isolation
    pton = exhibits["peloton_sbc_adjusted_ebitda"]
    assert pton["net_loss"] == -195.6
    assert pton["sbc"] == 89.5
    assert pton["reported_adjusted_ebitda"] == -71.3
    assert round(pton["reported_adjusted_ebitda"] - pton["sbc"], 1) == pton["adjusted_ebitda_ex_sbc"] == -160.8
    for token in ("-$195.6M", "-$71.3M", "$89.5M", "-$160.8M"):
        assert token in r3_text, f"Missing Peloton SBC figure {token} in 1_05a R3"

    # Netflix content obligations vs LT debt
    nflx = exhibits["netflix_content_obligations"]
    assert (
        round(nflx["on_balance_sheet_content_liabilities"] + nflx["off_balance_sheet_content_obligations"], 1)
        == nflx["total_content_obligations"]
    )
    assert round(nflx["total_content_obligations"] / 1_000_000, 2) == 19.49
    assert round(nflx["on_balance_sheet_content_liabilities"] / 1_000_000, 2) == 7.75
    assert round(nflx["off_balance_sheet_content_obligations"] / 1_000_000, 2) == 11.74
    assert round(nflx["lt_debt"] / 1_000_000, 2) == 14.76
    assert "$19.49B" in summary_105a
    for token in ("$19.49B", "$7.75B", "$11.74B", "$14.76B"):
        assert token in r3_text, f"Missing Netflix content figure {token} in 1_05a R3"

    # Global 6-company tax comparison
    taxes = {row["company"]: row for row in exhibits["global_tax_comparison"]["companies"]}
    assert taxes["Peloton"]["effective_tax_rate_pct"] == 0.0
    assert taxes["Netflix"]["effective_tax_rate_pct"] == 9.47
    assert taxes["Coca-Cola"]["effective_tax_rate_pct"] == 16.7
    assert taxes["Toyota"]["effective_tax_rate_pct"] == 28.88
    assert taxes["HSBC"]["effective_tax_rate_pct"] == 34.76
    assert taxes["Dr. Reddy's"]["effective_tax_rate_pct"] == -5.83
    for token in ("0.0%", "9.47%", "16.70%", "28.88%", "34.76%", "-5.83%"):
        assert token in r3_text, f"Missing global tax rate {token} in 1_05a R3"


def test_ko_and_nflx_ratio_stress_numbers_match_core_finance_and_real_statements() -> None:
    """KO and NFLX baseline + stressed ratios in 1_06 and 1_06a match core/finance, real_statements.json, and openers."""
    rs = _load_real_statements()
    companies = {c["ticker"]: c for c in rs["companies"]}
    catalog = load_curriculum()
    l_106 = catalog.get_lesson("session.1_06_financial_ratios")
    l_106a = catalog.get_lesson("session.1_06a_financial_ratios_illustrations")

    # Verify KO & NFLX direct real_statements.json ratios (Gross Margin, Current Ratio, OCF, Prior-Year ROE/ROIC).
    ko_rev = _statement_row(companies["KO"], "income_statement", "revenues")[-1]
    ko_gp = _statement_row(companies["KO"], "income_statement", "gross_profit")[-1]
    ko_ca = _statement_row(companies["KO"], "balance_sheet", "current_assets")[-1]
    ko_cl = _statement_row(companies["KO"], "balance_sheet", "current_liabilities")[-1]
    ko_ocf = _statement_row(companies["KO"], "cash_flow", "operating_cash_flow")[-1]
    assert ko_rev == 37266.0 and ko_gp == 22647.0 and ko_ocf == 10471.0
    assert round((ko_gp / ko_rev) * 100.0, 2) == 60.77
    assert ko_ca is not None and ko_cl is not None and round(ko_ca / ko_cl, 2) == 0.76

    nflx_ca = _statement_row(companies["NFLX"], "balance_sheet", "current_assets")[-1]
    nflx_cl = _statement_row(companies["NFLX"], "balance_sheet", "current_liabilities")[-1]
    nflx_ocf = _statement_row(companies["NFLX"], "cash_flow", "operating_cash_flow")[-1]
    assert nflx_ca is not None and nflx_cl is not None and round(nflx_ca / nflx_cl, 2) == 0.90
    assert nflx_ocf is not None and round(nflx_ocf / 1000.0, 1) == -2887.3

    # Verify core.finance compute_accounting_ratios & compute_revenue_stress match ratio_stress snapshots.
    for ticker, shock_pct, bump_bps, expected in (
        ("KO", 0.0, 0.0, (27.06, 15.95, 10.66, 10.66, 3.73, 2.29)),
        ("KO", -10.0, 200.0, (23.18, 12.29, 10.66, 4.32, 4.68, 2.29)),
        ("KO", -15.0, 200.0, (20.89, 10.46, 10.66, 3.67, 5.36, 2.29)),
        ("NFLX", 0.0, 0.0, (12.92, 13.61, 4.16, 4.16, 5.45, 6.05)),
        ("NFLX", -20.0, 200.0, (-3.41, -2.87, 4.16, -0.6, -33.1, 6.05)),
    ):
        b = STATEMENT_BASELINES[ticker]
        is_r, bs_r = compute_baseline_income_and_bs(b)
        costs = round(b.revenue - is_r.operating_income, 2)
        var = round(costs * b.variable_cost_share, 2)
        fix = round(costs - var, 2)
        stressed_int = b.interest_expense + bs_r.total_debt * (bump_bps / 10000.0)
        total_cash = b.cash + b.short_term_investments
        stress = compute_revenue_stress(
            b.revenue,
            var,
            fix,
            shock_pct=shock_pct,
            interest_expense=stressed_int,
            imputed_lease_interest=b.lease_imputed_interest,
        )
        base_ratios = compute_accounting_ratios(
            revenue=b.revenue,
            ebit=is_r.operating_income,
            net_income=is_r.net_income,
            depreciation=b.depreciation,
            interest_expense=b.interest_expense,
            tax_rate=b.tax_rate,
            book_equity=bs_r.book_equity,
            total_debt=bs_r.total_debt,
            cash=total_cash,
            imputed_lease_interest=b.lease_imputed_interest,
        )
        taxable = stress.stressed_ebit - stressed_int
        stressed_ni = taxable - max(0.0, taxable * b.tax_rate)
        stressed_ratios = compute_accounting_ratios(
            revenue=stress.stressed_revenue,
            ebit=stress.stressed_ebit,
            net_income=stressed_ni,
            depreciation=b.depreciation,
            interest_expense=stressed_int,
            tax_rate=b.tax_rate,
            book_equity=bs_r.book_equity,
            total_debt=bs_r.total_debt,
            cash=total_cash,
            imputed_lease_interest=b.lease_imputed_interest,
        )
        assert (
            stressed_ratios.operating_margin_pct,
            stressed_ratios.roic_after_tax_pct,
            base_ratios.interest_coverage,
            stressed_ratios.all_in_interest_coverage,
            stressed_ratios.debt_to_ebitda,
            stress.degree_of_operating_leverage,
        ) == expected

    # Verify opener snapshots align with exact tokens authored in 1_06 and 1_06a rungs.
    dm_106_r2 = _data_map(build_step_opener_snapshot("session.1_06_financial_ratios", 2))
    assert dm_106_r2["/computed/stressed_op_margin_pct"] == 23.18
    assert dm_106_r2["/computed/stressed_roic_pct"] == 12.29
    assert dm_106_r2["/computed/stressed_all_in_coverage"] == 4.32
    assert dm_106_r2["/computed/stressed_debt_to_ebitda"] == 4.68
    for token in ("27.06%", "23.18%", "15.95%", "12.29%", "3.73x", "4.68x", "10.66x", "4.32x", "2.29x"):
        assert token in l_106.rungs[1].summary

    dm_106a_r2 = _data_map(build_step_opener_snapshot("session.1_06a_financial_ratios_illustrations", 2))
    assert dm_106a_r2["/computed/stressed_op_margin_pct"] == 20.89
    assert dm_106a_r2["/computed/stressed_roic_pct"] == 10.46
    assert dm_106a_r2["/computed/stressed_all_in_coverage"] == 3.67
    assert dm_106a_r2["/computed/stressed_debt_to_ebitda"] == 5.36
    for token in ("20.89%", "10.46%", "5.36x", "3.67x", "2.29x"):
        assert token in l_106a.rungs[1].summary

    dm_106a_r3 = _data_map(build_step_opener_snapshot("session.1_06a_financial_ratios_illustrations", 3))
    assert dm_106a_r3["/computed/base_op_margin_pct"] == 12.92
    assert dm_106a_r3["/computed/base_roic_pct"] == 13.61
    assert dm_106a_r3["/computed/base_all_in_coverage"] == 4.16
    assert dm_106a_r3["/computed/stated_interest_coverage"] == 4.16
    assert dm_106a_r3["/computed/stressed_op_margin_pct"] == -3.41
    assert dm_106a_r3["/computed/stressed_roic_pct"] == -2.87
    assert dm_106a_r3["/computed/stressed_all_in_coverage"] == -0.6
    assert dm_106a_r3["/computed/degree_of_operating_leverage"] == 6.05
    for token in ("12.92%", "13.61%", "19.98%", "4.16x", "-$2,887.3M", "6.05x", "-3.41%", "-2.87%", "-0.60x"):
        assert token in l_106a.rungs[2].summary


def test_critical_1_06a_objective_preserved_and_gates_lab_1_2_unlock_handoff() -> None:
    """obj.1_06a_financial_ratios_illustrations remains critical=True and drives Lab 1.2 unlock & Class 2 gate."""
    catalog = load_curriculum()
    for sid in TICKET_99_SESSIONS[:-1]:
        assert all(not obj.critical for obj in catalog.get_objectives(sid))

    objs_106a = catalog.get_objectives("session.1_06a_financial_ratios_illustrations")
    assert len(objs_106a) == 1
    assert objs_106a[0].objective_id == "obj.1_06a_financial_ratios_illustrations"
    assert objs_106a[0].critical is True

    lab_1_2 = lab_milestone_by_id("lab.1_2")
    assert lab_1_2 is not None
    assert lab_1_2.after_session_id == "session.1_06a_financial_ratios_illustrations"
    assert lab_1_2.is_class_gate is True

    class1_sessions = [s.session_id for s in ordered_catalog_sessions(catalog) if s.track_id == "track.1_accounting"]
    before_106a = class1_sessions[:-1]
    assert before_106a[-1] == "session.1_06_financial_ratios"

    prog_before = compute_curriculum_progression(
        catalog,
        completed_session_ids=before_106a,
        enabled_lab_ids={"lab.1_2"},
    )
    assert prog_before.labs["lab.1_2"].unlocked is False
    assert prog_before.sessions["session.2_00_preview"].unlocked is False

    prog_after_106a = compute_curriculum_progression(
        catalog,
        completed_session_ids=class1_sessions,
        enabled_lab_ids={"lab.1_2"},
    )
    assert prog_after_106a.labs["lab.1_2"].unlocked is True
    assert prog_after_106a.sessions["session.2_00_preview"].unlocked is False

    prog_after_lab = compute_curriculum_progression(
        catalog,
        completed_session_ids=class1_sessions,
        completed_lab_ids={"lab.1_2"},
        enabled_lab_ids={"lab.1_2"},
    )
    assert prog_after_lab.sessions["session.2_00_preview"].unlocked is True


def test_ticket_99_copy_hygiene_zero_jargon_zero_leaks_zero_item_overlap_zero_forward_callbacks() -> None:
    """Zero banned jargon, zero Google/Alphabet/Navistar leaks, zero item-bank overlap, and zero forward callbacks."""
    bundles = _load_track1_bundles()
    banned = json.loads(BANNED_JARGON_PATH.read_text(encoding="utf-8"))
    banned_rules: list[tuple[str, str, re.Pattern[str]]] = []
    for tier, entries in banned["tiers"].items():
        for entry in entries:
            flags = 0 if entry.get("case_sensitive") else re.IGNORECASE
            banned_rules.append((tier, entry["id"], re.compile(entry["pattern"], flags)))

    catalog = load_curriculum()
    graph = load_concept_graph()
    track_order = {t.track_id: t.number for t in catalog.tracks}
    session_order = {s.session_id: (track_order[s.track_id], s.order) for s in catalog.sessions}

    # Verify zero overlap with track_1_items.json prompts/entities.
    items = load_seed_items(catalog)
    target_objectives = {f"obj.{sid.removeprefix('session.')}" for sid in TICKET_99_SESSIONS}
    item_prompts_norm = {
        re.sub(r"\s+", " ", it.prompt.strip().lower()) for it in items if it.objective_id in target_objectives
    }
    assert len(item_prompts_norm) == 20

    for sid in TICKET_99_SESSIONS:
        bundle = bundles[sid]
        session = catalog.get_session(sid)

        # Zero forward callbacks.
        cur_pos = session_order[sid]
        for cb_id in session.callbacks:
            cb_concept = graph.get(cb_id)
            assert cb_concept.introduced_in_session_id is not None
            assert session_order[cb_concept.introduced_in_session_id] < cur_pos

        # Check every prose string in the bundle.
        for path, text in _bundle_prose_strings(bundle):
            assert not find_internal_terms(text), f"Internal term in {path}: {text!r}"
            assert not LEAK_RE.search(text), f"Assessment leak (Google/Alphabet/Navistar) in {path}: {text!r}"
            assert not GAMIFICATION_RE.search(text), f"Gamification copy in {path}: {text!r}"
            assert not DEBRIS_RE.search(text), f"PDF/URL debris in {path}: {text!r}"
            for tier, rule_id, pattern in banned_rules:
                assert not pattern.search(text), f"Banned jargon ({tier}:{rule_id}) in {path}: {text!r}"

        # Optional practice never duplicates track_1_items.json prompts or leaked post-class test fixtures.
        for prac in catalog.get_lesson(sid).optional_practice:
            norm = re.sub(r"\s+", " ", prac.prompt.strip().lower())
            assert norm not in item_prompts_norm
            assert "$26,018" not in prac.prompt
            assert "$374.00" not in prac.prompt
            assert not LEAK_RE.search(prac.prompt)
