"""Adversarial backend auth, route enumeration, health non-leakage, and cross-user isolation contract tests."""

from __future__ import annotations

import hmac
import json
import re
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
from starlette.requests import Request

from api.app import create_app
from api.identity import require_maintainer, resolve_user_id
from api.retired import OLD_ADDRESSES
from core.domain import DecisionBrief, EvidencePill, LabVerdict, TrapOutcome

_TEST_SECRET = "adversarial-bff-hmac-secret-v2"
_OLD_EXPIRED_SECRET = "retired-bff-hmac-secret-v1"
_MAINTAINER_ID = "user_maintainer_01"
_ORDINARY_USER_ID = "user_learner_ordinary"

_PATH_PARAM_RE = re.compile(r"\{([^}]+)\}")
_PLACEHOLDER_PATH_PARAMS: dict[str, str] = {
    "session_id": "session.1_00_preview",
    "concept_id": "concept.income_statement",
    "assessment_id": "asmt.0000000000000001",
    "rest:path": "session.1_00_preview/start",
}


@dataclass(frozen=True)
class EnumeratedRoute:
    """One concrete (METHOD, path) operation registered on the FastAPI app."""

    method: str
    path: str
    dependency_names: tuple[str, ...]

    def materialize_path(self) -> str:
        """Substitute valid-format path parameter placeholders so routing reaches the endpoint."""

        def _replace(match: re.Match[str]) -> str:
            param_name = match.group(1)
            return _PLACEHOLDER_PATH_PARAMS.get(param_name, "placeholder-id")

        return _PATH_PARAM_RE.sub(_replace, self.path)


def _enumerate_app_routes(app: FastAPI) -> list[EnumeratedRoute]:
    """Programmatically enumerate EVERY HTTP operation registered on ``app`` and verify OpenAPI parity."""
    discovered: list[EnumeratedRoute] = []
    for route in app.routes:
        if isinstance(route, APIRoute):
            dep_names = tuple(d.call.__name__ for d in route.dependant.dependencies if d.call is not None)
            for method in sorted(route.methods or ()):
                if method in {"HEAD", "OPTIONS"}:
                    continue
                discovered.append(EnumeratedRoute(method=method, path=route.path, dependency_names=dep_names))
        elif hasattr(route, "effective_route_contexts"):
            for ctx in route.effective_route_contexts():
                dep_names = tuple(d.call.__name__ for d in ctx.dependant.dependencies if d.call is not None)
                for method in sorted(ctx.methods or ()):
                    if method in {"HEAD", "OPTIONS"}:
                        continue
                    discovered.append(EnumeratedRoute(method=method, path=ctx.path, dependency_names=dep_names))

    discovered.sort(key=lambda item: (item.path, item.method))

    # Cross-check against OpenAPI so no route can silently escape programmatic enumeration. Only the addresses that
    # older pages used are left out of the published list.
    openapi_pairs = sorted((method.upper(), path) for path, ops in app.openapi()["paths"].items() for method in ops)
    discovered_pairs = sorted((item.method, item.path) for item in discovered if item.path not in OLD_ADDRESSES)
    assert discovered_pairs == openapi_pairs, (
        f"Route enumeration diverged from OpenAPI schema: {set(discovered_pairs) ^ set(openapi_pairs)}"
    )
    return discovered


def _sign_headers(user_id: str, secret: str = _TEST_SECRET) -> dict[str, str]:
    sig = hmac.digest(secret.encode(), user_id.encode(), "sha256").hex()
    return {"x-learner-id": user_id, "x-learner-sig": sig}


def _flip_hex_char(hex_str: str) -> str:
    replacement = "0" if hex_str[0] != "0" else "1"
    return replacement + hex_str[1:]


def _build_starlette_request(headers: dict[str, str]) -> Request:
    raw_headers = [(k.lower().encode("latin-1"), v.encode("utf-8")) for k, v in headers.items()]
    scope: dict[str, Any] = {
        "type": "http",
        "method": "GET",
        "path": "/api/mastery",
        "headers": raw_headers,
    }
    return Request(scope)


@pytest.fixture(scope="module")
def auth_app(tmp_path_factory: pytest.TempPathFactory) -> Iterator[FastAPI]:
    """Shared offline-constructed FastAPI app (env auth checks run dynamically per request)."""
    db_path = tmp_path_factory.mktemp("auth_contracts") / "auth_contracts.sqlite3"
    with pytest.MonkeyPatch.context() as mp:
        mp.setenv("RAGBOT_OFFLINE", "1")
        mp.delenv("VERCEL_ENV", raising=False)
        app = create_app(f"sqlite:///{db_path}")
    try:
        yield app
    finally:
        app.state.db.close()


