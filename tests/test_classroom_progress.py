"""Saving, grading, unlocking and finishing in the three-step lessons."""

from __future__ import annotations

import itertools
import json
import random
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

import psycopg
import pytest
from psycopg._queries import PostgresQuery

from classroom.models import ProgressUpdate
from classroom.service import LessonLockedError, learner_name
from core.progression import compute_curriculum_progression, ordered_catalog_sessions
from persistence.db import Connection
from persistence.progression import record_session_completion, set_unlock_all
from tests._classroom_helpers import FIRST, FOURTH, RIGHT, SECOND, THIRD, Room, make_lesson, make_library, open_room

COURSE_TWO = "session.2_00_preview"


@pytest.fixture
def room() -> Room:
    return open_room()


def _evidence(room: Room) -> list[tuple[str, str]]:
    return [(row["kind"], row["concept_id"]) for row in room.rows("mastery_evidence", "kind, concept_id")]


# --- Opening a lesson ---------------------------------------------------------------------------------------------


def test_a_new_learner_starts_at_step_one_and_opening_writes_nothing(
    room: Room, monkeypatch: pytest.MonkeyPatch
) -> None:
    statements: list[str] = []
    real = Connection.execute

    def _spy(self: Connection, sql: str, params: Any = ()) -> Any:
        statements.append(" ".join(sql.split()))
        return real(self, sql, params)

    monkeypatch.setattr(Connection, "execute", _spy)

    view = room.get().json()

    assert (view["step"], view["answers"], view["positions"], view["turns"]) == (1, {}, {}, [])
    assert (view["finished"], view["has_test"], view["next_session_id"]) == (False, True, SECOND)
    assert len(statements) == 5 and all(sql.startswith("SELECT") for sql in statements), statements
    assert room.search.queries == []


@pytest.mark.parametrize("sid", ["session.1_03_balance_sheets", "session.9_99_nope", "nonsense", "%00", "a b", "../x"])
def test_a_lesson_that_does_not_exist_is_a_clear_404_everywhere(room: Room, sid: str) -> None:
    base, headers = f"/api/classroom/{sid}", room.headers
    ask = {"step": 1, "message": "hi", "client_turn_id": "t1"}
    replies = [
        room.client.get(base, headers=headers),
        room.client.put(f"{base}/progress", headers=headers, json={"step": 1}),
        room.client.post(f"{base}/finish", headers=headers),
        room.client.post(f"{base}/ask", headers=headers, json=ask),
    ]
    assert {reply.status_code for reply in replies} == {404}
    if sid != "../x":  # that one never reaches the classroom
        assert replies[0].json()["detail"] == {"error": "lesson_not_found", "message": "There is no lesson here."}


def test_the_page_can_tell_two_learners_on_one_device_apart(room: Room) -> None:
    mine = room.get().json()["learner"]
    assert room.get().json()["learner"] == mine and room.put(step=1, positions={}).json()["learner"] == mine
    assert learner_name("someone.else") != mine
    assert "learner" not in mine and len(mine) == 16  # a made-up name, never the account id or an email


# --- Saving and grading -------------------------------------------------------------------------------------------


def test_progress_comes_back_exactly_as_saved_and_repeats_change_nothing(room: Room) -> None:
    body = {"step": 2, "answers": {"1": 1}, "positions": {"1": {"loan": 60000, "broken": True}, "2": {"rule": "done"}}}

    first = room.put(**body).json()
    evidence = _evidence(room)
    again = [room.put(**body).json() for _ in range(3)]

    assert first["step"] == 2
    assert first["answers"] == {"1": {"choice": 1, "correct": True, "tries": 1}}
    assert first["positions"] == {"1": {"loan": 60000.0, "broken": 1.0}, "2": {"rule": "done"}}
    assert again == [first] * 3 and room.get().json() == first
    assert _evidence(room) == evidence


