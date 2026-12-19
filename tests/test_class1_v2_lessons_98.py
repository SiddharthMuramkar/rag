"""End-to-end verification for Ticket #98 Class 1 Core Statements v2_ladder lessons."""

from __future__ import annotations

import json
import re
import shutil
from pathlib import Path
from typing import Any

import pytest

from agent.plain_language import find_internal_terms
from assessment.item_bank import load_seed_items
from core.dag import UnknownConceptError
from core.loader import load_curriculum
from visuals.step_openers import (
    build_step_opener_envelopes,
    build_step_opener_snapshot,
    resolve_step_opener,
)
from visuals.validator import validate_snapshot

REPO_ROOT = Path(__file__).resolve().parents[1]
CONTENT_DIR = REPO_ROOT / "content"
REAL_STATEMENTS_PATH = CONTENT_DIR / "datasets" / "real_statements.json"
TRACK1_ITEMS_PATH = CONTENT_DIR / "items" / "track_1_items.json"
BANNED_JARGON_PATH = REPO_ROOT / "web" / "src" / "copy" / "bannedJargon.json"

TICKET_98_SESSIONS: tuple[str, ...] = (
    "session.1_01_financial_statements_overview",
    "session.1_02a_income_statements_illustrations",
    "session.1_03_balance_sheets",
    "session.1_03a_balance_sheets_illustrations",
    "session.1_04_cashflow_statements",
    "session.1_04a_cashflow_statements_illustrations",
)

ILLUSTRATION_SESSIONS: dict[str, tuple[str, str, str]] = {
    "session.1_02a_income_statements_illustrations": ("PTON", "PTON", "KO"),
    "session.1_03a_balance_sheets_illustrations": ("PTON", "NFLX", "NFLX"),
    "session.1_04a_cashflow_statements_illustrations": ("NFLX", "NFLX", "KO"),
}

TICKET_97_RESERVED_SESSIONS: tuple[str, ...] = (
    "session.1_00_preview",
    "session.1_02_income_statements",
)


def _iter_lesson_text(lesson: Any) -> list[tuple[str, str]]:
    rows: list[tuple[str, str]] = []
    for rung in lesson.rungs:
        rows.append((f"R{rung.rung}.title", rung.title))
        rows.append((f"R{rung.rung}.guiding_question", rung.guiding_question))
        rows.append((f"R{rung.rung}.summary", rung.summary))
    for goal in lesson.learning_goals:
        rows.append((f"{goal.goal_id}.statement", goal.statement))
        rows.append((f"{goal.goal_id}.evidence_hint", goal.evidence_hint))
    for practice in lesson.optional_practice:
        rows.append((f"{practice.practice_id}.prompt", practice.prompt))
        rows.append((f"{practice.practice_id}.expected_idea", practice.expected_idea))
        for idx, choice in enumerate(practice.choices or ()):
            rows.append((f"{practice.practice_id}.choice[{idx}]", choice))
    return rows


def _load_latest_statements() -> dict[str, dict[str, dict[str, float]]]:
    """Return {ticker: {statement_id: {row_key: latest_period_value}}} from audited real_statements.json."""
    raw = json.loads(REAL_STATEMENTS_PATH.read_text(encoding="utf-8"))
    out: dict[str, dict[str, dict[str, float]]] = {}
    for company in raw["companies"]:
        by_stmt: dict[str, dict[str, float]] = {}
        for stmt in company["statements"]:
            rows: dict[str, float] = {}
            for row in stmt["rows"]:
                val = row["values"][-1]
                if isinstance(val, (int, float)):
                    rows[row["key"]] = float(val)
            by_stmt[stmt["id"]] = rows
        out[company["ticker"]] = by_stmt
    return out


def test_ticket_98_lessons_structure_and_ticket_97_isolation() -> None:
    """All Class 1 Track 1 sessions (Ticket #97 1_00/1_02 + Ticket #98) are valid v2_ladder lessons."""
    catalog = load_curriculum(CONTENT_DIR)
    for sid in TICKET_97_RESERVED_SESSIONS:
        lesson = catalog.get_lesson(sid)
        assert lesson.pedagogy_version == "v2_ladder", f"{sid} migrated to v2_ladder in #97"
        assert lesson.beats == []
        assert [r.rung for r in lesson.rungs] == [1, 2, 3]

    for sid in TICKET_98_SESSIONS:
        session = catalog.get_session(sid)
        lesson = catalog.get_lesson(sid)
        obj_ids = {o.objective_id for o in catalog.get_objectives(sid)}
        assert lesson.pedagogy_version == "v2_ladder"
        assert lesson.beats == []
        assert [r.rung for r in lesson.rungs] == [1, 2, 3]
        assert 2 <= len(lesson.learning_goals) <= 4
        assert {g.objective_id for g in lesson.learning_goals}.issubset(obj_ids)
        for rung in lesson.rungs:
            assert rung.starter_macro is not None
            assert rung.concept_ids
            assert rung.title.strip()
            assert rung.guiding_question.strip()
            assert rung.summary.strip()
        if session.has_test:
            assert len(lesson.optional_practice) == 2
            for practice in lesson.optional_practice:
                assert practice.choices is not None and len(practice.choices) >= 3
                assert practice.correct_choice in practice.choices
        else:
            assert sid == "session.1_01_financial_statements_overview"
            assert lesson.optional_practice == []


