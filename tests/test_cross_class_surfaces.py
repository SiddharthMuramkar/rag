"""Backend tests for Issue #102: GET /api/labs/briefs, live 7_00 Concept Map hydration, and Refresh Queue surfacing."""

from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path

from fastapi.testclient import TestClient

from api.app import create_app
from core.domain import DecisionBrief, EvidencePill, LabVerdict, TrapOutcome


def test_labs_briefs_endpoint_empty_then_chronological(tmp_path: Path) -> None:
    """GET /api/labs/briefs returns calm empty state before Lab 1.1 and chronological Decision Briefs once saved."""
    app = create_app(f"sqlite:///{tmp_path / 'briefs.db'}")
    headers = {"x-learner-id": "learner.briefs"}
    try:
        with TestClient(app) as client:
            # Empty state before Anchor Company selection or Lab 1.1 completion.
            empty_res = client.get("/api/labs/briefs", headers=headers)
            assert empty_res.status_code == 200
            empty_body = empty_res.json()
            assert empty_body["anchor_company"] is None
            assert empty_body["briefs"] == []
            assert len(empty_body["lab_titles"]) == 17
            assert "Follow the Cash" in empty_body["lab_titles"]["lab.1_1"]

            # Save Anchor Company and two Decision Briefs out of chronological insertion order.
            lab_repo = app.state.lab_repo
            t1 = datetime(2026, 3, 1, 10, 0, tzinfo=UTC)
            t2 = datetime(2026, 3, 15, 14, 30, tzinfo=UTC)
            lab_repo.save_anchor_company(user_id="learner.briefs", ticker="COST", now=t1)

            brief_2 = DecisionBrief(
                brief_id="brief.cost_1_2",
                user_id="learner.briefs",
                lab_id="lab.1_2",
                class_number=1,
                ticker="COST",
                peer_ticker="XOM",
                verdict=LabVerdict(primary_call="Safe Cushion", secondary_call="Watchlist"),
                evidence_pills=[
                    EvidencePill(
                        label="All-In Coverage", computed_path="/computed/all_in_coverage", formatted_value="28.4x"
                    ),
                    EvidencePill(
                        label="Adjusted ROIC", computed_path="/computed/adjusted_roic", formatted_value="24.1%"
                    ),
                ],
                falsifier="Operating margin falling below 2.5% for two straight quarters would break my thesis.",
                trap_outcomes=[
                    TrapOutcome(
                        trap_id="trap.cost_leases",
                        concept_id="concept.rd_and_lease_capitalization",
                        severity="opinion_stress",
                        status="clear",
                        note="Checked post-ASC 842 lease balance without double counting.",
                    )
                ],
                revision_count=0,
                created_at=t2,
                updated_at=t2,
            )
            brief_1 = DecisionBrief(
                brief_id="brief.cost_1_1",
                user_id="learner.briefs",
                lab_id="lab.1_1",
                class_number=1,
                ticker="COST",
                peer_ticker="NVDA",
                verdict=LabVerdict(primary_call="Cash-Backed"),
                evidence_pills=[
                    EvidencePill(label="Operating Cash Flow", computed_path="/computed/ocf", formatted_value="$11.3B"),
                    EvidencePill(label="Headline FCF", computed_path="/computed/fcf", formatted_value="$6.6B"),
                ],
                falsifier="Cash flow falling below net income for a full fiscal year would change my mind.",
                trap_outcomes=[],
                revision_count=0,
                created_at=t1,
                updated_at=t1,
            )
            lab_repo.save_decision_brief(brief_2)
            lab_repo.save_decision_brief(brief_1)

            res = client.get("/api/labs/briefs", headers=headers)
            assert res.status_code == 200
            body = res.json()
            assert body["anchor_company"]["ticker"] == "COST"
            assert [b["brief_id"] for b in body["briefs"]] == ["brief.cost_1_1", "brief.cost_1_2"]
            assert body["briefs"][0]["verdict"]["primary_call"] == "Cash-Backed"
            assert body["briefs"][1]["verdict"]["secondary_call"] == "Watchlist"

            # Optional ticker filter works cleanly.
            other = client.get("/api/labs/briefs?ticker=PG", headers=headers)
            assert other.status_code == 200
            assert other.json()["briefs"] == []
    finally:
        app.state.db.close()


