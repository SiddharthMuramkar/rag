"""Unit tests for isolated Real-World Lab engine: Phase 1, Phase 2 Trap Cards, baselines, and service."""

from __future__ import annotations

import pytest

from labs.library import get_company, get_contrast_peer
from labs.models import LabPhase1Inputs
from labs.phase1 import (
    LAB1_1_VERDICT_OPTIONS,
    build_lab1_1_workspace_data,
    verify_lab1_1_phase1,
)


def test_lab1_1_workspace_data_matches_audited_costco_and_respects_1_04a_firewall() -> None:
    anchor = get_company("COST")
    peer = get_company(get_contrast_peer("COST", "lab.1_1"))
    data = build_lab1_1_workspace_data(anchor=anchor, peer=peer)

    assert data.verdict_options == list(LAB1_1_VERDICT_OPTIONS)
    assert data.verdict_options == ["Cash-Backed", "Mixed — Watch Closely", "Cash Mirage"]

    metrics = {m.path: m for m in data.computed_metrics}
    assert metrics["/computed/net_income_m"].value == pytest.approx(9226.0)
    assert metrics["/computed/operating_cash_flow_m"].value == pytest.approx(15817.0)
    assert metrics["/computed/capex_m"].value == pytest.approx(6435.0)
    assert metrics["/computed/free_cash_flow_m"].value == pytest.approx(9382.0)
    assert metrics["/computed/ocf_to_net_income_pct"].value == pytest.approx(171.44)
    assert metrics["/computed/total_shareholder_payout_m"].value == pytest.approx(3306.0)
    assert metrics["/computed/bs_cash_and_restricted_m"].value == pytest.approx(20207.0)
    assert metrics["/computed/cf_ending_cash_and_restricted_m"].value == pytest.approx(20207.0)

    # Syllabus firewall: strictly 1_00-1_04a (zero R&D cap, ASC 842 leases, SBC-FCF haircuts, or ratios).
    all_text = " ".join(
        [
            *(m.path + " " + m.label for m in data.computed_metrics),
            *(line.line_id + " " + line.label for line in data.filing_lines),
            *(pill.computed_path + " " + pill.label for pill in data.available_evidence_pills),
        ]
    ).lower()
    for forbidden in ("roic", "roe", "lease", "asc 842", "r&d", "sbc-adjusted", "coverage", "ebitda"):
        assert forbidden not in all_text, f"Lab 1.1 breached 1_04a syllabus firewall with {forbidden!r}"


def test_all_core8_lab1_1_workspace_and_visual_surface_match_audited_json() -> None:
    """Parity guard: every Core-8 company's Lab 1.1 workspace & A2UI VisualSurface matches audited JSON."""
    import json
    from pathlib import Path

    from labs.library import list_all_companies
    from labs.visual_surface import build_lab1_1_visual_surface

    raw = json.loads(Path("content/datasets/real_world_lab_library.json").read_text(encoding="utf-8"))
    raw_by_ticker = {entry["ticker"]: entry for entry in raw["companies"]}
    companies = list_all_companies()
    assert len(companies) == 8

    for anchor in companies:
        peer = get_company(get_contrast_peer(anchor.ticker, "lab.1_1"))
        workspace = build_lab1_1_workspace_data(anchor=anchor, peer=peer)
        surface = build_lab1_1_visual_surface(anchor=anchor, peer=peer, workspace=workspace, inputs=LabPhase1Inputs())
        raw_entry = raw_by_ticker[anchor.ticker]
        target_fy = raw_entry["filing"]["fiscal_year_label"]
        raw_is = next(r for r in raw_entry["income_statements"] if r["fiscal_year"] == target_fy)
        raw_bs = next(r for r in raw_entry["balance_sheets"] if r["fiscal_year"] == target_fy)
        raw_cf = next(r for r in raw_entry["cash_flows"] if r["fiscal_year"] == target_fy)

        expected_ni = round(float(raw_is["net_income_consolidated"]), 2)
        expected_ocf = round(float(raw_cf["operating_cash_flow"]), 2)
        expected_capex = round(float(raw_cf["capex"]), 2)
        expected_fcf = round(expected_ocf - expected_capex, 2)
        expected_payout = round(float(raw_cf["dividends_paid"]) + float(raw_cf["buybacks"]), 2)
        expected_bs_cash = round(float(raw_bs["cash"]) + float(raw_bs["restricted_cash"]), 2)
        expected_cf_cash = round(float(raw_cf["ending_cash_and_restricted"]), 2)

        metrics = {m.path: m.value for m in workspace.computed_metrics}
        dm = {entry.path: entry.value for entry in surface.data_model}

        for store in (metrics, dm):
            assert store["/computed/net_income_m"] == pytest.approx(expected_ni, abs=0.01)
            assert store["/computed/operating_cash_flow_m"] == pytest.approx(expected_ocf, abs=0.01)
            assert store["/computed/capex_m"] == pytest.approx(expected_capex, abs=0.01)
            assert store["/computed/free_cash_flow_m"] == pytest.approx(expected_fcf, abs=0.01)
            assert store["/computed/total_shareholder_payout_m"] == pytest.approx(expected_payout, abs=0.01)
            assert store["/computed/bs_cash_and_restricted_m"] == pytest.approx(expected_bs_cash, abs=0.01)
            assert store["/computed/cf_ending_cash_and_restricted_m"] == pytest.approx(expected_cf_cash, abs=0.01)

        assert dm["/inputs/anchor_ticker"] == anchor.ticker
        assert dm["/inputs/peer_ticker"] == peer.ticker
        assert dm["/inputs/tagged_rows"] == []
        surface_json = surface.model_dump_json().lower()
        for forbidden in ("roic", "asc 842", "fcf_ex_sbc", "all_in_coverage"):
            assert forbidden not in surface_json


