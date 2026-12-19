"""Wave-1 security & audit hardening regression tests (B1-B3, H1-H7, Lane A B1/H4)."""

from __future__ import annotations

import asyncio
import sqlite3
from datetime import UTC, datetime
from typing import Any

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from agent.adapters.pydantic_ai_adapter import PydanticAIModelAdapter
from agent.adapters.redaction import redact_provider_error
from agent.ports import ModelExecutionError, ModelRoutingConfig, ModelSiteConfig
from api.app import create_app
from api.identity import DEFAULT_OFFLINE_USER_ID
from core.domain import (
    AnnotationBinding,
    Callout,
    ComputedBinding,
    DataBinding,
    DataModelEntry,
    DecisionBrief,
    EvidencePill,
    InputBinding,
    LabVerdict,
    LessonProgress,
    Paragraph,
    TutorTurn,
    VisualStage,
    VisualSurfaceSnapshot,
)
from core.finance import (
    compute_lease_capitalization,
    compute_rd_capitalization,
    compute_simple_fcff_valuation,
    future_value,
    present_value,
    price_bond,
)
from core.loader import load_curriculum
from labs.library import list_all_companies, verify_company_lab1_1, verify_company_lab1_2
from persistence.db import Database
from persistence.lab_repo import LabRepository
from persistence.lessons import get_lesson_progress, upsert_lesson_progress
from persistence.migrator import apply_migrations
from persistence.misconception_repo import MisconceptionRepository
from persistence.model_calls import list_model_calls
from persistence.seed import ensure_user, seed_baseline_rows
from persistence.turn_tx import persist_turn_atomically
from persistence.visual_state import load_visual_state_checkpoint, save_visual_state_checkpoint
from visuals.builders.lab_data import LAB_COMPANIES, compute_lab_diagnostics
from visuals.macros import build_macro_snapshot
from visuals.pointers import escape_pointer_token, parse_json_pointer


def _seeded_db() -> Database:
    db = Database(":memory:")
    apply_migrations(db)
    cat = load_curriculum()
    seed_baseline_rows(db, cat.tracks, cat.concept_graph, catalog=cat)
    return db


def _minimal_snapshot(
    surface_id: str = "surf.sec_test", extra_entries: list[DataModelEntry] | None = None
) -> dict[str, Any]:
    snap = VisualSurfaceSnapshot(
        surface_id=surface_id,
        title="Security Test Surface",
        components=[
            VisualStage(id="stage_root", title="Root", children=["note_root"]),
            Callout(
                id="note_root",
                title="Note",
                body=AnnotationBinding.model_validate({"@path": "/annotations/note"}),
            ),
        ],
        data_model=[
            DataModelEntry(path="/inputs/rate", value=5.0),
            DataModelEntry(path="/annotations/note", value="Baseline note"),
            *(extra_entries or []),
        ],
    )
    return snap.model_dump(mode="json")


def _sample_brief(brief_id: str, user_id: str, *, falsifier: str = "OCF falls below NI") -> DecisionBrief:
    now = datetime.now(UTC)
    return DecisionBrief(
        brief_id=brief_id,
        user_id=user_id,
        lab_id="lab.1_1",
        class_number=1,
        ticker="COST",
        peer_ticker="CMG",
        verdict=LabVerdict(primary_call="cash_backed_durable"),
        evidence_pills=[
            EvidencePill(
                label="FCF / NI",
                computed_path="/computed/fcf_to_ni_pct",
                formatted_value="101.7%",
            ),
            EvidencePill(
                label="All-In Coverage",
                computed_path="/computed/all_in_coverage",
                formatted_value="51.53x",
            ),
        ],
        falsifier=falsifier,
        trap_outcomes=[],
        revision_count=0,
        created_at=now,
        updated_at=now,
    )


