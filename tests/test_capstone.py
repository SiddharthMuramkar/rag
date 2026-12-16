"""End-to-end Capstone valuation workflow tests: Track 5/6 DAG gating, tutor interrogation, and isolated model_task grading (§3, §6.5, §14)."""

from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path

from fastapi.testclient import TestClient

from api.app import create_app
from core.domain import Mastery
from core.finance.sensitivity import FcffModelInputs
from core.loader import load_curriculum
from persistence.db import Database
from persistence.mastery_repo import MasteryRepository
from persistence.migrator import apply_migrations
from retrieval.adapters.local_embeddings import LocalHashEmbeddings
from retrieval.adapters.memory_store import InMemoryVectorStore
from retrieval.pipeline.runner import run_pipeline
from widgets.schemas.valuation_model import compute_valuation_snapshot

REPO_ROOT = Path(__file__).resolve().parents[1]
CAPSTONE_SESSION_ID = "session.7_2_capstone_valuation"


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
    """Capstone session remains locked until Track 5, Track 6, and Track 7.1 prerequisite concepts reach >= working (§3)."""
    catalog = load_curriculum()
    graph = catalog.concept_graph
    capstone = catalog.get_session(CAPSTONE_SESSION_ID)
    assert capstone.is_capstone is True
    objs = catalog.get_objectives(CAPSTONE_SESSION_ID)

    # 1. Zero mastery -> locked with Track 5 & Track 6 missing concepts
    unlocked_zero, missing_zero = graph.is_session_unlockable(capstone, objs, {})
    assert unlocked_zero is False
    assert "concept.terminal_value_gordon" in missing_zero
    assert "concept.operating_to_equity_bridge" in missing_zero
    assert "concept.pe_ratio_fundamentals" in missing_zero
    assert "concept.ev_ebitda_multiple" in missing_zero
    assert "concept.narrative_and_numbers" in missing_zero

    # 2. Track 5 solid but Track 6 unseen -> STILL locked (§3 Capstone gated on Track 5 and 6)
    now = datetime.now(UTC)
    track6_concepts = {c.concept_id for c in graph.all_concepts() if c.track_id == "track.6_relative_valuation"}
    without_track6 = {
        cid: Mastery(user_id="u1", concept_id=cid, level="solid", last_seen=now)
        for cid in missing_zero
        if cid not in track6_concepts
    }
    unlocked_no_t6, missing_no_t6 = graph.is_session_unlockable(capstone, objs, without_track6)
    assert unlocked_no_t6 is False
    assert any(cid in track6_concepts for cid in missing_no_t6)

    # 3. All prerequisites at working/solid -> unlocked!
    all_ready = {cid: Mastery(user_id="u1", concept_id=cid, level="working", last_seen=now) for cid in missing_zero}
    unlocked_ready, missing_ready = graph.is_session_unlockable(capstone, objs, all_ready)
    assert unlocked_ready is True
    assert missing_ready == []


def test_capstone_reachable_from_dag_entry() -> None:
    """Starting from zero mastery, iteratively completing unlocked sessions reaches all 12 sessions including Capstone with zero deadlocks."""
    catalog = load_curriculum()
    graph = catalog.concept_graph
    sessions = catalog.sessions
    assert len(sessions) == 12

    mastery: dict[str, Mastery] = {}
    completed: set[str] = set()
    now = datetime.now(UTC)
    passes = 0

    while len(completed) < len(sessions):
        passes += 1
        newly_unlocked = [
            session
            for session in sessions
            if session.session_id not in completed
            and graph.is_session_unlockable(session, catalog.get_objectives(session.session_id), mastery)[0]
        ]
        if passes == 1:
            assert CAPSTONE_SESSION_ID not in {s.session_id for s in newly_unlocked}
        assert newly_unlocked, (
            f"DAG deadlock on pass {passes}: remaining={[s.session_id for s in sessions if s.session_id not in completed]}"
        )
        for session in newly_unlocked:
            completed.add(session.session_id)
            lesson = catalog.get_lesson(session.session_id)
            session_concepts = (
                {cid for obj in catalog.get_objectives(session.session_id) for cid in obj.concept_ids}
                | {beat.concept_id for beat in lesson.beats}
                | {beat.check.concept_id for beat in lesson.beats if beat.check is not None}
            )
            level = "solid" if session.is_capstone else "working"
            for cid in session_concepts:
                mastery[cid] = Mastery(user_id="dag-learner", concept_id=cid, level=level, last_seen=now)

    assert len(completed) == 12
    assert CAPSTONE_SESSION_ID in completed
    assert passes >= 2