def test_lab1_1_phase1_verification_passes_accurate_cmg_and_catches_restricted_cash_or_payout_errors() -> None:
    anchor = get_company("CMG")
    peer = get_company(get_contrast_peer("CMG", "lab.1_1"))

    accurate = LabPhase1Inputs(
        step=4,
        tagged_line_ids=[
            "line.net_income",
            "line.operating_cash_flow",
            "line.capex",
            "line.ending_cash_and_restricted",
        ],
        user_headline_fcf=1447.6,
        user_payout_exceeds_fcf=True,
        user_cash_reconciled_total=385.9,
        clinic_tieback_choice="timing_and_noncash",
        primary_call="Mixed — Watch Closely",
        selected_evidence_paths=[
            "/computed/ocf_to_net_income_pct",
            "/computed/free_cash_flow_m",
            "/computed/payout_pct_of_fcf",
        ],
        falsifier="If buybacks drop below Free Cash Flow for two straight years and cash rebuilds, I would switch to Cash-Backed.",
    )
    ok = verify_lab1_1_phase1(anchor=anchor, peer=peer, inputs=accurate)
    assert ok.all_passed is True
    assert ok.step1_passed is True
    assert ok.step2_passed is True
    assert ok.step3_passed is True
    assert ok.step4_passed is True
    assert ok.mismatches == []

    # Catch classic CMG errors: claiming payouts did NOT exceed FCF + omitting $35.4M restricted cash.
    mistaken = accurate.model_copy(
        update={
            "user_payout_exceeds_fcf": False,
            "user_cash_reconciled_total": 350.5,
        }
    )
    bad = verify_lab1_1_phase1(anchor=anchor, peer=peer, inputs=mistaken)
    assert bad.all_passed is False
    assert bad.step2_passed is False
    mismatch_ids = {m.check_id for m in bad.mismatches}
    assert "payout_funding" in mismatch_ids
    assert "cash_reconciliation" in mismatch_ids
    for item in bad.mismatches:
        assert item.remediation_session_id.startswith("session.1_0")


# ---------------------------------------------------------------------------
# Slice 2: Service, Anchor switching, Neutral Baseline, Trap Firewall, Phase 2
# ---------------------------------------------------------------------------


def _accurate_cmg_inputs(*, primary_call: str = "Mixed — Watch Closely") -> LabPhase1Inputs:
    return LabPhase1Inputs(
        step=4,
        tagged_line_ids=[
            "line.net_income",
            "line.operating_cash_flow",
            "line.capex",
            "line.ending_cash_and_restricted",
        ],
        user_headline_fcf=1447.6,
        user_payout_exceeds_fcf=True,
        user_cash_reconciled_total=385.9,
        clinic_tieback_choice="timing_and_noncash",
        primary_call=primary_call,
        selected_evidence_paths=[
            "/computed/ocf_to_net_income_pct",
            "/computed/free_cash_flow_m",
            "/computed/payout_pct_of_fcf",
        ],
        falsifier=(
            "If Chipotle trims buybacks below Headline FCF for two straight years and cash rebuilds, "
            "I would move to Cash-Backed."
        ),
    )


