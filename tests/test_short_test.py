"""Taking a short test: which questions, in what order, what the page is told, and what happens with two tabs."""

from __future__ import annotations

import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

import pytest

from api.app import create_app
from core.lessons import load_lesson_library
from tests._short_test_helpers import FIRST, REAL_LESSONS, SECOND, THIRD, Learner, lesson_of, option, written

REPO_ROOT = Path(__file__).resolve().parents[1]
SHOWN_BEFORE_HANDING_IN = {"item_id", "prompt", "options", "his_own"}


@pytest.fixture
def learner() -> Learner:
    return Learner()


@pytest.fixture
def reader(learner: Learner) -> Learner:
    """Somebody who has read the first three lessons."""
    learner.read(*REAL_LESSONS)
    return learner


# --- The questions -------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("sid", REAL_LESSONS)
def test_a_test_is_the_questions_in_the_lesson_file_and_nothing_else(reader: Learner, sid: str) -> None:
    test, authored = reader.start(sid), lesson_of(sid).test

    assert sorted(item["prompt"] for item in test["items"]) == sorted(q.prompt for q in authored)
    for item in test["items"]:
        question = written(sid, item["prompt"])
        number = authored.index(question) + 1
        assert item["item_id"] == f"item.{sid.removeprefix('session.')}_t{number}"
        assert sorted(o["label"] for o in item["options"]) == sorted(c.text for c in question.choices)
        assert item["his_own"] is question.his_own


def test_the_professors_own_question_is_marked_as_his(reader: Learner) -> None:
    his = [item["prompt"] for item in reader.start(THIRD)["items"] if item["his_own"]]
    assert his == [q.prompt for q in lesson_of(THIRD).test if q.his_own] and len(his) == 1


# --- Nothing leaks -------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("sid", REAL_LESSONS)
def test_nothing_says_which_answer_is_right_before_the_test_is_handed_in(reader: Learner, sid: str) -> None:
    test = reader.start(sid)
    saved = [reader.save(test, item, item["options"][0]["option_id"]) for item in test["items"]]
    opened = reader.http.get(f"/api/assessment/{test['assessment_id']}")
    told = json.dumps([test, opened.json(), *(reply.json() for reply in saved)], ensure_ascii=False)

    for question in lesson_of(sid).test:
        for reply in (json.dumps(c.reply, ensure_ascii=False)[1:-1] for c in question.choices):
            assert reply not in told
    for item in opened.json()["items"]:
        assert set(item) == SHOWN_BEFORE_HANDING_IN  # a new field is a decision to make here first
        assert all(set(o) == {"option_id", "label"} for o in item["options"])
        # Answers are named by where they appear, so the name of one never gives anything away.
        assert [o["option_id"] for o in item["options"]] == [f"opt_{n + 1}" for n in range(len(item["options"]))]
    assert reader.http.get(f"/api/assessment/{test['assessment_id']}/result").status_code == 409


def test_the_website_never_ships_the_questions() -> None:
    """The browser can read everything under web/src, so a lesson's test must not be there."""
    shipped = [path for path in (REPO_ROOT / "web" / "src" / "generated").rglob("*.json")]
    assert shipped
    everything = "\n".join(path.read_text(encoding="utf-8") for path in shipped)
    for lesson in load_lesson_library().lessons.values():
        for question in lesson.test:
            for text in (question.prompt, *(c.reply for c in question.choices)):
                assert json.dumps(text, ensure_ascii=False)[1:-1] not in everything
                assert json.dumps(text)[1:-1] not in everything


# --- The order ----------------------------------------------------------------------------------------------------


def test_the_order_stays_put_within_a_test(reader: Learner) -> None:
    test = reader.start(FIRST)
    reader.answer(test, right=2)

    assert reader.http.get(f"/api/assessment/{test['assessment_id']}").json()["items"] == test["items"]
    again = reader.start(FIRST)
    assert (again["assessment_id"], again["items"]) == (test["assessment_id"], test["items"])
    assert set(again["draft_answers"]) == {item["item_id"] for item in test["items"][:2]}

    result = reader.hand_in(test)
    assert [q["item_id"] for q in result["questions"]] == [item["item_id"] for item in test["items"]]
    assert [q["answers"] for q in result["questions"]] == [item["options"] for item in test["items"]]


def test_taking_it_again_asks_the_same_questions_in_a_new_order(reader: Learner) -> None:
    orders: list[list[str]] = []
    answer_orders: set[str] = set()
    for _ in range(8):
        test = reader.start(FIRST)
        orders.append([item["item_id"] for item in test["items"]])
        answer_orders.add(json.dumps([[o["label"] for o in i["options"]] for i in sorted(test["items"], key=str)]))
        reader.hand_in(test)

    assert len({frozenset(order) for order in orders}) == 1
    assert all(before != after for before, after in zip(orders, orders[1:], strict=False))
    assert len(answer_orders) > 1


# --- Saving, and two tabs -----------------------------------------------------------------------------------------