def test_ticket_98_step_openers_resolve_validate_and_respect_caps() -> None:
    """Every (session_id, rung, starter_macro) in Ticket #98 resolves, builds, validates, and respects cognitive caps."""
    catalog = load_curriculum(CONTENT_DIR)
    for sid in TICKET_98_SESSIONS:
        lesson = catalog.get_lesson(sid)
        for rung in lesson.rungs:
            spec = resolve_step_opener(sid, rung.rung, starter_macro=rung.starter_macro)
            assert spec.starter_macro == rung.starter_macro
            snap = build_step_opener_snapshot(sid, rung.rung, starter_macro=rung.starter_macro)
            validate_snapshot(snap)
            assert snap.mode == "lesson"
            child_blocks = [c for c in snap.components if c.component != "VisualStage"]
            assert len(child_blocks) <= 4
            envelopes = build_step_opener_envelopes(sid, rung.rung, starter_macro=rung.starter_macro)
            assert [env.kind for env in envelopes[:2]] == ["createSurface", "updateComponents"]


def test_illustration_lessons_enforce_single_company_openings_and_r3_contrast() -> None:
    """1_02a, 1_03a, and 1_04a open single-company on R1-R2 and introduce multi-company contrast only on R3."""
    catalog = load_curriculum(CONTENT_DIR)
    for sid, (r1_ticker, r2_ticker, r3_peer) in ILLUSTRATION_SESSIONS.items():
        lesson = catalog.get_lesson(sid)
        spec1 = resolve_step_opener(sid, 1, starter_macro=lesson.rungs[0].starter_macro)
        spec2 = resolve_step_opener(sid, 2, starter_macro=lesson.rungs[1].starter_macro)
        spec3 = resolve_step_opener(sid, 3, starter_macro=lesson.rungs[2].starter_macro)

        assert spec1.single_company_only is True
        assert spec2.single_company_only is True
        assert spec3.single_company_only is False

        assert spec1.params.get("company") == r1_ticker
        assert spec1.params.get("compare_with") == "NONE"

        if spec2.starter_macro == "three_statements":
            assert spec2.params.get("company") == r2_ticker
            assert spec2.params.get("compare_with") == "NONE"
            snap2 = build_step_opener_snapshot(sid, 2, starter_macro=spec2.starter_macro)
            dm2 = {entry.path: entry.value for entry in snap2.data_model}
            assert dm2["/inputs/compare_with"] == "NONE"
        else:
            assert spec2.starter_macro == "statement_sorter"
            assert spec2.params.get("preset") == r2_ticker

        assert spec3.starter_macro == "three_statements"
        assert spec3.params.get("compare_with") == r3_peer


