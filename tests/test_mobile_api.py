"""Tests for additive mobile endpoints: bootstrap, session, push token CRUD/LRU, OAuth tokens, and asset 302 fallback."""

from __future__ import annotations

import json
import sqlite3
from contextlib import closing
from datetime import datetime
from pathlib import Path
from typing import Any

import psycopg
import pytest
from fastapi.testclient import TestClient

from ragbot.a2ui_contract import BFF_ASSET_PREFIX
from ragbot.config import DEFAULT_APNS_BUNDLE_ID, REPO_ROOT, Settings
from ragbot.course import storage
from ragbot.course.storage import (
    PG_CREATE_OAUTH_TOKENS,
    PG_CREATE_PUSH_TOKENS,
    PG_CREATE_TURN_CHECKPOINTS,
    PG_DELETE_EXCESS_PUSH_TOKENS,
    PG_DELETE_OAUTH_TOKEN,
    PG_DELETE_PUSH_TOKEN,
    PG_PRUNE_PUSH_TOKEN_BY_VALUE,
    PG_SCHEMA,
    PG_SELECT_OAUTH_TOKEN,
    PG_SELECT_PUSH_TOKENS,
    PG_UPSERT_OAUTH_TOKEN,
    PG_UPSERT_PUSH_TOKEN,
    PUSH_TOKENS_PER_LEARNER_MAX,
    PostgresStateStore,
    SQLiteStateStore,
)
from ragbot.server import INVALID_LEARNER_SIGNATURE, create_app, learner_signature
from tests.test_course_api import StubRetriever, stub_chunk

SECRET = "mobile-test-hmac-secret"
ENC_KEY = "test-oauth-encryption-key-32-bytes!!"


def _signed(learner_id: str, secret: str = SECRET) -> dict[str, str]:
    return {"x-learner-id": learner_id, "x-learner-sig": learner_signature(learner_id, secret)}


def _token(n: int) -> str:
    return f"{n:064x}"


# ---------------------------------------------------------------------------------------------------------------
# Settings fields & secret redaction
# ---------------------------------------------------------------------------------------------------------------


def test_settings_mobile_and_apns_fields_read_from_env_and_redact_secrets() -> None:
    settings = Settings.from_env(
        {
            "APNS_KEY_ID": "  KEY9876543 ",
            "APNS_TEAM_ID": " TEAM987654 ",
            "APNS_PRIVATE_KEY": " -----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY----- ",
            "APNS_BUNDLE_ID": " com.diversified.custom ",
            "OAUTH_TOKEN_ENCRYPTION_KEY": f" {ENC_KEY} ",
            "RAGBOT_ASSETS_BASE_URL": " https://cdn.diversified.app/assets/ ",
        }
    )
    assert settings.apns_key_id == "KEY9876543"
    assert settings.apns_team_id == "TEAM987654"
    assert settings.apns_private_key == "-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----"
    assert settings.apns_bundle_id == "com.diversified.custom"
    assert settings.oauth_token_encryption_key == ENC_KEY
    assert settings.assets_base_url == "https://cdn.diversified.app/assets"
    rendered = repr(settings)
    assert "BEGIN PRIVATE KEY" not in rendered
    assert ENC_KEY not in rendered

    defaults = Settings.from_env({})
    assert defaults.apns_key_id is None
    assert defaults.apns_team_id is None
    assert defaults.apns_private_key is None
    assert defaults.apns_bundle_id == DEFAULT_APNS_BUNDLE_ID
    assert defaults.oauth_token_encryption_key is None
    assert defaults.assets_base_url is None


# ---------------------------------------------------------------------------------------------------------------
# Mobile bootstrap & session routes
# ---------------------------------------------------------------------------------------------------------------


