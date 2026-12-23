"""Security P0 adversarial regression suite: finance bounds, SQLi, IDOR, and the dev gate.

- `core/finance/` bounds, overflow, NaN/Inf, `spread_years` cap, `maturity_years` cap, `1e-320` revenue.
- `persistence/db.py` Postgres SQL `?`/`%` literal preservation across quotes/comments/dollar-tags & SQLi resistance.
- Cross-user isolation (IDOR) under signed HMAC identity on `/api/classroom/*`, `/api/labs/briefs`, `/api/mastery`
  and `/api/assessment/{id}/*`.
- Non-maintainer `404` concealment across every `/api/dev/*` endpoint + hosted `VERCEL_ENV` blocking offline auth bypass.
"""

from __future__ import annotations

import hmac
import math
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.app import create_app
from core.domain import DecisionBrief, EvidencePill, LabVerdict, TrapOutcome
from core.finance.adjustments import (
    MAX_LEASE_SPREAD_YEARS,
    compute_accounting_ratios,
    compute_lease_capitalization,
)
from core.finance.revenue_stress import compute_revenue_stress
from core.finance.tvm_bonds import MAX_MATURITY_YEARS, discount_cash_flows, price_bond
from persistence.db import Database, _adapt_postgres_sql
from persistence.progression import set_unlock_all

_HMAC_SECRET = "p0-regression-hmac-secret-test-only"
_MAINTAINER_ID = "user_p0_maintainer"
_USER_A = "user_p0_learner_alpha"
_USER_B = "user_p0_learner_beta"


def _sign(user_id: str, secret: str = _HMAC_SECRET) -> dict[str, str]:
    sig = hmac.digest(secret.encode("utf-8"), user_id.encode("utf-8"), "sha256").hex()
    return {"x-learner-id": user_id, "x-learner-sig": sig}


def _assert_all_floats_finite(obj: Any) -> None:
    if isinstance(obj, float):
        assert math.isfinite(obj), f"Expected finite float, got {obj!r}"
    elif isinstance(obj, dict):
        for v in obj.values():
            _assert_all_floats_finite(v)
    elif isinstance(obj, (list, tuple)):
        for item in obj:
            _assert_all_floats_finite(item)


class _NoLlmModelPort:
    """Fails immediately if any non-LLM security regression path tries to call an LLM."""

    def run_structured(self, **_kwargs: Any) -> Any:
        raise AssertionError("LLM ModelPort must never be called during P0 security regression tests")


@pytest.fixture(scope="module")
def security_app(tmp_path_factory: pytest.TempPathFactory) -> Iterator[FastAPI]:
    db_path = tmp_path_factory.mktemp("security_p0") / "security_p0.sqlite3"
    with pytest.MonkeyPatch.context() as mp:
        mp.setenv("RAGBOT_OFFLINE", "1")
        mp.delenv("VERCEL_ENV", raising=False)
        app = create_app(database_dsn=f"sqlite:///{db_path}", model_port=_NoLlmModelPort())  # type: ignore[arg-type]
    yield app
    app.state.db.close()


