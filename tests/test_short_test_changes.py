"""Tests across the rewrite: a lesson has a test when its file has one, and nothing saved before can break a page."""

from __future__ import annotations

import json
from typing import Any

import pytest

from core.lessons import LessonLibrary, load_lesson_library, with_own_test
from core.loader import load_curriculum
from persistence.seed import ensure_user
from tests._short_test_helpers import FIRST, REAL_LESSONS, THIRD, Learner, lesson_of

SORTING_QUESTION = {
    "item_id": "item.1_02_income_statements_cls01",
    "item_type": "classification",
    "objective_id": "obj.1_02_income_statements",
    "concept_ids": ["concept.income_statement"],
    "prompt": "Sort these lines.",
    "prompt_items": ["Net revenue"],
    "categories": ["Income Statement", "Balance Sheet"],
    "expected_mapping": {"Net revenue": "Income Statement"},
    "explanations": {},
    "remediation_concept_id": "concept.income_statement",
}
OLD_CHOICE_QUESTION = {
    "item_id": "item.1_02_income_statements_q01",
    "item_type": "multiple_choice",
    "objective_id": "obj.1_02_income_statements",
    "concept_ids": ["concept.income_statement"],
    "prompt": "How much is revenue?",
    "options": [{"option_id": "opt_a", "label": "$50 million"}, {"option_id": "opt_b", "label": "$75 million"}],
    "correct_option_id": "opt_a",
    "distractors": [
        {"option_id": "opt_b", "label": "$75 million", "remediation_concept_id": "concept.income_statement"}
    ],
}


@pytest.fixture
def reader() -> Learner:
    learner = Learner()
    learner.read(*REAL_LESSONS)
    return learner


def _save_old_test(learner: Learner, question: dict[str, Any], *, status: str, sid: str = THIRD) -> str:
    """A test as the tables held it before the lessons were rewritten."""
    assessment_id = f"asmt.old_{learner.name.removeprefix('learner.')}_{status}"
    when, handed_in = "2026-11-02T10:00:00+00:00", status == "submitted"
    with learner.app.state.db.transaction() as conn:
        conn.execute(
            "INSERT INTO assessments (assessment_id, user_id, session_id, items_json, created_at) VALUES (?, ?, ?, ?, ?)",
            (assessment_id, learner.name, sid, json.dumps([question]), when),
        )
        conn.execute(
            "INSERT INTO attempts (attempt_id, assessment_id, user_id, session_id, status, started_at, submitted_at, "
            "passed) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (
                assessment_id.replace("asmt.", "att."),
                assessment_id,
                learner.name,
                sid,
                status,
                when,
                when if handed_in else None,
                1 if handed_in else None,
            ),
        )
    return assessment_id


@pytest.mark.parametrize("status", ["in_progress", "submitted", "discarded"])
@pytest.mark.parametrize("question", [SORTING_QUESTION, OLD_CHOICE_QUESTION], ids=["unreadable", "readable"])
def test_an_old_saved_test_never_breaks_a_page_and_offers_a_fresh_start(
    reader: Learner, question: dict[str, Any], status: str
) -> None:
    old = _save_old_test(reader, question, status=status)
    url = f"/api/assessment/{old}"
    answer = {"item_id": question["item_id"], "answer": {"selected_option_id": "opt_a"}}
    for reply in (
        reader.http.get(url),
        reader.http.get(f"{url}/result"),
        reader.http.post(f"{url}/save", json=answer),
        reader.http.post(f"{url}/submit"),
    ):
        assert reply.status_code == 410
        detail = reply.json()["detail"]
        assert (detail["error"], detail["session_id"]) == ("test_replaced", THIRD)
        assert detail["session_title"] and detail["message"]

    # The lesson list still opens, and still knows how the old test went.
    card = reader.card(THIRD)
    assert card["assessment_passed"] is (True if status == "submitted" else None)
    assert card["in_progress_assessment_id"] == (old if status == "in_progress" else None)

    fresh = reader.start(THIRD)
    assert (fresh["assessment_id"] != old, len(fresh["items"])) == (True, 5)
    assert reader.card(THIRD)["in_progress_assessment_id"] == fresh["assessment_id"]
    assert reader.http.get(url).status_code == 410


def test_somebody_elses_old_test_does_not_exist_either(reader: Learner) -> None:
    old = _save_old_test(reader, SORTING_QUESTION, status="in_progress")
    assert Learner().http.get(f"/api/assessment/{old}").status_code == 404


def test_somebody_who_took_the_old_test_can_take_the_new_one_without_reading_again() -> None:
    """They read the lesson before it was rewritten, and that still counts."""
    returning = Learner()
    ensure_user(returning.app.state.db, returning.name)
    _save_old_test(returning, SORTING_QUESTION, status="submitted", sid=FIRST)
    assert returning.start(FIRST)["status"] == "in_progress"


def test_a_page_from_before_the_rebuild_gets_the_same_calm_answer(reader: Learner) -> None:
    """It sends more with an answer than the new page does. That must not turn into a complaint about the format."""
    old = _save_old_test(reader, SORTING_QUESTION, status="in_progress")
    body = {"item_id": SORTING_QUESTION["item_id"], "answer": {"mapping": {}}, "work_shown": "2 + 2"}
    reply = reader.http.post(f"/api/assessment/{old}/save", json=body)
    assert (reply.status_code, reply.json()["detail"]["error"]) == (410, "test_replaced")


# --- A lesson has a test when its file has one ---------------------------------------------------------------------


def test_the_lesson_file_alone_says_whether_there_is_a_test(reader: Learner) -> None:
    catalog, library = load_curriculum(), load_lesson_library()
    assert len(library) >= 3
    for sid, lesson in library.lessons.items():
        assert catalog.get_session(sid).has_test is bool(lesson.test)
    for sid in REAL_LESSONS:
        assert reader.http.get(f"/api/classroom/{sid}").json()["has_test"] is True


def test_what_the_old_bookkeeping_says_makes_no_difference() -> None:
    session = load_curriculum().get_session(FIRST)
    without = LessonLibrary({FIRST: lesson_of(FIRST).model_copy(update={"test": []})})
    for said in (True, False):
        stale = session.model_copy(update={"has_test": said})
        assert with_own_test(stale, load_lesson_library()).has_test is True
        assert with_own_test(stale, without).has_test is False
        assert with_own_test(stale, LessonLibrary()).has_test is False


def test_a_lesson_without_questions_says_so_calmly(reader: Learner, monkeypatch: pytest.MonkeyPatch) -> None:
    catalog = reader.app.state.catalog
    untested = catalog.get_session(FIRST).model_copy(update={"has_test": False})
    monkeypatch.setattr(type(catalog), "get_session", lambda _self, _sid: untested)
    assert reader.http.post("/api/assessment/create", json={"session_id": FIRST}).status_code == 422


def test_a_broken_lesson_file_costs_one_lesson_not_the_course(tmp_path: Any, caplog: pytest.LogCaptureFixture) -> None:
    good = lesson_of(FIRST).model_dump_json()
    (tmp_path / "1_00_preview.json").write_text(good, encoding="utf-8")
    (tmp_path / "1_01_broken.json").write_text('{"session_id": "session.1_01_broken"', encoding="utf-8")
    assert set(load_lesson_library(tmp_path).lessons) == {FIRST}
    assert "LESSON_UNREADABLE: 1_01_broken.json" in caplog.text
