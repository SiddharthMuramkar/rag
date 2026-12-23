"""The lesson page's API: open a lesson, save progress, ask the tutor, finish."""

from __future__ import annotations

import asyncio
import logging
import threading
from collections.abc import Callable, Coroutine, Iterator
from contextlib import contextmanager
from importlib import import_module
from typing import TYPE_CHECKING, Any

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.exceptions import RequestValidationError
from fastapi.responses import StreamingResponse
from fastapi.routing import APIRoute

from api.identity import resolve_user_id
from classroom import inflight
from classroom.asking import PreparedAsk
from classroom.errors import LessonLockedError, NotAtTheEndError, UnknownLessonError
from classroom.library import load_readable_lessons
from classroom.models import AskRequest, ClassroomTurn, ClassroomView, LessonLocked, ProgressUpdate
from classroom.service import ClassroomService
from core.lessons import LessonLibrary

if TYPE_CHECKING:
    from classroom.stream import TutorDesk  # importing it for real would load the AI libraries

_LOGGER = logging.getLogger(__name__)


class ShortErrorsRoute(APIRoute):
    """Answers a malformed request with a short 422. The default echoes the request back, which itself fails
    when the request holds something JSON can't carry, such as NaN or half a character."""

    def get_route_handler(self) -> Callable[[Request], Coroutine[Any, Any, Response]]:
        handle = super().get_route_handler()

        async def answer(request: Request) -> Response:
            try:
                return await handle(request)
            except RequestValidationError as exc:
                problems = [error["type"] for error in exc.errors()]
                _LOGGER.info("CLASSROOM_BAD_REQUEST: %s %s", request.method, problems[:5])
                detail = {"error": "invalid_request", "message": "That didn't come through properly. Try again."}
                raise HTTPException(status_code=422, detail=detail) from exc

        return answer


router = APIRouter(prefix="/api/classroom", tags=["classroom"], route_class=ShortErrorsRoute)


@contextmanager
def _plain_errors() -> Iterator[None]:
    """Turn the classroom's refusals into HTTP errors the page can explain."""
    try:
        yield
    except UnknownLessonError as exc:
        detail = {"error": "lesson_not_found", "message": "There is no lesson here."}
        raise HTTPException(status_code=404, detail=detail) from exc
    except LessonLockedError as exc:
        locked = LessonLocked(
            session_id=exc.session_id,
            finish_first=exc.finish_first,
            locked_reason=exc.locked_reason,
            message=exc.locked_reason,
        )
        raise HTTPException(status_code=403, detail=locked.model_dump(mode="json")) from exc
    except NotAtTheEndError as exc:
        raise HTTPException(status_code=409, detail={"error": "not_at_the_end", "message": str(exc)}) from exc


def get_tutor_ready(app: FastAPI) -> None:
    """Someone opened a lesson, so a question may follow. The AI libraries take seconds to load and nothing else
    here needs them, so load them now, once, without holding anyone up."""

    def load() -> None:
        try:
            from classroom.stream import load_model

            load_model(app.state.classroom.model_port)
        except Exception:  # whatever is wrong, the first question will meet it too and answer for it
            _LOGGER.exception("CLASSROOM_TUTOR_NOT_READY")

    if not getattr(app.state, "tutor_is_loading", False):
        app.state.tutor_is_loading = True
        threading.Thread(target=load, name="load-tutor", daemon=True).start()


def _classroom(request: Request) -> ClassroomService:
    service: ClassroomService = request.app.state.classroom
    return service


# Lesson ids are plain text here, so a mistyped link says "no lesson here" rather than "bad request".
@router.get("/{session_id}", response_model=ClassroomView)
def get_classroom(session_id: str, request: Request) -> ClassroomView:
    """Everything saved about this learner in this lesson. Reads only: no model, no search, no writes."""
    with _plain_errors():
        view = _classroom(request).view(user_id=resolve_user_id(request), session_id=session_id)
    get_tutor_ready(request.app)
    return view


@router.put("/{session_id}/progress", response_model=ClassroomView)
def put_classroom_progress(session_id: str, body: ProgressUpdate, request: Request) -> ClassroomView:
    """Save the furthest step, the answers picked and the picture positions. Safe to repeat."""
    with _plain_errors():
        return _classroom(request).save_progress(user_id=resolve_user_id(request), session_id=session_id, update=body)