def test_audited_peloton_netflix_and_coca_cola_figures_match_real_statements() -> None:
    """Audited numbers in the 6 lessons align with content/datasets/real_statements.json and deterministic @macros."""
    catalog = load_curriculum(CONTENT_DIR)
    stmts = _load_latest_statements()
    ko_is, ko_bs, ko_cf = stmts["KO"]["income_statement"], stmts["KO"]["balance_sheet"], stmts["KO"]["cash_flow"]
    pt_is, pt_bs, pt_cf = stmts["PTON"]["income_statement"], stmts["PTON"]["balance_sheet"], stmts["PTON"]["cash_flow"]
    nf_is, nf_bs, nf_cf = stmts["NFLX"]["income_statement"], stmts["NFLX"]["balance_sheet"], stmts["NFLX"]["cash_flow"]

    def _lesson_rung_text(sid: str) -> str:
        return " ".join(f"{r.guiding_question} {r.summary}" for r in catalog.get_lesson(sid).rungs)

    # 1. Coca-Cola FY2019 ($M) across 1_01, 1_03, 1_04.
    text_1_01 = _lesson_rung_text("session.1_01_financial_statements_overview")
    for token in (
        f"${ko_is['revenues']:,.0f}M",
        f"${ko_is['cogs']:,.0f}M",
        f"${ko_is['operating_income']:,.0f}M",
        f"${ko_is['net_income']:,.0f}M",
        f"${ko_bs['accounts_receivable']:,.0f}M",
        f"${ko_bs['lt_debt']:,.0f}M",
        f"${ko_bs['total_assets']:,.0f}M",
        f"${ko_bs['total_liabilities']:,.0f}M",
        f"${ko_bs['total_equity']:,.0f}M",
        f"${ko_cf['operating_cash_flow']:,.0f}M",
        f"-${abs(ko_cf['capex']):,.0f}M",
        f"-${abs(ko_cf['dividends']):,.0f}M",
    ):
        assert token in text_1_01, f"Missing audited KO figure {token} in 1_01"

    text_1_03 = _lesson_rung_text("session.1_03_balance_sheets")
    ko_total_debt = ko_bs["st_debt"] + ko_bs["lt_debt"]
    for token in (
        f"${ko_bs['total_assets']:,.0f}M",
        f"${ko_bs['total_liabilities']:,.0f}M",
        f"${ko_bs['total_equity']:,.0f}M",
        f"${ko_bs['goodwill']:,.0f}M",
        f"${ko_bs['ppe_net']:,.0f}M",
        f"${ko_total_debt:,.0f}M",
    ):
        assert token in text_1_03, f"Missing audited KO BS figure {token} in 1_03"

    text_1_04 = _lesson_rung_text("session.1_04_cashflow_statements")
    for token in (
        f"${ko_is['net_income']:,.0f}M",
        f"${ko_cf['da']:,.0f}M",
        f"${ko_cf['operating_cash_flow']:,.0f}M",
        f"-${abs(ko_cf['investing_cash_flow']):,.0f}M",
        f"-${abs(ko_cf['capex']):,.0f}M",
        f"-${abs(ko_cf['financing_cash_flow']):,.0f}M",
        f"-${abs(ko_cf['dividends']):,.0f}M",
        f"-${abs(ko_cf['buybacks']):,.0f}M",
        f"-${abs(ko_cf['change_in_cash']):,.0f}M",
    ):
        assert token in text_1_04, f"Missing audited KO CF figure {token} in 1_04"

    # 2. Peloton FY2019 ($M) in 1_02a + deterministic +20% operating leverage stress output.
    lesson_1_02a = catalog.get_lesson("session.1_02a_income_statements_illustrations")
    text_1_02a = _lesson_rung_text("session.1_02a_income_statements_illustrations")
    for token in (
        f"${pt_is['total_revenue']:,.1f}M",
        f"${pt_is['total_cogs']:,.1f}M",
        f"${pt_is['gross_profit']:,.1f}M",
        f"${pt_is['sales_marketing']:,.1f}M",
        f"${pt_is['ga']:,.1f}M",
        f"${pt_is['rd']:,.1f}M",
        f"-${abs(pt_is['operating_income']):,.1f}M",
        f"-${abs(pt_is['net_income']):,.1f}M",
    ):
        assert token in text_1_02a, f"Missing audited PTON IS figure {token} in 1_02a"

    snap_1_02a_r2 = build_step_opener_snapshot(
        "session.1_02a_income_statements_illustrations", 2, starter_macro="three_statements"
    )
    dm_r2 = {e.path: e.value for e in snap_1_02a_r2.data_model}
    assert dm_r2["/computed/revenue"] == pytest.approx(round(pt_is["total_revenue"] * 1.2, 1))
    assert f"${dm_r2['/computed/revenue']:,.1f}M" in lesson_1_02a.rungs[1].summary
    assert f"-${abs(float(dm_r2['/computed/operating_income'])):,.1f}M" in lesson_1_02a.rungs[1].summary

    # 3. Peloton & Netflix Balance Sheets in 1_03a (strictly verifying Netflix LT Debt = $14,759.3M, NOT $18,093.6M).
    text_1_03a = _lesson_rung_text("session.1_03a_balance_sheets_illustrations")
    nf_lt_debt_m = nf_bs["lt_debt"] / 1000.0
    nf_nc_content_liab_m = nf_bs["lt_content_liab"] / 1000.0
    nf_curr_content_liab_m = nf_bs["current_content_liab"] / 1000.0
    nf_content_assets_m = nf_bs["content_nca"] / 1000.0
    nf_total_assets_m = nf_bs["total_assets"] / 1000.0
    nf_total_liab_m = nf_bs["total_liabilities"] / 1000.0
    nf_equity_m = nf_bs["book_equity"] / 1000.0

    for token in (
        f"${pt_bs['total_assets']:,.1f}M",
        f"${pt_bs['total_liabilities']:,.1f}M",
        f"${pt_bs['deferred_revenue']:,.1f}M",
        f"${pt_bs['mezzanine']:,.1f}M",
        f"-${abs(pt_bs['book_equity']):,.1f}M",
        f"${nf_content_assets_m:,.1f}M",
        f"${nf_total_assets_m:,.1f}M",
        f"${nf_lt_debt_m:,.1f}M",
        f"${nf_curr_content_liab_m:,.1f}M",
        f"${nf_nc_content_liab_m:,.1f}M",
        f"${nf_total_liab_m:,.1f}M",
        f"${nf_equity_m:,.1f}M",
    ):
        assert token in text_1_03a, f"Missing audited PTON/NFLX BS figure {token} in 1_03a"
    assert "$18,093.6M" not in text_1_03a

    # 4. Netflix FY2019 GAAP Cash Flows preserved in 1_04a (operating content additions -$13,916.7M, OCF -$2,887.3M).
    text_1_04a = _lesson_rung_text("session.1_04a_cashflow_statements_illustrations")
    for token in (
        f"${nf_is['net_income'] / 1000.0:,.1f}M",
        f"-${abs(nf_cf['additions']) / 1000.0:,.1f}M",
        f"${nf_cf['amort'] / 1000.0:,.1f}M",
        f"-${abs(nf_cf['operating_cash_flow']) / 1000.0:,.1f}M",
        f"-${abs(nf_cf['capex']) / 1000.0:,.1f}M",
        f"-${abs(nf_cf['investing_cash_flow']) / 1000.0:,.1f}M",
        f"${nf_cf['debt_issued'] / 1000.0:,.1f}M",
        f"${nf_cf['financing_cash_flow'] / 1000.0:,.1f}M",
        f"${nf_cf['change_in_cash'] / 1000.0:,.1f}M",
        f"-${abs(pt_cf['operating_cash_flow']):,.1f}M",
        f"-${abs(pt_cf['investing_cash_flow']):,.1f}M",
        f"${pt_cf['financing_cash_flow']:,.1f}M",
    ):
        assert token in text_1_04a, f"Missing audited NFLX/PTON CF figure {token} in 1_04a"
    assert "$18,093.6M" not in text_1_04a


