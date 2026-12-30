"""Formula Vault API, 4-stage tap-only active recall, commutative Parsons AST, idempotency, and backfill tests."""

from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

import psycopg
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from psycopg._queries import PostgresQuery

from api.app import create_app
from api.formula_vault import router as formula_vault_router
from core.domain import FORMULA_DECAY_WINDOWS_DAYS, FormulaId
from core.formulas import WACC_FORMULA_ID, get_formula_entry, index_lesson_formulas
from mastery.formula_recall import _parsons_matches
from persistence.db import Connection
from persistence.formula_repo import FormulaRepository
from persistence.progression import record_session_completion


@pytest.fixture
def vault_app() -> Iterator[FastAPI]:
    app = create_app(":memory:")
    app.include_router(formula_vault_router)
    yield app
    app.state.db.close()


def _unlock(app: FastAPI, user_id: str, formula_id: FormulaId, *, due_delta_days: int = -1) -> None:
    now = datetime.now(UTC)
    sid, _, formula = index_lesson_formulas(app.state.lessons)[formula_id]
    FormulaRepository(app.state.db).unlock_formula(
        user_id=user_id,
        formula_id=formula_id,
        concept_id=formula.concept_id,
        session_id=sid,
        unlocked_at=now - timedelta(days=5),
        next_due_at=now + timedelta(days=due_delta_days),
    )


def test_locked_formula_returns_404_everywhere(vault_app: FastAPI) -> None:
    headers = {"x-learner-id": "u.locked"}
    with TestClient(vault_app) as client:
        assert client.get("/api/vault/formulas", headers=headers).json()["unlocked_count"] == 0
        assert (
            client.patch(f"/api/vault/formulas/{WACC_FORMULA_ID}", headers=headers, json={"pinned": True}).status_code
            == 404
        )
        assert client.get(f"/api/vault/formulas/{WACC_FORMULA_ID}/recall", headers=headers).status_code == 404
        resp = client.post(
            f"/api/vault/formulas/{WACC_FORMULA_ID}/recall/submit",
            headers=headers,
            json={
                "client_attempt_id": "att_locked",
                "recall_cycle": 0,
                "stage": "cloze",
                "prompt_id": "wacc_cloze_1",
                "choice_id": "a",
            },
        )
        assert resp.status_code == 404


def test_lazy_backfill_caps_due_now_staggers_rest_and_supports_filters_and_pinning(vault_app: FastAPI) -> None:
    headers = {"x-learner-id": "u.vault"}
    for sid in (
        "session.1_01_financial_statements_overview",
        "session.1_02_income_statements",
        "session.1_03_balance_sheets",
        "session.1_04_cashflow_statements",
        "session.1_06_financial_ratios",
        "session.4_13_hurdle_rates_weights_and_wacc",
    ):
        record_session_completion(
            vault_app.state.db, user_id="u.vault", session_id=sid, completion_kind="lesson_completed"
        )

    with TestClient(vault_app) as client:
        res1 = client.get("/api/vault/formulas", headers=headers)
        res2 = client.get("/api/vault/formulas", headers=headers)
        assert res1.status_code == 200 and res2.status_code == 200
        body = res1.json()
        assert body["unlocked_count"] >= 7
        assert body["due_count"] == 3
        assert len(res2.json()["items"]) == body["unlocked_count"]

        due_only = client.get("/api/vault/formulas?due_only=true", headers=headers).json()
        assert len(due_only["items"]) == 3 and all(it["is_due"] for it in due_only["items"])

        wacc_only = client.get("/api/vault/formulas?track_id=track.4_corporate_finance&q=WACC", headers=headers).json()
        assert [it["formula"]["id"] for it in wacc_only["items"]] == [WACC_FORMULA_ID]

        pinned = client.patch(f"/api/vault/formulas/{WACC_FORMULA_ID}", headers=headers, json={"pinned": True})
        assert pinned.status_code == 200 and pinned.json()["state"]["pinned"] is True
        pinned_list = client.get("/api/vault/formulas?status=pinned", headers=headers).json()
        assert [it["formula"]["id"] for it in pinned_list["items"]] == [WACC_FORMULA_ID]
        assert client.get("/api/vault/formulas?status=practiced", headers=headers).json()["items"] == []