def _accurate_cost_inputs(*, primary_call: str = "Mixed — Watch Closely") -> LabPhase1Inputs:
    return LabPhase1Inputs(
        step=4,
        tagged_line_ids=[
            "line.net_income",
            "line.operating_cash_flow",
            "line.capex",
            "line.ending_cash_and_restricted",
        ],
        user_headline_fcf=9382.0,
        user_payout_exceeds_fcf=False,
        user_cash_reconciled_total=20207.0,
        clinic_tieback_choice="timing_and_noncash",
        primary_call=primary_call,
        selected_evidence_paths=[
            "/computed/ocf_to_net_income_pct",
            "/computed/free_cash_flow_m",
            "/computed/bs_cash_and_restricted_m",
        ],
        falsifier=(
            "If member traffic slows and supplier payables unwind so OCF drops below Net Income, "
            "my view changes sharply."
        ),
    )


class _RecordingRetrieval:
    def __init__(self) -> None:
        self.queries: list[object] = []

    def search(self, query: object) -> list[object]:
        self.queries.append(query)
        return []


class _SpyModelPort:
    """Wraps LabOfflineModelPort while recording every call_site and user_prompt for strict assertions."""

    def __init__(self, inner: object) -> None:
        self._inner = inner
        self.calls: list[tuple[str, str]] = []

    def run_structured(self, **kwargs: object) -> object:
        self.calls.append((str(kwargs["call_site"]), str(kwargs["user_prompt"])))
        return self._inner.run_structured(**kwargs)  # type: ignore[attr-defined]

    async def run_structured_stream(self, **kwargs: object):  # type: ignore[no-untyped-def]
        self.calls.append((str(kwargs["call_site"]), str(kwargs["user_prompt"])))
        async for chunk in self._inner.run_structured_stream(**kwargs):  # type: ignore[attr-defined]
            yield chunk


def _build_lab_service(tmp_path):  # type: ignore[no-untyped-def]
    from core.loader import load_concept_graph, load_curriculum
    from labs.offline_model import LabModelPortAdapter
    from labs.ports import LabRuntimeDeps
    from labs.service import RealWorldLabService
    from persistence.db import Database
    from persistence.lab_repo import LabRepository
    from persistence.mastery_repo import MasteryRepository
    from persistence.migrator import apply_migrations
    from persistence.misconception_repo import MisconceptionRepository
    from persistence.progression import (
        get_unlock_all,
        list_completed_session_ids,
        record_session_completion,
    )
    from persistence.seed import seed_baseline_rows

    db = Database(str(tmp_path / "labs_engine.sqlite3"))
    apply_migrations(db)
    catalog = load_curriculum()
    seed_baseline_rows(db, catalog.tracks, load_concept_graph(), catalog=catalog)
    lab_repo = LabRepository(db)
    misconception_repo = MisconceptionRepository(db)
    mastery_repo = MasteryRepository(db)

    class _Progression:
        def completed_session_ids(self, user_id: str) -> set[str]:
            return list_completed_session_ids(db, user_id=user_id)

        def is_unlock_all(self, user_id: str) -> bool:
            return get_unlock_all(db, user_id=user_id)

    retrieval = _RecordingRetrieval()
    offline_adapter = LabModelPortAdapter(delegate=None, is_offline_site=lambda _site: True)
    spy_model = _SpyModelPort(offline_adapter)
    deps = LabRuntimeDeps(model=spy_model, retrieval=retrieval, repository=lab_repo)  # type: ignore[arg-type]
    service = RealWorldLabService(
        deps=deps,
        misconceptions=misconception_repo,
        mastery=mastery_repo,
        progression=_Progression(),
    )
    return db, service, spy_model, retrieval, lab_repo, misconception_repo, mastery_repo, record_session_completion


def _parse_sse_frames(raw_frames: list[str]) -> list[tuple[str, dict[str, object]]]:
    import json

    parsed: list[tuple[str, dict[str, object]]] = []
    for raw in raw_frames:
        event_name = ""
        data_line = ""
        for line in raw.strip().splitlines():
            if line.startswith("event:"):
                event_name = line.split(":", 1)[1].strip()
            elif line.startswith("data:"):
                data_line = line.split(":", 1)[1].strip()
        if event_name and data_line:
            parsed.append((event_name, json.loads(data_line)))
    return parsed