def test_only_the_server_decides_what_is_right(room: Room) -> None:
    claimed = room.put(step=1, answers={"1": {"choice": 0, "correct": True}})
    assert claimed.status_code == 422

    assert room.put(step=1, answers={"1": 0}).json()["answers"]["1"] == {"choice": 0, "correct": False, "tries": 1}
    assert room.put(step=1, answers={"1": 2}).json()["answers"]["1"] == {"choice": 2, "correct": False, "tries": 2}
    assert room.put(step=1, answers={"1": 1}).json()["answers"]["1"] == {"choice": 1, "correct": True, "tries": 3}
    # Once right, it stays right.
    assert room.put(step=1, answers={"1": 0}).json()["answers"]["1"] == {"choice": 1, "correct": True, "tries": 3}


def test_a_choice_the_question_does_not_have_is_ignored(room: Room) -> None:
    assert room.put(step=1, answers={"1": 3}).json()["answers"] == {}
    assert room.put(step=1, answers={"1": 4}).status_code == 422
    assert room.put(step=1, answers={"4": 1}).status_code == 422


@pytest.mark.parametrize(
    ("sent", "saved"),
    [
        ({"loan": 10**15}, {"loan": 90000.0, "broken": 0.0}),
        ({"loan": -5}, {"loan": 0.0, "broken": 0.0}),
        ({"loan": 34999}, {"loan": 30000.0, "broken": 0.0}),
        ({"loan": "lots"}, {"loan": 30000.0, "broken": 0.0}),
        ({"broken": True, "made_up": 4}, {"loan": 30000.0, "broken": 1.0}),
    ],
)
def test_picture_positions_are_clamped_to_what_is_possible(room: Room, sent: dict, saved: dict) -> None:
    assert room.put(step=1, positions={"1": sent}).json()["positions"]["1"] == saved


def test_the_first_right_answer_records_what_was_learned_once(room: Room) -> None:
    room.put(step=1, answers={"1": 0})
    assert _evidence(room) == [
        ("lesson_ack", "concept.accounting_identity"),
        ("lesson_ack", "concept.debt_vs_equity"),
    ]

    for choice in (1, 1, 0, 1):
        room.put(step=1, answers={"1": choice})

    assert [concept for kind, concept in _evidence(room) if kind == "beat_check"] == ["concept.accounting_identity"]
    mastery = room.app.state.mastery_repo.get_mastery(room.learner)
    assert mastery["concept.accounting_identity"].level == "working"
    assert mastery["concept.debt_vs_equity"].level == "introduced"


def test_an_idea_the_course_does_not_list_never_blocks_a_save() -> None:
    odd = make_lesson(
        FIRST, concepts=[["concept.made_up"], ["concept.accrual_vs_cash"], ["concept.three_statement_links"]]
    )
    room = open_room(lessons=make_library(SECOND, odd=odd))
    assert room.put(step=1, answers={"1": 1}).json()["answers"]["1"]["correct"] is True
    assert _evidence(room) == []


# --- Two tabs -----------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("order", list(itertools.permutations(range(3))))
def test_tabs_saving_in_any_order_never_lose_anything(order: tuple[int, ...]) -> None:
    saves = [
        {"step": 3, "answers": {"1": 1}, "positions": {"1": {"loan": 50000}}},
        {"step": 1, "answers": {"2": 0}, "positions": {"2": {"rule": "done"}}},
        {"step": 2, "answers": {"1": 0, "3": 0}, "positions": {}},
    ]
    room = open_room()
    for i in order:
        assert room.put(**saves[i]).status_code == 200

    view = room.get().json()
    assert view["step"] == 3
    assert {key: answer["correct"] for key, answer in view["answers"].items()} == {"1": True, "2": False, "3": True}
    assert set(view["positions"]) == {"1", "2"}


def test_tabs_saving_at_the_same_moment_never_lose_anything(tmp_path: Path) -> None:
    room = open_room(dsn=f"sqlite:///{tmp_path / 'busy.db'}")
    room.put(step=1)
    saves = [{"step": n, "answers": {str(n): RIGHT[str(n)]}, "positions": {str(n): {}}} for n in (1, 2, 3)] * 4

    with ThreadPoolExecutor(6) as pool:
        codes = list(pool.map(lambda body: room.put(**body).status_code, saves))

    view = room.get().json()
    assert set(codes) == {200}
    assert view["step"] == 3 and all(view["answers"][key]["correct"] for key in "123")
    assert len([kind for kind, _ in _evidence(room) if kind == "beat_check"]) == 3


