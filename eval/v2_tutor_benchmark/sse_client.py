"""Streaming SSE client and frame parser for Tier 3 Lesson and Real-World Lab endpoints."""

from __future__ import annotations

import json
import time
from typing import Any

from eval.v2_tutor_benchmark.schemas import (
    LabBranchKind,
    SseEventKind,
    SseFrameRecord,
    StepAction,
    StepKind,
    StreamedTurnRecord,
)

_KNOWN_EVENTS: frozenset[str] = frozenset({"ack", "status", "visual", "delta", "reset", "final", "error"})


def _extract_visual_label(payload: dict[str, Any]) -> str | None:
    mounts = payload.get("mounts")
    if isinstance(mounts, list) and mounts:
        first = mounts[0]
        if isinstance(first, dict) and isinstance(first.get("widget"), str):
            return first["widget"]
    if isinstance(payload.get("macro"), str):
        return payload["macro"]
    if isinstance(payload.get("surface_id"), str):
        return payload["surface_id"]
    envelopes = payload.get("envelopes")
    if isinstance(envelopes, list) and envelopes:
        return f"a2ui_envelopes({len(envelopes)})"
    return "visual_update"


def _add_cited_titles(raw_cited: Any, citations: list[str]) -> None:
    if not isinstance(raw_cited, list):
        return
    for ref in raw_cited:
        if isinstance(ref, dict) and isinstance(ref.get("title"), str):
            title = ref["title"].strip()
            if title and title not in citations:
                citations.append(title)


def _extract_paragraphs_and_citations(final_payload: dict[str, Any]) -> tuple[list[str], list[str]]:
    paragraphs: list[str] = []
    citations: list[str] = []

    raw_say: list[Any] = []
    turns = final_payload.get("turns")
    if isinstance(turns, list) and turns:
        last = turns[-1]
        if isinstance(last, dict):
            tutor_turn = last.get("tutor_turn")
            if isinstance(tutor_turn, dict):
                if isinstance(tutor_turn.get("say"), list):
                    raw_say = tutor_turn["say"]
                _add_cited_titles(tutor_turn.get("cited"), citations)
            elif isinstance(last.get("paragraphs"), list):
                raw_say = last["paragraphs"]
    elif isinstance(final_payload.get("paragraphs"), list):
        raw_say = final_payload["paragraphs"]
    elif isinstance(final_payload.get("say"), list):
        raw_say = final_payload["say"]
    _add_cited_titles(final_payload.get("cited"), citations)

    for item in raw_say:
        if isinstance(item, str) and item.strip():
            paragraphs.append(item.strip())
        elif isinstance(item, dict):
            text = item.get("text")
            if isinstance(text, str) and text.strip():
                paragraphs.append(text.strip())
            _add_cited_titles(item.get("source_refs"), citations)
    return paragraphs, citations


def _parse_frame_payload(raw_data: str) -> dict[str, Any]:
    if not raw_data.strip():
        return {}
    try:
        parsed = json.loads(raw_data)
        return parsed if isinstance(parsed, dict) else {"value": parsed}
    except json.JSONDecodeError:
        return {"raw": raw_data}


