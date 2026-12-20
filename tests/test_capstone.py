"""End-to-end Capstone valuation workflow tests: linear gating, ValuationModel interrogation, tornado math, and isolated model_task grading (§3, §6.5, §14)."""

from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path

from fastapi.testclient import TestClient

from api.app import create_app
from core.domain import Mastery
from core.finance.sensitivity import FcffModelInputs
from core.loader import load_curriculum
from core.progression import compute_curriculum_progression, ordered_catalog_sessions
from retrieval.adapters.local_embeddings import LocalHashEmbeddings
from retrieval.adapters.memory_store import InMemoryVectorStore
from retrieval.pipeline.runner import run_pipeline
from widgets.schemas.valuation_model import compute_valuation_snapshot

REPO_ROOT = Path(__file__).resolve().parents[1]
CAPSTONE_SESSION_ID = "session.7_20_aging_gracefully"


def _seed_retrieval_index(tmp_path: Path) -> Path:
    snap = tmp_path / "05_index.jsonl"
    run_pipeline(
        repo_root=REPO_ROOT,
        out_dir=tmp_path / "pipeline",
        concept_tags_path=tmp_path / "concept_tags.json",
        snapshot_path=snap,
        embeddings=LocalHashEmbeddings(),
        store=InMemoryVectorStore(),
    )
    return snap


def test_capstone_is_gated_on_track5_and_track6_concepts() -> None:
    """Capstone session stays locked linearly and by Concept DAG until earlier classes and concepts are mastered (§3)."""
    catalog = load_curriculum()
    graph = catalog.concept_graph
    capstone = catalog.get_session(CAPSTONE_SESSION_ID)
    assert capstone.is_capstone is True
    assert capstone.has_test is False
    objs = catalog.get_objectives(CAPSTONE_SESSION_ID)

    # 1. Linear progression: locked at start, unlocked once prior 162 sessions complete or unlock_all=True.
    ordered = ordered_catalog_sessions(catalog)
    assert ordered[-1].session_id == CAPSTONE_SESSION_ID
    prog_start = compute_curriculum_progression(catalog, completed_session_ids=())
    assert prog_start.get_session(CAPSTONE_SESSION_ID).unlocked is False
    assert prog_start.get_session(CAPSTONE_SESSION_ID).locked_reason is not None

    prog_done = compute_curriculum_progression(
        catalog,
        completed_session_ids={s.session_id for s in ordered[:-1]},
        completed_lab_ids={"lab.1_2"},
    )
    assert prog_done.get_session(CAPSTONE_SESSION_ID).unlocked is True

    # 2. Concept DAG: Capstone concept depends on Track 5 Valuation and Narrative concepts.
    unlocked_zero, missing_zero = graph.is_session_unlockable(capstone, objs, {})
    assert unlocked_zero is False
    assert "concept.terminal_value_gordon" in missing_zero
    assert "concept.operating_to_equity_bridge" in missing_zero
    assert "concept.pe_ratio_fundamentals" in missing_zero
    assert "concept.ev_ebitda_multiple" in missing_zero

    now = datetime.now(UTC)
    all_ready = {cid: Mastery(user_id="u1", concept_id=cid, level="working", last_seen=now) for cid in missing_zero}
    unlocked_ready, missing_ready = graph.is_session_unlockable(capstone, objs, all_ready)
    assert unlocked_ready is True
    assert missing_ready == []


def test_capstone_reachable_from_dag_entry() -> None:
    """Starting from session 1, completing unlocked sessions and enabled Class-end labs reaches all 163 sessions including Capstone with zero deadlocks."""
    catalog = load_curriculum()
    ordered = ordered_catalog_sessions(catalog)
    assert len(ordered) == 163

    completed: set[str] = set()
    completed_labs: set[str] = set()
    passes = 0
    while len(completed) < len(ordered):
        passes += 1
        prog = compute_curriculum_progression(
            catalog,
            completed_session_ids=completed,
            completed_lab_ids=completed_labs,
        )
        newly_unlocked = [
            s.session_id for s in ordered if s.session_id not in completed and prog.get_session(s.session_id).unlocked
        ]
        newly_unlocked_gate_labs = [
            lab.lab_id
            for lab in prog.labs.values()
            if lab.enabled and lab.is_class_gate and lab.unlocked and lab.lab_id not in completed_labs
        ]
        if passes == 1:
            assert newly_unlocked == ["session.1_00_preview"]
            assert CAPSTONE_SESSION_ID not in newly_unlocked
        assert newly_unlocked or newly_unlocked_gate_labs, f"Linear progression deadlock at pass {passes}"
        completed.update(newly_unlocked)
        completed_labs.update(newly_unlocked_gate_labs)

    assert len(completed) == 163
    assert "lab.1_2" in completed_labs
    assert CAPSTONE_SESSION_ID in completed
    assert passes == 164


