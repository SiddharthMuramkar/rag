"""Somebody who used an earlier version of the course keeps everything they did.

`fixtures/old_learners.json` holds the rows that the version before this one wrote while three people used it, and the
lessons those rows point at. Its long texts are cut short, and two rows were added by hand: a finished practice lab
and a paid account. The tables themselves come from the first nine migrations, which is where that version stopped.
"""

from __future__ import annotations

import json
import shutil
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from api.app import create_app
from core.progression import ordered_catalog_sessions
from mastery.refresh import ideas_to_refresh
from persistence.db import Database
from persistence.legacy_history import read_legacy_history
from persistence.lessons import has_read_to_the_end
from persistence.mastery_repo import MasteryRepository
from persistence.migrator import DEFAULT_MIGRATIONS_DIR, applied_versions, apply_migrations
from tests.test_legacy_history import seed_legacy_schema

REGULAR = "learner.old_regular"  # tests passed and not, one open, one put away, a lesson without one, practice labs
READER = "learner.old_reader"  # one lesson read to its end and half of another, never a test
IN_ORDER = "learner.old_in_order"  # opens lessons one at a time, two lessons in
READ_TO_THE_END, HALF_READ = "session.2_01_statistics_101", "session.1_01_financial_statements_overview"
TEST_LEFT_OPEN = "session.1_04_cashflow_statements"

Rows = list[dict[str, Any]]
OLD_ROWS: dict[str, Rows] = json.loads(
    (Path(__file__).parent / "fixtures" / "old_learners.json").read_text(encoding="utf-8")
)
COURSE_TABLES = {"tracks", "modules", "sessions", "concepts", "beats"}  # the lessons, which a new version may reword
THEIR_TABLES = sorted(OLD_ROWS.keys() - COURSE_TABLES) + ["learner_state", "test_attempts"]


def their_rows(table: str, who: str) -> Rows:
    return [row for row in OLD_ROWS[table] if row["user_id"] == who]


def stored(db: Database, tables: list[str]) -> dict[str, Rows]:
    """Every row of these tables, in an order that doesn't depend on the database."""
    with db.transaction() as conn:
        found = {table: [dict(row) for row in conn.fetch_all(f"SELECT * FROM {table}")] for table in tables}
    return {table: sorted(rows, key=lambda row: json.dumps(row, default=str)) for table, rows in found.items()}


def fill_old_database(db: Database, scratch: Path) -> None:
    """The first nine migrations, the rows the old version wrote, and the two tables of the course before that one."""
    nine = scratch / "first_nine"
    nine.mkdir()
    for path in sorted(DEFAULT_MIGRATIONS_DIR.glob("*.sql"))[:9]:
        shutil.copy(path, nine)
    apply_migrations(db, nine)
    with db.transaction() as conn:
        for table, rows in OLD_ROWS.items():
            for row in rows:
                marks = ", ".join("?" * len(row))
                conn.execute(f"INSERT INTO {table} ({', '.join(row)}) VALUES ({marks})", tuple(row.values()))
    seed_legacy_schema(db)


@dataclass(frozen=True)
class NewVersion:
    """The app of today, started on a database the old version left behind."""

    db: Database
    http: TestClient
    left_behind: dict[str, Rows]

    def ask(self, method: str, url: str, who: str, body: dict[str, Any] | None = None) -> Any:
        reply = self.http.request(method, url, json=body, headers={"x-learner-id": who})
        assert reply.status_code == 200, f"{method} {url}: {reply.status_code} {reply.text[:300]}"
        return reply.json()

    def lesson_list(self, who: str) -> dict[str, dict[str, Any]]:
        tracks = self.ask("GET", "/api/curriculum", who)["tracks"]
        return {
            card["session"]["session_id"]: card
            for track in tracks
            for module in track["modules"]
            for card in module["sessions"]
        }


