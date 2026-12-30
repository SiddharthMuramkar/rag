"""The real classroom, in this process, on a throwaway database. It's asked the way the lesson page asks it."""

from __future__ import annotations

import asyncio
import hmac
import json
import os
import secrets
import time
from collections.abc import AsyncIterator, Callable, MutableMapping
from dataclasses import dataclass
from importlib import import_module
from pathlib import Path
from typing import Any

from fastapi import FastAPI

from api.app import create_app
from classroom.models import ClassroomTurn
from classroom.progress import Settings, right_choice
from core.domain.scene_cards import Scene
from core.lessons import LessonLibrary
from core.progression import ordered_catalog_sessions
from eval.tutor_exam.questions import Conversation, Turn
from eval.tutor_exam.record import listen_for
from persistence.progression import record_session_completion, set_unlock_all
from persistence.seed import ensure_user

SIGNING_VARIABLE = "RAGBOT_BFF_HMAC_SECRET"


@dataclass(frozen=True)
class Heard:
    """What came back for one question, as the page would see it, and when."""

    turn: ClassroomTurn | None
    trouble: str | None
    first_words_s: float | None
    finished_s: float


class RoomTrouble(RuntimeError):
    """The app refused something the lesson page does every day, so the exam can't go on."""


class Room:
    """One app, and any number of learners who have each finished every lesson before theirs."""

    def __init__(self, app: FastAPI, key: str) -> None:
        self.app = app
        self._key = key
        self._order = [session.session_id for session in ordered_catalog_sessions(app.state.catalog)]

    @classmethod
    def open(cls, database: Path) -> Room:
        """Start the app on a database file of its own. Whatever DATABASE_URL says, it isn't read."""
        key = secrets.token_hex(16)
        os.environ[SIGNING_VARIABLE] = key  # stands in for the website, which signs every request with a shared key
        return cls(create_app(f"sqlite:///{database}"), key)

    @property
    def lessons(self) -> LessonLibrary:
        library: LessonLibrary = self.app.state.lessons
        return library

    def scene(self, one: Conversation) -> Scene:
        """The picture in front of this learner."""
        return self.lessons.step(one.session_id, one.step).scene

    def lesson_title(self, one: Conversation) -> str:
        """What the lesson is called on the page."""
        name: str = self.app.state.catalog.get_session(one.session_id).name
        return name

    def listen(self, wrap: Callable[[Any], Any]) -> None:
        """Put a recorder, or a stand-in, between the classroom and its model."""
        self.app.state.classroom.model_port = wrap(self.app.state.classroom.model_port)

    async def warm_up(self) -> None:
        """Load what the website has long loaded when a question comes: the AI libraries and the lecture index."""
        stream = await asyncio.to_thread(import_module, "classroom.stream")
        await asyncio.to_thread(stream.load_model, self.app.state.classroom.model_port)
        fallback = getattr(self.app.state.retrieval, "local", None)
        if callable(fallback):
            await asyncio.to_thread(fallback)
        await asyncio.to_thread(self.app.state.retrieval.count_chunks)

    async def sit_down(self, one: Conversation) -> None:
        """Put a learner at their step: earlier lessons finished, answers given, controls where they left them."""
        await asyncio.to_thread(self._finish_everything_before, one)
        path = f"/api/classroom/{one.session_id}"
        await self._expect_ok("GET", path, one.id)
        lesson = self.lessons.get(one.session_id)
        answers = {str(step.step): right_choice(step) for step in lesson.steps[: one.step - 1]}
        picked = one.picked_choice(lesson.steps[one.step - 1])
        if picked is not None:
            answers[str(one.step)] = picked
        await self._save(one, dict(one.controls), answers)

    async def leave_controls_at(self, one: Conversation, settings: Settings) -> None:
        """Save the picture after the tutor moved it, as the page does."""
        await self._save(one, settings, {})

    async def _save(self, one: Conversation, settings: dict[str, Any], answers: dict[str, int]) -> None:
        body = {"step": one.step, "answers": answers, "positions": {str(one.step): settings}}
        await self._expect_ok("PUT", f"/api/classroom/{one.session_id}/progress", one.id, body)

    def _finish_everything_before(self, one: Conversation) -> None:
        db = self.app.state.db
        ensure_user(db, _learner(one.id))
        set_unlock_all(db, user_id=_learner(one.id), unlock_all=True)  # practice labs between courses aren't asked for
        with db.transaction() as conn:
            for session_id in self._order[: self._order.index(one.session_id)]:
                record_session_completion(
                    db,
                    user_id=_learner(one.id),
                    session_id=session_id,
                    completion_kind="lesson_completed",
                    conn=conn,
                )

    async def ask(
        self,
        one: Conversation,
        number: int,
        turn: Turn,
        settings: Settings,
        *,
        active_breakdown_turn_id: str | None = None,
    ) -> Heard:
        """Send one question and read the reply as it streams. The clock starts when the question leaves."""
        listen_for(one.id, number)
        body: dict[str, Any] = {
            "step": one.step,
            "kind": turn.press or "ask",
            "message": turn.says,
            "positions": settings,
            "client_turn_id": f"{one.id}.{number}",
        }
        if active_breakdown_turn_id is not None:
            body["active_breakdown_turn_id"] = active_breakdown_turn_id
        if turn.breakdown_positions:
            body["breakdown_positions"] = turn.breakdown_positions
        first: float | None = None
        heard: Heard | None = None
        async for at, event, data in self._events(f"/api/classroom/{one.session_id}/ask", one.id, body):
            if event == "delta" and first is None and any(data["say"]):
                first = at
            elif event == "final":
                heard = Heard(ClassroomTurn.model_validate(data["turn"]), None, at if first is None else first, at)
            elif event == "error":
                heard = Heard(None, str(data["code"]), None, at)
        if heard is None:
            raise RoomTrouble(f"“{one.id}”: the reply stopped without an ending.")
        return heard

    async def _events(
        self, path: str, who: str, body: dict[str, Any]
    ) -> AsyncIterator[tuple[float, str, dict[str, Any]]]:
        waiting = ""
        async for at, status, piece in self._send("POST", path, who, body):
            if status != 200:
                raise RoomTrouble(f"“{who}”: the classroom answered {status} to a question.")
            waiting += piece.decode("utf-8")
            while "\n\n" in waiting:
                block, waiting = waiting.split("\n\n", 1)
                name, data = block.split("\n", 1)
                yield at, name.removeprefix("event: "), json.loads(data.removeprefix("data: "))

    async def _expect_ok(self, method: str, path: str, who: str, body: dict[str, Any] | None = None) -> None:
        async for _, status, _ in self._send(method, path, who, body):
            if status != 200:
                raise RoomTrouble(f"“{who}”: the classroom answered {status} to {method} {path}.")

    async def _send(
        self, method: str, path: str, who: str, body: dict[str, Any] | None
    ) -> AsyncIterator[tuple[float, int, bytes]]:
        """Call the app the way a web server would, handing on each piece of the answer the moment it exists."""
        learner = _learner(who)
        signature = hmac.digest(self._key.encode(), learner.encode(), "sha256").hex()
        headers = {"content-type": "application/json", "x-learner-id": learner, "x-learner-sig": signature}
        scope = {
            "type": "http",
            "asgi": {"version": "3.0"},
            "http_version": "1.1",
            "method": method,
            "scheme": "http",
            "path": path,
            "raw_path": path.encode(),
            "root_path": "",
            "query_string": b"",
            "headers": [(name.encode(), value.encode()) for name, value in headers.items()],
            "client": ("127.0.0.1", 0),
            "server": ("127.0.0.1", 80),
        }
        arrived: asyncio.Queue[tuple[float, MutableMapping[str, Any]] | None] = asyncio.Queue()
        request = [{"type": "http.request", "body": json.dumps(body).encode() if body is not None else b""}]

        async def receive() -> dict[str, Any]:
            if request:
                return request.pop()
            await asyncio.Event().wait()  # the page stays open until the answer is complete
            raise AssertionError

        async def send(message: MutableMapping[str, Any]) -> None:
            arrived.put_nowait((time.perf_counter(), message))

        started, status = time.perf_counter(), 0
        running = asyncio.create_task(self.app(scope, receive, send))
        running.add_done_callback(lambda _: arrived.put_nowait(None))
        try:
            while (item := await arrived.get()) is not None:
                at, message = item
                if message["type"] == "http.response.start":
                    status = message["status"]
                elif message["type"] == "http.response.body":
                    yield at - started, status, message.get("body", b"")
            await running  # raises whatever the app raised
        finally:
            running.cancel()


def _learner(conversation_id: str) -> str:
    return f"exam.{conversation_id}"
