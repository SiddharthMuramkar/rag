"""The HTTP bridge the Next.js app talks to: health, corpus facets, slide PNGs, the SSE chat stream, the A2UI
action endpoint, and the course API (catalog, lessons, the lesson-turn stream, mastery tests, progress). Started by
``ragbot serve``.

``create_app`` takes the RAG pipeline and the LLM client for the widget composer as keyword arguments, so
tests run the real routes against fakes. No response or log line carries a key value.

Offline mode (``RAGBOT_OFFLINE=1``) needs no key: the default pipeline answers from the corpus under
``corpus_root`` (``LocalCorpusRetriever``) on the offline tutor, and the widget composer runs its agent on the
offline widget model (the default LLM factory gives no client). The local index is built in a background thread
when the server starts, and the agents are imported before it serves, so the first chat or course turn waits for
neither. ``/health`` reports ``mode``.

An invalid request is FastAPI's 422, with the invalid values it echoes made JSON-safe (a NaN or a lone surrogate
in a body would otherwise turn the 422 into a 500).

The course routes are thin: ``ragbot.course.service.CourseOrchestrator`` holds their logic and documents their
contract, the v2 routes included (``/api/course/journey``, ``/api/course/preferences`` and the lesson turn
``/api/course/lessons/{lesson_id}/turn``, which streams as ``/api/course/turn/stream`` and saves progress). Course
turns search the chat stream's retriever when it has one (offline: one index, warmed once). Their requests are
bounded before any work is done: a POST body over COURSE_BODY_MAX_BYTES is a 413, one of more than
COURSE_BODY_MAX_VALUES JSON values is refused before a model is built from it, and their 422 lists at most
COURSE_ERRORS_MAX errors and echoes only small invalid values, so no request holds the event loop for long.

Learner identity (v2 SPEC 6.1): the progress, journey, preferences, lesson-turn and mastery-test routes act for
``resolve_request_learner_id``. The Next.js BFF sends ``X-Learner-Id`` (the WorkOS user id, or "offline-learner"
offline) and, when RAGBOT_BFF_HMAC_SECRET is set, its HMAC-SHA256 hex in ``X-Learner-Sig``. Live with that secret,
only a signed id counts: a missing or forged signature is a 401, on every ``/api`` route (the stateless
``/api/course/turn/stream``, the chat stream, the action endpoint, the facets and the slide PNGs included: each
runs retrieval or a model, or serves the corpus, for the caller); ``/health`` and the course catalog and lesson
blueprints stay open. Otherwise the header is used when it is a valid learner id, else the request's own
``learner_id``, else "default".
"""

import asyncio
import base64
import hashlib
import hmac
import importlib
import json
import logging
import math
import os
import re
import secrets
import threading
import time
import uuid
from collections import OrderedDict
from collections.abc import AsyncIterator, Callable, Generator, Mapping, Sequence
from contextlib import AbstractAsyncContextManager, asynccontextmanager
from dataclasses import dataclass, field
from functools import partial
from pathlib import Path
from typing import TYPE_CHECKING, Annotated, Any, Literal, Self
from urllib.parse import quote, urlsplit

from fastapi import FastAPI, HTTPException, Query, Request, Response
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse, StreamingResponse
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints, TypeAdapter, model_validator
from pydantic_core import PydanticSerializationError

from ragbot.a2ui_composer import (
    FOCUS_CONCEPT_MAX_CHARS,
    build_sources_surface,
    handle_a2ui_action,
    widgets_surface_messages,
)
from ragbot.a2ui_contract import SOURCES_SURFACE_ID, WIDGET_NAMES, WIDGETS_SURFACE_ID
from ragbot.answer import (
    PROMPT_VERSION,
    Answer,
    AnswerTrace,
    AskError,
    IndexNotReadyError,
    ProviderUnavailableError,
    RerankError,
    Turn,
    ask_with_metadata,
)
from ragbot.chat import HISTORY_TURNS
from ragbot.config import DEFAULT_APNS_BUNDLE_ID, REPO_ROOT, MissingKeyError, Settings, load_env_file
from ragbot.corpus_index import ModuleFacet, load_corpus_index, resolve_asset_path
from ragbot.course.apns import ApnsDispatcher
from ragbot.course.models import (
    ASSESSMENT_ANSWERS_MAX_ITEMS,
    COURSE_ID_MAX_CHARS,
    DEFAULT_LEARNER_ID,
    AssessmentAnswer,
    LearnerCourseState,
    LearnerProfile,
    TurnAction,
)
from ragbot.course.service import (
    CourseOrchestrator,
    CourseRequestError,
    CourseWidgetInteraction,
    LiveActivityLessonStep,
    LiveActivityTutorPhase,
    PreparedTurn,
    TurnRequest,
    build_live_activity_content_state,
    first_widget,
)
from ragbot.course.storage import (
    PushEnvironment,
    PushTokenKind,
    TurnCheckpointRecord,
    TurnCheckpointStatus,
    learner_key,
)
from ragbot.dto import answer_event, sources_event
from ragbot.filters import COURSE_CORPUS_MODULES, MODULE_MAP, SOURCE_KINDS, SourceKind
from ragbot.filters import session_filters as build_session_filters
from ragbot.llm import lithosai_client
from ragbot.observability import backend_mode, configure_logfire
from ragbot.retrieval import LocalCorpusRetriever, Retriever, build_retriever

if TYPE_CHECKING:
    from pydantic_ai.models import Model

INTERNAL_ERROR_MESSAGE = "Unexpected error. Check the server log."
# The client message for a missing key. The exception text names an absolute path to .env, which never leaves the server.
MISSING_KEY_MESSAGE = (
    "Missing API key. Set PINECONE_API_KEY and LITHOSAI_API_KEY in the .env file at the repo root, "
    "or in the environment, then restart the server."
)
FIXED_ERROR_MESSAGES: dict[str, str] = {"missing_key": MISSING_KEY_MESSAGE}
QUESTION_MAX_CHARS = 2000
HISTORY_QUESTION_MAX_CHARS = 2000
HISTORY_ANSWER_MAX_CHARS = 20000
HISTORY_MAX_ITEMS = 50
# A learner state's JSON: every lesson of the catalog failed, each with its remediation summary, is about 150,000
# characters. The bound keeps a posted state (and what the progress store keeps of it) from growing without limit.
STATE_MAX_JSON_CHARS = 512 * 1024
# A course request body. One over COURSE_BODY_MAX_BYTES is a 413 before it is parsed, and one of more JSON values
# than COURSE_BODY_MAX_VALUES a 422 before any of it is validated, so no request makes the server build models, or
# errors (one per unknown key), by the hundred thousand. A request at every bound, with the largest learner state
# the course produces, is about 1.3 MB of JSON and 3,700 values.
COURSE_BODY_MAX_BYTES = 8 * 1024 * 1024
COURSE_BODY_MAX_VALUES = 25_000
COURSE_PATH_PREFIX = "/api/course/"
# A course 422 lists at most this many errors, and echoes an invalid value (``input``) only when it is small.
COURSE_ERRORS_MAX = 50
ECHO_MAX_VALUES = 256
ECHO_MAX_CHARS = 4096
OMITTED_INPUT = f"(not echoed: over {ECHO_MAX_VALUES} JSON values or {ECHO_MAX_CHARS} characters of JSON)"
SSE_HEADERS = {"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"}
SSE_KEEPALIVE_SECONDS = 15.0
SSE_KEEPALIVE_FRAME = ": ping\n\n"
TURN_ID_HEADER = "x-turn-id"
TURN_RESUMABLE_HEADER = "x-turn-resumable"
CLIENT_PLATFORM_HEADER = "x-client-platform"
LAST_EVENT_ID_HEADER = "last-event-id"
TURN_BUS_MAX_ENTRIES = 128
TURN_POLL_INTERVAL_SECONDS = 0.5
TURN_POLL_MAX_SECONDS = 60.0
_SAFE_TURN_ID = re.compile(r"^[A-Za-z0-9._:-]{1,128}$")
_HEX_PUSH_TOKEN = re.compile(r"^[0-9a-fA-F]{32,512}$")
_OAUTH_CIPHER_PREFIX = "v1:"
logger = logging.getLogger("ragbot.server")