def test_mobile_bootstrap_and_session_return_single_rtt_payloads(tmp_path: Path) -> None:
    db_path = tmp_path / "mobile.db"
    settings = Settings(
        offline=True,
        state_db_path=db_path,
        assets_base_url="https://blob.diversified.app/slides",
    )
    client = TestClient(create_app(settings, REPO_ROOT, course_retriever=StubRetriever(chunks=[stub_chunk(1)])))

    boot = client.get("/api/mobile/bootstrap", headers={"x-learner-id": "ada"})
    assert boot.status_code == 200
    assert boot.headers["cache-control"] == "private, no-store"
    body = boot.json()
    assert body["health"]["status"] == "ok"
    assert body["health"]["mode"] == "offline"
    assert body["catalog"]["total_lessons"] == 45
    assert len(body["catalog"]["courses"]) == 7
    assert body["journey"]["learner_id"] == "ada"
    assert body["state"]["learner_id"] == "ada"
    assert body["persisted"] is True
    assert body["storage_backend"] == "sqlite"
    assert body["asset_base_url"] == "https://blob.diversified.app/slides"

    session = client.get("/api/mobile/session", headers={"x-learner-id": "ada"})
    assert session.status_code == 200
    assert session.json() == {
        "authenticated": True,
        "learner_id": "ada",
        "mode": "offline",
        "storage_backend": "sqlite",
        "push_tokens_count": 0,
        "apns_configured": False,
    }

    # Without assets_base_url, bootstrap falls back to BFF_ASSET_PREFIX.
    stateless_client = TestClient(create_app(Settings(offline=True), REPO_ROOT))
    assert stateless_client.get("/api/mobile/bootstrap").json()["asset_base_url"] == BFF_ASSET_PREFIX


def test_mobile_routes_enforce_hmac_in_live_mode(tmp_path: Path) -> None:
    settings = Settings(
        offline=False,
        pinecone_api_key="pc-test",
        lithosai_api_key="li-test",
        bff_hmac_secret=SECRET,
        state_db_path=tmp_path / "live.db",
    )
    client = TestClient(create_app(settings, REPO_ROOT, course_retriever=StubRetriever(chunks=[stub_chunk(1)])))

    assert client.get("/api/mobile/bootstrap").status_code == 401
    assert client.get("/api/mobile/session").status_code == 401
    assert client.post("/api/mobile/push/register", json={"token": _token(1), "kind": "apns_alert"}).status_code == 401
    assert client.post("/api/mobile/push/unregister", json={"token": _token(1)}).status_code == 401

    ok = client.get("/api/mobile/session", params={"learner_id": "spoofed"}, headers=_signed("user_live"))
    assert ok.status_code == 200
    assert ok.json()["learner_id"] == "user_live"


# ---------------------------------------------------------------------------------------------------------------
# Push token register / unregister / LRU cap (10 per learner) / cross-learner isolation
# ---------------------------------------------------------------------------------------------------------------


def test_push_token_register_lru_cap_and_scoped_unregister(tmp_path: Path) -> None:
    db_path = tmp_path / "push.db"
    settings = Settings(offline=True, state_db_path=db_path)
    client = TestClient(create_app(settings, REPO_ROOT))

    # Validation errors for bad hex / short token / unknown extra keys
    bad_short = client.post(
        "/api/mobile/push/register",
        json={"token": "abcd", "kind": "apns_alert"},
        headers={"x-learner-id": "ada"},
    )
    assert bad_short.status_code == 422
    bad_hex = client.post(
        "/api/mobile/push/register",
        json={"token": "z" * 64, "kind": "apns_alert"},
        headers={"x-learner-id": "ada"},
    )
    assert bad_hex.status_code == 422

    # Insert 12 tokens for ada -> LRU prunes down to 10 most recent.
    for i in range(1, 13):
        resp = client.post(
            "/api/mobile/push/register",
            json={
                "token": _token(i).upper(),  # uppercased hex normalized to lowercase
                "kind": "live_activity_update",
                "activity_id": "acc-01-financial-statements-overview",
                "bundle_id": "com.diversified.app",
                "environment": "sandbox",
            },
            headers={"x-learner-id": "ada"},
        )
        assert resp.status_code == 200
        assert resp.json() == {"registered": True, "persisted": True}

    store = SQLiteStateStore(db_path)
    tokens = store.list_push_tokens("ada")
    assert len(tokens) == PUSH_TOKENS_PER_LEARNER_MAX == 10
    kept_values = {row["token"] for row in tokens}
    assert _token(1) not in kept_values and _token(2) not in kept_values
    assert _token(12) in kept_values

    session = client.get("/api/mobile/session", headers={"x-learner-id": "ada"}).json()
    assert session["push_tokens_count"] == 10

    # Cross-learner unregister MUST NOT remove ada's token.
    cross = client.post(
        "/api/mobile/push/unregister",
        json={"token": _token(12)},
        headers={"x-learner-id": "eve"},
    )
    assert cross.status_code == 200
    assert cross.json() == {"unregistered": True, "removed": False, "persisted": True}
    assert len(store.list_push_tokens("ada")) == 10

    # Own unregister removes it cleanly.
    own = client.post(
        "/api/mobile/push/unregister",
        json={"token": _token(12)},
        headers={"x-learner-id": "ada"},
    )
    assert own.status_code == 200
    assert own.json() == {"unregistered": True, "removed": True, "persisted": True}
    assert len(store.list_push_tokens("ada")) == 9

    # Stateless mode succeeds cleanly with persisted=False.
    stateless = TestClient(create_app(Settings(offline=True), REPO_ROOT))
    assert stateless.post("/api/mobile/push/register", json={"token": _token(1), "kind": "apns_alert"}).json() == {
        "registered": True,
        "persisted": False,
    }
    assert stateless.post("/api/mobile/push/unregister", json={"token": _token(1)}).json() == {
        "unregistered": True,
        "removed": False,
        "persisted": False,
    }


