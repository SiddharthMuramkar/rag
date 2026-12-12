"""Tests for zero-dependency NIST P-256 ES256 signing, PKCS#8 .p8 parsing, Live Activity payloads, and APNs dispatch."""

from __future__ import annotations

import asyncio
import base64
import json
import socket
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx
import pytest

from ragbot.config import Settings
from ragbot.course.apns import (
    APNS_MAX_PAYLOAD_BYTES,
    APNS_PRODUCTION_HOST,
    APNS_SANDBOX_HOST,
    P256_G,
    P256_N,
    PROVIDER_TOKEN_TTL_SECONDS,
    ApnsDispatcher,
    build_es256_jwt,
    build_live_activity_payload,
    encode_p8_private_key,
    is_on_p256,
    p256_public_key,
    p256_sign_es256,
    p256_verify_es256,
    parse_p8_private_key,
    verify_es256_jwt,
)
from ragbot.course.catalog import COURSES
from ragbot.course.service import LIVE_ACTIVITY_STATE_MAX_BYTES, build_live_activity_content_state, short_widget_label
from ragbot.course.storage import SQLiteStateStore

# Official RFC 6979 Appendix A.2.5 (ECDSA P-256 / SHA-256) test vector
RFC6979_X = 0xC9AFA9D845BA75166B5C215767B1D6934E50C3DB36E89B127B8A622B120F6721
RFC6979_UX = 0x60FED4BA255A9D31C961EB74C6356D68C049B8923B61FA6CE669622E60F29FB6
RFC6979_UY = 0x7903FE1008B8BC99A41AE9E95628BC64F2F1B20C2D7E9F5177A3C294D4462299
RFC6979_SAMPLE_R = 0xEFD48B2AACB6A8FD1140DD9CD45E81D69D2C877B56AAF991C34D0EA84EAF3716
RFC6979_SAMPLE_S = 0xF7CB1C942D657C41D436C7A1B6E29F65F3E900DBB9AFF4064DC4AB2F843ACDA8
RFC6979_TEST_R = 0xF1ABB023518351CD71D881567B1EA663ED3EFCF6C5132B354F28D3B0B7D38367
RFC6979_TEST_S = 0x019F4113742A2B14BD25926B49C649155F267E60D3814B4C0CC84250E46F0083

SAMPLE_P8 = encode_p8_private_key(RFC6979_X)
SAMPLE_TOKEN = "ab" * 32


def _live_apns_settings(**overrides: Any) -> Settings:
    base: dict[str, Any] = {
        "offline": False,
        "apns_key_id": "KEY1234567",
        "apns_team_id": "TEAM123456",
        "apns_private_key": SAMPLE_P8,
        "apns_bundle_id": "com.diversified.app",
    }
    base.update(overrides)
    return Settings(**base)


# ---------------------------------------------------------------------------------------------------------------
# Real NIST P-256 curve math, RFC 6979 vectors, PKCS#8 .p8 parsing, and ES256 JWT verification
# ---------------------------------------------------------------------------------------------------------------


def test_p256_curve_math_and_rfc6979_vectors() -> None:
    assert is_on_p256(P256_G)
    assert not is_on_p256(None)
    assert not is_on_p256((0, 0))

    pub = p256_public_key(RFC6979_X)
    assert pub == (RFC6979_UX, RFC6979_UY)
    assert is_on_p256(pub)

    sig_sample = p256_sign_es256(RFC6979_X, b"sample")
    assert len(sig_sample) == 64
    assert int.from_bytes(sig_sample[:32], "big") == RFC6979_SAMPLE_R
    assert int.from_bytes(sig_sample[32:], "big") == RFC6979_SAMPLE_S
    assert p256_verify_es256(pub, b"sample", sig_sample)
    assert not p256_verify_es256(pub, b"tampered", sig_sample)
    assert not p256_verify_es256(pub, b"sample", b"\x00" * 64)
    assert not p256_verify_es256(pub, b"sample", sig_sample[:-1])

    sig_test = p256_sign_es256(SAMPLE_P8, b"test")
    assert int.from_bytes(sig_test[:32], "big") == RFC6979_TEST_R
    assert int.from_bytes(sig_test[32:], "big") == RFC6979_TEST_S
    assert p256_verify_es256(pub, b"test", sig_test)


