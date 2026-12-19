"""Maintainer observability endpoints for model_calls, retrieval_calls, and per-session traces (§11, §12)."""

from __future__ import annotations

import math
from collections.abc import Sequence
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, Field

from api.identity import resolve_user_id
from core.domain import (
    LessonProgress,
    MasteryEvidence,
    ModelCallRecord,
    RemediationPath,
    RetrievalCallRecord,
    SessionId,
    UserId,
    WidgetEvent,
)
from persistence.db import Database
from persistence.lessons import LessonTurnEntry, get_lesson_progress, list_lesson_turns
from persistence.mastery_repo import MasteryRepository
from persistence.model_calls import list_model_calls
from persistence.remediation import list_remediation_paths
from persistence.widget_events import list_widget_events
from retrieval.service import RetrievalService

router = APIRouter(prefix="/api/dev", tags=["dev"])

TraceEventKind = Literal[
    "lesson_turn",
    "model_call",
    "retrieval_call",
    "widget_event",
    "remediation_path",
    "mastery_evidence",
]


class DevTracesSummary(BaseModel):
    """Aggregate TTFT, prompt-cache hit rate, and fallback health telemetry across model calls (§6.6)."""

    model_config = ConfigDict(extra="forbid")

    total_calls: int = Field(default=0, ge=0)
    error_count: int = Field(default=0, ge=0)
    fallback_count: int = Field(default=0, ge=0)
    fallback_rate: float = Field(default=0.0, ge=0.0, le=1.0)
    avg_ttft_ms: int | None = Field(default=None, ge=0)
    p90_ttft_ms: int | None = Field(default=None, ge=0)
    total_input_tokens: int = Field(default=0, ge=0)
    total_cached_input_tokens: int = Field(default=0, ge=0)
    cache_hit_rate: float = Field(default=0.0, ge=0.0, le=1.0)


def _summarize_model_calls(calls: Sequence[ModelCallRecord]) -> DevTracesSummary:
    total = len(calls)
    error_count = sum(1 for c in calls if c.error is not None)
    fallback_count = sum(1 for c in calls if c.fallback_used)
    ttfts = sorted(c.ttft_ms for c in calls if c.ttft_ms is not None)
    avg_ttft_ms = round(sum(ttfts) / len(ttfts)) if ttfts else None
    p90_ttft_ms = ttfts[min(len(ttfts) - 1, max(0, math.ceil(0.9 * len(ttfts)) - 1))] if ttfts else None
    total_input = sum(c.input_tokens for c in calls)
    total_cached = sum(c.cached_input_tokens for c in calls)
    cache_hit_rate = round(min(1.0, total_cached / total_input), 4) if total_input else 0.0
    fallback_rate = round(fallback_count / total, 4) if total else 0.0
    return DevTracesSummary(
        total_calls=total,
        error_count=error_count,
        fallback_count=fallback_count,
        fallback_rate=fallback_rate,
        avg_ttft_ms=avg_ttft_ms,
        p90_ttft_ms=p90_ttft_ms,
        total_input_tokens=total_input,
        total_cached_input_tokens=total_cached,
        cache_hit_rate=cache_hit_rate,
    )


class DevCallsResponse(BaseModel):
    """Combined recent model_calls and retrieval_calls logs for /dev/traces inspection."""

    model_config = ConfigDict(extra="forbid")

    summary: DevTracesSummary = Field(default_factory=DevTracesSummary)
    model_calls: list[ModelCallRecord] = Field(default_factory=list)
    retrieval_calls: list[RetrievalCallRecord] = Field(default_factory=list)


class SessionTraceEvent(BaseModel):
    """One chronological entry inside a per-session end-to-end maintainer trace (§12)."""

    model_config = ConfigDict(extra="forbid")

    timestamp: datetime
    kind: TraceEventKind
    ref_id: str
    summary: str


class DevSessionTraceResponse(BaseModel):
    """Complete end-to-end trace of one learner Session: turns, retrieval, model calls, widgets, remediation, mastery."""

    model_config = ConfigDict(extra="forbid")

    session_id: SessionId
    user_id: UserId
    progress: LessonProgress | None = None
    summary: DevTracesSummary = Field(default_factory=DevTracesSummary)
    turns: list[LessonTurnEntry] = Field(default_factory=list)
    model_calls: list[ModelCallRecord] = Field(default_factory=list)
    retrieval_calls: list[RetrievalCallRecord] = Field(default_factory=list)
    widget_events: list[WidgetEvent] = Field(default_factory=list)
    remediation_paths: list[RemediationPath] = Field(default_factory=list)
    mastery_evidence: list[MasteryEvidence] = Field(default_factory=list)
    timeline: list[SessionTraceEvent] = Field(default_factory=list)


