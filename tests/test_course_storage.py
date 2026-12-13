"""The optional SQLite progress store (ragbot.course.storage, SPEC 4.4)."""

from __future__ import annotations

import json
import sqlite3
import threading
from contextlib import closing
from datetime import UTC, datetime
from pathlib import Path

import pytest

from ragbot.config import Settings
from ragbot.course.models import LearnerCourseState, LessonProgress, StepProgress
from ragbot.course.storage import ASSESSMENTS_TABLE, TABLE, SQLiteStateStore, learner_key, open_state_store

LESSON_ID = "val-01-intrinsic-value-narrative-numbers"


def _progressed(learner_id: str = "default", score: float = 0.5) -> LearnerCourseState:
    progress = LessonProgress(
        lesson_id=LESSON_ID,
        status="needs_remediation",
        active_step_id=f"{LESSON_ID}--exam",
        steps={
            f"{LESSON_ID}--s1": StepProgress(status="completed", interaction_count=2, visited=True),
            f"{LESSON_ID}--s2": StepProgress(status="needs_review", interaction_count=1, visited=True),
        },
        exam_unlocked=True,
        attempts=1,
        best_score=score,
        last_score=score,
        remediation_step_ids=(f"{LESSON_ID}--s2",),
        remediation_summary="Step 2: The cost of capital. Review it, then retake the Mastery Test.",
    )
    return LearnerCourseState(learner_id=learner_id, lessons={LESSON_ID: progress}, last_lesson_id=LESSON_ID)


def _rows(path: Path) -> list[tuple[str, str, str]]:
    with closing(sqlite3.connect(path)) as connection, connection:
        return connection.execute(f"SELECT learner_id, state_json, updated_at FROM {TABLE} ORDER BY 1").fetchall()


def _write_raw(path: Path, learner_id: str, payload: object) -> None:
    with closing(sqlite3.connect(path)) as connection, connection:
        connection.execute(
            f"INSERT INTO {TABLE} (learner_id, state_json, updated_at) VALUES (?, ?, ?)",
            (learner_id, payload, "2026-01-01T00:00:00+00:00"),
        )


def test_the_file_and_table_are_created_on_first_use(tmp_path: Path) -> None:
    path = tmp_path / "nested" / "dir" / "state.db"
    store = SQLiteStateStore(path)
    assert not path.parent.exists()  # nothing happens until the store is used
    assert store.load() == LearnerCourseState()
    assert path.is_file()


def test_the_table_has_exactly_the_specified_schema(tmp_path: Path) -> None:
    path = tmp_path / "state.db"
    SQLiteStateStore(path).load()
    with closing(sqlite3.connect(path)) as connection, connection:
        columns = connection.execute(f"PRAGMA table_info({TABLE})").fetchall()
        tests = connection.execute(f"PRAGMA table_info({ASSESSMENTS_TABLE})").fetchall()
        tables = connection.execute("SELECT name FROM sqlite_master WHERE type = 'table'").fetchall()
    # (cid, name, type, notnull, default, pk)
    assert columns == [
        (0, "learner_id", "TEXT", 0, None, 1),
        (1, "state_json", "TEXT", 1, None, 0),
        (2, "updated_at", "TEXT", 1, None, 0),
    ]
    assert tables == [(TABLE,), (ASSESSMENTS_TABLE,), ("user_profiles",), ("test_attempts",)]
    assert [(name, kind, notnull, key) for _cid, name, kind, notnull, _default, key in tests] == [
        ("assessment_id", "TEXT", 0, 1),
        ("learner_id", "TEXT", 1, 0),
        ("lesson_id", "TEXT", 1, 0),
        ("assessment_json", "TEXT", 1, 0),
        ("graded_digest", "TEXT", 0, 0),
        ("created_at", "TEXT", 1, 0),
    ]


def test_a_missing_row_is_a_fresh_default_for_that_learner(tmp_path: Path) -> None:
    store = SQLiteStateStore(tmp_path / "state.db")
    assert store.load("ada") == LearnerCourseState(learner_id="ada")
    assert store.load() == LearnerCourseState()
    assert _rows(store.path) == []  # loading writes nothing


def test_save_and_load_round_trip(tmp_path: Path) -> None:
    store = SQLiteStateStore(tmp_path / "state.db")
    state = _progressed("ada")
    stored = store.save("ada", state)
    assert stored == state
    assert store.load("ada") == state
    assert store.load("other") == LearnerCourseState(learner_id="other")
    [(learner_id, state_json, updated_at)] = _rows(store.path)
    assert learner_id == "ada"
    assert LearnerCourseState.model_validate_json(state_json) == state
    saved_at = datetime.fromisoformat(updated_at)
    assert saved_at.utcoffset() is not None and saved_at.utcoffset().total_seconds() == 0
    assert abs((datetime.now(UTC) - saved_at).total_seconds()) < 60