# (exception type, SSE error kind, retryable). Most specific first: RerankError, IndexNotReadyError and
# ProviderUnavailableError are all AskErrors.
ERROR_KINDS: tuple[tuple[type[BaseException], str, bool], ...] = (
    (IndexNotReadyError, "index_not_ready", False),
    (RerankError, "rerank_failed", True),
    (ProviderUnavailableError, "provider_unavailable", True),
    (MissingKeyError, "missing_key", False),
    (AskError, "ask_error", False),
)
# A course JSON endpoint answers those errors with an HTTP status instead (a stream reports them as an event).
ERROR_STATUS: dict[str, int] = {
    "index_not_ready": 503,
    "rerank_failed": 503,
    "provider_unavailable": 503,
    "missing_key": 503,
    "ask_error": 502,
}


# ---------------------------------------------------------------------------------------------------
# Request bodies
# ---------------------------------------------------------------------------------------------------


def _canonical_module(value: str) -> str:
    """A canonical module slug, or one of the seven unified courses (COURSE_CORPUS_MODULES: a lesson turn filters by
    its course, and "corporate-finance" and "valuation" are courses only)."""
    if value not in MODULE_MAP and value not in COURSE_CORPUS_MODULES:
        known = ", ".join(dict.fromkeys((*COURSE_CORPUS_MODULES, *MODULE_MAP)))
        raise ValueError(f"module must be a course or canonical module slug, one of: {known}")
    return value


def _not_blank(value: str) -> str:
    if not value.strip():
        raise ValueError("question must not be blank")
    return value


class SessionFiltersRequest(BaseModel):
    module: Annotated[str, AfterValidator(_canonical_module)] | None = None
    source_kind: SourceKind | None = None


class HistoryTurnRequest(BaseModel):
    question: Annotated[str, StringConstraints(max_length=HISTORY_QUESTION_MAX_CHARS)]
    answer: Annotated[str, StringConstraints(max_length=HISTORY_ANSWER_MAX_CHARS)]


class ChatRequest(BaseModel):
    question: Annotated[str, StringConstraints(min_length=1, max_length=QUESTION_MAX_CHARS), AfterValidator(_not_blank)]
    session_filters: SessionFiltersRequest | None = None
    history: Annotated[list[HistoryTurnRequest], Field(max_length=HISTORY_MAX_ITEMS)] | None = None
    client_capabilities: dict[str, Any] | None = None  # accepted for the client's sake; not used


CourseId = Annotated[str, StringConstraints(min_length=1, max_length=COURSE_ID_MAX_CHARS)]
SHOWN_WIDGETS_MAX_ITEMS = 32  # the catalog has 17 widgets
SHOWN_WIDGET_MAX_CHARS = 64
# The widgets a learner has been shown on the turn's step in this visit, least recently shown first (the client keeps
# the list; the server stores nothing about it). Over a bound is a 422; ``_shown_widgets`` reads it.
ShownWidgets = Annotated[
    list[Annotated[str, StringConstraints(min_length=1, max_length=SHOWN_WIDGET_MAX_CHARS)]],
    Field(max_length=SHOWN_WIDGETS_MAX_ITEMS),
]


def _json_text(model: BaseModel) -> str:
    """The model as JSON. Raises ValueError for text JSON cannot encode: a lone surrogate such as "\\ud800", which
    Python's JSON parser reads into a str, could not be written to a response or the progress store."""
    try:
        return model.model_dump_json()
    except PydanticSerializationError:
        raise ValueError(
            "text must be valid Unicode: a lone surrogate (\\ud800 to \\udfff) cannot be encoded"
        ) from None


def _json_extent(value: Any, *, max_values: int, max_chars: int) -> tuple[int, int]:
    """How many JSON values a parsed JSON value holds (objects, arrays, keys, strings, numbers, literals) and a lower
    bound of the characters of its JSON text, counted until either passes its maximum: the walk takes at most about
    ``max_values`` steps, however large the value. Over a maximum, the counts returned pass it too."""
    values = chars = 0
    stack: list[Any] = [value]
    while stack and values <= max_values and chars <= max_chars:
        item = stack.pop()
        values += 1
        if isinstance(item, dict):
            values += len(item)  # its keys
            chars += 2 + 3 * len(item)  # the braces, each key's quotes and colon
            if values <= max_values:
                for key, entry in item.items():
                    chars += len(key) if isinstance(key, str) else 1
                    stack.append(entry)
        elif isinstance(item, list | tuple):
            chars += 2
            if values + len(item) > max_values:
                values += len(item)
            else:
                stack.extend(item)
        elif isinstance(item, str):
            chars += len(item) + 2
        else:  # a number, true, false or null
            chars += 1
    return values, chars


def _bounded_state(state: LearnerCourseState) -> LearnerCourseState:
    size = len(_json_text(state))
    if size > STATE_MAX_JSON_CHARS:
        raise ValueError(f"the learner state is {size} characters of JSON; at most {STATE_MAX_JSON_CHARS} are accepted")
    return state


CourseState = Annotated[LearnerCourseState, AfterValidator(_bounded_state)]


class _CourseBody(BaseModel):
    """A course API body: a key it does not define is a 422, so a client typo never passes silently (the nested
    ``session_filters``, ``history`` and ``session_state`` shapes keep their own rules). So is text JSON cannot
    encode (``_json_text``), a learner state of more than STATE_MAX_JSON_CHARS characters of JSON, and a body of
    more than COURSE_BODY_MAX_VALUES JSON values (``_json_extent``: refused before any of it is validated)."""

    model_config = ConfigDict(extra="forbid")

    @model_validator(mode="before")
    @classmethod
    def _bounded(cls, data: Any) -> Any:
        values, _chars = _json_extent(data, max_values=COURSE_BODY_MAX_VALUES, max_chars=COURSE_BODY_MAX_BYTES)
        if values > COURSE_BODY_MAX_VALUES:
            raise ValueError(f"the request holds more than {COURSE_BODY_MAX_VALUES} JSON values")
        return data

    @model_validator(mode="after")
    def _encodable(self) -> Self:
        _json_text(self)
        return self


class CourseTurnRequest(_CourseBody):
    """SPEC 5.2.3. ``message`` is read by user_message turns, ``widget_interaction`` by widget_interaction turns,
    ``focus_concept`` (the concept a request_simpler_widget action asks to see simpler) by still_confused turns. A
    welcome_lesson teaches the lesson's active step whatever ``step_id`` names (it must still be a concept step).
    ``shown_widgets`` (ShownWidgets) is read by a turn that adapts: it shows a widget the learner has not seen."""

    lesson_id: CourseId
    step_id: CourseId
    action: TurnAction
    message: Annotated[str, StringConstraints(max_length=QUESTION_MAX_CHARS)] | None = None
    widget_interaction: CourseWidgetInteraction | None = None
    focus_concept: Annotated[str, StringConstraints(max_length=FOCUS_CONCEPT_MAX_CHARS)] | None = None
    session_state: CourseState | None = None
    history: Annotated[list[HistoryTurnRequest], Field(max_length=HISTORY_MAX_ITEMS)] | None = None
    session_filters: SessionFiltersRequest | None = None
    shown_widgets: ShownWidgets | None = None


class LessonTurnRequest(_CourseBody):
    """v2 SPEC 7.1: a turn of ``POST /api/course/lessons/{lesson_id}/turn``, as CourseTurnRequest with the lesson in
    the path. ``step_id`` may be left out of a welcome_lesson only (it teaches the lesson's active step)."""

    step_id: CourseId | None = None
    action: TurnAction
    message: Annotated[str, StringConstraints(max_length=QUESTION_MAX_CHARS)] | None = None
    widget_interaction: CourseWidgetInteraction | None = None
    focus_concept: Annotated[str, StringConstraints(max_length=FOCUS_CONCEPT_MAX_CHARS)] | None = None
    session_state: CourseState | None = None
    history: Annotated[list[HistoryTurnRequest], Field(max_length=HISTORY_MAX_ITEMS)] | None = None
    session_filters: SessionFiltersRequest | None = None
    shown_widgets: ShownWidgets | None = None


class AssessmentGenerateRequest(_CourseBody):
    lesson_id: CourseId
    session_state: CourseState | None = None


class AssessmentGradeRequest(_CourseBody):
    lesson_id: CourseId
    assessment_id: CourseId
    answers: Annotated[list[AssessmentAnswer], Field(min_length=1, max_length=ASSESSMENT_ANSWERS_MAX_ITEMS)]
    session_state: CourseState | None = None


class ProgressRequest(_CourseBody):
    """``learner_id`` defaults to the ``learner_id`` query parameter, then to the state's own."""

    learner_id: str | None = None
    state: CourseState