def test_anchor_picker_gating_skip_baseline_and_anchor_switch(tmp_path) -> None:  # type: ignore[no-untyped-def]
    from labs.service import InvalidLabInputError, LabLockedError

    db, service, _spy, _ret, lab_repo, _misc, _mast, record_comp = _build_lab_service(tmp_path)
    uid = "learner.lab.01"

    # Before 1_04a completion: lab.1_1 is locked, 4 starters + 8 all companies visible.
    listing_locked = service.list_labs(user_id=uid)
    assert [c.ticker for c in listing_locked.starter_companies] == ["COST", "CMG", "PG", "MSFT"]
    assert len(listing_locked.all_companies) == 8
    lab11_item = next(item for item in listing_locked.labs if item.lab.lab_id == "lab.1_1")
    assert lab11_item.unlocked is False
    assert lab11_item.offered is False

    service.select_anchor(user_id=uid, ticker="COST")
    with pytest.raises(LabLockedError):
        service.start_lab(user_id=uid, lab_id="lab.1_1")

    # Complete 1_04a -> lab.1_1 unlocks and is offered.
    record_comp(
        db, user_id=uid, session_id="session.1_04a_cashflow_statements_illustrations", completion_kind="test_passed"
    )
    listing_open = service.list_labs(user_id=uid)
    lab11_open = next(item for item in listing_open.labs if item.lab.lab_id == "lab.1_1")
    assert lab11_open.unlocked is True
    assert lab11_open.offered is True

    # Skipping lab.1_1 writes neutral baseline_snapshot without marking lab_completions; lab.1_2 gate cannot be skipped.
    skipped_brief = service.skip_lab(user_id=uid, lab_id="lab.1_1")
    assert skipped_brief.verdict.is_baseline_snapshot is True
    assert skipped_brief.verdict.primary_call == "baseline_snapshot"
    assert skipped_brief.ticker == "COST"
    assert skipped_brief.peer_ticker == "NVDA"
    assert "lab.1_1" not in lab_repo.list_completed_lab_ids(user_id=uid)

    with pytest.raises(InvalidLabInputError):
        service.skip_lab(user_id=uid, lab_id="lab.1_2")

    # Switching Anchor Company resets in-progress session cleanly and writes neutral baseline_snapshot for new ticker.
    service.start_lab(user_id=uid, lab_id="lab.1_1")
    service.checkpoint_lab(user_id=uid, lab_id="lab.1_1", inputs=_accurate_cost_inputs())
    service.select_anchor(user_id=uid, ticker="CMG")

    restarted = service.start_lab(user_id=uid, lab_id="lab.1_1")
    assert restarted.anchor.ticker == "CMG"
    assert restarted.peer.ticker == "LLY"
    assert restarted.phase1_inputs.tagged_line_ids == []
    assert restarted.visual_surface is not None
    assert restarted.visual_surface.mode == "lab"
    assert restarted.visual_surface.catalog_id == "diversified.v2"
    surface_text = restarted.visual_surface.model_dump_json().lower()
    for forbidden in ("roic", "asc 842", "fcf_ex_sbc", "all_in_coverage"):
        assert forbidden not in surface_text
    briefs = service.list_briefs(user_id=uid)
    cmg_baselines = [b for b in briefs if b.ticker == "CMG" and b.verdict.is_baseline_snapshot]
    assert len(cmg_baselines) == 1
    assert cmg_baselines[0].verdict.primary_call == "baseline_snapshot"


def test_trap_card_firewall_and_phase1_hint_routing(tmp_path) -> None:  # type: ignore[no-untyped-def]
    import asyncio

    from labs.library import get_filing_traps_for_pair
    from labs.stream import stream_lab_turn_sse

    db, service, spy_model, retrieval, _lab_repo, _misc, _mast, record_comp = _build_lab_service(tmp_path)
    uid = "learner.lab.firewall"
    record_comp(
        db, user_id=uid, session_id="session.1_04a_cashflow_statements_illustrations", completion_kind="test_passed"
    )
    service.select_anchor(user_id=uid, ticker="COST")

    traps = get_filing_traps_for_pair("lab.1_1", anchor_ticker="COST", peer_ticker="NVDA")
    assert len(traps) >= 1
    forbidden_secrets = [
        t
        for trap in traps
        for t in (trap.trap_id, trap.concept_error_trigger, trap.concept_error_prompt, trap.opinion_stress_prompt)
    ]

    listed_json = service.list_labs(user_id=uid).model_dump_json()
    started_json = service.start_lab(user_id=uid, lab_id="lab.1_1").model_dump_json()
    checkpoint_json = service.checkpoint_lab(
        user_id=uid, lab_id="lab.1_1", inputs=_accurate_cost_inputs()
    ).model_dump_json()
    committed_json = service.commit_lab(user_id=uid, lab_id="lab.1_1").model_dump_json()

    for label, payload in (
        ("list_labs", listed_json),
        ("start_lab", started_json),
        ("checkpoint_lab", checkpoint_json),
        ("commit_lab", committed_json),
    ):
        for secret in forbidden_secrets:
            assert secret not in payload, f"Trap secret {secret!r} leaked into {label} client payload"

    # Reopen Phase 1 and request an optional Socratic hint -> strictly call_site='tutor', zero Trap Cards in prompt.
    service.checkpoint_lab(user_id=uid, lab_id="lab.1_1", reopen_phase1=True)

    async def _collect_hint() -> list[str]:
        return [
            frame
            async for frame in stream_lab_turn_sse(
                service,
                user_id=uid,
                lab_id="lab.1_1",
                message="Where should I look to check if dividends and buybacks fit inside FCF?",
            )
        ]

    frames = _parse_sse_frames(asyncio.run(_collect_hint()))
    event_names = [name for name, _ in frames]
    assert event_names[0] == "ack"
    assert "delta" in event_names
    assert event_names[-1] == "final"
    assert spy_model.calls[-1][0] == "tutor"
    for secret in forbidden_secrets:
        assert secret not in spy_model.calls[-1][1], "Trap secret leaked into Phase 1 tutor hint prompt"
    assert len(retrieval.queries) == 1
    assert getattr(retrieval.queries[0], "source_kinds", None) == ["lab_guide"]


