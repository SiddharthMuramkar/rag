"""What a learner once mixed up is written down, and can only move forward: open, looked at again, settled."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest

from core.loader import load_curriculum
from persistence.db import Connection, Database
from persistence.migrator import apply_migrations
from persistence.misconception_repo import MisconceptionRepository
from persistence.seed import seed_baseline_rows


def test_a_mix_up_is_open_then_looked_at_then_settled_and_its_sql_also_works_on_postgres() -> None:
    catalog = load_curriculum()
    db = Database("sqlite:///:memory:")
    try:
        apply_migrations(db)
        seed_baseline_rows(db, catalog.tracks, catalog.concept_graph, catalog=catalog)
        repo = MisconceptionRepository(db)
        t0 = datetime(2026, 11, 1, 9, 0, tzinfo=UTC)

        m1 = repo.record_misconception(
            user_id="u_misc",
            concept_id="concept.accrual_vs_cash",
            source_kind="assessment_item",
            source_id="item.accrual_01",
            summary="Confused accrual revenue timing with cash collection.",
            recorded_at=t0,
        )
        assert m1.state == "active"
        assert m1.resolved_at is None

        # Recording another open misconception on a different concept + querying filters
        m2 = repo.record_misconception(
            user_id="u_misc",
            concept_id="concept.wacc",
            source_kind="lab_trap",
            source_id="trap.wacc_book_weights",
            summary="Used book-value debt/equity weights instead of market weights.",
            recorded_at=t0 + timedelta(minutes=5),
        )
        active_all = repo.list_misconceptions(user_id="u_misc", states=("active",))
        assert [m.misconception_id for m in active_all] == [m2.misconception_id, m1.misconception_id]

        scoped = repo.list_misconceptions(
            user_id="u_misc", states=("active",), concept_ids=("concept.accrual_vs_cash",)
        )
        assert [m.misconception_id for m in scoped] == [m1.misconception_id]

        # Deterministic active -> reviewed -> resolved
        t1 = t0 + timedelta(hours=1)
        reviewed = repo.mark_reviewed(m1.misconception_id, user_id="u_misc", updated_at=t1)
        assert reviewed.state == "reviewed"
        assert reviewed.resolved_at is None

        with pytest.raises(ValueError, match="Cannot transition"):
            repo.transition_state(m1.misconception_id, user_id="u_misc", to_state="active", at=t1)

        t2 = t0 + timedelta(hours=2)
        resolved = repo.mark_resolved(m1.misconception_id, user_id="u_misc", resolved_at=t2)
        assert resolved.state == "resolved"
        assert resolved.resolved_at == t2

        # Backward transitions from resolved are rejected
        with pytest.raises(ValueError, match="Cannot transition"):
            repo.mark_reviewed(m1.misconception_id, user_id="u_misc", updated_at=t2 + timedelta(minutes=1))

        # Re-observing after resolution creates a fresh active record while preserving resolved history
        m1_again = repo.record_misconception(
            user_id="u_misc",
            concept_id="concept.accrual_vs_cash",
            source_kind="lesson_check",
            source_id="beat.1_02_02",
            summary="Counted unearned cash receipt as earned revenue.",
            recorded_at=t2 + timedelta(hours=1),
        )
        assert m1_again.misconception_id != m1.misconception_id
        assert m1_again.state == "active"

        resolved_count = repo.resolve_for_concept(
            user_id="u_misc",
            concept_id="concept.accrual_vs_cash",
            resolved_at=t2 + timedelta(hours=2),
        )
        assert resolved_count == 1
        assert (
            repo.list_misconceptions(user_id="u_misc", states=("active",), concept_ids=("concept.accrual_vs_cash",))
            == []
        )

        # Verify Postgres dialect placeholder adaptation (? -> %s) across all repository SQL paths
        recorded_sql: list[tuple[str, tuple[object, ...]]] = []

        class _FakePgCursor:
            description = (
                ("misconception_id",),
                ("user_id",),
                ("concept_id",),
                ("source_kind",),
                ("source_id",),
                ("summary",),
                ("state",),
                ("created_at",),
                ("updated_at",),
                ("resolved_at",),
            )
            rowcount = 1

            def __init__(self) -> None:
                self._row: tuple[object, ...] | None = None

            def execute(self, sql: str, params: tuple[object, ...]) -> None:
                recorded_sql.append((sql, params))
                if sql.lstrip().startswith("SELECT"):
                    self._row = (
                        "misc.pg1",
                        "u_pg",
                        "concept.wacc",
                        "lab_trap",
                        "trap.pg",
                        "Book weights used.",
                        "active",
                        t0.isoformat(),
                        t0.isoformat(),
                        None,
                    )

            def fetchone(self) -> tuple[object, ...] | None:
                return self._row

            def fetchall(self) -> list[tuple[object, ...]]:
                return [self._row] if self._row is not None else []

        class _FakePgRaw:
            def cursor(self) -> _FakePgCursor:
                return _FakePgCursor()

        pg_conn = Connection(_FakePgRaw(), "postgres")
        repo.list_misconceptions(
            user_id="u_pg",
            states=("active", "reviewed"),
            concept_ids=("concept.wacc", "concept.balance_sheet"),
            connection=pg_conn,
        )
        repo.mark_reviewed("misc.pg1", user_id="u_pg", updated_at=t1, connection=pg_conn)
        repo.resolve_for_concept(user_id="u_pg", concept_id="concept.wacc", resolved_at=t2, connection=pg_conn)
        repo.resolve_for_concept(
            user_id="u_pg",
            concept_id="concept.wacc",
            resolved_at=t2,
            source_prefix="formula_recall:formula.wacc:",
            connection=pg_conn,
        )
        assert recorded_sql
        for sql, params in recorded_sql:
            assert "?" not in sql, f"Unadapted SQLite placeholder in Postgres SQL: {sql}"
            assert sql.count("%s") == len(params), f"Placeholder/param mismatch: {sql} vs {params}"
    finally:
        db.close()


def test_resolve_for_concept_with_source_prefix_scopes_resolution_cleanly() -> None:
    catalog = load_curriculum()
    db = Database("sqlite:///:memory:")
    try:
        apply_migrations(db)
        seed_baseline_rows(db, catalog.tracks, catalog.concept_graph, catalog=catalog)
        repo = MisconceptionRepository(db)
        t0 = datetime(2026, 11, 2, 10, 0, tzinfo=UTC)

        m_formula = repo.record_misconception(
            user_id="u_prefix",
            concept_id="concept.wacc",
            source_kind="lesson_check",
            source_id="formula_recall:formula.wacc:wacc_trap_book_weights",
            summary="Used book-value weights in WACC recall.",
            recorded_at=t0,
        )
        m_lab = repo.record_misconception(
            user_id="u_prefix",
            concept_id="concept.wacc",
            source_kind="lab_trap",
            source_id="lab.wacc_tax_rate",
            summary="Used effective tax rate instead of marginal tax rate.",
            recorded_at=t0 + timedelta(minutes=2),
        )

        resolved_count = repo.resolve_for_concept(
            user_id="u_prefix",
            concept_id="concept.wacc",
            resolved_at=t0 + timedelta(hours=1),
            source_prefix="formula_recall:formula.wacc:",
        )
        assert resolved_count == 1
        still_open = repo.list_misconceptions(user_id="u_prefix", states=("active",), concept_ids=("concept.wacc",))
        assert [m.misconception_id for m in still_open] == [m_lab.misconception_id]
        settled = repo.list_misconceptions(user_id="u_prefix", states=("resolved",), concept_ids=("concept.wacc",))
        assert [m.misconception_id for m in settled] == [m_formula.misconception_id]
    finally:
        db.close()