def test_capstone_end_to_end_valuation_interrogation_and_isolated_assessment(tmp_path: Path) -> None:
    """Full Capstone flow: unlock -> ValuationModel interrogation on bad g -> tornado math -> isolated Capstone model_task -> solid mastery."""
    db_path = tmp_path / "capstone.db"
    snap_path = _seed_retrieval_index(tmp_path)

    # Unlock Capstone for offline-learner by recording working mastery on all Capstone prerequisite concepts.
    catalog = load_curriculum()
    capstone = catalog.get_session(CAPSTONE_SESSION_ID)
    objs = catalog.get_objectives(CAPSTONE_SESSION_ID)
    _, prereqs = catalog.concept_graph.is_session_unlockable(capstone, objs, {})

    db = Database(f"sqlite:///{db_path}")
    apply_migrations(db)
    app = create_app(database_dsn=f"sqlite:///{db_path}", index_path=snap_path)

    with TestClient(app) as client:
        # Before prerequisites: curriculum marks Capstone locked.
        cur_before = client.get("/api/curriculum").json()
        cap_card_before = next(
            s
            for t in cur_before["tracks"]
            for m in t["modules"]
            for s in m["sessions"]
            if s["session"]["session_id"] == CAPSTONE_SESSION_ID
        )
        assert cap_card_before["unlocked"] is False

        # Record working mastery on all external prerequisites (simulating Tracks 1-7.1 completion).
        mastery_repo = MasteryRepository(db)
        for cid in prereqs:
            mastery_repo.record_lesson_evidence(
                user_id="offline-learner",
                concept_id=cid,
                kind="beat_check",
                target_level="working",
                source_id="test.prereq_setup",
                summary=f"Met prerequisite {cid} before Capstone.",
            )

        # Now curriculum reports Capstone unlocked.
        cur_after = client.get("/api/curriculum").json()
        cap_card_after = next(
            s
            for t in cur_after["tracks"]
            for m in t["modules"]
            for s in m["sessions"]
            if s["session"]["session_id"] == CAPSTONE_SESSION_ID
        )
        assert cap_card_after["unlocked"] is True

        # 1. Start Capstone session -> Beat 1 mounts ValuationModel + weaves cross-track callbacks + runs fcff_valuation in code.
        started = client.post(f"/api/lesson/{CAPSTONE_SESSION_ID}/start", json={})
        assert started.status_code == 200
        start_body = started.json()
        assert len(start_body["turns"]) == 1
        beat1_id = start_body["progress"]["current_beat_id"]
        turn1 = start_body["turns"][0]["tutor_turn"]
        assert any(m["widget"] == "ValuationModel" for m in turn1["mount"])
        combined_t1 = " ".join(p["text"] for p in turn1["say"])
        assert "Worked check (computed in code)" in combined_t1
        assert "Capstone rule:" in combined_t1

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
                "beat_id": beat1_id,
                "widget": "ValuationModel",
                "control": "terminal_growth_pct",
                "old_value": 2.5,
                "new_value": 5.5,
                "output_snapshot": high_g_snapshot,
            },
        )
        assert ev_resp.status_code == 201

        # Next tutor turn interrogates why terminal growth exceeds the 4.25% risk-free rate instead of supplying inputs.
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
                "beat_id": beat1_id,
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

        # Learner corrects terminal_growth_pct back below the 4.25% risk-free rate and WACC before running sensitivity.
        fixed_g_snapshot = compute_valuation_snapshot(
            FcffModelInputs(**{**clinic_base, "terminal_growth_pct": 3.0})
        ).model_dump(mode="json")
        assert fixed_g_snapshot["valid_model"] is True
        ev_fixed = client.post(
            "/api/widgets/events",
            json={
                "session_id": CAPSTONE_SESSION_ID,
                "beat_id": beat1_id,
                "widget": "ValuationModel",
                "control": "terminal_growth_pct",
                "old_value": 11.0,
                "new_value": 3.0,
                "output_snapshot": fixed_g_snapshot,
            },
        )
        assert ev_fixed.status_code == 201

        # 4. Jump to Beat 2 (SensitivityTornado) -> compute_finance runs fcff_tornado in code.
        beat2_resp = client.post(
            f"/api/lesson/{CAPSTONE_SESSION_ID}/turn",
            json={"action": "jump_beat", "beat_id": "beat.7_2_02_capstone_sensitivity_defense"},
        )
        assert beat2_resp.status_code == 200
        beat2_turn = beat2_resp.json()["turns"][-1]["tutor_turn"]
        assert any(m["widget"] == "SensitivityTornado" for m in beat2_turn["mount"])
        combined_b2 = " ".join(p["text"] for p in beat2_turn["say"])
        assert "top value drivers by swing" in combined_b2

        # 5. Isolated Capstone Assessment -> deterministic ValuationModel model_task grading -> promotes Capstone concept to SOLID.
        created = client.post(
            "/api/assessment/create",
            json={"session_id": CAPSTONE_SESSION_ID, "resume_existing": False},
        )
        assert created.status_code == 200
        asmt = created.json()
        assessment_id = asmt["assessment_id"]
        if not any(it["item_id"] == "item.7_2_cap_mdl_01" for it in asmt["items"]):
            discarded = client.post(f"/api/assessment/{assessment_id}/discard", json={})
            assert discarded.status_code == 200
            created = client.post(
                "/api/assessment/create",
                json={"session_id": CAPSTONE_SESSION_ID, "resume_existing": False},
            )
            assert created.status_code == 200
            asmt = created.json()
            assessment_id = asmt["assessment_id"]

        assert any(it["item_id"] == "item.7_2_cap_mdl_01" for it in asmt["items"])

        # Seeded items for Capstone include model_task, multiple_choice, numeric, interpretation.
        answers_by_id = {
            "item.7_2_cap_mdl_01": {
                "inputs": {
                    "target_operating_margin_pct": 22.0,
                    "wacc_pct": 10.0,
                    "terminal_growth_pct": 3.0,
                }
            },
            "item.7_2_cap_mc_02": {"selected_option_id": "opt_a"},
            "item.7_2_cap_num_03": {"value": 96.25, "unit": "$k"},
            "item.7_2_cap_int_04": {
                "text": (
                    "The three most load-bearing assumptions are WACC (discount rate), target operating margin (22%), "
                    "and revenue growth because they produce the largest tornado sensitivity swings. I would reject or "
                    "counter the $68k offer because even downside sensitivity cases ($83.5k to $90.2k) remain well "
                    "above $68k, and peer EV/EBITDA multiples (8.5x vs 6.4x implied) corroborate the underpricing."
                )
            },
        }
        for item in asmt["items"]:
            assert "correct_option_id" not in item and "expected_assertions" not in item
            save_resp = client.post(
                f"/api/assessment/{assessment_id}/save",
                json={"item_id": item["item_id"], "answer": answers_by_id[item["item_id"]]},
            )
            assert save_resp.status_code == 200

        submitted = client.post(f"/api/assessment/{assessment_id}/submit", json={})
        assert submitted.status_code == 200
        result = submitted.json()
        assert result["passed"] is True
        mdl_grade = next(g for g in result["item_grades"] if g["item_id"] == "item.7_2_cap_mdl_01")
        assert mdl_grade["correct"] is True
        assert "deterministically" in mdl_grade["justification"].lower()
        cap_mastery = client.get("/api/mastery/concept.capstone_business_valuation").json()
        assert cap_mastery["status"]["level"] == "solid"
        assert len(cap_mastery["evidence"]) >= 1