@router.post("/{session_id}/finish", response_model=ClassroomView)
def post_classroom_finish(session_id: str, request: Request) -> ClassroomView:
    """Mark the lesson finished and open the next one. Needs step 3 to have been reached. Safe to repeat."""
    with _plain_errors():
        return _classroom(request).finish(user_id=resolve_user_id(request), session_id=session_id)


_SSE_HEADERS = {"cache-control": "no-cache", "x-accel-buffering": "no"}


@router.post("/{session_id}/ask")
async def post_classroom_ask(session_id: str, body: AskRequest, request: Request) -> StreamingResponse:
    """Ask the tutor. Streams `ack`, `status`, `delta`, then `final` or `error`."""
    service, user_id = _classroom(request), resolve_user_id(request)

    def _prepare() -> PreparedAsk | ClassroomTurn:
        # Checked before the stream starts, so a locked or missing lesson is still a normal HTTP error.
        with _plain_errors():
            return service.prepare_ask(user_id=user_id, session_id=session_id, request=body)

    return await answer_question(
        service,
        user_id=user_id,
        stream_session_id=session_id,
        client_turn_id=body.client_turn_id,
        prepare=_prepare,
    )


async def answer_question(
    desk: TutorDesk,
    *,
    user_id: str,
    stream_session_id: str,
    client_turn_id: str,
    prepare: Callable[[], PreparedAsk | ClassroomTurn],
) -> StreamingResponse:
    """Prepare and stream one reply, joining an in-flight turn without preparing or counting it twice."""
    loop = asyncio.get_running_loop()
    key = (loop, user_id, stream_session_id, client_turn_id)
    if (active := inflight.find_writing(key)) is not None:
        return StreamingResponse(active.read(), media_type="text/event-stream", headers=_SSE_HEADERS)
    if (pending := inflight.find_preparing(key)) is not None:
        asked = await asyncio.shield(pending)
        if (active := inflight.find_writing(key)) is not None:
            return StreamingResponse(active.read(), media_type="text/event-stream", headers=_SSE_HEADERS)
        return await stream_answer(desk, asked, client_turn_id)

    future: asyncio.Future[PreparedAsk | ClassroomTurn] = loop.create_future()
    inflight.start_preparing(key, future)
    try:
        asked = await run_in_threadpool(prepare)
        if isinstance(asked, PreparedAsk):
            await run_in_threadpool(import_module, "classroom.stream")  # slow the first time, so off the event loop
            from classroom.stream import start_reply

            reply = start_reply(desk, asked)
            inflight.finish_preparing(key, future, result=asked)
            return StreamingResponse(reply.read(), media_type="text/event-stream", headers=_SSE_HEADERS)
        inflight.finish_preparing(key, future, result=asked)
    except BaseException as exc:
        inflight.finish_preparing(key, future, error=exc)
        raise
    return await stream_answer(desk, asked, client_turn_id)


async def stream_answer(desk: TutorDesk, asked: PreparedAsk | ClassroomTurn, client_turn_id: str) -> StreamingResponse:
    """The reply to a question as a stream of events. One that already has its answer is played back."""
    await run_in_threadpool(import_module, "classroom.stream")  # slow the first time, so off the event loop
    from classroom.stream import replay_turn, stream_reply

    events = replay_turn(asked, client_turn_id) if isinstance(asked, ClassroomTurn) else stream_reply(desk, asked)
    return StreamingResponse(events, media_type="text/event-stream", headers=_SSE_HEADERS)


def attach_classroom(app: FastAPI, *, lessons: LessonLibrary | None = None) -> ClassroomService:
    """Add the classroom to an app whose database, catalog, search and tutor are already on `app.state`."""
    app.state.classroom = ClassroomService(
        db=app.state.db,
        catalog=app.state.catalog,
        lessons=load_readable_lessons() if lessons is None else lessons,
        retrieval=app.state.retrieval,
        model_port=app.state.model_port,
        mastery_repo=app.state.mastery_repo,
    )
    app.include_router(router, dependencies=[Depends(resolve_user_id)])
    return app.state.classroom
