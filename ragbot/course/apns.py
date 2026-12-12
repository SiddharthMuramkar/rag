"""Zero-dependency Apple Push Notification service (APNs) Live Activity dispatcher.

Implements pure-stdlib NIST P-256 (secp256r1) ECDSA ES256 signing (RFC 6979 deterministic nonces),
PKCS#8 ``.p8`` PEM key parsing, 45-minute provider JWT caching, strict < 4,096-byte ActivityKit
payload construction, and async HTTP/2 dispatch via ``httpx.AsyncClient(http2=True)``.

Never opens outbound connections in offline mode (``settings.offline=True``) or when ``APNS_*``
credentials are unset, and never logs private keys or full device tokens.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import importlib.util
import inspect
import json
import logging
import threading
import time
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Literal

import httpx

from ragbot.config import DEFAULT_APNS_BUNDLE_ID, Settings
from ragbot.course.storage import ProgressStore, PushEnvironment

logger = logging.getLogger("ragbot.apns")

# ---------------------------------------------------------------------------------------------------------------
# NIST P-256 (secp256r1 / prime256v1) domain parameters (FIPS 186-4 / SEC 2)
# ---------------------------------------------------------------------------------------------------------------

P256_P = 0xFFFFFFFF00000001000000000000000000000000FFFFFFFFFFFFFFFFFFFFFFFF
P256_A = P256_P - 3
P256_B = 0x5AC635D8AA3A93E7B3EBBD55769886BC651D06B0CC53B0F63BCE3C3E27D2604B
P256_GX = 0x6B17D1F2E12C4247F8BCE6E563A440F277037D812DEB33A0F4A13945D898C296
P256_GY = 0x4FE342E2FE1A7F9B8EE7EB4A7C0F9E162BCE33576B315ECECBB6406837BF51F5
P256_N = 0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551
P256_G: tuple[int, int] = (P256_GX, P256_GY)

# ASN.1 DER OIDs for PKCS#8 / SEC 1 EC keys
_OID_EC_PUBLIC_KEY = bytes.fromhex("2a8648ce3d0201")  # 1.2.840.10045.2.1
_OID_PRIME256V1 = bytes.fromhex("2a8648ce3d030107")  # 1.2.840.10045.3.1.7

PROVIDER_TOKEN_TTL_SECONDS = 2700  # 45 minutes (Apple allows up to 60 min; rejects < 20 min rotation spam)
APNS_MAX_PAYLOAD_BYTES = 4096  # Strict ActivityKit / APNs UTF-8 JSON ceiling (< 4096 bytes)
APNS_DEFAULT_EXPIRATION_SECONDS = 300
APNS_PRODUCTION_HOST = "https://api.push.apple.com"
APNS_SANDBOX_HOST = "https://api.sandbox.push.apple.com"
APNS_PRUNE_REASONS = frozenset({"BadDeviceToken", "Unregistered", "DeviceTokenNotForTopic"})
DEFAULT_ATTRIBUTES_TYPE = "DiversifiedLessonAttributes"

LiveActivityEvent = Literal["start", "update", "end"]
ApnsPushType = Literal["liveactivity", "alert"]
ApnsPriority = Literal[5, 10]
PruneTokenFn = Callable[[str], Any]

_AffinePoint = tuple[int, int] | None
_JacobianPoint = tuple[int, int, int] | None


# ---------------------------------------------------------------------------------------------------------------
# Pure-stdlib NIST P-256 curve arithmetic & RFC 6979 ES256 signing
# ---------------------------------------------------------------------------------------------------------------


def is_on_p256(point: _AffinePoint) -> bool:
    """Return True if ``point`` lies on the NIST P-256 curve."""
    if point is None:
        return False
    x, y = point
    if not (0 <= x < P256_P and 0 <= y < P256_P):
        return False
    lhs = (y * y) % P256_P
    rhs = (pow(x, 3, P256_P) + P256_A * x + P256_B) % P256_P
    return lhs == rhs


def _to_affine(point: _JacobianPoint) -> _AffinePoint:
    if point is None:
        return None
    x, y, z = point
    if z == 0:
        return None
    z_inv = pow(z, -1, P256_P)
    z_inv2 = (z_inv * z_inv) % P256_P
    z_inv3 = (z_inv2 * z_inv) % P256_P
    return ((x * z_inv2) % P256_P, (y * z_inv3) % P256_P)


def _point_double(point: _JacobianPoint) -> _JacobianPoint:
    """Jacobian point doubling specialized for a = -3 mod p (dbl-2001-b)."""
    if point is None:
        return None
    x1, y1, z1 = point
    if y1 == 0 or z1 == 0:
        return None
    delta = (z1 * z1) % P256_P
    gamma = (y1 * y1) % P256_P
    beta = (x1 * gamma) % P256_P
    alpha = (3 * (x1 - delta) * (x1 + delta)) % P256_P
    x3 = (alpha * alpha - 8 * beta) % P256_P
    z3 = ((y1 + z1) * (y1 + z1) - gamma - delta) % P256_P
    y3 = (alpha * (4 * beta - x3) - 8 * gamma * gamma) % P256_P
    return (x3, y3, z3)


def _point_add(p1: _JacobianPoint, p2: _JacobianPoint) -> _JacobianPoint:
    """Jacobian point addition."""
    if p1 is None:
        return p2
    if p2 is None:
        return p1
    x1, y1, z1 = p1
    x2, y2, z2 = p2
    if z1 == 0:
        return p2
    if z2 == 0:
        return p1
    z1_sq = (z1 * z1) % P256_P
    z2_sq = (z2 * z2) % P256_P
    u1 = (x1 * z2_sq) % P256_P
    u2 = (x2 * z1_sq) % P256_P
    s1 = (y1 * z2 * z2_sq) % P256_P
    s2 = (y2 * z1 * z1_sq) % P256_P
    h = (u2 - u1) % P256_P
    r = (s2 - s1) % P256_P
    if h == 0:
        return _point_double(p1) if r == 0 else None
    h2 = (h * h) % P256_P
    h3 = (h * h2) % P256_P
    u1_h2 = (u1 * h2) % P256_P
    x3 = (r * r - h3 - 2 * u1_h2) % P256_P
    y3 = (r * (u1_h2 - x3) - s1 * h3) % P256_P
    z3 = (h * z1 * z2) % P256_P
    return (x3, y3, z3)


def _scalar_mult(scalar: int, point: tuple[int, int]) -> _AffinePoint:
    """Compute ``scalar * point`` on P-256 via a 256-step Montgomery ladder."""
    k = scalar % P256_N
    if k == 0:
        return None
    r0: _JacobianPoint = None
    r1: _JacobianPoint = (point[0], point[1], 1)
    for bit in range(255, -1, -1):
        if (k >> bit) & 1:
            r0 = _point_add(r0, r1)
            r1 = _point_double(r1)
        else:
            r1 = _point_add(r0, r1)
            r0 = _point_double(r0)
    return _to_affine(r0)


def _validate_private_scalar(scalar: int) -> int:
    if not isinstance(scalar, int) or isinstance(scalar, bool) or not (1 <= scalar < P256_N):
        raise ValueError("P-256 private scalar must be an integer in [1, n - 1]")
    return scalar


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(text: str) -> bytes:
    padding = "=" * (-len(text) % 4)
    return base64.urlsafe_b64decode(text + padding)


# ---------------------------------------------------------------------------------------------------------------
# ASN.1 DER / PKCS#8 (.p8) PEM parsing and encoding
# ---------------------------------------------------------------------------------------------------------------


def _read_der_tlv(data: bytes, offset: int) -> tuple[int, bytes, int]:
    if offset >= len(data):
        raise ValueError("Truncated DER structure")
    tag = data[offset]
    offset += 1
    if offset >= len(data):
        raise ValueError("Truncated DER length")
    first_len = data[offset]
    offset += 1
    if first_len < 0x80:
        length = first_len
    else:
        num_bytes = first_len & 0x7F
        if num_bytes == 0 or offset + num_bytes > len(data):
            raise ValueError("Invalid DER length encoding")
        length = int.from_bytes(data[offset : offset + num_bytes], "big")
        offset += num_bytes
    end = offset + length
    if end > len(data):
        raise ValueError("DER element length exceeds buffer")
    return tag, data[offset:end], end


def _encode_der_tlv(tag: int, value: bytes) -> bytes:
    length = len(value)
    if length < 0x80:
        len_bytes = bytes([length])
    else:
        encoded = length.to_bytes((length.bit_length() + 7) // 8, "big")
        len_bytes = bytes([0x80 | len(encoded)]) + encoded
    return bytes([tag]) + len_bytes + value


def _parse_ec_private_key_der(der: bytes, *, curve_verified: bool) -> int:
    tag, seq, end = _read_der_tlv(der, 0)
    if tag != 0x30 or end != len(der):
        raise ValueError("ECPrivateKey must be a DER SEQUENCE")
    v_tag, v_bytes, pos = _read_der_tlv(seq, 0)
    if v_tag != 0x02 or int.from_bytes(v_bytes, "big") != 1:
        raise ValueError("ECPrivateKey version must be 1")
    k_tag, key_bytes, pos = _read_der_tlv(seq, pos)
    if k_tag != 0x04 or not (1 <= len(key_bytes) <= 32):
        raise ValueError("ECPrivateKey scalar OCTET STRING must be 1..32 bytes")
    while pos < len(seq):
        opt_tag, opt_val, pos = _read_der_tlv(seq, pos)
        if opt_tag == 0xA0:  # [0] parameters OPTIONAL
            oid_tag, oid_val, oid_end = _read_der_tlv(opt_val, 0)
            if oid_tag != 0x06 or oid_end != len(opt_val) or oid_val != _OID_PRIME256V1:
                raise ValueError("Unsupported EC curve OID; expected prime256v1 (P-256)")
            curve_verified = True
    if not curve_verified:
        raise ValueError("EC private key did not declare prime256v1 (P-256) curve parameters")
    return _validate_private_scalar(int.from_bytes(key_bytes, "big"))


def parse_p8_private_key(pem: str) -> int:
    """Parse an Apple APNs ``.p8`` PKCS#8 (or SEC 1 EC) PEM private key and return the P-256 scalar ``d``."""
    if not isinstance(pem, str) or not pem.strip():
        raise ValueError("APNs private key PEM must be a non-empty string")
    normalized = pem.replace("\\n", "\n").strip()
    lines = [line.strip() for line in normalized.splitlines() if line.strip() and not line.strip().startswith("-----")]
    if not lines:
        raise ValueError("APNs private key PEM contains no base64 payload")
    try:
        der = base64.b64decode("".join(lines), validate=True)
    except ValueError as exc:
        raise ValueError("APNs private key PEM is not valid base64") from exc

    outer_tag, outer_seq, outer_end = _read_der_tlv(der, 0)
    if outer_tag != 0x30 or outer_end != len(der):
        raise ValueError("Private key DER must be a single SEQUENCE")
    first_tag, first_val, pos = _read_der_tlv(outer_seq, 0)
    if first_tag != 0x02:
        raise ValueError("Private key SEQUENCE must start with version INTEGER")
    version = int.from_bytes(first_val, "big")
    if version == 0:
        # PKCS#8 PrivateKeyInfo: version(0), AlgorithmIdentifier, OCTET STRING(ECPrivateKey)
        alg_tag, alg_seq, pos = _read_der_tlv(outer_seq, pos)
        if alg_tag != 0x30:
            raise ValueError("PKCS#8 PrivateKeyInfo missing AlgorithmIdentifier SEQUENCE")
        oid_tag, alg_oid, alg_pos = _read_der_tlv(alg_seq, 0)
        if oid_tag != 0x06 or alg_oid != _OID_EC_PUBLIC_KEY:
            raise ValueError("PKCS#8 key algorithm is not id-ecPublicKey")
        curve_verified = False
        if alg_pos < len(alg_seq):
            param_tag, param_oid, param_end = _read_der_tlv(alg_seq, alg_pos)
            if param_tag != 0x06 or param_end != len(alg_seq) or param_oid != _OID_PRIME256V1:
                raise ValueError("PKCS#8 EC curve parameter is not prime256v1 (P-256)")
            curve_verified = True
        priv_tag, priv_octets, _pos = _read_der_tlv(outer_seq, pos)
        if priv_tag != 0x04:
            raise ValueError("PKCS#8 PrivateKeyInfo missing privateKey OCTET STRING")
        return _parse_ec_private_key_der(priv_octets, curve_verified=curve_verified)
    if version == 1:
        # Raw SEC 1 ECPrivateKey PEM
        return _parse_ec_private_key_der(der, curve_verified=False)
    raise ValueError(f"Unsupported private key version: {version}")