class PreferencesRequest(_CourseBody):
    """v2 SPEC 7.1: Unlock All on or off, for ``session_state`` when given (else the learner's stored state)."""

    unlock_all_mode: bool
    session_state: CourseState | None = None


def _hex_push_token(value: str) -> str:
    cleaned = value.strip()
    if not _HEX_PUSH_TOKEN.fullmatch(cleaned):
        raise ValueError("token must be 32-512 hexadecimal characters")
    return cleaned.lower()


HexPushToken = Annotated[str, StringConstraints(min_length=32, max_length=512), AfterValidator(_hex_push_token)]


class PushRegisterRequest(_CourseBody):
    """Register an APNs alert or ActivityKit Live Activity push token for the authenticated learner."""

    token: HexPushToken
    kind: PushTokenKind
    activity_id: CourseId | None = None
    bundle_id: CourseId = DEFAULT_APNS_BUNDLE_ID
    environment: PushEnvironment = "production"


class PushUnregisterRequest(_CourseBody):
    """Unregister a previously stored APNs / Live Activity token belonging to the authenticated learner."""

    token: HexPushToken


class OAuthTokenRequest(_CourseBody):
    """Internal HMAC-only endpoint body for storing, retrieving, or deleting encrypted OAuth refresh tokens."""

    action: Literal["save", "get", "delete"]
    provider: Annotated[str, StringConstraints(min_length=1, max_length=64)] = "AppleOAuth"
    refresh_token: Annotated[str, StringConstraints(min_length=1, max_length=4096)] | None = None
    encrypted_refresh_token: Annotated[str, StringConstraints(min_length=1, max_length=8192)] | None = None


class AccountDeleteRequest(BaseModel):
    """Optional request body for ``POST /api/account/delete`` (``learner_id`` is ignored in HMAC live mode)."""

    model_config = ConfigDict(extra="ignore")

    learner_id: str | None = None


# ---------------------------------------------------------------------------------------------------
# Chat stream
# ---------------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class _Services:
    """What a chat request needs from outside: the settings, the pipeline, and the LLM client the widget
    composer calls. ``make_llm`` runs in a worker thread, once per chat turn; when it gives None, the composer
    runs its agent on ``build_model(settings, role="widget")``."""

    settings: Settings
    pipeline: Callable[..., AnswerTrace]
    make_llm: Callable[[Settings], Any]


def _lithosai_client_for(settings: Settings) -> Any:
    return lithosai_client(settings.lithosai_api_key)


def _no_llm_client(settings: Settings) -> None:
    """Offline: no client, so the widget composer takes its agent path on the offline model."""
    return None


def _frame(event: str, data: dict[str, Any], *, event_id: str | None = None) -> str:
    """One Server-Sent Event: optional ``id:`` line, ``event: <name>``, and ``data:`` JSON, then a blank line."""
    body = f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"
    return f"id: {event_id}\n{body}" if event_id is not None else body


LEARNER_ID_HEADER = "x-learner-id"
LEARNER_SIG_HEADER = "x-learner-sig"
LEARNER_PROFILE_HEADER = "x-learner-profile"
LEARNER_PROFILE_SIG_HEADER = "x-learner-profile-sig"
INVALID_LEARNER_SIGNATURE = "Invalid learner identity signature."
_LEARNER_PROFILE_ADAPTER = TypeAdapter(LearnerProfile)


def learner_signature(learner_id: str, secret: str) -> str:
    """The BFF's signature of a learner id: the hex HMAC-SHA256 of the id under RAGBOT_BFF_HMAC_SECRET."""
    return hmac.new(secret.encode(), learner_id.encode("latin-1"), hashlib.sha256).hexdigest()


def resolve_request_learner_id(request: Request, settings: Settings, fallback: str | None = None) -> str:
    """The learner a course request acts for (module docstring). Live with RAGBOT_BFF_HMAC_SECRET set: the
    ``X-Learner-Id`` header, which must carry the matching ``X-Learner-Sig`` (HTTPException 401 otherwise).
    Otherwise: that header when it is a valid learner id, else ``fallback``, else DEFAULT_LEARNER_ID."""
    claimed = request.headers.get(LEARNER_ID_HEADER)
    secret = settings.bff_hmac_secret
    if not settings.offline and secret:
        signature = request.headers.get(LEARNER_SIG_HEADER) or ""
        expected = learner_signature(claimed, secret) if claimed else ""
        # Header values are latin-1 text (Starlette): compare their bytes, so no value can make compare_digest fail.
        if not claimed or not hmac.compare_digest(signature.encode("latin-1"), expected.encode()):
            raise HTTPException(status_code=401, detail=INVALID_LEARNER_SIGNATURE)
        return claimed
    if claimed is not None:
        try:
            return learner_key(claimed)
        except ValueError:
            pass  # blank or too long: not an identity
    return fallback if fallback is not None else DEFAULT_LEARNER_ID


def require_learner(request: Request, settings: Settings) -> None:
    """Refuse an unsigned caller (HTTPException 401) where the backend checks signatures: live with
    RAGBOT_BFF_HMAC_SECRET set (``resolve_request_learner_id``). For the routes that act for no learner."""
    resolve_request_learner_id(request, settings)


def _require_hmac_learner_id(request: Request, settings: Settings) -> str:
    """Strictly require a valid HMAC-SHA256 signed ``X-Learner-Id`` (for internal BFF-only routes)."""
    secret = settings.bff_hmac_secret
    if not secret:
        raise HTTPException(status_code=401, detail="HMAC authentication required.")
    claimed = request.headers.get(LEARNER_ID_HEADER)
    signature = request.headers.get(LEARNER_SIG_HEADER) or ""
    expected = learner_signature(claimed, secret) if claimed else ""
    if not claimed or not hmac.compare_digest(signature.encode("latin-1"), expected.encode()):
        raise HTTPException(status_code=401, detail=INVALID_LEARNER_SIGNATURE)
    return claimed


def _oauth_subkeys(raw_key: str) -> tuple[bytes, bytes]:
    key_bytes = raw_key.encode("utf-8")
    enc_key = hmac.new(key_bytes, b"ragbot-oauth-enc-v1", hashlib.sha256).digest()
    mac_key = hmac.new(key_bytes, b"ragbot-oauth-mac-v1", hashlib.sha256).digest()
    return enc_key, mac_key


def _ctr_keystream(enc_key: bytes, nonce: bytes, length: int) -> bytes:
    blocks: list[bytes] = []
    counter = 0
    while sum(len(b) for b in blocks) < length:
        blocks.append(hashlib.sha256(enc_key + nonce + counter.to_bytes(4, "big")).digest())
        counter += 1
    return b"".join(blocks)[:length]


def _encrypt_oauth_token(plaintext: str, key: str) -> str:
    enc_key, mac_key = _oauth_subkeys(key)
    nonce = secrets.token_bytes(16)
    plain_bytes = plaintext.encode("utf-8")
    stream = _ctr_keystream(enc_key, nonce, len(plain_bytes))
    ciphertext = bytes(a ^ b for a, b in zip(plain_bytes, stream, strict=True))
    tag = hmac.new(mac_key, b"v1" + nonce + ciphertext, hashlib.sha256).digest()
    encoded = base64.urlsafe_b64encode(nonce + ciphertext + tag).rstrip(b"=").decode("ascii")
    return f"{_OAUTH_CIPHER_PREFIX}{encoded}"


def _decrypt_oauth_token(stored: str, key: str) -> str:
    if not stored.startswith(_OAUTH_CIPHER_PREFIX):
        raise ValueError("Unsupported encrypted token format")
    payload = stored[len(_OAUTH_CIPHER_PREFIX) :]
    raw = base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4))
    if len(raw) < 48:
        raise ValueError("Encrypted token payload truncated")
    nonce, ciphertext, tag = raw[:16], raw[16:-32], raw[-32:]
    enc_key, mac_key = _oauth_subkeys(key)
    expected = hmac.new(mac_key, b"v1" + nonce + ciphertext, hashlib.sha256).digest()
    if not hmac.compare_digest(tag, expected):
        raise ValueError("Encrypted token authentication tag mismatch")
    stream = _ctr_keystream(enc_key, nonce, len(ciphertext))
    return bytes(a ^ b for a, b in zip(ciphertext, stream, strict=True)).decode("utf-8")