def test_recall_prompts_never_leak_answers_and_all_five_stages_grade_end_to_end(vault_app: FastAPI) -> None:
    headers = {"x-learner-id": "u.stages"}
    _unlock(vault_app, "u.stages", WACC_FORMULA_ID, due_delta_days=-2)
    entry = get_formula_entry(WACC_FORMULA_ID)
    assert entry is not None

    leaked_keys = {"correct_choice_id", "accepted_orders", "flawed_segment_id", "correct_fix_id", "correct_formula_id"}
    with TestClient(vault_app) as client:
        # 1. Cloze stage (auto at review_stage=0)
        p_cloze = client.get(f"/api/vault/formulas/{WACC_FORMULA_ID}/recall", headers=headers).json()
        assert p_cloze["stage"] == "cloze" and p_cloze["recall_cycle"] == 0
        assert not (leaked_keys & set(p_cloze))
        cl_def = next(c for c in entry.cloze_prompts if c.prompt_id == p_cloze["prompt_id"])
        r1 = client.post(
            f"/api/vault/formulas/{WACC_FORMULA_ID}/recall/submit",
            headers=headers,
            json={
                "client_attempt_id": "att_cloze_1",
                "recall_cycle": 0,
                "stage": "cloze",
                "prompt_id": cl_def.prompt_id,
                "choice_id": cl_def.correct_choice_id,
            },
        )
        assert r1.status_code == 200
        d1 = r1.json()
        assert d1["passed"] is True and d1["next_review_stage"] == 1 and d1["recall_cycle"] == 1

        # 2. Parsons stage with commutative AST swap (`E/(D+E) × Ke + D/(D+E) × Kd(1-t)` == swapped terms)
        p_parsons = client.get(f"/api/vault/formulas/{WACC_FORMULA_ID}/recall?stage=parsons", headers=headers).json()
        assert p_parsons["stage"] == "parsons" and not (leaked_keys & set(p_parsons))
        pa_def = next(p for p in entry.parsons_prompts if p.prompt_id == p_parsons["prompt_id"])
        # Commutative swap across `+` and `×` in WACC frame: `[___] × Ke + [___] × [___]`
        swapped = ["Market E/(D+E)", "Kd × (1 − t)", "Market D/(D+E)"]
        assert _parsons_matches(swapped, pa_def.accepted_orders, pa_def.formula_frame)
        # Non-commutative FCF (`OCF − CapEx`) rejects swapped operands
        fcf_entry = get_formula_entry("formula.free_cash_flow")
        assert fcf_entry is not None
        fcf_p = fcf_entry.parsons_prompts[0]
        assert _parsons_matches(fcf_p.accepted_orders[0], fcf_p.accepted_orders, fcf_p.formula_frame)
        assert not _parsons_matches(
            list(reversed(fcf_p.accepted_orders[0])), fcf_p.accepted_orders, fcf_p.formula_frame
        )

        r2 = client.post(
            f"/api/vault/formulas/{WACC_FORMULA_ID}/recall/submit",
            headers=headers,
            json={
                "client_attempt_id": "att_parsons_1",
                "recall_cycle": 1,
                "stage": "parsons",
                "prompt_id": pa_def.prompt_id,
                "slot_tiles": swapped,
            },
        )
        assert r2.status_code == 200 and r2.json()["passed"] is True and r2.json()["recall_cycle"] == 2

        # 3. Trap stage: miss logs active misconception; auto-stage routes back to trap; pass resolves misconception
        p_trap = client.get(f"/api/vault/formulas/{WACC_FORMULA_ID}/recall?stage=trap", headers=headers).json()
        tr_def = next(t for t in entry.trap_prompts if t.prompt_id == p_trap["prompt_id"])
        wrong_seg = next(s.id for s in tr_def.segments if s.id != tr_def.flawed_segment_id)
        r3_miss = client.post(
            f"/api/vault/formulas/{WACC_FORMULA_ID}/recall/submit",
            headers=headers,
            json={
                "client_attempt_id": "att_trap_miss",
                "recall_cycle": 2,
                "stage": "trap",
                "prompt_id": tr_def.prompt_id,
                "flawed_segment_id": wrong_seg,
                "fix_id": tr_def.correct_fix_id,
            },
        )
        assert (
            r3_miss.status_code == 200
            and r3_miss.json()["passed"] is False
            and r3_miss.json()["next_review_stage"] == 0
        )
        assert vault_app.state.misconception_repo.list_misconceptions(user_id="u.stages", states=("active",))

        p_auto_trap = client.get(f"/api/vault/formulas/{WACC_FORMULA_ID}/recall", headers=headers).json()
        assert p_auto_trap["stage"] == "trap" and p_auto_trap["prompt_id"] == tr_def.prompt_id
        r3_pass = client.post(
            f"/api/vault/formulas/{WACC_FORMULA_ID}/recall/submit",
            headers=headers,
            json={
                "client_attempt_id": "att_trap_pass",
                "recall_cycle": 3,
                "stage": "trap",
                "prompt_id": tr_def.prompt_id,
                "flawed_segment_id": tr_def.flawed_segment_id,
                "fix_id": tr_def.correct_fix_id,
            },
        )
        assert r3_pass.status_code == 200 and r3_pass.json()["passed"] is True
        assert r3_pass.json()["resolved_misconception"] is True
        assert vault_app.state.misconception_repo.list_misconceptions(user_id="u.stages", states=("active",)) == []

        # 4. Transfer stage: Disney Nov 2013 WACC receipt scene
        p_transfer = client.get(f"/api/vault/formulas/{WACC_FORMULA_ID}/recall?stage=transfer", headers=headers).json()
        assert p_transfer["stage"] == "transfer" and p_transfer["ticker"] == "DIS"
        assert p_transfer["fiscal_period"] == "Nov 2013" and p_transfer["transfer_scene"] is not None
        tw_def = next(w for w in entry.transfer_widgets if w.prompt_id == p_transfer["prompt_id"])
        r4 = client.post(
            f"/api/vault/formulas/{WACC_FORMULA_ID}/recall/submit",
            headers=headers,
            json={
                "client_attempt_id": "att_transfer_1",
                "recall_cycle": 4,
                "stage": "transfer",
                "prompt_id": tw_def.prompt_id,
                "choice_id": tw_def.correct_choice_id,
                "ticker": "DIS",
            },
        )
        assert r4.status_code == 200 and r4.json()["passed"] is True and r4.json()["recall_cycle"] == 5

        # 5. Interleaved Discrimination auto-prepends when >= 2 confusable formulas unlocked & due_count >= 2
        _unlock(vault_app, "u.disc", "formula.roic", due_delta_days=-1)
        _unlock(vault_app, "u.disc", "formula.roe", due_delta_days=-1)
        disc_headers = {"x-learner-id": "u.disc"}
        p_disc = client.get("/api/vault/formulas/formula.roic/recall", headers=disc_headers).json()
        assert p_disc["stage"] == "discriminate" and p_disc["recall_cycle"] == 0
        roic_entry = get_formula_entry("formula.roic")
        assert roic_entry is not None
        di_def = next(d for d in roic_entry.discrimination_prompts if d.prompt_id == p_disc["prompt_id"])
        r_disc = client.post(
            "/api/vault/formulas/formula.roic/recall/submit",
            headers=disc_headers,
            json={
                "client_attempt_id": "att_disc_1",
                "recall_cycle": 0,
                "stage": "discriminate",
                "prompt_id": di_def.prompt_id,
                "discriminate_formula_id": di_def.correct_formula_id,
            },
        )
        assert r_disc.status_code == 200 and r_disc.json()["passed"] is True and r_disc.json()["recall_cycle"] == 1
        p_after = client.get("/api/vault/formulas/formula.roic/recall", headers=disc_headers).json()
        assert p_after["stage"] == "cloze" and p_after["recall_cycle"] == 1