def test_phase2_err_blocks_writes_misconception_and_revise_brief_resolves(tmp_path) -> None:  # type: ignore[no-untyped-def]
    import asyncio

    from labs.stream import stream_lab_turn_sse

    db, service, spy_model, _ret, lab_repo, misc_repo, mastery_repo, record_comp = _build_lab_service(tmp_path)
    uid = "learner.lab.err"
    record_comp(
        db, user_id=uid, session_id="session.1_04a_cashflow_statements_illustrations", completion_kind="test_passed"
    )
    mastery_repo.record_lesson_evidence(
        user_id=uid,
        concept_id="concept.cash_flow_statement",
        kind="beat_check",
        target_level="working",
        source_id="session.1_04_cashflow_statements",
        summary="Completed Lesson 1.04 beat check.",
    )
    service.select_anchor(user_id=uid, ticker="CMG")
    service.start_lab(user_id=uid, lab_id="lab.1_1")

    # Commit with Phase 1 deterministic mistakes (omitted restricted cash + wrong payout funding check).
    mistaken = _accurate_cmg_inputs().model_copy(
        update={"user_payout_exceeds_fcf": False, "user_cash_reconciled_total": 350.5}
    )
    service.commit_lab(user_id=uid, lab_id="lab.1_1", inputs=mistaken)

    async def _run_turn(msg: str) -> list[tuple[str, dict[str, object]]]:
        raw = [frame async for frame in stream_lab_turn_sse(service, user_id=uid, lab_id="lab.1_1", message=msg)]
        return _parse_sse_frames(raw)

    # Phase 2 defense turn 1 -> routed to tutor_deep, catches [ERR], writes active misconception, blocks completion.
    err_frames = asyncio.run(
        _run_turn("Chipotle's buybacks are fully covered by Free Cash Flow and its cash total is $350.5M.")
    )
    assert spy_model.calls[-1][0] == "tutor_deep"
    assert "trap.lab1_1.cmg.buybacks_restricted_cash" in spy_model.calls[-1][1]
    err_final = err_frames[-1][1]
    assert err_final["session"]["status"] == "revision_required"  # type: ignore[index]
    assert err_final["can_revise_brief"] is True
    assert err_final["saved_brief"] is None
    assert len(err_final["active_blockers"]) >= 1  # type: ignore[arg-type]
    assert all(str(b["lesson_href"]).startswith("/learn/session.1_0") for b in err_final["active_blockers"])  # type: ignore[union-attr]
    assert "lab.1_1" not in lab_repo.list_completed_lab_ids(user_id=uid)

    active_misc = misc_repo.list_misconceptions(user_id=uid, states=["active"])
    assert len(active_misc) >= 1
    assert all(m.source_kind == "lab_trap" for m in active_misc)

    # Revise Brief -> fix Phase 1 numbers -> re-commit (revision_count == 1).
    service.checkpoint_lab(user_id=uid, lab_id="lab.1_1", reopen_phase1=True)
    recommitted = service.commit_lab(user_id=uid, lab_id="lab.1_1", inputs=_accurate_cmg_inputs())
    assert recommitted.session.draft_brief is not None
    assert recommitted.session.draft_brief.revision_count == 1

    # Re-defend cleanly -> 1 concise [OP] stress question (<= 1), then final response completes & resolves misconception.
    op_frames = asyncio.run(
        _run_turn(
            "I corrected both checks: $350.5M cash plus $35.4M restricted cash equals $385.9M, "
            "and $2,324.4M of buybacks exceeded $1,447.6M of Headline FCF."
        )
    )
    op_final = op_frames[-1][1]
    assert op_final["session"]["status"] == "in_progress"  # type: ignore[index]
    assert op_final["stress_questions_asked"] == 1
    assert op_final["active_blockers"] == []

    done_frames = asyncio.run(
        _run_turn(
            "I acknowledge buybacks exceeded FCF by $876.8M and drew down cash; I am keeping "
            "Mixed — Watch Closely unless management slows repurchases below FCF."
        )
    )
    done_final = done_frames[-1][1]
    assert done_final["session"]["phase"] == "complete"  # type: ignore[index]
    assert done_final["session"]["status"] == "completed"  # type: ignore[index]
    assert done_final["stress_questions_asked"] == 1
    assert done_final["saved_brief"] is not None
    assert done_final["saved_brief"]["revision_count"] == 1  # type: ignore[index]
    assert "lab.1_1" in lab_repo.list_completed_lab_ids(user_id=uid)

    # Misconceptions resolved, but active recall is NOT advanced because [ERR] triggered + brief was revised (#104-G4).
    assert misc_repo.list_misconceptions(user_id=uid, states=["active"]) == []
    assert len(misc_repo.list_misconceptions(user_id=uid, states=["resolved"])) >= 1
    mastery = mastery_repo.get_mastery(uid)
    assert mastery["concept.cash_flow_statement"].review_stage == 0
    assert mastery["concept.cash_flow_statement"].level != "solid"