def test_session_7_00_hydrates_live_concept_map_instead_of_static_fixture(tmp_path: Path) -> None:
    """session.7_00_class_overview replaces static ConceptMap fixture props with live 76-node/148-edge learner mastery."""
    app = create_app(f"sqlite:///{tmp_path / 'live_7_00.db'}")
    headers = {"x-learner-id": "learner.live_map"}
    try:
        with TestClient(app) as client:
            assert (
                client.put("/api/curriculum/preferences", json={"unlock_all": True}, headers=headers).status_code == 200
            )

            start = client.post("/api/lesson/session.7_00_class_overview/start", headers=headers)
            assert start.status_code == 200
            jump = client.post(
                "/api/lesson/session.7_00_class_overview/turn",
                json={"action": "jump_beat", "beat_id": "beat.7_00_class_overview_02_mechanics"},
                headers=headers,
            )
            assert jump.status_code == 200
            state = jump.json()

            beat_2 = next(
                b for b in state["lesson"]["beats"] if b["beat_id"] == "beat.7_00_class_overview_02_mechanics"
            )
            beat_map = next(w for w in beat_2["widgets"] if w["widget"] == "ConceptMap")
            turn_map = next(w for w in state["turns"][-1]["tutor_turn"]["mount"] if w["widget"] == "ConceptMap")

            for mount in (beat_map, turn_map):
                props = mount["props"]
                assert len(props["tracks"]) == 7
                assert len(props["nodes"]) == 76
                assert len(props["edges"]) == 148
                edge_pairs = {(e["prerequisite_id"], e["dependent_id"]) for e in props["edges"] if e["cross_track"]}
                assert len(edge_pairs) == 67
                assert ("concept.income_statement", "concept.mean_vs_median") in edge_pairs
                assert props["selected_concept_id"] == "concept.narrative_and_numbers"
                # Fresh learner must NOT inherit static fixture's fake "solid" mastery.
                solid_nodes = [n for n in props["nodes"] if n["level"] == "solid"]
                assert solid_nodes == []

            # Record real solid mastery for one concept -> 7_00 reflects it live immediately on next read.
            attempt = app.state.assessment_runtime.create_assessment(
                user_id="learner.live_map",
                session_id="session.1_02_income_statements",
                resume_existing=False,
            )
            app.state.mastery_repo.record_assessment_evidence(
                user_id="learner.live_map",
                concept_id="concept.income_statement",
                passed=True,
                attempt_id=attempt.attempt_id,
                item_id=attempt.items[0].item_id,
                source_id="asmt.live_7_00_check",
                summary="Passed short test on income statements.",
                recorded_at=datetime.now(UTC),
            )
            refreshed = client.post("/api/lesson/session.7_00_class_overview/start", headers=headers)
            assert refreshed.status_code == 200
            refreshed_state = refreshed.json()
            latest_map = next(
                w for w in refreshed_state["turns"][-1]["tutor_turn"]["mount"] if w["widget"] == "ConceptMap"
            )
            income_node = next(n for n in latest_map["props"]["nodes"] if n["concept_id"] == "concept.income_statement")
            assert income_node["level"] == "solid"
            assert income_node["status"] == "solid"
    finally:
        app.state.db.close()


def test_missed_interleaved_review_surfaces_immediately_in_refresh_queue(tmp_path: Path) -> None:
    """Missing an interleaved_review check keeps solid mastery and immediately surfaces in GET /api/mastery due_for_refresh."""
    app = create_app(f"sqlite:///{tmp_path / 'refresh_queue.db'}")
    headers = {"x-learner-id": "learner.refresh"}
    try:
        now = datetime.now(UTC)
        with TestClient(app) as client:
            assert (
                client.put("/api/curriculum/preferences", json={"unlock_all": True}, headers=headers).status_code == 200
            )
            attempt = app.state.assessment_runtime.create_assessment(
                user_id="learner.refresh",
                session_id="session.1_02_income_statements",
                resume_existing=False,
            )
            item_id = attempt.items[0].item_id
            # First certify solid mastery cleanly.
            app.state.mastery_repo.record_assessment_evidence(
                user_id="learner.refresh",
                concept_id="concept.accrual_vs_cash",
                passed=True,
                attempt_id=attempt.attempt_id,
                item_id=item_id,
                source_id="asmt.initial_pass",
                summary="Passed initial mastery test.",
                role="current_lesson",
                recorded_at=now,
            )
            # Advance review_stage once via passed interleaved review.
            app.state.mastery_repo.record_assessment_evidence(
                user_id="learner.refresh",
                concept_id="concept.accrual_vs_cash",
                passed=True,
                attempt_id=attempt.attempt_id,
                item_id=item_id,
                source_id="asmt.review_pass",
                summary="Passed spaced recall check.",
                role="interleaved_review",
                recorded_at=now,
            )
            # Now miss a later interleaved review: must preserve solid mastery, reset review_stage=0, and surface immediately.
            app.state.mastery_repo.record_assessment_evidence(
                user_id="learner.refresh",
                concept_id="concept.accrual_vs_cash",
                passed=False,
                attempt_id=attempt.attempt_id,
                item_id=item_id,
                source_id="asmt.review_miss",
                summary="Missed interleaved review item.",
                role="interleaved_review",
                recorded_at=now,
            )
            res = client.get("/api/mastery", headers=headers)
            assert res.status_code == 200
            body = res.json()
            due_ids = [c["concept_id"] for c in body["due_for_refresh"]]
            assert "concept.accrual_vs_cash" in due_ids
            entry = next(c for c in body["due_for_refresh"] if c["concept_id"] == "concept.accrual_vs_cash")
            assert entry["level"] == "solid"
            assert entry["review_stage"] == 0
            assert entry["needs_resurfacing"] is True
    finally:
        app.state.db.close()