def test_save_upserts_one_row_per_learner(tmp_path: Path) -> None:
    store = SQLiteStateStore(tmp_path / "state.db")
    store.save("ada", _progressed("ada", score=0.25))
    first_saved_at = _rows(store.path)[0][2]
    store.save("ada", _progressed("ada", score=0.5))
    store.save("bob", _progressed("bob", score=1.0))
    rows = _rows(store.path)
    assert [row[0] for row in rows] == ["ada", "bob"]
    assert rows[0][2] >= first_saved_at
    assert store.load("ada").lessons[LESSON_ID].best_score == 0.5
    assert store.load("bob").lessons[LESSON_ID].best_score == 1.0


def test_the_row_key_names_the_learner(tmp_path: Path) -> None:
    store = SQLiteStateStore(tmp_path / "state.db")
    stored = store.save("  bob  ", _progressed("someone-else"))
    assert stored.learner_id == "bob"
    assert store.load("bob").learner_id == "bob"
    assert store.load(" bob ").lessons == stored.lessons


@pytest.mark.parametrize("learner_id", ["", "   ", "x" * 129])
def test_an_invalid_learner_id_is_rejected(tmp_path: Path, learner_id: str) -> None:
    store = SQLiteStateStore(tmp_path / "state.db")
    with pytest.raises(ValueError):
        store.load(learner_id)
    with pytest.raises(ValueError):
        store.save(learner_id, LearnerCourseState())
    assert learner_key("x" * 128) == "x" * 128


@pytest.mark.parametrize(
    "payload",
    [
        "{not json",
        "[]",
        '{"schema_version": 0}',
        '{"lessons": {"a": {"lesson_id": "b"}}}',  # a lesson filed under another lesson's id
        '{"lessons": {"a": {"lesson_id": "a", "best_score": 7}}}',
        b"\xff\xfe",
        42,
    ],
)
def test_an_unreadable_row_is_a_fresh_default_and_a_warning(tmp_path: Path, payload: object, capfire) -> None:
    store = SQLiteStateStore(tmp_path / "state.db")
    store.load()  # creates the table
    _write_raw(store.path, "ada", payload)
    assert store.load("ada") == LearnerCourseState(learner_id="ada")
    warnings = [
        span
        for span in capfire.exporter.exported_spans_as_dict()
        if span["name"].startswith("Unreadable course progress")
    ]
    assert len(warnings) == 1
    assert warnings[0]["attributes"]["logfire.level_num"] == 13  # warn
    assert warnings[0]["attributes"]["learner_id"] == "ada"
    store.save("ada", _progressed("ada"))  # a good save replaces the bad row
    assert store.load("ada") == _progressed("ada")


def test_a_row_whose_text_is_not_utf8_is_a_fresh_default_and_a_warning(tmp_path: Path, capfire) -> None:
    # What a bit flipped on disk leaves behind (SQLite keeps no checksums): TEXT that is not valid UTF-8.
    store = SQLiteStateStore(tmp_path / "state.db")
    store.load()
    with closing(sqlite3.connect(store.path)) as connection, connection:
        connection.execute(
            f"INSERT INTO {TABLE} (learner_id, state_json, updated_at) VALUES (?, CAST(x'7b22ff' AS TEXT), ?)",
            ("ada", "2026-01-01T00:00:00+00:00"),
        )
        [(stored_type,)] = connection.execute(f"SELECT typeof(state_json) FROM {TABLE}").fetchall()
    assert stored_type == "text"
    assert store.load("ada") == LearnerCourseState(learner_id="ada")
    assert store.load("ada") == LearnerCourseState(learner_id="ada")  # every load, not just the first
    warnings = [
        span
        for span in capfire.exporter.exported_spans_as_dict()
        if span["name"].startswith("Unreadable course progress")
    ]
    assert len(warnings) == 2 and warnings[0]["attributes"]["learner_id"] == "ada"
    store.save("ada", _progressed("ada"))
    assert store.load("ada") == _progressed("ada")