def test_phase2_error_free_defense_advances_active_recall(tmp_path) -> None:  # type: ignore[no-untyped-def]
    """Completing Phase 2 defense error-free (zero [ERR] triggers, revision_count == 0) advances active recall (#104-G4)."""
    import asyncio

    from labs.stream import stream_lab_turn_sse

    db, service, _spy, _ret, lab_repo, misc_repo, mastery_repo, record_comp = _build_lab_service(tmp_path)
    uid = "learner.lab.clean_recall"
    record_comp(
        db, user_id=uid, session_id="session.1_04a_cashflow_statements_illustrations", completion_kind="test_passed"
    )
    mastery_repo.record_lesson_evidence(
        user_id=uid,
        concept_id="concept.cash_flow_statement",
        kind="beat_check",
        target_level="working",
        source_id="session.1_04_cashflow_statements",
        summary="Completed Lesson 1.04 beat check.",
    )
    service.select_anchor(user_id=uid, ticker="COST")
    service.start_lab(user_id=uid, lab_id="lab.1_1")
    service.commit_lab(user_id=uid, lab_id="lab.1_1", inputs=_accurate_cost_inputs())

    async def _run_turn(msg: str) -> list[tuple[str, dict[str, object]]]:
        raw = [frame async for frame in stream_lab_turn_sse(service, user_id=uid, lab_id="lab.1_1", message=msg)]
        return _parse_sse_frames(raw)

    f1 = asyncio.run(
        _run_turn(
            "Costco's operating cash flow is 171.44% of Net Income thanks to upfront membership fees and payables "
            "float, and Headline FCF of $6,629M comfortably covers dividends and share repurchases."
        )
    )
    assert f1[-1][1]["active_blockers"] == []
    assert f1[-1][1]["stress_questions_asked"] == 1

    f2 = asyncio.run(
        _run_turn(
            "If comparable warehouse traffic slows and payables float unwinds, OCF could dip below Net Income; "
            "until then I keep Cash-Backed."
        )
    )
    done = f2[-1][1]
    assert done["session"]["status"] == "completed"  # type: ignore[index]
    assert done["saved_brief"]["revision_count"] == 0  # type: ignore[index]
    assert "lab.1_1" in lab_repo.list_completed_lab_ids(user_id=uid)
    assert misc_repo.list_misconceptions(user_id=uid, states=["active"]) == []
    mastery = mastery_repo.get_mastery(uid)
    assert mastery["concept.cash_flow_statement"].review_stage >= 1
    assert mastery["concept.cash_flow_statement"].level != "solid"