def encode_p8_private_key(private_scalar: int) -> str:
    """Encode a P-256 scalar ``d`` as a standard PKCS#8 ``.p8`` PEM string."""
    d = _validate_private_scalar(private_scalar)
    pub = _scalar_mult(d, P256_G)
    assert pub is not None
    pub_uncompressed = b"\x04" + pub[0].to_bytes(32, "big") + pub[1].to_bytes(32, "big")
    ec_priv_body = (
        _encode_der_tlv(0x02, b"\x01")
        + _encode_der_tlv(0x04, d.to_bytes(32, "big"))
        + _encode_der_tlv(0xA1, _encode_der_tlv(0x03, b"\x00" + pub_uncompressed))
    )
    ec_priv_der = _encode_der_tlv(0x30, ec_priv_body)
    alg_id = _encode_der_tlv(
        0x30,
        _encode_der_tlv(0x06, _OID_EC_PUBLIC_KEY) + _encode_der_tlv(0x06, _OID_PRIME256V1),
    )
    pkcs8_der = _encode_der_tlv(
        0x30,
        _encode_der_tlv(0x02, b"\x00") + alg_id + _encode_der_tlv(0x04, ec_priv_der),
    )
    encoded = base64.b64encode(pkcs8_der).decode("ascii")
    wrapped = "\n".join(encoded[i : i + 64] for i in range(0, len(encoded), 64))
    return f"-----BEGIN PRIVATE KEY-----\n{wrapped}\n-----END PRIVATE KEY-----\n"