def _validated_remote_asset_url(assets_base_url: str | None, asset_path: str) -> str | None:
    """Validate ``asset_path`` and ``assets_base_url`` and build a safe 302 redirect target, or None."""
    if (
        not assets_base_url
        or not asset_path
        or "\x00" in asset_path
        or "\\" in asset_path
        or asset_path.startswith("/")
    ):
        return None
    parsed = urlsplit(assets_base_url)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return None
    segments = asset_path.split("/")
    if any(seg in ("", ".", "..") for seg in segments):
        return None
    if not segments[-1].endswith(".png"):
        return None
    encoded = "/".join(quote(seg, safe="") for seg in segments)
    return f"{assets_base_url.rstrip('/')}/{encoded}"


def _session_profile(request: Request, settings: Settings, learner_id: str) -> LearnerProfile | None:
    """Accept profile data only when the BFF signed it for this learner."""
    token = request.headers.get(LEARNER_PROFILE_HEADER)
    secret = settings.bff_hmac_secret
    if settings.offline or not secret or token is None:
        return None
    signed = request.headers.get(LEARNER_PROFILE_SIG_HEADER, "")
    if len(token) > 4096:
        raise HTTPException(status_code=400, detail="Invalid learner profile.")
    expected = hmac.new(secret.encode(), f"learner-profile\0{learner_id}\0{token}".encode(), hashlib.sha256)
    if not hmac.compare_digest(signed.encode("latin-1"), expected.hexdigest().encode()):
        raise HTTPException(status_code=401, detail="Invalid learner profile signature.")
    try:
        raw = base64.b64decode(token + "=" * (-len(token) % 4), altchars=b"-_", validate=True)
        return _LEARNER_PROFILE_ADAPTER.validate_json(raw)
    except ValueError as error:
        raise HTTPException(status_code=400, detail="Invalid learner profile.") from error


def _session_filters(body: SessionFiltersRequest | None) -> dict[str, Any] | None:
    """The pipeline's metadata filter: a canonical module becomes its raw module names."""
    if body is None:
        return None
    return build_session_filters(source_kind=body.source_kind, module=body.module)


def _recent_turns(turns: list[HistoryTurnRequest] | None) -> tuple[Turn, ...]:
    """The last HISTORY_TURNS completed turns, oldest first."""
    recent = (turns or [])[-HISTORY_TURNS:]
    return tuple(Turn(question=turn.question, answer=turn.answer) for turn in recent)


def _error_payload(err: Exception, *, stream: str = "Chat stream") -> dict[str, Any]:
    for error_type, kind, retryable in ERROR_KINDS:
        if isinstance(err, error_type):
            message = FIXED_ERROR_MESSAGES[kind] if kind in FIXED_ERROR_MESSAGES else str(err)
            return {"kind": kind, "message": message, "retryable": retryable}
    logger.exception("%s failed", stream, exc_info=err)
    return {"kind": "internal", "message": INTERNAL_ERROR_MESSAGE, "retryable": True}


def _widget_messages(
    services: _Services, question: str, answer: Answer, used_indices: tuple[int, ...]
) -> list[dict[str, Any]]:
    """The widgets surface. Blocking: it calls the LLM, so the caller runs it in a worker thread."""
    llm = services.make_llm(services.settings)
    return widgets_surface_messages(
        llm=llm,
        model=_widget_model_name(services.settings, llm),
        question=question,
        answer=answer,
        used_indices=used_indices,
        settings=services.settings,
    )


def _widget_model_name(settings: Settings, llm: Any) -> str:
    """The model the widget composer runs, as its span names it: offline without a client, the offline widget
    model its agent runs on; otherwise the answer model (the client's, or the live agent's)."""
    if llm is None and settings.offline:
        # Imported here, as the composer imports it: importing ragbot.server loads no Pydantic AI.
        from ragbot.ai.provider import build_model

        return build_model(settings, role="widget").model_name
    return settings.answer_model


async def _answer_frames(
    services: _Services,
    question: str,
    filters: dict[str, Any] | None,
    history: tuple[Turn, ...],
) -> AsyncIterator[str]:
    """The success path: phases from the pipeline as they happen, then the answer, sources, surfaces.
    Raises whatever the pipeline or the composer raises; the caller turns that into an error event."""
    loop = asyncio.get_running_loop()
    phases: asyncio.Queue[str | None] = asyncio.Queue()

    def on_phase(phase: str) -> None:  # called in the worker thread
        loop.call_soon_threadsafe(phases.put_nowait, phase)

    def run_pipeline() -> AnswerTrace:
        return services.pipeline(question, filters, settings=services.settings, history=history, on_phase=on_phase)

    pipeline_task = asyncio.create_task(asyncio.to_thread(run_pipeline))
    # Runs after the last phase callback: the worker's phases are queued before the task completes.
    pipeline_task.add_done_callback(lambda _task: phases.put_nowait(None))
    while True:
        try:
            phase = await asyncio.wait_for(phases.get(), timeout=SSE_KEEPALIVE_SECONDS)
        except TimeoutError:
            yield SSE_KEEPALIVE_FRAME
            continue
        if phase is None:
            break
        yield _frame("phase", {"phase": phase})
    trace = pipeline_task.result()  # re-raises the pipeline's error

    answer = trace.answer
    yield _frame("answer", answer_event(trace))
    yield _frame("sources", sources_event(trace))
    yield _frame(
        "a2ui",
        {"surfaceId": SOURCES_SURFACE_ID, "messages": build_sources_surface(answer, trace.used_indices)},
    )
    yield _frame("phase", {"phase": "composing_ui"})
    widget_task = asyncio.create_task(
        asyncio.to_thread(_widget_messages, services, question, answer, trace.used_indices)
    )
    while not widget_task.done():
        done_tasks, _pending = await asyncio.wait({widget_task}, timeout=SSE_KEEPALIVE_SECONDS)
        if not done_tasks:
            yield SSE_KEEPALIVE_FRAME
    messages = widget_task.result()
    yield _frame("a2ui", {"surfaceId": WIDGETS_SURFACE_ID, "messages": messages})


async def _chat_frames(
    services: _Services,
    question: str,
    filters: dict[str, Any] | None,
    history: tuple[Turn, ...],
) -> AsyncIterator[str]:
    """The whole stream. A failure becomes one ``error`` event and nothing after it but ``done``."""
    try:
        async for frame in _answer_frames(services, question, filters, history):
            yield frame
    except Exception as err:
        yield _frame("error", _error_payload(err))
    yield _frame("done", {})


# ---------------------------------------------------------------------------------------------------
# Course API
# ---------------------------------------------------------------------------------------------------


def _shown_widgets(names: Sequence[str] | None) -> tuple[str, ...]:
    """A request's ``shown_widgets`` as the course reads it: catalog widgets only (a name this server does not know
    is dropped, never a 422: a newer client may know more widgets), each once, at its last place."""
    known = [name for name in names or () if name in WIDGET_NAMES]
    last = {name: index for index, name in enumerate(known)}
    return tuple(name for index, name in enumerate(known) if last[name] == index)


def _turn_request(
    body: CourseTurnRequest | LessonTurnRequest, lesson_id: str, learner_id: str | None = None
) -> TurnRequest:
    filters = body.session_filters or SessionFiltersRequest()
    return TurnRequest(
        lesson_id=lesson_id,
        step_id=body.step_id,
        action=body.action,
        message=body.message,
        widget_interaction=body.widget_interaction,
        focus_concept=body.focus_concept,
        session_state=body.session_state,
        history=_recent_turns(body.history),
        module=filters.module,
        source_kind=filters.source_kind,
        learner_id=learner_id,
        shown_widgets=_shown_widgets(body.shown_widgets),
    )


def _own_learner(state: LearnerCourseState | None) -> str | None:
    """The learner a posted state names: the identity fallback of a request without a learner header."""
    return state.learner_id if state is not None else None


def _turn_stream(
    course: CourseOrchestrator, prepared: PreparedTurn, *, turn_id: str | None = None
) -> StreamingResponse:
    headers = {**SSE_HEADERS, **({"X-Turn-Id": turn_id} if turn_id else {})}
    return StreamingResponse(
        _event_frames(partial(course.turn_events, prepared), "Course turn stream", turn_id=turn_id),
        media_type="text/event-stream",
        headers=headers,
    )


