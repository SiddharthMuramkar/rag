"""Conformance with the previous course's SQLite and PostgreSQL history layout."""

import json
from datetime import UTC, datetime

from fastapi import FastAPI
from fastapi.testclient import TestClient
from pytest import MonkeyPatch

from api import history
from persistence.db import Database
from persistence.legacy_history import read_legacy_history

LESSON_ID = "acc-01-financial-statements-overview"
SUBMITTED_AT = "2026-10-24T12:00:00+00:00"


def seed_legacy_schema(db: Database) -> None:
    postgres = db.dialect == "postgres"
    payload_type = "JSONB" if postgres else "TEXT"
    time_type = "TIMESTAMPTZ" if postgres else "TEXT"
    with db.transaction() as conn:
        conn.execute(
            f"""
            CREATE TABLE learner_state (
                learner_id TEXT PRIMARY KEY,
                state_json {payload_type} NOT NULL,
                updated_at {time_type} NOT NULL
            )
            """
        )
        conn.execute(
            f"""
            CREATE TABLE test_attempts (
                id TEXT PRIMARY KEY,
                workos_user_id TEXT NOT NULL,
                lesson_id TEXT NOT NULL,
                assessment_id TEXT NOT NULL UNIQUE,
                score NUMERIC,
                max_score NUMERIC,
                passed BOOLEAN,
                submitted_at {time_type} NOT NULL,
                details {payload_type}
            )
            """
        )
        for learner, lesson, progress in (
            (
                "user_a",
                LESSON_ID,
                {
                    "status": "needs_remediation",
                    "mastered": True,
                    "attempts": 2,
                    "best_score": 0.8,
                    "last_score": 0.6,
                    "remediation_summary": "private remediation",
                },
            ),
            ("user_b", "unknown-retired-lesson", {"status": "in_progress"}),
        ):
            conn.execute(
                "INSERT INTO learner_state (learner_id, state_json, updated_at) VALUES (?, ?, ?)",
                (
                    learner,
                    json.dumps(
                        {
                            "lessons": {lesson: progress},
                            "world_context": "private notes",
                        }
                    ),
                    SUBMITTED_AT,
                ),
            )
        for learner, lesson, attempt, score, passed in (
            ("user_a", LESSON_ID, "attempt-02", 4, True),
            ("user_a", LESSON_ID, "attempt-01", 3, False),
            ("user_b", "unknown-retired-lesson", "attempt-03", None, None),
        ):
            conn.execute(
                """
                INSERT INTO test_attempts
                    (id, workos_user_id, lesson_id, assessment_id, score, max_score, passed, submitted_at, details)
                VALUES (?, ?, ?, ?, ?, 5, ?, ?, ?)
                """,
                (
                    attempt,
                    learner,
                    lesson,
                    attempt,
                    score,
                    passed,
                    SUBMITTED_AT,
                    '{"response": "private test answer"}',
                ),
            )


def assert_history_conformance(db: Database) -> None:
    seed_legacy_schema(db)
    first = read_legacy_history(db, "user_a", 1, 0)
    lesson = first.lessons[0]
    assert lesson.lesson_id == LESSON_ID
    assert lesson.title == "First Look: What Accounting Actually Records"
    assert lesson.started and lesson.finished and lesson.mastered
    assert (lesson.attempts, lesson.best_score, lesson.last_score) == (2, 0.8, 0.6)
    assert [attempt.assessment_id for attempt in first.attempts] == ["attempt-02"]
    assert first.attempts[0].submitted_at == datetime(2026, 10, 24, 12, tzinfo=UTC)
    assert first.attempts[0].score == 4
    assert first.attempts[0].passed is True
    assert first.next_offset == 1

    second = read_legacy_history(db, "user_a", 1, first.next_offset)
    assert [attempt.assessment_id for attempt in second.attempts] == ["attempt-01"]
    assert second.attempts[0].passed is False
    assert second.next_offset is None
    assert "private" not in first.model_dump_json()
    assert "user_a" not in first.model_dump_json()
    assert "unknown-retired-lesson" not in first.model_dump_json()
    assert "attempt-03" not in first.model_dump_json()

    other = read_legacy_history(db, "user_b", 20, 0)
    assert [lesson.lesson_id for lesson in other.lessons] == ["unknown-retired-lesson"]
    assert other.lessons[0].started and not other.lessons[0].finished
    assert other.lessons[0].title == "unknown-retired-lesson"
    assert other.attempts[0].score is None and other.attempts[0].passed is None


def test_legacy_schema_read_only_summaries_and_pagination() -> None:
    assert_history_conformance(Database(":memory:"))


def test_fresh_database_has_empty_history_and_does_not_create_legacy_tables() -> None:
    db = Database(":memory:")
    summary = read_legacy_history(db, "user_a", 20, 0)
    assert summary.model_dump() == {"lessons": [], "attempts": [], "next_offset": None}
    with db.transaction() as conn:
        assert conn.fetch_all("SELECT name FROM sqlite_master WHERE type = 'table'") == []


def test_api_uses_only_session_identity_and_marks_history_private(monkeypatch: MonkeyPatch) -> None:
    app = FastAPI()
    app.state.db = Database(":memory:")
    seed_legacy_schema(app.state.db)
    app.include_router(history.router)
    with TestClient(app) as client:
        monkeypatch.setattr(history, "resolve_user_id", lambda _: history.DEFAULT_OFFLINE_USER_ID)
        assert client.get("/api/course/history").status_code == 401
        monkeypatch.setattr(history, "resolve_user_id", lambda _: "user_a")
        response = client.get("/api/course/history", params={"learner_id": "user_b"})
        assert response.status_code == 200
        assert response.headers["Cache-Control"] == "private, no-store"
        assert [lesson["lesson_id"] for lesson in response.json()["lessons"]] == [LESSON_ID]
        assert client.get("/api/course/history", params={"limit": 101}).status_code == 422


def test_legacy_history_models_forbid_extra_fields_and_are_in_ts_codegen() -> None:
    from pathlib import Path

    import pytest
    from pydantic import ValidationError

    from persistence.legacy_history import LegacyAttempt, LegacyHistory, LegacyLesson
    from scripts.generate_ts_types import API_MODELS

    with pytest.raises(ValidationError):
        LegacyLesson(
            lesson_id=LESSON_ID,
            title="Test",
            started=True,
            finished=False,
            mastered=False,
            attempts=1,
            best_score=0.5,
            last_score=0.5,
            extra_field="boom",  # type: ignore[call-arg]
        )
    with pytest.raises(ValidationError):
        LegacyAttempt(
            lesson_id=LESSON_ID,
            title="Test",
            assessment_id="att-1",
            submitted_at=datetime(2026, 10, 24, 12, tzinfo=UTC),
            score=4.0,
            max_score=5.0,
            passed=True,
            extra_field="boom",  # type: ignore[call-arg]
        )
    with pytest.raises(ValidationError):
        LegacyHistory(lessons=[], attempts=[], next_offset=None, extra_field="boom")  # type: ignore[call-arg]

    for model in (LegacyLesson, LegacyAttempt, LegacyHistory):
        assert model in API_MODELS

    ts_api = Path("web/src/generated/api.ts").read_text(encoding="utf-8")
    assert "export interface LegacyLesson" in ts_api
    assert "export interface LegacyAttempt" in ts_api
    assert "export interface LegacyHistory" in ts_api