def test_capstone_end_to_end_valuation_interrogation_and_isolated_assessment(tmp_path: Path) -> None:
    """Full Capstone flow: locked -> unlock_all -> ValuationModel interrogation on bad g -> tornado math -> complete Capstone + BondBuilder model_task solid mastery."""
    db_path = tmp_path / "capstone.db"
    snap_path = _seed_retrieval_index(tmp_path)
    app = create_app(database_dsn=f"sqlite:///{db_path}", index_path=snap_path)

    with TestClient(app) as client:
        # Before unlocking: curriculum marks Capstone locked and /start returns 403.
        cur_before = client.get("/api/curriculum").json()
        cap_card_before = next(
            s
            for t in cur_before["tracks"]
            for m in t["modules"]
            for s in m["sessions"]
            if s["session"]["session_id"] == CAPSTONE_SESSION_ID
        )
        assert cap_card_before["unlocked"] is False
        assert client.post(f"/api/lesson/{CAPSTONE_SESSION_ID}/start", json={}).status_code == 403

        # Enable persisted "Unlock all / Jump ahead" mode so learner can jump directly to Capstone.
        pref = client.put("/api/curriculum/preferences", json={"unlock_all": True})
        assert pref.status_code == 200
        assert pref.json()["unlock_all"] is True

        cur_after = client.get("/api/curriculum").json()
        cap_card_after = next(
            s
            for t in cur_after["tracks"]
            for m in t["modules"]
            for s in m["sessions"]
            if s["session"]["session_id"] == CAPSTONE_SESSION_ID
        )
        assert cap_card_after["unlocked"] is True

        # 1. Start Capstone session -> jump to Beat 2 mounting ValuationModel + Capstone rule.
        started = client.post(f"/api/lesson/{CAPSTONE_SESSION_ID}/start", json={})
        assert started.status_code == 200
        start_body = started.json()
        assert len(start_body["turns"]) == 1
        assert start_body["has_test"] is False
        turn1 = start_body["turns"][0]["tutor_turn"]
        combined_t1 = " ".join(p["text"] for p in turn1["say"])
        assert "Capstone rule:" in combined_t1

        beat2_id = "beat.7_20_aging_gracefully_02_mechanics"
        jumped = client.post(
            f"/api/lesson/{CAPSTONE_SESSION_ID}/turn",
            json={"action": "jump_beat", "beat_id": beat2_id},
        )
        assert jumped.status_code == 200
        turn_b2 = jumped.json()["turns"][-1]["tutor_turn"]
        assert any(m["widget"] == "ValuationModel" for m in turn_b2["mount"])
        combined_b2 = " ".join(p["text"] for p in turn_b2["say"])
        assert "Worked check (done by the calculator)" in combined_b2

        clinic_base = dict(
            base_revenue=4800.0,
            revenue_growth_yr1_5_pct=6.0,
            target_operating_margin_pct=24.0,
            tax_rate_pct=26.0,
            sales_to_capital_ratio=2.2,
            wacc_pct=10.8,
            terminal_growth_pct=2.5,
            terminal_roic_pct=14.0,
            excess_cash=620.0,
            debt=1450.0,
            shares_outstanding=100.0,
            current_market_price=68.0,
        )

        # 2. Learner drags terminal_growth_pct to 5.5% (> 4.25% US risk-free rate) in ValuationModel (§6.5).
        high_g_snapshot = compute_valuation_snapshot(
            FcffModelInputs(**{**clinic_base, "terminal_growth_pct": 5.5})
        ).model_dump(mode="json")
        ev_resp = client.post(
            "/api/widgets/events",
            json={
                "session_id": CAPSTONE_SESSION_ID,
                "beat_id": beat2_id,
                "widget": "ValuationModel",
                "control": "terminal_growth_pct",
                "old_value": 2.5,
                "new_value": 5.5,
                "output_snapshot": high_g_snapshot,
            },
        )
        assert ev_resp.status_code == 201

        interrogate = client.post(
            f"/api/lesson/{CAPSTONE_SESSION_ID}/turn",
            json={"action": "message", "message": "How does my terminal growth assumption affect intrinsic valuation?"},
        )
        assert interrogate.status_code == 200
        turn2 = interrogate.json()["turns"][-1]["tutor_turn"]
        combined_t2 = " ".join(p["text"] for p in turn2["say"])
        assert "4.25% risk-free rate" in combined_t2
        assert "can't hold forever" in combined_t2

        # 3. Learner pushes terminal_growth_pct >= WACC -> tutor calls out Gordon denominator breakdown (WACC - g).
        broken_g_snapshot = compute_valuation_snapshot(
            FcffModelInputs(**{**clinic_base, "terminal_growth_pct": 11.0})
        ).model_dump(mode="json")
        assert broken_g_snapshot["valuation_status"] == "invalid_terminal_growth"
        ev_bad = client.post(
            "/api/widgets/events",
            json={
                "session_id": CAPSTONE_SESSION_ID,
                "beat_id": beat2_id,
                "widget": "ValuationModel",
                "control": "terminal_growth_pct",
                "old_value": 5.5,
                "new_value": 11.0,
                "output_snapshot": broken_g_snapshot,
            },
        )
        assert ev_bad.status_code == 201

        gordon_turn = client.post(
            f"/api/lesson/{CAPSTONE_SESSION_ID}/turn",
            json={"action": "message", "message": "What happened to terminal value in my valuation model?"},
        )
        assert gordon_turn.status_code == 200
        combined_t3 = " ".join(p["text"] for p in gordon_turn.json()["turns"][-1]["tutor_turn"]["say"])
        assert "WACC - g" in combined_t3

        # 4. Complete exercise-only Capstone via POST /complete (and verify /api/assessment/create returns 422).
        assert client.post("/api/assessment/create", json={"session_id": CAPSTONE_SESSION_ID}).status_code == 422
        comp_resp = client.post(f"/api/lesson/{CAPSTONE_SESSION_ID}/complete")
        assert comp_resp.status_code == 200
        assert comp_resp.json()["session_completed"] is True

        # 5. SensitivityTornado compute_finance check on Track 5 Valuation growth session.
        tornado_start = client.post("/api/lesson/session.5_08_estimating_growth/start", json={})
        assert tornado_start.status_code == 200
        tornado_jump = client.post(
            "/api/lesson/session.5_08_estimating_growth/turn",
            json={"action": "jump_beat", "beat_id": "beat.5_08_estimating_growth_02_mechanics"},
        )
        assert tornado_jump.status_code == 200
        tornado_turn = tornado_jump.json()["turns"][-1]["tutor_turn"]
        assert any(m["widget"] == "SensitivityTornado" for m in tornado_turn["mount"])
        assert "top value drivers by swing" in " ".join(p["text"] for p in tornado_turn["say"])

        # 6. Isolated assessment with deterministic BondBuilder model_task -> promotes bond concept to SOLID.
        created = client.post(
            "/api/assessment/create",
            json={"session_id": "session.3_07_valuing_bonds", "resume_existing": False},
        )
        assert created.status_code == 200
        asmt = created.json()
        assessment_id = asmt["assessment_id"]
        assert any(it["item_id"] == "item.3_07_valuing_bonds_mdl01" for it in asmt["items"])

        for item in asmt["items"]:
            assert "correct_option_id" not in item and "expected_assertions" not in item
            full_item = app.state.assessment_repo.get_pool_item(item["item_id"])
            assert full_item is not None
            if full_item.item_type == "model_task":
                answer = {"inputs": {"yield_pct": 6.0}}
            elif full_item.item_type == "multiple_choice":
                answer = {"selected_option_id": full_item.correct_option_id}
            else:
                answer = {"text": " ".join(c.description for c in full_item.rubric)}
            save_resp = client.post(
                f"/api/assessment/{assessment_id}/save",
                json={"item_id": item["item_id"], "answer": answer},
            )
            assert save_resp.status_code == 200

        submitted = client.post(f"/api/assessment/{assessment_id}/submit", json={})
        assert submitted.status_code == 200
        result = submitted.json()
        assert result["passed"] is True
        mdl_grade = next(g for g in result["item_grades"] if g["item_id"] == "item.3_07_valuing_bonds_mdl01")
        assert mdl_grade["correct"] is True
        assert "your numbers check out" in mdl_grade["justification"].lower()
        bond_mastery = client.get("/api/mastery/concept.bond_price_yield_inverse").json()
        assert bond_mastery["status"]["level"] == "solid"
        assert len(bond_mastery["evidence"]) >= 1