@router.get("/calls", response_model=DevCallsResponse)
def get_dev_calls(
    request: Request,
    session_id: SessionId | None = None,
    call_site: str | None = None,
    limit: int = 50,
) -> DevCallsResponse:
    """Return recent first-class model_calls and retrieval_calls rows from SQL (§5.4, §10)."""
    db: Database = request.app.state.db
    retrieval: RetrievalService = request.app.state.retrieval
    model_calls = list_model_calls(db, session_id=session_id, call_site=call_site, limit=limit)
    return DevCallsResponse(
        summary=_summarize_model_calls(model_calls),
        model_calls=model_calls,
        retrieval_calls=retrieval.recent_calls(limit=limit, session_id=session_id),
    )


@router.get("/sessions/{session_id}/trace", response_model=DevSessionTraceResponse)
def get_dev_session_trace(
    session_id: SessionId,
    request: Request,
    user_id: UserId | None = None,
) -> DevSessionTraceResponse:
    """Return a chronological per-session trace covering every turn, retrieval, model call, widget, and mastery shift."""
    db: Database = request.app.state.db
    retrieval: RetrievalService = request.app.state.retrieval
    mastery_repo: MasteryRepository = request.app.state.mastery_repo
    resolved_user = user_id or resolve_user_id(request)

    progress = get_lesson_progress(db, user_id=resolved_user, session_id=session_id)
    turns = list_lesson_turns(db, user_id=resolved_user, session_id=session_id)
    model_calls = list_model_calls(db, session_id=session_id, limit=100)
    retrieval_calls = retrieval.recent_calls(limit=100, session_id=session_id)
    widget_events = list_widget_events(db, user_id=resolved_user, session_id=session_id, limit=100)
    rem_paths = list_remediation_paths(db, user_id=resolved_user, session_id=session_id)
    evidence = mastery_repo.list_evidence(user_id=resolved_user, limit=100)

    timeline: list[SessionTraceEvent] = []
    for t in turns:
        timeline.append(
            SessionTraceEvent(
                timestamp=t.created_at,
                kind="lesson_turn",
                ref_id=t.turn_id,
                summary=f"Turn #{t.turn_index} ({t.user_action}) on {t.beat_id} · advance={t.tutor_turn.advance}",
            )
        )
    for mc in model_calls:
        status = "ok" if mc.error is None else f"error={mc.error}"
        provider_label = mc.provider or "unknown"
        parts = [
            f"{mc.call_site} · {provider_label}:{mc.model_id} ({mc.prompt_version})",
            f"effort={mc.reasoning_effort or 'default'}",
            f"ttft={mc.ttft_ms}ms" if mc.ttft_ms is not None else "ttft=n/a",
            f"cached={mc.cached_input_tokens}/{mc.input_tokens}",
        ]
        if mc.fallback_used:
            parts.append("fallback=yes")
        parts.append(f"valid_1st={mc.first_attempt_valid}")
        parts.append(status)
        timeline.append(
            SessionTraceEvent(
                timestamp=mc.created_at,
                kind="model_call",
                ref_id=mc.call_id,
                summary=" · ".join(parts),
            )
        )
    for rc in retrieval_calls:
        timeline.append(
            SessionTraceEvent(
                timestamp=rc.created_at,
                kind="retrieval_call",
                ref_id=rc.call_id,
                summary=f"concepts={','.join(rc.concept_filters)} · hits={len(rc.hit_chunk_ids)} · max_diff={rc.max_difficulty}",
            )
        )
    for ev in widget_events:
        timeline.append(
            SessionTraceEvent(
                timestamp=ev.recorded_at,
                kind="widget_event",
                ref_id=ev.event_id,
                summary=f"{ev.widget}.{ev.control}: {ev.old_value!r} -> {ev.new_value!r}",
            )
        )
    for path in rem_paths:
        timeline.append(
            SessionTraceEvent(
                timestamp=path.created_at,
                kind="remediation_path",
                ref_id=path.path_id,
                summary=f"{path.frontier_concept_id} -> {path.target_concept_id} ({len(path.steps)} steps, reassembled={path.reassembled})",
            )
        )
    for mev in evidence:
        timeline.append(
            SessionTraceEvent(
                timestamp=mev.recorded_at,
                kind="mastery_evidence",
                ref_id=mev.evidence_id,
                summary=f"{mev.concept_id}: {mev.from_level} -> {mev.to_level} ({mev.kind})",
            )
        )
    timeline.sort(key=lambda item: item.timestamp)

    return DevSessionTraceResponse(
        session_id=session_id,
        user_id=resolved_user,
        progress=progress,
        summary=_summarize_model_calls(model_calls),
        turns=turns,
        model_calls=model_calls,
        retrieval_calls=retrieval_calls,
        widget_events=widget_events,
        remediation_paths=rem_paths,
        mastery_evidence=evidence,
        timeline=timeline,
    )
