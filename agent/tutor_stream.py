"""Async 7-frame SSE turn streaming over StreamingModelPort (`ack/status/visual/delta/reset/final/error`, §6.3)."""

from __future__ import annotations

import asyncio
import json
import logging
import re
from collections.abc import AsyncIterator, Sequence
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

from pydantic_ai.messages import ModelMessage

from agent.plain_language import find_internal_terms
from agent.ports import (
    PUBLIC_MODEL_ERROR_MESSAGE,
    CallSite,
    ModelExecutionError,
    ModelPort,
    StreamChunk,
    StreamingModelPort,
)
from agent.tutor import PROMPT_VERSION, run_tutor_turn, tutor_agent
from agent.tutor_types import LadderCommand, PlannedTurn, TurnVisualContext, TutorDeps, TutorTurnExecution, ViewportMode
from agent.tutor_v3 import PROMPT_V3_VERSION, build_pre_prose_visual_payload, run_tutor_v3_turn, tutor_v3_agent
from agent.tutor_validation import assemble_tutor_turn, resolve_step_visual_mounts
from core.domain import BeatId, ConceptId, Lesson, RungNumber, Session, SessionId, TutorReply, UserId
from persistence.lessons import UserTurnAction
from retrieval.ports import PUBLIC_RETRIEVAL_ERROR_MESSAGE, RetrievalBackendError

_LOGGER = logging.getLogger(__name__)

if TYPE_CHECKING:
    from agent.service import LessonState, TutorLessonService

_INITIAL_STATUS_BY_ACTION: dict[str, str] = {
    "answer_check": "Checking your answer…",
    "confused": "Finding a simpler way to explain this…",
    "continue": "Preparing the next step…",
    "jump_beat": "Opening that step…",
    "start": "Preparing your lesson…",
}


@dataclass(frozen=True)
class PreparedTurn:
    """Server-planned, graded, and prefetched turn ready for sync or streaming tutor execution."""

    session: Session
    lesson: Lesson
    action: UserTurnAction
    plan: PlannedTurn
    deps: TutorDeps
    prompt: str
    message_history: list[ModelMessage]
    client_turn_id: str | None = None


_DEFAULT_RESET_REASON = "Refining the explanation…"
_LEAK_RE = re.compile(
    r"(https?://|postgres://|sqlite://|sk-[a-z0-9]|traceback|exception|error:|validationerror|\n|\r)",
    re.IGNORECASE,
)


def format_sse_frame(event: str, payload: dict[str, Any]) -> str:
    """Format one Server-Sent Event frame with JSON data."""
    return f"event: {event}\ndata: {json.dumps(payload, separators=(',', ':'))}\n\n"


def _error_frame(code: str, message: str, *, call_id: str | None = None) -> str:
    """Emit a redacted learner-safe SSE error frame (zero raw provider/internal exception text)."""
    payload: dict[str, Any] = {"error": code, "message": message, "retryable": True}
    if call_id:
        payload["call_id"] = call_id
    return format_sse_frame("error", payload)


def _safe_reset_reason(raw: str | None) -> str:
    """Allow only brief plain-English reset copy; redact raw validation/provider/internal strings."""
    cleaned = (raw or "").strip()
    if not cleaned or len(cleaned) > 100 or _LEAK_RE.search(cleaned) or find_internal_terms(cleaned):
        return _DEFAULT_RESET_REASON
    return cleaned


def _initial_status_copy(action: UserTurnAction) -> str:
    return _INITIAL_STATUS_BY_ACTION.get(action, "Thinking through your question…")