def test_phase2_accepts_defensible_opinion_verdict_with_zero_buy_sell_advice(tmp_path) -> None:  # type: ignore[no-untyped-def]
    import asyncio

    from labs.stream import stream_lab_turn_sse

    db, service, _spy, _ret, lab_repo, misc_repo, _mast, record_comp = _build_lab_service(tmp_path)
    uid = "learner.lab.op"
    record_comp(
        db, user_id=uid, session_id="session.1_04a_cashflow_statements_illustrations", completion_kind="test_passed"
    )
    service.select_anchor(user_id=uid, ticker="COST")
    service.start_lab(user_id=uid, lab_id="lab.1_1")

    # Learner picks "Cash Mirage" or "Mixed — Watch Closely" (not forced into "Cash-Backed") with accurate numbers.
    service.commit_lab(
        user_id=uid, lab_id="lab.1_1", inputs=_accurate_cost_inputs(primary_call="Mixed — Watch Closely")
    )

    async def _run_turn(msg: str) -> list[tuple[str, dict[str, object]]]:
        raw = [frame async for frame in stream_lab_turn_sse(service, user_id=uid, lab_id="lab.1_1", message=msg)]
        return _parse_sse_frames(raw)

    # First check [ERR] prose trigger even with clean Phase 1 numbers: claiming negative working capital = insolvency.
    trap_frames = asyncio.run(
        _run_turn("Costco has negative working capital so it is running out of cash and cannot pay suppliers.")
    )
    assert trap_frames[-1][1]["session"]["status"] == "revision_required"  # type: ignore[index]
    assert len(misc_repo.list_misconceptions(user_id=uid, states=["active"])) >= 1

    # Revise and defend cleanly keeping "Mixed — Watch Closely".
    service.checkpoint_lab(user_id=uid, lab_id="lab.1_1", reopen_phase1=True)
    service.commit_lab(
        user_id=uid, lab_id="lab.1_1", inputs=_accurate_cost_inputs(primary_call="Mixed — Watch Closely")
    )

    f1 = asyncio.run(
        _run_turn(
            "Costco's negative working capital is float because shoppers pay upfront while suppliers wait, "
            "boosting OCF to 171.44% of Net Income; I still choose Mixed — Watch Closely because float reverses if traffic slows."
        )
    )
    assert f1[-1][1]["stress_questions_asked"] == 1

    f2 = asyncio.run(
        _run_turn(
            "If comparable warehouse sales flatten, payables would unwind and OCF could fall below Net Income, "
            "so I'm keeping my Mixed — Watch Closely judgment and falsifier."
        )
    )
    final_view = f2[-1][1]
    assert final_view["session"]["status"] == "completed"  # type: ignore[index]
    assert final_view["saved_brief"]["verdict"]["primary_call"] == "Mixed — Watch Closely"  # type: ignore[index]
    assert "lab.1_1" in lab_repo.list_completed_lab_ids(user_id=uid)

    # Zero buy/sell advice in any tutor turn.
    tutor_text = " ".join(
        p["text"]
        for t in final_view["turns"]  # type: ignore[index]
        if t["role"] == "tutor"
        for p in t["paragraphs"]
    ).lower()
    for forbidden_advice in (
        "buy the stock",
        "sell the stock",
        "strong buy",
        "price target",
        "you should buy",
        "you should sell",
    ):
        assert forbidden_advice not in tutor_text


def test_neg_wc_float_trap_matches_p12_err_t1_and_skips_p12_err_t2() -> None:
    from labs.library import get_filing_traps_for_pair
    from labs.phase2 import match_deterministic_trap_errors

    traps = get_filing_traps_for_pair("lab.1_1", anchor_ticker="COST", peer_ticker="NVDA")
    t1_hits = match_deterministic_trap_errors(
        traps=traps,
        learner_text=(
            "Costco has negative working capital (-$16,137M) and OCF is way higher than net income, "
            "so that means Costco is facing a cash shortage."
        ),
    )
    assert [t.trap_id for t in t1_hits] == ["trap.lab1_1.cost.neg_wc_float"]

    t2_hits = match_deterministic_trap_errors(
        traps=traps,
        learner_text=(
            "I revised my brief: shoppers pay cash up front and Costco pays suppliers later "
            "($22,591M Accounts Payable vs $19,324M Inventory plus $3,006M deferred membership fees), "
            "so negative working capital creates cash float rather than a shortage."
        ),
    )
    assert t2_hits == []


def test_search_lab_guides_logs_warning_on_retrieval_error(tmp_path: object, caplog: object) -> None:
    import logging

    from labs.turn_runner import _search_lab_guides

    _db, service, _spy, _ret, _lab_repo, _misc, _mast, _record = _build_lab_service(tmp_path)  # type: ignore[arg-type]

    class _FailingRetrieval:
        def search(self, _query: object) -> list[object]:
            raise RuntimeError("pinecone timeout")

    failing_deps = service._deps  # type: ignore[attr-defined]
    from dataclasses import replace

    from labs.library import get_lab_definition

    deps = replace(failing_deps, retrieval=_FailingRetrieval())
    lab = get_lab_definition("lab.1_1")

    with caplog.at_level(logging.WARNING, logger="labs.turn_runner"):  # type: ignore[attr-defined]
        chunks = _search_lab_guides(deps, lab, "How does FCF work?")

    assert chunks == []
    assert any(
        "Lab guide retrieval failed for lab=lab.1_1" in rec.getMessage()
        for rec in caplog.records  # type: ignore[attr-defined]
    )