def test_an_answer_is_saved_the_moment_it_is_picked_and_the_last_one_counts(reader: Learner) -> None:
    test = reader.start(FIRST)
    item = test["items"][0]
    mistaken, right = option(test, item, correct=False), option(test, item, correct=True)

    assert reader.save(test, item, mistaken).status_code == 200
    assert reader.save(test, item, right).status_code == 200  # changed their mind, perhaps in another tab

    drafts = reader.http.get(f"/api/assessment/{test['assessment_id']}").json()["draft_answers"]
    assert drafts[item["item_id"]]["answer"] == {"selected_option_id": right}
    assert reader.hand_in(test)["questions"][0]["picked_option_id"] == right


@pytest.mark.parametrize(
    "answer", [{}, {"selected_option_id": "opt_9"}, {"selected_option_id": ["opt_1"]}, {"text": "?"}]
)
def test_an_answer_that_was_never_offered_is_refused(reader: Learner, answer: dict[str, Any]) -> None:
    test = reader.start(FIRST)
    body = {"item_id": test["items"][0]["item_id"], "answer": answer}
    assert reader.http.post(f"/api/assessment/{test['assessment_id']}/save", json=body).status_code == 404
    assert reader.http.get(f"/api/assessment/{test['assessment_id']}").json()["draft_answers"] == {}


def test_handing_in_twice_gives_the_same_result_and_records_it_once(reader: Learner) -> None:
    test = reader.start(FIRST)
    reader.answer(test, right=3, missed=2)
    first = reader.hand_in(test)
    remembered = (reader.rows("mastery_evidence"), reader.rows("misconception_ledger"), reader.rows("attempts"))

    assert reader.hand_in(test) == first
    assert reader.http.get(f"/api/assessment/{test['assessment_id']}/result").json() == first
    assert remembered == (
        reader.rows("mastery_evidence"),
        reader.rows("misconception_ledger"),
        reader.rows("attempts"),
    )


def test_a_tab_left_open_cannot_change_a_test_that_was_handed_in(reader: Learner) -> None:
    test = reader.start(FIRST)
    reader.answer(test, right=1)
    result = reader.hand_in(test)
    assert reader.save(test, test["items"][4], "opt_1").status_code == 409
    assert reader.hand_in(test) == result


def test_an_answer_that_lands_while_the_test_is_handed_in_still_counts(
    reader: Learner, monkeypatch: pytest.MonkeyPatch
) -> None:
    test = reader.start(FIRST)
    reader.answer(test, right=3)
    repo = reader.app.state.assessment_repo
    close = repo.finalize_submitted_attempt
    late = [test["items"][3]]

    def _close_after_a_late_save(**kwargs: Any) -> bool:
        if late:
            item = late.pop()
            assert reader.save(test, item, option(test, item, correct=True)).status_code == 200
        return bool(close(**kwargs))

    monkeypatch.setattr(repo, "finalize_submitted_attempt", _close_after_a_late_save)
    result = reader.hand_in(test)
    assert (sum(q["correct"] for q in result["questions"]), result["passed"]) == (4, True)


def test_two_tabs_that_start_together_share_one_test(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    app = create_app(f"sqlite:///{tmp_path / 'tabs.db'}")
    try:
        learner = Learner(app)
        learner.read(FIRST)
        with ThreadPoolExecutor(6) as tabs:
            tests = list(tabs.map(lambda _: Learner(app, learner.name).start(FIRST), range(6)))
        assert len({test["assessment_id"] for test in tests}) == 1
        assert len(learner.rows("attempts")) == 1
    finally:
        app.state.db.close()


# --- Whose test it is ---------------------------------------------------------------------------------------------


def test_somebody_elses_test_looks_like_one_that_does_not_exist(reader: Learner) -> None:
    test = reader.start(FIRST)
    reader.answer(test, right=5)
    stranger = Learner()
    stranger.read(FIRST)

    def _try_everything(assessment_id: str) -> list[tuple[int, str]]:
        url = f"/api/assessment/{assessment_id}"
        answer = {"item_id": test["items"][0]["item_id"], "answer": {"selected_option_id": "opt_1"}}
        replies = [
            stranger.http.get(url),
            stranger.http.get(f"{url}/result"),
            stranger.http.post(f"{url}/save", json=answer),
            stranger.http.post(f"{url}/submit"),
        ]
        return [(reply.status_code, reply.text.replace(assessment_id, "ID")) for reply in replies]

    before = reader.rows("attempts")
    assert _try_everything(test["assessment_id"]) == _try_everything("asmt.0000000000000000")
    assert {status for status, _ in _try_everything(test["assessment_id"])} == {404}
    assert reader.rows("attempts") == before
    assert stranger.start(FIRST)["assessment_id"] != test["assessment_id"]

    reader.hand_in(test)
    assert {status for status, _ in _try_everything(test["assessment_id"])} == {404}


def test_a_test_waits_until_its_lesson_is_open_and_read(learner: Learner) -> None:
    def _refused(sid: str) -> str:
        reply = learner.http.post("/api/assessment/create", json={"session_id": sid})
        assert reply.status_code == 403
        return str(reply.json()["detail"]["error"])

    assert _refused(FIRST) == "lesson_not_ready"
    assert _refused(SECOND) == "session_locked"
    learner.read(FIRST)
    assert learner.start(FIRST)["status"] == "in_progress"
