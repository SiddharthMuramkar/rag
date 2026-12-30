"""How well a learner knows each idea: what moves it up or down, how it fades, and what the progress page is told."""

from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, datetime, timedelta

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.app import create_app
from core.domain import Mastery, MasteryLevel, decay_window_days, max_review_stage
from core.loader import load_curriculum
from mastery.decay import FLOOR_CONFIDENCE, confidence_left, refresh_date
from mastery.refresh import ideas_to_refresh
from persistence.db import Database
from persistence.mastery_repo import MasteryRepository
from persistence.migrator import apply_migrations
from persistence.seed import seed_baseline_rows

T0 = datetime(2026, 8, 1, 9, 0, tzinfo=UTC)
BALANCE, INCOME, CASH = "concept.balance_sheet", "concept.income_statement", "concept.cash_flow_statement"


@pytest.fixture
def app() -> Iterator[FastAPI]:
    built = create_app(":memory:")
    yield built
    built.state.db.close()


def known(level: MasteryLevel, *, confidence: float = 0.95, stage: int = 0, due: datetime | None = None) -> Mastery:
    seen = None if level == "unseen" else T0
    return Mastery(
        user_id="learner", concept_id=BALANCE, level=level, confidence=confidence, last_seen=seen, decay_due_at=due,
        review_stage=stage,
    )  # fmt: skip


# --- When an idea is due -------------------------------------------------------------------------------------------


def test_each_time_an_idea_is_remembered_the_next_look_is_further_away() -> None:
    assert [decay_window_days("solid", stage) for stage in range(6)] == [21, 45, 90, 180, 180, 180]
    assert [decay_window_days("working", stage) for stage in range(3)] == [10, 21, 21]
    assert [decay_window_days("introduced", stage) for stage in range(2)] == [3, 3]
    assert [max_review_stage(level) for level in ("solid", "working", "introduced", "unseen")] == [3, 1, 0, 0]

    assert refresh_date(known("solid", stage=2)) == T0 + timedelta(days=90)
    assert refresh_date(known("solid", due=T0 + timedelta(days=5))) == T0 + timedelta(days=5)
    assert refresh_date(known("unseen")) is None


def test_an_idea_fades_after_its_date_but_never_below_its_floor() -> None:
    solid = known("solid")
    due = refresh_date(solid)
    assert due is not None

    left = [confidence_left(solid, now=due + timedelta(days=days)) for days in (-1, 0, 30, 120, 5000)]
    assert left[0] == 0.95
    assert left == sorted(left, reverse=True) and len(set(left)) == len(left)
    assert left[-1] == FLOOR_CONFIDENCE["solid"]
    assert confidence_left(known("unseen"), now=T0) == 0.0


# --- What moves it -------------------------------------------------------------------------------------------------


@pytest.fixture
def repo() -> Iterator[MasteryRepository]:
    catalog = load_curriculum()
    db = Database("sqlite:///:memory:")
    apply_migrations(db)
    seed_baseline_rows(db, catalog.tracks, catalog.concept_graph, catalog=catalog)
    yield MasteryRepository(db)
    db.close()


def test_a_lesson_can_never_make_an_idea_solid(repo: MasteryRepository) -> None:
    with pytest.raises(ValueError, match="solid"):
        repo.record_lesson_evidence(
            user_id="learner",
            concept_id=INCOME,
            kind="beat_check",
            target_level="solid",  # type: ignore[arg-type]
            source_id="beat.1_02_income_statements.rung_1",
            summary="Answered the step's question.",
        )
    assert repo.get_mastery("learner") == {}


def test_reading_about_an_idea_again_does_not_count_as_remembering_it() -> None:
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


def test_using_an_idea_again_spreads_out_the_next_looks(repo: MasteryRepository) -> None:
    def answer(at: datetime) -> Mastery:
        return repo.record_lesson_evidence(
            user_id="learner", concept_id=INCOME, kind="beat_check", target_level="working",
            source_id="beat.1_02_income_statements.rung_1", summary="Answered the step's question.", recorded_at=at,
        )  # fmt: skip

    first = answer(T0)
    assert (first.level, first.decay_due_at) == ("working", T0 + timedelta(days=10))

    t1 = T0 + timedelta(days=11)
    in_a_lab = repo.record_active_recall(
        user_id="learner", concept_id=INCOME, source_id="lab.1_1", summary="Used it in a practice.", recorded_at=t1
    )
    assert (in_a_lab.level, in_a_lab.decay_due_at) == ("working", t1 + timedelta(days=21))

    t2 = t1 + timedelta(days=22)
    again = answer(t2)
    assert (again.level, again.decay_due_at) == ("working", t2 + timedelta(days=21)), "no further than 21 days"