def _resolve_scalar(private_key: int | str) -> int:
    return parse_p8_private_key(private_key) if isinstance(private_key, str) else _validate_private_scalar(private_key)


def p256_public_key(private_key: int | str) -> tuple[int, int]:
    """Derive the affine public key ``(x, y)`` for a P-256 scalar or ``.p8`` PEM key."""
    d = _resolve_scalar(private_key)
    point = _scalar_mult(d, P256_G)
    if point is None:  # pragma: no cover - impossible for 1 <= d < n
        raise ValueError("Invalid P-256 private scalar")
    return point


def _rfc6979_sign(private_scalar: int, digest: bytes) -> tuple[int, int]:
    """Deterministic RFC 6979 (SHA-256) ECDSA signature over a 32-byte digest on P-256."""
    z = int.from_bytes(digest, "big")
    x_bytes = private_scalar.to_bytes(32, "big")
    h1_reduced = (z % P256_N).to_bytes(32, "big")
    v = b"\x01" * 32
    k = b"\x00" * 32
    k = hmac.new(k, v + b"\x00" + x_bytes + h1_reduced, hashlib.sha256).digest()
    v = hmac.new(k, v, hashlib.sha256).digest()
    k = hmac.new(k, v + b"\x01" + x_bytes + h1_reduced, hashlib.sha256).digest()
    v = hmac.new(k, v, hashlib.sha256).digest()
    while True:
        v = hmac.new(k, v, hashlib.sha256).digest()
        candidate = int.from_bytes(v, "big")
        if 1 <= candidate < P256_N:
            point = _scalar_mult(candidate, P256_G)
            if point is not None:
                r = point[0] % P256_N
                if r != 0:
                    s = (pow(candidate, -1, P256_N) * (z + r * private_scalar)) % P256_N
                    if s != 0:
                        return r, s
        k = hmac.new(k, v + b"\x00", hashlib.sha256).digest()
        v = hmac.new(k, v, hashlib.sha256).digest()