async def stream_tutor_turn(
    *,
    deps: TutorDeps,
    user_prompt: str,
    model_port: ModelPort,
    message_history: Sequence[ModelMessage] | None = None,
) -> AsyncIterator[tuple[StreamChunk[TutorReply] | None, TutorTurnExecution | None]]:
    """Yield `(stream_chunk, None)` events followed by `(None, final_execution)`."""
    call_site: CallSite = "tutor_deep" if deps.use_deep_tutor else "tutor"
    is_v3 = deps.pedagogy_version == "v2_ladder"
    active_agent = tutor_v3_agent if is_v3 else tutor_agent
    prompt_ver = PROMPT_V3_VERSION if is_v3 else PROMPT_VERSION
    if isinstance(model_port, StreamingModelPort):
        async for chunk in model_port.run_structured_stream(
            agent=active_agent,
            user_prompt=user_prompt,
            deps=deps,
            call_site=call_site,
            prompt_version=prompt_ver,
            session_id=deps.session.session_id,
            message_history=message_history,
        ):
            if chunk.is_final and chunk.result is not None:
                execution = TutorTurnExecution(
                    turn=assemble_tutor_turn(deps, chunk.result.output),
                    reply=chunk.result.output,
                    call_record=chunk.result.call_record,
                    retry_count=chunk.result.retry_count,
                )
                yield (None, execution)
            else:
                yield (chunk, None)
        return

    runner = run_tutor_v3_turn if is_v3 else run_tutor_turn
    execution = await asyncio.to_thread(
        runner,
        deps=deps,
        user_prompt=user_prompt,
        model_port=model_port,
        message_history=message_history,
    )
    yield (None, execution)


async def start_or_resume_lesson_async(
    service: TutorLessonService, *, user_id: UserId, session_id: SessionId
) -> LessonState:
    """Start or resume on the active event loop so v2_ladder warms the pooled HTTP socket."""
    prepared = await asyncio.to_thread(service.prepare_start_or_resume, user_id=user_id, session_id=session_id)
    if not isinstance(prepared, PreparedTurn):
        return prepared
    run_async = getattr(service.model_port, "run_structured_async", None)
    if prepared.lesson.pedagogy_version != "v2_ladder" or not callable(run_async):
        return await asyncio.to_thread(service.execute_prepared_turn, user_id, prepared)
    build_pre_prose_visual_payload(prepared.deps)
    call_site: CallSite = "tutor_deep" if prepared.deps.use_deep_tutor else "tutor"
    res = await run_async(
        agent=tutor_v3_agent, user_prompt=prepared.prompt, deps=prepared.deps,
        call_site=call_site, prompt_version=PROMPT_V3_VERSION,
        session_id=prepared.deps.session.session_id, message_history=prepared.message_history,
    )
    execution = TutorTurnExecution(
        turn=assemble_tutor_turn(prepared.deps, res.output), reply=res.output,
        call_record=res.call_record, retry_count=res.retry_count,
    )
    return await asyncio.to_thread(service.finalize_prepared_turn, user_id=user_id, prepared=prepared, execution=execution)


