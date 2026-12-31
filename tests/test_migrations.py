"""Tests for numbered SQL migrations, 20 normative §10 tables, v2 additive tables, constraints, and FastAPI /health."""

import shutil
import sqlite3
from datetime import UTC, datetime
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from api.app import create_app
from core.domain import ModelCallRecord
from core.loader import load_curriculum
from persistence.db import Connection, Database
from persistence.mastery_repo import MasteryRepository
from persistence.migrator import DEFAULT_MIGRATIONS_DIR, _split_sql_statements, applied_versions, apply_migrations
from persistence.model_calls import list_model_calls, record_model_call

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
        "007_v2_memory_and_telemetry.sql",
        "008_v2_labs_and_briefs.sql",
        "009_v2_retrieval_preview_only.sql",
        "010_classroom.sql",
        "011_tutor_usage.sql",
        "012_tutor_usage_extra.sql",
        "013_tutor_turn_claims.sql",
        "014_v4_ecosystem.sql",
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
    assert "misconception_ledger" in table_names
    assert "anchor_companies" in table_names
    assert "lab_sessions" in table_names
    assert "decision_briefs" in table_names
    assert "lab_completions" in table_names
    assert "formula_recall_state" in table_names
    assert "formula_recall_attempts" in table_names
    assert "saved_widgets" in table_names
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
        "edges": 148,
        "sessions": 163,
        "lessons": 163,
    }
    app.state.db.close()