def test_zero_overlap_with_track1_items_zero_jargon_and_zero_forward_callbacks() -> None:
    """Ticket #98 lessons have zero track_1_items overlap, zero banned jargon, and zero forward callbacks."""
    catalog = load_curriculum(CONTENT_DIR)
    track1_items = json.loads(TRACK1_ITEMS_PATH.read_text(encoding="utf-8"))["items"]
    seeded_items = load_seed_items(catalog)
    assert len(seeded_items) == 730

    item_prompts = [it["prompt"].strip().lower() for it in track1_items]
    item_token_sets = [set(re.findall(r"[a-z0-9]+", p)) for p in item_prompts]

    jargon_cfg = json.loads(BANNED_JARGON_PATH.read_text(encoding="utf-8"))
    system_rules = [
        (r["id"], re.compile(r["pattern"], 0 if r.get("case_sensitive") else re.IGNORECASE))
        for r in jargon_cfg["tiers"]["system"]
    ]
    legacy_company_re = re.compile(r"\b(Google|Alphabet|Navistar)\b", re.IGNORECASE)

    track_order = {t.track_id: t.number for t in catalog.tracks}
    session_order = {s.session_id: (track_order[s.track_id], s.order) for s in catalog.sessions}
    concepts_by_id = {c.concept_id: c for c in catalog.concept_graph.all_concepts()}

    for sid in TICKET_98_SESSIONS:
        session = catalog.get_session(sid)
        lesson = catalog.get_lesson(sid)

        # Zero forward callbacks
        cur_pos = session_order[sid]
        for cb_id in session.callbacks:
            intro_sid = concepts_by_id[cb_id].introduced_in_session_id
            assert intro_sid is not None
            assert session_order[intro_sid] < cur_pos, f"Forward callback {cb_id} in {sid}"

        # Zero banned jargon, internal terms, or legacy Google/Navistar leaks
        for loc, text in _iter_lesson_text(lesson):
            assert not find_internal_terms(text), f"Internal term in {sid} {loc}: {text!r}"
            assert not legacy_company_re.search(text), f"Legacy company leak in {sid} {loc}: {text!r}"
            for rule_id, pat in system_rules:
                assert not pat.search(text), f"Banned jargon ({rule_id}) in {sid} {loc}: {text!r}"

        # Zero overlap between optional_practice and track_1_items.json
        for practice in lesson.optional_practice:
            norm_prompt = practice.prompt.strip().lower()
            assert norm_prompt not in item_prompts
            p_tokens = set(re.findall(r"[a-z0-9]+", norm_prompt))
            for idx, it_tokens in enumerate(item_token_sets):
                union = p_tokens | it_tokens
                jaccard = len(p_tokens & it_tokens) / len(union) if union else 0.0
                assert jaccard < 0.45, (
                    f"Practice {practice.practice_id} overlaps with {track1_items[idx]['item_id']} (jaccard={jaccard:.2f})"
                )