def test_a_short_test_makes_an_idea_solid_and_a_miss_takes_it_back(app: FastAPI) -> None:
    repo: MasteryRepository = app.state.mastery_repo
    test_id, attempt_id = _a_test_on_record(app)

    def tested(passed: bool, at: datetime) -> Mastery:
        return repo.record_assessment_evidence(
            user_id="learner", concept_id=BALANCE, passed=passed, attempt_id=attempt_id,
            item_id="item.1_02_income_statements_t1", source_id=test_id, summary="Answered a question.", recorded_at=at,
        )  # fmt: skip

    first = tested(True, T0)
    assert (first.level, first.decay_due_at) == ("solid", T0 + timedelta(days=21))
    t1 = T0 + timedelta(days=25)
    again = tested(True, t1)
    assert (again.level, again.decay_due_at) == ("solid", t1 + timedelta(days=45))
    t2 = t1 + timedelta(days=10)
    missed = tested(False, t2)
    assert (missed.level, missed.confidence, missed.review_stage, missed.decay_due_at) == (
        "solid",
        0.35,
        0,
        t2 + timedelta(days=3),
    )

    story = repo.list_evidence(user_id="learner", concept_id=BALANCE)
    assert [(e.from_level, e.to_level) for e in story] == [
        ("solid", "solid"),
        ("solid", "solid"),
        ("unseen", "solid"),
    ]
    assert {e.attempt_id for e in story} == {attempt_id}


def _a_test_on_record(app: FastAPI, user_id: str = "learner") -> tuple[str, str]:
    """The rows a test result points at."""
    test_id, attempt_id, at = "asmt.on_record", "att.on_record", T0.isoformat()
    with app.state.db.transaction() as conn:
        conn.execute("INSERT INTO users (user_id, created_at, updated_at) VALUES (?, ?, ?)", (user_id, at, at))
        conn.execute(
            "INSERT INTO assessments (assessment_id, user_id, session_id, items_json, frozen, created_at) "
            "VALUES (?, ?, 'session.1_02_income_statements', '[]', 1, ?)",
            (test_id, user_id, at),
        )
        conn.execute(
            "INSERT INTO attempts (attempt_id, assessment_id, user_id, session_id, status, started_at) "
            "VALUES (?, ?, ?, 'session.1_02_income_statements', 'submitted', ?)",
            (attempt_id, test_id, user_id, at),
        )
    return test_id, attempt_id


# --- What the progress page is told --------------------------------------------------------------------------------


def test_the_progress_page_hears_only_about_ideas_that_are_due_most_faded_first(app: FastAPI) -> None:
    repo: MasteryRepository = app.state.mastery_repo
    now = datetime.now(UTC)

    def met(concept_id: str, *, days_ago: int, user_id: str = "learner.a") -> None:
        repo.record_lesson_evidence(
            user_id=user_id, concept_id=concept_id, kind="beat_check", target_level="working", source_id="beat.x",
            summary="Answered the step's question.", recorded_at=now - timedelta(days=days_ago),
        )  # fmt: skip

    met(BALANCE, days_ago=12)
    met(INCOME, days_ago=60)
    met(CASH, days_ago=2)
    met(CASH, days_ago=90, user_id="learner.b")

    with TestClient(app) as client:
        answer = client.get("/api/mastery", headers={"x-learner-id": "learner.a"}).json()
        nobody = client.get("/api/mastery", headers={"x-learner-id": "learner.new"}).json()

    assert [idea["concept_id"] for idea in answer["due_for_refresh"]] == [INCOME, BALANCE]
    for idea in answer["due_for_refresh"]:
        concept = app.state.concept_graph.get(idea["concept_id"])
        assert (idea["name"], idea["introduced_in_session_id"]) == (concept.name, concept.introduced_in_session_id)
    assert nobody["due_for_refresh"] == []


