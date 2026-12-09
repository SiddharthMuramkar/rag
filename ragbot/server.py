"""The HTTP bridge the Next.js app talks to: health, corpus facets, slide PNGs, the SSE chat stream and the
A2UI action endpoint. Started by ``ragbot serve``.

``create_app`` takes the RAG pipeline and the LLM client for the widget composer as keyword arguments, so
tests run the real routes against fakes. No response or log line carries a key value.

Offline mode (``RAGBOT_OFFLINE=1``) needs no key: the default pipeline answers from the corpus under
``corpus_root`` (``LocalCorpusRetriever``) on the offline tutor, and the widget composer runs its agent on the
offline widget model (the default LLM factory gives no client). The local index is built in a background thread
when the server starts, so the first chat turn does not wait for it. ``/health`` reports ``mode``.
"""

import asyncio
import json
import logging
import os
import threading
from collections.abc import AsyncIterator, Callable
from contextlib import AbstractAsyncContextManager, asynccontextmanager
from dataclasses import dataclass
from functools import partial
from pathlib import Path
from typing import Annotated, Any

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import AfterValidator, BaseModel, Field, StringConstraints

from ragbot.a2ui_composer import build_sources_surface, handle_a2ui_action, widgets_surface_messages
from ragbot.a2ui_contract import SOURCES_SURFACE_ID, WIDGETS_SURFACE_ID
from ragbot.answer import (
    PROMPT_VERSION,
    REFUSAL,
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
from ragbot.config import REPO_ROOT, MissingKeyError, Settings, load_env_file
from ragbot.corpus_index import ModuleFacet, load_corpus_index, resolve_asset_path
from ragbot.dto import chunk_dto, image_dto, usage_dto
from ragbot.filters import MODULE_MAP, SOURCE_KINDS, SourceKind
from ragbot.filters import session_filters as build_session_filters
from ragbot.llm import lithosai_client
from ragbot.observability import backend_mode, configure_logfire
from ragbot.retrieval import LocalCorpusRetriever, Retriever, build_retriever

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


# ---------------------------------------------------------------------------------------------------
# Request bodies
# ---------------------------------------------------------------------------------------------------


def _canonical_module(value: str) -> str:
    if value not in MODULE_MAP:
        raise ValueError(f"module must be a canonical module slug, one of: {', '.join(MODULE_MAP)}")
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


def _frame(event: str, data: dict[str, Any]) -> str:
    """One Server-Sent Event: ``event: <name>`` and one ``data:`` line of JSON, then a blank line."""
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


def _session_filters(body: SessionFiltersRequest | None) -> dict[str, Any] | None:
    """The pipeline's metadata filter: a canonical module becomes its raw module names."""
    if body is None:
        return None
    return build_session_filters(source_kind=body.source_kind, module=body.module)


def _recent_turns(turns: list[HistoryTurnRequest] | None) -> tuple[Turn, ...]:
    """The last HISTORY_TURNS completed turns, oldest first."""
    recent = (turns or [])[-HISTORY_TURNS:]
    return tuple(Turn(question=turn.question, answer=turn.answer) for turn in recent)


def _answer_payload(trace: AnswerTrace) -> dict[str, Any]:
    answer = trace.answer
    return {
        "text": answer.text,
        "refusal": answer.text == REFUSAL,
        "model": answer.model,
        "prompt_version": answer.prompt_version,
        "used_indices": list(trace.used_indices),
        "usage": usage_dto(trace.usage),
    }


def _sources_payload(trace: AnswerTrace) -> dict[str, Any]:
    used = set(trace.used_indices)
    return {
        "used_indices": list(trace.used_indices),
        "chunks": [
            chunk_dto(chunk, rank=rank, used=rank in used) for rank, chunk in enumerate(trace.answer.chunks, start=1)
        ],
        "images": [image_dto(ref) for ref in trace.answer.images],
    }


def _error_payload(err: Exception) -> dict[str, Any]:
    for error_type, kind, retryable in ERROR_KINDS:
        if isinstance(err, error_type):
            message = FIXED_ERROR_MESSAGES[kind] if kind in FIXED_ERROR_MESSAGES else str(err)
            return {"kind": kind, "message": message, "retryable": retryable}
    logger.exception("Chat stream failed", exc_info=err)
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
    while (phase := await phases.get()) is not None:
        yield _frame("phase", {"phase": phase})
    trace = pipeline_task.result()  # re-raises the pipeline's error

    answer = trace.answer
    yield _frame("answer", _answer_payload(trace))
    yield _frame("sources", _sources_payload(trace))
    yield _frame(
        "a2ui",
        {"surfaceId": SOURCES_SURFACE_ID, "messages": build_sources_surface(answer, trace.used_indices)},
    )
    yield _frame("phase", {"phase": "composing_ui"})
    messages = await asyncio.to_thread(_widget_messages, services, question, answer, trace.used_indices)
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
    """Build the local corpus index ahead of the first chat turn. Never raises: on a failure the error is logged
    and the first turn builds the index itself (and reports what fails)."""
    if not isinstance(retriever, LocalCorpusRetriever):
        return
    try:
        retriever.load()
    except Exception:
        logger.exception("Warming the local corpus index failed; the first chat turn will build it")


def _warming_lifespan(retriever: Retriever) -> Callable[[FastAPI], AbstractAsyncContextManager[None]]:
    """A lifespan that starts ``_warm_index`` in a daemon thread at startup, so startup never waits for it."""

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        threading.Thread(target=_warm_index, args=(retriever,), name="ragbot-index-warmup", daemon=True).start()
        yield

    return lifespan


def create_app(
    settings: Settings | None = None,
    corpus_root: Path = REPO_ROOT,
    *,
    pipeline: Callable[..., AnswerTrace] | None = None,
    llm_factory: Callable[[Settings], Any] | None = None,
) -> FastAPI:
    """The FastAPI app. ``settings=None`` reads ``os.environ``. ``pipeline`` defaults to ``ask_with_metadata``,
    which offline answers from the corpus under ``corpus_root``; ``llm_factory`` defaults to a LithosAI client
    built from the settings, or offline to no client (the widget composer's agent). An explicit ``pipeline`` or
    ``llm_factory`` is used as given. Logfire is not configured here: ``ragbot serve`` does that before it starts."""
    resolved = settings if settings is not None else Settings.from_env(os.environ)
    # Offline, the default pipeline searches the corpus under corpus_root; the startup lifespan warms its index.
    retriever = build_retriever(resolved, corpus_root) if resolved.offline and not pipeline else None
    default_pipeline = ask_with_metadata if retriever is None else partial(ask_with_metadata, retriever=retriever)
    services = _Services(
        settings=resolved,
        pipeline=pipeline or default_pipeline,
        make_llm=llm_factory or (_no_llm_client if resolved.offline else _lithosai_client_for),
    )
    app = FastAPI(title="ragbot", lifespan=None if retriever is None else _warming_lifespan(retriever))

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
    def corpus_facets() -> dict[str, Any]:
        index = load_corpus_index(corpus_root)
        return {
            "modules": [_facet_payload(facet) for facet in index.modules],
            "source_kinds": list(SOURCE_KINDS),
        }

    @app.get("/api/assets/{asset_path:path}")
    def asset(asset_path: str) -> FileResponse:
        path = resolve_asset_path(corpus_root, asset_path)
        if path is None:
            raise HTTPException(status_code=404, detail="Asset not found")
        return FileResponse(path, media_type="image/png")

    @app.post("/api/chat/stream")
    async def chat_stream(body: ChatRequest) -> StreamingResponse:
        return StreamingResponse(
            _chat_frames(
                services,
                body.question.strip(),
                _session_filters(body.session_filters),
                _recent_turns(body.history),
            ),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"},
        )

    @app.post("/api/a2ui/action")
    def a2ui_action(envelope: dict[str, Any]) -> dict[str, Any]:
        try:
            return handle_a2ui_action(envelope)
        except ValueError as err:
            raise HTTPException(status_code=422, detail=str(err)) from err

    return app


def app_from_env() -> FastAPI:
    """Uvicorn's app factory for ``ragbot serve --reload``. The reloader's child process starts here with no
    ``main()`` around it, so this loads ``.env`` and configures Logfire itself."""
    load_env_file()
    settings = Settings.from_env(os.environ)
    configure_logfire(settings)
    return create_app(settings)


__all__ = ["ChatRequest", "app_from_env", "create_app"]