# --- What other pages see -----------------------------------------------------------------------------------------


def _overview(room: Room) -> tuple[dict[str, Any], dict[str, dict[str, Any]]]:
    course = room.client.get("/api/curriculum", headers=room.headers).json()
    cards = [card for track in course["tracks"] for module in track["modules"] for card in module["sessions"]]
    return course, {card["session"]["session_id"]: card for card in cards}


def test_the_lesson_list_and_the_progress_page_keep_up(room: Room) -> None:
    room.put(step=2, answers={"1": 1}, positions={})
    course, cards = _overview(room)
    assert course["resume_session_id"] == FIRST
    assert (cards[FIRST]["started"], cards[FIRST]["completed"]) == (True, False)
    assert cards[FIRST]["current_beat_id"] == "beat.1_00_preview.rung_2"

    room.put(step=3, answers=RIGHT, positions={})
    room.finish()
    course, cards = _overview(room)
    assert cards[FIRST]["completed"] and cards[SECOND]["unlocked"] and not cards[THIRD]["unlocked"]
    assert course["resume_session_id"] == SECOND
    for path in ("/api/mastery", "/api/course/history", "/api/labs/briefs"):
        assert room.client.get(path, headers=room.headers).status_code == 200


# --- Lessons open in order ----------------------------------------------------------------------------------------


def test_a_locked_lesson_says_what_to_finish_and_saves_nothing(room: Room) -> None:
    detail = room.get(SECOND).json()["detail"]
    assert detail == {
        "error": "session_locked",
        "session_id": SECOND,
        "finish_first": {"id": FIRST, "title": "What's really yours in a business"},
        "locked_reason": "Opens after you finish “What's really yours in a business”.",
        "message": "Opens after you finish “What's really yours in a business”.",
    }
    ask = {"step": 1, "message": "hi", "client_turn_id": "t1"}
    refused = room.client.post(f"/api/classroom/{SECOND}/ask", headers=room.headers, json=ask)
    assert {room.put(SECOND, step=3).status_code, room.finish(SECOND).status_code, refused.status_code} == {403}
    for table in (
        "classroom_progress",
        "classroom_turns",
        "lesson_progress",
        "mastery_evidence",
        "session_completions",
    ):
        assert room.rows(table) == []


def test_the_unlock_rule_is_the_same_as_everywhere_else() -> None:
    """Random learners, all 163 lessons: a lesson and the lesson list agree on what is open, and on why it isn't."""
    room = open_room()
    db, catalog = room.app.state.db, room.app.state.catalog
    order = [session.session_id for session in ordered_catalog_sessions(catalog)]
    room.service._lessons = make_library(*order)
    rng = random.Random(7)
    checked = 0
    for n in range(8):
        learner = f"{room.learner}_{n}"
        done = order[: rng.choice([0, 3, 12, 40])] + rng.sample(order, rng.randint(0, 6))
        for sid in dict.fromkeys(done):
            record_session_completion(db, user_id=learner, session_id=sid, completion_kind="lesson_completed")
        set_unlock_all(db, user_id=learner, unlock_all=n == 7)
        listed = compute_curriculum_progression(catalog, completed_session_ids=set(done), unlock_all=n == 7)
        for sid in order:
            refused: str | None = None
            try:
                room.service.view(user_id=learner, session_id=sid)
            except LessonLockedError as exc:
                refused = exc.locked_reason
                assert exc.finish_first.title in str(refused)
            assert refused == listed.get_session(sid).locked_reason, (learner, sid)
            checked += refused is not None
    assert checked > 300


def test_the_last_lesson_of_a_course_opens_the_next_course() -> None:
    room = open_room(lessons=make_library(COURSE_TWO))
    order = [session.session_id for session in ordered_catalog_sessions(room.app.state.catalog)]
    last = order[order.index(COURSE_TWO) - 1]
    assert room.get(COURSE_TWO).json()["detail"]["finish_first"]["id"] == last
    record_session_completion(
        room.app.state.db, user_id=room.learner, session_id=last, completion_kind="lesson_completed"
    )
    assert room.get(COURSE_TWO).status_code == 200