async def _event_frames(
    events: Callable[[], Generator[tuple[str, dict[str, Any]], None, None]],
    stream: str,
    *,
    turn_id: str | None = None,
) -> AsyncIterator[str]:
    """The frames of a blocking event generator, then ``done``. The generator runs whole in one worker thread: a
    span it holds open across its yields must end in the thread and context it began in. A failure becomes one
    ``error`` event and nothing after it but ``done``. Once the stream is dropped (the client went away), the
    generator is closed at its next frame, so the work after it (a model run) is never started."""
    loop = asyncio.get_running_loop()
    queue: asyncio.Queue[tuple[str, dict[str, Any]] | None] = asyncio.Queue()
    stop = threading.Event()
    seq = 0

    def next_event_id() -> str | None:
        nonlocal seq
        if turn_id is None:
            return None
        seq += 1
        return f"{turn_id}:{seq}"

    def drain() -> None:  # in the worker thread
        generator = events()
        try:
            for item in generator:
                if stop.is_set():
                    break
                loop.call_soon_threadsafe(queue.put_nowait, item)
        finally:
            generator.close()  # ends its span here, in its own thread

    task = asyncio.create_task(asyncio.to_thread(drain))
    # Runs after the last item is queued: the worker queues its items before the task completes.
    task.add_done_callback(lambda _task: queue.put_nowait(None))
    try:
        while True:
            try:
                item = await asyncio.wait_for(queue.get(), timeout=SSE_KEEPALIVE_SECONDS)
            except TimeoutError:
                yield SSE_KEEPALIVE_FRAME
                continue
            if item is None:
                break
            yield _frame(*item, event_id=next_event_id())
        task.result()  # re-raises the generator's error
    except Exception as err:
        yield _frame("error", _error_payload(err, stream=stream), event_id=next_event_id())
    finally:
        stop.set()  # a cancelled or closed stream stops the generator too
    yield _frame("done", {}, event_id=next_event_id())


# ---------------------------------------------------------------------------------------------------
# Resumable turn bus, checkpoint persistence & background APNs completion
# ---------------------------------------------------------------------------------------------------


def _resolve_turn_id(raw: str | None) -> str:
    if raw:
        cleaned = raw.strip()
        if _SAFE_TURN_ID.fullmatch(cleaned):
            return cleaned
    return uuid.uuid4().hex


def _parse_last_event_seq(raw: str | None, turn_id: str) -> int:
    if not raw:
        return 0
    text = raw.strip()
    if not text:
        return 0
    prefix = f"{turn_id}:"
    if text.startswith(prefix):
        text = text[len(prefix) :]
    try:
        seq = int(text)
    except ValueError:
        return 0
    return max(0, seq)


@dataclass
class _TurnRun:
    """In-memory state of one decoupled resumable course turn for warm-instance live tailing."""

    turn_id: str
    learner_id: str
    lesson_id: str
    step_id: str | None
    client_platform: str
    started_epoch: int
    status: TurnCheckpointStatus = "running"
    last_seq: int = 0
    client_disconnected: bool = False
    events: list[tuple[int, str, dict[str, Any]]] = field(default_factory=list)
    milestones: list[dict[str, Any]] = field(default_factory=list)
    _changed: asyncio.Event = field(default_factory=asyncio.Event)

    @property
    def is_finished(self) -> bool:
        return self.status != "running"

    def append(self, event_name: str, data: dict[str, Any]) -> int:
        self.last_seq += 1
        seq = self.last_seq
        self.events.append((seq, event_name, data))
        if event_name != "answer_delta":
            self.milestones.append({"seq": seq, "event": event_name, "data": data})
        self._notify()
        return seq

    def finish(self, status: TurnCheckpointStatus) -> None:
        self.status = status
        self._notify()

    def mark_client_disconnected(self) -> None:
        self.client_disconnected = True

    def _notify(self) -> None:
        prev = self._changed
        self._changed = asyncio.Event()
        prev.set()

    async def wait_for_events(
        self, after_seq: int, *, timeout: float
    ) -> tuple[list[tuple[int, str, dict[str, Any]]], bool]:
        """Return events with ``seq > after_seq`` and whether the turn has finished."""
        pending = [item for item in self.events if item[0] > after_seq]
        if pending or self.is_finished:
            return pending, self.is_finished
        waiter = self._changed
        try:
            await asyncio.wait_for(waiter.wait(), timeout=timeout)
        except TimeoutError:
            pass
        pending = [item for item in self.events if item[0] > after_seq]
        return pending, self.is_finished


class _TurnBus:
    """Bounded in-memory registry of active and recent resumable turns."""

    def __init__(self, max_entries: int = TURN_BUS_MAX_ENTRIES) -> None:
        self._max_entries = max_entries
        self._runs: OrderedDict[str, _TurnRun] = OrderedDict()
        self._tasks: set[asyncio.Task[None]] = set()

    def register(self, run: _TurnRun) -> None:
        self._runs[run.turn_id] = run
        self._runs.move_to_end(run.turn_id)
        while len(self._runs) > self._max_entries:
            oldest_id, oldest = next(iter(self._runs.items()))
            if not oldest.is_finished and len(self._runs) <= self._max_entries * 2:
                break
            self._runs.pop(oldest_id, None)

    def get(self, turn_id: str) -> _TurnRun | None:
        return self._runs.get(turn_id)

    def track_task(self, task: asyncio.Task[None]) -> None:
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)

    def evict_learner(self, learner_id: str) -> int:
        owned = [tid for tid, run in self._runs.items() if run.learner_id == learner_id]
        for tid in owned:
            self._runs.pop(tid, None)
        return len(owned)


def _turn_live_activity_state(
    prepared: PreparedTurn,
    run: _TurnRun,
    latest_lesson_state: Mapping[str, Any] | None,
    latest_widget_name: str | None,
    confusion_detected: bool,
) -> dict[str, Any]:
    lesson = prepared.lesson
    total_steps = max(1, len(lesson.steps))
    lesson_status = (
        str(latest_lesson_state.get("lesson_status", "in_progress")) if latest_lesson_state else "in_progress"
    )
    active_step_id = (
        str(latest_lesson_state.get("active_step_id"))
        if latest_lesson_state and latest_lesson_state.get("active_step_id")
        else prepared.focus.id
    )
    exam_unlocked = bool(latest_lesson_state.get("exam_unlocked", False)) if latest_lesson_state else False
    step_statuses = latest_lesson_state.get("step_statuses") if isinstance(latest_lesson_state, Mapping) else None
    completed_steps = (
        sum(1 for status in step_statuses.values() if status == "completed")
        if isinstance(step_statuses, Mapping)
        else 0
    )
    progress_pct = 100 if lesson_status == "passed" else round(completed_steps / (total_steps + 1) * 100)
    step_index = next(
        (idx for idx, s in enumerate(lesson.steps, start=1) if s.id == active_step_id), prepared.focus.order
    )
    if lesson_status == "passed":
        lesson_step: LiveActivityLessonStep = "mastery"
        tutor_phase: LiveActivityTutorPhase = "mastered"
    elif exam_unlocked:
        lesson_step = "quiz"
        tutor_phase = "waiting_answer"
    elif latest_widget_name:
        lesson_step = "visual"
        tutor_phase = "waiting_answer"
    else:
        lesson_step = "concept"
        tutor_phase = "idle"
    return build_live_activity_content_state(
        lesson,
        lesson_step=lesson_step,
        tutor_phase=tutor_phase,
        progress_pct=progress_pct,
        active_widget_name=latest_widget_name or prepared.focus.target_widget,
        calculator_preset=prepared.focus.calculator_preset,
        is_confusion_mode=confusion_detected,
        step_index=step_index,
        active_step_id=active_step_id,
        exam_unlocked=exam_unlocked,
        session_started_at_epoch=run.started_epoch,
    )