@pytest.fixture()
def hosted_client(security_app: FastAPI, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    """TestClient configured in hosted HMAC-authenticated mode (no offline bypass)."""
    monkeypatch.delenv("RAGBOT_OFFLINE", raising=False)
    monkeypatch.delenv("VERCEL_ENV", raising=False)
    monkeypatch.setenv("RAGBOT_BFF_HMAC_SECRET", _HMAC_SECRET)
    monkeypatch.setenv("RAGBOT_MAINTAINER_IDS", _MAINTAINER_ID)
    return TestClient(security_app)


# ---------------------------------------------------------------------------
# 1. core/finance/ bounds, overflow, NaN/Inf, 1e-320 revenue
# ---------------------------------------------------------------------------


class TestFinanceBoundsAndFiniteness:
    """Adversarial numeric bounds, overflow, subnormal, and NaN/Inf invariants in core/finance/."""

    @pytest.mark.parametrize(
        ("annual", "thereafter"),
        [
            ([1e-6], 1e12),
            ([1e-300], 1e300),  # ratio overflows to +inf
            ([1.0], 1e308),  # huge finite ratio
        ],
    )
    def test_lease_spread_years_excessive_ratio_fails_closed(self, annual: list[float], thereafter: float) -> None:
        with pytest.raises(ValueError, match=str(MAX_LEASE_SPREAD_YEARS)):
            compute_lease_capitalization(
                annual,
                pre_tax_cost_of_debt_pct=5.0,
                thereafter_commitment=thereafter,
            )

    @pytest.mark.parametrize(
        ("annual", "thereafter", "expected_spread"),
        [
            ([20.0], 1000.0, MAX_LEASE_SPREAD_YEARS),  # exact upper bound
            ([0.0, 0.0], 500.0, 1),  # zero average base
        ],
    )
    def test_lease_spread_years_valid_boundary_is_bounded_and_finite(
        self, annual: list[float], thereafter: float, expected_spread: int
    ) -> None:
        result = compute_lease_capitalization(
            annual,
            pre_tax_cost_of_debt_pct=5.0,
            thereafter_commitment=thereafter,
        )
        assert result.spread_years_after == expected_spread
        assert 1 <= result.spread_years_after <= MAX_LEASE_SPREAD_YEARS
        assert len(result.annual_commitments) == len(annual) + result.spread_years_after
        assert math.isfinite(result.pv_leases)
        assert math.isfinite(result.adjusted_debt)
        assert math.isfinite(result.adjusted_ebit)

    def test_lease_capitalization_extreme_discount_rate_does_not_overflow(self) -> None:
        result = compute_lease_capitalization(
            [100.0, 100.0, 100.0],
            pre_tax_cost_of_debt_pct=1e6,
            thereafter_commitment=500.0,
        )
        assert math.isfinite(result.pv_leases)
        assert result.pv_leases >= 0.0

    @pytest.mark.parametrize("bad", [float("nan"), float("inf"), float("-inf"), -1.0])
    def test_lease_capitalization_rejects_non_finite_and_negative_inputs(self, bad: float) -> None:
        with pytest.raises(ValueError):
            compute_lease_capitalization([bad], pre_tax_cost_of_debt_pct=5.0)
        with pytest.raises(ValueError):
            compute_lease_capitalization([100.0], pre_tax_cost_of_debt_pct=bad)
        with pytest.raises(ValueError):
            compute_lease_capitalization([100.0], pre_tax_cost_of_debt_pct=5.0, thereafter_commitment=bad)
        with pytest.raises(ValueError):
            compute_lease_capitalization([100.0], pre_tax_cost_of_debt_pct=5.0, hidden_finance_lease_liability=bad)
        with pytest.raises(ValueError):
            compute_lease_capitalization([100.0], pre_tax_cost_of_debt_pct=5.0, uncommenced_lease_commitments=bad)
        with pytest.raises(ValueError):
            compute_lease_capitalization(
                [100.0],
                pre_tax_cost_of_debt_pct=5.0,
                post_asc842=True,
                reported_operating_lease_liability=bad,
            )

    @pytest.mark.parametrize("bad_maturity", [0, -1, -100, MAX_MATURITY_YEARS + 1, 10_000_000])
    def test_bond_maturity_years_strictly_bounded(self, bad_maturity: int) -> None:
        with pytest.raises(ValueError, match="maturity_years"):
            price_bond(face_value=1000.0, coupon_rate_pct=5.0, maturity_years=bad_maturity, yield_pct=5.0)

    def test_the_longest_bond_allowed_still_has_a_price(self) -> None:
        longest = price_bond(face_value=1000.0, coupon_rate_pct=5.0, maturity_years=MAX_MATURITY_YEARS, yield_pct=5.0)
        assert longest == pytest.approx(1000.0, abs=0.05)
        with pytest.raises(ValueError, match="cash_flows"):
            discount_cash_flows([1.0] * (MAX_MATURITY_YEARS + 1), 5.0)

    @pytest.mark.parametrize("bad_rate", [-100.0, -100.01, -500.0, float("nan"), float("inf"), float("-inf")])
    def test_a_rate_of_minus_100_percent_or_no_number_at_all_is_refused(self, bad_rate: float) -> None:
        with pytest.raises(ValueError):
            discount_cash_flows([100.0, 100.0], bad_rate)
        with pytest.raises(ValueError):
            price_bond(face_value=1000.0, coupon_rate_pct=5.0, maturity_years=5, yield_pct=bad_rate)

    def test_numbers_too_big_or_too_small_never_turn_into_infinity(self) -> None:
        for bad in (float("nan"), float("inf"), float("-inf")):
            with pytest.raises(ValueError):
                discount_cash_flows([100.0, bad], 5.0)
            with pytest.raises(ValueError):
                price_bond(face_value=bad, coupon_rate_pct=5.0, maturity_years=5, yield_pct=5.0)
        # A rate so high that the money is worth nothing today is fine: it's just zero.
        assert discount_cash_flows([0.0] * 99 + [1000.0], 1e6) == 0.0
        # A total that no longer fits in a number is refused.
        with pytest.raises(OverflowError):
            discount_cash_flows([1e308, 1e308], 0.0)
        with pytest.raises(OverflowError):
            price_bond(face_value=1e308, coupon_rate_pct=50.0, maturity_years=5, yield_pct=0.0)

    def test_subnormal_1e_minus_320_revenue_never_overflows_or_divides_by_zero(self) -> None:
        tiny_rev = 1e-320
        assert tiny_rev > 0.0  # IEEE-754 subnormal positive float

        ratios = compute_accounting_ratios(
            revenue=tiny_rev,
            ebit=50.0,
            net_income=30.0,
            depreciation=10.0,
            interest_expense=tiny_rev,
            tax_rate=0.25,
            book_equity=tiny_rev,
            total_debt=0.0,
            cash=0.0,
            current_assets=100.0,
            accounts_receivable=20.0,
            current_liabilities=tiny_rev,
        )
        assert ratios.operating_margin_pct is None
        assert ratios.roe_pct is None
        assert ratios.interest_coverage is None
        assert ratios.current_ratio is None
        assert ratios.quick_ratio is None
        _assert_all_floats_finite(ratios.__dict__)

        stress = compute_revenue_stress(revenue=tiny_rev, variable_costs=0.0, fixed_costs=100.0, shock_pct=-20.0)
        assert stress.base_operating_margin_pct is None
        assert stress.stressed_operating_margin_pct is None
        _assert_all_floats_finite(stress.__dict__)


# ---------------------------------------------------------------------------
# 2. persistence/db.py SQL injection & ?/% literal preservation
# ---------------------------------------------------------------------------


class TestPersistenceDbSqlSafety:
    """Postgres SQL placeholder translation preserves literals/comments and SQLite binding resists SQLi."""

    def test_adapt_postgres_sql_preserves_question_and_escapes_percent_literals(self) -> None:
        cases = [
            # Single-quoted string literal with ? and %
            (
                "SELECT * FROM t WHERE note = 'why? 100%' AND id = ?",
                "SELECT * FROM t WHERE note = 'why? 100%%' AND id = %s",
            ),
            # Escaped single quotes inside string literal
            (
                "SELECT * FROM t WHERE note = 'it''s? 50%' AND id = ?",
                "SELECT * FROM t WHERE note = 'it''s? 50%%' AND id = %s",
            ),
            # Postgres E-string with backslash-escaped quote followed by ?
            (
                r"SELECT * FROM t WHERE note = E'escaped \' quote ? 25%' AND id = ?",
                r"SELECT * FROM t WHERE note = E'escaped \' quote ? 25%%' AND id = %s",
            ),
            # Double-quoted identifier containing ? and %
            (
                'SELECT "col?%" FROM t WHERE id = ?',
                'SELECT "col?%%" FROM t WHERE id = %s',
            ),
            # Single-line comment with ? and % followed by real placeholder
            (
                "SELECT * FROM t -- keep ? and 90% in comment\nWHERE id = ?",
                "SELECT * FROM t -- keep ? and 90%% in comment\nWHERE id = %s",
            ),
            # Nested block comments with ? and %
            (
                "SELECT /* outer ? /* inner ? 50% */ still ? */ * FROM t WHERE id = ? AND label LIKE '%foo%'",
                "SELECT /* outer ? /* inner ? 50%% */ still ? */ * FROM t WHERE id = %s AND label LIKE '%%foo%%'",
            ),
            # Dollar-quoted string preserving ? and escaping %
            (
                "SELECT $tag$keep ? and 100% literal$tag$ FROM t WHERE id = ?",
                "SELECT $tag$keep ? and 100%% literal$tag$ FROM t WHERE id = %s",
            ),
        ]
        for src, expected in cases:
            assert _adapt_postgres_sql(src) == expected

    def test_adapt_postgres_sql_blocks_sqlite_insert_or_but_allows_it_in_literals(self) -> None:
        for verb in ("REPLACE", "IGNORE", "ABORT", "FAIL", "ROLLBACK"):
            with pytest.raises(ValueError, match="ON CONFLICT"):
                _adapt_postgres_sql(f"INSERT OR {verb} INTO t (id) VALUES (?)")

        # Inside string literal or comment: must NOT falsely reject
        adapted_literal = _adapt_postgres_sql("SELECT 'INSERT OR REPLACE' FROM t WHERE id = ?")
        assert adapted_literal == "SELECT 'INSERT OR REPLACE' FROM t WHERE id = %s"
        adapted_comment = _adapt_postgres_sql("SELECT 1 /* INSERT OR IGNORE */ FROM t WHERE id = ?")
        assert adapted_comment == "SELECT 1 /* INSERT OR IGNORE */ FROM t WHERE id = %s"

    def test_parameterized_queries_resist_sqli_and_preserve_special_chars(self) -> None:
        db = Database(":memory:")
        try:
            with db.transaction() as conn:
                conn.execute("CREATE TABLE notes (id TEXT PRIMARY KEY, owner TEXT NOT NULL, body TEXT NOT NULL)")
                conn.execute("INSERT INTO notes (id, owner, body) VALUES (?, ?, ?)", ("n1", "alice", "secret-alpha"))

            sqli_payloads = [
                "' OR '1'='1' --",
                "'; DROP TABLE notes; --",
                "alice' UNION SELECT id, owner, body FROM notes --",
                "? %s %%s ' \" /* nested */ $tag$?%$tag$",
            ]
            for idx, payload in enumerate(sqli_payloads):
                row_id = f"sqli-{idx}"
                with db.transaction() as conn:
                    # Attempting SQLi in WHERE clause must never match alice's row
                    leaked = conn.fetch_all("SELECT * FROM notes WHERE owner = ?", (payload,))
                    assert leaked == []

                    # Storing adversarial payload preserves exact literal bytes without altering schema
                    conn.execute(
                        "INSERT INTO notes (id, owner, body) VALUES (?, ?, ?)",
                        (row_id, "bob", payload),
                    )
                    stored = conn.fetch_one("SELECT body FROM notes WHERE id = ?", (row_id,))
                    assert stored is not None
                    assert stored["body"] == payload

            # Table and alice's original row remain completely intact
            with db.transaction() as conn:
                alice = conn.fetch_one("SELECT body FROM notes WHERE id = ?", ("n1",))
                assert alice == {"body": "secret-alpha"}
        finally:
            db.close()


# ---------------------------------------------------------------------------
# 3. Cross-user isolation (IDOR) & Non-maintainer 404 on /api/dev/*
# ---------------------------------------------------------------------------


class TestCrossUserIsolationAndAuthGuards:
    """Strict per-user isolation under signed HMAC identity and 404 concealment for /api/dev/*."""

    def test_a_place_in_a_lesson_is_strictly_isolated_across_users(self, hosted_client: TestClient) -> None:
        lesson = "/api/classroom/session.1_00_preview"

        def place(user_id: str) -> tuple[int, dict[str, int]]:
            seen = hosted_client.get(lesson, headers=_sign(user_id))
            assert seen.status_code == 200, seen.text
            return seen.json()["step"], {step: answer["choice"] for step, answer in seen.json()["answers"].items()}

        def save(headers: dict[str, str], step: int, answers: dict[str, int]) -> int:
            body = {"step": step, "answers": answers, "positions": {}}
            return hosted_client.put(f"{lesson}/progress", headers=headers, json=body).status_code

        assert save(_sign(_USER_A), 3, {"1": 0, "2": 1}) == 200
        assert place(_USER_B) == (1, {})
        assert save(_sign(_USER_B), 2, {"1": 2}) == 200
        assert (place(_USER_A), place(_USER_B)) == ((3, {"1": 0, "2": 1}), (2, {"1": 2}))

        # User A's id with user B's signature is nobody.
        forged = {"x-learner-id": _USER_A, "x-learner-sig": _sign(_USER_B)["x-learner-sig"]}
        assert hosted_client.get(lesson, headers=forged).status_code == 401
        assert save(forged, 1, {}) == 401
        assert hosted_client.post(f"{lesson}/finish", headers=forged).status_code == 401

    def test_labs_briefs_strictly_isolated_across_users(self, security_app: FastAPI, hosted_client: TestClient) -> None:
        lab_repo = security_app.state.lab_repo
        now = datetime.now(UTC)
        lab_repo.save_decision_brief(
            DecisionBrief(
                brief_id="brief.p0_isolation_nvda",
                user_id=_USER_A,
                lab_id="lab.1_accounting_quality",
                class_number=1,
                ticker="NVDA",
                peer_ticker="AMD",
                verdict=LabVerdict(
                    primary_call="Cash-backed earnings",
                    secondary_call="Operating cash flow tracks operating income closely across periods.",
                ),
                evidence_pills=[
                    EvidencePill(label="CFO / EBIT", formatted_value="1.15x", computed_path="/computed/cfo_to_ebit"),
                    EvidencePill(
                        label="Gross Margin", formatted_value="72.0%", computed_path="/computed/gross_margin_pct"
                    ),
                ],
                falsifier="If receivables growth outpaces revenue growth for two consecutive quarters.",
                trap_outcomes=[
                    TrapOutcome(
                        trap_id="trap.1_nvda_sbc",
                        concept_id="concept.income_statement",
                        severity="concept_error",
                        status="resolved",
                        note="Flagged SBC cash adjustment.",
                    )
                ],
                revision_count=0,
                created_at=now,
                updated_at=now,
            )
        )

        resp_a = hosted_client.get("/api/labs/briefs", headers=_sign(_USER_A))
        assert resp_a.status_code == 200, resp_a.text
        assert [b["brief_id"] for b in resp_a.json()["briefs"]] == ["brief.p0_isolation_nvda"]

        # User B must not see User A's decisions.
        resp_b = hosted_client.get("/api/labs/briefs", headers=_sign(_USER_B))
        assert resp_b.status_code == 200
        assert resp_b.json() == {"briefs": []}

    def test_ideas_to_look_at_again_are_strictly_isolated_across_users(
        self, security_app: FastAPI, hosted_client: TestClient
    ) -> None:
        security_app.state.mastery_repo.record_lesson_evidence(
            user_id=_USER_A,
            concept_id="concept.income_statement",
            kind="beat_check",
            target_level="working",
            source_id="session.1_02_income_statements",
            summary="User A answered a question about it, long ago.",
            recorded_at=datetime.now(UTC) - timedelta(days=90),
        )

        def due(user_id: str) -> list[str]:
            answer = hosted_client.get("/api/mastery", headers=_sign(user_id))
            assert answer.status_code == 200, answer.text
            return [idea["concept_id"] for idea in answer.json()["due_for_refresh"]]

        assert (due(_USER_A), due(_USER_B)) == (["concept.income_statement"], [])

    def test_assessment_idor_blocked_across_users(self, security_app: FastAPI, hosted_client: TestClient) -> None:
        testable_session = next(s for s in security_app.state.catalog.sessions if s.has_test)
        set_unlock_all(security_app.state.db, user_id=_USER_A, unlock_all=True)

        created = hosted_client.post(
            "/api/assessment/create",
            headers=_sign(_USER_A),
            json={"session_id": testable_session.session_id, "resume_existing": False},
        )
        assert created.status_code == 200, created.text
        payload = created.json()
        aid = payload["assessment_id"]
        first_item_id = payload["items"][0]["item_id"]

        headers_b = _sign(_USER_B)
        assert hosted_client.get(f"/api/assessment/{aid}", headers=headers_b).status_code == 404
        assert (
            hosted_client.post(
                f"/api/assessment/{aid}/save",
                headers=headers_b,
                json={"item_id": first_item_id, "answer": {"choice": "A"}},
            ).status_code
            == 404
        )
        assert hosted_client.post(f"/api/assessment/{aid}/submit", headers=headers_b).status_code == 404
        assert hosted_client.get(f"/api/assessment/{aid}/result", headers=headers_b).status_code == 404

    def test_non_maintainer_gets_404_across_all_dev_endpoints_and_hosted_blocks_offline_flag(
        self, security_app: FastAPI, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.delenv("RAGBOT_OFFLINE", raising=False)
        monkeypatch.delenv("VERCEL_ENV", raising=False)
        monkeypatch.setenv("RAGBOT_BFF_HMAC_SECRET", _HMAC_SECRET)
        monkeypatch.setenv("RAGBOT_MAINTAINER_IDS", _MAINTAINER_ID)
        client = TestClient(security_app)

        bodies = {"/api/dev/retrieval/search": {"text": "operating profit", "concepts": ["concept.income_statement"]}}
        dev_requests = [
            (method.upper(), path.replace("{session_id}", "session.1_00_preview"), bodies.get(path))
            for path, operations in security_app.openapi()["paths"].items()
            for method in operations
            if path.startswith("/api/dev/")
        ]
        assert len(dev_requests) >= 5

        user_headers = _sign(_USER_A)
        maint_headers = _sign(_MAINTAINER_ID)

        for method, path, body in dev_requests:
            # Unauthenticated -> 401
            unauth = client.request(method, path, json=body)
            assert unauth.status_code == 401, f"{method} {path} unauth returned {unauth.status_code}"

            # Signed non-maintainer -> strictly 404 (not 403 or 200)
            denied = client.request(method, path, headers=user_headers, json=body)
            assert denied.status_code == 404, f"{method} {path} non-maintainer returned {denied.status_code}"

        # Signed maintainer can read dev routes
        for path in ("/api/dev/retrieval/meta", "/api/dev/calls"):
            ok = client.get(path, headers=maint_headers)
            assert ok.status_code == 200, f"GET {path} maintainer returned {ok.status_code}"

        # Even if RAGBOT_OFFLINE=1 is accidentally set under VERCEL_ENV=production/preview, auth stays enforced
        for vercel_env in ("production", "preview"):
            monkeypatch.setenv("RAGBOT_OFFLINE", "1")
            monkeypatch.setenv("VERCEL_ENV", vercel_env)
            assert client.get("/api/dev/calls").status_code == 401
            assert client.get("/api/dev/calls", headers=user_headers).status_code == 404
            assert client.get("/api/dev/calls", headers=maint_headers).status_code == 200