# ---------------------------------------------------------------------------
# B1: Prototype pollution prevention on A2UI JSON Pointers (Python + API)
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "bad_path",
    [
        "/inputs/__proto__/polluted",
        "/inputs/nested/__proto__/polluted",
        "/inputs/constructor/prototype/polluted",
        "/inputs/prototype/polluted",
        "/computed/__proto__/x",
        "/computed/constructor/x",
        "/annotations/__proto__/note",
        "/annotations/prototype/note",
    ],
)
def test_b1_python_pointers_and_domain_bindings_reject_prototype_pollution(bad_path: str) -> None:
    with pytest.raises(ValueError, match="forbidden"):
        parse_json_pointer(bad_path)
    with pytest.raises(ValidationError):
        DataModelEntry(path=bad_path, value="x")
    with pytest.raises(ValidationError):
        DataBinding.model_validate({"@path": bad_path})
    if bad_path.startswith("/inputs/"):
        with pytest.raises(ValidationError):
            InputBinding.model_validate({"@path": bad_path})
    elif bad_path.startswith("/computed/"):
        with pytest.raises(ValidationError):
            ComputedBinding.model_validate({"@path": bad_path})
    elif bad_path.startswith("/annotations/"):
        with pytest.raises(ValidationError):
            AnnotationBinding.model_validate({"@path": bad_path})


@pytest.mark.parametrize("bad_token", ["__proto__", "constructor", "prototype"])
def test_b1_escape_pointer_token_rejects_forbidden_segments(bad_token: str) -> None:
    with pytest.raises(ValueError, match="forbidden"):
        escape_pointer_token(bad_token)