def p256_sign_es256(private_key: int | str, message: bytes) -> bytes:
    """Sign ``message`` with NIST P-256 ECDSA (SHA-256, RFC 6979) and return 64-byte IEEE P1363 ``r || s``."""
    d = _resolve_scalar(private_key)
    digest = hashlib.sha256(message).digest()
    r, s = _rfc6979_sign(d, digest)
    return r.to_bytes(32, "big") + s.to_bytes(32, "big")


def p256_verify_es256(public_key: tuple[int, int], message: bytes, signature: bytes) -> bool:
    """Verify a 64-byte IEEE P1363 ES256 signature against affine P-256 ``public_key``."""
    if len(signature) != 64 or not is_on_p256(public_key):
        return False
    r = int.from_bytes(signature[:32], "big")
    s = int.from_bytes(signature[32:], "big")
    if not (1 <= r < P256_N and 1 <= s < P256_N):
        return False
    z = int.from_bytes(hashlib.sha256(message).digest(), "big")
    w = pow(s, -1, P256_N)
    u1 = (z * w) % P256_N
    u2 = (r * w) % P256_N
    p1 = _scalar_mult(u1, P256_G)
    p2 = _scalar_mult(u2, public_key)
    j1: _JacobianPoint = None if p1 is None else (p1[0], p1[1], 1)
    j2: _JacobianPoint = None if p2 is None else (p2[0], p2[1], 1)
    result = _to_affine(_point_add(j1, j2))
    return result is not None and (result[0] % P256_N) == r


