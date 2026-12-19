"""Typed FastAPI router and service wiring for Real-World Labs & Decision Brief timeline (§8, #102, #104)."""

from __future__ import annotations

from collections.abc import AsyncIterator

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict, Field

from agent.adapters.pydantic_ai_adapter import PydanticAIModelAdapter
from agent.ports import PUBLIC_MODEL_ERROR_MESSAGE, CallSite, ModelExecutionError, ModelPort
from api.identity import resolve_user_id
from core.domain import AnchorCompanySelection, DecisionBrief, LabId, TickerSymbol, UserId
from core.lab_milestones import REAL_WORLD_LAB_MILESTONES
from labs.errors import (
    AnchorRequiredError,
    InvalidLabInputError,
    LabLockedError,
    UnknownLabError,
)
from labs.models import LabListResponse, LabPhase1Inputs, LabWorkspaceView
from labs.offline_model import LabModelPortAdapter
from labs.ports import LabRuntimeDeps
from labs.service import RealWorldLabService
from labs.stream import stream_lab_turn_sse
from persistence.db import Database
from persistence.lab_repo import LabRepository
from persistence.mastery_repo import MasteryRepository
from persistence.misconception_repo import MisconceptionRepository
from persistence.model_calls import record_model_call
from persistence.progression import get_unlock_all, list_completed_session_ids
from retrieval.ports import PUBLIC_RETRIEVAL_ERROR_MESSAGE, RetrievalBackendError, RetrievalPort

router = APIRouter(prefix="/api/labs", tags=["labs"])

_LAB_TITLES: dict[LabId, str] = {m.lab_id: m.title for m in REAL_WORLD_LAB_MILESTONES}


class AnchorSelectRequest(BaseModel):
    """Select or switch the Learner's persistent Anchor Company."""

    model_config = ConfigDict(extra="forbid")

    ticker: str = Field(min_length=1, max_length=16)


class LabSkipRequest(BaseModel):
    """Optional request payload when skipping an optional Real-World Lab to record a neutral baseline."""

    model_config = ConfigDict(extra="forbid")

    ticker: str | None = Field(default=None, max_length=16)


class LabCheckpointRequest(BaseModel):
    """Persist Phase 1 step inputs or reopen Phase 1 from Phase 2 ('Revise Brief')."""

    model_config = ConfigDict(extra="forbid")

    inputs: LabPhase1Inputs | None = None
    reopen_phase1: bool = False


class LabCommitRequest(BaseModel):
    """Lock Phase 1 verdict, 2-3 evidence pills, and falsifier into draft_brief to enter Phase 2."""

    model_config = ConfigDict(extra="forbid")

    inputs: LabPhase1Inputs | None = None


class LabTurnStreamRequest(BaseModel):
    """Submit a Phase 1 optional hint question or Phase 2 defense response over SSE."""

    model_config = ConfigDict(extra="forbid")

    message: str = Field(default="", max_length=4000)


class DecisionBriefsResponse(BaseModel):
    """Chronological Anchor Company Decision Brief timeline for /progress and cross-Class carry-over."""

    model_config = ConfigDict(extra="forbid")

    anchor_company: AnchorCompanySelection | None = None
    briefs: list[DecisionBrief] = Field(default_factory=list)
    lab_titles: dict[LabId, str] = Field(default_factory=dict)


class _DbLabProgressionAdapter:
    """Thin DB-backed progression port for RealWorldLabService unlock checks."""

    def __init__(self, db: Database) -> None:
        self._db = db

    def is_unlock_all(self, user_id: UserId) -> bool:
        return get_unlock_all(self._db, user_id=user_id)

    def completed_session_ids(self, user_id: UserId) -> set[str]:
        return list_completed_session_ids(self._db, user_id=user_id)


def build_lab_service(
    *,
    db: Database,
    retrieval: RetrievalPort,
    model_port: ModelPort,
    lab_repo: LabRepository,
    misconception_repo: MisconceptionRepository,
    mastery_repo: MasteryRepository,
) -> RealWorldLabService:
    """Assemble RealWorldLabService wired to protocol ports and offline-safe Lab model adapter."""

    def _is_offline_site(site: CallSite) -> bool:
        if isinstance(model_port, PydanticAIModelAdapter):
            return model_port.config.for_site(site).provider == "offline"
        return False

    lab_model = LabModelPortAdapter(
        delegate=model_port,
        is_offline_site=_is_offline_site,
        on_call_record=lambda rec: record_model_call(db, rec),
    )
    return RealWorldLabService(
        deps=LabRuntimeDeps(model=lab_model, retrieval=retrieval, repository=lab_repo),
        misconceptions=misconception_repo,
        mastery=mastery_repo,
        progression=_DbLabProgressionAdapter(db),
    )


def _http_error_for_lab(exc: Exception) -> HTTPException:
    if isinstance(exc, UnknownLabError):
        return HTTPException(status_code=404, detail={"error": "unknown_lab", "message": str(exc)})
    if isinstance(exc, LabLockedError):
        return HTTPException(
            status_code=403,
            detail={
                "error": "session_locked",
                "lab_id": exc.lab_id,
                "locked_reason": exc.locked_reason,
                "message": exc.locked_reason,
            },
        )
    if isinstance(exc, AnchorRequiredError):
        return HTTPException(status_code=400, detail={"error": "anchor_required", "message": str(exc)})
    if isinstance(exc, InvalidLabInputError):
        return HTTPException(status_code=400, detail={"error": "invalid_lab_input", "message": str(exc)})
    if isinstance(exc, RetrievalBackendError):
        return HTTPException(
            status_code=503,
            detail={"error": "retrieval_unavailable", "message": PUBLIC_RETRIEVAL_ERROR_MESSAGE},
        )
    if isinstance(exc, ModelExecutionError):
        return HTTPException(
            status_code=502,
            detail={
                "error": "model_execution_failed",
                "call_id": exc.call_record.call_id,
                "message": PUBLIC_MODEL_ERROR_MESSAGE,
            },
        )
    raise exc