def test_escape_hatch_idempotency_stale_cycle_and_stale_prompt(vault_app: FastAPI) -> None:
    headers = {"x-learner-id": "u.race"}
    _unlock(vault_app, "u.race", WACC_FORMULA_ID, due_delta_days=-1)
    # Seed solid mastery on concept.wacc to verify reveal=True never demotes solid
    at = datetime.now(UTC)
    with vault_app.state.db.transaction() as conn:
        iso = at.isoformat()
        conn.execute(
            "INSERT OR IGNORE INTO users (user_id, created_at, updated_at) VALUES (?, ?, ?)", ("u.race", iso, iso)
        )
        conn.execute(
            "INSERT INTO assessments (assessment_id, user_id, session_id, items_json, frozen, created_at) "
            "VALUES ('asmt.wacc', 'u.race', 'session.4_13_hurdle_rates_weights_and_wacc', '[]', 1, ?)",
            (iso,),
        )
        conn.execute(
            "INSERT INTO attempts (attempt_id, assessment_id, user_id, session_id, status, started_at) "
            "VALUES ('att.wacc', 'asmt.wacc', 'u.race', 'session.4_13_hurdle_rates_weights_and_wacc', 'submitted', ?)",
            (iso,),
        )
    vault_app.state.mastery_repo.record_assessment_evidence(
        user_id="u.race",
        concept_id="concept.wacc",
        passed=True,
        attempt_id="att.wacc",
        item_id="item.4_13_t1",
        source_id="asmt.wacc",
        summary="Passed WACC test.",
        recorded_at=at,
    )

    entry = get_formula_entry(WACC_FORMULA_ID)
    assert entry is not None
    prompt_id = entry.cloze_prompts[0].prompt_id
    with TestClient(vault_app) as client:
        # Unknown prompt_id -> 409 prompt_stale
        stale_prompt = client.post(
            f"/api/vault/formulas/{WACC_FORMULA_ID}/recall/submit",
            headers=headers,
            json={
                "client_attempt_id": "att_bad_prompt",
                "recall_cycle": 0,
                "stage": "cloze",
                "prompt_id": "deleted_prompt_id",
                "choice_id": "a",
            },
        )
        assert stale_prompt.status_code == 409 and stale_prompt.json()["detail"]["error"] == "prompt_stale"

        # Missing required stage field -> 422
        invalid_sub = client.post(
            f"/api/vault/formulas/{WACC_FORMULA_ID}/recall/submit",
            headers=headers,
            json={
                "client_attempt_id": "att_missing_choice",
                "recall_cycle": 0,
                "stage": "cloze",
                "prompt_id": prompt_id,
            },
        )
        assert invalid_sub.status_code == 422

        # Reveal escape hatch -> resets stage=0, next_due=+3d, keeps solid mastery
        payload = {
            "client_attempt_id": "att_reveal_1",
            "recall_cycle": 0,
            "stage": "cloze",
            "prompt_id": prompt_id,
            "reveal": True,
        }
        first = client.post(f"/api/vault/formulas/{WACC_FORMULA_ID}/recall/submit", headers=headers, json=payload)
        assert first.status_code == 200
        d_first = first.json()
        assert d_first["passed"] is False and d_first["revealed_first"] is True
        assert d_first["next_review_stage"] == 0 and d_first["recall_cycle"] == 1
        next_due = datetime.fromisoformat(d_first["next_due_at"])
        assert timedelta(days=FORMULA_DECAY_WINDOWS_DAYS[0] - 1) < (next_due - at) < timedelta(days=4)
        assert vault_app.state.mastery_repo.get_mastery("u.race")["concept.wacc"].level == "solid"

        # Retry identical client_attempt_id -> idempotent 200, no double increment
        retry = client.post(f"/api/vault/formulas/{WACC_FORMULA_ID}/recall/submit", headers=headers, json=payload)
        assert retry.status_code == 200 and retry.json()["recall_cycle"] == 1
        state = FormulaRepository(vault_app.state.db).get_state("u.race", WACC_FORMULA_ID)
        assert state is not None and state.recall_count == 1

        # Second tab sends a NEW client_attempt_id with stale recall_cycle=0 -> 409 cycle_already_completed
        stale_tab = client.post(
            f"/api/vault/formulas/{WACC_FORMULA_ID}/recall/submit",
            headers=headers,
            json={
                "client_attempt_id": "att_second_tab",
                "recall_cycle": 0,
                "stage": "cloze",
                "prompt_id": prompt_id,
                "choice_id": entry.cloze_prompts[0].correct_choice_id,
            },
        )
        assert stale_tab.status_code == 409 and stale_tab.json()["detail"]["error"] == "cycle_already_completed"