def test_unlock_everything_opens_every_lesson(room: Room) -> None:
    set_unlock_all(room.app.state.db, user_id=room.learner, unlock_all=True)
    assert room.get(FOURTH).status_code == 200


# --- Finishing ----------------------------------------------------------------------------------------------------


def test_finishing_needs_the_last_step_then_opens_the_next_lesson(room: Room) -> None:
    assert room.finish().status_code == 409
    room.put(step=2, answers={"1": 1, "2": 2})
    assert room.finish().json()["detail"]["error"] == "not_at_the_end"
    assert room.get(SECOND).status_code == 403

    room.put(step=3)
    view = room.finish().json()

    assert (view["finished"], view["step"], view["next_session_id"]) == (True, 3, SECOND)
    assert room.get(SECOND).status_code == 200


def test_finishing_twice_keeps_the_first_time(room: Room) -> None:
    room.put(step=3)
    first = room.finish().json()
    before = room.rows("session_completions")
    room.clock.forward(days=3)
    assert room.finish().json() == first
    assert room.rows("session_completions") == before


def test_a_lesson_with_a_test_can_be_finished_without_taking_it(room: Room) -> None:
    room.walk_through(FIRST, SECOND)
    room.put(THIRD, step=3)
    view = room.finish(THIRD).json()
    assert (view["finished"], view["has_test"]) == (True, True)
    assert room.get(FOURTH).status_code == 200

    # The test is still there for anyone who wants it, and its result is a separate fact.
    made = room.client.post("/api/assessment/create", headers=room.headers, json={"session_id": THIRD})
    assert made.status_code == 200
    _, cards = _overview(room)
    assert (cards[THIRD]["completed"], cards[THIRD]["assessment_passed"]) == (True, None)


def test_the_short_test_opens_at_step_three_and_not_before(room: Room) -> None:
    room.walk_through(FIRST, SECOND)
    room.put(THIRD, step=2)
    body = {"session_id": THIRD}
    assert room.client.post("/api/assessment/create", headers=room.headers, json=body).status_code != 200
    room.put(THIRD, step=3)
    assert room.client.post("/api/assessment/create", headers=room.headers, json=body).status_code == 200


def test_a_passed_test_already_counts_as_finished_and_is_never_downgraded(room: Room) -> None:
    db = room.app.state.db
    record_session_completion(db, user_id=room.learner, session_id=FIRST, completion_kind="test_passed")
    view = room.get().json()
    assert (view["finished"], view["step"]) == (True, 3)
    assert room.get(SECOND).status_code == 200

    room.put(step=3, answers=RIGHT)
    assert room.finish().json()["finished"] is True
    assert [row["completion_kind"] for row in room.rows("session_completions")] == ["test_passed"]


# --- Answers given outside their own lesson ("One from earlier") ---------------------------------------------------


@pytest.mark.parametrize("body", [{"answers": {"1": 0}}, {"step": 1, "answers": {"1": 0}}])
def test_an_answer_to_a_finished_lesson_never_moves_it(room: Room, body: dict[str, Any]) -> None:
    room.walk_through(FIRST)
    room.put(SECOND, step=2, answers={"1": 1}, positions={})
    places = ("lesson_progress", "session_completions")
    before = [room.rows(table) for table in places]

    room.clock.forward(hours=1)
    view = room.put(**body).json()

    assert (view["step"], view["finished"], view["answers"]["1"]["correct"]) == (3, True, True)
    assert [room.rows(table) for table in places] == before
    assert _overview(room)[0]["resume_session_id"] == SECOND


def test_a_lone_answer_never_changes_which_lesson_is_current(room: Room) -> None:
    set_unlock_all(room.app.state.db, user_id=room.learner, unlock_all=True)
    room.put(FIRST, step=2, answers={"1": 0}, positions={})
    room.clock.forward(hours=1)
    room.put(THIRD, step=1, positions={})
    assert _overview(room)[0]["resume_session_id"] == THIRD
    room.clock.forward(hours=1)
    assert room.put(FIRST, step=1, answers={"1": 1}).json()["step"] == 2
    assert _overview(room)[0]["resume_session_id"] == THIRD