# ---------------------------------------------------------------------------------------------------------------
# OAuth refresh token endpoint (strictly HMAC-only + Encrypt-then-MAC at rest)
# ---------------------------------------------------------------------------------------------------------------


def test_oauth_token_route_is_hmac_only_and_encrypts_at_rest(tmp_path: Path) -> None:
    db_path = tmp_path / "oauth.db"
    # Without bff_hmac_secret, always 401 even offline.
    no_secret_client = TestClient(create_app(Settings(offline=True, state_db_path=db_path), REPO_ROOT))
    assert no_secret_client.post("/api/mobile/oauth-token", json={"action": "get"}).status_code == 401

    settings = Settings(
        offline=False,
        pinecone_api_key="pc-test",
        lithosai_api_key="li-test",
        bff_hmac_secret=SECRET,
        oauth_token_encryption_key=ENC_KEY,
        state_db_path=db_path,
    )
    client = TestClient(create_app(settings, REPO_ROOT))

    # Missing or forged signature -> 401
    assert client.post("/api/mobile/oauth-token", json={"action": "get"}).status_code == 401
    forged = client.post(
        "/api/mobile/oauth-token",
        json={"action": "get"},
        headers={"x-learner-id": "user_apple", "x-learner-sig": "0" * 64},
    )
    assert forged.status_code == 401 and forged.json()["detail"] == INVALID_LEARNER_SIGNATURE

    headers = _signed("user_apple")
    # Save plaintext refresh token -> encrypted at rest in SQLite.
    saved = client.post(
        "/api/mobile/oauth-token",
        json={"action": "save", "provider": "AppleOAuth", "refresh_token": "r_apple_secret_token_123"},
        headers=headers,
    )
    assert saved.status_code == 200
    assert saved.headers["cache-control"] == "private, no-store"
    assert saved.json() == {"saved": True, "persisted": True, "provider": "AppleOAuth"}

    with closing(sqlite3.connect(db_path)) as conn:
        (raw_stored,) = conn.execute(
            "SELECT encrypted_refresh_token FROM learner_oauth_tokens WHERE learner_id = 'user_apple'"
        ).fetchone()
    assert raw_stored.startswith("v1:")
    assert "r_apple_secret_token_123" not in raw_stored

    # Get decrypts cleanly for owner; other learner sees found=False.
    fetched = client.post("/api/mobile/oauth-token", json={"action": "get", "provider": "AppleOAuth"}, headers=headers)
    assert fetched.status_code == 200
    assert fetched.json()["found"] is True
    assert fetched.json()["refresh_token"] == "r_apple_secret_token_123"
    assert fetched.json()["encrypted_refresh_token"] == raw_stored

    other = client.post(
        "/api/mobile/oauth-token",
        json={"action": "get", "provider": "AppleOAuth"},
        headers=_signed("user_other"),
    )
    assert other.status_code == 200 and other.json()["found"] is False

    # Pre-encrypted token passthrough works even without encryption key.
    pre_saved = client.post(
        "/api/mobile/oauth-token",
        json={"action": "save", "provider": "AppleOAuth", "encrypted_refresh_token": "bff-gcm-ciphertext"},
        headers=headers,
    )
    assert pre_saved.status_code == 200
    pre_get = client.post("/api/mobile/oauth-token", json={"action": "get", "provider": "AppleOAuth"}, headers=headers)
    assert pre_get.json()["encrypted_refresh_token"] == "bff-gcm-ciphertext"
    assert pre_get.json()["refresh_token"] is None

    # Delete removes token cleanly.
    deleted = client.post(
        "/api/mobile/oauth-token",
        json={"action": "delete", "provider": "AppleOAuth"},
        headers=headers,
    )
    assert deleted.status_code == 200
    assert deleted.json() == {"deleted": True, "provider": "AppleOAuth", "persisted": True}
    assert (
        client.post(
            "/api/mobile/oauth-token", json={"action": "get", "provider": "AppleOAuth"}, headers=headers
        ).json()["found"]
        is False
    )

    # Save without encryption key refuses plaintext with 503; save without either token is 422.
    no_enc_client = TestClient(
        create_app(
            Settings(offline=False, bff_hmac_secret=SECRET, state_db_path=db_path),
            REPO_ROOT,
        )
    )
    assert (
        no_enc_client.post(
            "/api/mobile/oauth-token",
            json={"action": "save", "refresh_token": "plain"},
            headers=headers,
        ).status_code
        == 503
    )
    assert no_enc_client.post("/api/mobile/oauth-token", json={"action": "save"}, headers=headers).status_code == 422