def build_es256_jwt(
    *,
    key_id: str,
    team_id: str,
    private_key: int | str,
    issued_at: int | None = None,
) -> str:
    """Build an Apple APNs ES256 provider JWT (header ``alg=ES256, kid``; claims ``iss, iat``)."""
    iat = int(time.time()) if issued_at is None else int(issued_at)
    header = _b64url_encode(json.dumps({"alg": "ES256", "kid": key_id}, separators=(",", ":")).encode("utf-8"))
    claims = _b64url_encode(json.dumps({"iss": team_id, "iat": iat}, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{header}.{claims}".encode("ascii")
    signature = _b64url_encode(p256_sign_es256(private_key, signing_input))
    return f"{header}.{claims}.{signature}"


def verify_es256_jwt(token: str, public_key: tuple[int, int]) -> tuple[dict[str, Any], dict[str, Any]]:
    """Verify an ES256 JWT against ``public_key`` and return ``(header, claims)``; raises ValueError if invalid."""
    parts = token.split(".")
    if len(parts) != 3:
        raise ValueError("JWT must have three dot-separated segments")
    header_b64, claims_b64, sig_b64 = parts
    signing_input = f"{header_b64}.{claims_b64}".encode("ascii")
    signature = _b64url_decode(sig_b64)
    if not p256_verify_es256(public_key, signing_input, signature):
        raise ValueError("Invalid ES256 JWT signature")
    header = json.loads(_b64url_decode(header_b64).decode("utf-8"))
    claims = json.loads(_b64url_decode(claims_b64).decode("utf-8"))
    if not isinstance(header, dict) or not isinstance(claims, dict):
        raise ValueError("JWT header and claims must be JSON objects")
    return header, claims


# ---------------------------------------------------------------------------------------------------------------
# Live Activity payload builder (< 4,096 UTF-8 bytes enforced)
# ---------------------------------------------------------------------------------------------------------------


def _normalize_epoch_values(mapping: Mapping[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for key, value in mapping.items():
        if isinstance(value, datetime):
            out[key] = int(value.timestamp())
        elif isinstance(value, Mapping):
            out[key] = _normalize_epoch_values(value)
        else:
            out[key] = value
    return out


def _payload_size(payload: Mapping[str, Any]) -> int:
    return len(json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode("utf-8"))


def _truncate_text(text: str, max_chars: int) -> str:
    if len(text) <= max_chars:
        return text
    if max_chars <= 1:
        return text[:max_chars]
    return f"{text[: max_chars - 1]}…"


def build_live_activity_payload(
    event: LiveActivityEvent,
    *,
    content_state: Mapping[str, Any],
    timestamp: int | None = None,
    attributes_type: str | None = None,
    attributes: Mapping[str, Any] | None = None,
    stale_date: int | None = None,
    dismissal_date: int | None = None,
    relevance_score: int | float | None = None,
    alert: Mapping[str, Any] | None = None,
) -> dict[str, Any]:
    """Build an Apple APNs Live Activity JSON payload guaranteed to serialize to strictly < 4,096 UTF-8 bytes."""
    if event not in ("start", "update", "end"):
        raise ValueError(f"Live Activity event must be 'start', 'update', or 'end', got {event!r}")
    now_ts = int(time.time()) if timestamp is None else int(timestamp)
    state = _normalize_epoch_values(content_state)
    if "sessionStartedAtEpoch" in state and state["sessionStartedAtEpoch"] is not None:
        state["sessionStartedAtEpoch"] = int(state["sessionStartedAtEpoch"])
    aps: dict[str, Any] = {
        "timestamp": now_ts,
        "event": event,
        "content-state": state,
    }
    if attributes is not None:
        normalized_attrs = _normalize_epoch_values(attributes)
        if "sessionStartedAtEpoch" in normalized_attrs and normalized_attrs["sessionStartedAtEpoch"] is not None:
            normalized_attrs["sessionStartedAtEpoch"] = int(normalized_attrs["sessionStartedAtEpoch"])
        aps["attributes-type"] = attributes_type or DEFAULT_ATTRIBUTES_TYPE
        aps["attributes"] = normalized_attrs
    elif attributes_type is not None:
        aps["attributes-type"] = attributes_type
    if stale_date is not None:
        aps["stale-date"] = int(stale_date)
    if dismissal_date is not None:
        aps["dismissal-date"] = int(dismissal_date)
    if relevance_score is not None:
        aps["relevance-score"] = relevance_score
    if alert is not None:
        aps["alert"] = _normalize_epoch_values(alert)

    payload: dict[str, Any] = {"aps": aps}
    if _payload_size(payload) < APNS_MAX_PAYLOAD_BYTES:
        return payload

    # Progressively trim long descriptive text fields until the UTF-8 JSON fits strictly under 4,096 bytes.
    for limit in (120, 64, 32, 16, 8):
        for container_key in ("alert", "content-state", "attributes"):
            container = aps.get(container_key)
            if not isinstance(container, dict):
                continue
            for field_key in list(container):
                val = container[field_key]
                if isinstance(val, str) and len(val) > limit:
                    container[field_key] = _truncate_text(val, limit)
                    if _payload_size(payload) < APNS_MAX_PAYLOAD_BYTES:
                        return payload
    if "alert" in aps:
        aps.pop("alert", None)
        if _payload_size(payload) < APNS_MAX_PAYLOAD_BYTES:
            return payload
    raise ValueError(f"APNs Live Activity payload exceeds {APNS_MAX_PAYLOAD_BYTES} bytes even after truncation")


# ---------------------------------------------------------------------------------------------------------------
# Async HTTP/2 APNs dispatcher with 45-minute JWT cache and 410/400 auto-pruning
# ---------------------------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class ApnsDispatchResult:
    sent: bool
    status_code: int | None = None
    reason: str | None = None
    pruned: bool = False
    skipped_reason: str | None = None


class ApnsDispatcher:
    """Async HTTP/2 APNs Live Activity & alert dispatcher.

    Cleanly no-ops when ``settings.offline`` is True or APNs credentials are absent.
    Caches the ES256 provider JWT for 45 minutes (``PROVIDER_TOKEN_TTL_SECONDS``) and
    auto-prunes rejected tokens (HTTP 410 or HTTP 400 ``BadDeviceToken``).
    """

    def __init__(
        self,
        settings: Settings,
        *,
        prune_token: PruneTokenFn | None = None,
        transport: httpx.AsyncBaseTransport | None = None,
        clock: Callable[[], float] = time.time,
    ) -> None:
        self._settings = settings
        self._prune_token = prune_token
        self._transport = transport
        self._clock = clock
        self._token_lock = threading.Lock()
        self._cached_jwt: str | None = None
        self._cached_jwt_at: float = 0.0
        self._cached_scalar: int | None = None

    @property
    def is_configured(self) -> bool:
        return not self._settings.offline and bool(
            self._settings.apns_key_id and self._settings.apns_team_id and self._settings.apns_private_key
        )

    def provider_jwt(self) -> str:
        """Return a cached ES256 provider JWT, rotating after 45 minutes."""
        key_id = self._settings.apns_key_id
        team_id = self._settings.apns_team_id
        private_key = self._settings.apns_private_key
        if not key_id or not team_id or not private_key:
            raise ValueError("APNs credentials (APNS_KEY_ID, APNS_TEAM_ID, APNS_PRIVATE_KEY) are not configured")
        now = self._clock()
        with self._token_lock:
            if self._cached_jwt is not None and (now - self._cached_jwt_at) < PROVIDER_TOKEN_TTL_SECONDS:
                return self._cached_jwt
            if self._cached_scalar is None:
                self._cached_scalar = parse_p8_private_key(private_key)
            token = build_es256_jwt(
                key_id=key_id,
                team_id=team_id,
                private_key=self._cached_scalar,
                issued_at=int(now),
            )
            self._cached_jwt = token
            self._cached_jwt_at = now
            return token

    async def send(
        self,
        *,
        token: str,
        payload: Mapping[str, Any],
        environment: PushEnvironment = "production",
        bundle_id: str | None = None,
        push_type: ApnsPushType = "liveactivity",
        priority: ApnsPriority = 10,
        expiration: int | None = None,
        prune_token: PruneTokenFn | None = None,
    ) -> ApnsDispatchResult:
        """Send one APNs push over HTTP/2; no-ops cleanly offline or unconfigured."""
        if self._settings.offline:
            return ApnsDispatchResult(sent=False, skipped_reason="offline")
        if not self.is_configured:
            return ApnsDispatchResult(sent=False, skipped_reason="unconfigured")

        body_bytes = json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
        if len(body_bytes) >= APNS_MAX_PAYLOAD_BYTES:
            raise ValueError(f"APNs payload size {len(body_bytes)} must be strictly < {APNS_MAX_PAYLOAD_BYTES} bytes")

        now_ts = int(self._clock())
        resolved_bundle = (bundle_id or self._settings.apns_bundle_id or DEFAULT_APNS_BUNDLE_ID).strip()
        topic = f"{resolved_bundle}.push-type.liveactivity" if push_type == "liveactivity" else resolved_bundle
        host = APNS_SANDBOX_HOST if environment == "sandbox" else APNS_PRODUCTION_HOST
        url = f"{host}/3/device/{token.strip()}"
        headers = {
            "authorization": f"bearer {self.provider_jwt()}",
            "apns-push-type": push_type,
            "apns-topic": topic,
            "apns-priority": str(priority),
            "apns-expiration": str(now_ts + APNS_DEFAULT_EXPIRATION_SECONDS if expiration is None else int(expiration)),
            "content-type": "application/json",
        }
        use_http2 = self._transport is None and importlib.util.find_spec("h2") is not None
        if self._transport is not None and importlib.util.find_spec("h2") is not None:
            use_http2 = True

        try:
            async with httpx.AsyncClient(http2=use_http2, timeout=10.0, transport=self._transport) as client:
                response = await client.post(url, content=body_bytes, headers=headers)
        except httpx.HTTPError as err:
            logger.warning("APNs HTTP/2 dispatch failed (%s)", type(err).__name__)
            return ApnsDispatchResult(sent=False, reason=type(err).__name__)

        if response.status_code == 200:
            return ApnsDispatchResult(sent=True, status_code=200)

        reason = _apns_error_reason(response)
        pruned = False
        should_prune = response.status_code == 410 or (response.status_code == 400 and reason in APNS_PRUNE_REASONS)
        if should_prune:
            pruned = await _invoke_prune(prune_token or self._prune_token, token.strip())
        logger.warning(
            "APNs rejected push (status=%s, reason=%s, pruned=%s)",
            response.status_code,
            reason or "unknown",
            pruned,
        )
        return ApnsDispatchResult(sent=False, status_code=response.status_code, reason=reason, pruned=pruned)

    async def dispatch_live_activity_update(
        self,
        store: ProgressStore | None,
        learner_id: str,
        *,
        lesson_id: str,
        content_state: Mapping[str, Any],
        event: LiveActivityEvent = "update",
        priority: ApnsPriority = 10,
        alert: Mapping[str, Any] | None = None,
        dismissal_date: int | None = None,
    ) -> list[ApnsDispatchResult]:
        """Dispatch a Live Activity push to all matching registered tokens for ``learner_id``."""
        if self._settings.offline or not self.is_configured or store is None:
            return []
        tokens = store.list_push_tokens(learner_id, kind="live_activity_update", activity_id=lesson_id)
        if not tokens:
            return []
        now_ts = int(self._clock())
        payload = build_live_activity_payload(
            event,
            content_state=content_state,
            timestamp=now_ts,
            stale_date=now_ts + 3600,
            dismissal_date=dismissal_date,
            alert=alert,
        )
        results: list[ApnsDispatchResult] = []
        for entry in tokens:
            env: PushEnvironment = "sandbox" if entry["environment"] == "sandbox" else "production"
            result = await self.send(
                token=entry["token"],
                payload=payload,
                environment=env,
                bundle_id=entry["bundle_id"],
                push_type="liveactivity",
                priority=priority,
                prune_token=store.prune_push_token_by_value,
            )
            results.append(result)
        return results


def _apns_error_reason(response: httpx.Response) -> str | None:
    try:
        decoded = response.json()
    except ValueError:
        return None
    if isinstance(decoded, dict):
        reason = decoded.get("reason")
        if isinstance(reason, str) and reason.strip():
            return reason.strip()
    return None


async def _invoke_prune(callback: PruneTokenFn | None, token: str) -> bool:
    if callback is None:
        return False
    try:
        outcome = callback(token)
        if inspect.isawaitable(outcome):
            outcome = await outcome
        return bool(outcome) if outcome is not None else True
    except Exception:
        logger.warning("Failed to prune rejected APNs token")
        return False


__all__ = [
    "APNS_DEFAULT_EXPIRATION_SECONDS",
    "APNS_MAX_PAYLOAD_BYTES",
    "APNS_PRODUCTION_HOST",
    "APNS_PRUNE_REASONS",
    "APNS_SANDBOX_HOST",
    "DEFAULT_ATTRIBUTES_TYPE",
    "P256_A",
    "P256_B",
    "P256_G",
    "P256_N",
    "P256_P",
    "PROVIDER_TOKEN_TTL_SECONDS",
    "ApnsDispatchResult",
    "ApnsDispatcher",
    "ApnsPriority",
    "ApnsPushType",
    "LiveActivityEvent",
    "build_es256_jwt",
    "build_live_activity_payload",
    "encode_p8_private_key",
    "is_on_p256",
    "p256_public_key",
    "p256_sign_es256",
    "p256_verify_es256",
    "parse_p8_private_key",
    "verify_es256_jwt",
]