def _service(request: Request) -> RealWorldLabService:
    return request.app.state.lab_service


@router.get("", response_model=LabListResponse)
def get_labs_overview(request: Request) -> LabListResponse:
    """Return active Anchor Company, Core-8 starter/all-8 cards, and client-safe Lab catalog."""
    return _service(request).list_labs(user_id=resolve_user_id(request))


@router.post("/anchor", response_model=AnchorCompanySelection)
def post_select_anchor_company(body: AnchorSelectRequest, request: Request) -> AnchorCompanySelection:
    """Select or switch the Learner's persistent Anchor Company (neutral baseline on switch)."""
    try:
        return _service(request).select_anchor(user_id=resolve_user_id(request), ticker=body.ticker)
    except (InvalidLabInputError, UnknownLabError) as exc:
        raise _http_error_for_lab(exc) from exc


@router.get("/briefs", response_model=DecisionBriefsResponse)
def list_decision_briefs(
    request: Request,
    ticker: TickerSymbol | None = None,
) -> DecisionBriefsResponse:
    """Return the Learner's Anchor Company selection and saved Decision Briefs in chronological order."""
    lab_repo: LabRepository = request.app.state.lab_repo
    user_id = resolve_user_id(request)
    anchor_company = lab_repo.get_anchor_company(user_id)
    briefs = lab_repo.list_decision_briefs(user_id=user_id, ticker=ticker)
    return DecisionBriefsResponse(
        anchor_company=anchor_company,
        briefs=briefs,
        lab_titles=dict(_LAB_TITLES),
    )


@router.post("/{lab_id}/skip", response_model=DecisionBrief)
def post_skip_optional_lab(lab_id: LabId, body: LabSkipRequest, request: Request) -> DecisionBrief:
    """Record a neutral baseline_snapshot when skipping an optional Real-World Lab."""
    try:
        return _service(request).skip_lab(
            user_id=resolve_user_id(request),
            lab_id=lab_id,
            ticker=body.ticker,
        )
    except (UnknownLabError, LabLockedError, AnchorRequiredError, InvalidLabInputError) as exc:
        raise _http_error_for_lab(exc) from exc


@router.post("/{lab_id}/start", response_model=LabWorkspaceView)
def post_start_lab(lab_id: LabId, request: Request) -> LabWorkspaceView:
    """Start or resume a Real-World Lab workspace for the active Anchor Company."""
    try:
        return _service(request).start_lab(user_id=resolve_user_id(request), lab_id=lab_id)
    except (UnknownLabError, LabLockedError, AnchorRequiredError, InvalidLabInputError) as exc:
        raise _http_error_for_lab(exc) from exc


@router.post("/{lab_id}/checkpoint", response_model=LabWorkspaceView)
def post_checkpoint_lab(lab_id: LabId, body: LabCheckpointRequest, request: Request) -> LabWorkspaceView:
    """Save Phase 1 step inputs or reopen Phase 1 from Phase 2 ('Revise Brief')."""
    try:
        return _service(request).checkpoint_lab(
            user_id=resolve_user_id(request),
            lab_id=lab_id,
            inputs=body.inputs,
            reopen_phase1=body.reopen_phase1,
        )
    except (UnknownLabError, LabLockedError, AnchorRequiredError, InvalidLabInputError) as exc:
        raise _http_error_for_lab(exc) from exc


@router.post("/{lab_id}/commit", response_model=LabWorkspaceView)
def post_commit_lab(lab_id: LabId, body: LabCommitRequest, request: Request) -> LabWorkspaceView:
    """Lock Phase 1 verdict, 2-3 evidence pills, and falsifier into draft_brief and enter Phase 2."""
    try:
        return _service(request).commit_lab(
            user_id=resolve_user_id(request),
            lab_id=lab_id,
            inputs=body.inputs,
        )
    except (UnknownLabError, LabLockedError, AnchorRequiredError, InvalidLabInputError) as exc:
        raise _http_error_for_lab(exc) from exc


@router.post("/{lab_id}/turn/stream")
async def post_lab_turn_stream(
    lab_id: LabId,
    body: LabTurnStreamRequest,
    request: Request,
) -> StreamingResponse:
    """Stream one Phase 1 hint or Phase 2 defense turn over the 7-frame SSE contract."""
    service = _service(request)
    user_id = resolve_user_id(request)
    try:
        gen = stream_lab_turn_sse(service, user_id=user_id, lab_id=lab_id, message=body.message)
        first_frame = await anext(gen)
    except (
        UnknownLabError,
        LabLockedError,
        AnchorRequiredError,
        InvalidLabInputError,
        RetrievalBackendError,
        ModelExecutionError,
    ) as exc:
        raise _http_error_for_lab(exc) from exc

    async def _body() -> AsyncIterator[str]:
        yield first_frame
        async for frame in gen:
            yield frame

    return StreamingResponse(
        _body(),
        media_type="text/event-stream",
        headers={"cache-control": "no-cache", "x-accel-buffering": "no"},
    )