def test_p8_pkcs8_and_sec1_parsing_and_error_handling() -> None:
    assert parse_p8_private_key(SAMPLE_P8) == RFC6979_X
    # Literal \n escapes (common in single-line CI/Vercel env vars) parse identically.
    escaped = SAMPLE_P8.replace("\n", "\\n")
    assert parse_p8_private_key(escaped) == RFC6979_X

    # Raw SEC 1 ECPrivateKey (version 1 + explicit prime256v1 OID) also parses cleanly.
    from ragbot.course.apns import _OID_PRIME256V1, _encode_der_tlv

    sec1_der = _encode_der_tlv(
        0x30,
        _encode_der_tlv(0x02, b"\x01")
        + _encode_der_tlv(0x04, RFC6979_X.to_bytes(32, "big"))
        + _encode_der_tlv(0xA0, _encode_der_tlv(0x06, _OID_PRIME256V1)),
    )
    sec1_pem = f"-----BEGIN EC PRIVATE KEY-----\n{base64.b64encode(sec1_der).decode()}\n-----END EC PRIVATE KEY-----\n"
    assert parse_p8_private_key(sec1_pem) == RFC6979_X

    for bad in ("", "   ", "-----BEGIN PRIVATE KEY-----\n-----END PRIVATE KEY-----", "not-base64!!!"):
        with pytest.raises(ValueError):
            parse_p8_private_key(bad)
    for bad_scalar in (0, -1, P256_N, P256_N + 5, True):
        with pytest.raises(ValueError):
            encode_p8_private_key(bad_scalar)  # type: ignore[arg-type]


def test_es256_jwt_generation_verification_and_45m_cache() -> None:
    now = 1_765_500_000.0
    dispatcher = ApnsDispatcher(_live_apns_settings(), clock=lambda: now)
    pub = p256_public_key(SAMPLE_P8)

    jwt_1 = dispatcher.provider_jwt()
    header, claims = verify_es256_jwt(jwt_1, pub)
    assert header == {"alg": "ES256", "kid": "KEY1234567"}
    assert claims == {"iss": "TEAM123456", "iat": 1_765_500_000}

    # Within 45 minutes: exact cached token returned without regenerating.
    now += PROVIDER_TOKEN_TTL_SECONDS - 10
    assert dispatcher.provider_jwt() == jwt_1

    # Past 45 minutes: freshly signed token with new iat.
    now += 15
    jwt_2 = dispatcher.provider_jwt()
    assert jwt_2 != jwt_1
    _, claims_2 = verify_es256_jwt(jwt_2, pub)
    assert claims_2["iat"] == int(now)

    # Tampered signature is rejected.
    parts = jwt_2.split(".")
    bad_sig = ("A" if parts[2][0] != "A" else "B") + parts[2][1:]
    with pytest.raises(ValueError, match="Invalid ES256 JWT signature"):
        verify_es256_jwt(f"{parts[0]}.{parts[1]}.{bad_sig}", pub)
    with pytest.raises(ValueError, match="three dot-separated"):
        verify_es256_jwt("not-a-jwt", pub)

    direct = build_es256_jwt(key_id="K1", team_id="T1", private_key=SAMPLE_P8, issued_at=1_700_000_000)
    h, c = verify_es256_jwt(direct, pub)
    assert (h["kid"], c["iss"], c["iat"]) == ("K1", "T1", 1_700_000_000)


# ---------------------------------------------------------------------------------------------------------------
# Live Activity ContentState & < 4,096-byte payload enforcement
# ---------------------------------------------------------------------------------------------------------------


