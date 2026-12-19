"""TDD tests for Diversified v2 isolated Mastery Test upgrades (#100).

Covers:
- Frozen sampler: exhibit_ready=True filtering, Form A -> Form B disjoint retakes,
  repeat flagging only after both forms are seen, separated <=1 interleaved_review.
- Non-demoting interleaved_review & misconception_ledger writes (including passed 4/5 misses).
- Review with Tutor handoff (even after passing, earlier-lesson routing, zero answer key,
  isolated active -> reviewed misconception transition).
- Static A2UI model_task answer-key stripping and deterministic finance recomputation.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from api.app import create_app
from assessment.ports import EmptyItemPoolError, RubricGradeOutput
from assessment.runtime import AssessmentRuntime
from assessment.sampler import compute_repeated_item_ids, sample_assessment
from core.domain import (
    ChoiceOption,
    CriterionScore,
    Distractor,
    InterpretationItem,
    ModelTaskItem,
    MultipleChoiceItem,
)
from core.loader import load_curriculum
from mastery.service import MasteryService
from persistence.assessment_repo import AssessmentRepository
from persistence.db import Database
from persistence.mastery_repo import MasteryRepository
from persistence.migrator import apply_migrations
from persistence.misconception_repo import MisconceptionRepository
from persistence.progression import set_unlock_all
from persistence.seed import seed_baseline_rows


def _make_mc_item(
    *,
    item_id: str,
    objective_id: str,
    concept_id: str,
    form_group: str = "shared",
    exhibit_ready: bool = True,
    active: bool = True,
    prompt: str | None = None,
) -> MultipleChoiceItem:
    return MultipleChoiceItem(
        item_id=item_id,
        objective_id=objective_id,
        concept_ids=[concept_id],
        prompt=prompt or f"Question for {item_id}",
        explanation=f"Official reasoning for {item_id}.",
        options=[
            ChoiceOption(option_id="opt_a", label="Correct choice"),
            ChoiceOption(option_id="opt_b", label="Wrong choice"),
        ],
        correct_option_id="opt_a",
        distractors=[
            Distractor(
                option_id="opt_b",
                label="Wrong choice",
                misconception="Confused timing with cash.",
                remediation_concept_id=concept_id,
            )
        ],
        reviewed=True,
        active=active,
        form_group=form_group,  # type: ignore[arg-type]
        exhibit_ready=exhibit_ready,
    )


class _AlwaysPassRubricGrader:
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
                    justification="Covered.",
                )
                for c in item.rubric
            ],
            justification="Full credit.",
        )


def test_sampler_excludes_not_exhibit_ready_items_from_current_and_interleaved_pools() -> None:
    """Items with exhibit_ready=False must never be sampled for current_lesson or interleaved_review."""
    catalog = load_curriculum()
    session = catalog.get_session("session.1_03_balance_sheets")
    objectives = catalog.get_objectives(session.session_id)
    obj = objectives[0]
    cid = obj.concept_ids[0]

    # 1. All items exhibit_ready=False -> EmptyItemPoolError
    unready_only = [
        _make_mc_item(
            item_id=f"item.unready_{i}",
            objective_id=obj.objective_id,
            concept_id=cid,
            exhibit_ready=False,
        )
        for i in range(4)
    ]
    with pytest.raises(EmptyItemPoolError):
        sample_assessment(
            user_id="u_exhibit",
            session=session,
            objectives=objectives,
            pool_items=unready_only,
            mastery={},
        )

    # 2. Mixed pool: only exhibit_ready=True items selected for both current_lesson and interleaved_review
    ready_items = [
        _make_mc_item(
            item_id=f"item.ready_{i}",
            objective_id=obj.objective_id,
            concept_id=cid,
            exhibit_ready=True,
        )
        for i in range(3)
    ]
    earlier_obj = catalog.get_objectives("session.1_02_income_statements")[0]
    earlier_cid = earlier_obj.concept_ids[0]
    interleave_pool = [
        _make_mc_item(
            item_id="item.interleave_unready",
            objective_id=earlier_obj.objective_id,
            concept_id=earlier_cid,
            exhibit_ready=False,
        ),
        _make_mc_item(
            item_id="item.interleave_ready",
            objective_id=earlier_obj.objective_id,
            concept_id=earlier_cid,
            exhibit_ready=True,
        ),
    ]
    asmt = sample_assessment(
        user_id="u_exhibit",
        session=session,
        objectives=objectives,
        pool_items=[*unready_only, *ready_items],
        mastery={},
        interleave_candidates=interleave_pool,
        due_concept_ids=[earlier_cid],
    )
    current_items = [it for it in asmt.items if asmt.role_for(it.item_id) == "current_lesson"]
    review_items = [it for it in asmt.items if asmt.role_for(it.item_id) == "interleaved_review"]

    assert {it.item_id for it in current_items} == {it.item_id for it in ready_items}
    assert [it.item_id for it in review_items] == ["item.interleave_ready"]
    assert all(it.exhibit_ready for it in asmt.items)
    # Interleaved review item must be placed strictly after all current_lesson items.
    assert asmt.items[-1].item_id == "item.interleave_ready"


def test_sampler_serves_disjoint_form_a_then_form_b_and_flags_repeats_only_after_both_seen() -> None:
    """Attempt 1 gets Form A, Attempt 2 gets disjoint Form B (no repeats), Attempt 3 repeats and flags."""
    catalog = load_curriculum()
    session = catalog.get_session("session.1_03_balance_sheets")
    objectives = catalog.get_objectives(session.session_id)
    obj = objectives[0]
    cid = obj.concept_ids[0]

    form_a_items = [
        _make_mc_item(item_id=f"item.fa_{i}", objective_id=obj.objective_id, concept_id=cid, form_group="A")
        for i in range(4)
    ]
    form_b_items = [
        _make_mc_item(item_id=f"item.fb_{i}", objective_id=obj.objective_id, concept_id=cid, form_group="B")
        for i in range(4)
    ]
    unready_form_b = _make_mc_item(
        item_id="item.fb_unready",
        objective_id=obj.objective_id,
        concept_id=cid,
        form_group="B",
        exhibit_ready=False,
    )
    pool = [*form_a_items, *form_b_items, unready_form_b]

    # Attempt 1: strictly Form A, zero repeated items
    a1 = sample_assessment(
        user_id="u_forms",
        session=session,
        objectives=objectives,
        pool_items=pool,
        mastery={},
        previous_item_sets=(),
    )
    a1_ids = {it.item_id for it in a1.items}
    assert a1_ids == {it.item_id for it in form_a_items}
    assert compute_repeated_item_ids(assessment=a1, prior_assessments=(), pool_items=pool) == set()

    # Attempt 2 (first retake): strictly Form B, 100% disjoint from Form A, zero repeated items
    a2 = sample_assessment(
        user_id="u_forms",
        session=session,
        objectives=objectives,
        pool_items=pool,
        mastery={},
        previous_item_sets=[frozenset(a1_ids)],
    )
    a2_ids = {it.item_id for it in a2.items}
    assert a2_ids == {it.item_id for it in form_b_items}
    assert a1_ids.isdisjoint(a2_ids)
    assert compute_repeated_item_ids(assessment=a2, prior_assessments=[a1], pool_items=pool) == set()

    # Attempt 3 (both Form A and Form B already seen): repeats Form A items and flags them as repeated
    a3 = sample_assessment(
        user_id="u_forms",
        session=session,
        objectives=objectives,
        pool_items=pool,
        mastery={},
        previous_item_sets=[frozenset(a1_ids), frozenset(a2_ids)],
    )
    a3_ids = {it.item_id for it in a3.items}
    assert a3_ids == {it.item_id for it in form_a_items}
    repeated_a3 = compute_repeated_item_ids(assessment=a3, prior_assessments=[a1, a2], pool_items=pool)
    assert repeated_a3 == a3_ids


def test_runtime_form_a_b_progression_ignores_discarded_and_exposes_repeat_flags_via_api(
    tmp_path: Path, monkeypatch: Any
) -> None:
    """API attempt view keeps has_repeated_items=False on Form A, after discard, and on Form B; True on 3rd attempt."""
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{tmp_path / 'forms_api.db'}")
    app = create_app()
    client = TestClient(app)

    session_id = "session.1_03_balance_sheets"
    obj = app.state.catalog.get_objectives(session_id)[0]
    cid = obj.concept_ids[0]

    # Replace pool for this objective with explicit Form A / Form B items
    for existing in app.state.assessment_repo.list_pool_items(objective_ids=[obj.objective_id]):
        app.state.assessment_repo.upsert_pool_item(existing.model_copy(update={"active": False}))
    for i in range(3):
        app.state.assessment_repo.upsert_pool_item(
            _make_mc_item(item_id=f"item.api_fa_{i}", objective_id=obj.objective_id, concept_id=cid, form_group="A")
        )
        app.state.assessment_repo.upsert_pool_item(
            _make_mc_item(item_id=f"item.api_fb_{i}", objective_id=obj.objective_id, concept_id=cid, form_group="B")
        )
    app.state.assessment_repo.upsert_pool_item(
        _make_mc_item(
            item_id="item.api_fb_unready",
            objective_id=obj.objective_id,
            concept_id=cid,
            form_group="B",
            exhibit_ready=False,
        )
    )

    assert client.put("/api/curriculum/preferences", json={"unlock_all": True}).status_code == 200

    # 1. Start attempt 0 and discard -> should NOT burn Form A
    d0 = client.post("/api/assessment/create", json={"session_id": session_id, "resume_existing": False}).json()
    assert {it["item_id"] for it in d0["items"]} == {f"item.api_fa_{i}" for i in range(3)}
    assert d0["has_repeated_items"] is False
    assert all(it["is_repeated"] is False for it in d0["items"])
    assert client.post(f"/api/assessment/{d0['assessment_id']}/discard").status_code == 200

    # 2. First real attempt still serves Form A with zero repeat flags
    a1 = client.post("/api/assessment/create", json={"session_id": session_id, "resume_existing": False}).json()
    assert {it["item_id"] for it in a1["items"]} == {f"item.api_fa_{i}" for i in range(3)}
    assert a1["has_repeated_items"] is False
    assert all(it["is_repeated"] is False for it in a1["items"])
    assert client.post(f"/api/assessment/{a1['assessment_id']}/submit").status_code == 200

    # 3. First retake serves fresh disjoint Form B with zero repeat flags
    a2 = client.post("/api/assessment/create", json={"session_id": session_id, "resume_existing": False}).json()
    assert {it["item_id"] for it in a2["items"]} == {f"item.api_fb_{i}" for i in range(3)}
    assert a2["has_repeated_items"] is False
    assert all(it["is_repeated"] is False for it in a2["items"])
    # Reloading attempt view preserves has_repeated_items=False
    a2_reloaded = client.get(f"/api/assessment/{a2['assessment_id']}").json()
    assert a2_reloaded["has_repeated_items"] is False
    assert client.post(f"/api/assessment/{a2['assessment_id']}/submit").status_code == 200

    # 4. Second retake (both Form A & Form B seen) sets has_repeated_items=True & is_repeated=True
    a3 = client.post("/api/assessment/create", json={"session_id": session_id, "resume_existing": False}).json()
    assert {it["item_id"] for it in a3["items"]} == {f"item.api_fa_{i}" for i in range(3)}
    assert a3["has_repeated_items"] is True
    assert all(it["is_repeated"] is True for it in a3["items"])
    a3_reloaded = client.get(f"/api/assessment/{a3['assessment_id']}").json()
    assert a3_reloaded["has_repeated_items"] is True
    assert all(it["is_repeated"] is True for it in a3_reloaded["items"])


def _replace_objective_pool(
    asmt_repo: AssessmentRepository,
    objective_id: str,
    items: list[MultipleChoiceItem],
) -> None:
    for existing in asmt_repo.list_pool_items(objective_ids=[objective_id]):
        asmt_repo.upsert_pool_item(existing.model_copy(update={"active": False}))
    for item in items:
        asmt_repo.upsert_pool_item(item)


def _pass_session_to_seed_solid(
    *,
    rt: AssessmentRuntime,
    user_id: str,
    session_id: str,
) -> None:
    """Create, answer all items with opt_a, and submit a session assessment to earn solid mastery."""
    view = rt.create_assessment(user_id=user_id, session_id=session_id, resume_existing=False)
    for item in view.items:
        rt.save_response(
            user_id=user_id,
            assessment_id=view.assessment_id,
            item_id=item.item_id,
            answer={"selected_option_id": "opt_a"},
        )
    res = rt.submit_assessment(user_id=user_id, assessment_id=view.assessment_id)
    assert res.passed is True


def test_sampler_includes_at_most_one_overdue_interleaved_review_separated_from_current_lesson() -> None:
    """When multiple earlier concepts are overdue, runtime includes <=1 interleaved_review item placed last."""
    catalog = load_curriculum()
    db = Database("sqlite:///:memory:")
    try:
        apply_migrations(db)
        seed_baseline_rows(db, catalog.tracks, catalog.concept_graph, catalog=catalog)
        asmt_repo = AssessmentRepository(db)
        mastery_repo = MasteryRepository(db)
        user_id = "u_one_interleave"
        set_unlock_all(db, user_id=user_id, unlock_all=True)

        # Seed current-lesson items + two different overdue earlier-lesson items
        cur_session_id = "session.3_06_time_value_of_money"
        for obj in catalog.get_objectives(cur_session_id):
            _replace_objective_pool(
                asmt_repo,
                obj.objective_id,
                [
                    _make_mc_item(
                        item_id=f"item.cur_{obj.objective_id}_{i}",
                        objective_id=obj.objective_id,
                        concept_id=obj.concept_ids[0],
                    )
                    for i in range(3)
                ],
            )
        for sid, prefix in (
            ("session.1_02_income_statements", "old1"),
            ("session.1_03_balance_sheets", "old2"),
        ):
            for obj in catalog.get_objectives(sid):
                _replace_objective_pool(
                    asmt_repo,
                    obj.objective_id,
                    [
                        _make_mc_item(
                            item_id=f"item.{prefix}_{obj.objective_id}_{i}",
                            objective_id=obj.objective_id,
                            concept_id=obj.concept_ids[0],
                        )
                        for i in range(3)
                    ],
                )

        now = datetime(2026, 12, 1, 12, 0, tzinfo=UTC)
        clock_now = [now - timedelta(days=45)]
        rt = AssessmentRuntime(
            catalog=catalog,
            repo=asmt_repo,
            mastery_repo=mastery_repo,
            rubric_grader=_AlwaysPassRubricGrader(),
            clock=lambda: clock_now[0],
        )
        # Earn solid mastery 45d ago (> 21d stage-0 decay window) on two earlier sessions
        _pass_session_to_seed_solid(rt=rt, user_id=user_id, session_id="session.1_02_income_statements")
        _pass_session_to_seed_solid(rt=rt, user_id=user_id, session_id="session.1_03_balance_sheets")

        clock_now[0] = now
        view = rt.create_assessment(user_id=user_id, session_id=cur_session_id, resume_existing=False)
        interleaved = [it for it in view.items if it.is_interleaved_review]
        current = [it for it in view.items if not it.is_interleaved_review]
        assert len(current) == 3 * len(catalog.get_objectives(cur_session_id))
        assert len(interleaved) == 1
        assert view.items[-1].is_interleaved_review is True
        assert view.has_repeated_items is False
    finally:
        db.close()


def test_missed_interleaved_review_preserves_solid_passes_current_lesson_and_records_misconception() -> None:
    """Missing interleaved_review never fails critical Lesson or demotes solid; resets stage=0, conf=0.35, due now, writes active misconception."""
    catalog = load_curriculum()
    db = Database("sqlite:///:memory:")
    try:
        apply_migrations(db)
        seed_baseline_rows(db, catalog.tracks, catalog.concept_graph, catalog=catalog)
        asmt_repo = AssessmentRepository(db)
        mastery_repo = MasteryRepository(db)
        misc_repo = MisconceptionRepository(db)
        mastery_svc = MasteryService(catalog=catalog, repo=mastery_repo)
        user_id = "u_interleave_miss"
        set_unlock_all(db, user_id=user_id, unlock_all=True)

        # Pick a critical current session and an earlier session
        earlier_sid = "session.1_02_income_statements"
        earlier_obj = catalog.get_objectives(earlier_sid)[0]
        earlier_cid = earlier_obj.concept_ids[0]

        critical_sid = next(
            s.session_id
            for s in catalog.sessions
            if s.has_test
            and s.session_id != earlier_sid
            and any(o.critical for o in catalog.get_objectives(s.session_id))
            and earlier_cid not in {cid for o in catalog.get_objectives(s.session_id) for cid in o.concept_ids}
        )
        cur_objectives = catalog.get_objectives(critical_sid)
        cur_cid = cur_objectives[0].concept_ids[0]

        # Seed earlier session items cleanly first so cur_cid starts unseen.
        for obj in catalog.get_objectives(earlier_sid):
            _replace_objective_pool(
                asmt_repo,
                obj.objective_id,
                [
                    _make_mc_item(
                        item_id=f"item.earl_{obj.objective_id}_{i}",
                        objective_id=obj.objective_id,
                        concept_id=obj.concept_ids[0],
                    )
                    for i in range(3)
                ],
            )

        for obj in cur_objectives:
            _replace_objective_pool(
                asmt_repo,
                obj.objective_id,
                [
                    _make_mc_item(
                        item_id=f"item.crit_{obj.objective_id}_{i}",
                        objective_id=obj.objective_id,
                        concept_id=obj.concept_ids[0],
                    )
                    for i in range(3)
                ],
            )

        t0 = datetime(2026, 9, 1, 10, 0, tzinfo=UTC)
        clock_now = [t0]
        rt = AssessmentRuntime(
            catalog=catalog,
            repo=asmt_repo,
            mastery_repo=mastery_repo,
            rubric_grader=_AlwaysPassRubricGrader(),
            clock=lambda: clock_now[0],
        )

        # Earn solid at stage 0, then advance to stage 1 (+25d) via retake so we can observe reset 1 -> 0
        _pass_session_to_seed_solid(rt=rt, user_id=user_id, session_id=earlier_sid)
        clock_now[0] = t0 + timedelta(days=25)
        _pass_session_to_seed_solid(rt=rt, user_id=user_id, session_id=earlier_sid)
        before = mastery_repo.get_mastery(user_id)[earlier_cid]
        assert before.level == "solid"
        assert before.review_stage == 1

        # Add secondary tag of cur_cid onto earlier items so we prove an interleaved miss never contaminates cur_cid!
        for item in asmt_repo.list_pool_items(objective_ids=[earlier_obj.objective_id], active=True):
            asmt_repo.upsert_pool_item(item.model_copy(update={"concept_ids": [earlier_cid, cur_cid]}))
        assert cur_cid not in mastery_repo.get_mastery(user_id)

        # Jump 60d forward (> 45d stage-1 window) so earlier_cid is overdue on critical_sid test
        t_test = clock_now[0] + timedelta(days=60)
        clock_now[0] = t_test
        view = rt.create_assessment(user_id=user_id, session_id=critical_sid, resume_existing=False)
        interleaved_items = [it for it in view.items if it.is_interleaved_review]
        assert len(interleaved_items) == 1
        interleaved_item = interleaved_items[0]
        assert earlier_cid in interleaved_item.concept_ids

        # Pass EVERY current_lesson item, MISS the interleaved_review item
        for item in view.items:
            choice = "opt_b" if item.is_interleaved_review else "opt_a"
            rt.save_response(
                user_id=user_id,
                assessment_id=view.assessment_id,
                item_id=item.item_id,
                answer={"selected_option_id": choice},
            )

        result = rt.submit_assessment(user_id=user_id, assessment_id=view.assessment_id)
        # Critical current lesson STILL passes and current concept gets certified solid!
        assert result.passed is True
        assert result.failed_critical_objective_ids == []
        mastery_after = mastery_repo.get_mastery(user_id)
        assert mastery_after[cur_cid].level == "solid"

        # Earlier interleaved concept keeps solid, resets review_stage=0, conf=0.35, immediately due in Refresh Queue
        after_earlier = mastery_after[earlier_cid]
        assert after_earlier.level == "solid"
        assert after_earlier.review_stage == 0
        assert after_earlier.confidence == pytest.approx(0.35)
        assert after_earlier.decay_due_at == t_test

        overview = mastery_svc.get_overview(user_id, now=t_test)
        due_ids = {entry.concept_id for entry in overview.due_for_refresh}
        assert earlier_cid in due_ids

        # Active misconception recorded for the missed interleaved item (none for passed cur_cid)
        active_earlier = misc_repo.list_misconceptions(user_id=user_id, states=("active",), concept_ids=(earlier_cid,))
        assert len(active_earlier) == 1
        assert active_earlier[0].source_kind == "assessment_item"
        assert active_earlier[0].source_id == interleaved_item.item_id
        assert misc_repo.list_misconceptions(user_id=user_id, states=("active",), concept_ids=(cur_cid,)) == []

        # Passing a subsequent interleaved_review restores confidence, advances review_stage 0->1, resolves misconception
        misc_repo.mark_reviewed(
            active_earlier[0].misconception_id,
            user_id=user_id,
            updated_at=t_test + timedelta(minutes=5),
        )
        t_recover = t_test + timedelta(days=1)
        clock_now[0] = t_recover
        next_sid = next(
            s.session_id
            for s in catalog.sessions
            if s.has_test
            and s.session_id not in (earlier_sid, critical_sid)
            and earlier_cid not in {cid for o in catalog.get_objectives(s.session_id) for cid in o.concept_ids}
        )
        for obj in catalog.get_objectives(next_sid):
            _replace_objective_pool(
                asmt_repo,
                obj.objective_id,
                [
                    _make_mc_item(
                        item_id=f"item.rec_{obj.objective_id}_{i}",
                        objective_id=obj.objective_id,
                        concept_id=obj.concept_ids[0],
                    )
                    for i in range(3)
                ],
            )
        v2 = rt.create_assessment(user_id=user_id, session_id=next_sid, resume_existing=False)
        rev2 = [it for it in v2.items if it.is_interleaved_review]
        assert len(rev2) == 1
        assert earlier_cid in rev2[0].concept_ids
        for item in v2.items:
            rt.save_response(
                user_id=user_id,
                assessment_id=v2.assessment_id,
                item_id=item.item_id,
                answer={"selected_option_id": "opt_a"},
            )
        r2 = rt.submit_assessment(user_id=user_id, assessment_id=v2.assessment_id)
        assert r2.passed is True
        recovered = mastery_repo.get_mastery(user_id)[earlier_cid]
        assert recovered.level == "solid"
        assert recovered.review_stage == 1
        assert recovered.confidence >= 0.95
        assert recovered.decay_due_at == t_recover + timedelta(days=45)
        assert (
            misc_repo.list_misconceptions(user_id=user_id, states=("active", "reviewed"), concept_ids=(earlier_cid,))
            == []
        )
        resolved = misc_repo.list_misconceptions(user_id=user_id, states=("resolved",), concept_ids=(earlier_cid,))
        assert len(resolved) == 1
    finally:
        db.close()


def test_passed_non_critical_lesson_with_one_miss_still_records_active_misconception() -> None:
    """Passing a non-critical Lesson at 4/5 grants solid mastery AND records an active misconception for the missed item."""
    catalog = load_curriculum()
    db = Database("sqlite:///:memory:")
    try:
        apply_migrations(db)
        seed_baseline_rows(db, catalog.tracks, catalog.concept_graph, catalog=catalog)
        asmt_repo = AssessmentRepository(db)
        mastery_repo = MasteryRepository(db)
        misc_repo = MisconceptionRepository(db)
        user_id = "u_pass_4_of_5"
        set_unlock_all(db, user_id=user_id, unlock_all=True)

        non_crit_sid = next(
            s.session_id
            for s in catalog.sessions
            if s.has_test
            and len(catalog.get_objectives(s.session_id)) == 1
            and not catalog.get_objectives(s.session_id)[0].critical
        )
        obj = catalog.get_objectives(non_crit_sid)[0]
        cid = obj.concept_ids[0]
        _replace_objective_pool(
            asmt_repo,
            obj.objective_id,
            [_make_mc_item(item_id=f"item.nc_{i}", objective_id=obj.objective_id, concept_id=cid) for i in range(5)],
        )

        t0 = datetime(2026, 12, 5, 10, 0, tzinfo=UTC)
        rt = AssessmentRuntime(
            catalog=catalog,
            repo=asmt_repo,
            mastery_repo=mastery_repo,
            rubric_grader=_AlwaysPassRubricGrader(),
            clock=lambda: t0,
        )
        view = rt.create_assessment(user_id=user_id, session_id=non_crit_sid, resume_existing=False)
        assert len(view.items) == 5

        missed_item_id = view.items[2].item_id
        for item in view.items:
            choice = "opt_b" if item.item_id == missed_item_id else "opt_a"
            rt.save_response(
                user_id=user_id,
                assessment_id=view.assessment_id,
                item_id=item.item_id,
                answer={"selected_option_id": choice},
            )
        result = rt.submit_assessment(user_id=user_id, assessment_id=view.assessment_id)
        assert result.passed is True
        assert mastery_repo.get_mastery(user_id)[cid].level == "solid"

        # Active misconception must still be recorded for the 1 missed item (not wiped by resolve_for_concept)
        active = misc_repo.list_misconceptions(user_id=user_id, states=("active",), concept_ids=(cid,))
        assert len(active) == 1
        assert active[0].source_kind == "assessment_item"
        assert active[0].source_id == missed_item_id
        assert "Official solution:" not in active[0].summary
    finally:
        db.close()


def test_interleaved_review_miss_with_overlapping_secondary_concept_never_demotes_current_concept() -> None:
    """Even with 1 current item + 1 missed interleaved item sharing cur_cid, cur_cid stays solid."""
    from assessment.remediation import evaluate_attempt_outcome
    from core.domain import ItemGrade, RemediationTarget

    catalog = load_curriculum()
    sid = "session.1_03_balance_sheets"
    lesson = catalog.get_lesson(sid)
    objectives = catalog.get_objectives(sid)
    cur_obj = objectives[0]
    cur_cid = cur_obj.concept_ids[0]
    earlier_obj = catalog.get_objectives("session.1_02_income_statements")[0]
    earlier_cid = earlier_obj.concept_ids[0]

    grades = [
        ItemGrade(
            item_id="item.cur_only",
            objective_id=cur_obj.objective_id,
            concept_ids=[cur_cid],
            correct=True,
            justification="Correct.",
            role="current_lesson",
        ),
        ItemGrade(
            item_id="item.rev_overlap",
            objective_id=earlier_obj.objective_id,
            concept_ids=[earlier_cid, cur_cid],
            correct=False,
            justification="Missed review.",
            remediation=RemediationTarget(concept_id=earlier_cid, reason="Confused timing."),
            role="interleaved_review",
        ),
    ]
    eval_out = evaluate_attempt_outcome(
        lesson=lesson,
        objectives=objectives,
        grades=grades,
        concept_titles={c.concept_id: c.name for c in catalog.concept_graph.all_concepts()},
    )
    assert eval_out.passed is True
    by_cid = {entry.concept_id: entry for entry in eval_out.concept_breakdown}
    assert by_cid[cur_cid].status == "solid"
    assert by_cid[earlier_cid].status == "gap"


def test_review_handoff_built_for_passed_miss_and_routes_interleaved_miss_to_earlier_lesson() -> None:
    """Any missed item (even after passing) produces a leak-free ReviewHandoffView; interleaved misses route to earlier Lesson."""
    catalog = load_curriculum()
    db = Database("sqlite:///:memory:")
    try:
        apply_migrations(db)
        seed_baseline_rows(db, catalog.tracks, catalog.concept_graph, catalog=catalog)
        asmt_repo = AssessmentRepository(db)
        mastery_repo = MasteryRepository(db)
        user_id = "u_handoff_routing"
        set_unlock_all(db, user_id=user_id, unlock_all=True)

        earlier_sid = "session.1_02_income_statements"
        earlier_obj = catalog.get_objectives(earlier_sid)[0]
        earlier_cid = earlier_obj.concept_ids[0]
        for obj in catalog.get_objectives(earlier_sid):
            _replace_objective_pool(
                asmt_repo,
                obj.objective_id,
                [
                    _make_mc_item(
                        item_id=f"item.h_old_{obj.objective_id}_{i}",
                        objective_id=obj.objective_id,
                        concept_id=obj.concept_ids[0],
                    )
                    for i in range(3)
                ],
            )

        non_crit_sid = next(
            s.session_id
            for s in catalog.sessions
            if s.has_test
            and s.session_id != earlier_sid
            and len(catalog.get_objectives(s.session_id)) == 1
            and not catalog.get_objectives(s.session_id)[0].critical
            and earlier_cid not in catalog.get_objectives(s.session_id)[0].concept_ids
        )
        cur_obj = catalog.get_objectives(non_crit_sid)[0]
        cur_cid = cur_obj.concept_ids[0]
        _replace_objective_pool(
            asmt_repo,
            cur_obj.objective_id,
            [
                _make_mc_item(item_id=f"item.h_cur_{i}", objective_id=cur_obj.objective_id, concept_id=cur_cid)
                for i in range(5)
            ],
        )

        t0 = datetime(2026, 9, 1, 9, 0, tzinfo=UTC)
        clock_now = [t0]
        rt = AssessmentRuntime(
            catalog=catalog,
            repo=asmt_repo,
            mastery_repo=mastery_repo,
            rubric_grader=_AlwaysPassRubricGrader(),
            clock=lambda: clock_now[0],
        )
        _pass_session_to_seed_solid(rt=rt, user_id=user_id, session_id=earlier_sid)

        clock_now[0] = t0 + timedelta(days=40)
        view = rt.create_assessment(user_id=user_id, session_id=non_crit_sid, resume_existing=False)
        cur_items = [it for it in view.items if not it.is_interleaved_review]
        rev_items = [it for it in view.items if it.is_interleaved_review]
        assert len(cur_items) == 5
        assert len(rev_items) == 1

        # Pass current lesson at 4/5 AND miss the interleaved review item
        missed_cur_id = cur_items[0].item_id
        rev_id = rev_items[0].item_id
        for item in view.items:
            choice = "opt_b" if item.item_id in (missed_cur_id, rev_id) else "opt_a"
            rt.save_response(
                user_id=user_id,
                assessment_id=view.assessment_id,
                item_id=item.item_id,
                answer={"selected_option_id": choice},
            )
        result = rt.submit_assessment(user_id=user_id, assessment_id=view.assessment_id)
        assert result.passed is True
        assert len(result.review_handoffs) == 2

        by_item = {h.item_id: h for h in result.review_handoffs}
        cur_handoff = by_item[missed_cur_id]
        assert cur_handoff.concept_id == cur_cid
        assert cur_handoff.target_session_id == non_crit_sid
        assert cur_handoff.is_earlier_lesson is False
        assert cur_handoff.target_rung in (1, 2, 3)

        rev_handoff = by_item[rev_id]
        assert rev_handoff.concept_id == earlier_cid
        assert rev_handoff.target_session_id == earlier_sid
        assert rev_handoff.is_earlier_lesson is True
        assert rev_handoff.target_rung in (1, 2, 3)

        # Handoffs must NEVER expose official solutions or correct option answer keys
        for handoff in result.review_handoffs:
            dumped = handoff.model_dump_json()
            assert "Official solution" not in dumped
            assert "Official reasoning" not in dumped
            assert "Correct choice" not in dumped
            assert "opt_a" not in dumped
    finally:
        db.close()


def test_review_handoff_resolves_v2_ladder_rung_without_beat_id() -> None:
    """On a v2_ladder Lesson, ReviewHandoffView selects the matching LadderRung (1|2|3) and target_beat_id=None."""
    from assessment.review_handoff import build_review_handoffs
    from core.domain import (
        Assessment,
        ItemGrade,
        LadderRung,
        LearningGoal,
        Lesson,
        NumericItem,
        RemediationTarget,
    )

    catalog = load_curriculum()
    sid = "session.1_02_income_statements"
    obj = catalog.get_objectives(sid)[0]
    cid = obj.concept_ids[0]

    v2_lesson = Lesson(
        lesson_id=catalog.get_session(sid).lesson_id,
        session_id=sid,
        pedagogy_version="v2_ladder",
        rungs=[
            LadderRung(
                rung=1,
                title="Rung 1",
                guiding_question="What is revenue?",
                summary="Intuition.",
                concept_ids=[cid],
            ),
            LadderRung(
                rung=2,
                title="Rung 2",
                guiding_question="How does EBIT work?",
                summary="Mechanics.",
                concept_ids=[cid],
            ),
            LadderRung(
                rung=3,
                title="Rung 3",
                guiding_question="Read a 10-K.",
                summary="Exhibit.",
                concept_ids=[cid],
            ),
        ],
        learning_goals=[
            LearningGoal(
                goal_id="goal.v2_test_1",
                objective_id=obj.objective_id,
                concept_id=cid,
                statement="Compute EBIT.",
                evidence_hint="Numeric check.",
            )
        ],
    )
    patched_lessons = dict(catalog.lessons_by_session)
    patched_lessons[sid] = v2_lesson
    patched_catalog = catalog.__class__(
        tracks=catalog.tracks,
        modules=catalog.modules,
        sessions=catalog.sessions,
        lessons_by_session=patched_lessons,
        objectives_by_session=catalog.objectives_by_session,
        concept_graph=catalog.concept_graph,
    )

    num_item = NumericItem(
        item_id="item.v2_num",
        objective_id=obj.objective_id,
        concept_ids=[cid],
        prompt="Compute EBIT.",
        expected_value=25.0,
        tolerance=0.5,
        unit="$m",
        explanation="Official reasoning: 100 - 75 = 25.",
        remediation_concept_id=cid,
        reviewed=True,
    )
    asmt = Assessment(
        assessment_id="asmt.v2_rung",
        user_id="u_v2_rung",
        session_id=sid,
        items=[num_item],
        item_roles={num_item.item_id: "current_lesson"},
        created_at=datetime(2026, 12, 5, 10, 0, tzinfo=UTC),
        frozen=True,
    )
    grades = [
        ItemGrade(
            item_id=num_item.item_id,
            objective_id=obj.objective_id,
            concept_ids=[cid],
            correct=False,
            justification="Outside tolerance.\n\nOfficial solution: 100 - 75 = 25.",
            remediation=RemediationTarget(concept_id=cid, reason="Forgot to subtract SG&A."),
            role="current_lesson",
        )
    ]
    handoffs = build_review_handoffs(
        catalog=patched_catalog,
        assessment=asmt,
        grades=grades,
        breakdown=[],
    )
    assert len(handoffs) == 1
    assert handoffs[0].target_session_id == sid
    assert handoffs[0].target_rung == 2
    assert handoffs[0].target_beat_id is None
    assert "Official solution" not in handoffs[0].summary
    assert "25" not in handoffs[0].summary


def test_review_handoff_endpoint_marks_misconception_reviewed_and_enforces_guards(
    tmp_path: Path, monkeypatch: Any
) -> None:
    """POST /api/assessment/{id}/review-handoff transitions active -> reviewed, enforces 409/404, leaks zero answer key."""
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{tmp_path / 'handoff_api.db'}")
    app = create_app()
    client = TestClient(app)
    misc_repo = MisconceptionRepository(app.state.db)

    non_crit_sid = next(
        s.session_id
        for s in app.state.catalog.sessions
        if s.has_test
        and len(app.state.catalog.get_objectives(s.session_id)) == 1
        and not app.state.catalog.get_objectives(s.session_id)[0].critical
    )
    obj = app.state.catalog.get_objectives(non_crit_sid)[0]
    cid = obj.concept_ids[0]
    _replace_objective_pool(
        app.state.assessment_repo,
        obj.objective_id,
        [_make_mc_item(item_id=f"item.hapi_{i}", objective_id=obj.objective_id, concept_id=cid) for i in range(5)],
    )
    assert client.put("/api/curriculum/preferences", json={"unlock_all": True}).status_code == 200

    created = client.post("/api/assessment/create", json={"session_id": non_crit_sid, "resume_existing": False}).json()
    aid = created["assessment_id"]
    missed_id = created["items"][0]["item_id"]

    # 1. Before submit -> 409 Conflict
    pre_resp = client.post(f"/api/assessment/{aid}/review-handoff", json={"concept_id": cid, "item_id": missed_id})
    assert pre_resp.status_code == 409

    # 2. Submit with 4/5 (passed with 1 miss)
    for item in created["items"]:
        choice = "opt_b" if item["item_id"] == missed_id else "opt_a"
        assert (
            client.post(
                f"/api/assessment/{aid}/save",
                json={"item_id": item["item_id"], "answer": {"selected_option_id": choice}},
            ).status_code
            == 200
        )
    sub = client.post(f"/api/assessment/{aid}/submit")
    assert sub.status_code == 200
    sub_body = sub.json()
    assert sub_body["passed"] is True
    assert len(sub_body["review_handoffs"]) == 1
    assert sub_body["review_handoffs"][0]["item_id"] == missed_id

    # 3. Unknown/non-missed concept -> 404
    other_cid = next(c.concept_id for c in app.state.catalog.concept_graph.all_concepts() if c.concept_id != cid)
    bad_resp = client.post(f"/api/assessment/{aid}/review-handoff", json={"concept_id": other_cid})
    assert bad_resp.status_code == 404

    # 4. Valid handoff transitions active -> reviewed in misconception_ledger
    ok_resp = client.post(f"/api/assessment/{aid}/review-handoff", json={"concept_id": cid, "item_id": missed_id})
    assert ok_resp.status_code == 200
    ok_body = ok_resp.json()
    assert ok_body["reviewed_count"] == 1
    assert ok_body["handoff"]["concept_id"] == cid
    assert ok_body["handoff"]["target_session_id"] == non_crit_sid
    assert "Official" not in str(ok_body)

    active_after = misc_repo.list_misconceptions(user_id="offline-learner", states=("active",), concept_ids=(cid,))
    reviewed_after = misc_repo.list_misconceptions(user_id="offline-learner", states=("reviewed",), concept_ids=(cid,))
    assert active_after == []
    assert len(reviewed_after) == 1

    # 5. Repeat click is idempotent (reviewed_count=0, still 200)
    again = client.post(f"/api/assessment/{aid}/review-handoff", json={"concept_id": cid, "item_id": missed_id})
    assert again.status_code == 200
    assert again.json()["reviewed_count"] == 0


def _make_static_a2ui_model_task(
    *,
    item_id: str,
    objective_id: str,
    concept_id: str,
    mode: str = "assessment",
) -> ModelTaskItem:
    from core.domain.visuals import (
        ComputedBinding,
        ControlGroup,
        DataModelEntry,
        InputBinding,
        MetricItem,
        MetricStrip,
        VisualControl,
        VisualStage,
        VisualSurfaceSnapshot,
    )

    snapshot = VisualSurfaceSnapshot(
        surface_id="surf.test_ebit_task",
        mode=mode,  # type: ignore[arg-type]
        title="Operating profit check",
        components=[
            VisualStage(id="stage", title="Operating profit check", mode=mode, children=["kpis", "controls"]),  # type: ignore[arg-type]
            MetricStrip(
                id="kpis",
                items=[
                    MetricItem(
                        label="Operating income", value=ComputedBinding(path="/computed/operating_income"), unit="$m"
                    )
                ],
            ),
            ControlGroup(
                id="controls",
                title="Adjust expenses",
                controls=[
                    VisualControl(
                        control_id="cogs",
                        control_kind="slider",
                        label="Cost of goods sold",
                        binding=InputBinding(path="/inputs/cogs"),
                        min_value=0.0,
                        max_value=100.0,
                        step=1.0,
                        unit="$m",
                    )
                ],
            ),
        ],
        data_model=[
            DataModelEntry(path="/inputs/cogs", value=60.0),
            DataModelEntry(path="/computed/operating_income", value=20.0),
        ],
    )
    return ModelTaskItem(
        item_id=item_id,
        objective_id=objective_id,
        concept_ids=[concept_id],
        prompt="Set cost of goods sold so operating income reaches $35m (revenue $100m, SG&A $20m).",
        initial_props={
            "surface": snapshot.model_dump(mode="json", by_alias=True),
            "calculator": {
                "operation": "income_statement",
                "base_params": {"revenue": 100.0, "cogs": 60.0, "sga": 20.0},
                "input_param_map": {"/inputs/cogs": "cogs"},
                "unit_scale": "$m",
            },
        },
        expected_assertions={"/computed/operating_income": 35.0, "/inputs/cogs": 45.0},
        tolerance=0.5,
        explanation="Revenue 100 - COGS 45 - SG&A 20 = EBIT 35.",
        remediation_concept_id=concept_id,
        reviewed=True,
    )


def test_static_a2ui_model_task_view_exposes_validated_snapshot_and_strips_calculator() -> None:
    """AssessmentItemView attaches validated mode='assessment' visual_snapshot and strips calculator/surface from initial_props."""
    from assessment.views import strip_item_answer_key

    catalog = load_curriculum()
    obj = catalog.get_objectives("session.1_02_income_statements")[0]
    cid = obj.concept_ids[0]

    good_item = _make_static_a2ui_model_task(
        item_id="item.a2ui_good", objective_id=obj.objective_id, concept_id=cid, mode="assessment"
    )
    view = strip_item_answer_key(good_item)
    assert view.visual_snapshot is not None
    assert view.visual_snapshot.mode == "assessment"
    assert view.visual_snapshot.surface_id == "surf.test_ebit_task"
    assert view.initial_props is None
    dumped = view.model_dump(mode="json", by_alias=True)
    assert '"@path"' in view.model_dump_json(by_alias=True)
    assert "calculator" not in dumped

    bad_mode_item = _make_static_a2ui_model_task(
        item_id="item.a2ui_bad_mode", objective_id=obj.objective_id, concept_id=cid, mode="lesson"
    )
    with pytest.raises(ValueError, match="assessment"):
        strip_item_answer_key(bad_mode_item)


def test_static_a2ui_model_task_grades_deterministically_and_rejects_spoofed_computed_values() -> None:
    """Static A2UI model_task recomputes via visuals.calculators and ignores client-spoofed /computed/* or outputs."""
    from assessment.model_task_grader import grade_model_task
    from core.domain import Response

    catalog = load_curriculum()
    obj = catalog.get_objectives("session.1_02_income_statements")[0]
    cid = obj.concept_ids[0]
    item = _make_static_a2ui_model_task(item_id="item.a2ui_grade", objective_id=obj.objective_id, concept_id=cid)

    # Spoofed /computed/operating_income=35 with wrong /inputs/cogs=60 MUST FAIL
    spoofed = Response(
        response_id="resp.spoof",
        attempt_id="att.spoof",
        item_id=item.item_id,
        answer={
            "inputs": {"/inputs/cogs": 60.0, "/computed/operating_income": 35.0},
            "outputs": {"operating_income": 35.0, "/computed/operating_income": 35.0},
        },
        answered_at=datetime(2026, 12, 5, 10, 0, tzinfo=UTC),
    )
    bad_grade = grade_model_task(item, spoofed)
    assert bad_grade.correct is False
    assert bad_grade.remediation is not None
    assert "/computed/" not in bad_grade.justification

    # Valid /inputs/cogs=45 passes deterministic recomputation (100 - 45 - 20 = 35)
    valid = Response(
        response_id="resp.valid",
        attempt_id="att.valid",
        item_id=item.item_id,
        answer={"inputs": {"/inputs/cogs": 45.0}},
        answered_at=datetime(2026, 12, 5, 10, 1, tzinfo=UTC),
    )
    good_grade = grade_model_task(item, valid)
    assert good_grade.correct is True
    assert good_grade.remediation is None
    assert "Official solution:" in good_grade.justification


def test_static_a2ui_model_task_end_to_end_via_api(tmp_path: Path, monkeypatch: Any) -> None:
    """API create/save/submit serves visual_snapshot with @path bindings and grades static A2UI model_task."""
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{tmp_path / 'a2ui_api.db'}")
    app = create_app()
    client = TestClient(app)

    sid = "session.1_02_income_statements"
    obj = app.state.catalog.get_objectives(sid)[0]
    cid = obj.concept_ids[0]
    _replace_objective_pool(
        app.state.assessment_repo,
        obj.objective_id,
        [_make_static_a2ui_model_task(item_id="item.a2ui_api_1", objective_id=obj.objective_id, concept_id=cid)],
    )
    assert client.put("/api/curriculum/preferences", json={"unlock_all": True}).status_code == 200

    created = client.post("/api/assessment/create", json={"session_id": sid, "resume_existing": False})
    assert created.status_code == 200
    body = created.json()
    assert len(body["items"]) == 1
    item_view = body["items"][0]
    assert item_view["visual_snapshot"]["mode"] == "assessment"
    assert item_view["initial_props"] is None
    assert item_view["visual_snapshot"]["components"][1]["items"][0]["value"] == {"@path": "/computed/operating_income"}

    aid = body["assessment_id"]
    iid = item_view["item_id"]
    save_resp = client.post(
        f"/api/assessment/{aid}/save",
        json={"item_id": iid, "answer": {"inputs": {"/inputs/cogs": 45.0}}},
    )
    assert save_resp.status_code == 200

    sub = client.post(f"/api/assessment/{aid}/submit")
    assert sub.status_code == 200
    assert sub.json()["passed"] is True
    assert sub.json()["item_grades"][0]["correct"] is True


def test_compute_dependent_session_gates_respects_completed_lab_ids() -> None:
    """Class-end gate lab blocks next Class unlock until lab_id is in completed_lab_ids (H4)."""
    from assessment.remediation import compute_dependent_session_gates

    catalog = load_curriculum()
    end_t1 = "session.1_06a_financial_ratios_illustrations"
    first_t2 = "session.2_00_preview"
    t1_sessions = {s.session_id for s in catalog.sessions if s.track_id == "track.1_accounting"}

    unlocked_blocked, blocked_blocked, next_id_blocked, _ = compute_dependent_session_gates(
        catalog=catalog,
        session_id=end_t1,
        completed_session_ids=t1_sessions - {end_t1},
        completed_lab_ids=set(),
        enabled_lab_ids={"lab.1_2"},
        unlock_all=False,
        attempt_passed=True,
    )
    assert unlocked_blocked == []
    assert blocked_blocked == [first_t2]
    assert next_id_blocked is None

    unlocked_ok, blocked_ok, next_id_ok, next_title_ok = compute_dependent_session_gates(
        catalog=catalog,
        session_id=end_t1,
        completed_session_ids=t1_sessions - {end_t1},
        completed_lab_ids={"lab.1_2"},
        enabled_lab_ids={"lab.1_2"},
        unlock_all=False,
        attempt_passed=True,
    )
    assert unlocked_ok == [first_t2]
    assert blocked_ok == []
    assert next_id_ok == first_t2
    assert next_title_ok is not None


def test_runtime_and_submission_read_completed_lab_ids_from_lab_repo(monkeypatch: Any) -> None:
    """AssessmentRuntime eligibility and submission unlock gates read lab_completions via persistence.lab_repo (H4)."""
    import core.progression as progression_mod
    from assessment.ports import AssessmentLockedError
    from core.domain import DecisionBrief, EvidencePill, LabVerdict, LessonProgress
    from persistence.lab_repo import LabRepository
    from persistence.lessons import upsert_lesson_progress
    from persistence.progression import record_session_completion

    monkeypatch.setattr(progression_mod, "default_enabled_lab_ids", lambda: frozenset({"lab.1_2", "lab.4_3"}))

    catalog = load_curriculum()
    db = Database("sqlite:///:memory:")
    try:
        apply_migrations(db)
        seed_baseline_rows(db, catalog.tracks, catalog.concept_graph, catalog=catalog)
        asmt_repo = AssessmentRepository(db)
        mastery_repo = MasteryRepository(db)
        lab_repo = LabRepository(db)
        user_id = "u_lab_gate_h4"
        t0 = datetime(2026, 12, 6, 10, 0, tzinfo=UTC)

        def _finish_lesson_beats(session_id: str) -> None:
            lesson = catalog.get_lesson(session_id)
            if lesson.beats:
                beat_ids = [b.beat_id for b in lesson.beats]
                visual_state: dict[str, object] = {}
            else:
                slug = session_id.removeprefix("session.")
                beat_ids = [f"beat.{slug}.rung_{r.rung}" for r in lesson.rungs]
                with db.transaction() as conn:
                    for r, bid in zip(lesson.rungs, beat_ids, strict=True):
                        conn.execute(
                            "INSERT INTO beats (beat_id, session_id, sort_order, concept_id, title, "
                            "paragraphs_json, widgets_json, check_json) VALUES (?, ?, ?, ?, ?, '[]', '[]', NULL) "
                            "ON CONFLICT (beat_id) DO NOTHING",
                            (bid, session_id, r.rung, r.concept_ids[0], r.title),
                        )
                visual_state = {"ladder": {"wrap_up_reached": True}}
            upsert_lesson_progress(
                db,
                LessonProgress(
                    user_id=user_id,
                    session_id=session_id,
                    current_beat_id=beat_ids[-1],
                    completed_beat_ids=beat_ids,
                    visual_state=visual_state,
                    updated_at=t0,
                ),
            )

        def _complete_lab(lab_id: str, class_number: int, brief_id: str) -> None:
            brief = DecisionBrief(
                brief_id=brief_id,
                user_id=user_id,
                lab_id=lab_id,
                class_number=class_number,  # type: ignore[arg-type]
                ticker="AAPL",
                peer_ticker="MSFT",
                verdict=LabVerdict(primary_call="Lend and own"),
                evidence_pills=[
                    EvidencePill(
                        label="Operating margin",
                        computed_path="/computed/operating_margin",
                        formatted_value="30%",
                    ),
                    EvidencePill(
                        label="Cash coverage",
                        computed_path="/computed/interest_coverage",
                        formatted_value="25x",
                    ),
                ],
                falsifier="Margin falling below 20% would overturn this view.",
                created_at=t0,
                updated_at=t0,
            )
            lab_repo.save_decision_brief(brief)
            lab_repo.record_lab_completion(user_id=user_id, lab_id=lab_id, brief_id=brief_id, completed_at=t0)

        # Part A: passing Class 1's final session keeps Class 2 blocked until lab.1_2 is completed.
        end_t1 = "session.1_06a_financial_ratios_illustrations"
        first_t2 = "session.2_00_preview"
        for s in catalog.sessions:
            if s.track_id == "track.1_accounting" and s.session_id != end_t1:
                record_session_completion(db, user_id=user_id, session_id=s.session_id, completion_kind="test_passed")
        _finish_lesson_beats(end_t1)
        for obj in catalog.get_objectives(end_t1):
            _replace_objective_pool(
                asmt_repo,
                obj.objective_id,
                [
                    _make_mc_item(
                        item_id=f"item.h4_t1_{obj.objective_id}_{i}",
                        objective_id=obj.objective_id,
                        concept_id=obj.concept_ids[0],
                    )
                    for i in range(3)
                ],
            )

        rt = AssessmentRuntime(
            catalog=catalog,
            repo=asmt_repo,
            mastery_repo=mastery_repo,
            rubric_grader=_AlwaysPassRubricGrader(),
            clock=lambda: t0,
        )
        attempt_t1 = rt.create_assessment(user_id=user_id, session_id=end_t1, resume_existing=False)
        for it in attempt_t1.items:
            rt.save_response(
                user_id=user_id,
                assessment_id=attempt_t1.assessment_id,
                item_id=it.item_id,
                answer={"selected_option_id": "opt_a"},
            )
        res_before_lab = rt.submit_assessment(user_id=user_id, assessment_id=attempt_t1.assessment_id)
        assert res_before_lab.passed is True
        assert res_before_lab.unlocked_session_ids == []
        assert res_before_lab.blocked_session_ids == [first_t2]
        assert res_before_lab.next_session_id is None

        _complete_lab("lab.1_2", 1, "brief.h4_lab_1_2")
        res_after_lab = rt.get_result(user_id=user_id, assessment_id=attempt_t1.assessment_id)
        assert res_after_lab.unlocked_session_ids == [first_t2]
        assert res_after_lab.blocked_session_ids == []
        assert res_after_lab.next_session_id == first_t2

        # Part B: AssessmentRuntime._check_assessment_eligibility blocks Class 5 first test until lab.4_3 is completed.
        end_t4 = "session.4_36_closing_thoughts"
        first_t5 = "session.5_01_intro_to_valuation"
        record_session_completion(db, user_id=user_id, session_id=end_t4, completion_kind="test_passed")
        _finish_lesson_beats(first_t5)
        for obj in catalog.get_objectives(first_t5):
            _replace_objective_pool(
                asmt_repo,
                obj.objective_id,
                [
                    _make_mc_item(
                        item_id=f"item.h4_t5_{obj.objective_id}_{i}",
                        objective_id=obj.objective_id,
                        concept_id=obj.concept_ids[0],
                    )
                    for i in range(3)
                ],
            )

        with pytest.raises(AssessmentLockedError) as exc_info:
            rt.create_assessment(user_id=user_id, session_id=first_t5, resume_existing=False)
        assert exc_info.value.error_code == "session_locked"
        assert "Lab 4.3" in exc_info.value.locked_reason

        _complete_lab("lab.4_3", 4, "brief.h4_lab_4_3")
        attempt_t5 = rt.create_assessment(user_id=user_id, session_id=first_t5, resume_existing=False)
        assert attempt_t5.session_id == first_t5
        assert len(attempt_t5.items) >= 1
    finally:
        db.close()


def test_remediation_and_review_handoffs_strip_rubric_point_fractions() -> None:
    """Learner-facing concept breakdowns and review handoffs must never expose rubric point fractions."""
    from assessment.remediation import evaluate_attempt_outcome
    from assessment.review_handoff import build_review_handoffs
    from core.domain import Assessment, ConceptBreakdown, ItemGrade, RemediationTarget

    catalog = load_curriculum()
    session_id = "session.1_02_income_statements"
    lesson = catalog.get_lesson(session_id)
    objectives = catalog.get_objectives(session_id)
    obj = objectives[0]
    cid = obj.concept_ids[0]
    concept_titles = {c.concept_id: c.name for c in catalog.concept_graph.all_concepts()}

    missed_grade = ItemGrade(
        item_id="item.interp_rubric_strip",
        objective_id=obj.objective_id,
        concept_ids=[cid],
        correct=False,
        justification="Did not meet rubric (0/3 pts): answer missed the financial mechanism in the excerpt.",
        criterion_scores=[],
        remediation=RemediationTarget(
            concept_id=cid,
            beat_id=None,
            reason="Did not meet rubric (0/3 pts): answer missed the financial mechanism in the excerpt.",
        ),
        role="current_lesson",
    )
    outcome = evaluate_attempt_outcome(
        lesson=lesson,
        objectives=[obj],
        grades=[missed_grade],
        concept_titles=concept_titles,
    )
    assert len(outcome.concept_breakdown) == 1
    summary = outcome.concept_breakdown[0].summary
    assert "(0/3 pts)" not in summary
    assert "0/3" not in summary
    assert "pts" not in summary.lower()
    assert "answer missed the financial mechanism in the excerpt" in summary

    # Even if a stored breakdown had legacy rubric points, build_review_handoffs strips them.
    fake_assessment = Assessment(
        assessment_id="asmt.strip_test",
        user_id="u_strip_test",
        session_id=session_id,
        created_at=datetime(2026, 12, 6, 10, 0, tzinfo=UTC),
        items=[_make_mc_item(item_id="item.interp_rubric_strip", objective_id=obj.objective_id, concept_id=cid)],
    )
    legacy_breakdown = [
        ConceptBreakdown(
            concept_id=cid,
            status="gap",
            summary="Review Cost of Goods Sold: Incomplete interpretation (1/3 points): tighten the missing detail.",
            remediation_beat_ids=[],
        )
    ]
    handoffs = build_review_handoffs(
        catalog=catalog,
        assessment=fake_assessment,
        grades=[missed_grade],
        breakdown=legacy_breakdown,
    )
    assert len(handoffs) == 1
    assert "1/3" not in handoffs[0].summary
    assert "points" not in handoffs[0].summary.lower()
    assert "tighten the missing detail" in handoffs[0].summary


def test_post_test_milestone_offers_lab1_1_after_1_04a_and_lab1_2_gate_after_1_06a() -> None:
    """Passing 1_04a exposes optional Lab 1.1 alongside 1_05; passing 1_06a exposes Lab 1.2 gate until completed."""
    from core.domain import DecisionBrief, EvidencePill, LabVerdict, LessonProgress
    from persistence.lab_repo import LabRepository
    from persistence.lessons import upsert_lesson_progress
    from persistence.progression import record_session_completion

    catalog = load_curriculum()
    db = Database("sqlite:///:memory:")
    try:
        apply_migrations(db)
        seed_baseline_rows(db, catalog.tracks, catalog.concept_graph, catalog=catalog)
        asmt_repo = AssessmentRepository(db)
        mastery_repo = MasteryRepository(db)
        lab_repo = LabRepository(db)
        user_id = "u_post_test_labs"
        t0 = datetime(2026, 12, 6, 10, 0, tzinfo=UTC)

        def _ready_lesson(session_id: str) -> None:
            lesson = catalog.get_lesson(session_id)
            slug = session_id.removeprefix("session.")
            beat_ids = [b.beat_id for b in lesson.beats] or [f"beat.{slug}.rung_{r.rung}" for r in lesson.rungs]
            if not lesson.beats:
                with db.transaction() as conn:
                    for r, bid in zip(lesson.rungs, beat_ids, strict=True):
                        conn.execute(
                            "INSERT INTO beats (beat_id, session_id, sort_order, concept_id, title, "
                            "paragraphs_json, widgets_json, check_json) VALUES (?, ?, ?, ?, ?, '[]', '[]', NULL) "
                            "ON CONFLICT (beat_id) DO NOTHING",
                            (bid, session_id, r.rung, r.concept_ids[0], r.title),
                        )
            upsert_lesson_progress(
                db,
                LessonProgress(
                    user_id=user_id,
                    session_id=session_id,
                    current_beat_id=beat_ids[-1],
                    completed_beat_ids=beat_ids,
                    visual_state={} if lesson.beats else {"ladder": {"wrap_up_reached": True}},
                    updated_at=t0,
                ),
            )
            for obj in catalog.get_objectives(session_id):
                _replace_objective_pool(
                    asmt_repo,
                    obj.objective_id,
                    [
                        _make_mc_item(
                            item_id=f"item.ptm_{obj.objective_id}_{i}",
                            objective_id=obj.objective_id,
                            concept_id=obj.concept_ids[0],
                        )
                        for i in range(3)
                    ],
                )

        rt = AssessmentRuntime(
            catalog=catalog,
            repo=asmt_repo,
            mastery_repo=mastery_repo,
            rubric_grader=_AlwaysPassRubricGrader(),
            clock=lambda: t0,
        )

        # Complete lessons prior to 1_04a.
        s_1_04a = "session.1_04a_cashflow_statements_illustrations"
        s_1_05 = "session.1_05_accounting_inconsistencies"
        for s in catalog.sessions:
            if s.track_id == "track.1_accounting" and s.session_id == s_1_04a:
                break
            record_session_completion(db, user_id=user_id, session_id=s.session_id, completion_kind="test_passed")
        _ready_lesson(s_1_04a)

        # Failing 1_04a does NOT offer Lab 1.1.
        fail_att = rt.create_assessment(user_id=user_id, session_id=s_1_04a, resume_existing=False)
        for it in fail_att.items:
            rt.save_response(
                user_id=user_id,
                assessment_id=fail_att.assessment_id,
                item_id=it.item_id,
                answer={"selected_option_id": "opt_b"},
            )
        fail_res = rt.submit_assessment(user_id=user_id, assessment_id=fail_att.assessment_id)
        assert fail_res.passed is False
        assert fail_res.next_lab_milestone is None

        # Passing 1_04a offers optional Lab 1.1 alongside Next: 1_05.
        pass_att = rt.create_assessment(user_id=user_id, session_id=s_1_04a, resume_existing=False)
        for it in pass_att.items:
            rt.save_response(
                user_id=user_id,
                assessment_id=pass_att.assessment_id,
                item_id=it.item_id,
                answer={"selected_option_id": "opt_a"},
            )
        pass_res = rt.submit_assessment(user_id=user_id, assessment_id=pass_att.assessment_id)
        assert pass_res.passed is True
        assert pass_res.next_session_id == s_1_05
        assert pass_res.next_lab_milestone is not None
        assert pass_res.next_lab_milestone.lab_id == "lab.1_1"
        assert pass_res.next_lab_milestone.title.startswith("Lab 1.1: Follow the Cash")
        assert pass_res.next_lab_milestone.is_class_gate is False
        assert pass_res.next_lab_milestone.unlocks_class_number is None
        assert pass_res.next_lab_milestone.href == "/learn/lab/lab.1_1"

        # Complete remaining Class 1 lessons through 1_06a.
        s_1_06a = "session.1_06a_financial_ratios_illustrations"
        for s in catalog.sessions:
            if s.track_id == "track.1_accounting" and s.session_id != s_1_06a:
                record_session_completion(db, user_id=user_id, session_id=s.session_id, completion_kind="test_passed")
        _ready_lesson(s_1_06a)

        att_1_06a = rt.create_assessment(user_id=user_id, session_id=s_1_06a, resume_existing=False)
        for it in att_1_06a.items:
            rt.save_response(
                user_id=user_id,
                assessment_id=att_1_06a.assessment_id,
                item_id=it.item_id,
                answer={"selected_option_id": "opt_a"},
            )
        res_1_06a = rt.submit_assessment(user_id=user_id, assessment_id=att_1_06a.assessment_id)
        assert res_1_06a.passed is True
        assert res_1_06a.next_session_id is None
        assert res_1_06a.next_lab_milestone is not None
        assert res_1_06a.next_lab_milestone.lab_id == "lab.1_2"
        assert res_1_06a.next_lab_milestone.title.startswith("Lab 1.2: First-Pass Stock Screen")
        assert res_1_06a.next_lab_milestone.is_class_gate is True
        assert res_1_06a.next_lab_milestone.unlocks_class_number == 2
        assert res_1_06a.next_lab_milestone.href == "/learn/lab/lab.1_2"

        # Completing Lab 1.2 unlocks Class 2 and clears the pending milestone CTA.
        brief = DecisionBrief(
            brief_id="brief.ptm_lab_1_2",
            user_id=user_id,
            lab_id="lab.1_2",
            class_number=1,
            ticker="COST",
            peer_ticker="XOM",
            verdict=LabVerdict(primary_call="Safe Cushion", secondary_call="Watchlist"),
            evidence_pills=[
                EvidencePill(label="ROIC", computed_path="/computed/roic", formatted_value="20%"),
                EvidencePill(label="Coverage", computed_path="/computed/cov", formatted_value="15x"),
            ],
            falsifier="If coverage drops below 3x I would revise my call.",
            created_at=t0,
            updated_at=t0,
        )
        lab_repo.save_decision_brief(brief)
        lab_repo.record_lab_completion(user_id=user_id, lab_id="lab.1_2", brief_id=brief.brief_id, completed_at=t0)
        res_after = rt.get_result(user_id=user_id, assessment_id=att_1_06a.assessment_id)
        assert res_after.next_session_id == "session.2_00_preview"
        assert res_after.next_lab_milestone is None
    finally:
        db.close()
