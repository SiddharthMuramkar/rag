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
from core.domain import (
    DecisionBrief,
    EvidencePill,
    LabVerdict,
    TrapOutcome,
    VisualSurfaceSnapshot,
)
from visuals import build_macro_snapshot

_TEST_SECRET = "adversarial-bff-hmac-secret-v2"
_OLD_EXPIRED_SECRET = "retired-bff-hmac-secret-v1"
_MAINTAINER_ID = "user_maintainer_01"
_ORDINARY_USER_ID = "user_learner_ordinary"

_PATH_PARAM_RE = re.compile(r"\{([^}]+)\}")
_PLACEHOLDER_PATH_PARAMS: dict[str, str] = {
    "session_id": "session.1_00_preview",
    "lesson_id": "session.1_00_preview",
    "concept_id": "concept.income_statement",
    "assessment_id": "asmt.0000000000000001",
    "item_id": "item.0000000000000001",
    "macro_name": "clinic_scenario",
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

    # Cross-check against OpenAPI so no route can silently escape programmatic enumeration.
    openapi_pairs = sorted((method.upper(), path) for path, ops in app.openapi()["paths"].items() for method in ops)
    discovered_pairs = sorted((item.method, item.path) for item in discovered)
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
    assert len(dev_routes) >= 11, f"Expected >= 11 /api/dev/* routes, found {len(dev_routes)}"
    assert len(learner_routes) >= 29, f"Expected >= 29 learner /api/* routes, found {len(learner_routes)}"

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
            "/api/dev/items",
            "/api/dev/retrieval/meta",
            "/api/dev/retrieval/logs",
            "/api/dev/visuals/macros",
            "/api/dev/widgets/fixtures",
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
            assert set(payload.keys()) == {"status", "dialect", "tracks", "sessions", "concepts", "edges", "items"}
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
# 5. Cross-user isolation across map, progress, briefs, visual-state, and assessments
# ---------------------------------------------------------------------------


def test_cross_user_isolation_across_map_progress_briefs_visual_state_and_assessments(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """User B must never read, mutate, or inherit User A's map, progress, briefs, visual state, or assessments."""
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

    try:
        with TestClient(app) as client:
            # --- Seed Alice's curriculum preference & progress ---
            pref = client.put("/api/curriculum/preferences", json={"unlock_all": True}, headers=alice_headers)
            assert pref.status_code == 200
            assert pref.json()["unlock_all"] is True

            # --- Seed Alice's visual-state checkpoint on session.1_00_preview ---
            alice_snap = build_macro_snapshot("clinic_scenario", {"collect_invoice": True})
            save_alice_vis = client.post(
                "/api/lesson/session.1_00_preview/visual-state",
                json={"snapshot": alice_snap.model_dump(mode="json", by_alias=True), "active_rung": 2},
                headers=alice_headers,
            )
            assert save_alice_vis.status_code == 200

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

            # --- Seed Alice's frozen Assessments (one in_progress with draft, one submitted with result) ---
            asmt_in_prog_res = client.post(
                "/api/assessment/create",
                json={"session_id": "session.1_02_income_statements", "resume_existing": False},
                headers=alice_headers,
            )
            assert asmt_in_prog_res.status_code == 200
            alice_in_prog = asmt_in_prog_res.json()
            alice_in_prog_id = alice_in_prog["assessment_id"]
            first_item = alice_in_prog["items"][0]

            save_draft = client.post(
                f"/api/assessment/{alice_in_prog_id}/save",
                json={
                    "item_id": first_item["item_id"],
                    "answer": {"text": "Alice confidential draft answer"},
                    "work_shown": "Alice confidential scratchpad",
                },
                headers=alice_headers,
            )
            assert save_draft.status_code == 200

            asmt_sub_res = client.post(
                "/api/assessment/create",
                json={"session_id": "session.1_02_income_statements", "resume_existing": False},
                headers=alice_headers,
            )
            assert asmt_sub_res.status_code == 200
            alice_sub_id = asmt_sub_res.json()["assessment_id"]
            alice_sub_attempt_id = asmt_sub_res.json()["attempt_id"]
            alice_sub_item_id = asmt_sub_res.json()["items"][0]["item_id"]

            submit_res = client.post(f"/api/assessment/{alice_sub_id}/submit", headers=alice_headers)
            assert submit_res.status_code == 200

            # --- Seed Alice's solid mastery evidence (for /map and /progress) ---
            app.state.mastery_repo.record_assessment_evidence(
                user_id=alice_id,
                concept_id="concept.income_statement",
                passed=True,
                attempt_id=alice_sub_attempt_id,
                item_id=alice_sub_item_id,
                source_id=alice_sub_id,
                summary="Alice private mastery evidence.",
                recorded_at=now,
            )

            # --- Seed Alice's widget event ---
            lesson_1_00 = app.state.catalog.get_lesson("session.1_00_preview")
            first_beat_id = lesson_1_00.beats[0].beat_id if lesson_1_00.beats else "beat.1_00_preview.rung_1"
            ev_res = client.post(
                "/api/widgets/events",
                json={
                    "session_id": "session.1_00_preview",
                    "beat_id": first_beat_id,
                    "widget": "ClinicInvoice",
                    "control": "payment_timing",
                    "old_value": False,
                    "new_value": True,
                    "output_snapshot": {
                        "paid": True,
                        "profit": 18000.0,
                        "ending_cash": 103000.0,
                        "customer_owes": 0.0,
                        "equipment_bought": 15000.0,
                        "total_assets": 118000.0,
                        "owner_equity": 118000.0,
                    },
                },
                headers=alice_headers,
            )
            assert ev_res.status_code == 201

            # =================================================================
            # Verify Bob sees ZERO of Alice's data on every surface
            # =================================================================

            # 1. /map backend: GET /api/mastery & GET /api/mastery/{concept_id}
            bob_map = client.get("/api/mastery", headers=bob_headers)
            assert bob_map.status_code == 200
            bob_map_json = bob_map.json()
            assert bob_map_json["recent_evidence"] == []
            solid_for_bob = [c for c in bob_map_json["concepts"] if c["level"] != "unseen"]
            assert solid_for_bob == []
            assert alice_id not in bob_map.text
            assert "Alice private" not in bob_map.text

            bob_concept = client.get("/api/mastery/concept.income_statement", headers=bob_headers)
            assert bob_concept.status_code == 200
            assert bob_concept.json()["status"]["level"] == "unseen"
            assert bob_concept.json()["evidence"] == []

            # Sanity-check Alice still sees her own solid mastery on /map backend.
            alice_concept = client.get("/api/mastery/concept.income_statement", headers=alice_headers)
            assert alice_concept.status_code == 200
            assert alice_concept.json()["status"]["level"] == "solid"

            # 2. /progress backend: GET /api/curriculum & GET /api/curriculum/concepts/{concept_id}
            bob_progress = client.get("/api/curriculum", headers=bob_headers)
            assert bob_progress.status_code == 200
            bob_prog_json = bob_progress.json()
            assert bob_prog_json["unlock_all"] is False
            assert bob_prog_json["mastery"] == {}
            for track in bob_prog_json["tracks"]:
                assert track["completed_count"] == 0
                for mod in track["modules"]:
                    for sess in mod["sessions"]:
                        assert sess["started"] is False
                        assert sess["completed"] is False
                        assert sess["in_progress_assessment_id"] is None
                        assert sess["assessment_passed"] is None
            assert alice_in_prog_id not in bob_progress.text
            assert alice_sub_id not in bob_progress.text

            # 3. GET /api/labs/briefs
            bob_briefs = client.get("/api/labs/briefs", headers=bob_headers)
            assert bob_briefs.status_code == 200
            assert bob_briefs.json()["anchor_company"] is None
            assert bob_briefs.json()["briefs"] == []
            assert "COST" not in bob_briefs.text
            assert "Alice private" not in bob_briefs.text

            alice_briefs = client.get("/api/labs/briefs", headers=alice_headers)
            assert alice_briefs.status_code == 200
            assert alice_briefs.json()["anchor_company"]["ticker"] == "COST"
            assert [b["brief_id"] for b in alice_briefs.json()["briefs"]] == ["brief.alice_private_1_1"]

            # 4. GET & POST /api/lesson/{id}/visual-state (session_id & lesson_id alias)
            for alias in ("session.1_00_preview", "lesson.1_00_preview"):
                bob_vis = client.get(f"/api/lesson/{alias}/visual-state", headers=bob_headers)
                assert bob_vis.status_code == 200
                assert bob_vis.json()["snapshot"] is None
                assert bob_vis.json()["history"] == []
                assert bob_vis.json()["active_rung"] == 1

            # Bob cannot use Alice's unlock_all to write visual-state on a locked session.
            bob_snap = build_macro_snapshot("accrual_vs_cash", {"view_mode": "waterfall"})
            bob_locked_vis = client.post(
                "/api/lesson/session.1_02_income_statements/visual-state",
                json={"snapshot": bob_snap.model_dump(mode="json", by_alias=True)},
                headers=bob_headers,
            )
            assert bob_locked_vis.status_code == 403
            assert bob_locked_vis.json()["detail"]["error"] == "session_locked"

            # Bob saving his own visual-state on session.1_00_preview must NOT overwrite Alice's state.
            bob_save_vis = client.post(
                "/api/lesson/session.1_00_preview/visual-state",
                json={"snapshot": bob_snap.model_dump(mode="json", by_alias=True), "active_rung": 3},
                headers=bob_headers,
            )
            assert bob_save_vis.status_code == 200
            assert bob_save_vis.json()["snapshot"]["surface_id"] == "surf.accrual_vs_cash"

            alice_vis_after = client.get("/api/lesson/lesson.1_00_preview/visual-state", headers=alice_headers)
            assert alice_vis_after.status_code == 200
            assert alice_vis_after.json()["active_rung"] == 2
            assert VisualSurfaceSnapshot.model_validate(alice_vis_after.json()["snapshot"]) == alice_snap

            # 5. GET & POST /api/assessment/*
            bob_session_attempts = client.get(
                "/api/assessment/session/session.1_02_income_statements",
                headers=bob_headers,
            )
            assert bob_session_attempts.status_code == 200
            assert bob_session_attempts.json()["attempts"] == []

            assert client.get(f"/api/assessment/{alice_in_prog_id}", headers=bob_headers).status_code == 404
            assert client.get(f"/api/assessment/{alice_sub_id}", headers=bob_headers).status_code == 404
            assert client.get(f"/api/assessment/{alice_sub_id}/result", headers=bob_headers).status_code == 404
            assert (
                client.post(
                    f"/api/assessment/{alice_in_prog_id}/save",
                    json={"item_id": first_item["item_id"], "answer": {"text": "Bob hijack"}},
                    headers=bob_headers,
                ).status_code
                == 404
            )
            assert client.post(f"/api/assessment/{alice_in_prog_id}/discard", headers=bob_headers).status_code == 404
            assert client.post(f"/api/assessment/{alice_in_prog_id}/submit", headers=bob_headers).status_code == 404

            # Verify Alice's in-progress draft and submitted result remain intact.
            alice_in_prog_check = client.get(f"/api/assessment/{alice_in_prog_id}", headers=alice_headers)
            assert alice_in_prog_check.status_code == 200
            assert alice_in_prog_check.json()["status"] == "in_progress"
            assert "Alice confidential draft answer" in alice_in_prog_check.text
            assert "Bob hijack" not in alice_in_prog_check.text

            alice_result_check = client.get(f"/api/assessment/{alice_sub_id}/result", headers=alice_headers)
            assert alice_result_check.status_code == 200

            # 6. Widget events isolation
            bob_events = client.get("/api/widgets/events", headers=bob_headers)
            assert bob_events.status_code == 200
            assert bob_events.json()["events"] == []
    finally:
        app.state.db.close()
