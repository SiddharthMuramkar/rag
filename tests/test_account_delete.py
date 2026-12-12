"""Tests for atomic learner account deletion across all 7 tables, AssessmentCache eviction, and HMAC enforcement."""

from __future__ import annotations

import sqlite3
from contextlib import closing
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

from ragbot.config import REPO_ROOT, Settings
from ragbot.course import storage
from ragbot.course.catalog import COURSES
from ragbot.course.models import LearnerCourseState, LearnerProfile, LessonProgress
from ragbot.course.service import exam_ready_state
from ragbot.course.storage import (
    PG_DELETE_LEARNER_TABLES,
    PG_SCHEMA,
    PostgresStateStore,
    SQLiteStateStore,
)
from ragbot.server import INVALID_LEARNER_SIGNATURE, create_app, learner_signature
from tests.test_course_api import GENERATE, GRADE, LESSON, LESSON_ID, NOTHING_RIGHT, StubRetriever, stub_chunk
from tests.test_serverless_assessments import OFFLINE_MODELS

SECRET = "delete-test-hmac-secret"


def _signed(learner_id: str) -> dict[str, str]:
    return {"x-learner-id": learner_id, "x-learner-sig": learner_signature(learner_id, SECRET)}


def _populate_all_tables(store: SQLiteStateStore, learner_id: str) -> None:
    """Write rows into EVERY learner table (existing 4 + additive 3) for ``learner_id``."""
    lesson = COURSES[0].lessons[0]
    state = LearnerCourseState(
        learner_id=learner_id,
        lessons={lesson.id: LessonProgress(lesson_id=lesson.id, status="passed", mastered=True, best_score=1.0)},
        last_lesson_id=lesson.id,
    )
    profile = LearnerProfile(email=f"{learner_id}@example.com", first_name=learner_id.title(), last_name="Learner")
    store.load(learner_id, profile=profile)
    store.save(learner_id, state)
    aid = f"assess-{learner_id}-1"
    store.save_assessment(learner_id, aid, lesson.id, '{"assessment_id": "' + aid + '"}')
    from ragbot.course.models import AssessmentResult

    result = AssessmentResult(
        assessment_id=aid,
        lesson_id=lesson.id,
        score=1.0,
        pass_threshold=lesson.assessment.pass_threshold,
        passed=True,
        correct_count=1,
        total_count=1,
        question_results=(),
    )
    store.record_grade(learner_id, aid, f"digest-{learner_id}", exam_ready_state(lesson), lesson, result, profile)
    store.upsert_push_token(
        learner_id,
        token=(f"{learner_id.encode().hex():0<64}")[:64],
        kind="live_activity_update",
        bundle_id="com.diversified.app",
        environment="sandbox",
        activity_id=lesson.id,
    )
    store.save_turn_checkpoint(
        learner_id,
        turn_id=f"turn-{learner_id}-1",
        lesson_id=lesson.id,
        step_id=lesson.steps[0].id,
        status="done",
        last_seq=2,
        events=[{"seq": 1, "event": "phase", "data": {"phase": "retrieving"}}, {"seq": 2, "event": "done", "data": {}}],
    )
    store.save_oauth_token(learner_id, "AppleOAuth", f"v1:encrypted-{learner_id}")


def test_sqlite_delete_learner_cascades_all_seven_tables_without_touching_other_learners(tmp_path: Path) -> None:
    db_path = tmp_path / "delete.db"
    store = SQLiteStateStore(db_path)
    _populate_all_tables(store, "ada")
    _populate_all_tables(store, "bob")

    counts = store.delete_learner("ada")
    assert counts == {
        "learner_state": 1,
        "course_assessments": 1,
        "test_attempts": 1,
        "user_profiles": 1,
        "learner_push_tokens": 1,
        "turn_checkpoints": 1,
        "learner_oauth_tokens": 1,
    }

    # Verify every table is empty for ada and intact for bob.
    with closing(sqlite3.connect(db_path)) as conn:
        for table, col in (
            ("learner_state", "learner_id"),
            ("course_assessments", "learner_id"),
            ("test_attempts", "workos_user_id"),
            ("user_profiles", "workos_user_id"),
            ("learner_push_tokens", "learner_id"),
            ("turn_checkpoints", "learner_id"),
            ("learner_oauth_tokens", "learner_id"),
        ):
            assert conn.execute(f"SELECT COUNT(*) FROM {table} WHERE {col} = 'ada'").fetchone()[0] == 0
            assert conn.execute(f"SELECT COUNT(*) FROM {table} WHERE {col} = 'bob'").fetchone()[0] == 1

    # Idempotent repeated delete yields all zeros.
    again = store.delete_learner("ada")
    assert all(count == 0 for count in again.values())