def test_live_activity_content_state_and_payload_under_4096_bytes() -> None:
    lesson = COURSES[0].lessons[0]
    state = build_live_activity_content_state(
        lesson,
        lesson_step="visual",
        tutor_phase="waiting_answer",
        progress_pct=60,
        active_widget_name="ValuationCalculator",
        calculator_preset="wacc",
        is_confusion_mode=False,
        step_index=2,
        active_step_id=lesson.steps[0].id,
        quiz_answered=3,
        quiz_total=5,
        exam_score_pct=90,
        exam_unlocked=True,
        streak_count=4,
        session_started_at_epoch=1_765_520_000,
    )
    assert state["activeWidgetName"] == "WACC Calc"
    assert state["sessionStartedAtEpoch"] == 1_765_520_000
    assert state["quizAnswered"] == 3 and state["quizTotal"] == 5
    assert state["examScorePct"] == 90 and state["streakCount"] == 4
    assert len(json.dumps(state, separators=(",", ":")).encode("utf-8")) < LIVE_ACTIVITY_STATE_MAX_BYTES
    assert short_widget_label("ConceptBreakdownMap") == "Concept Map"
    assert short_widget_label(None) is None

    start_payload = build_live_activity_payload(
        "start",
        content_state=state,
        timestamp=1_765_520_000,
        attributes={
            "courseSlug": lesson.course_slug,
            "courseCode": COURSES[0].code,
            "lessonId": lesson.id,
            "totalSteps": len(lesson.steps),
            "sessionStartedAtEpoch": datetime(2026, 12, 12, tzinfo=UTC),
        },
        stale_date=1_765_523_600,
        relevance_score=80,
        alert={"title": "Lesson Active", "body": "Step 2 ready"},
    )
    assert start_payload["aps"]["event"] == "start"
    assert start_payload["aps"]["attributes-type"] == "DiversifiedLessonAttributes"
    assert isinstance(start_payload["aps"]["attributes"]["sessionStartedAtEpoch"], int)
    assert len(json.dumps(start_payload, separators=(",", ":")).encode("utf-8")) < APNS_MAX_PAYLOAD_BYTES

    # Oversized text is truncated cleanly so serialized JSON stays strictly < 4,096 bytes.
    oversized = build_live_activity_payload(
        "end",
        content_state={**state, "lessonTitle": "Long title " * 600},
        timestamp=1_765_520_500,
        dismissal_date=1_765_522_300,
        alert={"title": "Done", "body": "Huge alert body " * 500},
    )
    raw = json.dumps(oversized, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    assert len(raw) < APNS_MAX_PAYLOAD_BYTES
    assert oversized["aps"]["dismissal-date"] == 1_765_522_300
    assert oversized["aps"]["content-state"]["lessonTitle"].endswith("…")

    with pytest.raises(ValueError, match="Live Activity event"):
        build_live_activity_payload("invalid", content_state=state)  # type: ignore[arg-type]


# ---------------------------------------------------------------------------------------------------------------
# ApnsDispatcher: offline no-op, headers, sandbox/prod routing, 410/400 auto-pruning & blocked hosts
# ---------------------------------------------------------------------------------------------------------------


def test_apns_dispatcher_no_ops_offline_and_when_unconfigured() -> None:
    payload = build_live_activity_payload("update", content_state={"lessonStep": "concept"}, timestamp=1_765_500_000)

    offline_dispatcher = ApnsDispatcher(_live_apns_settings(offline=True))
    assert not offline_dispatcher.is_configured
    res_offline = asyncio.run(offline_dispatcher.send(token=SAMPLE_TOKEN, payload=payload))
    assert res_offline.sent is False and res_offline.skipped_reason == "offline"

    unconfigured = ApnsDispatcher(Settings(offline=False))
    assert not unconfigured.is_configured
    res_unconf = asyncio.run(unconfigured.send(token=SAMPLE_TOKEN, payload=payload))
    assert res_unconf.sent is False and res_unconf.skipped_reason == "unconfigured"


def test_apns_dispatcher_sends_expected_headers_and_prunes_on_410_and_400_bad_device_token(tmp_path: Path) -> None:
    captured: list[httpx.Request] = []
    responses = [
        httpx.Response(200),
        httpx.Response(410, json={"reason": "Unregistered"}),
        httpx.Response(400, json={"reason": "BadDeviceToken"}),
    ]

    def handler(request: httpx.Request) -> httpx.Response:
        captured.append(request)
        return responses.pop(0)

    store = SQLiteStateStore(tmp_path / "apns.db")
    tok_ok = "11" * 32
    tok_410 = "22" * 32
    tok_400 = "33" * 32
    lesson_id = COURSES[0].lessons[0].id
    for tok, env in ((tok_ok, "production"), (tok_410, "sandbox"), (tok_400, "production")):
        store.upsert_push_token(
            "ada",
            token=tok,
            kind="live_activity_update",
            bundle_id="com.diversified.app",
            environment=env,  # type: ignore[arg-type]
            activity_id=lesson_id,
        )

    dispatcher = ApnsDispatcher(
        _live_apns_settings(),
        transport=httpx.MockTransport(handler),
        clock=lambda: 1_765_500_000.0,
    )
    payload = build_live_activity_payload("update", content_state={"progressPct": 50}, timestamp=1_765_500_000)

    # 1. Production 200 OK
    r1 = asyncio.run(
        dispatcher.send(
            token=tok_ok,
            payload=payload,
            environment="production",
            priority=5,
            prune_token=store.prune_push_token_by_value,
        )
    )
    assert r1.sent is True and r1.status_code == 200 and r1.pruned is False
    req1 = captured[0]
    assert str(req1.url) == f"{APNS_PRODUCTION_HOST}/3/device/{tok_ok}"
    assert req1.headers["apns-push-type"] == "liveactivity"
    assert req1.headers["apns-topic"] == "com.diversified.app.push-type.liveactivity"
    assert req1.headers["apns-priority"] == "5"
    assert req1.headers["apns-expiration"] == str(1_765_500_300)
    assert req1.headers["authorization"].startswith("bearer ")
    verify_es256_jwt(req1.headers["authorization"].split(" ", 1)[1], p256_public_key(SAMPLE_P8))

    # 2. Sandbox 410 Unregistered -> auto-pruned
    r2 = asyncio.run(
        dispatcher.send(
            token=tok_410,
            payload=payload,
            environment="sandbox",
            priority=10,
            prune_token=store.prune_push_token_by_value,
        )
    )
    assert r2.sent is False and r2.status_code == 410 and r2.reason == "Unregistered" and r2.pruned is True
    assert str(captured[1].url) == f"{APNS_SANDBOX_HOST}/3/device/{tok_410}"
    assert captured[1].headers["apns-priority"] == "10"

    # 3. 400 BadDeviceToken -> auto-pruned
    r3 = asyncio.run(
        dispatcher.send(
            token=tok_400,
            payload=payload,
            environment="production",
            priority=10,
            prune_token=store.prune_push_token_by_value,
        )
    )
    assert r3.sent is False and r3.status_code == 400 and r3.reason == "BadDeviceToken" and r3.pruned is True

    # Only the valid token remains in storage.
    remaining = [entry["token"] for entry in store.list_push_tokens("ada")]
    assert remaining == [tok_ok]


def test_apns_dispatch_to_learner_and_network_error_handling(tmp_path: Path) -> None:
    store = SQLiteStateStore(tmp_path / "apns2.db")
    lesson = COURSES[0].lessons[0]
    store.upsert_push_token(
        "ada",
        token=SAMPLE_TOKEN,
        kind="live_activity_update",
        bundle_id="com.diversified.app",
        environment="sandbox",
        activity_id=lesson.id,
    )

    def fail_transport(_req: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("simulated network outage")

    dispatcher = ApnsDispatcher(
        _live_apns_settings(),
        transport=httpx.MockTransport(fail_transport),
        clock=lambda: 1_765_500_000.0,
    )
    state = build_live_activity_content_state(lesson, lesson_step="concept", tutor_phase="idle", progress_pct=25)
    results = asyncio.run(
        dispatcher.dispatch_live_activity_update(store, "ada", lesson_id=lesson.id, content_state=state)
    )
    assert len(results) == 1
    assert results[0].sent is False and results[0].reason == "ConnectError" and results[0].pruned is False


@pytest.mark.parametrize(
    "url",
    [
        "https://api.push.apple.com/3/device/deadbeef",
        "https://api.sandbox.push.apple.com/3/device/deadbeef",
        "https://appleid.apple.com/auth/revoke",
    ],
)
def test_conftest_blocks_live_apple_and_apns_hosts(url: str) -> None:
    with pytest.raises(RuntimeError, match="Blocked outbound HTTP request"):
        with httpx.Client() as client:
            client.post(url)

    async def _async_call() -> None:
        async with httpx.AsyncClient() as client:
            await client.post(url)

    with pytest.raises(RuntimeError, match="Blocked outbound async HTTP request"):
        asyncio.run(_async_call())


@pytest.mark.parametrize("host", ["api.push.apple.com", "api.sandbox.push.apple.com", "appleid.apple.com"])
def test_conftest_blocks_socket_to_apple_and_apns_hosts(host: str) -> None:
    with pytest.raises(RuntimeError, match="Blocked outbound socket connection"):
        socket.create_connection((host, 443), timeout=0.1)
    with pytest.raises(RuntimeError, match="Blocked outbound DNS lookup"):
        socket.getaddrinfo(host, 443)
