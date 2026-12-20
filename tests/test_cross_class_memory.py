"""Tests for three-layer deterministic cross-Class memory: expanding recall, misconception_ledger, and volatile envelope (#93)."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest

from core.domain import Mastery, decay_window_days, max_review_stage
from core.loader import load_curriculum
from mastery.decay import evaluate_decay, select_due_concepts_for_lesson
from mastery.service import MasteryService
from persistence.db import Database
from persistence.mastery_repo import MasteryRepository
from persistence.migrator import apply_migrations
from persistence.seed import seed_baseline_rows


def test_expanding_decay_windows_match_active_recall_schedule() -> None:
    """Expanding schedule: solid 21->45->90->180d, working 10->21d, introduced 3d, unseen 0d."""
    assert [decay_window_days("solid", stage) for stage in (0, 1, 2, 3, 4, 5)] == [21, 45, 90, 180, 180, 180]
    assert [decay_window_days("working", stage) for stage in (0, 1, 2)] == [10, 21, 21]
    assert [decay_window_days("introduced", stage) for stage in (0, 1)] == [3, 3]
    assert decay_window_days("unseen", 0) == 0

    assert max_review_stage("solid") == 3
    assert max_review_stage("working") == 1
    assert max_review_stage("introduced") == 0
    assert max_review_stage("unseen") == 0

    base = datetime(2026, 10, 1, 12, 0, tzinfo=UTC)
    stage_2_solid = Mastery(
        user_id="learner_stage",
        concept_id="concept.balance_sheet",
        level="solid",
        confidence=0.95,
        evidence_count=3,
        review_stage=2,
        last_seen=base,
        decay_due_at=None,
    )
    # Stage 2 solid has a 90-day window: fresh at 50d, due at 91d.
    at_50d = evaluate_decay(stage_2_solid, now=base + timedelta(days=50))
    assert at_50d.decay_status == "fresh"
    assert at_50d.review_stage == 2
    assert at_50d.decay_due_at == base + timedelta(days=90)

    at_91d = evaluate_decay(stage_2_solid, now=base + timedelta(days=91))
    assert at_91d.decay_status == "due"
    assert at_91d.needs_resurfacing is True


def test_passive_lesson_ack_never_advances_review_stage_or_extends_decay() -> None:
    """Passive reads (lesson_ack) never advance review_stage, extend decay_due_at, or restore degraded confidence."""
    catalog = load_curriculum()
    db = Database("sqlite:///:memory:")
    try:
        apply_migrations(db)
        seed_baseline_rows(db, catalog.tracks, catalog.concept_graph, catalog=catalog)
        repo = MasteryRepository(db)
        t0 = datetime(2026, 9, 1, 10, 0, tzinfo=UTC)

        # First passive introduction sets 3-day window at stage 0.
        intro = repo.record_lesson_evidence(
            user_id="u_passive",
            concept_id="concept.balance_sheet",
            kind="lesson_ack",
            target_level="introduced",
            source_id="beat.1_01_01",
            summary="First passive exposure.",
            recorded_at=t0,
        )
        assert intro.level == "introduced"
        assert intro.review_stage == 0
        assert intro.decay_due_at == t0 + timedelta(days=3)

        # Repeated passive ack 5 days later must NOT extend decay_due_at or bump stage.
        intro_again = repo.record_lesson_evidence(
            user_id="u_passive",
            concept_id="concept.balance_sheet",
            kind="lesson_ack",
            target_level="introduced",
            source_id="beat.1_01_02",
            summary="Re-read beat passively.",
            recorded_at=t0 + timedelta(days=5),
        )
        assert intro_again.level == "introduced"
        assert intro_again.review_stage == 0
        assert intro_again.last_seen == t0
        assert intro_again.decay_due_at == t0 + timedelta(days=3)

        # Advance to working via verified beat check (stage 0 -> 10d), then passive ack must not move it.
        t1 = t0 + timedelta(days=6)
        working = repo.record_lesson_evidence(
            user_id="u_passive",
            concept_id="concept.balance_sheet",
            kind="beat_check",
            target_level="working",
            source_id="beat.1_01_03",
            summary="Passed in-lesson check.",
            recorded_at=t1,
        )
        assert working.level == "working"
        assert working.review_stage == 0
        assert working.decay_due_at == t1 + timedelta(days=10)

        passive_on_working = repo.record_lesson_evidence(
            user_id="u_passive",
            concept_id="concept.balance_sheet",
            kind="lesson_ack",
            target_level="introduced",
            source_id="beat.2_01_01",
            summary="Mentioned passively in Class 2.",
            recorded_at=t1 + timedelta(days=12),
        )
        assert passive_on_working.level == "working"
        assert passive_on_working.review_stage == 0
        assert passive_on_working.last_seen == t1
        assert passive_on_working.decay_due_at == t1 + timedelta(days=10)
    finally:
        db.close()


def test_active_recall_expands_intervals_and_missed_interleaved_preserves_solid() -> None:
    """Active recall expands review_stage; missed interleaved review keeps solid, resets stage=0/conf=0.35/due=now."""
    catalog = load_curriculum()
    db = Database("sqlite:///:memory:")
    try:
        apply_migrations(db)
        seed_baseline_rows(db, catalog.tracks, catalog.concept_graph, catalog=catalog)
        repo = MasteryRepository(db)
        service = MasteryService(catalog=catalog, repo=repo)
        user_id = "u_expanding"
        t0 = datetime(2026, 8, 1, 9, 0, tzinfo=UTC)

        # Working active recall expands 10d -> 21d (capped at stage 1, never grants solid).
        w0 = service.record_lesson_evidence(
            user_id=user_id,
            concept_id="concept.income_statement",
            kind="beat_check",
            target_level="working",
            source_id="beat.1_02_01",
            summary="Initial verified check.",
            recorded_at=t0,
        )
        assert (w0.level, w0.review_stage, w0.decay_due_at) == ("working", 0, t0 + timedelta(days=10))

        t1 = t0 + timedelta(days=11)
        w1 = service.record_active_recall(
            user_id=user_id,
            concept_id="concept.income_statement",
            source_id="lab.1_accounting_quality",
            summary="Error-free Lab defense on income statement.",
            recorded_at=t1,
        )
        assert (w1.level, w1.review_stage, w1.decay_due_at) == ("working", 1, t1 + timedelta(days=21))

        # Additional active recall on working clamps at stage 1 (21d) and never grants solid.
        t2 = t1 + timedelta(days=22)
        w2 = service.record_lesson_evidence(
            user_id=user_id,
            concept_id="concept.income_statement",
            kind="beat_check",
            target_level="working",
            source_id="beat.2_01_01",
            summary="Verified in-lesson check.",
            recorded_at=t2,
        )
        assert (w2.level, w2.review_stage, w2.decay_due_at) == ("working", 1, t2 + timedelta(days=21))

        # Seed a solid concept via current-lesson Mastery Test (needs real assessment/attempt FKs skipped via direct DB? No, let's check FK!)
        # Insert real minimal assessment/attempt rows to satisfy FK constraints cleanly.
        with db.transaction() as conn:
            conn.execute(
                "INSERT INTO assessments (assessment_id, user_id, session_id, items_json, frozen, created_at) "
                "VALUES (?, ?, ?, '[]', 1, ?)",
                ("asmt.exp1", user_id, "session.1_02_income_statements", t0.isoformat()),
            )
            conn.execute(
                "INSERT INTO attempts (attempt_id, assessment_id, user_id, session_id, status, started_at, "
                "submitted_at, item_grades_json, concept_breakdown_json, passed) "
                "VALUES (?, ?, ?, ?, 'submitted', ?, ?, '[]', '[]', 1)",
                ("att.exp1", "asmt.exp1", user_id, "session.1_02_income_statements", t0.isoformat(), t0.isoformat()),
            )

        s0 = repo.record_assessment_evidence(
            user_id=user_id,
            concept_id="concept.balance_sheet",
            passed=True,
            attempt_id="att.exp1",
            item_id="item.bs_1",
            source_id="asmt.exp1",
            summary="Certified balance sheet on current-lesson test.",
            recorded_at=t0,
            role="current_lesson",
        )
        assert (s0.level, s0.review_stage, s0.decay_due_at) == ("solid", 0, t0 + timedelta(days=21))

        # Passed interleaved_review expands 21d -> 45d -> 90d -> 180d -> 180d.
        t_s1 = t0 + timedelta(days=25)
        s1 = repo.record_assessment_evidence(
            user_id=user_id,
            concept_id="concept.balance_sheet",
            passed=True,
            attempt_id="att.exp1",
            item_id="item.bs_rev1",
            source_id="asmt.exp1",
            summary="Passed interleaved review 1.",
            recorded_at=t_s1,
            role="interleaved_review",
        )
        assert (s1.level, s1.review_stage, s1.decay_due_at) == ("solid", 1, t_s1 + timedelta(days=45))

        t_s2 = t_s1 + timedelta(days=46)
        s2 = service.record_active_recall(
            user_id=user_id,
            concept_id="concept.balance_sheet",
            source_id="lab.4_hurdle_rate",
            summary="Error-free Lab defense using balance sheet.",
            recorded_at=t_s2,
        )
        assert (s2.level, s2.review_stage, s2.decay_due_at) == ("solid", 2, t_s2 + timedelta(days=90))

        t_s3 = t_s2 + timedelta(days=92)
        s3 = repo.record_assessment_evidence(
            user_id=user_id,
            concept_id="concept.balance_sheet",
            passed=True,
            attempt_id="att.exp1",
            item_id="item.bs_rev3",
            source_id="asmt.exp1",
            summary="Passed interleaved review 3.",
            recorded_at=t_s3,
            role="interleaved_review",
        )
        assert (s3.level, s3.review_stage, s3.decay_due_at) == ("solid", 3, t_s3 + timedelta(days=180))

        # Missed interleaved_review preserves solid, resets stage=0, confidence=0.35, decay_due_at=now (immediately due!).
        t_miss = t_s3 + timedelta(days=185)
        missed = repo.record_assessment_evidence(
            user_id=user_id,
            concept_id="concept.balance_sheet",
            passed=False,
            attempt_id="att.exp1",
            item_id="item.bs_rev4",
            source_id="asmt.exp1",
            summary="Missed interleaved review on balance sheet.",
            recorded_at=t_miss,
            role="interleaved_review",
        )
        assert missed.level == "solid"
        assert missed.review_stage == 0
        assert missed.confidence == pytest.approx(0.35)
        assert missed.decay_due_at == t_miss

        eff = evaluate_decay(missed, now=t_miss)
        assert eff.level == "solid"
        assert eff.decay_status == "due"
        assert eff.needs_resurfacing is True
        assert eff.review_stage == 0
    finally:
        db.close()


def test_select_due_concepts_caps_at_one_and_prefers_active_class_recursive_prereqs() -> None:
    """Overdue resurfacing defaults to <= 1 per Lesson and prefers recursive prerequisites of the active Class."""
    catalog = load_curriculum()
    now = datetime(2026, 12, 20, 12, 0, tzinfo=UTC)
    old = now - timedelta(days=40)

    # Pick a Class 4 session; pick one overdue concept that IS a recursive prerequisite of Class 4
    # (via repaired Class 2 -> Class 4 bridge: concept.regression_and_beta -> concept.beta_systematic_risk)
    # and one overdue concept from Class 1 that is NOT a recursive prerequisite of Class 4 (or lower priority).
    graph = catalog.concept_graph
    class4_concepts = {c.concept_id for c in graph.all_concepts() if c.track_id == "track.4_corporate_finance"}
    class4_prereqs: set[str] = set()
    for cid in class4_concepts:
        class4_prereqs.update(graph.prerequisites_of(cid, recursive=True))

    # Find an early-Class concept NOT in class4_prereqs (and not in Class 4)
    non_class4_prereq = next(
        c.concept_id
        for c in graph.all_concepts()
        if c.track_id in ("track.1_accounting", "track.2_statistics", "track.3_finance_foundations")
        and c.concept_id not in class4_prereqs
    )
    # Use a Class 4 session that does not directly declare regression_and_beta as its own lesson callback
    session = catalog.get_session("session.4_13_hurdle_rates_weights_and_wacc")
    objectives = catalog.get_objectives(session.session_id)
    assert "concept.regression_and_beta" in class4_prereqs

    raw_mastery = {
        # Unrelated overdue concept is even older / lower confidence than the active-Class prereq
        non_class4_prereq: Mastery(
            user_id="u_cap",
            concept_id=non_class4_prereq,
            level="working",
            confidence=0.35,
            evidence_count=1,
            last_seen=now - timedelta(days=90),
            decay_due_at=now - timedelta(days=80),
        ),
        "concept.regression_and_beta": Mastery(
            user_id="u_cap",
            concept_id="concept.regression_and_beta",
            level="solid",
            confidence=0.95,
            evidence_count=2,
            last_seen=old,
            decay_due_at=old + timedelta(days=21),
        ),
        "concept.balance_sheet": Mastery(
            user_id="u_cap",
            concept_id="concept.balance_sheet",
            level="solid",
            confidence=0.95,
            evidence_count=2,
            last_seen=old,
            decay_due_at=old + timedelta(days=21),
        ),
    }

    due = select_due_concepts_for_lesson(graph, session, objectives, raw_mastery, now=now)
    assert len(due) == 1
    assert due[0] in class4_prereqs
    assert due[0] != non_class4_prereq


def test_misconception_ledger_deterministic_transitions_and_postgres_dialect() -> None:
    """MisconceptionRepository enforces active->reviewed->resolved transitions and SQLite/Postgres dialect portability."""
    from persistence.db import Connection
    from persistence.misconception_repo import MisconceptionRepository

    catalog = load_curriculum()
    db = Database("sqlite:///:memory:")
    try:
        apply_migrations(db)
        seed_baseline_rows(db, catalog.tracks, catalog.concept_graph, catalog=catalog)
        repo = MisconceptionRepository(db)
        t0 = datetime(2026, 11, 1, 9, 0, tzinfo=UTC)

        m1 = repo.record_misconception(
            user_id="u_misc",
            concept_id="concept.accrual_vs_cash",
            source_kind="assessment_item",
            source_id="item.accrual_01",
            summary="Confused accrual revenue timing with cash collection.",
            recorded_at=t0,
        )
        assert m1.state == "active"
        assert m1.resolved_at is None

        # Recording another open misconception on a different concept + querying filters
        m2 = repo.record_misconception(
            user_id="u_misc",
            concept_id="concept.wacc",
            source_kind="lab_trap",
            source_id="trap.wacc_book_weights",
            summary="Used book-value debt/equity weights instead of market weights.",
            recorded_at=t0 + timedelta(minutes=5),
        )
        active_all = repo.list_misconceptions(user_id="u_misc", states=("active",))
        assert [m.misconception_id for m in active_all] == [m2.misconception_id, m1.misconception_id]

        scoped = repo.list_misconceptions(
            user_id="u_misc", states=("active",), concept_ids=("concept.accrual_vs_cash",)
        )
        assert [m.misconception_id for m in scoped] == [m1.misconception_id]

        # Deterministic active -> reviewed -> resolved
        t1 = t0 + timedelta(hours=1)
        reviewed = repo.mark_reviewed(m1.misconception_id, user_id="u_misc", updated_at=t1)
        assert reviewed.state == "reviewed"
        assert reviewed.resolved_at is None

        with pytest.raises(ValueError, match="Cannot transition"):
            repo.transition_state(m1.misconception_id, user_id="u_misc", to_state="active", at=t1)

        t2 = t0 + timedelta(hours=2)
        resolved = repo.mark_resolved(m1.misconception_id, user_id="u_misc", resolved_at=t2)
        assert resolved.state == "resolved"
        assert resolved.resolved_at == t2

        # Backward transitions from resolved are rejected
        with pytest.raises(ValueError, match="Cannot transition"):
            repo.mark_reviewed(m1.misconception_id, user_id="u_misc", updated_at=t2 + timedelta(minutes=1))

        # Re-observing after resolution creates a fresh active record while preserving resolved history
        m1_again = repo.record_misconception(
            user_id="u_misc",
            concept_id="concept.accrual_vs_cash",
            source_kind="lesson_check",
            source_id="beat.1_02_02",
            summary="Counted unearned cash receipt as earned revenue.",
            recorded_at=t2 + timedelta(hours=1),
        )
        assert m1_again.misconception_id != m1.misconception_id
        assert m1_again.state == "active"

        resolved_count = repo.resolve_for_concept(
            user_id="u_misc",
            concept_id="concept.accrual_vs_cash",
            resolved_at=t2 + timedelta(hours=2),
        )
        assert resolved_count == 1
        assert (
            repo.list_misconceptions(user_id="u_misc", states=("active",), concept_ids=("concept.accrual_vs_cash",))
            == []
        )

        # Verify Postgres dialect placeholder adaptation (? -> %s) across all repository SQL paths
        recorded_sql: list[tuple[str, tuple[object, ...]]] = []

        class _FakePgCursor:
            description = (
                ("misconception_id",),
                ("user_id",),
                ("concept_id",),
                ("source_kind",),
                ("source_id",),
                ("summary",),
                ("state",),
                ("created_at",),
                ("updated_at",),
                ("resolved_at",),
            )
            rowcount = 1

            def __init__(self) -> None:
                self._row: tuple[object, ...] | None = None

            def execute(self, sql: str, params: tuple[object, ...]) -> None:
                recorded_sql.append((sql, params))
                if sql.lstrip().startswith("SELECT"):
                    self._row = (
                        "misc.pg1",
                        "u_pg",
                        "concept.wacc",
                        "lab_trap",
                        "trap.pg",
                        "Book weights used.",
                        "active",
                        t0.isoformat(),
                        t0.isoformat(),
                        None,
                    )

            def fetchone(self) -> tuple[object, ...] | None:
                return self._row

            def fetchall(self) -> list[tuple[object, ...]]:
                return [self._row] if self._row is not None else []

        class _FakePgRaw:
            def cursor(self) -> _FakePgCursor:
                return _FakePgCursor()

        pg_conn = Connection(_FakePgRaw(), "postgres")
        repo.list_misconceptions(
            user_id="u_pg",
            states=("active", "reviewed"),
            concept_ids=("concept.wacc", "concept.balance_sheet"),
            connection=pg_conn,
        )
        repo.mark_reviewed("misc.pg1", user_id="u_pg", updated_at=t1, connection=pg_conn)
        repo.resolve_for_concept(user_id="u_pg", concept_id="concept.wacc", resolved_at=t2, connection=pg_conn)
        assert recorded_sql
        for sql, params in recorded_sql:
            assert "?" not in sql, f"Unadapted SQLite placeholder in Postgres SQL: {sql}"
            assert sql.count("%s") == len(params), f"Placeholder/param mismatch: {sql} vs {params}"
    finally:
        db.close()


def test_interleaved_review_assessment_outcomes_and_atomic_misconception_writes() -> None:
    """Missed interleaved_review keeps solid + passes test + logs active misconception; passing advances stage & resolves."""
    from typing import Any

    from assessment.item_bank import load_seed_items
    from assessment.ports import RubricGradeOutput
    from assessment.runtime import AssessmentRuntime
    from core.domain import (
        ClassificationItem,
        CriterionScore,
        InterpretationItem,
        ModelTaskItem,
        MultipleChoiceItem,
        NumericItem,
    )
    from persistence.assessment_repo import AssessmentRepository
    from persistence.misconception_repo import MisconceptionRepository
    from persistence.progression import set_unlock_all

    class _PassGrader:
        def grade_interpretation(
            self, *, item: InterpretationItem, response_text: str, session_id: str | None = None
        ) -> RubricGradeOutput:
            _ = (response_text, session_id)
            return RubricGradeOutput(
                criterion_scores=[
                    CriterionScore(
                        criterion_id=c.criterion_id,
                        points_awarded=c.max_points,
                        max_points=c.max_points,
                        justification="Met.",
                    )
                    for c in item.rubric
                ],
                justification="Full credit.",
            )

    def _correct(item: Any) -> tuple[dict[str, Any], str | None]:
        if isinstance(item, MultipleChoiceItem):
            return {"selected_option_id": item.correct_option_id}, None
        if isinstance(item, NumericItem):
            return {"value": item.expected_value, "unit": item.unit}, "Checked."
        if isinstance(item, ClassificationItem):
            return {"mapping": dict(item.expected_mapping)}, None
        if isinstance(item, InterpretationItem):
            return {"text": f"{item.artifact_excerpt} {' '.join(c.description for c in item.rubric)}"}, None
        if isinstance(item, ModelTaskItem):
            updated = dict(item.initial_props)
            updated.update(item.expected_assertions)
            return {"inputs": updated, "outputs": dict(item.expected_assertions)}, None
        raise AssertionError(type(item))

    def _wrong(item: Any) -> tuple[dict[str, Any], str | None]:
        if isinstance(item, MultipleChoiceItem):
            return {"selected_option_id": item.distractors[0].option_id}, None
        if isinstance(item, NumericItem):
            return {"value": item.expected_value + item.tolerance + 999.0, "unit": item.unit}, None
        if isinstance(item, ClassificationItem):
            bad = {k: next(cat for cat in item.categories if cat != v) for k, v in item.expected_mapping.items()}
            return {"mapping": bad}, None
        if isinstance(item, ModelTaskItem):
            return {"inputs": {}, "outputs": {k: v + 999.0 for k, v in item.expected_assertions.items()}}, None
        return {"text": ""}, None

    catalog = load_curriculum()
    db = Database("sqlite:///:memory:")
    try:
        apply_migrations(db)
        seed_baseline_rows(db, catalog.tracks, catalog.concept_graph, catalog=catalog)
        asmt_repo = AssessmentRepository(db)
        mastery_repo = MasteryRepository(db)
        misc_repo = MisconceptionRepository(db)
        asmt_repo.seed_item_pool(load_seed_items(catalog))
        user_id = "learner_interleave_v2"
        set_unlock_all(db, user_id=user_id, unlock_all=True)

        t0 = datetime(2026, 9, 1, 9, 0, tzinfo=UTC)
        rt0 = AssessmentRuntime(
            catalog=catalog, repo=asmt_repo, mastery_repo=mastery_repo, rubric_grader=_PassGrader(), clock=lambda: t0
        )
        first = rt0.create_assessment(
            user_id=user_id, session_id="session.1_02_income_statements", resume_existing=False
        )
        frozen_first = asmt_repo.get_assessment(first.assessment_id)
        assert frozen_first is not None
        assert all(frozen_first.role_for(it.item_id) == "current_lesson" for it in frozen_first.items)
        for it in frozen_first.items:
            ans, work = _correct(it)
            rt0.save_response(
                user_id=user_id, assessment_id=first.assessment_id, item_id=it.item_id, answer=ans, work_shown=work
            )
        assert rt0.submit_assessment(user_id=user_id, assessment_id=first.assessment_id).passed is True

        # 35 days later, take a Class 3 test and MISS ONLY the interleaved_review item.
        t1 = t0 + timedelta(days=35)
        rt1 = AssessmentRuntime(
            catalog=catalog, repo=asmt_repo, mastery_repo=mastery_repo, rubric_grader=_PassGrader(), clock=lambda: t1
        )
        second = rt1.create_assessment(
            user_id=user_id, session_id="session.3_06_time_value_of_money", resume_existing=False
        )
        frozen_second = asmt_repo.get_assessment(second.assessment_id)
        assert frozen_second is not None
        review_items = [it for it in frozen_second.items if frozen_second.role_for(it.item_id) == "interleaved_review"]
        assert len(review_items) == 1
        reviewed_cid = review_items[0].concept_ids[0]

        for it in frozen_second.items:
            ans, work = _wrong(it) if frozen_second.role_for(it.item_id) == "interleaved_review" else _correct(it)
            rt1.save_response(
                user_id=user_id, assessment_id=second.assessment_id, item_id=it.item_id, answer=ans, work_shown=work
            )
        res1 = rt1.submit_assessment(user_id=user_id, assessment_id=second.assessment_id)
        assert res1.passed is True
        review_grade = next(g for g in res1.item_grades if g.item_id == review_items[0].item_id)
        assert review_grade.role == "interleaved_review"
        assert review_grade.correct is False

        # Earned solid mastery is preserved, stage reset to 0, confidence 0.35, immediately due, active misconception logged!
        after_miss = mastery_repo.get_mastery(user_id)[reviewed_cid]
        assert after_miss.level == "solid"
        assert after_miss.review_stage == 0
        assert after_miss.confidence == pytest.approx(0.35)
        assert after_miss.decay_due_at == t1
        active_misc = misc_repo.list_misconceptions(user_id=user_id, states=("active",), concept_ids=(reviewed_cid,))
        assert len(active_misc) == 1
        assert active_misc[0].source_kind == "assessment_item"

        # Immediately take another later-Class test (t1 + 1d) where the same overdue concept interleaves again and PASS it.
        t2 = t1 + timedelta(days=1)
        rt2 = AssessmentRuntime(
            catalog=catalog, repo=asmt_repo, mastery_repo=mastery_repo, rubric_grader=_PassGrader(), clock=lambda: t2
        )
        third = rt2.create_assessment(
            user_id=user_id, session_id="session.4_13_hurdle_rates_weights_and_wacc", resume_existing=False
        )
        frozen_third = asmt_repo.get_assessment(third.assessment_id)
        assert frozen_third is not None
        review_items_3 = [it for it in frozen_third.items if frozen_third.role_for(it.item_id) == "interleaved_review"]
        assert len(review_items_3) == 1
        assert reviewed_cid in review_items_3[0].concept_ids

        for it in frozen_third.items:
            ans, work = _correct(it)
            rt2.save_response(
                user_id=user_id, assessment_id=third.assessment_id, item_id=it.item_id, answer=ans, work_shown=work
            )
        res2 = rt2.submit_assessment(user_id=user_id, assessment_id=third.assessment_id)
        assert res2.passed is True

        # Passing the interleaved item advances review_stage 0 -> 1 (45d) and resolves the active misconception!
        after_pass = mastery_repo.get_mastery(user_id)[reviewed_cid]
        assert after_pass.level == "solid"
        assert after_pass.review_stage == 1
        assert after_pass.decay_due_at == t2 + timedelta(days=45)
        assert misc_repo.list_misconceptions(user_id=user_id, states=("active",), concept_ids=(reviewed_cid,)) == []
        resolved_misc = misc_repo.list_misconceptions(
            user_id=user_id, states=("resolved",), concept_ids=(reviewed_cid,)
        )
        assert len(resolved_misc) == 1
        assert resolved_misc[0].resolved_at == t2
    finally:
        db.close()