@pytest.fixture
def site(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[NewVersion]:
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    db = Database(f"sqlite:///{tmp_path / 'old.db'}")
    fill_old_database(db, tmp_path)
    left_behind = stored(db, THEIR_TABLES)
    assert all(left_behind.values())
    with TestClient(create_app(db.dsn)) as http:
        yield NewVersion(db, http, left_behind)


def test_starting_the_new_version_changes_nothing_they_did(site: NewVersion) -> None:
    assert applied_versions(site.db) == [path.name for path in sorted(DEFAULT_MIGRATIONS_DIR.glob("*.sql"))]
    assert stored(site.db, THEIR_TABLES) == site.left_behind
    create_app(site.db.dsn)
    assert stored(site.db, THEIR_TABLES) == site.left_behind
    # The older parts of a lesson are what their saved places point at, so those rows stay as well.
    older_parts = {row["beat_id"] for row in OLD_ROWS["beats"]}
    assert older_parts <= {row["beat_id"] for row in stored(site.db, ["beats"])["beats"]}


@pytest.mark.parametrize("who", [REGULAR, READER, IN_ORDER])
def test_what_they_finished_and_passed_still_counts(site: NewVersion, who: str) -> None:
    cards = site.lesson_list(who)
    finished = {sid: datetime.fromisoformat(card["completed_at"]) for sid, card in cards.items() if card["completed"]}
    assert finished == {
        row["session_id"]: datetime.fromisoformat(row["completed_at"]) for row in their_rows("session_completions", who)
    }
    begun = {row["session_id"] for row in their_rows("lesson_progress", who)}
    assert {sid for sid, card in cards.items() if card["started"]} == begun
    assert all(cards[sid]["unlocked"] for sid in begun | finished.keys())

    results: dict[str, list[bool]] = {}
    for row in their_rows("attempts", who):
        if row["status"] == "submitted":
            results.setdefault(row["session_id"], []).append(bool(row["passed"]))
    assert {sid: card["assessment_passed"] for sid, card in cards.items() if card["assessment_passed"] is not None} == {
        sid: any(passed) for sid, passed in results.items()
    }


def test_ideas_decisions_and_older_results_are_all_there(site: NewVersion) -> None:
    ideas = MasteryRepository(site.db)
    for who in (REGULAR, READER, IN_ORDER):
        saved = {row["concept_id"]: row for row in their_rows("mastery", who)}
        assert {cid: idea.level for cid, idea in ideas.get_mastery(who).items()} == {
            cid: row["level"] for cid, row in saved.items()
        }
        due_dates = {cid: datetime.fromisoformat(row["decay_due_at"]) for cid, row in saved.items()}
        a_week_later = min(due_dates.values()) + timedelta(days=7)
        due = ideas_to_refresh(site.http.app.state.catalog, ideas, who, now=a_week_later)  # type: ignore[attr-defined]
        assert {idea.concept_id for idea in due.due_for_refresh} == {
            cid for cid, date in due_dates.items() if date <= a_week_later
        }
        decided = site.ask("GET", "/api/labs/briefs", who)["briefs"]
        assert [brief["brief_id"] for brief in decided] == [
            row["brief_id"] for row in their_rows("decision_briefs", who)
        ]

    [kept] = read_legacy_history(site.db, "user_a", 10, 0).lessons
    assert (kept.finished, kept.mastered, kept.attempts) == (True, True, 2)
    assert len(read_legacy_history(site.db, "user_a", 10, 0).attempts) == 2


def test_somebody_who_goes_in_order_carries_on_where_they_were(site: NewVersion) -> None:
    order = [session.session_id for session in ordered_catalog_sessions(site.http.app.state.catalog)]  # type: ignore[attr-defined]
    done = {row["session_id"] for row in their_rows("session_completions", IN_ORDER)}
    assert done == set(order[:2])
    assert site.ask("GET", "/api/curriculum", IN_ORDER)["resume_session_id"] == order[2]
    assert site.ask("GET", f"/api/classroom/{order[2]}", IN_ORDER)["finished"] is False
    closed = site.http.get(f"/api/classroom/{order[3]}", headers={"x-learner-id": IN_ORDER})
    assert closed.status_code == 403


def test_reading_a_lesson_to_its_end_still_counts_as_that(site: NewVersion) -> None:
    assert has_read_to_the_end(site.db, user_id=READER, session_id=READ_TO_THE_END)
    assert not has_read_to_the_end(site.db, user_id=READER, session_id=HALF_READ)


def test_carrying_on_only_ever_adds(site: NewVersion) -> None:
    """Reading on, finishing, taking tests: afterwards every old row is still there."""
    order = [session.session_id for session in ordered_catalog_sessions(site.http.app.state.catalog)]  # type: ignore[attr-defined]
    for who, lesson in ((READER, HALF_READ), (IN_ORDER, order[2]), (REGULAR, TEST_LEFT_OPEN)):
        assert site.ask("GET", f"/api/classroom/{lesson}", who)["turns"] == []
        site.ask("PUT", f"/api/classroom/{lesson}/progress", who, {"step": 3, "answers": {"1": 0, "2": 1}})
        site.ask("POST", f"/api/classroom/{lesson}/finish", who)
        test = site.ask("POST", "/api/assessment/create", who, {"session_id": lesson})
        for question in test["items"]:
            answer = {"item_id": question["item_id"], "answer": {"selected_option_id": "opt_1"}}
            site.ask("POST", f"/api/assessment/{test['assessment_id']}/save", who, answer)
        site.ask("POST", f"/api/assessment/{test['assessment_id']}/submit", who)
        assert site.lesson_list(who)[lesson]["completed"] is True

    now = stored(site.db, THEIR_TABLES)
    # Where they are, what they know, which lesson they're in, and a test they left open move on. Nothing else does.
    moves_on = {"lesson_progress", "mastery", "enrollments", "attempts", "misconception_ledger", "users"}
    for table, rows in site.left_behind.items():
        if table not in moves_on:
            assert [row for row in rows if row not in now[table]] == [], table

    def by_key(rows: Rows, *key: str) -> dict[tuple[Any, ...], dict[str, Any]]:
        return {tuple(row[column] for column in key): row for row in rows}

    places = by_key(now["lesson_progress"], "user_id", "session_id")
    for key, old in by_key(site.left_behind["lesson_progress"], "user_id", "session_id").items():
        assert set(json.loads(old["completed_beat_ids_json"])) <= set(
            json.loads(places[key]["completed_beat_ids_json"])
        )
        assert places[key]["widget_states_json"] == old["widget_states_json"]
    attempts = by_key(now["attempts"], "attempt_id")
    for key, old in by_key(site.left_behind["attempts"], "attempt_id").items():
        put_away = {"status": "discarded"} if old["session_id"] == TEST_LEFT_OPEN else {}
        assert attempts[key] == old | put_away
    known = by_key(now["mastery"], "user_id", "concept_id")
    assert known.keys() >= by_key(site.left_behind["mastery"], "user_id", "concept_id").keys()
    mistakes = by_key(now["misconception_ledger"], "misconception_id")
    for key, old in by_key(site.left_behind["misconception_ledger"], "misconception_id").items():
        assert mistakes[key]["summary"] == old["summary"]
