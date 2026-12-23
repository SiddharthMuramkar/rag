"""Small lessons, a clock to move by hand, a fake tutor model and a ready app for the classroom tests."""

from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncIterator, Callable, Iterable
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from functools import cache
from typing import Any
from uuid import uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic_ai.messages import ModelMessage, ModelResponse, TextPart
from pydantic_ai.models.function import AgentInfo, FunctionModel

from agent.adapters import pydantic_ai_adapter
from api.app import create_app
from classroom.service import ClassroomService
from core.domain.retrieval import Chunk, Hit
from core.domain.steps import StepLesson
from core.lessons import LessonLibrary

FIRST = "session.1_00_preview"  # no short test
SECOND = "session.1_01_financial_statements_overview"  # no short test
THIRD = "session.1_02_income_statements"  # has a short test
FOURTH = "session.1_02a_income_statements_illustrations"
RIGHT = {"1": 1, "2": 2, "3": 0}
SIMPLER = {n: f"Simpler words for step {n}. A friend lends you $50 and wants it back." for n in (1, 2, 3)}

_LOAN = {
    "title": "Where the money came from",
    "controls": [
        {"type": "slider", "id": "loan", "label": "Loan from the bank", "min": 0, "max": 90000, "step": 10000,
         "start": 30000, "fmt": "$"},
        {"type": "switch", "id": "broken", "label": "A scanner breaks"},
    ],
    "values": [{"id": "yours", "formula": "100000-loan-15000*broken"}],
    "view": {"kind": "bars", "items": [{"label": "The bank's", "value": "loan"}, {"label": "Yours", "value": "yours"}]},
    "say": [
        {"when": "broken", "text": "The scanner broke. **{yours|$}** is left for you."},
        {"text": "**{yours|$}** of it is really yours."},
    ],
    "task": {"text": "Slide the loan up to $60,000.", "done": "loan>=60000"},
}  # fmt: skip
_WHEN = {
    "title": "When does it count?",
    "controls": [
        {"type": "pick", "id": "rule", "label": "Count it when", "start": "paid",
         "options": [{"value": "paid", "label": "They pay"}, {"value": "done", "label": "The work is done"}]},
    ],
    "view": {"kind": "bars", "items": [{"label": "Counted", "value": "10000"}, {"label": "Not yet", "value": "20000"}]},
    "say": [{"when": 'rule=="done"', "text": "All **$30,000** counts."}, {"text": "Only **$10,000** counts."}],
}  # fmt: skip
_STILL = {
    "title": "Three reports",
    "view": {"kind": "bars", "items": [{"label": "Profit", "value": "18000"}, {"label": "Cash", "value": "83000"}]},
    "say": [{"text": "Profit and cash are different numbers."}],
}


def make_lesson(session_id: str, **changes: Any) -> StepLesson:
    """A complete little lesson. `changes` may replace titles, goals or concepts: {"titles": [...], ...}."""
    titles = changes.get(
        "titles", ["What you own and what you owe", "Counting work nobody has paid for", "Two answers"]
    )
    goals = changes.get(
        "goals",
        [
            "You can tell what a business has apart from what belongs to its owner.",
            "You can say when a sale counts.",
            "You can explain why profit and cash differ.",
        ],
    )
    concepts = changes.get(
        "concepts",
        [
            ["concept.accounting_identity", "concept.debt_vs_equity"],
            ["concept.accrual_vs_cash"],
            ["concept.three_statement_links"],
        ],
    )
    steps = [
        {
            "step": n,
            "title": titles[n - 1],
            "concept_ids": concepts[n - 1],
            "opening": [f"You opened a clinic. This is part {n}.", "Is all of that yours? Part of it has to go back."],
            "simpler": SIMPLER[n],
            "scene": scene,
            "question": {
                "prompt": f"Question {n}?",
                "choices": [
                    {
                        "text": f"Choice {i} of step {n}",
                        "reply": f"Reply {i} of step {n}.",
                        "correct": i == RIGHT[str(n)],
                    }
                    for i in range(3)
                ],
            },
            "goal": goals[n - 1],
        }
        for n, scene in ((1, _LOAN), (2, _WHEN), (3, _STILL))
    ]
    return StepLesson.model_validate({"session_id": session_id, "steps": steps})


def make_library(*session_ids: str, **special: StepLesson) -> LessonLibrary:
    """Little lessons for these sessions."""
    lessons = {sid: make_lesson(sid) for sid in session_ids}
    lessons.update({lesson.session_id: lesson for lesson in special.values()})
    return LessonLibrary(lessons)


class Clock:
    """Time that moves only when a test says so."""

    def __init__(self) -> None:
        self.now = datetime(2026, 12, 1, 9, 0, tzinfo=UTC)

    def __call__(self) -> datetime:
        return self.now

    def forward(self, **amount: float) -> None:
        self.now += timedelta(**amount)


@dataclass
class FakeSearch:
    """A lecture search that returns what it is given, or fails. Remembers every query."""

    texts: list[str] = field(default_factory=list)
    error: Exception | None = None
    queries: list[Any] = field(default_factory=list)

    def search(self, query: Any) -> list[Hit]:
        self.queries.append(query)
        if self.error is not None:
            raise self.error
        return [
            Hit(
                chunk=Chunk(
                    chunk_id=f"chunk.t1_lec_{i:02d}",
                    source_id="src.t1.lec.demo",
                    source_kind="lecture",
                    track_id="track.1_accounting",
                    module_id="module.1_accounting",
                    concept_ids=["concept.income_statement"],
                    locator="Session 2: The Income Statement · ~01:00-01:40 · https://youtu.be/Q8wKr1QDSwg?t=60",
                    difficulty=1,
                    text=text,
                    text_for_embedding=text,
                ),
                score=0.9,
                stage="rerank",
            )
            for i, text in enumerate(self.texts)
        ]