def test_a_lesson_finished_before_the_rewrite_takes_answers_and_stays_finished(room: Room) -> None:
    db = room.app.state.db
    record_session_completion(db, user_id=room.learner, session_id=FIRST, completion_kind="lesson_completed")
    view = room.put(answers={"2": 2}).json()
    assert (view["step"], view["finished"], view["answers"]["2"]["correct"]) == (3, True, True)
    # Only what was shown counts: they answered one question, they did not read the new lesson.
    assert _evidence(room) == [("beat_check", "concept.accrual_vs_cash")]


# --- Old and damaged data ------------------------------------------------------------------------------------------


def test_progress_from_the_old_course_keeps_the_lesson_open_and_starts_at_step_one() -> None:
    """tests/test_old_learners.py starts from a whole database written by the older version."""
    room = open_room(lessons=make_library(COURSE_TWO))
    assert room.get(COURSE_TWO).status_code == 403
    second_part = f"beat.{COURSE_TWO.removeprefix('session.')}_02_mechanics"
    before = room.clock.now.isoformat()
    with room.app.state.db.transaction() as conn:
        conn.execute(
            "INSERT INTO users (user_id, created_at, updated_at) VALUES (?, ?, ?)", (room.learner, before, before)
        )
        conn.execute(
            "INSERT INTO beats (beat_id, session_id, sort_order, concept_id, title, paragraphs_json) "
            "VALUES (?, ?, 5, 'concept.mean_vs_median', 'The older second part', '[]')",
            (second_part, COURSE_TWO),
        )
        conn.execute(
            "INSERT INTO lesson_progress (user_id, session_id, current_beat_id, completed_beat_ids_json, "
            "widget_states_json, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
            (room.learner, COURSE_TWO, second_part, '["beat.older_first_part"]', '{"Chart": {"rate": 4}}', before),
        )

    view = room.get(COURSE_TWO).json()
    assert (view["step"], view["answers"], view["turns"], view["finished"]) == (1, {}, [], False)

    assert room.put(COURSE_TWO, step=3).status_code == room.finish(COURSE_TWO).status_code == 200
    [row] = room.rows("lesson_progress")
    assert json.loads(row["completed_beat_ids_json"])[0] == "beat.older_first_part"
    assert json.loads(row["widget_states_json"]) == {"Chart": {"rate": 4}}


def test_a_damaged_row_never_locks_anyone_out(room: Room) -> None:
    room.walk_through(FIRST)
    room.put(SECOND, step=2)
    with room.app.state.db.transaction() as conn:
        conn.execute(
            "UPDATE classroom_progress SET answers_json = ? WHERE user_id = ? AND session_id = ?",
            ('{"1": 7', room.learner, SECOND),
        )
    assert room.get(SECOND).json()["step"] == 1
    assert room.put(SECOND, step=2, answers={"1": 1}).json()["answers"]["1"]["correct"] is True


def test_only_one_answer_without_positions_counts_as_a_lone_answer() -> None:
    def lone(**body: Any) -> bool:
        return ProgressUpdate.model_validate(body).is_lone_answer

    assert lone(answers={"1": 0}) and lone(step=1, answers={"1": 0})
    assert not lone(step=1, answers={"1": 0}, positions={})
    assert not lone(step=2, answers={"1": 0, "2": 1}) and not lone(step=1)


def test_every_statement_also_reads_as_postgres(room: Room, monkeypatch: pytest.MonkeyPatch) -> None:
    statements: dict[str, Any] = {}
    real = Connection.execute

    def _spy(self: Connection, sql: str, params: Any = ()) -> Any:
        statements[sql] = params
        return real(self, sql, params)

    monkeypatch.setattr(Connection, "execute", _spy)
    room.put(step=1, answers={"1": 1}, positions={"1": {"loan": 0}})
    room.ask(message="Is it mine?")
    room.put(step=3)
    room.finish()
    room.get(SECOND)

    postgres = Connection(None, "postgres")
    ours = [sql for sql in statements if "classroom_" in sql]
    assert len(ours) >= 5
    for sql, params in statements.items():
        query = PostgresQuery(psycopg.adapt.Transformer())
        query.convert(postgres._adapt_sql(sql), params)
        assert len(query.params or []) == len(params), sql
