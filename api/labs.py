"""The practice labs' API: what a learner decided about a real company, saving a decision, and asking the tutor."""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict, Field

from api.classroom import ShortErrorsRoute, answer_question, get_tutor_ready
from api.identity import resolve_user_id
from classroom.asking import PreparedAsk
from classroom.models import ClassroomTurn, FinishFirst, LessonLocked
from core.domain import DecisionBrief
from core.lab_milestones import lab_milestone_by_id
from labs.errors import LabLockedError, UnknownCallError, UnknownLabError
from labs.models import DecisionUpdate, LabAskRequest, LabView
from labs.service import LabService
from persistence.lab_repo import LabRepository

router = APIRouter(prefix="/api/labs", tags=["labs"], route_class=ShortErrorsRoute)


class DecisionBriefsResponse(BaseModel):
    """Every decision this learner has made in a practice lab, oldest first. The progress page lists them."""

    model_config = ConfigDict(extra="forbid")

    briefs: list[DecisionBrief] = Field(default_factory=list)


@contextmanager
def _plain_errors() -> Iterator[None]:
    """Turn the labs' refusals into HTTP errors the page can explain. A closed lab answers like a closed lesson."""
    try:
        yield
    except UnknownLabError as exc:
        detail = {"error": "lab_not_found", "message": "There is no practice here."}
        raise HTTPException(status_code=404, detail=detail) from exc
    except UnknownCallError as exc:
        detail = {"error": "invalid_request", "message": "That didn't come through properly. Try again."}
        raise HTTPException(status_code=422, detail=detail) from exc
    except LabLockedError as exc:
        locked = LessonLocked(
            session_id=exc.after_session_id,
            finish_first=FinishFirst(id=exc.after_session_id, title=exc.after_title),
            locked_reason=str(exc),
            message=str(exc),
        )
        raise HTTPException(status_code=403, detail=locked.model_dump(mode="json")) from exc


def _labs(request: Request) -> LabService:
    service: LabService = request.app.state.labs
    return service


@router.get("/briefs", response_model=DecisionBriefsResponse)
def list_decision_briefs(request: Request) -> DecisionBriefsResponse:
    """Every saved decision, from both labs."""
    lab_repo: LabRepository = request.app.state.lab_repo
    return DecisionBriefsResponse(briefs=lab_repo.list_decision_briefs(user_id=resolve_user_id(request)))


# Lab ids are plain text here, so a mistyped link says "no practice here" rather than "bad request".
@router.get("/{lab_id}", response_model=LabView)
def get_lab(lab_id: str, request: Request) -> LabView:
    """Everything saved about this learner in this lab. Reads only: no model, no search, no writes."""
    with _plain_errors():
        view = _labs(request).view(user_id=resolve_user_id(request), lab_id=lab_id)
    get_tutor_ready(request.app)
    return view


@router.put("/{lab_id}/decision", response_model=LabView)
def put_lab_decision(lab_id: str, body: DecisionUpdate, request: Request) -> LabView:
    """Save what the learner decided about one company, which finishes the lab. Safe to repeat."""
    with _plain_errors():
        return _labs(request).decide(user_id=resolve_user_id(request), lab_id=lab_id, update=body)


@router.post("/{lab_id}/ask")
async def post_lab_ask(lab_id: str, body: LabAskRequest, request: Request) -> StreamingResponse:
    """Ask the tutor about a company. Streams the same events as a lesson."""
    service, user_id = _labs(request), resolve_user_id(request)
    lab = lab_milestone_by_id(lab_id)
    stream_session_id = lab.after_session_id if lab is not None else lab_id

    def _prepare() -> PreparedAsk | ClassroomTurn:
        with _plain_errors():
            return service.prepare_ask(user_id=user_id, lab_id=lab_id, request=body)

    return await answer_question(
        service,
        user_id=user_id,
        stream_session_id=stream_session_id,
        client_turn_id=body.client_turn_id,
        prepare=_prepare,
    )