def test_lab_sse_status_message_key_and_reset_reason_redaction(tmp_path: object) -> None:
    import asyncio
    from collections.abc import AsyncIterator
    from datetime import UTC, datetime
    from typing import Any

    from agent.ports import ModelRunResult, StreamChunk
    from core.domain import ModelCallRecord, Paragraph
    from labs.prompts import LabHintReply
    from labs.stream import stream_lab_turn_sse

    class _ResettingStreamPort:
        def run_structured(self, **_kw: Any) -> Any:
            raise AssertionError("streaming path expected")

        async def run_structured_stream(self, **_kw: Any) -> AsyncIterator[StreamChunk[Any]]:
            yield StreamChunk(kind="status", status="Checking filing ratios…", is_final=False)
            yield StreamChunk(
                kind="reset",
                status="Raw leak https://internal.example.com sk-abc123 Traceback",
                reason="ValidationError: postgres://secret@host/db",
                is_final=False,
            )
            reply = LabHintReply(
                say=[Paragraph(text="Look at operating cash flow minus capital expenditures.", terms=[])]
            )
            call_rec = ModelCallRecord(
                call_id="mcall.reset_test",
                call_site="tutor",
                provider="offline",
                model_id="offline/test",
                prompt_version="lab_v1",
                input_tokens=10,
                output_tokens=10,
                latency_ms=5,
                fallback_used=False,
                first_attempt_valid=True,
                created_at=datetime.now(UTC),
            )
            yield StreamChunk(
                kind="final",
                result=ModelRunResult(output=reply, call_record=call_rec, retry_count=1),
                is_final=True,
            )

    db, service, _spy, _ret, _lab_repo, _misc, _mast, record_comp = _build_lab_service(tmp_path)  # type: ignore[arg-type]
    uid = "learner.lab.sse_redact"
    record_comp(
        db, user_id=uid, session_id="session.1_04a_cashflow_statements_illustrations", completion_kind="test_passed"
    )
    service.select_anchor(user_id=uid, ticker="COST")
    service.start_lab(user_id=uid, lab_id="lab.1_1")
    from dataclasses import replace

    service._deps = replace(service._deps, model=_ResettingStreamPort())  # type: ignore[attr-defined]

    async def _collect() -> list[str]:
        return [
            frame
            async for frame in stream_lab_turn_sse(service, user_id=uid, lab_id="lab.1_1", message="Check my FCF step.")
        ]

    frames = _parse_sse_frames(asyncio.run(_collect()))
    status_frames = [payload for name, payload in frames if name == "status"]
    assert status_frames
    assert all("message" in p and "status" not in p for p in status_frames)
    assert status_frames[0]["message"] == "Checking your filing step…"
    assert status_frames[1]["message"] == "Checking filing ratios…"

    reset_frames = [payload for name, payload in frames if name == "reset"]
    assert len(reset_frames) == 1
    assert reset_frames[0] == {"reason": "Refining the explanation…"}


def test_sanitize_lab_paragraphs_strips_server_side_jargon() -> None:
    from core.domain import Paragraph
    from labs.phase2 import sanitize_lab_paragraphs

    cleaned = sanitize_lab_paragraphs(
        [
            Paragraph(
                text="Earnings are operationally levered (server-side DOL check) and fixed rent stays flat."
            )
        ]
    )
    assert len(cleaned) == 1
    assert "server-side" not in cleaned[0].text.lower()
    assert cleaned[0].text == "Earnings are operationally levered and fixed rent stays flat."


def test_lab_defense_reply_splits_single_wall_and_stays_strict_schema_safe() -> None:
    from pydantic_ai.profiles.openai import OpenAIJsonSchemaTransformer

    from core.domain import Paragraph
    from labs.prompts import LabDefenseReply

    wall = " ".join(
        [f"Sentence {i} reconciles verified operating cash flow to capital expenditures cleanly." for i in range(13)]
    )
    split = LabDefenseReply(say=[Paragraph(text=wall)])
    assert len(split.say) == 2

    short = LabDefenseReply(say=[Paragraph(text="Short reply stays one paragraph.")])
    assert len(short.say) == 1

    two = LabDefenseReply(say=[Paragraph(text="First paragraph."), Paragraph(text="Second paragraph.")])
    assert len(two.say) == 2

    strict_schema = OpenAIJsonSchemaTransformer(LabDefenseReply.model_json_schema(), strict=True).walk()
    assert strict_schema["additionalProperties"] is False
    assert "say" in strict_schema["properties"]