def _configure_hosted_auth(
    monkeypatch: pytest.MonkeyPatch,
    *,
    secret: str | None = _TEST_SECRET,
    maintainers: str | None = _MAINTAINER_ID,
    offline: str | None = None,
    vercel_env: str | None = None,
) -> None:
    if offline is None:
        monkeypatch.delenv("RAGBOT_OFFLINE", raising=False)
    else:
        monkeypatch.setenv("RAGBOT_OFFLINE", offline)
    if vercel_env is None:
        monkeypatch.delenv("VERCEL_ENV", raising=False)
    else:
        monkeypatch.setenv("VERCEL_ENV", vercel_env)
    if secret is None:
        monkeypatch.delenv("RAGBOT_BFF_HMAC_SECRET", raising=False)
    else:
        monkeypatch.setenv("RAGBOT_BFF_HMAC_SECRET", secret)
    if maintainers is None:
        monkeypatch.delenv("RAGBOT_MAINTAINER_IDS", raising=False)
    else:
        monkeypatch.setenv("RAGBOT_MAINTAINER_IDS", maintainers)


# ---------------------------------------------------------------------------
# 1. Programmatic route enumeration & auth dependency audit
# ---------------------------------------------------------------------------


def test_every_registered_route_has_explicit_auth_classification(auth_app: FastAPI) -> None:
    """Every route on create_app() is either GET /health, a maintainer /api/dev/* route, or a learner /api/* route."""
    routes = _enumerate_app_routes(auth_app)
    public_routes = [r for r in routes if not r.path.startswith("/api/")]
    dev_routes = [r for r in routes if r.path.startswith("/api/dev/") or r.path == "/api/dev"]
    learner_routes = [r for r in routes if r.path.startswith("/api/") and r not in dev_routes]

    assert [(r.method, r.path) for r in public_routes] == [("GET", "/health")]
    assert len(dev_routes) >= 5, f"Expected >= 5 /api/dev/* routes, found {len(dev_routes)}"
    assert len(learner_routes) >= 25, f"Expected >= 25 learner /api/* routes, found {len(learner_routes)}"

    for route in dev_routes:
        assert "require_maintainer" in route.dependency_names, (
            f"Maintainer route {route.method} {route.path} is missing require_maintainer dependency"
        )
    for route in learner_routes:
        assert "resolve_user_id" in route.dependency_names, (
            f"Learner route {route.method} {route.path} is missing resolve_user_id dependency"
        )


# ---------------------------------------------------------------------------
# 2. Maintainer /api/dev/* gate audit across EVERY enumerated dev route
# ---------------------------------------------------------------------------


