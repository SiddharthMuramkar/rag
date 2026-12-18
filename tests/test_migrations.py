"""Tests for numbered SQL migrations, 20 normative §10 tables, constraints, and FastAPI /health."""

import sqlite3
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from api.app import create_app
from persistence.db import Connection, Database
from persistence.migrator import applied_versions, apply_migrations

NORMATIVE_TABLES = {
    "users",
    "enrollments",
    "tracks",
    "modules",
    "sessions",
    "beats",
    "concepts",
    "concept_edges",
    "objectives",
    "lesson_progress",
    "widget_events",
    "item_pool",
    "assessments",
    "attempts",
    "responses",
    "mastery",
    "mastery_evidence",
    "remediation_paths",
    "model_calls",
    "retrieval_calls",
}


def test_migrations_create_all_20_normative_tables_and_are_idempotent(tmp_path: Path) -> None:
    db = Database(f"sqlite:///{tmp_path / 'diversified.db'}")
    first = apply_migrations(db)
    second = apply_migrations(db)

    expected_migrations = [
        "001_initial_schema.sql",
        "002_lesson_turns.sql",
        "003_linear_progression.sql",
        "004_entitlements.sql",
        "005_turn_idempotency.sql",
        "006_seed_metadata.sql",
    ]
    assert first == expected_migrations
    assert second == []
    assert applied_versions(db) == expected_migrations

    with db.transaction() as conn:
        rows = conn.fetch_all("SELECT name FROM sqlite_master WHERE type = 'table'")
    table_names = {row["name"] for row in rows}
    assert NORMATIVE_TABLES.issubset(table_names)
    assert "lesson_turns" in table_names
    assert "user_preferences" in table_names
    assert "session_completions" in table_names
    assert "learner_entitlements" in table_names
    assert "payment_events" in table_names
    assert "checkout_sessions" in table_names
    assert "seed_metadata" in table_names
    assert "schema_migrations" in table_names


def test_schema_enforces_foreign_keys_and_domain_check_constraints(tmp_path: Path) -> None:
    db = Database(f"sqlite:///{tmp_path / 'constraints.db'}")
    apply_migrations(db)

    # Foreign keys must block orphan enrollments.
    with pytest.raises(sqlite3.IntegrityError):
        with db.transaction() as conn:
            conn.execute(
                "INSERT INTO enrollments (user_id, track_id, updated_at) VALUES (?, ?, ?)",
                ("user.missing", "track.1_accounting", "2026-12-16T00:00:00Z"),
            )

    # Seed user + track + concept to test CHECK constraints.
    with db.transaction() as conn:
        conn.execute(
            "INSERT INTO users (user_id, email, created_at, updated_at) VALUES (?, ?, ?, ?)",
            ("user.alice", "alice@example.com", "2026-12-16T00:00:00Z", "2026-12-16T00:00:00Z"),
        )
        conn.execute(
            "INSERT INTO tracks (track_id, number, title, purpose) VALUES (?, ?, ?, ?)",
            ("track.1_accounting", 1, "Accounting", "How businesses report."),
        )
        conn.execute(
            "INSERT INTO concepts (concept_id, name, plain_definition, track_id, difficulty, abbreviations_json) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            ("concept.wacc", "WACC", "Blended cost of capital.", "track.1_accounting", 3, '["WACC"]'),
        )

    # concept_edges CHECK blocks self-loop.
    with pytest.raises(sqlite3.IntegrityError):
        with db.transaction() as conn:
            conn.execute(
                "INSERT INTO concept_edges (prerequisite_id, dependent_id, reason) VALUES (?, ?, ?)",
                ("concept.wacc", "concept.wacc", "Invalid self-loop"),
            )

    # mastery CHECK blocks non-normative mastery levels.
    with pytest.raises(sqlite3.IntegrityError):
        with db.transaction() as conn:
            conn.execute(
                "INSERT INTO mastery (user_id, concept_id, level, confidence, evidence_count) VALUES (?, ?, ?, ?, ?)",
                ("user.alice", "concept.wacc", "expert", 0.9, 1),
            )


def test_postgres_placeholder_adaptation() -> None:
    conn = Connection(raw=None, dialect="postgres")
    assert conn._adapt_sql("SELECT * FROM users WHERE user_id = ? AND email = ?") == (
        "SELECT * FROM users WHERE user_id = %s AND email = %s"
    )
    sqlite_conn = Connection(raw=None, dialect="sqlite")
    assert sqlite_conn._adapt_sql("SELECT ?") == "SELECT ?"


def test_fastapi_app_boots_and_serves_health() -> None:
    app = create_app(":memory:")
    client = TestClient(app)
    resp = client.get("/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body == {
        "status": "ok",
        "dialect": "sqlite",
        "tracks": 7,
        "concepts": 76,
        "edges": 135,
        "sessions": 163,
        "items": 683,
    }
    app.state.db.close()


def test_cold_start_skips_redundant_seeding_when_content_hash_matches(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """S13: Second create_app on a seeded DB skips baseline and item upserts via seed_metadata."""
    from persistence import cli as persistence_cli

    dsn = f"sqlite:///{tmp_path / 'seeded.db'}"
    rc = persistence_cli.main(["seed", "--dsn", dsn])
    assert rc == 0

    calls: list[str] = []

    def fail_baseline(*_args: object, **_kwargs: object) -> None:
        calls.append("baseline")

    def fail_items(*_args: object, **_kwargs: object) -> list[object]:
        calls.append("items")
        return []

    monkeypatch.setattr(persistence_cli, "seed_baseline_rows", fail_baseline)
    monkeypatch.setattr(persistence_cli, "load_seed_items", fail_items)

    app = create_app(dsn)
    try:
        assert calls == []
        client = TestClient(app)
        resp = client.get("/health")
        assert resp.status_code == 200
        assert resp.json()["items"] == 683
    finally:
        app.state.db.close()

    # Mutating the stored fingerprint triggers a targeted re-seed on the next boot.
    db = Database(dsn)
    try:
        persistence_cli.write_seed_metadata(db, persistence_cli.CURRICULUM_HASH_KEY, "stale-hash")
    finally:
        db.close()

    app2 = create_app(dsn)
    try:
        assert calls == ["baseline"]
    finally:
        app2.state.db.close()


def test_seed_cli_if_configured_is_noop_without_database_url(monkeypatch: pytest.MonkeyPatch) -> None:
    from persistence import cli as persistence_cli

    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.delenv("VERCEL_ENV", raising=False)
    monkeypatch.delenv("DIVERSIFIED_PREVIEW_DATABASE_URL", raising=False)
    assert persistence_cli.main(["seed", "--if-configured"]) == 0