def test_an_idea_the_course_no_longer_has_is_left_out(app: FastAPI) -> None:
    """A row about a renamed idea stays in the database. It just has no lesson to send anyone to."""
    at = T0.isoformat()
    with app.state.db.transaction() as conn:
        conn.execute("INSERT INTO users (user_id, created_at, updated_at) VALUES ('learner', ?, ?)", (at, at))
        conn.execute(
            "INSERT INTO concepts (concept_id, name, plain_definition, track_id, difficulty, abbreviations_json) "
            "VALUES ('concept.renamed_since', 'Old name', 'What it means.', 'track.1_accounting', 1, '[]')"
        )
        conn.execute(
            "INSERT INTO mastery (user_id, concept_id, level, confidence, last_seen, evidence_count) "
            "VALUES ('learner', 'concept.renamed_since', 'working', 0.75, ?, 1)",
            (at,),
        )
    assert ideas_to_refresh(app.state.catalog, app.state.mastery_repo, "learner").due_for_refresh == []


def test_active_recall_miss_never_demotes_solid_and_resets_schedule(app: FastAPI) -> None:
    repo: MasteryRepository = app.state.mastery_repo
    test_id, attempt_id = _a_test_on_record(app)
    solid = repo.record_assessment_evidence(
        user_id="learner",
        concept_id=BALANCE,
        passed=True,
        attempt_id=attempt_id,
        item_id="item.1_03_t1",
        source_id=test_id,
        summary="Passed balance sheet short test.",
        recorded_at=T0,
    )
    assert solid.level == "solid"

    t1 = T0 + timedelta(days=5)
    missed = repo.record_active_recall(
        user_id="learner",
        concept_id=BALANCE,
        source_id="formula_recall:formula.accounting_identity:trap",
        summary="Missed balance sheet equation trap.",
        passed=False,
        recorded_at=t1,
    )
    assert (missed.level, missed.confidence, missed.review_stage, missed.decay_due_at) == (
        "solid",
        0.35,
        0,
        t1 + timedelta(days=3),
    )


def test_mastery_endpoint_lazy_backfills_formulas_and_returns_enriched_answer_stripped_items(app: FastAPI) -> None:
    from persistence.formula_repo import FormulaRepository
    from persistence.progression import record_session_completion

    now = datetime.now(UTC)
    for sid in (
        "session.1_01_financial_statements_overview",
        "session.1_02_income_statements",
        "session.1_03_balance_sheets",
        "session.1_04_cashflow_statements",
        "session.1_06_financial_ratios",
    ):
        record_session_completion(
            app.state.db, user_id="u.backfill", session_id=sid, completion_kind="lesson_completed"
        )
    app.state.mastery_repo.record_lesson_evidence(
        user_id="u.backfill",
        concept_id=INCOME,
        kind="beat_check",
        target_level="working",
        source_id="beat.1_02",
        summary="Answered income statement check.",
        recorded_at=now - timedelta(days=30),
    )

    with TestClient(app) as client:
        first = client.get("/api/mastery", headers={"x-learner-id": "u.backfill"})
        second = client.get("/api/mastery", headers={"x-learner-id": "u.backfill"})
    assert first.status_code == 200 and second.status_code == 200
    body = first.json()

    states = FormulaRepository(app.state.db).list_states("u.backfill")
    assert len(states) >= 6
    due_now = [s for s in states if s.next_due_at <= now + timedelta(seconds=10)]
    staggered = [s for s in states if s.next_due_at > now + timedelta(days=1)]
    assert len(due_now) == 3 and len(staggered) == len(states) - 3
    assert len(FormulaRepository(app.state.db).list_states("u.backfill")) == len(states)

    due_items = body["due_for_refresh"]
    formula_items = [it for it in due_items if it["action_kind"] == "formula_recall"]
    step_items = [it for it in due_items if it["action_kind"] == "step_check"]
    assert len(formula_items) == 3
    assert all(it["formula_id"] and it["formula_symbol"] and it["due_stage"] for it in formula_items)
    assert step_items
    for it in step_items:
        if it["step_question"] is not None:
            for choice in it["step_question"]["choices"]:
                assert "correct" not in choice
                assert choice["text"] and choice["reply"]