def test_every_dev_route_returns_404_for_non_maintainers_and_rejects_unauthenticated(
    auth_app: FastAPI,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Every /api/dev/* route must 404 for authenticated non-maintainers and 401/503 without valid auth."""
    dev_routes = [r for r in _enumerate_app_routes(auth_app) if r.path.startswith("/api/dev/")]
    assert dev_routes

    with TestClient(auth_app) as client:
        # 2a. Missing HMAC secret -> fail closed 503 on every /api/dev/* route.
        _configure_hosted_auth(monkeypatch, secret=None)
        for route in dev_routes:
            res = client.request(route.method, route.materialize_path())
            assert res.status_code == 503, (
                f"{route.method} {route.path} returned {res.status_code} when HMAC secret missing"
            )

        # 2b. Configured HMAC auth: unauthenticated -> 401, non-maintainer -> 404 (never 200/403/422/500).
        _configure_hosted_auth(monkeypatch, secret=_TEST_SECRET, maintainers=f" {_MAINTAINER_ID} , ")
        non_maintainer_headers = _sign_headers(_ORDINARY_USER_ID)
        for route in dev_routes:
            path = route.materialize_path()
            unauth = client.request(route.method, path)
            assert unauth.status_code == 401, (
                f"Unauthenticated {route.method} {route.path} returned {unauth.status_code}"
            )

            non_maint = client.request(route.method, path, headers=non_maintainer_headers)
            assert non_maint.status_code == 404, (
                f"Non-maintainer {route.method} {route.path} returned {non_maint.status_code} (expected strict 404)"
            )

        # 2c. Blank/whitespace/trailing-comma RAGBOT_MAINTAINER_IDS must still 404 every non-maintainer.
        _configure_hosted_auth(monkeypatch, secret=_TEST_SECRET, maintainers=" ,  , ")
        for route in dev_routes:
            res = client.request(route.method, route.materialize_path(), headers=non_maintainer_headers)
            assert res.status_code == 404, (
                f"Blank maintainer list leaked {route.method} {route.path}: {res.status_code}"
            )

        # 2d. Hosted production/preview MUST NOT bypass maintainer gate even if RAGBOT_OFFLINE=1.
        for hosted_env in ("production", "preview"):
            _configure_hosted_auth(
                monkeypatch,
                secret=_TEST_SECRET,
                maintainers=_MAINTAINER_ID,
                offline="1",
                vercel_env=hosted_env,
            )
            for route in dev_routes:
                path = route.materialize_path()
                assert client.request(route.method, path).status_code == 401
                assert client.request(route.method, path, headers=non_maintainer_headers).status_code == 404

        # 2e. Sanity-check: signed maintainer passes the maintainer gate on read endpoints.
        _configure_hosted_auth(monkeypatch, secret=_TEST_SECRET, maintainers=_MAINTAINER_ID)
        maintainer_headers = _sign_headers(_MAINTAINER_ID)
        for read_path in (
            "/api/dev/calls",
            "/api/dev/retrieval/meta",
            "/api/dev/retrieval/logs",
        ):
            res = client.get(read_path, headers=maintainer_headers)
            assert res.status_code == 200, f"Maintainer was denied {read_path}: {res.status_code}"


# ---------------------------------------------------------------------------
# 3. Fail-closed HMAC audit across EVERY non-public /api/* route
# ---------------------------------------------------------------------------


def test_every_non_public_api_route_fails_closed_on_missing_or_invalid_hmac(
    auth_app: FastAPI,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Every non-public /api/* route must fail closed (401/503, never 200) for missing/tampered/expired HMAC."""
    api_routes = [r for r in _enumerate_app_routes(auth_app) if r.path.startswith("/api/")]
    assert len(api_routes) >= 40

    valid_alice_sig = _sign_headers("user_alice")["x-learner-sig"]
    expired_sig = hmac.digest(_OLD_EXPIRED_SECRET.encode(), b"user_alice", "sha256").hex()
    empty_id_sig = hmac.digest(_TEST_SECRET.encode(), b"", "sha256").hex()

    bad_header_vectors: list[tuple[str, dict[str, str]]] = [
        ("no_headers", {}),
        ("missing_sig", {"x-learner-id": "user_alice"}),
        ("empty_id_with_valid_empty_hmac", {"x-learner-id": "", "x-learner-sig": empty_id_sig}),
        ("whitespace_id_with_valid_empty_hmac", {"x-learner-id": "   ", "x-learner-sig": empty_id_sig}),
        ("tampered_sig_bitflip", {"x-learner-id": "user_alice", "x-learner-sig": _flip_hex_char(valid_alice_sig)}),
        ("truncated_sig", {"x-learner-id": "user_alice", "x-learner-sig": valid_alice_sig[:32]}),
        ("uppercase_sig", {"x-learner-id": "user_alice", "x-learner-sig": valid_alice_sig.upper()}),
        ("garbage_sig", {"x-learner-id": "user_alice", "x-learner-sig": "not-a-valid-hmac"}),
        ("expired_rotated_secret_sig", {"x-learner-id": "user_alice", "x-learner-sig": expired_sig}),
        ("cross_user_sig_substitution", {"x-learner-id": "user_bob", "x-learner-sig": valid_alice_sig}),
    ]

    with TestClient(auth_app) as client:
        # 3a. Unconfigured / whitespace secret -> strict 503 on every /api/* route.
        for missing_secret in (None, "", "   "):
            _configure_hosted_auth(monkeypatch, secret=missing_secret)
            for route in api_routes:
                res = client.request(route.method, route.materialize_path())
                assert res.status_code == 503, (
                    f"{route.method} {route.path} returned {res.status_code} when secret={missing_secret!r}"
                )

        # 3b. Configured secret -> every adversarial header vector returns strict 401 on every /api/* route.
        _configure_hosted_auth(monkeypatch, secret=_TEST_SECRET)
        for route in api_routes:
            path = route.materialize_path()
            for label, hdrs in bad_header_vectors:
                res = client.request(route.method, path, headers=hdrs)
                assert res.status_code == 401, (
                    f"{route.method} {route.path} [{label}] returned {res.status_code} (expected 401)"
                )

        # 3c. Hosted VERCEL_ENV=production|preview with RAGBOT_OFFLINE=1 still fails closed on every /api/* route.
        for hosted_env in ("production", "preview"):
            _configure_hosted_auth(monkeypatch, secret=_TEST_SECRET, offline="1", vercel_env=hosted_env)
            for route in api_routes:
                res = client.request(route.method, route.materialize_path(), headers={"x-learner-id": "spoofed"})
                assert res.status_code == 401, (
                    f"RAGBOT_OFFLINE=1 bypassed auth under VERCEL_ENV={hosted_env} on {route.method} {route.path}"
                )


def test_identity_rejects_non_latin1_signature_and_blank_maintainer_entries(monkeypatch: pytest.MonkeyPatch) -> None:
    """Direct unit checks on api/identity.py: non-ASCII signature returns 401 (never 500) and empty maintainer ids are ignored."""
    _configure_hosted_auth(monkeypatch, secret=_TEST_SECRET, maintainers=", ,")

    bad_unicode_req = _build_starlette_request({"x-learner-id": "user_alice", "x-learner-sig": "bad-\u2603-sig"})
    with pytest.raises(HTTPException) as exc_info:
        resolve_user_id(bad_unicode_req)
    assert exc_info.value.status_code == 401

    valid_req = _build_starlette_request(_sign_headers("user_alice"))
    assert resolve_user_id(valid_req) == "user_alice"
    with pytest.raises(HTTPException) as maint_exc:
        require_maintainer(valid_req)
    assert maint_exc.value.status_code == 404


# ---------------------------------------------------------------------------
# 4. Health endpoint public availability & zero secret/env/stack-trace leakage
# ---------------------------------------------------------------------------


def test_health_endpoint_exposes_zero_secrets_env_vars_or_stack_traces(
    auth_app: FastAPI,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """GET /health stays public under non-offline mode and leaks zero secrets, env vars, DSNs, or stack traces."""
    secret_sentinels = {
        "RAGBOT_BFF_HMAC_SECRET": "SENTINEL_HMAC_SECRET_9f8a7b6c",
        "OPENAI_API_KEY": "sk-SENTINEL-OPENAI-KEY-123456",
        "PINECONE_API_KEY": "pcsk-SENTINEL-PINECONE-KEY-654321",
        "DATABASE_URL": "postgresql://admin:SENTINEL_DB_PASS@db.internal:5432/diversified",
        "LITHOSAI_API_KEY": "lithos-SENTINEL-KEY-777777",
        "WORKOS_API_KEY": "sk_live_SENTINEL_WORKOS_888888",
        "WORKOS_COOKIE_PASSWORD": "SENTINEL_COOKIE_PASSWORD_32CHARS_LONG",
        "DIVERSIFIED_BILLING_WEBHOOK_SECRET": "whsec_SENTINEL_BILLING_999999",
        "LOGFIRE_TOKEN": "pylf_v1_SENTINEL_LOGFIRE_000000",
        "RAGBOT_MAINTAINER_IDS": "user_SENTINEL_MAINTAINER_SECRET",
    }
    monkeypatch.delenv("RAGBOT_OFFLINE", raising=False)
    monkeypatch.delenv("VERCEL_ENV", raising=False)
    for key, val in secret_sentinels.items():
        monkeypatch.setenv(key, val)

    with TestClient(auth_app) as client:
        for secret_override in (secret_sentinels["RAGBOT_BFF_HMAC_SECRET"], None):
            if secret_override is None:
                monkeypatch.delenv("RAGBOT_BFF_HMAC_SECRET", raising=False)
            else:
                monkeypatch.setenv("RAGBOT_BFF_HMAC_SECRET", secret_override)

            res = client.get("/health")
            assert res.status_code == 200
            payload = res.json()
            assert set(payload.keys()) == {"status", "dialect", "tracks", "sessions", "concepts", "edges", "lessons"}
            assert payload["status"] == "ok"

            serialized = json.dumps(payload)
            for key, sentinel in secret_sentinels.items():
                assert key not in serialized, f"Health payload leaked env var name {key}"
                assert sentinel not in serialized, f"Health payload leaked secret value for {key}"
            for forbidden_fragment in ("Traceback", 'File "', "postgresql://", "sqlite:///", "Exception", ".sqlite3"):
                assert forbidden_fragment not in serialized, (
                    f"Health payload leaked internal token {forbidden_fragment!r}"
                )


# ---------------------------------------------------------------------------
# 5. One learner never sees or changes another's lessons, conversation, progress, practice decisions or tests
# ---------------------------------------------------------------------------


def test_nobody_reads_or_changes_what_belongs_to_another_learner(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    db_path = tmp_path / "isolation.sqlite3"
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    monkeypatch.delenv("VERCEL_ENV", raising=False)
    app = create_app(f"sqlite:///{db_path}")

    # Switch to strict hosted HMAC authentication for every HTTP request below.
    _configure_hosted_auth(monkeypatch, secret=_TEST_SECRET, maintainers=_MAINTAINER_ID)

    alice_id = "user_alice_iso"
    bob_id = "user_bob_iso"
    alice_headers = _sign_headers(alice_id)
    bob_headers = _sign_headers(bob_id)
    first = "/api/classroom/session.1_00_preview"

    try:
        with TestClient(app) as client:
            # --- Alice opens every lesson, stops at step 2 of the first, and asks the tutor something ---
            pref = client.put("/api/curriculum/preferences", json={"unlock_all": True}, headers=alice_headers)
            assert pref.status_code == 200
            assert pref.json()["unlock_all"] is True
            place = {"step": 2, "answers": {"1": 0}, "positions": {}}
            assert client.put(f"{first}/progress", json=place, headers=alice_headers).status_code == 200
            asked = client.post(
                f"{first}/ask",
                json={"step": 2, "message": "Alice private question about rent", "client_turn_id": "turn-1"},
                headers=alice_headers,
            )
            assert "event: final" in asked.text

            # --- Seed Alice's Anchor Company & Decision Brief ---
            now = datetime(2026, 6, 1, 12, 0, tzinfo=UTC)
            app.state.lab_repo.save_anchor_company(user_id=alice_id, ticker="COST", now=now)
            app.state.lab_repo.save_decision_brief(
                DecisionBrief(
                    brief_id="brief.alice_private_1_1",
                    user_id=alice_id,
                    lab_id="lab.1_1",
                    class_number=1,
                    ticker="COST",
                    peer_ticker="WMT",
                    verdict=LabVerdict(primary_call="Cash-Backed"),
                    evidence_pills=[
                        EvidencePill(
                            label="Operating Cash Flow",
                            computed_path="/computed/ocf",
                            formatted_value="$11.3B",
                        ),
                        EvidencePill(
                            label="Headline FCF",
                            computed_path="/computed/fcf",
                            formatted_value="$6.6B",
                        ),
                    ],
                    falsifier="Alice private falsifier: margin drops below 2% for two quarters.",
                    trap_outcomes=[
                        TrapOutcome(
                            trap_id="trap.alice_lease",
                            concept_id="concept.rd_and_lease_capitalization",
                            severity="opinion_stress",
                            status="clear",
                            note="Alice private trap note.",
                        )
                    ],
                    revision_count=0,
                    created_at=now,
                    updated_at=now,
                )
            )

            # --- Seed Alice's short tests (one handed in, then a second one under way with a saved answer) ---
            sid = "session.1_02_income_statements"
            read = client.put(f"/api/classroom/{sid}/progress", json={"step": 3}, headers=alice_headers)
            assert read.status_code == 200
            asmt_sub_res = client.post(
                "/api/assessment/create",
                json={"session_id": sid},
                headers=alice_headers,
            )
            assert asmt_sub_res.status_code == 200
            alice_sub_id = asmt_sub_res.json()["assessment_id"]

            submit_res = client.post(f"/api/assessment/{alice_sub_id}/submit", headers=alice_headers)
            assert submit_res.status_code == 200

            asmt_in_prog_res = client.post(
                "/api/assessment/create",
                json={"session_id": sid},
                headers=alice_headers,
            )
            assert asmt_in_prog_res.status_code == 200
            alice_in_prog = asmt_in_prog_res.json()
            alice_in_prog_id = alice_in_prog["assessment_id"]
            first_item = alice_in_prog["items"][0]
            alice_pick = {"selected_option_id": first_item["options"][0]["option_id"]}
            bob_pick = {"selected_option_id": first_item["options"][1]["option_id"]}

            save_draft = client.post(
                f"/api/assessment/{alice_in_prog_id}/save",
                json={"item_id": first_item["item_id"], "answer": alice_pick},
                headers=alice_headers,
            )
            assert save_draft.status_code == 200

            app.state.mastery_repo.record_lesson_evidence(
                user_id=alice_id,
                concept_id="concept.balance_sheet",
                kind="beat_check",
                target_level="working",
                source_id="beat.1_00_preview.rung_1",
                summary="Alice private mastery evidence.",
                recorded_at=now,  # long enough ago to be due for another look
            )

            # =================================================================
            # Verify Bob sees ZERO of Alice's data on every surface
            # =================================================================

            # 1. The lesson page: her place, her answers and her conversation
            bobs = client.get(first, headers=bob_headers).json()
            assert (bobs["step"], bobs["answers"], bobs["turns"]) == (1, {}, [])
            hers = client.get(first, headers=alice_headers).json()
            assert hers["step"] == 2 and hers["answers"]["1"]["choice"] == 0
            assert [turn["question"] for turn in hers["turns"]] == ["Alice private question about rent"]
            assert bobs["learner"] != hers["learner"]

            # Her "open every lesson" opens nothing for him.
            assert client.get(f"/api/classroom/{sid}", headers=bob_headers).status_code == 403

            # His own place never moves hers.
            assert client.put(f"{first}/progress", json={"step": 3}, headers=bob_headers).status_code == 200
            assert client.get(first, headers=alice_headers).json()["step"] == 2

            # 2. The progress page: GET /api/mastery & GET /api/curriculum
            assert client.get("/api/mastery", headers=bob_headers).json()["due_for_refresh"] == []
            assert client.get("/api/mastery", headers=alice_headers).json()["due_for_refresh"] != []
            bob_progress = client.get("/api/curriculum", headers=bob_headers)
            assert bob_progress.status_code == 200
            bob_prog_json = bob_progress.json()
            assert bob_prog_json["unlock_all"] is False
            for track in bob_prog_json["tracks"]:
                assert track["completed_count"] == 0
                for mod in track["modules"]:
                    for sess in mod["sessions"]:
                        assert sess["started"] is (sess["session"]["session_id"] == "session.1_00_preview")
                        assert sess["completed"] is False
                        assert sess["in_progress_assessment_id"] is None
                        assert sess["assessment_passed"] is None
            assert alice_in_prog_id not in bob_progress.text
            assert alice_sub_id not in bob_progress.text

            # 3. What she decided in a practice: GET /api/labs/briefs
            bob_briefs = client.get("/api/labs/briefs", headers=bob_headers)
            assert bob_briefs.status_code == 200
            assert bob_briefs.json() == {"briefs": []}
            assert "COST" not in bob_briefs.text
            assert "Alice private" not in bob_briefs.text

            alice_briefs = client.get("/api/labs/briefs", headers=alice_headers)
            assert alice_briefs.status_code == 200
            assert [b["brief_id"] for b in alice_briefs.json()["briefs"]] == ["brief.alice_private_1_1"]

            # 4. Short tests: GET & POST /api/assessment/*
            assert client.get(f"/api/assessment/{alice_in_prog_id}", headers=bob_headers).status_code == 404
            assert client.get(f"/api/assessment/{alice_sub_id}", headers=bob_headers).status_code == 404
            assert client.get(f"/api/assessment/{alice_sub_id}/result", headers=bob_headers).status_code == 404
            assert (
                client.post(
                    f"/api/assessment/{alice_in_prog_id}/save",
                    json={"item_id": first_item["item_id"], "answer": bob_pick},
                    headers=bob_headers,
                ).status_code
                == 404
            )
            assert client.post(f"/api/assessment/{alice_in_prog_id}/submit", headers=bob_headers).status_code == 404

            # Alice's open test and her result are as she left them.
            alice_in_prog_check = client.get(f"/api/assessment/{alice_in_prog_id}", headers=alice_headers)
            assert alice_in_prog_check.status_code == 200
            assert alice_in_prog_check.json()["status"] == "in_progress"
            assert alice_in_prog_check.json()["draft_answers"][first_item["item_id"]]["answer"] == alice_pick
            assert client.get(f"/api/assessment/{alice_sub_id}/result", headers=alice_headers).status_code == 200
    finally:
        app.state.db.close()