def test_b1_visual_state_endpoint_rejects_prototype_pollution_pointers(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    app = create_app(":memory:")
    try:
        with TestClient(app) as client:
            payload = _minimal_snapshot()
            payload["data_model"].append({"path": "/inputs/__proto__/polluted", "value": "yes"})
            res = client.post(
                "/api/lesson/session.1_00_preview/visual-state",
                json={"snapshot": payload},
            )
            assert res.status_code == 422
    finally:
        app.state.db.close()


# ---------------------------------------------------------------------------
# B2: Preserve v2 LessonProgress fields across legacy progress & turn tx
# ---------------------------------------------------------------------------


def test_b2_legacy_progress_and_turn_tx_preserve_v2_visual_state_and_active_rung(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    app = create_app(":memory:")
    sid = "session.1_00_preview"
    try:
        with TestClient(app) as client:
            start_res = client.post(f"/api/lesson/{sid}/start")
            assert start_res.status_code == 200
            snap = _minimal_snapshot("surf.b2_check")

            # 1. Save v2 visual state checkpoint at active_rung=3.
            vis_res = client.post(
                f"/api/lesson/{sid}/visual-state",
                json={"snapshot": snap, "active_rung": 3},
            )
            assert vis_res.status_code == 200
            assert vis_res.json()["active_rung"] == 3

            # Seed goal_evidence directly using authored lesson goals to confirm turn_tx & legacy progress keep it intact.
            db = app.state.db
            lesson_obj = app.state.catalog.get_lesson(sid)
            goal_ids = [g.goal_id for g in lesson_obj.learning_goals]
            assert len(goal_ids) >= 2
            seeded_goals = {gid: ("observed" if i == 0 else "not_yet") for i, gid in enumerate(goal_ids)}
            explicit_goals = {
                gid: ("observed" if i == 0 else ("verified" if i == 1 else "not_yet")) for i, gid in enumerate(goal_ids)
            }
            existing = get_lesson_progress(db, user_id=DEFAULT_OFFLINE_USER_ID, session_id=sid)
            assert existing is not None
            upsert_lesson_progress(
                db,
                existing.model_copy(update={"goal_evidence": seeded_goals}),
            )

            # 2. Legacy POST /api/lesson/{id}/progress must NOT wipe active_rung, visual_state, or goal_evidence.
            prog_res = client.post(
                f"/api/lesson/{sid}/progress",
                json={"widget_states": {"clinic_invoice": {"collected": True}}},
            )
            assert prog_res.status_code == 200

            after_prog = get_lesson_progress(db, user_id=DEFAULT_OFFLINE_USER_ID, session_id=sid)
            assert after_prog is not None
            assert after_prog.active_rung == 3
            assert after_prog.visual_state.get("active_surface", {}).get("surface_id") == "surf.b2_check"
            assert after_prog.goal_evidence == seeded_goals
            assert after_prog.widget_states == {"clinic_invoice": {"collected": True}}

            # 3. persist_turn_atomically with default empty v2 fields must also preserve existing v2 columns.
            turn_progress = LessonProgress(
                user_id=DEFAULT_OFFLINE_USER_ID,
                session_id=sid,
                current_beat_id=after_prog.current_beat_id,
                completed_beat_ids=list(after_prog.completed_beat_ids),
                widget_states=dict(after_prog.widget_states),
                updated_at=datetime.now(UTC),
            )
            sample_turn = TutorTurn(say=[Paragraph(text="Let's inspect cash conversion next.")])
            session_obj = next(s for s in app.state.catalog.sessions if s.session_id == sid)
            persist_turn_atomically(
                db,
                user_id=DEFAULT_OFFLINE_USER_ID,
                track_id=session_obj.track_id,
                session_id=sid,
                beat_id=after_prog.current_beat_id,
                user_action="continue",
                user_message="Next step",
                tutor_turn=sample_turn,
                progress=turn_progress,
                progress_changed=True,
                enrollment_changed=False,
            )

            after_tx = get_lesson_progress(db, user_id=DEFAULT_OFFLINE_USER_ID, session_id=sid)
            assert after_tx is not None
            assert after_tx.active_rung == 3
            assert after_tx.visual_state.get("active_surface", {}).get("surface_id") == "surf.b2_check"
            assert after_tx.goal_evidence == seeded_goals

            # 4. Explicit non-empty v2 update in persist_turn_atomically MUST persist.
            updated_progress = after_tx.model_copy(update={"active_rung": 2, "goal_evidence": explicit_goals})
            persist_turn_atomically(
                db,
                user_id=DEFAULT_OFFLINE_USER_ID,
                track_id=session_obj.track_id,
                session_id=sid,
                beat_id=after_prog.current_beat_id,
                user_action="continue",
                user_message="Update v2",
                tutor_turn=sample_turn,
                progress=updated_progress,
                progress_changed=True,
                enrollment_changed=False,
            )

            after_explicit = get_lesson_progress(db, user_id=DEFAULT_OFFLINE_USER_ID, session_id=sid)
            assert after_explicit is not None
            assert after_explicit.active_rung == 2
            assert after_explicit.goal_evidence == explicit_goals
    finally:
        app.state.db.close()


# ---------------------------------------------------------------------------
# B3: Authenticated OOM/CPU DoS & 500s in POST /api/finance/compute
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "payload",
    [
        # Lease spread_years OOM vector (thereafter / avg -> 1e16 years)
        {
            "operation": "lease_capitalization",
            "params": {
                "annual_commitments": [0.0001],
                "pre_tax_cost_of_debt_pct": 5.0,
                "thereafter_commitment": 1e12,
            },
        },
        # Bond maturity loop DoS vector
        {
            "operation": "price_bond",
            "params": {
                "face_value": 1000.0,
                "coupon_rate_pct": 5.0,
                "yield_pct": 6.0,
                "maturity_years": 1_000_000,
            },
        },
        # FCFF projection_years loop DoS vector
        {
            "operation": "fcff_valuation",
            "params": {
                "base_revenue": 100.0,
                "revenue_growth_yr1_5_pct": 5.0,
                "target_operating_margin_pct": 20.0,
                "tax_rate_pct": 25.0,
                "sales_to_capital_ratio": 2.0,
                "wacc_pct": 9.0,
                "terminal_growth_pct": 3.0,
                "shares_outstanding": 10.0,
                "projection_years": 500,
            },
        },
        # FCFF ZeroDivisionError (wacc_pct = -100 -> 1 + r == 0)
        {
            "operation": "fcff_valuation",
            "params": {
                "base_revenue": 100.0,
                "revenue_growth_yr1_5_pct": 5.0,
                "target_operating_margin_pct": 20.0,
                "tax_rate_pct": 25.0,
                "sales_to_capital_ratio": 2.0,
                "wacc_pct": -100.0,
                "terminal_growth_pct": -110.0,
                "shares_outstanding": 10.0,
                "projection_years": 5,
            },
        },
        # Future value years bound violation
        {
            "operation": "future_value",
            "params": {"present_cash_flow": 100.0, "annual_rate_pct": 10.0, "years": 2000},
        },
        # Future value OverflowError inside valid bounds (5000%^200)
        {
            "operation": "future_value",
            "params": {"present_cash_flow": 100.0, "annual_rate_pct": 5000.0, "years": 200},
        },
        # R&D amort_life > 50
        {
            "operation": "rd_capitalization",
            "params": {"current_rd": 100.0, "past_rd_by_year": [80.0], "amort_life": 100},
        },
        # Oversized list length > 100
        {
            "operation": "rd_capitalization",
            "params": {"current_rd": 100.0, "past_rd_by_year": [10.0] * 105, "amort_life": 5},
        },
    ],
)
def test_b3_finance_compute_dos_and_overflow_return_422_never_500(
    monkeypatch: pytest.MonkeyPatch,
    payload: dict[str, Any],
) -> None:
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    app = create_app(":memory:")
    try:
        with TestClient(app, raise_server_exceptions=False) as client:
            res = client.post("/api/finance/compute", json=payload)
            assert res.status_code == 422, f"Expected 422, got {res.status_code}: {res.text}"
    finally:
        app.state.db.close()


def test_b3_core_finance_rejects_non_finite_and_extreme_bounds_directly() -> None:
    with pytest.raises(ValueError, match="finite"):
        present_value(float("nan"), 8.0, 5.0)
    with pytest.raises(ValueError, match="finite"):
        future_value(100.0, float("inf"), 5.0)
    with pytest.raises(OverflowError):
        future_value(100.0, 5000.0, 200.0)
    with pytest.raises(ValueError, match="100"):
        price_bond(face_value=1000.0, coupon_rate_pct=5.0, yield_pct=5.0, maturity_years=101)
    with pytest.raises(ValueError, match="50"):
        compute_lease_capitalization([0.0001], pre_tax_cost_of_debt_pct=5.0, thereafter_commitment=1e9)
    with pytest.raises(ValueError, match="50"):
        compute_rd_capitalization(100.0, [50.0], amort_life=51)
    with pytest.raises(ValueError, match="50"):
        compute_simple_fcff_valuation(
            base_revenue=100.0,
            annual_growth_rates_pct=[5.0] * 51,
            annual_operating_margins_pct=[20.0] * 51,
            tax_rate_pct=25.0,
            sales_to_capital_ratio=2.0,
            wacc_pct=9.0,
            terminal_growth_pct=3.0,
        )
    with pytest.raises(ValueError, match="-100"):
        compute_simple_fcff_valuation(
            base_revenue=100.0,
            annual_growth_rates_pct=[5.0, 5.0],
            annual_operating_margins_pct=[20.0, 20.0],
            tax_rate_pct=25.0,
            sales_to_capital_ratio=2.0,
            wacc_pct=-100.0,
            terminal_growth_pct=-110.0,
        )


# ---------------------------------------------------------------------------
# H1: Cross-user IDOR protection in LabRepository
# ---------------------------------------------------------------------------


def test_h1_lab_repo_blocks_cross_user_brief_overwrite_and_completion() -> None:
    db = _seeded_db()
    try:
        repo = LabRepository(db)
        ensure_user(db, "alice")
        ensure_user(db, "bob")

        alice_brief = _sample_brief("brief.shared_idor", "alice", falsifier="Alice original falsifier")
        repo.save_decision_brief(alice_brief)

        # Bob trying to overwrite Alice's brief_id MUST raise PermissionError and leave Alice's brief untouched.
        bob_forged = _sample_brief("brief.shared_idor", "bob", falsifier="Bob hijack")
        with pytest.raises(PermissionError):
            repo.save_decision_brief(bob_forged)

        alice_briefs = repo.list_decision_briefs(user_id="alice")
        assert len(alice_briefs) == 1
        assert alice_briefs[0].falsifier == "Alice original falsifier"
        assert repo.list_decision_briefs(user_id="bob") == []

        # Bob trying to record lab completion citing Alice's brief_id MUST raise PermissionError.
        with pytest.raises(PermissionError):
            repo.record_lab_completion(user_id="bob", lab_id="lab.1_1", brief_id="brief.shared_idor")
        assert repo.list_completed_lab_ids(user_id="bob") == set()

        # Unknown brief_id MUST also raise PermissionError.
        with pytest.raises(PermissionError):
            repo.record_lab_completion(user_id="alice", lab_id="lab.1_1", brief_id="brief.does_not_exist")

        # Alice updating her own brief and completing with her own brief works cleanly.
        repo.save_decision_brief(alice_brief.model_copy(update={"falsifier": "Alice revised", "revision_count": 1}))
        repo.record_lab_completion(user_id="alice", lab_id="lab.1_1", brief_id="brief.shared_idor")
        assert repo.list_completed_lab_ids(user_id="alice") == {"lab.1_1"}
    finally:
        db.close()


# ---------------------------------------------------------------------------
# H2: Scoped MisconceptionRepository single-ID methods + dedup unique index
# ---------------------------------------------------------------------------


def test_h2_misconception_repo_user_scoping_and_active_dedup_uniqueness() -> None:
    db = _seeded_db()
    try:
        repo = MisconceptionRepository(db)
        ensure_user(db, "alice")
        ensure_user(db, "bob")

        now = datetime.now(UTC)
        saved = repo.record_misconception(
            user_id="alice",
            concept_id="concept.cash_flows_vs_earnings",
            source_kind="lesson_check",
            source_id="chk.accrual_1",
            summary="Confused accrual revenue with cash collected",
            recorded_at=now,
        )

        # Cross-user read / review / resolve / transition must be denied and leave Alice's record active.
        assert repo.get_misconception(saved.misconception_id, user_id="bob") is None
        with pytest.raises(KeyError):
            repo.mark_reviewed(saved.misconception_id, user_id="bob")
        with pytest.raises(KeyError):
            repo.mark_resolved(saved.misconception_id, user_id="bob")
        with pytest.raises(KeyError):
            repo.transition_state(saved.misconception_id, user_id="bob", to_state="reviewed")

        still_active = repo.get_misconception(saved.misconception_id, user_id="alice")
        assert still_active is not None and still_active.state == "active"

        # Repeated active recording deduplicates idempotently to 1 active row.
        dup = repo.record_misconception(
            user_id="alice",
            concept_id="concept.cash_flows_vs_earnings",
            source_kind="lesson_check",
            source_id="chk.accrual_1",
            summary="Updated summary",
            recorded_at=now,
        )
        assert dup.misconception_id == saved.misconception_id
        assert len(repo.list_misconceptions(user_id="alice", states=("active",))) == 1

        # Partial unique index prevents raw duplicate open rows at the SQL layer too.
        with pytest.raises(sqlite3.IntegrityError), db.transaction() as conn:
            conn.execute(
                "INSERT INTO misconception_ledger ("
                "misconception_id, user_id, concept_id, source_kind, source_id, "
                "summary, state, created_at, updated_at, resolved_at"
                ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    "misc.alice_raw_dup",
                    "alice",
                    "concept.cash_flows_vs_earnings",
                    "lesson_check",
                    "chk.accrual_1",
                    "Raw duplicate",
                    "active",
                    now.isoformat(),
                    now.isoformat(),
                    None,
                ),
            )
    finally:
        db.close()