@dataclass
class Room:
    """One learner in front of the lesson page."""

    app: FastAPI
    client: TestClient
    clock: Clock
    search: FakeSearch
    learner: str = field(default_factory=lambda: f"learner.{uuid4().hex[:12]}")

    @property
    def headers(self) -> dict[str, str]:
        return {"x-learner-id": self.learner}

    @property
    def service(self) -> ClassroomService:
        return self.app.state.classroom

    def get(self, sid: str = FIRST) -> Any:
        return self.client.get(f"/api/classroom/{sid}", headers=self.headers)

    def put(self, sid: str = FIRST, **body: Any) -> Any:
        return self.client.put(f"/api/classroom/{sid}/progress", headers=self.headers, json=body)

    def finish(self, sid: str = FIRST) -> Any:
        return self.client.post(f"/api/classroom/{sid}/finish", headers=self.headers)

    def ask(self, sid: str = FIRST, **body: Any) -> list[tuple[str, dict[str, Any]]]:
        request = {"step": 1, "kind": "ask", "client_turn_id": "turn-1", **body}
        response = self.client.post(f"/api/classroom/{sid}/ask", headers=self.headers, json=request)
        assert response.status_code == 200, response.text
        return parse_sse(response.text)

    def walk_through(self, *session_ids: str) -> None:
        """Answer everything right and finish these lessons, a day apart."""
        for sid in session_ids:
            assert self.put(sid, step=3, answers=RIGHT, positions={}).status_code == 200
            assert self.finish(sid).status_code == 200
            self.clock.forward(days=1)

    def rows(self, table: str, columns: str = "*") -> list[dict[str, Any]]:
        """This learner's rows in one table."""
        with self.app.state.db.transaction() as conn:
            return conn.fetch_all(f"SELECT {columns} FROM {table} WHERE user_id = ? ORDER BY 1, 2", (self.learner,))


@cache
def _app(dsn: str) -> FastAPI:
    """One app for all these tests. FastAPI keeps every app that was ever built in memory, so building one per
    test would add up to more than a gigabyte."""
    return create_app(dsn, retrieval_service=FakeSearch())  # type: ignore[arg-type]


def open_room(*, lessons: LessonLibrary | None = None, search: FakeSearch | None = None, dsn: str = ":memory:") -> Room:
    """A new learner in a classroom with fixture lessons, a quiet search and a stopped clock."""
    search, clock, app = search or FakeSearch(), Clock(), _app(dsn)
    app.state.classroom = ClassroomService(
        db=app.state.db,
        catalog=app.state.catalog,
        lessons=lessons if lessons is not None else make_library(FIRST, SECOND, THIRD, FOURTH),
        retrieval=search,  # type: ignore[arg-type]
        model_port=app.state.model_port,
        mastery_repo=app.state.mastery_repo,
        clock=clock,
    )
    return Room(app=app, client=TestClient(app), clock=clock, search=search)


def parse_sse(body: str) -> list[tuple[str, dict[str, Any]]]:
    """Split a finished stream into (event, data) pairs."""
    frames = []
    for block in filter(str.strip, body.split("\n\n")):
        event, data = block.strip().split("\n", 1)
        frames.append((event.removeprefix("event: "), json.loads(data.removeprefix("data: "))))
    return frames


def reply_json(*say: str, **rest: Any) -> str:
    """A tutor reply the way a model writes it."""
    body: dict[str, Any] = {"say": list(say), "moves": [], "picture": None, "next_questions": [], "cited_chunk_ids": []}
    return json.dumps({**body, **rest})


def fake_model(
    monkeypatch: pytest.MonkeyPatch,
    *texts: str,
    error: Exception | None = None,
    before: Callable[[], Any] | None = None,
    pieces: int = 6,
) -> list[list[ModelMessage]]:
    """Put these replies in the model's mouth, one per request, a few characters at a time.

    Everything else is real: the adapter, the agent, the checks. Returns the requests the model received.
    `error` is raised after the last text has been sent. `before` is awaited before each reply starts.
    """
    seen: list[list[ModelMessage]] = []

    def _text() -> str:
        return texts[min(len(seen) - 1, len(texts) - 1)] if texts else ""

    async def _stream(messages: list[ModelMessage], _info: AgentInfo) -> AsyncIterator[str]:
        seen.append(messages)
        if before is not None:
            await before()
        text = _text()
        for start in range(0, len(text), pieces):
            yield text[start : start + pieces]
            await asyncio.sleep(0)
        if error is not None:
            raise error

    def _whole(messages: list[ModelMessage], _info: AgentInfo) -> ModelResponse:
        seen.append(messages)
        if error is not None:
            raise error
        return ModelResponse(parts=[TextPart(content=_text())])

    model = FunctionModel(_whole, stream_function=_stream)
    monkeypatch.setattr(pydantic_ai_adapter, "_construct_provider_model", lambda _site, *, call_site, deps: model)
    return seen


def prompt_of(messages: Iterable[ModelMessage]) -> str:
    """Every word the model was sent, in order."""
    words: list[str] = []
    for message in messages:
        words.append(getattr(message, "instructions", None) or "")
        words += [str(part.content) for part in message.parts if hasattr(part, "content")]
    return "\n".join(words)
