"""Server-Sent Events streaming bridge for Real-World Lab turns (7-frame SSE contract)."""

from __future__ import annotations

import json
from collections.abc import AsyncIterator
from typing import Any

from agent.ports import PUBLIC_MODEL_ERROR_MESSAGE, ModelExecutionError, StreamingModelPort
from core.domain import LabId, UserId
from labs.phase2 import sanitize_lab_paragraphs
from labs.prompts import (
    LAB_PROMPT_VERSION,
    LabDefenseReply,
    LabHintReply,
    build_lab_defense_agent,
    build_lab_hint_agent,
)
from labs.service import RealWorldLabService


def _sse_frame(event: str, payload: dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(payload, separators=(',', ':'))}\n\n"


async def stream_lab_turn_sse(
    service: RealWorldLabService,
    *,
    user_id: UserId,
    lab_id: LabId,
    message: str,
) -> AsyncIterator[str]:
    """Stream one Real-World Lab hint or defense turn over the 7-frame SSE contract."""
    prepared = service.prepare_turn(user_id=user_id, lab_id=lab_id, message=message)

    yield _sse_frame(
        "ack",
        {
            "lab_id": prepared.lab.lab_id,
            "phase": prepared.session.phase,
            "anchor_ticker": prepared.anchor.ticker,
            "peer_ticker": prepared.peer.ticker,
        },
    )

    initial_status = (
        "Checking your filing step…"
        if prepared.session.phase == "investigate"
        else "Reviewing your Decision Brief against the 10-K…"
    )
    yield _sse_frame("status", {"status": initial_status})

    agent: Any = (
        build_lab_hint_agent()
        if prepared.session.phase == "investigate"
        else build_lab_defense_agent()
    )
    model_port = service.model_port
    final_reply: LabHintReply | LabDefenseReply | None = None

    try:
        if isinstance(model_port, StreamingModelPort):
            async for chunk in model_port.run_structured_stream(
                agent=agent,
                user_prompt=prepared.user_prompt,
                deps=prepared.prompt_deps,
                call_site=prepared.call_site,
                prompt_version=LAB_PROMPT_VERSION,
                session_id=prepared.lab.after_session_id,
            ):
                if chunk.kind == "status" and chunk.status:
                    yield _sse_frame("status", {"status": chunk.status})
                elif chunk.kind == "visual" and chunk.visual is not None:
                    yield _sse_frame("visual", chunk.visual)
                elif chunk.kind == "reset":
                    yield _sse_frame(
                        "reset",
                        {"status": chunk.status or "Refining the explanation…", "reason": chunk.reason or "reset"},
                    )
                elif chunk.kind == "delta" and chunk.output is not None:
                    say = getattr(chunk.output, "say", None)
                    if say:
                        clean = sanitize_lab_paragraphs(say)
                        yield _sse_frame("delta", {"paragraphs": [p.model_dump(mode="json") for p in clean]})
                elif chunk.kind == "final" and chunk.result is not None:
                    final_reply = chunk.result.output
        else:
            run_result = model_port.run_structured(
                agent=agent,
                user_prompt=prepared.user_prompt,
                deps=prepared.prompt_deps,
                call_site=prepared.call_site,
                prompt_version=LAB_PROMPT_VERSION,
                session_id=prepared.lab.after_session_id,
            )
            final_reply = run_result.output
            clean = sanitize_lab_paragraphs(final_reply.say)
            yield _sse_frame("delta", {"paragraphs": [p.model_dump(mode="json") for p in clean]})
    except ModelExecutionError as exc:
        yield _sse_frame(
            "error",
            {
                "error": "model_execution_failed",
                "call_id": exc.call_record.call_id,
                "message": PUBLIC_MODEL_ERROR_MESSAGE,
            },
        )
        return

    if final_reply is None:
        yield _sse_frame(
            "error",
            {
                "error": "model_execution_failed",
                "message": PUBLIC_MODEL_ERROR_MESSAGE,
            },
        )
        return

    final_view = service.finalize_turn(prepared, final_reply)
    yield _sse_frame("final", final_view.model_dump(mode="json"))
