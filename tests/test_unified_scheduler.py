"""Unified 5-tier recall scheduler, VisitMemory helpers, and single-lesson explicit recall check tests."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from classroom.evidence import record_evidence
from classroom.models import ProgressUpdate
from classroom.progress import merge_progress, right_choice
from classroom.visit_memory import auto_add_lesson_formulas, auto_add_step_formulas, load_visit_memory
from classroom.warmup import pick_warmup
from core.domain import FormulaRecallState, Mastery, MisconceptionEntry
from core.lessons import load_lesson_library
from core.loader import load_curriculum
from core.progression import ordered_catalog_sessions
from mastery.refresh import ideas_to_refresh
from mastery.scheduler import rank_refresh_items
from persistence.classroom import ClassroomRepository, SavedProgress, StepRecord
from persistence.db import Database
from persistence.formula_repo import FormulaRepository
from persistence.mastery_repo import MasteryRepository
from persistence.migrator import apply_migrations
from persistence.misconception_repo import MisconceptionRepository
from persistence.seed import seed_baseline_rows

T0 = datetime(2026, 11, 10, 12, 0, tzinfo=UTC)


def test_unified_scheduler_ranks_tier0_misconception_then_tier1_formula_then_tier2_mastery() -> None:
    concepts = frozenset({"concept.accounting_identity", "concept.income_statement", "concept.wacc"})
    mastery = {
        "concept.accounting_identity": Mastery(
            user_id="u1",
            concept_id="concept.accounting_identity",
            level="working",
            confidence=0.8,
            last_seen=T0 - timedelta(days=40),
            decay_due_at=T0 - timedelta(days=25),
            evidence_count=2,
            review_stage=0,
        ),
        "concept.income_statement": Mastery(
            user_id="u1",
            concept_id="concept.income_statement",
            level="working",
            confidence=0.8,
            last_seen=T0 - timedelta(days=15),
            decay_due_at=T0 - timedelta(days=2),
            evidence_count=1,
            review_stage=0,
        ),
    }
    formulas = [
        FormulaRecallState(
            user_id="u1",
            formula_id="formula.wacc",
            concept_id="concept.wacc",
            session_id="session.4_13_hurdle_rates_weights_and_wacc",
            unlocked_at=T0 - timedelta(days=10),
            next_due_at=T0 - timedelta(days=1),
        )
    ]
    misc = {
        "concept.income_statement": MisconceptionEntry(
            misconception_id="misc.01",
            user_id="u1",
            concept_id="concept.income_statement",
            source_kind="lesson_check",
            source_id="beat.1_02",
            summary="Confused cash receipt with accrual revenue.",
            state="active",
            created_at=T0 - timedelta(hours=3),
            updated_at=T0 - timedelta(hours=3),
        )
    }

    ranked = rank_refresh_items(
        known_concepts=concepts,
        mastery=mastery,
        formulas=formulas,
        active_misconceptions=misc,
        now=T0,
    )
    assert [c.concept_id for c in ranked] == [
        "concept.income_statement",  # Tier 0: active misconception
        "concept.wacc",  # Tier 1: overdue formula
        "concept.accounting_identity",  # Tier 2: overdue mastery
    ]
    assert [c.tier for c in ranked] == [0, 1, 2]


def test_pick_warmup_follows_all_five_unified_tiers() -> None:
    catalog = load_curriculum()
    lessons = load_lesson_library()
    order = [s.session_id for s in ordered_catalog_sessions(catalog)]
    s0, s1, s2, s3 = order[0], order[1], order[2], order[3]  # 1_00, 1_01, 1_02, 1_02a
    l0, l1, l2 = lessons.get(s0), lessons.get(s1), lessons.get(s2)

    completed = {s0: T0 - timedelta(days=20), s1: T0 - timedelta(days=10), s2: T0 - timedelta(days=5)}
    progress = {
        s0: SavedProgress(
            session_id=s0,
            step=3,
            answers={"1": StepRecord(picks=[right_choice(l0.steps[0])], seen_at=T0 - timedelta(days=20), shaky=False)},
            updated_at=T0 - timedelta(days=20),
        ),
        s1: SavedProgress(
            session_id=s1,
            step=3,
            answers={"1": StepRecord(picks=[right_choice(l1.steps[0])], seen_at=T0 - timedelta(days=10), shaky=True)},
            updated_at=T0 - timedelta(days=10),
        ),
        s2: SavedProgress(
            session_id=s2,
            step=3,
            answers={"2": StepRecord(picks=[right_choice(l2.steps[1])], seen_at=T0 - timedelta(days=5), shaky=False)},
            updated_at=T0 - timedelta(days=5),
        ),
    }

    # Tier 4 fallback: longest unseen when nothing shaky/due
    calm_progress = {
        s0: progress[s0],
        s1: SavedProgress(
            session_id=s1,
            step=3,
            answers={"1": StepRecord(picks=[right_choice(l1.steps[0])], seen_at=T0 - timedelta(days=10), shaky=False)},
            updated_at=T0 - timedelta(days=10),
        ),
        s2: progress[s2],
    }
    t4 = pick_warmup(s3, lesson_order=order, lessons=lessons, progress=calm_progress, completed=completed, now=T0)
    assert t4 is not None and t4.session_id == s0

    # Tier 3: shaky earlier step beats calm older step
    t3 = pick_warmup(s3, lesson_order=order, lessons=lessons, progress=progress, completed=completed, now=T0)
    assert t3 is not None and (t3.session_id, t3.step) == (s1, 1)

    # Tier 2: overdue mastery concept on s2 beats shaky s1
    s2_cid = l2.steps[1].concept_ids[0]
    mastery = {
        s2_cid: Mastery(
            user_id="u1",
            concept_id=s2_cid,
            level="working",
            confidence=0.7,
            last_seen=T0 - timedelta(days=20),
            decay_due_at=T0 - timedelta(days=5),
            evidence_count=1,
        )
    }
    t2 = pick_warmup(
        s3, lesson_order=order, lessons=lessons, progress=progress, completed=completed, mastery=mastery, now=T0
    )
    assert t2 is not None and (t2.session_id, t2.step) == (s2, 2)

    # Tier 1: overdue formula beats overdue mastery
    f_step = next(st for st in l1.steps if st.formula is not None)
    assert f_step.formula is not None
    formulas = [
        FormulaRecallState(
            user_id="u1",
            formula_id=f_step.formula.id,
            concept_id=f_step.formula.concept_id,
            session_id=s1,
            unlocked_at=T0 - timedelta(days=10),
            next_due_at=T0 - timedelta(days=1),
        )
    ]
    t1 = pick_warmup(
        s3,
        lesson_order=order,
        lessons=lessons,
        progress=progress,
        completed=completed,
        mastery=mastery,
        formulas=formulas,
        now=T0,
    )
    assert t1 is not None and (t1.session_id, t1.step) == (s1, f_step.step)

    # Tier 0: active misconception beats overdue formula
    s0_cid = l0.steps[0].concept_ids[0]
    misc = {
        s0_cid: MisconceptionEntry(
            misconception_id="misc.t0",
            user_id="u1",
            concept_id=s0_cid,
            source_kind="lesson_check",
            source_id="beat.1_00",
            summary="Active mix-up on step 1.",
            state="active",
            created_at=T0 - timedelta(hours=1),
            updated_at=T0 - timedelta(hours=1),
        )
    }
    t0_pick = pick_warmup(
        s3,
        lesson_order=order,
        lessons=lessons,
        progress=progress,
        completed=completed,
        mastery=mastery,
        formulas=formulas,
        active_misconceptions=misc,
        now=T0,
    )
    assert t0_pick is not None and (t0_pick.session_id, t0_pick.step) == (s0, 1)


def test_visit_memory_auto_adds_formulas_and_single_lesson_recall_clears_worth_another_look() -> None:
    catalog = load_curriculum()
    lessons = load_lesson_library()
    db = Database("sqlite:///:memory:")
    try:
        apply_migrations(db)
        seed_baseline_rows(db, catalog.tracks, catalog.concept_graph, catalog=catalog)
        store = ClassroomRepository(db)
        mastery_repo = MasteryRepository(db)
        formula_repo = FormulaRepository(db)
        misc_repo = MisconceptionRepository(db)
        lesson = lessons.get("session.1_02_income_statements")
        step1 = lesson.steps[0]
        right_idx = right_choice(step1)
        wrong_idx = next(i for i in range(len(step1.question.choices)) if i != right_idx)
        cid = step1.concept_ids[0]

        # 1. Initial answer (`old is None`): records newly_right (not recalled_right) & auto-adds step formula on visit
        with store.visit("u.single", lesson.session_id, writing_at=T0) as visit:
            merged0 = merge_progress(lesson, None, ProgressUpdate(step=2, answers={"1": right_idx}), now=T0)
            assert [s.step for s in merged0.newly_right] == [1]
            assert merged0.recalled_right == [] and merged0.recalled_wrong == []
            record_evidence(mastery_repo, catalog.concept_graph, visit, lesson, merged0, misconceptions=misc_repo)
            added_step = auto_add_step_formulas(visit, lesson, [lesson.steps[1]], now=T0, formula_repo=formula_repo)
            assert added_step == 1
            # ON CONFLICT DO NOTHING on repeat + lesson-wide finish adds remaining formulas
            assert auto_add_step_formulas(visit, lesson, [lesson.steps[1]], now=T0, formula_repo=formula_repo) == 0
            added_rest = auto_add_lesson_formulas(visit, lesson, now=T0, formula_repo=formula_repo)
            assert added_rest == sum(1 for s in lesson.steps if s.formula is not None) - 1
            mem = load_visit_memory(visit, formula_repo=formula_repo, misconception_repo=misc_repo)
            assert cid in mem.mastery and len(mem.formulas) == sum(1 for s in lesson.steps if s.formula is not None)

        # 2. Single-lesson Worth Another Look inline check (no `step`, no `positions` -> is_lone_answer=True, old != None)
        # First, miss on inline check -> emits recalled_wrong, logs active misconception
        t1 = T0 + timedelta(days=12)
        with store.visit("u.single", lesson.session_id, writing_at=t1) as visit:
            merged_miss = merge_progress(lesson, merged0.progress, ProgressUpdate(answers={"1": wrong_idx}), now=t1)
            assert [s.step for s in merged_miss.recalled_wrong] == [1]
            assert merged_miss.recalled_right == []
            record_evidence(mastery_repo, catalog.concept_graph, visit, lesson, merged_miss, misconceptions=misc_repo)
            mem_after_miss = load_visit_memory(visit)
            assert cid in mem_after_miss.active_misconceptions

        # Worth Another Look immediately shows the active misconception item at top
        refresh_before = ideas_to_refresh(
            catalog,
            mastery_repo,
            "u.single",
            now=t1,
            lessons=lessons,
            formula_repo=formula_repo,
            misconception_repo=misc_repo,
        )
        assert refresh_before.due_for_refresh[0].concept_id == cid
        assert refresh_before.due_for_refresh[0].has_active_misconception is True

        # Now pass inline check on the same single lesson (elsewhere=None!) -> emits recalled_right, clears misconception
        t2 = t1 + timedelta(minutes=2)
        with store.visit("u.single", lesson.session_id, writing_at=t2) as visit:
            merged_pass = merge_progress(lesson, merged_miss.progress, ProgressUpdate(answers={"1": right_idx}), now=t2)
            assert [s.step for s in merged_pass.recalled_right] == [1]
            record_evidence(mastery_repo, catalog.concept_graph, visit, lesson, merged_pass, misconceptions=misc_repo)

        assert misc_repo.list_misconceptions(user_id="u.single", states=("active",), concept_ids=(cid,)) == []
        refresh_after = ideas_to_refresh(
            catalog,
            mastery_repo,
            "u.single",
            now=t2,
            lessons=lessons,
            formula_repo=formula_repo,
            misconception_repo=misc_repo,
        )
        assert cid not in {it.concept_id for it in refresh_after.due_for_refresh}
    finally:
        db.close()