def _start_resumable_turn(
    course: CourseOrchestrator,
    turn_bus: _TurnBus,
    apns: ApnsDispatcher,
    prepared: PreparedTurn,
    *,
    learner_id: str,
    turn_id: str,
    client_platform: str,
) -> _TurnRun:
    run = _TurnRun(
        turn_id=turn_id,
        learner_id=learner_id,
        lesson_id=prepared.lesson.id,
        step_id=prepared.focus.id,
        client_platform=client_platform,
        started_epoch=int(time.time()),
    )
    turn_bus.register(run)

    async def worker() -> None:
        loop = asyncio.get_running_loop()
        queue: asyncio.Queue[tuple[str, dict[str, Any]] | None] = asyncio.Queue()
        latest_lesson_state: dict[str, Any] | None = None
        latest_widget_name: str | None = None
        confusion_detected = False

        try:
            await asyncio.to_thread(
                course.save_turn_checkpoint,
                learner_id,
                turn_id=turn_id,
                lesson_id=prepared.lesson.id,
                step_id=prepared.focus.id,
                status="running",
                last_seq=0,
                events=[],
            )
        except Exception:
            logger.warning("Could not write initial running checkpoint for turn %s", turn_id)

        def drain() -> None:
            generator = course.turn_events(prepared)
            try:
                for item in generator:
                    loop.call_soon_threadsafe(queue.put_nowait, item)
            finally:
                generator.close()

        thread_task = asyncio.create_task(asyncio.to_thread(drain))
        thread_task.add_done_callback(lambda _task: queue.put_nowait(None))
        final_status: TurnCheckpointStatus = "done"
        try:
            while (item := await queue.get()) is not None:
                event_name, payload = item
                if event_name == "lesson_state":
                    latest_lesson_state = payload
                elif event_name == "adaptive_widget":
                    confusion_detected = True
                    widget_val = payload.get("widget")
                    if isinstance(widget_val, str):
                        latest_widget_name = widget_val
                elif event_name == "answer":
                    confusion_detected = confusion_detected or bool(payload.get("confusion_detected"))
                elif event_name == "a2ui" and payload.get("surfaceId") == WIDGETS_SURFACE_ID:
                    widget = first_widget(payload.get("messages") or ())
                    if widget is not None and isinstance(widget.get("component"), str):
                        latest_widget_name = str(widget["component"])
                run.append(event_name, payload)
            thread_task.result()
        except Exception as err:
            final_status = "error"
            run.append("error", _error_payload(err, stream="Course turn stream"))

        run.append("done", {})
        run.finish(final_status)

        try:
            await asyncio.to_thread(
                course.save_turn_checkpoint,
                learner_id,
                turn_id=turn_id,
                lesson_id=prepared.lesson.id,
                step_id=prepared.focus.id,
                status=final_status,
                last_seq=run.last_seq,
                events=list(run.milestones),
            )
        except Exception:
            logger.warning("Could not persist final checkpoint for turn %s", turn_id)

        # Dispatch APNs ONLY when the client disconnected mid-turn (never for foreground ios-native or connected clients).
        is_foreground_ios = run.client_platform == "ios-native" and not run.client_disconnected
        if run.client_disconnected and not is_foreground_ios and final_status == "done":
            try:
                content_state = _turn_live_activity_state(
                    prepared, run, latest_lesson_state, latest_widget_name, confusion_detected
                )
                await apns.dispatch_live_activity_update(
                    course.current_store(),
                    learner_id,
                    lesson_id=prepared.lesson.id,
                    content_state=content_state,
                    event="update",
                    priority=10,
                    alert={
                        "title": "Diversified Tutor Ready",
                        "body": f"{prepared.lesson.title[:80]} — reply ready",
                    },
                )
            except Exception:
                logger.warning("Background APNs dispatch failed for turn %s", turn_id)

    task = asyncio.create_task(worker())
    turn_bus.track_task(task)
    return run


async def _resumable_turn_frames(run: _TurnRun, *, after_seq: int = 0) -> AsyncIterator[str]:
    cursor = after_seq
    completed_for_reader = False
    try:
        while True:
            batch, done_now = await run.wait_for_events(cursor, timeout=SSE_KEEPALIVE_SECONDS)
            if not batch and not done_now:
                yield SSE_KEEPALIVE_FRAME
                continue
            for seq, event_name, payload in batch:
                cursor = seq
                yield _frame(event_name, payload, event_id=f"{run.turn_id}:{seq}")
            if done_now:
                completed_for_reader = True
                break
    finally:
        if not completed_for_reader and not run.is_finished:
            run.mark_client_disconnected()


async def _checkpoint_replay_frames(
    course: CourseOrchestrator,
    learner_id: str,
    turn_id: str,
    initial: TurnCheckpointRecord,
    *,
    after_seq: int = 0,
) -> AsyncIterator[str]:
    checkpoint: TurnCheckpointRecord | None = initial
    deadline = time.monotonic() + TURN_POLL_MAX_SECONDS
    while checkpoint is not None and checkpoint["status"] == "running" and time.monotonic() < deadline:
        yield SSE_KEEPALIVE_FRAME
        await asyncio.sleep(TURN_POLL_INTERVAL_SECONDS)
        checkpoint = await asyncio.to_thread(course.load_turn_checkpoint, learner_id, turn_id)
    if checkpoint is None:
        return
    emitted_done = False
    for entry in checkpoint["events"]:
        seq = int(entry.get("seq", 0))
        if seq <= after_seq:
            continue
        event_name = str(entry.get("event", ""))
        data = entry.get("data")
        payload = data if isinstance(data, dict) else {}
        if event_name == "done":
            emitted_done = True
        yield _frame(event_name, payload, event_id=f"{turn_id}:{seq}")
    if not emitted_done and after_seq < checkpoint["last_seq"] and checkpoint["status"] != "running":
        yield _frame("done", {}, event_id=f"{turn_id}:{checkpoint['last_seq']}")


def _json_safe(value: Any) -> Any:
    """A JSON value as JSON can carry it: a non-finite number ("NaN", "Infinity", 1e999, which Python's JSON parser
    reads as floats) becomes its text, and text with a lone surrogate gets it escaped ("\\ud800")."""
    if isinstance(value, float) and not math.isfinite(value):
        return repr(value)
    if isinstance(value, str):
        return value.encode("utf-8", "backslashreplace").decode("utf-8")
    if isinstance(value, dict):
        return {_json_safe(key): _json_safe(item) for key, item in value.items()}
    if isinstance(value, list | tuple):
        return [_json_safe(item) for item in value]
    return value


def _bounded_errors(errors: Sequence[Any]) -> list[Any]:
    """A course request's first COURSE_ERRORS_MAX validation errors, each echoing its invalid value (``input``) only
    when that is at most ECHO_MAX_VALUES JSON values and ECHO_MAX_CHARS characters of JSON (else OMITTED_INPUT): a
    refused learner state, or a body of thousands of unknown keys, is neither walked whole nor sent back."""
    bounded: list[Any] = []
    for error in errors[:COURSE_ERRORS_MAX]:
        if isinstance(error, dict) and "input" in error:
            values, chars = _json_extent(error["input"], max_values=ECHO_MAX_VALUES, max_chars=ECHO_MAX_CHARS)
            if values > ECHO_MAX_VALUES or chars > ECHO_MAX_CHARS:
                error = {**error, "input": OMITTED_INPUT}
        bounded.append(error)
    return bounded


async def _validation_error(request: Request, exc: Exception) -> JSONResponse:
    """FastAPI's 422 for an invalid request, unchanged, except that an invalid value it echoes (``input``) is made
    ``_json_safe``: FastAPI's own handler cannot render NaN or a lone surrogate, so the client got a 500. A course
    route's 422 is bounded too (``_bounded_errors``); the other routes' is FastAPI's, byte for byte."""
    errors = exc.errors() if isinstance(exc, RequestValidationError) else []
    if request.url.path.startswith(COURSE_PATH_PREFIX):
        errors = _bounded_errors(errors)
    return JSONResponse(status_code=422, content={"detail": _json_safe(jsonable_encoder(errors))})


def _course_call[T](call: Callable[..., T], *args: Any) -> T:
    """``call(*args)``, its refusals and provider failures as HTTP errors with a string ``detail``."""
    try:
        return call(*args)
    except CourseRequestError as err:
        raise HTTPException(status_code=err.status_code, detail=err.detail) from err
    except (AskError, MissingKeyError) as err:
        payload = _error_payload(err)
        raise HTTPException(status_code=ERROR_STATUS[payload["kind"]], detail=payload["message"]) from err


# ---------------------------------------------------------------------------------------------------
# App
# ---------------------------------------------------------------------------------------------------


def _facet_payload(facet: ModuleFacet) -> dict[str, Any]:
    return {
        "slug": facet.slug,
        "label": facet.label,
        "slide_chunks": facet.slide_chunks,
        "transcript_chunks": facet.transcript_chunks,
        "image_chunks": facet.image_chunks,
        "total_chunks": facet.total_chunks,
        "raw_modules": list(facet.raw_modules),
    }


def _warm_index(retriever: Retriever) -> None:
    """Build the local corpus index ahead of the first chat or course turn. Never raises: on a failure the error is
    logged and the first turn builds the index itself (and reports what fails)."""
    if not isinstance(retriever, LocalCorpusRetriever):
        return
    try:
        retriever.load()
    except Exception:
        logger.exception("Warming the local corpus index failed; the first chat turn will build it")


def _import_agents() -> None:
    """Import the agents a turn runs (``ragbot.ai.agents`` loads Pydantic AI, about 0.7 s). Never raises: on a
    failure the error is logged and the first turn reports it."""
    try:
        importlib.import_module("ragbot.ai.agents")
    except Exception:
        logger.exception("Importing the agents failed; the first turn will report the error")