def test_a_lesson_saved_without_its_lesson_id_keeps_every_lesson(tmp_path: Path) -> None:
    # A migrated entry may hold only a status: its lesson id is the key it is filed under, so neither it nor the
    # learner's other lessons are lost.
    store = SQLiteStateStore(tmp_path / "state.db")
    store.load()
    other = "acc-01-financial-statements-overview"
    lessons = {
        other: {"lesson_id": other, "status": "passed", "mastered": True, "best_score": 1.0},
        LESSON_ID: {"status": "passed", "mastered": True},
    }
    _write_raw(store.path, "ada", json.dumps({"learner_id": "ada", "lessons": lessons}))
    loaded = store.load("ada")
    assert list(loaded.lessons) == [other, LESSON_ID]
    assert loaded.lessons[LESSON_ID] == LessonProgress(lesson_id=LESSON_ID, status="passed", mastered=True)
    assert loaded.lessons[other].best_score == 1.0


def test_a_loaded_state_carries_the_learner_id_of_its_row(tmp_path: Path) -> None:
    store = SQLiteStateStore(tmp_path / "state.db")
    store.load()
    _write_raw(store.path, "ada", _progressed("bob").model_dump_json())
    loaded = store.load("ada")
    assert loaded.learner_id == "ada"
    assert loaded.lessons == _progressed("bob").lessons


def test_a_database_file_removed_while_running_is_recreated(tmp_path: Path) -> None:
    store = SQLiteStateStore(tmp_path / "state.db")
    store.save("ada", _progressed("ada"))
    store.path.unlink()
    assert store.load("ada") == LearnerCourseState(learner_id="ada")
    store.save("ada", _progressed("ada"))
    assert store.load("ada") == _progressed("ada")
    for leftover in tmp_path.iterdir():
        leftover.unlink()
    tmp_path.rmdir()  # the whole directory, too
    assert store.save("ada", _progressed("ada")) == store.load("ada")


def test_a_corrupt_database_file_raises_a_sqlite_error(tmp_path: Path) -> None:
    path = tmp_path / "state.db"
    path.write_bytes(b"this is not a database file" * 100)
    store = SQLiteStateStore(path)
    with pytest.raises(sqlite3.DatabaseError):
        store.load("ada")
    with pytest.raises(sqlite3.DatabaseError):
        store.save("ada", _progressed("ada"))


def test_a_location_that_cannot_be_created_raises_a_sqlite_error(tmp_path: Path) -> None:
    blocker = tmp_path / "blocker"
    blocker.write_text("a file where the directory should be", encoding="utf-8")
    store = SQLiteStateStore(blocker / "state.db")
    with pytest.raises(sqlite3.OperationalError, match="cannot create the directory"):
        store.load("ada")
    with pytest.raises(sqlite3.Error):
        store.save("ada", _progressed("ada"))


def test_an_in_memory_database_is_rejected() -> None:
    with pytest.raises(ValueError, match=":memory:"):
        SQLiteStateStore(":memory:")
    with pytest.raises(ValueError, match=":memory:"):
        open_state_store(Settings.from_env({"RAGBOT_STATE_DB": ":memory:"}))


def test_unknown_keys_in_a_saved_state_remain_stored(tmp_path: Path) -> None:
    store = SQLiteStateStore(tmp_path / "state.db")
    store.load()
    raw = {"learner_id": "ada", "theme": "dark", "lessons": {LESSON_ID: {"new_field": {"value": 8}}}}
    _write_raw(store.path, "ada", json.dumps(raw))
    assert store.load("ada").lessons[LESSON_ID] == LessonProgress(lesson_id=LESSON_ID)
    store.save("ada", _progressed("ada"))
    saved = json.loads(_rows(store.path)[0][1])
    assert saved["theme"] == "dark"
    assert saved["lessons"][LESSON_ID]["new_field"] == {"value": 8}