def _clone_minimal_content(tmp_path: Path) -> Path:
    dest = tmp_path / "content"
    shutil.copytree(CONTENT_DIR / "curriculum", dest / "curriculum")
    shutil.copytree(CONTENT_DIR / "concepts", dest / "concepts")
    (dest / "sessions").mkdir(parents=True)
    shutil.copy2(CONTENT_DIR / "sessions" / "track_1_accounting.json", dest / "sessions" / "track_1_accounting.json")
    return dest


def _mutate_1_03_lesson(content_root: Path, mutator: Any) -> None:
    path = content_root / "sessions" / "track_1_accounting.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    for mod in data["modules"]:
        for bundle in mod["sessions"]:
            if bundle["session"]["session_id"] == "session.1_03_balance_sheets":
                mutator(bundle)
                path.write_text(json.dumps(data, indent=2), encoding="utf-8")
                return
    raise AssertionError("session.1_03_balance_sheets not found")


def test_loader_v2_ladder_cross_validation_rejects_invalid_references(tmp_path: Path) -> None:
    """core/loader.py rejects unknown rung concepts, unknown/lab starter_macros, bad goal objectives, and bad practice refs."""
    # 1. Unknown rung concept_id
    c1 = _clone_minimal_content(tmp_path / "case1")
    _mutate_1_03_lesson(c1, lambda b: b["lesson"]["rungs"][0]["concept_ids"].append("concept.does_not_exist"))
    with pytest.raises(UnknownConceptError):
        load_curriculum(c1)

    # 2. Unknown starter_macro
    c2 = _clone_minimal_content(tmp_path / "case2")
    _mutate_1_03_lesson(c2, lambda b: b["lesson"]["rungs"][0].update({"starter_macro": "unknown_macro_xyz"}))
    with pytest.raises(ValueError, match="unknown starter_macro"):
        load_curriculum(c2)

    # 3. Non-lesson starter_macro ('lab_workspace' is reserved for Labs)
    c3 = _clone_minimal_content(tmp_path / "case3")
    _mutate_1_03_lesson(c3, lambda b: b["lesson"]["rungs"][0].update({"starter_macro": "lab_workspace"}))
    with pytest.raises(ValueError, match="expected 'lesson'"):
        load_curriculum(c3)

    # 4. LearningGoal referencing objective_id outside session
    c4 = _clone_minimal_content(tmp_path / "case4")
    _mutate_1_03_lesson(
        c4,
        lambda b: b["lesson"]["learning_goals"][0].update({"objective_id": "obj.1_04_cashflow_statements"}),
    )
    with pytest.raises(ValueError, match="outside session"):
        load_curriculum(c4)

    # 5. LearningGoal referencing unknown concept_id
    c5 = _clone_minimal_content(tmp_path / "case5")
    _mutate_1_03_lesson(
        c5,
        lambda b: b["lesson"]["learning_goals"][0].update({"concept_id": "concept.missing_goal_concept"}),
    )
    with pytest.raises(UnknownConceptError):
        load_curriculum(c5)

    # 6. Optional practice referencing unknown concept_id
    c6 = _clone_minimal_content(tmp_path / "case6")
    _mutate_1_03_lesson(
        c6,
        lambda b: b["lesson"]["optional_practice"][0].update({"concept_id": "concept.missing_practice_concept"}),
    )
    with pytest.raises(UnknownConceptError):
        load_curriculum(c6)

    # 7. Duplicate practice_id
    c7 = _clone_minimal_content(tmp_path / "case7")

    def _dup_practice(b: dict[str, Any]) -> None:
        first_id = b["lesson"]["optional_practice"][0]["practice_id"]
        b["lesson"]["optional_practice"][1]["practice_id"] = first_id

    _mutate_1_03_lesson(c7, _dup_practice)
    with pytest.raises(ValueError, match="Duplicate practice_id"):
        load_curriculum(c7)
