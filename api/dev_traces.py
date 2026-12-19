"""Maintainer observability endpoints for model_calls, retrieval_calls, and per-session traces (§11, §12)."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, Field

from api.dev_telemetry import (
    CallSiteTelemetry,
    DevTracesSummary,
    OverallGatesStatus,
    TelemetryGateCheck,
    TelemetryGateStatus,
    summarize_model_calls,
)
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


__all__ = [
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


_CONFIGURED_SITES = ("tutor", "tutor_deep", "check_grading", "rubric_grading", "item_generation")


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
    """Return recent first-class model_calls and retrieval_calls rows from SQL (§5.4, §10)."""
    db: Database = request.app.state.db
    retrieval: RetrievalService = request.app.state.retrieval
    model_calls = list_model_calls(db, session_id=session_id, call_site=call_site, limit=limit)
    return DevCallsResponse(
        summary=summarize_model_calls(model_calls, expected_primary_by_site=_expected_primary_by_site(request)),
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
        summary=summarize_model_calls(model_calls, expected_primary_by_site=_expected_primary_by_site(request)),
        turns=turns,
        model_calls=model_calls,
        retrieval_calls=retrieval_calls,
        widget_events=widget_events,
        remediation_paths=rem_paths,
        mastery_evidence=evidence,
        timeline=timeline,
    )