def test_cold_start_skips_redundant_seeding_when_content_hash_matches(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A second start on a seeded database writes nothing, because the stored fingerprint matches."""
    from persistence import cli as persistence_cli

    dsn = f"sqlite:///{tmp_path / 'seeded.db'}"
    rc = persistence_cli.main(["seed", "--dsn", dsn])
    assert rc == 0
    calls: list[str] = []
    monkeypatch.setattr(persistence_cli, "seed_baseline_rows", lambda *_args, **_kwargs: calls.append("baseline"))

    app = create_app(dsn)
    try:
        assert calls == []
        assert TestClient(app).get("/health").status_code == 200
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


def test_v2_additive_migrations_preserve_existing_learner_data_and_enforce_constraints(tmp_path: Path) -> None:
    # Apply only v1 migrations (001..006) first and populate pre-existing learner rows.
    v1_dir = tmp_path / "v1_migrations"
    v1_dir.mkdir()
    for name in (
        "001_initial_schema.sql",
        "002_lesson_turns.sql",
        "003_linear_progression.sql",
        "004_entitlements.sql",
        "005_turn_idempotency.sql",
        "006_seed_metadata.sql",
    ):
        shutil.copy(DEFAULT_MIGRATIONS_DIR / name, v1_dir / name)

    db = Database(f"sqlite:///{tmp_path / 'upgrade.db'}")
    apply_migrations(db, migrations_dir=v1_dir)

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
            "INSERT INTO modules (module_id, track_id, sort_order, title, summary) VALUES (?, ?, ?, ?, ?)",
            ("module.1_basics", "track.1_accounting", 1, "Basics", "Core statements."),
        )
        conn.execute(
            "INSERT INTO sessions (session_id, module_id, track_id, sort_order, title, summary, lesson_id) "
            "VALUES (?, ?, ?, ?, ?, ?, ?)",
            ("session.1_02", "module.1_basics", "track.1_accounting", 1, "Income", "Profits.", "lesson.1_02"),
        )
        conn.execute(
            "INSERT INTO concepts (concept_id, name, plain_definition, track_id, difficulty) VALUES (?, ?, ?, ?, ?)",
            ("concept.accrual_vs_cash", "Accrual vs Cash", "Timing split.", "track.1_accounting", 1),
        )
        conn.execute(
            "INSERT INTO beats (beat_id, session_id, sort_order, concept_id, title, paragraphs_json) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            ("beat.1_02_01", "session.1_02", 1, "concept.accrual_vs_cash", "Intro", "[]"),
        )
        conn.execute(
            "INSERT INTO mastery (user_id, concept_id, level, confidence, evidence_count) VALUES (?, ?, ?, ?, ?)",
            ("user.alice", "concept.accrual_vs_cash", "solid", 0.95, 2),
        )
        conn.execute(
            "INSERT INTO lesson_progress (user_id, session_id, current_beat_id, updated_at) VALUES (?, ?, ?, ?)",
            ("user.alice", "session.1_02", "beat.1_02_01", "2026-12-16T00:00:00Z"),
        )
        conn.execute(
            "INSERT INTO model_calls (call_id, call_site, model_id, prompt_version, input_tokens, output_tokens, "
            "latency_ms, first_attempt_valid, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            ("mcall.legacy_01", "tutor", "gpt-4o-mini", "v1", 100, 50, 120, 1, "2026-12-16T00:00:00Z"),
        )
        conn.execute(
            "INSERT INTO retrieval_calls (call_id, query_text, concept_filters_json, track_filters_json, "
            "max_difficulty, candidate_count, hit_chunk_ids_json, top_score, latency_ms, session_id, created_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                "rcall.legacy_01",
                "accrual vs cash",
                '["concept.accrual_vs_cash"]',
                "[]",
                1,
                5,
                "[]",
                None,
                12,
                "session.1_02",
                "2026-12-16T00:00:00Z",
            ),
        )

    # Now apply additive v2 migrations (007 + 008 + 009) on top of existing learner data.
    newly_applied = apply_migrations(db)
    assert newly_applied == [
        "007_v2_memory_and_telemetry.sql",
        "008_v2_labs_and_briefs.sql",
        "009_v2_retrieval_preview_only.sql",
        "010_classroom.sql",
        "011_tutor_usage.sql",
        "012_tutor_usage_extra.sql",
        "013_tutor_turn_claims.sql",
        "014_v4_ecosystem.sql",
    ]
    assert apply_migrations(db) == []

    with db.transaction() as conn:
        m_row = conn.fetch_one(
            "SELECT level, review_stage FROM mastery WHERE user_id = ? AND concept_id = ?",
            ("user.alice", "concept.accrual_vs_cash"),
        )
        assert m_row is not None and m_row["level"] == "solid" and m_row["review_stage"] == 0

        p_row = conn.fetch_one(
            "SELECT active_rung, visual_state_json, goal_evidence_json FROM lesson_progress "
            "WHERE user_id = ? AND session_id = ?",
            ("user.alice", "session.1_02"),
        )
        assert p_row is not None
        assert p_row["active_rung"] == 1
        assert p_row["visual_state_json"] == "{}"
        assert p_row["goal_evidence_json"] == "{}"

        c_row = conn.fetch_one(
            "SELECT provider, reasoning_effort, cached_input_tokens, ttft_ms, fallback_used "
            "FROM model_calls WHERE call_id = ?",
            ("mcall.legacy_01",),
        )
        assert c_row is not None
        assert c_row["provider"] is None
        assert c_row["reasoning_effort"] is None
        assert c_row["cached_input_tokens"] == 0
        assert c_row["ttft_ms"] is None
        assert c_row["fallback_used"] == 0

        r_row = conn.fetch_one(
            "SELECT preview_only FROM retrieval_calls WHERE call_id = ?",
            ("rcall.legacy_01",),
        )
        assert r_row is not None
        assert r_row["preview_only"] == 0

        idx_rows = conn.fetch_all("SELECT name FROM sqlite_master WHERE type = 'index'")
        assert "idx_misconception_ledger_user_state_concept" in {r["name"] for r in idx_rows}

    # Check constraints on 007 & 008 tables.
    with pytest.raises(sqlite3.IntegrityError):
        with db.transaction() as conn:
            conn.execute(
                "INSERT INTO misconception_ledger (misconception_id, user_id, concept_id, source_kind, source_id, "
                "summary, state, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    "misc.bad_state",
                    "user.alice",
                    "concept.accrual_vs_cash",
                    "assessment_item",
                    "item.1",
                    "Bad state",
                    "closed",
                    "2026-12-19T00:00:00Z",
                    "2026-12-19T00:00:00Z",
                ),
            )

    with pytest.raises(sqlite3.IntegrityError):
        with db.transaction() as conn:
            conn.execute(
                "INSERT INTO decision_briefs (brief_id, user_id, lab_id, class_number, ticker, peer_ticker, "
                "verdict_json, evidence_pills_json, falsifier, created_at, updated_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    "brief.bad_class",
                    "user.alice",
                    "lab.1_1",
                    8,
                    "COST",
                    "NVDA",
                    "{}",
                    "[]",
                    "Falsifier",
                    "2026-12-19T00:00:00Z",
                    "2026-12-19T00:00:00Z",
                ),
            )

    # SQLite + Postgres DDL portability audit on 007..009 and 014: one ADD COLUMN per ALTER TABLE, no AUTOINCREMENT.
    for fname in (
        "007_v2_memory_and_telemetry.sql",
        "008_v2_labs_and_briefs.sql",
        "009_v2_retrieval_preview_only.sql",
        "014_v4_ecosystem.sql",
    ):
        sql_text = (DEFAULT_MIGRATIONS_DIR / fname).read_text(encoding="utf-8")
        assert "AUTOINCREMENT" not in sql_text.upper()
        for stmt in _split_sql_statements(sql_text):
            upper = stmt.upper()
            if upper.startswith("ALTER TABLE"):
                assert upper.count("ADD COLUMN") == 1, f"{fname} must use one ADD COLUMN per ALTER TABLE: {stmt}"


def test_persistence_round_trips_v2_telemetry_and_review_stage(tmp_path: Path) -> None:
    db = Database(f"sqlite:///{tmp_path / 'roundtrip.db'}")
    apply_migrations(db)

    now = datetime(2026, 12, 19, 12, 0, tzinfo=UTC)
    with db.transaction() as conn:
        conn.execute(
            "INSERT INTO users (user_id, email, created_at, updated_at) VALUES (?, ?, ?, ?)",
            ("user.alice", "alice@example.com", now.isoformat(), now.isoformat()),
        )
        conn.execute(
            "INSERT INTO tracks (track_id, number, title, purpose) VALUES (?, ?, ?, ?)",
            ("track.1_accounting", 1, "Accounting", "How businesses report."),
        )
        conn.execute(
            "INSERT INTO modules (module_id, track_id, sort_order, title, summary) VALUES (?, ?, ?, ?, ?)",
            ("module.1_basics", "track.1_accounting", 1, "Basics", "Core statements."),
        )
        conn.execute(
            "INSERT INTO sessions (session_id, module_id, track_id, sort_order, title, summary, lesson_id) "
            "VALUES (?, ?, ?, ?, ?, ?, ?)",
            ("session.1_02", "module.1_basics", "track.1_accounting", 1, "Income", "Profits.", "lesson.1_02"),
        )
        conn.execute(
            "INSERT INTO concepts (concept_id, name, plain_definition, track_id, difficulty) VALUES (?, ?, ?, ?, ?)",
            ("concept.accrual_vs_cash", "Accrual vs Cash", "Timing split.", "track.1_accounting", 1),
        )
        conn.execute(
            "INSERT INTO beats (beat_id, session_id, sort_order, concept_id, title, paragraphs_json) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            ("beat.1_02_01", "session.1_02", 1, "concept.accrual_vs_cash", "Intro", "[]"),
        )

    call = ModelCallRecord(
        call_id="mcall.v2_01",
        call_site="tutor_deep",
        model_id="deepseek-ai/DeepSeek-V4.1-Flash-ultra",
        prompt_version="tutor_v3",
        provider="lithosai",
        reasoning_effort="low",
        input_tokens=1600,
        cached_input_tokens=1400,
        output_tokens=200,
        latency_ms=1100,
        ttft_ms=520,
        first_attempt_valid=True,
        fallback_used=True,
        session_id="session.1_02",
        created_at=now,
    )
    record_model_call(db, call)
    calls = list_model_calls(db, session_id="session.1_02")
    assert len(calls) == 1
    assert calls[0].provider == "lithosai"
    assert calls[0].reasoning_effort == "low"
    assert calls[0].cached_input_tokens == 1400
    assert calls[0].ttft_ms == 520
    assert calls[0].fallback_used is True

    with db.transaction() as conn:
        conn.execute(
            "INSERT INTO mastery (user_id, concept_id, level, confidence, evidence_count, review_stage) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            ("user.alice", "concept.accrual_vs_cash", "solid", 0.95, 3, 2),
        )
    repo = MasteryRepository(db)
    assert repo.get_mastery("user.alice")["concept.accrual_vs_cash"].review_stage == 2
    updated = repo.record_lesson_evidence(
        user_id="user.alice",
        concept_id="concept.accrual_vs_cash",
        kind="lesson_ack",
        target_level="introduced",
        source_id="session.1_02",
        summary="Passive lesson review must preserve earned review_stage.",
        recorded_at=now,
    )
    assert updated.review_stage == 2
    assert repo.get_mastery("user.alice")["concept.accrual_vs_cash"].review_stage == 2


def test_seed_baseline_rows_reconciles_obsolete_concept_edges_and_updated_tracks(tmp_path: Path) -> None:
    """Re-seeding an existing DB removes obsolete concept_edges, syncs reasons, and updates moved track_ids."""
    from persistence.seed import seed_baseline_rows

    catalog = load_curriculum()
    db = Database(f"sqlite:///{tmp_path / 'reconcile.db'}")
    try:
        apply_migrations(db)
        seed_baseline_rows(db, catalog.tracks, catalog.concept_graph, catalog=catalog)

        # Simulate a pre-repair DB: stale Class 4 -> Class 3 edge, old track_id, stale reason, missing new edge.
        with db.transaction() as conn:
            conn.execute(
                "INSERT INTO concept_edges (prerequisite_id, dependent_id, reason) VALUES (?, ?, ?)",
                (
                    "concept.synthetic_rating_cost_of_debt",
                    "concept.after_tax_cost_of_debt",
                    "stale pre-repair backward edge",
                ),
            )
            conn.execute(
                "UPDATE concepts SET track_id = 'track.3_foundations' "
                "WHERE concept_id IN ('concept.country_risk_premium', 'concept.synthetic_rating_cost_of_debt')"
            )
            conn.execute(
                "UPDATE concept_edges SET reason = 'stale reason' "
                "WHERE prerequisite_id = 'concept.risk_free_rate' AND dependent_id = 'concept.after_tax_cost_of_debt'"
            )
            conn.execute(
                "DELETE FROM concept_edges "
                "WHERE prerequisite_id = 'concept.income_statement' AND dependent_id = 'concept.mean_vs_median'"
            )

        # Re-seeding reconciles every drift cleanly.
        seed_baseline_rows(db, catalog.tracks, catalog.concept_graph, catalog=catalog)

        with db.transaction() as conn:
            edges = {
                (str(r["prerequisite_id"]), str(r["dependent_id"])): str(r["reason"])
                for r in conn.fetch_all("SELECT prerequisite_id, dependent_id, reason FROM concept_edges")
            }
            track_rows = {
                str(r["concept_id"]): str(r["track_id"])
                for r in conn.fetch_all(
                    "SELECT concept_id, track_id FROM concepts "
                    "WHERE concept_id IN ('concept.country_risk_premium', 'concept.synthetic_rating_cost_of_debt')"
                )
            }

        assert ("concept.synthetic_rating_cost_of_debt", "concept.after_tax_cost_of_debt") not in edges
        assert ("concept.income_statement", "concept.mean_vs_median") in edges
        assert len(edges) == 148
        expected_reason = next(
            e.reason
            for e in catalog.concept_graph.all_edges()
            if e.prerequisite_id == "concept.risk_free_rate" and e.dependent_id == "concept.after_tax_cost_of_debt"
        )
        assert edges[("concept.risk_free_rate", "concept.after_tax_cost_of_debt")] == expected_reason
        assert track_rows == {
            "concept.country_risk_premium": "track.4_corporate_finance",
            "concept.synthetic_rating_cost_of_debt": "track.4_corporate_finance",
        }
    finally:
        db.close()


def test_migration_014_v4_ecosystem_tables_columns_indexes_and_constraints(tmp_path: Path) -> None:
    """Migration 014 adds breakdown counters, formula vault tables, saved widgets, indexes, and user-only cascades."""
    db = Database(f"sqlite:///{tmp_path / 'v4.db'}")
    try:
        apply_migrations(db)
        now = "2026-12-30T12:00:00+00:00"
        with db.transaction() as conn:
            conn.execute(
                "INSERT INTO users (user_id, email, created_at, updated_at) VALUES (?, ?, ?, ?)",
                ("user.v4", "v4@example.com", now, now),
            )
            conn.execute(
                "INSERT INTO tutor_usage (user_id, hour, asked, careful) VALUES (?, ?, ?, ?)",
                ("user.v4", "2026-12-30T12", 1, 0),
            )
            usage = conn.fetch_one(
                "SELECT breakdowns, careful_breakdowns FROM tutor_usage WHERE user_id = ? AND hour = ?",
                ("user.v4", "2026-12-30T12"),
            )
            assert usage is not None and usage["breakdowns"] == 0 and usage["careful_breakdowns"] == 0

            conn.execute(
                "INSERT INTO tutor_turn_claims (user_id, stream_scope, client_turn_id, owner_token, status, "
                "claimed_at, expires_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                ("user.v4", "lesson:session.1_00", "turn-1", "tok-1", "inflight", now, now, now),
            )
            claim = conn.fetch_one(
                "SELECT is_breakdown FROM tutor_turn_claims WHERE user_id = ? AND client_turn_id = ?",
                ("user.v4", "turn-1"),
            )
            assert claim is not None and claim["is_breakdown"] == 0

            idx_names = {r["name"] for r in conn.fetch_all("SELECT name FROM sqlite_master WHERE type = 'index'")}
            expected_indexes = {
                "idx_formula_recall_state_due",
                "idx_formula_recall_state_concept",
                "idx_formula_recall_attempts_user_formula",
                "idx_saved_widgets_user_updated",
                "idx_saved_widgets_user_lesson",
                "idx_saved_widgets_user_fingerprint",
            }
            assert expected_indexes.issubset(idx_names)

            # Insert valid rows referencing unseeded content IDs (user-only FK policy).
            conn.execute(
                "INSERT INTO formula_recall_state (user_id, formula_id, concept_id, session_id, unlocked_at, "
                "next_due_at) VALUES (?, ?, ?, ?, ?, ?)",
                ("user.v4", "formula.wacc", "concept.wacc", "session.4_13", now, now),
            )
            conn.execute(
                "INSERT INTO formula_recall_attempts (attempt_id, client_attempt_id, user_id, formula_id, "
                "recall_cycle, stage, prompt_id, passed, submitted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                ("fra.001", "client-a1", "user.v4", "formula.wacc", 0, "cloze", "p1", 1, now),
            )
            conn.execute(
                "INSERT INTO saved_widgets (saved_widget_id, user_id, client_save_id, source_kind, lesson_id, "
                "step_index, title, view_kind, widget_spec_json, control_positions_json, computed_outputs_json, "
                "created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    "sw.001",
                    "user.v4",
                    "save-1",
                    "lesson_widget",
                    "session.1_00",
                    1,
                    "Clinic",
                    "bars",
                    "{}",
                    "{}",
                    "{}",
                    now,
                    now,
                ),
            )

        # next_due_at NOT NULL constraint
        with pytest.raises(sqlite3.IntegrityError):
            with db.transaction() as conn:
                conn.execute(
                    "INSERT INTO formula_recall_state (user_id, formula_id, concept_id, session_id, unlocked_at, "
                    "next_due_at) VALUES (?, ?, ?, ?, ?, NULL)",
                    ("user.v4", "formula.roic", "concept.roe_and_roic", "session.1_06", now),
                )

        # CHECK constraints on stage and source_kind
        with pytest.raises(sqlite3.IntegrityError):
            with db.transaction() as conn:
                conn.execute(
                    "INSERT INTO formula_recall_attempts (attempt_id, client_attempt_id, user_id, formula_id, "
                    "recall_cycle, stage, prompt_id, passed, submitted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    ("fra.bad", "client-bad", "user.v4", "formula.wacc", 0, "essay", "p1", 1, now),
                )
        with pytest.raises(sqlite3.IntegrityError):
            with db.transaction() as conn:
                conn.execute(
                    "INSERT INTO saved_widgets (saved_widget_id, user_id, client_save_id, source_kind, lesson_id, "
                    "step_index, title, view_kind, widget_spec_json, control_positions_json, computed_outputs_json, "
                    "created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    (
                        "sw.bad",
                        "user.v4",
                        "save-bad",
                        "other",
                        "session.1_00",
                        1,
                        "T",
                        "bars",
                        "{}",
                        "{}",
                        "{}",
                        now,
                        now,
                    ),
                )

        # Deleting user cascades all three new tables.
        with db.transaction() as conn:
            conn.execute("DELETE FROM users WHERE user_id = ?", ("user.v4",))
            for table in ("formula_recall_state", "formula_recall_attempts", "saved_widgets"):
                assert conn.fetch_all(f"SELECT 1 FROM {table} WHERE user_id = ?", ("user.v4",)) == []
    finally:
        db.close()