def _warming_lifespan(retriever: Retriever) -> Callable[[FastAPI], AbstractAsyncContextManager[None]]:
    """A lifespan that starts ``_warm_index`` in a daemon thread at startup, so startup never waits for the index,
    and imports the agents before the app serves its first request. Pydantic AI's package imports form a cycle:
    imported in a background thread while a request imports it too, one of the two can get a partially initialized
    module and fail."""

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        threading.Thread(target=_warm_index, args=(retriever,), name="ragbot-index-warmup", daemon=True).start()
        await asyncio.to_thread(_import_agents)
        yield

    return lifespan


def create_app(
    settings: Settings | None = None,
    corpus_root: Path = REPO_ROOT,
    *,
    pipeline: Callable[..., AnswerTrace] | None = None,
    llm_factory: Callable[[Settings], Any] | None = None,
    course_retriever: Retriever | None = None,
    course_models: "Mapping[str, Model] | None" = None,
    apns_dispatcher: ApnsDispatcher | None = None,
) -> FastAPI:
    """The FastAPI app. ``settings=None`` reads ``os.environ``. ``pipeline`` defaults to ``ask_with_metadata``,
    which offline answers from the corpus under ``corpus_root``; ``llm_factory`` defaults to a LithosAI client
    built from the settings, or offline to no client (the widget composer's agent). An explicit ``pipeline`` or
    ``llm_factory`` is used as given. Logfire is not configured here: ``ragbot serve`` does that before it starts.

    The course routes search ``course_retriever``, by default the offline pipeline's retriever, else their own
    (``build_retriever``: Pinecone live; offline beside an explicit pipeline, a local index loaded on first use).
    ``course_models`` maps an agent role ("tutor", "widget", "assessment") to the model the course runs it on
    instead of ``build_model``."""
    resolved = settings if settings is not None else Settings.from_env(os.environ)
    # Offline, the default pipeline searches the corpus under corpus_root; the startup lifespan warms its index.
    retriever = build_retriever(resolved, corpus_root) if resolved.offline and not pipeline else None
    default_pipeline = ask_with_metadata if retriever is None else partial(ask_with_metadata, retriever=retriever)
    services = _Services(
        settings=resolved,
        pipeline=pipeline or default_pipeline,
        make_llm=llm_factory or (_no_llm_client if resolved.offline else _lithosai_client_for),
    )
    course = CourseOrchestrator(
        resolved, corpus_root, retriever=course_retriever or retriever, model_overrides=course_models
    )
    apns = apns_dispatcher if apns_dispatcher is not None else ApnsDispatcher(resolved)
    turn_bus = _TurnBus()
    app = FastAPI(title="ragbot", lifespan=None if retriever is None else _warming_lifespan(retriever))
    app.add_exception_handler(RequestValidationError, _validation_error)
    app.state.course = course  # the course routes' orchestrator (tests read its assessment cache)
    app.state.apns_dispatcher = apns
    app.state.turn_bus = turn_bus

    @app.get("/health")
    def health() -> dict[str, Any]:
        return {
            "status": "ok",
            "index_name": resolved.index_name,
            "namespace": resolved.namespace,
            "answer_model": resolved.answer_model,
            "prompt_version": PROMPT_VERSION,
            "keys_configured": {
                "pinecone": bool(resolved.pinecone_api_key),
                "lithosai": bool(resolved.lithosai_api_key),
            },
            "mode": backend_mode(resolved),
        }

    @app.get("/api/corpus/facets")
    def corpus_facets(request: Request) -> dict[str, Any]:
        require_learner(request, resolved)
        index = load_corpus_index(corpus_root)
        return {
            "modules": [_facet_payload(facet) for facet in index.modules],
            "source_kinds": list(SOURCE_KINDS),
        }

    @app.get("/api/assets/{asset_path:path}")
    def asset(request: Request, asset_path: str) -> Response:
        require_learner(request, resolved)
        path = resolve_asset_path(corpus_root, asset_path)
        if path is not None:
            return FileResponse(path, media_type="image/png")
        remote = _validated_remote_asset_url(resolved.assets_base_url, asset_path)
        if remote is not None:
            return RedirectResponse(url=remote, status_code=302)
        raise HTTPException(status_code=404, detail="Asset not found")

    @app.post("/api/chat/stream")
    async def chat_stream(request: Request, body: ChatRequest) -> StreamingResponse:
        require_learner(request, resolved)  # before any retrieval or model run
        return StreamingResponse(
            _chat_frames(
                services,
                body.question.strip(),
                _session_filters(body.session_filters),
                _recent_turns(body.history),
            ),
            media_type="text/event-stream",
            headers=SSE_HEADERS,
        )

    @app.post("/api/a2ui/action")
    def a2ui_action(request: Request, envelope: dict[str, Any]) -> dict[str, Any]:
        require_learner(request, resolved)
        try:
            return handle_a2ui_action(envelope)
        except ValueError as err:
            raise HTTPException(status_code=422, detail=str(err)) from err

    @app.get("/api/course/catalog")
    def course_catalog() -> dict[str, Any]:
        return course.catalog_payload()

    @app.get("/api/course/lessons/{lesson_id}")
    def course_lesson(lesson_id: str) -> dict[str, Any]:
        return _course_call(course.lesson_payload, lesson_id)

    @app.post("/api/course/turn/stream", max_body_size=COURSE_BODY_MAX_BYTES)
    async def course_turn_stream(request: Request, body: CourseTurnRequest) -> StreamingResponse:
        # The v1 turn stays stateless (it reads and saves no stored progress), but it runs retrieval and the tutor:
        # an unsigned caller is refused as on the lesson route, before any work.
        resolve_request_learner_id(request, resolved, _own_learner(body.session_state))
        prepared = _course_call(course.prepare_turn, _turn_request(body, body.lesson_id))  # refused before streaming
        return _turn_stream(course, prepared)

    # Preparing the turn may read the progress store, so it runs in a worker thread.
    @app.post("/api/course/lessons/{lesson_id}/turn", max_body_size=COURSE_BODY_MAX_BYTES)
    async def course_lesson_turn(request: Request, lesson_id: str, body: LessonTurnRequest) -> StreamingResponse:
        learner = resolve_request_learner_id(request, resolved, _own_learner(body.session_state))
        prepared = await asyncio.to_thread(_course_call, course.prepare_turn, _turn_request(body, lesson_id, learner))
        resumable = (request.headers.get(TURN_RESUMABLE_HEADER) or "").strip() == "1"
        raw_turn_id = request.headers.get(TURN_ID_HEADER)
        if resumable:
            turn_id = _resolve_turn_id(raw_turn_id)
            client_platform = (request.headers.get(CLIENT_PLATFORM_HEADER) or "").strip().lower()
            run = _start_resumable_turn(
                course,
                turn_bus,
                apns,
                prepared,
                learner_id=learner,
                turn_id=turn_id,
                client_platform=client_platform,
            )
            return StreamingResponse(
                _resumable_turn_frames(run),
                media_type="text/event-stream",
                headers={**SSE_HEADERS, "X-Turn-Id": turn_id},
            )
        explicit_turn_id = _resolve_turn_id(raw_turn_id) if raw_turn_id and raw_turn_id.strip() else None
        return _turn_stream(course, prepared, turn_id=explicit_turn_id)

    # The mastery-test routes act for the request's learner as the lesson route does: the test is kept for that
    # learner, and the graded state is saved under it (with a progress store) before the grade answers.
    @app.post("/api/course/assessment/generate", max_body_size=COURSE_BODY_MAX_BYTES)
    def course_assessment_generate(request: Request, body: AssessmentGenerateRequest) -> dict[str, Any]:
        learner = resolve_request_learner_id(request, resolved, _own_learner(body.session_state))
        return _course_call(course.generate_assessment, body.lesson_id, body.session_state, learner)

    @app.post("/api/course/assessment/grade", max_body_size=COURSE_BODY_MAX_BYTES)
    def course_assessment_grade(request: Request, body: AssessmentGradeRequest) -> dict[str, Any]:
        learner = resolve_request_learner_id(request, resolved, _own_learner(body.session_state))
        profile = _session_profile(request, resolved, learner)
        return _course_call(
            course.grade, body.lesson_id, body.assessment_id, body.answers, body.session_state, learner, profile
        )

    @app.get("/api/course/progress")
    def course_progress(request: Request, learner_id: str | None = None) -> dict[str, Any]:
        learner = resolve_request_learner_id(request, resolved, learner_id)
        return _course_call(course.load_progress, learner, _session_profile(request, resolved, learner))

    @app.post("/api/course/progress", max_body_size=COURSE_BODY_MAX_BYTES)
    def course_progress_save(request: Request, body: ProgressRequest, learner_id: str | None = None) -> dict[str, Any]:
        chosen = body.learner_id if body.learner_id is not None else learner_id
        fallback = chosen if chosen is not None else body.state.learner_id
        return _course_call(course.save_progress, resolve_request_learner_id(request, resolved, fallback), body.state)

    @app.get("/api/course/journey")
    def course_journey(request: Request, learner_id: str | None = None) -> dict[str, Any]:
        learner = resolve_request_learner_id(request, resolved, learner_id)
        return _course_call(course.journey, learner, _session_profile(request, resolved, learner))

    @app.get("/api/course/history")
    def course_history(
        request: Request,
        response: Response,
        limit: Annotated[int, Query(ge=1, le=100)] = 20,
        offset: Annotated[int, Query(ge=0, le=2_147_483_647)] = 0,
    ) -> dict[str, Any]:
        if resolved.offline or not resolved.bff_hmac_secret:
            raise HTTPException(status_code=401, detail="Authentication required.")
        learner = resolve_request_learner_id(request, resolved)
        response.headers["Cache-Control"] = "private, no-store"
        return _course_call(course.history, learner, limit, offset, _session_profile(request, resolved, learner))

    @app.post("/api/course/preferences", max_body_size=COURSE_BODY_MAX_BYTES)
    def course_preferences(request: Request, body: PreferencesRequest, learner_id: str | None = None) -> dict[str, Any]:
        own = body.session_state.learner_id if body.session_state is not None else None
        learner = resolve_request_learner_id(request, resolved, learner_id if learner_id is not None else own)
        return _course_call(course.set_preferences, learner, body.unlock_all_mode, body.session_state)

    # ---------------------------------------------------------------------------------------------------
    # Additive Mobile, Push, OAuth Token, SSE Turn Resume & Account Deletion Routes
    # ---------------------------------------------------------------------------------------------------

    @app.get("/api/mobile/bootstrap")
    def mobile_bootstrap(request: Request, response: Response, learner_id: str | None = None) -> dict[str, Any]:
        learner = resolve_request_learner_id(request, resolved, learner_id)
        profile = _session_profile(request, resolved, learner)
        response.headers["Cache-Control"] = "private, no-store"
        return _course_call(course.mobile_bootstrap_payload, learner, resolved, profile)

    @app.get("/api/mobile/session")
    def mobile_session(request: Request, response: Response, learner_id: str | None = None) -> dict[str, Any]:
        learner = resolve_request_learner_id(request, resolved, learner_id)
        response.headers["Cache-Control"] = "private, no-store"
        return _course_call(course.mobile_session_payload, learner, resolved)

    @app.post("/api/mobile/push/register", max_body_size=COURSE_BODY_MAX_BYTES)
    def mobile_push_register(request: Request, body: PushRegisterRequest) -> dict[str, Any]:
        learner = resolve_request_learner_id(request, resolved)
        return _course_call(
            partial(
                course.register_push_token,
                learner,
                token=body.token,
                kind=body.kind,
                bundle_id=body.bundle_id,
                environment=body.environment,
                activity_id=body.activity_id,
            )
        )

    @app.post("/api/mobile/push/unregister", max_body_size=COURSE_BODY_MAX_BYTES)
    def mobile_push_unregister(request: Request, body: PushUnregisterRequest) -> dict[str, Any]:
        learner = resolve_request_learner_id(request, resolved)
        return _course_call(course.unregister_push_token, learner, body.token)

    @app.post("/api/mobile/oauth-token", max_body_size=COURSE_BODY_MAX_BYTES)
    def mobile_oauth_token(request: Request, response: Response, body: OAuthTokenRequest) -> dict[str, Any]:
        learner = _require_hmac_learner_id(request, resolved)
        response.headers["Cache-Control"] = "private, no-store"
        if body.action == "save":
            if body.encrypted_refresh_token is not None:
                ciphertext = body.encrypted_refresh_token
            elif body.refresh_token is not None:
                if not resolved.oauth_token_encryption_key:
                    raise HTTPException(
                        status_code=503,
                        detail="OAuth token encryption key is not configured.",
                    )
                ciphertext = _encrypt_oauth_token(body.refresh_token, resolved.oauth_token_encryption_key)
            else:
                raise HTTPException(
                    status_code=422,
                    detail="save requires either refresh_token or encrypted_refresh_token.",
                )
            return _course_call(course.save_oauth_token, learner, body.provider, ciphertext)
        if body.action == "get":
            stored = _course_call(course.load_oauth_token, learner, body.provider)
            if stored is None:
                return {
                    "found": False,
                    "provider": body.provider,
                    "encrypted_refresh_token": None,
                    "refresh_token": None,
                }
            decrypted: str | None = None
            if stored.startswith(_OAUTH_CIPHER_PREFIX) and resolved.oauth_token_encryption_key:
                try:
                    decrypted = _decrypt_oauth_token(stored, resolved.oauth_token_encryption_key)
                except ValueError as err:
                    raise HTTPException(status_code=503, detail="Stored OAuth token could not be decrypted.") from err
            return {
                "found": True,
                "provider": body.provider,
                "encrypted_refresh_token": stored,
                "refresh_token": decrypted,
            }
        removed, persisted = _course_call(course.delete_oauth_token, learner, body.provider)
        return {"deleted": removed, "provider": body.provider, "persisted": persisted}

    @app.get("/api/course/turns/{turn_id}/events")
    async def course_turn_events(request: Request, turn_id: str, learner_id: str | None = None) -> StreamingResponse:
        learner = resolve_request_learner_id(request, resolved, learner_id)
        if not _SAFE_TURN_ID.fullmatch(turn_id):
            raise HTTPException(status_code=404, detail="Turn not found.")
        last_seq = _parse_last_event_seq(request.headers.get(LAST_EVENT_ID_HEADER), turn_id)
        run = turn_bus.get(turn_id)
        if run is not None:
            if run.learner_id != learner:
                raise HTTPException(status_code=404, detail="Turn not found.")
            return StreamingResponse(
                _resumable_turn_frames(run, after_seq=last_seq),
                media_type="text/event-stream",
                headers={**SSE_HEADERS, "X-Turn-Id": turn_id},
            )
        checkpoint = await asyncio.to_thread(_course_call, course.load_turn_checkpoint, learner, turn_id)
        if checkpoint is None:
            raise HTTPException(status_code=404, detail="Turn not found.")
        return StreamingResponse(
            _checkpoint_replay_frames(course, learner, turn_id, checkpoint, after_seq=last_seq),
            media_type="text/event-stream",
            headers={**SSE_HEADERS, "X-Turn-Id": turn_id},
        )

    @app.post("/api/account/delete", max_body_size=COURSE_BODY_MAX_BYTES)
    def account_delete(
        request: Request, response: Response, body: AccountDeleteRequest | None = None
    ) -> dict[str, Any]:
        # In HMAC live mode resolve_request_learner_id strictly ignores fallback and uses only verified x-learner-id.
        fallback = body.learner_id if body is not None else None
        learner = resolve_request_learner_id(request, resolved, fallback)
        response.headers["Cache-Control"] = "private, no-store"
        turn_bus.evict_learner(learner)
        return _course_call(course.delete_learner_data, learner)

    return app


def app_from_env() -> FastAPI:
    """Uvicorn's app factory for ``ragbot serve --reload``. The reloader's child process starts here with no
    ``main()`` around it, so this loads ``.env`` and configures Logfire itself."""
    load_env_file()
    settings = Settings.from_env(os.environ)
    configure_logfire(settings)
    return create_app(settings)


__all__ = [
    "AccountDeleteRequest",
    "AssessmentGenerateRequest",
    "AssessmentGradeRequest",
    "ChatRequest",
    "CourseTurnRequest",
    "LessonTurnRequest",
    "OAuthTokenRequest",
    "PreferencesRequest",
    "ProgressRequest",
    "PushRegisterRequest",
    "PushUnregisterRequest",
    "SSE_KEEPALIVE_FRAME",
    "SSE_KEEPALIVE_SECONDS",
    "app_from_env",
    "create_app",
    "learner_signature",
    "require_learner",
    "resolve_request_learner_id",
]
