"""What a finished short test shows and remembers: two thirds, every question explained, and a lesson left as it was."""

from __future__ import annotations

import re
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest

from assessment.lesson_questions import new_lesson_test, picks_of
from assessment.lesson_result import LessonTestResults
from core.domain import Attempt, Response
from core.domain.steps import StepLesson
from core.lessons import LessonLibrary, load_lesson_library
from persistence.progression import record_session_completion
from tests._short_test_helpers import (
    FIRST,
    REAL_LESSONS,
    SECOND,
    THIRD,
    Learner,
    choice,
    label,
    lesson_of,
    written,
)

REPO_ROOT = Path(__file__).resolve().parents[1]
NOW = datetime(2026, 12, 22, 9, 0, tzinfo=UTC)


@pytest.fixture
def reader() -> Learner:
    """Somebody who has read the first three lessons."""
    learner = Learner()
    learner.read(*REAL_LESSONS)
    return learner


# --- Two thirds ---------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(("right", "passed"), [(5, True), (4, True), (3, False), (2, False), (0, False)])
@pytest.mark.parametrize("sid", [FIRST, THIRD])
def test_four_of_five_is_enough_in_every_lesson(reader: Learner, sid: str, right: int, passed: bool) -> None:
    result = reader.take(sid, right=right, missed=5 - right)
    assert (sum(q["correct"] for q in result["questions"]), result["passed"]) == (right, passed)


@pytest.mark.parametrize("right", [0, 5])
def test_the_result_never_opens_or_closes_a_lesson(right: int) -> None:
    learner = Learner()
    learner.read(FIRST)
    before = [(learner.card(sid)["unlocked"], learner.card(sid)["completed"]) for sid in REAL_LESSONS]
    result = learner.take(FIRST, right=right, missed=5 - right)
    after = [(learner.card(sid)["unlocked"], learner.card(sid)["completed"]) for sid in REAL_LESSONS]

    assert before == after == [(True, True), (True, False), (False, False)]
    assert result["next_session_id"] == SECOND
    assert learner.card(FIRST)["assessment_passed"] is (right == 5)


def test_passing_a_lesson_nobody_read_does_not_finish_it() -> None:
    skipper = Learner()
    skipper.open_every_lesson()
    assert skipper.take(FIRST, right=5)["passed"] is True
    assert skipper.card(FIRST)["completed"] is False
    assert skipper.rows("session_completions") == []


# --- Every question explained -------------------------------------------------------------------------------------


@pytest.mark.parametrize("sid", REAL_LESSONS)
def test_every_question_comes_back_with_both_replies_and_a_real_step(reader: Learner, sid: str) -> None:
    test = reader.start(sid)
    reader.answer(test, right=2, missed=2)
    result = reader.hand_in(test)
    shipped = (REPO_ROOT / "web" / "src" / "generated" / "lessons" / "index.ts").read_text(encoding="utf-8")

    assert [q["prompt"] for q in result["questions"]] == [item["prompt"] for item in test["items"]]
    for n, shown in enumerate(result["questions"]):
        question = written(sid, shown["prompt"])
        right = next(c for c in question.choices if c.correct)
        assert label(shown, shown["right_option_id"]) == right.text
        assert (shown["reply_to_right"], shown["his_own"]) == (right.reply, question.his_own)
        if n < 4:
            picked = choice(question, label(shown, shown["picked_option_id"]))
            assert (shown["correct"], shown["reply_to_pick"]) == (picked.correct, picked.reply)
            assert picked.correct is (n < 2)
        else:
            assert (shown["correct"], shown["picked_option_id"], shown["reply_to_pick"]) == (False, None, None)

        # The way back: /learn/<session>?step=<step> has to be a step that exists, in a lesson the website ships.
        assert (shown["session_id"], shown["step"]) == (sid, question.step)
        taught = load_lesson_library().step(shown["session_id"], shown["step"])
        assert (shown["step_title"], shown["step_goal"]) == (taught.title, taught.goal)
        assert re.search(rf'"{re.escape(sid.removeprefix("session."))}"', shipped)


def test_a_test_handed_in_empty_is_explained_and_never_held_against_anyone(reader: Learner) -> None:
    evidence = reader.rows("mastery_evidence")
    result = reader.take(SECOND)
    assert [q["picked_option_id"] for q in result["questions"]] == [None] * 5
    assert all(q["reply_to_right"] for q in result["questions"])
    assert result["passed"] is False
    assert reader.rows("mastery_evidence") == evidence
    assert reader.rows("misconception_ledger") == []


# --- What it remembers --------------------------------------------------------------------------------------------


def _levels(learner: Learner) -> dict[str, str]:
    return {row["concept_id"]: row["level"] for row in learner.rows("mastery", "concept_id, level")}