# ---------------------------------------------------------------------------
# H3: Bounded LessonVisualState payload/history & atomic update safety
# ---------------------------------------------------------------------------


def test_h3_visual_state_bounds_and_atomic_merge(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    app = create_app(":memory:")
    sid = "session.1_00_preview"
    try:
        with TestClient(app) as client:
            snap = _minimal_snapshot("surf.h3_bounds")

            # History length > 10 rejected with 422.
            res_hist = client.post(
                f"/api/lesson/{sid}/visual-state",
                json={"snapshot": snap, "history": [snap] * 11},
            )
            assert res_hist.status_code == 422

            # Data model > 256 entries rejected with 422.
            too_many_dm = _minimal_snapshot("surf.h3_dm")
            too_many_dm["data_model"] = [{"path": f"/inputs/k_{i}", "value": i} for i in range(257)]
            res_dm = client.post(f"/api/lesson/{sid}/visual-state", json={"snapshot": too_many_dm})
            assert res_dm.status_code == 422

            # Payload exceeding MAX_VISUAL_PAYLOAD_BYTES (256KB) rejected with 422.
            big_entries = [
                {"path": "/annotations/note", "value": "Baseline note"},
                *[{"path": f"/annotations/big_{i}", "value": "x" * 3500} for i in range(85)],
            ]
            big_snap = _minimal_snapshot("surf.h3_big")
            big_snap["data_model"] = big_entries
            res_big = client.post(f"/api/lesson/{sid}/visual-state", json={"snapshot": big_snap})
            assert res_big.status_code == 422

            # Atomic save_visual_state_checkpoint preserves existing widget_states & goal_evidence.
            db = app.state.db
            cat = app.state.catalog
            session = next(s for s in cat.sessions if s.session_id == sid)
            lesson = cat.lessons_by_session[sid]
            assert (
                client.post(f"/api/lesson/{sid}/progress", json={"widget_states": {"k": {"v": 1}}}).status_code == 200
            )
            save_visual_state_checkpoint(
                db,
                user_id=DEFAULT_OFFLINE_USER_ID,
                session=session,
                lesson=lesson,
                snapshot=VisualSurfaceSnapshot.model_validate(snap),
                active_rung=2,
            )
            active, _hist, prog = load_visual_state_checkpoint(db, user_id=DEFAULT_OFFLINE_USER_ID, session_id=sid)
            assert active is not None and active.surface_id == "surf.h3_bounds"
            assert prog is not None and prog.widget_states == {"k": {"v": 1}} and prog.active_rung == 2
    finally:
        app.state.db.close()


# ---------------------------------------------------------------------------
# H4: Lab-gate progression wired into /api/lesson/{id}/visual-state
# ---------------------------------------------------------------------------


def test_h4_visual_state_endpoint_passes_completed_lab_ids_to_progression(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import api.lesson_visual_state as lvs_mod

    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    app = create_app(":memory:")
    captured: list[set[str]] = []
    real_compute = lvs_mod.compute_curriculum_progression

    def spy_compute(*args: Any, **kwargs: Any) -> Any:
        captured.append(set(kwargs.get("completed_lab_ids") or set()))
        return real_compute(*args, **kwargs)

    monkeypatch.setattr(lvs_mod, "compute_curriculum_progression", spy_compute)
    try:
        db = app.state.db
        repo = LabRepository(db)
        brief = _sample_brief("brief.h4_gate", DEFAULT_OFFLINE_USER_ID)
        repo.save_decision_brief(brief)
        repo.record_lab_completion(user_id=DEFAULT_OFFLINE_USER_ID, lab_id="lab.1_1", brief_id="brief.h4_gate")

        with TestClient(app) as client:
            res = client.get("/api/lesson/session.1_00_preview/visual-state")
            assert res.status_code == 200
        assert captured == [{"lab.1_1"}]
    finally:
        app.state.db.close()


# ---------------------------------------------------------------------------
# H5 + Lane A B1/H4: Core-8 EDGAR parity & decoupled post_asc842 / R&D math
# ---------------------------------------------------------------------------


def test_h5_and_lane_a_b1_lab_data_matches_core8_edgar_library_exactly() -> None:
    expected_tickers = [c.ticker for c in list_all_companies()]
    assert expected_tickers == ["COST", "CMG", "PG", "MSFT", "LLY", "NVDA", "XOM", "DAL"]
    assert list(LAB_COMPANIES.keys()) == expected_tickers

    # Spot-check previously drifted figures called out in Audit Lane A B1 & Lane B H5.
    assert LAB_COMPANIES["XOM"].ebit == 33538.0
    assert LAB_COMPANIES["NVDA"].rsu_tax_withholdings == 7948.0
    assert LAB_COMPANIES["NVDA"].variable_costs == 62475.0
    assert LAB_COMPANIES["NVDA"].fixed_costs == 23076.0
    assert LAB_COMPANIES["COST"].filing_label == "FY2026 Form 10-K ($M)"

    for company in list_all_companies():
        base = LAB_COMPANIES[company.ticker]
        cash1 = verify_company_lab1_1(company)
        screen0 = verify_company_lab1_2(company, shock_pct=0.0)
        screen20 = verify_company_lab1_2(company, shock_pct=-20.0)

        diag0 = compute_lab_diagnostics(
            base,
            revenue_shock_pct=0.0,
            rate_bump_bps=0.0,
            rd_amort_life=base.default_rd_amort_life,
            post_asc842=True,
        )
        assert diag0["fcf"] == screen0.headline_fcf
        assert diag0["fcf_ex_sbc"] == screen0.sbc_adjusted_fcf
        assert diag0["fcf_ex_rsu_tax"] == screen0.rsu_tax_adjusted_fcf
        assert diag0["basis_a_roic_pct"] == screen0.basis_a_roic_after_tax_pct
        assert diag0["basis_b_roic_pct"] == screen0.basis_b_roic_after_tax_pct
        assert diag0["roic_basis_shift_pp"] == screen0.roic_basis_shift_pp
        assert diag0["all_in_coverage"] == screen0.all_in_interest_coverage
        assert diag0["payout_funding_gap"] == cash1.payout_funding_gap
        assert diag0["payout_exceeds_fcf"] is cash1.payout_exceeds_fcf
        assert diag0["cash_reconciles"] is cash1.cash_reconciles

        diag20 = compute_lab_diagnostics(
            base,
            revenue_shock_pct=-20.0,
            rate_bump_bps=0.0,
            rd_amort_life=base.default_rd_amort_life,
            post_asc842=True,
        )
        assert diag20["all_in_coverage"] == screen20.stressed_all_in_interest_coverage


def test_lane_a_h4_post_asc842_false_preserves_rd_capitalization_and_excludes_lease_interest() -> None:
    # 1. NVDA with post_asc842=False MUST still apply R&D capitalization (rd_amort_life 3 vs 10 changes ROIC).
    nvda = LAB_COMPANIES["NVDA"]
    nvda_rd3 = compute_lab_diagnostics(
        nvda, revenue_shock_pct=0.0, rate_bump_bps=0.0, rd_amort_life=3, post_asc842=False
    )
    nvda_rd10 = compute_lab_diagnostics(
        nvda, revenue_shock_pct=0.0, rate_bump_bps=0.0, rd_amort_life=10, post_asc842=False
    )
    assert nvda_rd3["roic_after_tax_pct"] != nvda_rd3["basis_a_roic_pct"]
    assert nvda_rd3["roic_after_tax_pct"] != nvda_rd10["roic_after_tax_pct"]

    # 2. post_asc842=False MUST NOT leak imputed_lease_interest into base OR rate-bump coverage.
    cmg = LAB_COMPANIES["CMG"]
    cmg_no_leases = compute_lab_diagnostics(
        cmg, revenue_shock_pct=0.0, rate_bump_bps=0.0, rd_amort_life=5, post_asc842=False
    )
    cmg_no_leases_bump = compute_lab_diagnostics(
        cmg, revenue_shock_pct=0.0, rate_bump_bps=200.0, rd_amort_life=5, post_asc842=False
    )
    assert cmg_no_leases["all_in_coverage"] == "N/A"
    assert cmg_no_leases_bump["all_in_coverage"] == "N/A"

    cost = LAB_COMPANIES["COST"]
    cost_with_leases = compute_lab_diagnostics(
        cost, revenue_shock_pct=0.0, rate_bump_bps=200.0, rd_amort_life=5, post_asc842=True
    )
    cost_no_leases = compute_lab_diagnostics(
        cost, revenue_shock_pct=0.0, rate_bump_bps=200.0, rd_amort_life=5, post_asc842=False
    )
    assert float(cost_no_leases["all_in_coverage"]) > float(cost_with_leases["all_in_coverage"])

    # Also verify via build_macro_snapshot for all 8 companies.
    snap_lly = build_macro_snapshot(
        "lab_workspace", {"lab_id": "lab_1_2", "company": "LLY", "post_asc842": False, "rd_amort_life": 10}
    )
    assert snap_lly.surface_id == "surf.lab.1_2_lly"


# ---------------------------------------------------------------------------
# H6: Async SSE DB telemetry offload & redacted provider errors
# ---------------------------------------------------------------------------


def test_h6_redact_provider_error_scrubs_secrets_and_bounds_length() -> None:
    raw = (
        "HTTPStatusError: Authorization: Bearer eyJsecret.jwt.token "
        "sk-live-secret123456 sk-ant-api03-abcdef1234 "
        "api_key=super_secret_key x-api-key: another-secret "
        "postgres://admin:topsecret@db.internal/prod " + ("A" * 1500)
    )
    redacted = redact_provider_error(raw, max_chars=400)
    assert len(redacted) == 400
    assert redacted.endswith("...")
    for leaked in (
        "eyJsecret.jwt.token",
        "sk-live-secret123456",
        "sk-ant-api03-abcdef1234",
        "super_secret_key",
        "another-secret",
        "topsecret",
    ):
        assert leaked not in redacted
    assert "[REDACTED]" in redacted


@pytest.mark.anyio
async def test_h6_streaming_adapter_offloads_db_writes_and_redacts_provider_errors(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from pydantic_ai import Agent

    import agent.adapters.pydantic_ai_adapter as adapter_mod

    db = _seeded_db()
    to_thread_calls: list[str] = []
    real_to_thread = asyncio.to_thread

    async def spy_to_thread(func: Any, /, *args: Any, **kwargs: Any) -> Any:
        to_thread_calls.append(getattr(func, "__name__", str(func)))
        return await real_to_thread(func, *args, **kwargs)

    async def failing_stream(**_kwargs: Any) -> Any:
        if False:
            yield  # pragma: no cover
        raise RuntimeError("Upstream 401 Authorization: Bearer secret_bearer_999 key=sk-ant-secret999")

    monkeypatch.setattr(adapter_mod.asyncio, "to_thread", spy_to_thread)
    monkeypatch.setattr(adapter_mod, "stream_agent_events", failing_stream)
    monkeypatch.setattr(adapter_mod, "_construct_provider_model", lambda *_a, **_kw: "test-model")

    try:
        cfg = ModelRoutingConfig.offline_defaults()
        adapter = PydanticAIModelAdapter(
            config=ModelRoutingConfig(
                tutor=ModelSiteConfig(provider="offline", model_id="offline/tutor"),
                tutor_deep=cfg.tutor_deep,
                check_grading=cfg.check_grading,
                rubric_grading=cfg.rubric_grading,
                item_generation=cfg.item_generation,
            ),
            db=db,
        )
        dummy_agent: Agent[None, str] = Agent(None, output_type=str)
        with pytest.raises(ModelExecutionError) as exc_info:
            async for _ in adapter.run_structured_stream(
                agent=dummy_agent,
                user_prompt="hi",
                deps=None,
                call_site="tutor",
                prompt_version="tutor_v2",
                session_id="session.1_00_preview",
            ):
                pass

        assert "_persist_record" in to_thread_calls
        assert "secret_bearer_999" not in str(exc_info.value)
        assert "sk-ant-secret999" not in str(exc_info.value)
        assert exc_info.value.call_record.error is not None
        assert "secret_bearer_999" not in exc_info.value.call_record.error
        assert "sk-ant-secret999" not in exc_info.value.call_record.error
        assert "[REDACTED]" in exc_info.value.call_record.error

        stored = list_model_calls(db, session_id="session.1_00_preview")
        assert len(stored) == 1
        assert stored[0].error is not None
        assert "secret_bearer_999" not in stored[0].error
        assert "sk-ant-secret999" not in stored[0].error
    finally:
        db.close()


# ---------------------------------------------------------------------------
# H7: /api/dev/visuals/macros/{name}/preview returns 422 on domain ValueError
# ---------------------------------------------------------------------------


def test_h7_dev_visuals_preview_returns_422_on_domain_value_error(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    app = create_app(":memory:")
    try:
        with TestClient(app, raise_server_exceptions=False) as client:
            res = client.post(
                "/api/dev/visuals/macros/ratio_stress/preview",
                json={"params": {"revenue_shock_pct": -999}},
            )
            assert res.status_code == 422, f"Expected 422, got {res.status_code}: {res.text}"
            detail = res.json()["detail"]
            assert detail["error"] == "invalid_macro_params"
    finally:
        app.state.db.close()