def stream_sse_turn(
    client: Any,
    *,
    endpoint: str,
    payload: dict[str, Any],
    step_id: str,
    kind: StepKind = "lesson_turn",
    action: StepAction = "message",
    branch_kind: LabBranchKind | None = None,
    learner_message: str = "",
) -> StreamedTurnRecord:
    """POST to an SSE `/turn/stream` endpoint and record true TTFT, frames, resets, and final output."""
    t0 = time.perf_counter()
    frames: list[SseFrameRecord] = []
    status_messages: list[str] = []
    visual_summaries: list[str] = []
    last_delta_paragraphs: list[str] = []
    final_payload: dict[str, Any] | None = None
    ttft_ms: int | None = None
    first_visual_idx: int | None = None
    first_delta_idx: int | None = None
    reset_count = 0
    error_detail: str | None = None

    def _flush_frame(event_name: str, data_lines: list[str]) -> None:
        nonlocal ttft_ms, first_visual_idx, first_delta_idx, reset_count, final_payload, error_detail
        if not event_name and not data_lines:
            return
        elapsed_ms = max(0, int((time.perf_counter() - t0) * 1000))
        norm_event: SseEventKind = event_name if event_name in _KNOWN_EVENTS else "status"  # type: ignore[assignment]
        parsed = _parse_frame_payload("\n".join(data_lines))
        frame_idx = len(frames)

        status_msg: str | None = None
        reset_reason: str | None = None
        err_code: str | None = None
        err_msg: str | None = None
        visual_label: str | None = None
        para_count = 0

        if norm_event == "status":
            raw_msg = parsed.get("message")
            if isinstance(raw_msg, str) and raw_msg.strip():
                status_msg = raw_msg.strip()
                status_messages.append(status_msg)
        elif norm_event == "visual":
            if first_visual_idx is None:
                first_visual_idx = frame_idx
            visual_label = _extract_visual_label(parsed)
            if visual_label:
                visual_summaries.append(visual_label)
        elif norm_event == "delta":
            if ttft_ms is None:
                ttft_ms = elapsed_ms
            if first_delta_idx is None:
                first_delta_idx = frame_idx
            raw_paras = parsed.get("paragraphs")
            if isinstance(raw_paras, list):
                para_count = len(raw_paras)
                last_delta_paragraphs.clear()
                for item in raw_paras:
                    if isinstance(item, dict) and isinstance(item.get("text"), str):
                        last_delta_paragraphs.append(item["text"].strip())
        elif norm_event == "reset":
            reset_count += 1
            raw_reason = parsed.get("reason")
            reset_reason = str(raw_reason) if raw_reason else "reset"
        elif norm_event == "final":
            if ttft_ms is None:
                ttft_ms = elapsed_ms
            final_payload = parsed
        elif norm_event == "error":
            err_code = str(parsed.get("error") or "sse_error")
            err_msg = str(parsed.get("message") or "")
            error_detail = f"{err_code}: {err_msg}".strip(": ")

        frames.append(
            SseFrameRecord(
                event=norm_event,
                elapsed_ms=elapsed_ms,
                status_message=status_msg,
                reset_reason=reset_reason,
                error_code=err_code,
                error_message=err_msg,
                visual_macro_or_widget=visual_label,
                paragraph_count=para_count,
            )
        )

    with client.stream("POST", endpoint, json=payload) as response:
        http_status = int(response.status_code)
        if http_status != 200:
            body_text = response.read().decode("utf-8", errors="replace")[:300]
            total_ms = max(0, int((time.perf_counter() - t0) * 1000))
            return StreamedTurnRecord(
                step_id=step_id,
                kind=kind,
                action=action,
                branch_kind=branch_kind,
                endpoint=endpoint,
                http_status=http_status,
                learner_message=learner_message,
                total_latency_ms=total_ms,
                error=f"HTTP {http_status}: {body_text}",
            )

        current_event = ""
        data_lines: list[str] = []
        for raw_line in response.iter_lines():
            line = raw_line.decode("utf-8", errors="replace") if isinstance(raw_line, bytes) else raw_line
            if not line:
                _flush_frame(current_event, data_lines)
                current_event = ""
                data_lines = []
            elif line.startswith("event:"):
                current_event = line.split(":", 1)[1].strip()
            elif line.startswith("data:"):
                data_lines.append(line.split(":", 1)[1].lstrip())
        _flush_frame(current_event, data_lines)

    total_latency_ms = max(0, int((time.perf_counter() - t0) * 1000))
    paragraphs, citations = _extract_paragraphs_and_citations(final_payload or {})
    if not paragraphs and last_delta_paragraphs:
        paragraphs = list(last_delta_paragraphs)

    visual_before_delta: bool | None = None
    if first_visual_idx is not None:
        visual_before_delta = True if first_delta_idx is None else (first_visual_idx < first_delta_idx)

    final_data = final_payload or {}
    turns_list = final_data.get("turns")
    last_turn = (
        turns_list[-1] if isinstance(turns_list, list) and turns_list and isinstance(turns_list[-1], dict) else {}
    )
    raw_session = final_data.get("session")
    session_data: dict[str, Any] = raw_session if isinstance(raw_session, dict) else {}

    raw_call_site = final_data.get("call_site") or last_turn.get("call_site")
    call_site = str(raw_call_site) if raw_call_site else None
    raw_effort = final_data.get("reasoning_effort")
    effort: str | None = str(raw_effort) if raw_effort else None
    raw_status = final_data.get("status") or session_data.get("status")
    lab_status = str(raw_status) if raw_status else None
    brief_saved = bool(final_data.get("decision_brief_saved") or final_data.get("saved_brief"))

    return StreamedTurnRecord(
        step_id=step_id,
        kind=kind,
        action=action,
        branch_kind=branch_kind,
        endpoint=endpoint,
        http_status=http_status,
        learner_message=learner_message,
        tutor_paragraphs=paragraphs,
        status_messages=status_messages,
        visual_summaries=visual_summaries,
        cited_titles=citations,
        frames=frames,
        ttft_ms=ttft_ms,
        total_latency_ms=total_latency_ms,
        reset_count=reset_count,
        visual_before_delta=visual_before_delta,
        call_site=call_site,
        reasoning_effort=effort,
        lab_status_after=lab_status,
        decision_brief_saved=brief_saved,
        error=error_detail,
    )