def test_passing_makes_the_ideas_solid_and_only_passing_does(reader: Learner) -> None:
    ideas = {step.concept_ids[0] for step in lesson_of(THIRD).steps}
    assert "solid" not in _levels(reader).values()

    before = _levels(reader)
    reader.take(THIRD, right=3)  # three right, two left blank: nothing to hold against anyone, and not a pass
    assert _levels(reader) == before

    reader.take(THIRD, right=5)
    assert {_levels(reader)[idea] for idea in ideas} == {"solid"}


def test_a_mistaken_answer_tells_the_tutor_what_the_learner_was_thinking(reader: Learner) -> None:
    test = reader.start(FIRST)
    reader.answer(test, right=4, missed=1)
    missed = next(q for q in reader.hand_in(test)["questions"] if not q["correct"])

    noted = reader.rows("misconception_ledger", "concept_id, source_id, summary, state")
    assert noted == [
        {
            "concept_id": lesson_of(FIRST).steps[missed["step"] - 1].concept_ids[0],
            "source_id": missed["item_id"],
            "summary": missed["reply_to_pick"],
            "state": "active",
        }
    ]

    reader.take(FIRST, right=5)
    assert [row["state"] for row in reader.rows("misconception_ledger", "source_id, state")] == ["resolved"]


def test_a_failed_write_leaves_the_test_open_and_nothing_half_recorded(
    reader: Learner, monkeypatch: pytest.MonkeyPatch
) -> None:
    test = reader.start(SECOND)
    reader.answer(test, right=3, missed=2)
    evidence = reader.rows("mastery_evidence")
    url = f"/api/assessment/{test['assessment_id']}"

    def _fail(*_: Any, **__: Any) -> None:
        raise RuntimeError("the database went away")

    results = reader.app.state.assessment_runtime._lesson_results
    with monkeypatch.context() as broken:
        broken.setattr(results._misconceptions, "record_misconception", _fail)
        assert reader.http.post(f"{url}/submit").status_code == 500

    assert reader.http.get(url).json()["status"] == "in_progress"
    assert (reader.rows("mastery_evidence"), reader.rows("misconception_ledger")) == (evidence, [])
    assert sum(q["correct"] for q in reader.hand_in(test)["questions"]) == 3


# --- Where to go next ---------------------------------------------------------------------------------------------


def _as_lesson(session_id: str) -> StepLesson:
    """Lessons with a lab after them aren't written yet, so borrow the first lesson's text for one."""
    return lesson_of(FIRST).model_copy(update={"session_id": session_id})


@pytest.mark.parametrize(
    ("sid", "lab"),
    [
        ("session.1_04a_cashflow_statements_illustrations", "lab.1_1"),
        ("session.1_06a_financial_ratios_illustrations", "lab.1_2"),
    ],
)
def test_the_practice_after_a_lesson_is_offered_from_its_test(sid: str, lab: str) -> None:
    learner = Learner()
    state = learner.app.state
    results = LessonTestResults(
        catalog=state.catalog,
        lessons=LessonLibrary({sid: _as_lesson(sid)}),
        repo=state.assessment_repo,
        mastery_repo=state.mastery_repo,
    )
    learner.open_every_lesson()
    test = new_lesson_test(_as_lesson(sid), user_id=learner.name, now=NOW)
    attempt = Attempt(
        attempt_id="att.lab",
        assessment_id=test.assessment_id,
        user_id=learner.name,
        session_id=sid,
        status="submitted",
        started_at=NOW,
        submitted_at=NOW,
        passed=False,
    )

    assert results.view(test, attempt).next_lab_milestone is None  # it opens with the finished lesson
    record_session_completion(state.db, user_id=learner.name, session_id=sid, completion_kind="lesson_completed")
    offered = results.view(test, attempt).next_lab_milestone
    assert offered is not None
    assert (offered.lab_id, offered.href) == (lab, f"/learn/lab/{lab}")


def test_the_next_lesson_is_only_offered_once_it_has_been_written(reader: Learner) -> None:
    order = [session.session_id for session in reader.app.state.catalog.sessions]
    for sid in REAL_LESSONS:
        following = order[order.index(sid) + 1]
        assert reader.take(sid)["next_session_id"] == (following if following in load_lesson_library() else None)


def test_an_answer_to_a_question_that_is_not_in_the_test_is_ignored() -> None:
    """Nothing can save one through the API. If a row like that ever exists, it must not break the result."""
    test = new_lesson_test(lesson_of(FIRST), user_id="learner.x", now=NOW)

    def _saved(item_id: str, answer: dict[str, Any]) -> Response:
        return Response(response_id="resp.one", attempt_id="att.one", item_id=item_id, answer=answer, answered_at=NOW)

    first = test.items[0].item_id
    rows = [
        _saved("item.elsewhere_t1", {"selected_option_id": "opt_1"}),
        _saved(first, {"selected_option_id": "opt_2"}),
        _saved(first, {"selected_option_id": "opt_77"}),
        _saved(first, {"text": "old kind of answer"}),
    ]
    assert picks_of(test.items, rows) == {first: "opt_2"}
