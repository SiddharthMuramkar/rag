"""For the people who look after the site: recent model calls and searches, and what happened in one lesson."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, Field

from api.dev_telemetry import (
    BreakdownTelemetry,
    CallSiteTelemetry,
    DevTracesSummary,
    OverallGatesStatus,
    TelemetryGateCheck,
    TelemetryGateStatus,
    summarize_model_calls,
)
from api.identity import resolve_user_id
from core.domain import ModelCallRecord, RetrievalCallRecord, SessionId, UserId
from persistence.db import Database
from persistence.model_calls import list_model_calls
from persistence.session_trace import LearnerEventKind, list_learner_events
from retrieval.service import RetrievalService

router = APIRouter(prefix="/api/dev", tags=["dev"])

TraceEventKind = LearnerEventKind | Literal["model_call", "retrieval_call"]


__all__ = [
    "BreakdownTelemetry",
    "CallSiteTelemetry",
    "DevCallsResponse",
    "DevSessionTraceResponse",
    "DevTracesSummary",
    "OverallGatesStatus",
    "SessionTraceEvent",
    "TelemetryGateCheck",
    "TelemetryGateStatus",
    "router",
]


class DevCallsResponse(BaseModel):
    """Combined recent model_calls and retrieval_calls logs for /dev/traces inspection."""

    model_config = ConfigDict(extra="forbid")

    summary: DevTracesSummary = Field(default_factory=DevTracesSummary)
    model_calls: list[ModelCallRecord] = Field(default_factory=list)
    retrieval_calls: list[RetrievalCallRecord] = Field(default_factory=list)


class SessionTraceEvent(BaseModel):
    """One line of a lesson's trace."""

    model_config = ConfigDict(extra="forbid")

    timestamp: datetime
    kind: TraceEventKind
    ref_id: str
    summary: str


class DevSessionTraceResponse(BaseModel):
    """Everything that happened in one lesson for one learner, oldest first."""

    model_config = ConfigDict(extra="forbid")

    session_id: SessionId
    user_id: UserId
    timeline: list[SessionTraceEvent] = Field(default_factory=list)


_CONFIGURED_SITES = ("tutor", "tutor_deep")


def _expected_primary_by_site(request: Request) -> dict[str, str]:
    """Extract configured non-offline primary model IDs per call_site for unlogged-fallback detection."""
    cfg = getattr(getattr(request.app.state, "model_port", None), "config", None)
    if cfg is None or not hasattr(cfg, "for_site"):
        return {}
    expected: dict[str, str] = {}
    for site in _CONFIGURED_SITES:
        site_cfg = cfg.for_site(site)
        if getattr(site_cfg, "provider", None) != "offline":
            model_id = getattr(site_cfg, "model_id", None)
            if isinstance(model_id, str) and model_id:
                expected[site] = model_id
    return expected


@router.get("/calls", response_model=DevCallsResponse)
def get_dev_calls(
    request: Request,
    session_id: SessionId | None = None,
    call_site: str | None = None,
    limit: int = 50,
) -> DevCallsResponse:
    """Return recent first-class model_calls and retrieval_calls rows from SQL."""
    db: Database = request.app.state.db
    retrieval: RetrievalService = request.app.state.retrieval
    model_calls = list_model_calls(db, session_id=session_id, call_site=call_site, limit=limit)
    return DevCallsResponse(
        summary=summarize_model_calls(model_calls, expected_primary_by_site=_expected_primary_by_site(request)),
        model_calls=model_calls,
        retrieval_calls=retrieval.recent_calls(limit=limit, session_id=session_id),
    )


def _describe_model_call(call: ModelCallRecord) -> str:
    parts = [
        f"{call.call_site} · {call.provider or 'unknown'}:{call.model_id} ({call.prompt_version})",
        f"effort={call.reasoning_effort or 'default'}",
        f"ttft={call.ttft_ms}ms" if call.ttft_ms is not None else "ttft=n/a",
        f"cached={call.cached_input_tokens}/{call.input_tokens}",
        *(["fallback=yes"] if call.fallback_used else []),
        f"valid_1st={call.first_attempt_valid}",
        "ok" if call.error is None else f"error={call.error}",
    ]
    return " · ".join(parts)


def _describe_search(call: RetrievalCallRecord) -> str:
    return (
        f"concepts={','.join(call.concept_filters)} · hits={len(call.hit_chunk_ids)} · max_diff={call.max_difficulty}"
    )


@router.get("/sessions/{session_id}/trace", response_model=DevSessionTraceResponse)
def get_dev_session_trace(
    session_id: SessionId,
    request: Request,
    user_id: UserId | None = None,
) -> DevSessionTraceResponse:
    """Return every question, model call, search and mastery change of one lesson, oldest first."""
    db: Database = request.app.state.db
    retrieval: RetrievalService = request.app.state.retrieval
    resolved_user = user_id or resolve_user_id(request)
    timeline = [
        SessionTraceEvent(timestamp=event.at, kind=event.kind, ref_id=event.ref_id, summary=event.summary)
        for event in list_learner_events(db, user_id=resolved_user, session_id=session_id)
    ]
    timeline += [
        SessionTraceEvent(
            timestamp=call.created_at, kind="model_call", ref_id=call.call_id, summary=_describe_model_call(call)
        )
        for call in list_model_calls(db, session_id=session_id, limit=100)
    ]
    timeline += [
        SessionTraceEvent(
            timestamp=call.created_at, kind="retrieval_call", ref_id=call.call_id, summary=_describe_search(call)
        )
        for call in retrieval.recent_calls(limit=100, session_id=session_id)
    ]
    timeline.sort(key=lambda event: event.timestamp)
    return DevSessionTraceResponse(session_id=session_id, user_id=resolved_user, timeline=timeline)
