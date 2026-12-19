"""Async SSE turn streaming orchestration over StreamingModelPort with graceful sync fallback (T7)."""

from __future__ import annotations

import asyncio
import json
import logging
from collections.abc import AsyncIterator, Sequence
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

from pydantic_ai.messages import ModelMessage

from agent.ports import PUBLIC_MODEL_ERROR_MESSAGE, ModelExecutionError, ModelPort, StreamingModelPort
from agent.tutor import PROMPT_VERSION, run_tutor_turn, tutor_agent
from agent.tutor_types import PlannedTurn, TutorDeps, TutorTurnExecution, ViewportMode
from core.domain import BeatId, Lesson, Session, SessionId, TutorTurn, UserId
from persistence.lessons import UserTurnAction
from retrieval.ports import PUBLIC_RETRIEVAL_ERROR_MESSAGE, RetrievalBackendError

_LOGGER = logging.getLogger(__name__)

if TYPE_CHECKING:
    from agent.service import LessonState, TutorLessonService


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


def format_sse_frame(event: str, payload: dict[str, Any]) -> str:
    """Format one Server-Sent Event frame with JSON data."""
    return f"event: {event}\ndata: {json.dumps(payload, separators=(',', ':'))}\n\n"


async def stream_tutor_turn(
    *,
    deps: TutorDeps,
    user_prompt: str,
    model_port: ModelPort,
    message_history: Sequence[ModelMessage] | None = None,
) -> AsyncIterator[tuple[TutorTurn | None, TutorTurnExecution | None]]:
    """Yield `(partial_turn, None)` snapshots followed by `(None, final_execution)`."""
    if isinstance(model_port, StreamingModelPort):
        async for chunk in model_port.run_structured_stream(
            agent=tutor_agent,
            user_prompt=user_prompt,
            deps=deps,
            call_site="tutor",
            prompt_version=PROMPT_VERSION,
            session_id=deps.session.session_id,
            message_history=message_history,
        ):
            if chunk.is_final and chunk.result is not None:
                execution = TutorTurnExecution(
                    turn=chunk.result.output,
                    call_record=chunk.result.call_record,
                    retry_count=chunk.result.retry_count,
                )
                yield (None, execution)
            else:
                yield (chunk.output, None)
        return

    execution = run_tutor_turn(
        deps=deps,
        user_prompt=user_prompt,
        model_port=model_port,
        message_history=message_history,
    )
    yield (None, execution)


async def stream_lesson_turn_sse(
    service: TutorLessonService,
    *,
    user_id: UserId,
    session_id: SessionId,
    action: UserTurnAction,
    message: str = "",
    beat_id: BeatId | None = None,
    selected_choice: str | None = None,
    viewport: ViewportMode = "split",
    client_turn_id: str | None = None,
) -> AsyncIterator[str]:
    """Emit `ack`, progressive `delta`, and authoritative `final` (or `error`) SSE frames for one turn."""
    prepared_or_state = await asyncio.to_thread(
        service.prepare_submitted_turn,
        user_id=user_id,
        session_id=session_id,
        action=action,
        message=message,
        beat_id=beat_id,
        selected_choice=selected_choice,
        viewport=viewport,
        client_turn_id=client_turn_id,
    )
    if not isinstance(prepared_or_state, PreparedTurn):
        state: LessonState = prepared_or_state
        yield format_sse_frame("final", state.model_dump(mode="json"))
        return

    prepared = prepared_or_state
    yield format_sse_frame(
        "ack",
        {
            "beat_id": prepared.plan.beat.beat_id,
            "action": prepared.action,
            "check_passed": prepared.plan.check_passed,
        },
    )

    last_sent_key = ""
    final_execution: TutorTurnExecution | None = None
    try:
        async for partial, execution in stream_tutor_turn(
            deps=prepared.deps,
            user_prompt=prepared.prompt,
            model_port=service.model_port,
            message_history=prepared.message_history,
        ):
            if partial is not None and partial.say:
                paragraphs_json = [p.model_dump(mode="json") for p in partial.say]
                dedupe_key = json.dumps(paragraphs_json, sort_keys=True)
                if dedupe_key != last_sent_key:
                    last_sent_key = dedupe_key
                    yield format_sse_frame("delta", {"paragraphs": paragraphs_json})
            if execution is not None:
                final_execution = execution
    except ModelExecutionError as exc:
        _LOGGER.warning("Streaming tutor model call failed: call_id=%s", exc.call_record.call_id)
        yield format_sse_frame(
            "error",
            {
                "error": "model_execution_failed",
                "call_id": exc.call_record.call_id,
                "message": PUBLIC_MODEL_ERROR_MESSAGE,
            },
        )
        return
    except RetrievalBackendError:
        yield format_sse_frame(
            "error",
            {"error": "retrieval_unavailable", "message": PUBLIC_RETRIEVAL_ERROR_MESSAGE},
        )
        return
    except Exception:
        _LOGGER.exception("Unexpected failure while streaming tutor turn for session=%s", session_id)
        yield format_sse_frame(
            "error",
            {"error": "stream_failed", "message": PUBLIC_MODEL_ERROR_MESSAGE},
        )
        return

    if final_execution is None:
        yield format_sse_frame("error", {"error": "empty_stream", "message": "Tutor reply ended unexpectedly."})
        return

    try:
        final_state = await asyncio.to_thread(
            service.finalize_prepared_turn,
            user_id=user_id,
            prepared=prepared,
            execution=final_execution,
        )
    except Exception:
        _LOGGER.exception("Failed to persist streamed tutor turn for session=%s", session_id)
        yield format_sse_frame(
            "error",
            {"error": "turn_persist_failed", "message": "Unable to save this turn. Please try again."},
        )
        return
    yield format_sse_frame("final", final_state.model_dump(mode="json"))
