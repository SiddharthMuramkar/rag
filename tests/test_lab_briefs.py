"""`GET /api/labs/briefs`: what a learner decided in the practice labs, oldest first."""

from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path

from fastapi.testclient import TestClient

from api.app import create_app
from core.domain import DecisionBrief, EvidencePill, LabVerdict, TrapOutcome


def test_decisions_come_back_oldest_first_whatever_order_they_were_saved_in(tmp_path: Path) -> None:
    app = create_app(f"sqlite:///{tmp_path / 'briefs.db'}")
    headers = {"x-learner-id": "learner.briefs"}
    try:
        with TestClient(app) as client:
            nothing_yet = client.get("/api/labs/briefs", headers=headers)
            assert (nothing_yet.status_code, nothing_yet.json()["briefs"]) == (200, [])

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
            assert [b["brief_id"] for b in body["briefs"]] == ["brief.cost_1_1", "brief.cost_1_2"]
            assert body["briefs"][0]["verdict"]["primary_call"] == "Cash-Backed"
            assert body["briefs"][1]["verdict"]["secondary_call"] == "Watchlist"
    finally:
        app.state.db.close()
