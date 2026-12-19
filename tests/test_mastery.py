"""Phase 5 tests for mastery levels, immutable evidence ledger, decay schedules, interleaved reviews, and /api/mastery."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient

from api.app import create_app
from assessment.item_bank import load_seed_items
from assessment.ports import RubricGradeOutput
from assessment.runtime import AssessmentRuntime
from core.domain import (
    ClassificationItem,
    CriterionScore,
    InterpretationItem,
    Mastery,
    ModelTaskItem,
    MultipleChoiceItem,
    NumericItem,
)
from core.loader import load_curriculum
from mastery.decay import (
    DECAY_WINDOWS_DAYS,
    FLOOR_CONFIDENCE,
    apply_decay,
    classify_concept_nodes,
    evaluate_decay,
    select_due_concepts_for_assessment,
    select_due_concepts_for_lesson,
)
from mastery.service import MasteryService
from persistence.assessment_repo import AssessmentRepository
from persistence.db import Database
from persistence.mastery_repo import MasteryRepository
from persistence.migrator import apply_migrations
from persistence.progression import set_unlock_all
from persistence.seed import seed_baseline_rows


class _AlwaysPassRubricGrader:
    """Deterministic test RubricGraderPort awarding full points to complete answers."""

    def grade_interpretation(
        self,
        *,
        item: InterpretationItem,
        response_text: str,
        session_id: str | None = None,
    ) -> RubricGradeOutput:
        _ = (response_text, session_id)
        return RubricGradeOutput(
            criterion_scores=[
                CriterionScore(
                    criterion_id=c.criterion_id,
                    points_awarded=c.max_points,
                    max_points=c.max_points,
                    justification=f"Met {c.criterion_id}.",
                )
                for c in item.rubric
            ],
            justification="Full rubric credit.",
        )


def _correct_answer(item: Any) -> tuple[dict[str, Any], str | None]:
    if isinstance(item, MultipleChoiceItem):
        return {"selected_option_id": item.correct_option_id}, None
    if isinstance(item, NumericItem):
        return {"value": item.expected_value, "unit": item.unit}, "Direct formula check."
    if isinstance(item, ClassificationItem):
        return {"mapping": dict(item.expected_mapping)}, None
    if isinstance(item, InterpretationItem):
        criteria = " ".join(c.description for c in item.rubric)
        return {"text": f"{item.artifact_excerpt} {criteria}"}, None
    if isinstance(item, ModelTaskItem):
        updated = dict(item.initial_props)
        updated.update(item.expected_assertions)
        return {"inputs": updated, "outputs": dict(item.expected_assertions)}, None
    raise AssertionError(f"Unsupported item type: {type(item)}")


def test_decay_schedule_transitions_and_floor_preserve_certified_level() -> None:
    """evaluate_decay reports unseen -> fresh -> aging -> due and floors effective confidence without erasing level (§9.3)."""
    base = datetime(2026, 12, 1, 12, 0, tzinfo=UTC)

    unseen_record = Mastery(
        user_id="learner_decay",
        concept_id="concept.balance_sheet",
        level="unseen",
        confidence=0.0,
        evidence_count=0,
        last_seen=None,
        decay_due_at=None,
    )
    unseen = evaluate_decay(unseen_record, now=base)
    assert unseen.level == "unseen"
    assert unseen.decay_status == "unseen"
    assert unseen.effective_confidence == 0.0
    assert unseen.needs_resurfacing is False

    solid_record = Mastery(
        user_id="learner_decay",
        concept_id="concept.balance_sheet",
        level="solid",
        confidence=0.95,
        evidence_count=3,
        last_seen=base,
        decay_due_at=base + timedelta(days=DECAY_WINDOWS_DAYS["solid"]),
    )

    fresh = evaluate_decay(solid_record, now=base + timedelta(days=5))
    assert fresh.decay_status == "fresh"
    assert fresh.needs_resurfacing is False
    assert fresh.effective_confidence == pytest.approx(0.95)
    assert fresh.days_until_due is not None and fresh.days_until_due > 10.0

    # At ~80% of 21-day solid window -> aging
    aging = evaluate_decay(solid_record, now=base + timedelta(days=17))
    assert aging.decay_status == "aging"
    assert aging.needs_resurfacing is False
    assert aging.effective_confidence < 0.95
    assert aging.effective_confidence > FLOOR_CONFIDENCE["solid"]

    # Way past 21-day window -> due, decayed smoothly down toward floor while preserving solid level
    overdue = evaluate_decay(solid_record, now=base + timedelta(days=120))
    assert overdue.decay_status == "due"
    assert overdue.needs_resurfacing is True
    assert overdue.level == "solid"
    assert overdue.effective_confidence >= FLOOR_CONFIDENCE["solid"]
    assert overdue.effective_confidence < 0.65

    # apply_decay exposes effective confidence without mutating stored rows
    projected = apply_decay({"concept.balance_sheet": solid_record}, now=base + timedelta(days=45))
    assert projected["concept.balance_sheet"].level == "solid"
    assert projected["concept.balance_sheet"].confidence < solid_record.confidence


def test_due_concept_selection_prioritizes_cross_track_and_prerequisites() -> None:
    """Due concept selection prefers prerequisites and cross-track refreshers and excludes current-session targets (§9.3)."""
    catalog = load_curriculum()
    now = datetime(2026, 12, 20, 12, 0, tzinfo=UTC)
    old_seen = now - timedelta(days=35)

    # Track 1 concept (cross-track prerequisite for Track 3 WACC) + Track 3 earlier concept
    raw_mastery = {
        "concept.balance_sheet": Mastery(
            user_id="u1",
            concept_id="concept.balance_sheet",
            level="solid",
            confidence=0.95,
            evidence_count=2,
            last_seen=old_seen,
            decay_due_at=old_seen + timedelta(days=21),
        ),
        "concept.cost_of_equity": Mastery(
            user_id="u1",
            concept_id="concept.cost_of_equity",
            level="working",
            confidence=0.70,
            evidence_count=2,
            last_seen=now - timedelta(days=18),
            decay_due_at=now - timedelta(days=8),
        ),
        # Also mark one current-session concept overdue — must be excluded from callbacks/interleaving!
        "concept.wacc": Mastery(
            user_id="u1",
            concept_id="concept.wacc",
            level="working",
            confidence=0.65,
            evidence_count=1,
            last_seen=old_seen,
            decay_due_at=old_seen + timedelta(days=10),
        ),
    }

    wacc_session = catalog.get_session("session.4_13_hurdle_rates_weights_and_wacc")
    wacc_objectives = catalog.get_objectives(wacc_session.session_id)

    due_lesson = select_due_concepts_for_lesson(
        catalog.concept_graph,
        wacc_session,
        wacc_objectives,
        raw_mastery,
        now=now,
        max_extra=2,
    )
    assert "concept.wacc" not in due_lesson
    assert "concept.cost_of_equity" not in due_lesson  # already in declared callbacks of session.4_13
    assert "concept.balance_sheet" in due_lesson

    due_assess = select_due_concepts_for_assessment(
        catalog.concept_graph,
        wacc_session,
        wacc_objectives,
        raw_mastery,
        now=now,
        max_items=2,
    )
    assert "concept.wacc" not in due_assess
    assert "concept.balance_sheet" in due_assess
    assert "concept.cost_of_equity" in due_assess


def test_mastery_service_enforces_test_only_solid_and_builds_concept_map_mount() -> None:
    """Only isolated assessments grant solid mastery; MasteryService returns auditable ledger and ConceptMap mount (§9.1-§9.2)."""
    catalog = load_curriculum()
    db = Database("sqlite:///:memory:")
    try:
        apply_migrations(db)
        seed_baseline_rows(db, catalog.tracks, catalog.concept_graph, catalog=catalog)
        repo = MasteryRepository(db)
        t0 = datetime(2026, 11, 1, 10, 0, tzinfo=UTC)
        service = MasteryService(catalog=catalog, repo=repo)

        # Lesson surface cannot grant solid mastery (§9.1)
        with pytest.raises(ValueError, match="solid"):
            service.record_lesson_evidence(
                user_id="learner_solid_rule",
                concept_id="concept.income_statement",
                target_level="solid",  # type: ignore[arg-type]
                kind="beat_check",
                source_id="session.1_02_income_statements",
                summary="Should be rejected on lesson surface.",
                recorded_at=t0,
            )

        # Lesson check advances concept to working with auditable evidence
        working = service.record_lesson_evidence(
            user_id="learner_solid_rule",
            concept_id="concept.income_statement",
            target_level="working",
            kind="beat_check",
            source_id="session.1_1_three_statements",
            summary="Demonstrated income statement period flow in beat 1.",
            recorded_at=t0,
        )
        assert working.level == "working"
        assert working.evidence_count == 1

        # Isolated assessment promotes concept to solid (through real AssessmentRuntime + DB foreign keys)
        set_unlock_all(db, user_id="learner_solid_rule", unlock_all=True)
        asmt_repo = AssessmentRepository(db)
        asmt_repo.seed_item_pool(load_seed_items(catalog))
        runtime_t0 = AssessmentRuntime(
            catalog=catalog,
            repo=asmt_repo,
            mastery_repo=repo,
            rubric_grader=_AlwaysPassRubricGrader(),
            clock=lambda: t0,
        )
        t1_attempt = runtime_t0.create_assessment(
            user_id="learner_solid_rule",
            session_id="session.1_02_income_statements",
            resume_existing=False,
        )
        frozen_t1 = asmt_repo.get_assessment(t1_attempt.assessment_id)
        assert frozen_t1 is not None
        tested_concepts = [cid for item in frozen_t1.items for cid in item.concept_ids]
        target_cid = "concept.income_statement" if "concept.income_statement" in tested_concepts else tested_concepts[0]
        if target_cid != "concept.income_statement":
            service.record_lesson_evidence(
                user_id="learner_solid_rule",
                concept_id=target_cid,
                target_level="working",
                kind="beat_check",
                source_id="session.1_02_income_statements",
                summary=f"Demonstrated {target_cid} in lesson check.",
                recorded_at=t0,
            )
        for item in frozen_t1.items:
            ans, work = _correct_answer(item)
            runtime_t0.save_response(
                user_id="learner_solid_rule",
                assessment_id=t1_attempt.assessment_id,
                item_id=item.item_id,
                answer=ans,
                work_shown=work,
            )
        t1_res = runtime_t0.submit_assessment(
            user_id="learner_solid_rule",
            assessment_id=t1_attempt.assessment_id,
        )
        assert t1_res.passed is True

        # Evaluate 30 days later -> certified Track 1 concepts are now due for refresh
        t_later = t0 + timedelta(days=30)
        overview = service.get_overview("learner_solid_rule", current_concept_id="concept.wacc", now=t_later)
        assert overview.summary.solid_count >= 1
        assert overview.summary.due_for_refresh_count >= 1
        due_ids = {s.concept_id for s in overview.due_for_refresh}
        assert target_cid in due_ids
        assert overview.concept_map_mount.widget == "ConceptMap"
        assert overview.concept_map_mount.props["selected_concept_id"] == "concept.wacc"

        # Concept detail ledger explains every evidence event
        detail = service.get_concept_detail("learner_solid_rule", target_cid, now=t_later)
        assert detail.status.level == "solid"
        assert detail.status.decay_status == "due"
        assert detail.status.needs_resurfacing is True
        assert detail.status.effective_confidence < detail.status.stored_confidence
        assert len(detail.evidence) >= 2
        assert any(ev.attempt_id == t1_attempt.attempt_id and ev.kind == "assessment_item" for ev in detail.evidence)
        assert any(ev.kind == "beat_check" for ev in detail.evidence)

        # DAG node classification marks dependents whose prerequisites are all >= working as frontier
        nodes = classify_concept_nodes(catalog.concept_graph, repo.get_mastery("learner_solid_rule"))
        assert nodes["concept.wacc"].is_locked is True
    finally:
        db.close()


def test_assessment_interleaves_decayed_concept_and_refreshes_mastery_on_submit() -> None:
    """Overdue prior-track concepts interleave into later assessments and refresh decay when answered (§9.3)."""
    catalog = load_curriculum()
    db = Database("sqlite:///:memory:")
    try:
        apply_migrations(db)
        seed_baseline_rows(db, catalog.tracks, catalog.concept_graph, catalog=catalog)
        repo = AssessmentRepository(db)
        mastery_repo = MasteryRepository(db)
        repo.seed_item_pool(load_seed_items(catalog))

        t0 = datetime(2026, 10, 1, 9, 0, tzinfo=UTC)
        now = t0 + timedelta(days=35)
        user_id = "learner_interleave"
        set_unlock_all(db, user_id=user_id, unlock_all=True)

        # Certify Track 1 session 35 days ago (past 21-day solid window -> overdue)
        runtime_old = AssessmentRuntime(
            catalog=catalog,
            repo=repo,
            mastery_repo=mastery_repo,
            rubric_grader=_AlwaysPassRubricGrader(),
            clock=lambda: t0,
        )
        old_attempt = runtime_old.create_assessment(
            user_id=user_id,
            session_id="session.1_02_income_statements",
            resume_existing=False,
        )
        old_frozen = repo.get_assessment(old_attempt.assessment_id)
        assert old_frozen is not None
        for item in old_frozen.items:
            ans, work = _correct_answer(item)
            runtime_old.save_response(
                user_id=user_id,
                assessment_id=old_attempt.assessment_id,
                item_id=item.item_id,
                answer=ans,
                work_shown=work,
            )
        old_result = runtime_old.submit_assessment(user_id=user_id, assessment_id=old_attempt.assessment_id)
        assert old_result.passed is True

        # Create a Track 3 assessment 35 days later -> should interleave 1 Track 1 review item
        runtime = AssessmentRuntime(
            catalog=catalog,
            repo=repo,
            mastery_repo=mastery_repo,
            rubric_grader=_AlwaysPassRubricGrader(),
            clock=lambda: now,
        )
        attempt = runtime.create_assessment(
            user_id=user_id,
            session_id="session.3_06_time_value_of_money",
            resume_existing=False,
        )
        interleaved = [it for it in attempt.items if it.is_interleaved_review]
        assert len(interleaved) == 1
        review_item_view = interleaved[0]
        reviewed_concept_id = review_item_view.concept_ids[0]
        assert catalog.concept_graph.get(reviewed_concept_id).track_id == "track.1_accounting"
        before_count = mastery_repo.get_mastery(user_id)[reviewed_concept_id].evidence_count

        # Answer every item (including the interleaved review item) correctly and submit
        frozen = repo.get_assessment(attempt.assessment_id)
        assert frozen is not None
        full_items_by_id = {it.item_id: it for it in frozen.items}
        for view in attempt.items:
            ans, work = _correct_answer(full_items_by_id[view.item_id])
            runtime.save_response(
                user_id=user_id,
                assessment_id=attempt.assessment_id,
                item_id=view.item_id,
                answer=ans,
                work_shown=work,
            )

        result = runtime.submit_assessment(user_id=user_id, assessment_id=attempt.assessment_id)
        assert result.passed is True
        # Interleaved item does NOT pollute current-session objective_outcomes
        outcome_ids = {o.objective_id for o in result.objective_outcomes}
        assert outcome_ids == set(catalog.get_session("session.3_06_time_value_of_money").objective_ids)

        # Answering the interleaved item refreshed last_seen & decay_due_at and appended evidence!
        refreshed = mastery_repo.get_mastery(user_id)[reviewed_concept_id]
        assert refreshed.level == "solid"
        assert refreshed.last_seen == now
        assert refreshed.decay_due_at is not None and refreshed.decay_due_at > now
        assert refreshed.evidence_count == before_count + 1
        ev_rows = mastery_repo.list_evidence(user_id=user_id, concept_id=reviewed_concept_id)
        assert ev_rows[0].attempt_id == attempt.attempt_id
    finally:
        db.close()


def test_mastery_api_endpoints_and_404_handling(monkeypatch: pytest.MonkeyPatch) -> None:
    """GET /api/mastery and GET /api/mastery/{concept_id} expose live DAG state, ConceptMap mount, and evidence."""
    monkeypatch.setenv("DATABASE_URL", "sqlite:///:memory:")
    app = create_app()
    with TestClient(app) as client:
        headers = {"x-learner-id": "doctor_maya"}
        app.state.mastery_service.record_lesson_evidence(
            user_id="doctor_maya",
            concept_id="concept.balance_sheet",
            target_level="working",
            kind="widget_event",
            source_id="session.1_1_three_statements",
            summary="Traced Coca-Cola Net Income into Retained Earnings.",
        )

        overview_res = client.get("/api/mastery?current_concept_id=concept.wacc", headers=headers)
        assert overview_res.status_code == 200
        overview = overview_res.json()
        assert overview["user_id"] == "doctor_maya"
        assert overview["summary"]["working_count"] == 1
        assert overview["concept_map_mount"]["widget"] == "ConceptMap"
        assert overview["concept_map_mount"]["props"]["selected_concept_id"] == "concept.wacc"
        assert len(overview["recent_evidence"]) == 1

        detail_res = client.get("/api/mastery/concept.balance_sheet", headers=headers)
        assert detail_res.status_code == 200
        detail = detail_res.json()
        assert detail["status"]["level"] == "working"
        assert len(detail["evidence"]) == 1
        assert detail["evidence"][0]["kind"] == "widget_event"

        missing_res = client.get("/api/mastery/concept.does_not_exist", headers=headers)
        assert missing_res.status_code == 404


def test_concept_map_projection_reflects_repaired_seven_class_dag(monkeypatch: pytest.MonkeyPatch) -> None:
    """ConceptMap projection (/api/mastery and widget fixture) exposes 76 nodes, 148 forward edges, and 12 cross-Class bridges."""
    from widgets.schemas.concept_map import build_fixture

    expected_bridges = {
        ("concept.income_statement", "concept.mean_vs_median"),
        ("concept.accounting_ratios", "concept.comparable_peer_selection"),
        ("concept.distributions_skewness", "concept.risk_and_diversification"),
        ("concept.correlation_vs_causation", "concept.risk_and_diversification"),
        ("concept.regression_and_beta", "concept.beta_systematic_risk"),
        ("concept.regression_and_beta", "concept.investment_hurdle_rate"),
        ("concept.investment_hurdle_rate", "concept.intrinsic_value_foundation"),
        ("concept.excess_return_spread", "concept.growth_from_reinvestment"),
        ("concept.optimal_capital_structure", "concept.operating_to_equity_bridge"),
        ("concept.dividend_buyback_policy", "concept.fcfe_equity_cash_flow"),
        ("concept.excess_return_spread", "concept.growth_investing"),
        ("concept.dividend_buyback_policy", "concept.value_investing"),
    }

    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    monkeypatch.setenv("DATABASE_URL", "sqlite:///:memory:")
    app = create_app()
    with TestClient(app) as client:
        overview = client.get("/api/mastery", headers={"x-learner-id": "dag_map_learner"}).json()
        props = overview["concept_map_mount"]["props"]

    fixture_props = build_fixture().model_dump(mode="json")

    for label, map_props in (("api", props), ("fixture", fixture_props)):
        nodes = {n["concept_id"]: n for n in map_props["nodes"]}
        edges = {(e["prerequisite_id"], e["dependent_id"]): e for e in map_props["edges"]}

        assert len(map_props["tracks"]) == 7, label
        assert len(nodes) == 76, label
        assert len(edges) == 148, label

        assert nodes["concept.country_risk_premium"]["track_id"] == "track.4_corporate_finance", label
        assert nodes["concept.country_risk_premium"]["track_number"] == 4, label
        assert nodes["concept.synthetic_rating_cost_of_debt"]["track_id"] == "track.4_corporate_finance", label
        assert nodes["concept.synthetic_rating_cost_of_debt"]["track_number"] == 4, label
        assert ("concept.synthetic_rating_cost_of_debt", "concept.after_tax_cost_of_debt") not in edges, label

        for (pre, dep), edge in edges.items():
            pre_num = nodes[pre]["track_number"]
            dep_num = nodes[dep]["track_number"]
            assert pre_num <= dep_num, f"{label}: backward edge {pre} (T{pre_num}) -> {dep} (T{dep_num})"
            assert edge["cross_track"] is (pre_num != dep_num), f"{label}: bad cross_track on {pre} -> {dep}"

        for bridge in expected_bridges:
            assert bridge in edges, f"{label}: missing bridge {bridge}"
            assert edges[bridge]["cross_track"] is True, f"{label}: bridge {bridge} not cross_track"