def test_formula_repository_sql_adapts_cleanly_to_postgres(vault_app: FastAPI, monkeypatch: pytest.MonkeyPatch) -> None:
    statements: list[tuple[str, Any]] = []
    real = Connection.execute

    def _spy(self: Connection, sql: str, params: Any = ()) -> Any:
        statements.append((sql, params))
        return real(self, sql, params)

    monkeypatch.setattr(Connection, "execute", _spy)
    repo = FormulaRepository(vault_app.state.db)
    now = datetime(2026, 11, 5, 12, 0, tzinfo=UTC)
    repo.backfill_formulas(
        user_id="u.pg",
        candidates=[(WACC_FORMULA_ID, "concept.wacc", "session.4_13_hurdle_rates_weights_and_wacc", now)],
        now=now,
    )
    repo.set_pinned(user_id="u.pg", formula_id=WACC_FORMULA_ID, pinned=True)
    with vault_app.state.db.transaction() as conn:
        repo.record_attempt_in_tx(
            conn,
            user_id="u.pg",
            formula_id=WACC_FORMULA_ID,
            expected_cycle=0,
            client_attempt_id="att_pg_1",
            stage="cloze",
            prompt_id="wacc_cloze_1",
            passed=True,
            revealed_first=False,
            misconception_tag=None,
            ticker="DIS",
            next_review_stage=1,
            next_due_at=now + timedelta(days=10),
            submitted_at=now,
        )
    repo.load_backfill_sources("u.pg")
    repo.get_anchor_ticker("u.pg")

    pg = Connection(None, "postgres")
    assert len(statements) >= 8
    for sql, params in statements:
        adapted = pg._adapt_sql(sql)
        assert "?" not in adapted
        query = PostgresQuery(psycopg.adapt.Transformer())
        query.convert(adapted, params)
        assert len(query.params or []) == len(params), sql
