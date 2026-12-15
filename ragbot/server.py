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

from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import importlib
import json
import logging
import math
import os
import threading
from collections.abc import AsyncGenerator, AsyncIterator, Awaitable, Callable, Mapping, Sequence
from contextlib import AbstractAsyncContextManager, aclosing, asynccontextmanager, suppress
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING, Annotated, Any, Self

from fastapi import FastAPI, HTTPException, Query, Request, Response
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints, TypeAdapter, model_validator
from pydantic_core import PydanticSerializationError

from ragbot.a2ui_composer import (
    FOCUS_CONCEPT_MAX_CHARS,
    acompose_widgets_surface,
    build_sources_surface,
    handle_a2ui_action,
)
from ragbot.a2ui_contract import SOURCES_SURFACE_ID, WIDGET_NAMES, WIDGETS_SURFACE_ID
from ragbot.answer import (
    PROMPT_VERSION,
    REFUSAL,
    AnswerTrace,
    AskError,
    IndexNotReadyError,
    ProviderUnavailableError,
    RerankError,
    Turn,
)
from ragbot.chat import HISTORY_TURNS
from ragbot.config import REPO_ROOT, MissingKeyError, Settings, load_env_file, resolve_provider
from ragbot.corpus_index import ModuleFacet, load_corpus_index, resolve_asset_path
from ragbot.course.models import (
    ASSESSMENT_ANSWERS_MAX_ITEMS,
    COURSE_ID_MAX_CHARS,
    DEFAULT_LEARNER_ID,
    WORLD_CONTEXT_MAX_CHARS,
    AssessmentAnswer,
    LearnerCourseState,
    LearnerProfile,
    TurnAction,
)
from ragbot.course.service import (
    CourseOrchestrator,
    CourseRequestError,
    CourseWidgetInteraction,
    PreparedTurn,
    TurnRequest,
)
from ragbot.course.storage import learner_key
from ragbot.dto import answer_event, sources_event
from ragbot.filters import COURSE_CORPUS_MODULES, MODULE_MAP, SOURCE_KINDS, SourceKind
from ragbot.filters import session_filters as build_session_filters
from ragbot.observability import backend_mode, configure_logfire
from ragbot.retrieval import LocalCorpusRetriever, Retriever, build_retriever

if TYPE_CHECKING:
    from pydantic_ai.models import Model

    from ragbot.ai.provider import ModelPool