def test_account_delete_endpoint_ignores_spoofed_body_in_hmac_live_mode_and_is_idempotent(tmp_path: Path) -> None:
    db_path = tmp_path / "live-delete.db"
    store = SQLiteStateStore(db_path)
    _populate_all_tables(store, "user_alice")
    _populate_all_tables(store, "user_victim")

    settings = Settings(
        offline=False,
        pinecone_api_key="pc-test",
        lithosai_api_key="li-test",
        bff_hmac_secret=SECRET,
        state_db_path=db_path,
    )
    app = create_app(
        settings,
        REPO_ROOT,
        course_retriever=StubRetriever(chunks=[stub_chunk(1), stub_chunk(2), stub_chunk(3)]),
        course_models=OFFLINE_MODELS,
    )
    client = TestClient(app)

    # Unsigned or forged request is rejected with 401 before any deletion.
    assert client.post("/api/account/delete", json={"learner_id": "user_victim"}).status_code == 401
    forged = client.post(
        "/api/account/delete",
        json={"learner_id": "user_victim"},
        headers={"x-learner-id": "user_victim", "x-learner-sig": "f" * 64},
    )
    assert forged.status_code == 401 and forged.json()["detail"] == INVALID_LEARNER_SIGNATURE

    # Signed as user_alice with spoofed body learner_id="user_victim": deletes ONLY user_alice!
    deleted = client.post(
        "/api/account/delete",
        json={"learner_id": "user_victim", "confirm": "DELETE"},
        headers=_signed("user_alice"),
    )
    assert deleted.status_code == 200
    assert deleted.headers["cache-control"] == "private, no-store"
    body = deleted.json()
    assert body["deleted"] is True
    assert body["learner_id"] == "user_alice"
    assert body["persisted"] is True
    assert body["counts"]["learner_state"] == 1
    assert body["counts"]["test_attempts"] == 1
    assert body["counts"]["user_profiles"] == 1
    assert body["counts"]["learner_push_tokens"] == 1
    assert body["counts"]["turn_checkpoints"] == 1
    assert body["counts"]["learner_oauth_tokens"] == 1

    # user_victim is completely untouched.
    assert store.load("user_victim").lessons != {}
    assert store.load_oauth_token("user_victim", "AppleOAuth") == "v1:encrypted-user_victim"
    assert len(store.list_push_tokens("user_victim")) == 1

    # Idempotent second call returns 200 with zero counts.
    second = client.post("/api/account/delete", headers=_signed("user_alice"))
    assert second.status_code == 200
    assert second.json()["deleted"] is True
    assert second.json()["counts"]["learner_state"] == 0


def test_account_delete_evicts_stateless_assessment_cache_for_target_learner_only() -> None:
    app = create_app(
        Settings(offline=True),
        REPO_ROOT,
        course_retriever=StubRetriever(chunks=[stub_chunk(1), stub_chunk(2), stub_chunk(3)]),
    )
    client = TestClient(app)
    state = exam_ready_state(LESSON).model_dump(mode="json")

    gen_ada = client.post(
        GENERATE, json={"lesson_id": LESSON_ID, "session_state": state}, headers={"x-learner-id": "ada"}
    )
    gen_bob = client.post(
        GENERATE, json={"lesson_id": LESSON_ID, "session_state": state}, headers={"x-learner-id": "bob"}
    )
    ada_id = gen_ada.json()["assessment"]["assessment_id"]
    bob_id = gen_bob.json()["assessment"]["assessment_id"]
    assert app.state.course.assessments.get(ada_id) is not None
    assert app.state.course.assessments.get(bob_id) is not None

    deleted = client.post("/api/account/delete", headers={"x-learner-id": "ada"})
    assert deleted.status_code == 200
    assert deleted.json()["deleted"] is True
    assert deleted.json()["persisted"] is False
    assert deleted.json()["counts"]["assessment_cache"] == 1
    assert app.state.course.assessments.get(ada_id) is None
    assert app.state.course.assessments.get(bob_id) is not None

    # Bob's cached assessment can still be graded cleanly.
    bob_grade = client.post(
        GRADE,
        json={"lesson_id": LESSON_ID, "assessment_id": bob_id, "answers": NOTHING_RIGHT, "session_state": state},
        headers={"x-learner-id": "bob"},
    )
    assert bob_grade.status_code == 200


def test_postgres_delete_learner_executes_all_seven_deletes_in_fk_safe_order() -> None:
    executed: list[tuple[str, tuple[Any, ...]]] = []

    class _Cur:
        def __init__(self) -> None:
            self.rowcount = 0

        def __enter__(self) -> _Cur:
            return self

        def __exit__(self, *_exc: object) -> None:
            return None

        def execute(self, sql: str, params: tuple[Any, ...] = ()) -> None:
            if sql == storage.PG_SCHEMA_LOCK or sql in PG_SCHEMA:
                return
            executed.append((sql, params))
            self.rowcount = 1

    class _Conn:
        committed = False

        def __enter__(self) -> _Conn:
            return self

        def __exit__(self, exc_type: object, *_rest: object) -> None:
            if exc_type is None:
                self.committed = True

        def cursor(self) -> _Cur:
            return _Cur()

    conn = _Conn()
    store = PostgresStateStore("postgresql://u:p@host/db", connect_fn=lambda _dsn: conn)
    counts = store.delete_learner("user_pg")

    assert conn.committed is True
    assert len(executed) == len(PG_DELETE_LEARNER_TABLES) == 7
    sql_order = [sql for sql, _params in executed]
    assert all(params == ("user_pg",) for _sql, params in executed)
    attempts_idx = next(i for i, sql in enumerate(sql_order) if "test_attempts" in sql)
    profiles_idx = next(i for i, sql in enumerate(sql_order) if "user_profiles" in sql)
    assert attempts_idx < profiles_idx  # FK-safe order
    assert set(counts) == {name for name, _ in PG_DELETE_LEARNER_TABLES}
    assert all(val == 1 for val in counts.values())
