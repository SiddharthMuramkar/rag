"""What a learner does in a practice lab is saved: their company, where they are, what they decided, and that they finished."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from core.domain import DecisionBrief, EvidencePill, LabSessionState, LabVerdict, TrapOutcome
from core.loader import load_curriculum
from persistence.db import Connection, Database
from persistence.lab_repo import LabRepository
from persistence.migrator import apply_migrations
from persistence.seed import seed_baseline_rows


def _sample_brief(
    *,
    brief_id: str,
    user_id: str,
    lab_id: str,
    class_number: int,
    ticker: str = "COST",
    peer_ticker: str = "WMT",
    primary_call: str = "Membership fees generate durable operating cash margin",
    falsifier: str = "If renewal rates fall below 90% or fee revenue declines YoY",
    is_baseline_snapshot: bool = False,
    created_at: datetime | None = None,
) -> DecisionBrief:
    ts = created_at or datetime(2026, 11, 1, 10, 0, tzinfo=UTC)
    return DecisionBrief(
        brief_id=brief_id,
        user_id=user_id,
        lab_id=lab_id,
        class_number=class_number,
        ticker=ticker,
        peer_ticker=peer_ticker,
        verdict=LabVerdict(
            primary_call=primary_call,
            secondary_call="Inventory turns offset thin merchandise gross margins",
            is_baseline_snapshot=is_baseline_snapshot,
        ),
        evidence_pills=[
            EvidencePill(label="Operating margin", computed_path="/computed/operating_margin", formatted_value="3.7%"),
            EvidencePill(label="Cash conversion", computed_path="/computed/cash_conversion", formatted_value="112%"),
        ],
        falsifier=falsifier,
        trap_outcomes=[
            TrapOutcome(
                trap_id="trap.1_1_cost_margin",
                concept_id="concept.income_statement",
                severity="opinion_stress",
                status="clear",
                note="Distinguished membership fee profit pool from merchandise gross margin.",
            )
        ],
        revision_count=0,
        created_at=ts,
        updated_at=ts,
    )


def test_a_practice_is_saved_and_read_back_and_its_sql_also_works_on_postgres() -> None:
    catalog = load_curriculum()
    db = Database("sqlite:///:memory:")
    try:
        apply_migrations(db)
        seed_baseline_rows(db, catalog.tracks, catalog.concept_graph, catalog=catalog)
        repo = LabRepository(db)

        user_id = "learner_lab_repo"
        t0 = datetime(2026, 11, 1, 9, 0, tzinfo=UTC)
        t1 = t0 + timedelta(days=5)

        assert repo.get_anchor_company(user_id) is None
        first_anchor = repo.save_anchor_company(user_id=user_id, ticker="COST", now=t0)
        assert first_anchor.ticker == "COST"
        assert first_anchor.selected_at == t0
        assert first_anchor.updated_at == t0

        switched = repo.save_anchor_company(user_id=user_id, ticker="MSFT", now=t1)
        assert switched.ticker == "MSFT"
        assert switched.selected_at == t0
        assert switched.updated_at == t1
        loaded_anchor = repo.get_anchor_company(user_id)
        assert loaded_anchor == switched

        brief_1 = _sample_brief(
            brief_id="brief.cost_1_1",
            user_id=user_id,
            lab_id="lab.1_1_statement_detective",
            class_number=1,
            ticker="COST",
            created_at=t0,
        )
        brief_2 = _sample_brief(
            brief_id="brief.msft_1_2",
            user_id=user_id,
            lab_id="lab.1_2_cash_reality",
            class_number=1,
            ticker="MSFT",
            peer_ticker="ORCL",
            primary_call="Cloud backlog and free cash flow outpace GAAP depreciation drag",
            created_at=t1,
        )
        repo.save_decision_brief(brief_1)
        repo.save_decision_brief(brief_2)

        all_briefs = repo.list_decision_briefs(user_id=user_id)
        assert [b.brief_id for b in all_briefs] == ["brief.cost_1_1", "brief.msft_1_2"]
        msft_briefs = repo.list_decision_briefs(user_id=user_id, ticker="MSFT")
        assert [b.brief_id for b in msft_briefs] == ["brief.msft_1_2"]
        assert msft_briefs[0].evidence_pills[0].formatted_value == "3.7%"

        state = LabSessionState(
            user_id=user_id,
            lab_id="lab.1_2_cash_reality",
            anchor_ticker="MSFT",
            peer_ticker="ORCL",
            phase="defend",
            status="in_progress",
            visual_state={"selected_lines": ["revenue", "cfo"]},
            draft_brief=brief_2,
            updated_at=t1,
        )
        repo.save_lab_session(state)
        loaded_state = repo.get_lab_session(user_id=user_id, lab_id="lab.1_2_cash_reality")
        assert loaded_state == state

        repo.record_lab_completion(
            user_id=user_id,
            lab_id="lab.1_2_cash_reality",
            brief_id=brief_2.brief_id,
            completed_at=t1,
        )
        assert repo.list_completed_lab_ids(user_id=user_id) == {"lab.1_2_cash_reality"}

        # Postgres dialect placeholder adaptation check (? -> %s)
        recorded_sql: list[tuple[str, tuple[object, ...]]] = []

        class _FakePgCursor:
            description: tuple[tuple[str], ...] = ()
            rowcount = 1

            def __init__(self) -> None:
                self._row: tuple[object, ...] | None = None

            def execute(self, sql: str, params: tuple[object, ...]) -> None:
                recorded_sql.append((sql, params))
                if "SELECT user_id FROM decision_briefs" in sql:
                    self.description = (("user_id",),)
                    self._row = ("u_pg",)
                else:
                    self.description = ()
                    self._row = None

            def fetchone(self) -> tuple[object, ...] | None:
                return self._row

            def fetchall(self) -> list[object]:
                return []

        class _FakePgRaw:
            def cursor(self) -> _FakePgCursor:
                return _FakePgCursor()

        pg_conn = Connection(_FakePgRaw(), "postgres")
        repo.save_anchor_company(user_id="u_pg", ticker="COST", now=t0, connection=pg_conn)
        repo.save_decision_brief(brief_1.model_copy(update={"user_id": "u_pg"}), connection=pg_conn)
        repo.list_decision_briefs(user_id="u_pg", ticker="COST", connection=pg_conn)
        repo.record_lab_completion(
            user_id="u_pg",
            lab_id="lab.1_1_statement_detective",
            brief_id=brief_1.brief_id,
            completed_at=t0,
            connection=pg_conn,
        )
        assert recorded_sql
        for sql, params in recorded_sql:
            assert "?" not in sql, f"Unadapted SQLite placeholder in Postgres SQL: {sql}"
            assert sql.count("%s") == len(params), f"Placeholder/param mismatch: {sql} vs {params}"
    finally:
        db.close()