INTERNAL_ERROR_MESSAGE = "Unexpected error. Check the server log."
# The client message for a missing key. The exception text names an absolute path to .env, which never leaves the server.
MISSING_KEY_MESSAGE = (
    "Missing API key. Set PINECONE_API_KEY and AI_GATEWAY_API_KEY (or LITHOSAI_API_KEY) in the .env.local/.env "
    "file at the repo root, or in the environment, then restart the server."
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
    replaces_assessment_id: CourseId | None = None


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
    """Unlock All toggle and/or optional everyday world context for personalized examples."""

    unlock_all_mode: bool | None = None
    world_context: Annotated[str, StringConstraints(max_length=WORLD_CONTEXT_MAX_CHARS)] | None = None
    session_state: CourseState | None = None

    @model_validator(mode="after")
    def _require_preference_change(self) -> Self:
        if self.unlock_all_mode is None and self.world_context is None:
            raise ValueError("Provide unlock_all_mode or world_context.")
        return self


# ---------------------------------------------------------------------------------------------------
# Chat stream
# ---------------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class _Services:
    """What a chat request needs from outside: the settings, an optional injected sync pipeline (None runs native
    async ``aask_with_metadata``), the LLM client factory (defaults to ``_no_llm_client`` so composition routes
    through ``a2ui_widget_composer_agent``), the shared retriever, and the lifespan ``ModelPool``."""

    settings: Settings
    pipeline: Callable[..., AnswerTrace] | None
    make_llm: Callable[[Settings], Any]
    retriever: Retriever | None = None
    model_pool: ModelPool | None = None


def _no_llm_client(settings: Settings) -> None:
    """Default: no raw client, so the widget composer runs its Pydantic AI agent (live and offline)."""
    return None


def _frame(event: str, data: dict[str, Any]) -> str:
    """One Server-Sent Event: ``event: <name>`` and one ``data:`` line of JSON, then a blank line."""
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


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


def _widget_model_name(settings: Settings, llm: Any) -> str:
    """The model the widget composer runs, as its span names it: offline without a client, the offline widget
    model its agent runs on; otherwise the resolved widget model for the active provider."""
    if llm is None and settings.offline:
        # Imported here, as the composer imports it: importing ragbot.server loads no Pydantic AI.
        from ragbot.ai.provider import build_model

        return build_model(settings, role="widget").model_name
    return settings.model_for_role("widget")


async def _answer_frames(
    services: _Services,
    question: str,
    filters: dict[str, Any] | None,
    history: tuple[Turn, ...],
) -> AsyncGenerator[str, None]:
    """The success path: phases from the pipeline as they happen, then the answer, sources, surfaces.
    Raises whatever the pipeline or the composer raises; the caller turns that into an error event."""
    loop = asyncio.get_running_loop()
    loop_thread = threading.get_ident()
    phases: asyncio.Queue[str | None] = asyncio.Queue()

    def on_phase(phase: str) -> None:  # called on the event loop or in a worker thread
        if threading.get_ident() == loop_thread:
            phases.put_nowait(phase)
        else:
            loop.call_soon_threadsafe(phases.put_nowait, phase)

    if services.pipeline is not None:
        custom_pipeline = services.pipeline

        def run_custom_pipeline() -> AnswerTrace:
            return custom_pipeline(question, filters, settings=services.settings, history=history, on_phase=on_phase)

        pipeline_task: asyncio.Task[AnswerTrace] = asyncio.create_task(asyncio.to_thread(run_custom_pipeline))
    else:

        async def run_default_pipeline() -> AnswerTrace:
            from ragbot.answer import aask_with_metadata

            tutor_model = (
                services.model_pool.model("tutor")
                if services.model_pool is not None and not services.settings.offline
                else None
            )
            return await aask_with_metadata(
                question,
                filters,
                settings=services.settings,
                history=history,
                on_phase=on_phase,
                retriever=services.retriever,
                model=tutor_model,
            )

        pipeline_task = asyncio.create_task(run_default_pipeline())

    # Runs after the last phase callback: queued phases arrive before the task completes.
    pipeline_task.add_done_callback(lambda _task: phases.put_nowait(None))
    try:
        while (phase := await phases.get()) is not None:
            yield _frame("phase", {"phase": phase})
        trace = pipeline_task.result()  # re-raises the pipeline's error
    finally:
        if not pipeline_task.done():
            pipeline_task.cancel()
            with suppress(asyncio.CancelledError, Exception):
                await pipeline_task

    answer = trace.answer
    yield _frame("answer", answer_event(trace))
    yield _frame("sources", sources_event(trace))
    yield _frame(
        "a2ui",
        {"surfaceId": SOURCES_SURFACE_ID, "messages": build_sources_surface(answer, trace.used_indices)},
    )
    yield _frame("phase", {"phase": "composing_ui"})
    llm = services.make_llm(services.settings)
    widget_model: Model | None = None
    if llm is None and services.model_pool is not None and not services.settings.offline and answer.text != REFUSAL:
        try:
            widget_model = services.model_pool.model("widget")
        except Exception:
            widget_model = None
    messages = await acompose_widgets_surface(
        llm=llm,
        model=_widget_model_name(services.settings, llm),
        question=question,
        answer=answer,
        used_indices=trace.used_indices,
        settings=services.settings,
        model_override=widget_model,
    )
    yield _frame("a2ui", {"surfaceId": WIDGETS_SURFACE_ID, "messages": messages})


async def _chat_frames(
    services: _Services,
    question: str,
    filters: dict[str, Any] | None,
    history: tuple[Turn, ...],
) -> AsyncIterator[str]:
    """The whole stream. A failure becomes one ``error`` event and nothing after it but ``done``."""
    try:
        async with aclosing(_answer_frames(services, question, filters, history)) as frames:
            async for frame in frames:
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


def _turn_stream(course: CourseOrchestrator, prepared: PreparedTurn) -> StreamingResponse:
    return StreamingResponse(
        _async_event_frames(course.aturn_events(prepared), "Course turn stream"),
        media_type="text/event-stream",
        headers=SSE_HEADERS,
    )


async def _async_event_frames(
    events: AsyncGenerator[tuple[str, dict[str, Any]], None], stream: str
) -> AsyncIterator[str]:
    """Stream an async event iterator directly on the event loop as SSE frames, then ``done``. A failure becomes one
    ``error`` event and nothing after it but ``done``. When the client disconnects, ``aclosing`` closes the inner
    async generator immediately so downstream model runs and speculative tasks stop cleanly."""
    try:
        async with aclosing(events) as active:
            async for event, data in active:
                yield _frame(event, data)
    except Exception as err:
        yield _frame("error", _error_payload(err, stream=stream))
    yield _frame("done", {})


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


async def _acourse_call[T](call: Callable[..., Awaitable[T]], *args: Any) -> T:
    """Async counterpart to ``_course_call``: awaits ``call(*args)``, mapping refusals and provider failures to HTTP
    errors with a string ``detail``."""
    try:
        return await call(*args)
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


def _app_lifespan(
    retriever: Retriever | None, model_pool: ModelPool
) -> Callable[[FastAPI], AbstractAsyncContextManager[None]]:
    """App lifespan: warms a ``LocalCorpusRetriever`` in a daemon thread (never for Pinecone or None), imports the
    agents before serving the first request (avoiding Pydantic AI's concurrent import cycle), and enters/exits the
    shared ``ModelPool`` cleanly across the server lifetime."""

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        if isinstance(retriever, LocalCorpusRetriever):
            threading.Thread(target=_warm_index, args=(retriever,), name="ragbot-index-warmup", daemon=True).start()
        await asyncio.to_thread(_import_agents)
        async with model_pool:
            yield

    return lifespan


def create_app(
    settings: Settings | None = None,
    corpus_root: Path = REPO_ROOT,
    *,
    pipeline: Callable[..., AnswerTrace] | None = None,
    llm_factory: Callable[[Settings], Any] | None = None,
    course_retriever: Retriever | None = None,
    course_models: Mapping[str, Model] | None = None,
) -> FastAPI:
    """The FastAPI app. ``settings=None`` reads ``os.environ``. ``pipeline=None`` runs native async
    ``aask_with_metadata``, which offline answers from the corpus under ``corpus_root``; ``llm_factory`` defaults to
    no raw client so the widget composer runs its Pydantic AI agent (live and offline). An explicit ``pipeline`` or
    ``llm_factory`` is used as given. Logfire is not configured here: ``ragbot serve`` does that before it starts.

    The course routes search ``course_retriever``, by default the offline pipeline's retriever, else their own
    (``build_retriever``: Pinecone live; offline beside an explicit pipeline, a local index loaded on first use).
    ``course_models`` maps an agent role ("tutor", "widget", "assessment") to the model the course runs it on
    instead of ``ModelPool`` / ``build_model``."""
    from ragbot.ai.provider import ModelPool  # deferred: importing ragbot.server loads no Pydantic AI

    resolved = settings if settings is not None else Settings.from_env(os.environ)
    model_pool = ModelPool(resolved)
    # Offline, the default pipeline searches the corpus under corpus_root; the startup lifespan warms its index.
    retriever = build_retriever(resolved, corpus_root) if resolved.offline and not pipeline else None
    services = _Services(
        settings=resolved,
        pipeline=pipeline,
        make_llm=llm_factory or _no_llm_client,
        retriever=retriever,
        model_pool=model_pool,
    )
    course = CourseOrchestrator(
        resolved,
        corpus_root,
        retriever=course_retriever or retriever,
        model_overrides=course_models,
        model_pool=model_pool,
    )
    app = FastAPI(title="ragbot", lifespan=_app_lifespan(retriever, model_pool))
    app.add_exception_handler(RequestValidationError, _validation_error)
    app.state.course = course  # the course routes' orchestrator (tests read its assessment cache)
    app.state.model_pool = model_pool

    @app.get("/health")
    def health() -> dict[str, Any]:
        return {
            "status": "ok",
            "index_name": resolved.index_name,
            "namespace": resolved.namespace,
            "answer_model": resolved.model_for_role("tutor"),
            "prompt_version": PROMPT_VERSION,
            "keys_configured": {
                "pinecone": bool(resolved.pinecone_api_key),
                "lithosai": bool(resolved.lithosai_api_key),
                "vercel": bool(resolved.ai_gateway_api_key),
            },
            "mode": backend_mode(resolved),
            "provider": "offline" if resolved.offline else resolve_provider(resolved),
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
    def asset(request: Request, asset_path: str) -> FileResponse:
        require_learner(request, resolved)
        path = resolve_asset_path(corpus_root, asset_path)
        if path is None:
            raise HTTPException(status_code=404, detail="Asset not found")
        return FileResponse(path, media_type="image/png")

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

    # A sync route: preparing the turn may read the progress store, so it runs in the thread pool.
    @app.post("/api/course/lessons/{lesson_id}/turn", max_body_size=COURSE_BODY_MAX_BYTES)
    def course_lesson_turn(request: Request, lesson_id: str, body: LessonTurnRequest) -> StreamingResponse:
        learner = resolve_request_learner_id(request, resolved, _own_learner(body.session_state))
        prepared = _course_call(course.prepare_turn, _turn_request(body, lesson_id, learner))
        return _turn_stream(course, prepared)

    # The mastery-test routes act for the request's learner as the lesson route does: the test is kept for that
    # learner, and the graded state is saved under it (with a progress store) before the grade answers.
    @app.post("/api/course/assessment/generate", max_body_size=COURSE_BODY_MAX_BYTES)
    async def course_assessment_generate(request: Request, body: AssessmentGenerateRequest) -> dict[str, Any]:
        learner = resolve_request_learner_id(request, resolved, _own_learner(body.session_state))
        return await _acourse_call(
            course.agenerate_assessment, body.lesson_id, body.session_state, learner, body.replaces_assessment_id
        )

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
        return _course_call(
            course.set_preferences,
            learner,
            body.unlock_all_mode,
            body.session_state,
            body.world_context,
        )

    return app


def app_from_env() -> FastAPI:
    """Uvicorn's app factory for ``ragbot serve --reload``. The reloader's child process starts here with no
    ``main()`` around it, so this loads ``.env`` and configures Logfire itself."""
    load_env_file()
    settings = Settings.from_env(os.environ)
    configure_logfire(settings)
    return create_app(settings)


__all__ = [
    "AssessmentGenerateRequest",
    "AssessmentGradeRequest",
    "ChatRequest",
    "CourseTurnRequest",
    "LessonTurnRequest",
    "PreferencesRequest",
    "ProgressRequest",
    "app_from_env",
    "create_app",
    "learner_signature",
    "require_learner",
    "resolve_request_learner_id",
]