# ---------------------------------------------------------------------------------------------------------------
# Asset 302 fallback when local file missing & RAGBOT_ASSETS_BASE_URL set (traversal still blocked!)
# ---------------------------------------------------------------------------------------------------------------


def test_asset_redirects_302_to_validated_base_url_and_blocks_traversal(tmp_path: Path) -> None:
    settings = Settings(
        offline=False,
        bff_hmac_secret=SECRET,
        assets_base_url="https://cdn.diversified.app/slides/",
    )
    client = TestClient(create_app(settings, tmp_path))
    asset_rel = "01-Accounting-101/slides/Session 1/page-1.png"

    # Auth still enforced before 302 redirect.
    assert client.get(f"/api/assets/{asset_rel}", follow_redirects=False).status_code == 401

    # Valid missing PNG redirects 302 with percent-encoded path segments.
    res = client.get(f"/api/assets/{asset_rel}", headers=_signed("ada"), follow_redirects=False)
    assert res.status_code == 302
    assert (
        res.headers["location"] == "https://cdn.diversified.app/slides/01-Accounting-101/slides/Session%201/page-1.png"
    )

    # Traversal, non-.png, and NUL-byte paths are still 404.
    for bad_path in (
        "%2e%2e%2fsecret.png",
        "01-Accounting-101/slides/page-1.jpg",
        "01-Accounting-101/slides/page-1.PNG",
        "01-Accounting-101/slides/page-1.png%00",
    ):
        assert client.get(f"/api/assets/{bad_path}", headers=_signed("ada"), follow_redirects=False).status_code == 404

    # Invalid base URL scheme (e.g. javascript:) is rejected with 404.
    bad_base_client = TestClient(create_app(Settings(offline=True, assets_base_url="javascript:alert(1)"), tmp_path))
    assert bad_base_client.get(f"/api/assets/{asset_rel}", follow_redirects=False).status_code == 404


# ---------------------------------------------------------------------------------------------------------------
# PostgresStateStore mobile push & oauth methods (via lightweight fake psycopg driver)
# ---------------------------------------------------------------------------------------------------------------


class _FakeMobilePg:
    def __init__(self) -> None:
        self.push_tokens: dict[str, dict[str, Any]] = {}
        self.oauth_tokens: dict[tuple[str, str], str] = {}
        self.statements: list[str] = []

    def connect(self, _dsn: str) -> Any:
        return _FakeMobilePgConn(self)


class _FakeMobilePgConn:
    def __init__(self, db: _FakeMobilePg) -> None:
        self.db = db

    def __enter__(self) -> _FakeMobilePgConn:
        return self

    def __exit__(self, *_exc: object) -> None:
        return None

    def cursor(self) -> _FakeMobilePgCursor:
        return _FakeMobilePgCursor(self.db)