def test_concurrent_saves_from_threads_all_land(tmp_path: Path) -> None:
    store = SQLiteStateStore(tmp_path / "state.db")
    workers, rounds = 8, 15
    barrier = threading.Barrier(workers)
    errors: list[BaseException] = []

    def work(index: int) -> None:
        try:
            barrier.wait()
            for round_number in range(rounds):
                store.save(f"learner-{index}", _progressed(f"learner-{index}", score=(round_number + 1) / rounds))
                store.save("shared", _progressed("shared", score=index / workers))
                store.load("shared")
        except BaseException as error:  # pragma: no cover - reported below
            errors.append(error)

    threads = [threading.Thread(target=work, args=(index,)) for index in range(workers)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert errors == []
    assert len(_rows(store.path)) == workers + 1
    for index in range(workers):
        assert store.load(f"learner-{index}").lessons[LESSON_ID].best_score == 1.0
    assert store.load("shared").lessons[LESSON_ID].best_score in {index / workers for index in range(workers)}


def test_open_state_store_follows_the_settings(tmp_path: Path) -> None:
    assert open_state_store(Settings()) is None
    store = open_state_store(Settings(state_db_path=tmp_path / "progress.db"))
    assert isinstance(store, SQLiteStateStore)
    assert store.path == tmp_path / "progress.db"
    env_store = open_state_store(Settings.from_env({"RAGBOT_STATE_DB": str(tmp_path / "env.db")}))
    assert env_store is not None and env_store.path == tmp_path / "env.db"
    assert open_state_store(Settings.from_env({})) is None


# ---------------------------------------------------------------------------------------------------------------
# V2-A1: the tables are made once per store, the file uses WAL
# ---------------------------------------------------------------------------------------------------------------


def traced_connections(monkeypatch: pytest.MonkeyPatch, factory: type[sqlite3.Connection] = sqlite3.Connection):
    """Every statement the store's connections run from now on."""
    statements: list[str] = []
    real = sqlite3.connect

    def connect(*args, **kwargs):
        connection = real(*args, factory=factory, **kwargs)
        connection.set_trace_callback(statements.append)
        return connection

    monkeypatch.setattr(sqlite3, "connect", connect)
    return statements, real


def test_the_tables_are_made_once_per_store_and_the_file_uses_wal(tmp_path: Path, monkeypatch) -> None:
    path = tmp_path / "state.db"
    statements, real = traced_connections(monkeypatch)
    store = SQLiteStateStore(path)
    assert not path.exists() and statements == []  # nothing happens before the first operation

    store.load()
    store.save("ada", _progressed("ada"))
    assert store.load("ada") == _progressed("ada")

    assert sum("CREATE TABLE" in statement for statement in statements) == 4
    assert sum("journal_mode" in statement for statement in statements) == 1
    assert sum("synchronous" in statement for statement in statements) == 3  # a connection's setting: each one
    with closing(real(path)) as connection:
        assert connection.execute("PRAGMA journal_mode").fetchone() == ("wal",)  # kept by the file


def test_concurrent_first_use_makes_the_tables_once(tmp_path: Path, monkeypatch) -> None:
    statements, _real = traced_connections(monkeypatch)
    store = SQLiteStateStore(tmp_path / "state.db")
    threads = [
        threading.Thread(target=store.save, args=(f"learner-{n}", _progressed(f"learner-{n}"))) for n in range(8)
    ]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert sum("CREATE TABLE" in statement for statement in statements) == 4
    assert all(store.load(f"learner-{n}") == _progressed(f"learner-{n}") for n in range(8))


def test_a_filesystem_without_wal_is_used_as_it_is(tmp_path: Path, monkeypatch) -> None:
    class NoWal(sqlite3.Connection):
        def execute(self, sql, *args):  # type: ignore[override]
            if "journal_mode" in sql:
                raise sqlite3.OperationalError("cannot change into wal mode")
            return super().execute(sql, *args)

    traced_connections(monkeypatch, NoWal)
    store = SQLiteStateStore(tmp_path / "state.db")
    store.save("ada", _progressed("ada"))  # silently, on the rollback journal
    assert store.load("ada") == _progressed("ada")


def test_a_refused_learner_id_is_not_echoed_whole() -> None:
    with pytest.raises(ValueError, match="learner id must be 1-128 characters") as refused:
        learner_key("x" * 100_000)
    assert len(str(refused.value)) < 120


def test_complete_detour_persists_across_store_merge_while_stale_save_keeps_detour(tmp_path: Path) -> None:
    from ragbot.course.models import PrerequisiteDetour
    from ragbot.course.state import complete_detour, start_detour

    store = SQLiteStateStore(tmp_path / "detour.db")
    base = start_detour(
        _progressed("ada"),
        prereq_lesson_id="acc-01-financial-statements-overview",
        prereq_step_id="acc-01-financial-statements-overview--s2",
        return_lesson_id=LESSON_ID,
        return_step_id=f"{LESSON_ID}--s2",
        reason="Missed earlier step",
    )
    store.save("ada", base)
    assert isinstance(store.load("ada").active_detour, PrerequisiteDetour)

    # Stale client snapshot without active_detour and clear_detour=False preserves stored detour
    stale_saved = store.save("ada", _progressed("ada"), clear_detour=False)
    assert stale_saved.active_detour is not None

    # Explicit detour completion clears stored active_detour
    cleared = store.save("ada", complete_detour(base), clear_detour=True)
    assert cleared.active_detour is None
    assert store.load("ada").active_detour is None
