"""Tracks tutor replies while they are being prepared or written, without loading any AI libraries."""

from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncIterator
from typing import Any

from pydantic import BaseModel

WritingKey = tuple[asyncio.AbstractEventLoop, str, str, str]


def format_sse(name: str, payload: BaseModel) -> str:
    """One Server-Sent Event."""
    return f"event: {name}\ndata: {json.dumps(payload.model_dump(mode='json'), separators=(',', ':'))}\n\n"


class InFlightReply:
    """A reply while it is being written. It keeps going if the page goes away, and a second request can join it."""

    def __init__(self) -> None:
        self._frames: list[str] = []
        self._ended = False
        self._news = asyncio.Event()

    def send(self, event: str, payload: BaseModel) -> None:
        self._frames.append(format_sse(event, payload))
        self._news.set()

    def end(self) -> None:
        self._ended = True
        self._news.set()

    async def read(self) -> AsyncIterator[str]:
        """Every event from the first one on, as it arrives. Any number of readers can do this at once."""
        read = 0
        while True:
            while read < len(self._frames):
                yield self._frames[read]
                read += 1
            if self._ended:
                return
            self._news.clear()
            await self._news.wait()


_WRITING: dict[WritingKey, InFlightReply] = {}
_PREPARING: dict[WritingKey, asyncio.Future[Any]] = {}
_TASKS: set[asyncio.Task[None]] = set()  # asyncio only keeps weak references to running tasks


def find_writing(key: WritingKey) -> InFlightReply | None:
    """The in-flight reply for this exact request on this loop, if one is already streaming."""
    return _WRITING.get(key)


def is_inflight(user_id: str, stream_scope: str, client_turn_id: str) -> bool:
    """Whether the current loop (or any loop if called off-loop) is streaming a reply for this scope and turn."""
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        return any(u == user_id and s == stream_scope and c == client_turn_id for _, u, s, c in list(_WRITING))
    return (loop, user_id, stream_scope, client_turn_id) in _WRITING


def find_preparing(key: WritingKey) -> asyncio.Future[Any] | None:
    """An already-started preparation for this exact request, so simultaneous double taps wait instead of recounting."""
    return _PREPARING.get(key)


def start_preparing(key: WritingKey, future: asyncio.Future[Any]) -> None:
    _PREPARING[key] = future


def finish_preparing(
    key: WritingKey, future: asyncio.Future[Any], *, result: Any = None, error: BaseException | None = None
) -> None:
    _PREPARING.pop(key, None)
    if future.done():
        return
    if error is not None:
        future.set_exception(error)
        future.exception()  # avoid "Future exception was never retrieved" when no duplicate request was waiting
    else:
        future.set_result(result)