class _FakeMobilePgCursor:
    def __init__(self, db: _FakeMobilePg) -> None:
        self.db = db
        self.row: tuple[Any, ...] | None = None
        self.rows: list[tuple[Any, ...]] = []
        self.rowcount = 0

    def __enter__(self) -> _FakeMobilePgCursor:
        return self

    def __exit__(self, *_exc: object) -> None:
        return None

    def execute(self, sql: str, params: tuple[Any, ...] = ()) -> None:
        self.db.statements.append(sql)
        self.row = None
        self.rows = []
        self.rowcount = 0
        if sql == storage.PG_SCHEMA_LOCK or sql in PG_SCHEMA:
            return
        if sql == PG_UPSERT_PUSH_TOKEN:
            tok, learner, kind, activity, bundle, env, updated_at = params
            assert isinstance(updated_at, datetime)
            self.db.push_tokens[tok] = {
                "token": tok,
                "learner_id": learner,
                "kind": kind,
                "activity_id": activity,
                "bundle_id": bundle,
                "environment": env,
                "updated_at": updated_at,
            }
            self.rowcount = 1
        elif sql == PG_DELETE_EXCESS_PUSH_TOKENS:
            learner, _same, limit = params
            own = sorted(
                (t for t, r in self.db.push_tokens.items() if r["learner_id"] == learner),
                key=lambda t: (self.db.push_tokens[t]["updated_at"], t),
                reverse=True,
            )
            for evicted in own[limit:]:
                del self.db.push_tokens[evicted]
                self.rowcount += 1
        elif sql == PG_SELECT_PUSH_TOKENS:
            (learner,) = params
            own_rows = sorted(
                (r for r in self.db.push_tokens.values() if r["learner_id"] == learner),
                key=lambda r: (r["updated_at"], r["token"]),
                reverse=True,
            )
            self.rows = [
                (
                    r["token"],
                    r["learner_id"],
                    r["kind"],
                    r["activity_id"],
                    r["bundle_id"],
                    r["environment"],
                    r["updated_at"],
                )
                for r in own_rows
            ]
        elif sql == PG_DELETE_PUSH_TOKEN:
            tok, learner = params
            existing = self.db.push_tokens.get(tok)
            if existing is not None and existing["learner_id"] == learner:
                del self.db.push_tokens[tok]
                self.rowcount = 1
        elif sql == PG_PRUNE_PUSH_TOKEN_BY_VALUE:
            (tok,) = params
            if tok in self.db.push_tokens:
                del self.db.push_tokens[tok]
                self.rowcount = 1
        elif sql == PG_UPSERT_OAUTH_TOKEN:
            learner, provider, secret, _now = params
            self.db.oauth_tokens[(learner, provider)] = secret
            self.rowcount = 1
        elif sql == PG_SELECT_OAUTH_TOKEN:
            learner, provider = params
            found = self.db.oauth_tokens.get((learner, provider))
            self.row = None if found is None else (found,)
        elif sql == PG_DELETE_OAUTH_TOKEN:
            learner, provider = params
            if (learner, provider) in self.db.oauth_tokens:
                del self.db.oauth_tokens[(learner, provider)]
                self.rowcount = 1
        else:
            raise AssertionError(f"Unexpected SQL: {sql}")

    def fetchone(self) -> tuple[Any, ...] | None:
        return self.row

    def fetchall(self) -> list[tuple[Any, ...]]:
        return self.rows


def test_postgres_push_and_oauth_storage_round_trip() -> None:
    assert PG_CREATE_PUSH_TOKENS in PG_SCHEMA
    assert PG_CREATE_TURN_CHECKPOINTS in PG_SCHEMA
    assert PG_CREATE_OAUTH_TOKENS in PG_SCHEMA

    pg = _FakeMobilePg()
    store = PostgresStateStore("postgresql://u:p@host/db", connect_fn=pg.connect)
    for i in range(1, 12):
        store.upsert_push_token(
            "ada",
            token=_token(i),
            kind="live_activity_update",
            bundle_id="com.diversified.app",
            environment="production",
            activity_id="lesson-1",
        )
    assert len(store.list_push_tokens("ada", kind="live_activity_update", activity_id="lesson-1")) == 10
    assert store.delete_push_token("eve", _token(11)) is False
    assert store.delete_push_token("ada", _token(11)) is True
    assert store.prune_push_token_by_value(_token(10)) is True
    assert len(store.list_push_tokens("ada")) == 8

    store.save_oauth_token("ada", "AppleOAuth", "enc-val-1")
    assert store.load_oauth_token("ada", "AppleOAuth") == "enc-val-1"
    assert store.delete_oauth_token("ada", "AppleOAuth") is True
    assert store.load_oauth_token("ada", "AppleOAuth") is None
    assert json.dumps(store.list_push_tokens("ada"))  # JSON-serializable

    # Verify psycopg errors wrap cleanly
    def broken(_dsn: str) -> Any:
        raise psycopg.OperationalError("down")

    broken_store = PostgresStateStore("postgresql://u:p@host/db", connect_fn=broken)
    with pytest.raises(storage.ProgressStoreUnavailable):
        broken_store.list_push_tokens("ada")