async def stream_lesson_turn_sse(
    service: TutorLessonService,
    *,
    user_id: UserId,
    session_id: SessionId,
    action: UserTurnAction,
    message: str = "",
    beat_id: BeatId | None = None,
    rung: RungNumber | None = None,
    concept_id: ConceptId | None = None,
    ladder_command: LadderCommand | None = None,
    selected_choice: str | None = None,
    viewport: ViewportMode = "split",
    client_turn_id: str | None = None,
    visual_context: TurnVisualContext | None = None,
) -> AsyncIterator[str]:
    """Emit the 7-frame SSE contract: `ack`, `status`, `visual`, `delta`, `reset`, `final`, `error`."""
    preflight = await asyncio.to_thread(
        service.preflight_submitted_turn,
        user_id=user_id,
        session_id=session_id,
        client_turn_id=client_turn_id,
    )
    if not isinstance(preflight, str):
        replay_state: LessonState = preflight
        yield format_sse_frame("final", replay_state.model_dump(mode="json"))
        return

    # Open the stream immediately before check grading, retrieval prefetch, or model invocation.
    yield format_sse_frame("ack", {"session_id": session_id, "beat_id": preflight, "action": action})
    last_status = _initial_status_copy(action)
    yield format_sse_frame("status", {"message": last_status})

    try:
        prepared_or_state = await asyncio.to_thread(
            service.prepare_submitted_turn,
            user_id=user_id, session_id=session_id, action=action, message=message,
            beat_id=beat_id, rung=rung, concept_id=concept_id, ladder_command=ladder_command,
            selected_choice=selected_choice, viewport=viewport,
            client_turn_id=client_turn_id, visual_context=visual_context,
        )
    except ModelExecutionError as exc:
        _LOGGER.warning("Turn preparation model call failed: call_id=%s", exc.call_record.call_id)
        yield _error_frame("model_execution_failed", PUBLIC_MODEL_ERROR_MESSAGE, call_id=exc.call_record.call_id)
        return
    except RetrievalBackendError:
        yield _error_frame("retrieval_unavailable", PUBLIC_RETRIEVAL_ERROR_MESSAGE)
        return
    except Exception:
        _LOGGER.exception("Unexpected failure preparing streamed tutor turn for session=%s", session_id)
        yield _error_frame("stream_failed", PUBLIC_MODEL_ERROR_MESSAGE)
        return

    if not isinstance(prepared_or_state, PreparedTurn):
        state: LessonState = prepared_or_state
        yield format_sse_frame("final", state.model_dump(mode="json"))
        return

    prepared = prepared_or_state
    last_visual_key = ""
    try:
        if prepared.deps.pedagogy_version == "v2_ladder":
            a2ui_visual = build_pre_prose_visual_payload(prepared.deps)
            if a2ui_visual is not None:
                last_visual_key = json.dumps(a2ui_visual, sort_keys=True)
                yield format_sse_frame("visual", a2ui_visual)
        else:
            step_mounts = resolve_step_visual_mounts(prepared.deps)
            if step_mounts:
                step_mounts = await asyncio.to_thread(service.hydrate_stream_mounts, user_id, prepared, step_mounts)
                mounts_json = [m.model_dump(mode="json") for m in step_mounts]
                last_visual_key = json.dumps(mounts_json, sort_keys=True)
                yield format_sse_frame("visual", {"mounts": mounts_json})
    except Exception:
        _LOGGER.exception("Failed to build pre-prose visual for session=%s", session_id)
        yield _error_frame("stream_failed", PUBLIC_MODEL_ERROR_MESSAGE)
        return

    last_sent_key = ""
    final_execution: TutorTurnExecution | None = None
    try:
        async for chunk, execution in stream_tutor_turn(
            deps=prepared.deps, user_prompt=prepared.prompt,
            model_port=service.model_port, message_history=prepared.message_history,
        ):
            if chunk is not None:
                if chunk.kind == "status" and chunk.status and chunk.status != last_status:
                    last_status = chunk.status
                    yield format_sse_frame("status", {"message": chunk.status})
                elif chunk.kind == "visual" and chunk.visual:
                    v_key = json.dumps(chunk.visual, sort_keys=True)
                    if v_key != last_visual_key:
                        last_visual_key = v_key
                        yield format_sse_frame("visual", chunk.visual)
                elif chunk.kind == "reset":
                    last_sent_key = ""
                    yield format_sse_frame("reset", {"reason": _safe_reset_reason(chunk.reason or chunk.status)})
                elif chunk.kind == "error":
                    yield _error_frame("stream_failed", PUBLIC_MODEL_ERROR_MESSAGE)
                    return
                elif chunk.kind == "delta" and chunk.output is not None and chunk.output.say:
                    paragraphs_json = [p.model_dump(mode="json") for p in chunk.output.say]
                    dedupe_key = json.dumps(paragraphs_json, sort_keys=True)
                    if dedupe_key != last_sent_key:
                        last_sent_key = dedupe_key
                        yield format_sse_frame("delta", {"paragraphs": paragraphs_json})
            if execution is not None:
                final_execution = execution
    except ModelExecutionError as exc:
        _LOGGER.warning("Streaming tutor model call failed: call_id=%s", exc.call_record.call_id)
        yield _error_frame("model_execution_failed", PUBLIC_MODEL_ERROR_MESSAGE, call_id=exc.call_record.call_id)
        return
    except RetrievalBackendError:
        yield _error_frame("retrieval_unavailable", PUBLIC_RETRIEVAL_ERROR_MESSAGE)
        return
    except Exception:
        _LOGGER.exception("Unexpected failure while streaming tutor turn for session=%s", session_id)
        yield _error_frame("stream_failed", PUBLIC_MODEL_ERROR_MESSAGE)
        return

    if final_execution is None:
        yield _error_frame("empty_stream", "Tutor reply ended unexpectedly.")
        return

    try:
        final_state = await asyncio.to_thread(
            service.finalize_prepared_turn, user_id=user_id, prepared=prepared, execution=final_execution
        )
    except Exception:
        _LOGGER.exception("Failed to persist streamed tutor turn for session=%s", session_id)
        yield _error_frame("turn_persist_failed", "Unable to save this turn. Please try again.")
        return
    yield format_sse_frame("final", final_state.model_dump(mode="json"))
