"""One app for all short-test tests, and a learner who can read a lesson and take its test."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from functools import cache
from typing import Any
from uuid import uuid4

from fastapi import FastAPI
from fastapi.testclient import TestClient
from httpx import Response

from api.app import create_app
from core.domain.steps import StepChoice, StepLesson, TestQuestion
from core.lessons import load_lesson_library

FIRST, SECOND, THIRD = (
    "session.1_00_preview",
    "session.1_01_financial_statements_overview",
    "session.1_02_income_statements",
)
REAL_LESSONS = (FIRST, SECOND, THIRD)


class NoModel:
    """Stands in for every model. Taking or grading a test must never get here."""

    def __getattr__(self, name: str) -> Any:
        raise AssertionError(f"A short test asked for a model: {name}")


@cache
def shared_app() -> FastAPI:
    """FastAPI keeps every app it ever built in memory, so all these tests share one, each with their own learner."""
    os.environ["RAGBOT_OFFLINE"] = "1"
    return create_app(":memory:", model_port=NoModel())  # type: ignore[arg-type]


def lesson_of(session_id: str) -> StepLesson:
    return load_lesson_library().get(session_id)


def written(session_id: str, prompt: str) -> TestQuestion:
    """The question in the lesson's own file."""
    return next(q for q in lesson_of(session_id).test if q.prompt == prompt)


def choice(question: TestQuestion, label: str) -> StepChoice:
    return next(c for c in question.choices if c.text == label)


@dataclass
class Learner:
    """Somebody taking tests over HTTP."""

    app: FastAPI = field(default_factory=shared_app)
    name: str = field(default_factory=lambda: f"learner.{uuid4().hex[:12]}")

    def __post_init__(self) -> None:
        self.http = TestClient(self.app, headers={"x-learner-id": self.name}, raise_server_exceptions=False)

    def read(self, *session_ids: str) -> None:
        """Go through every step of these lessons and finish them."""
        for sid in session_ids:
            assert self.http.put(f"/api/classroom/{sid}/progress", json={"step": 3}).status_code == 200
            assert self.http.post(f"/api/classroom/{sid}/finish").status_code == 200

    def open_every_lesson(self) -> None:
        assert self.http.put("/api/curriculum/preferences", json={"unlock_all": True}).status_code == 200

    def start(self, session_id: str, **body: Any) -> dict[str, Any]:
        made = self.http.post("/api/assessment/create", json={"session_id": session_id, **body})
        assert made.status_code == 200, made.text
        return dict(made.json())

    def save(self, test: dict[str, Any], item: dict[str, Any], option_id: str) -> Response:
        body = {"item_id": item["item_id"], "answer": {"selected_option_id": option_id}}
        return self.http.post(f"/api/assessment/{test['assessment_id']}/save", json=body)

    def answer(self, test: dict[str, Any], *, right: int = 0, missed: int = 0) -> None:
        """Answer the first `right` questions correctly and miss the next `missed`. The rest stay blank."""
        for n, item in enumerate(test["items"][: right + missed]):
            assert self.save(test, item, option(test, item, correct=n < right)).status_code == 200

    def hand_in(self, test: dict[str, Any]) -> dict[str, Any]:
        done = self.http.post(f"/api/assessment/{test['assessment_id']}/submit")
        assert done.status_code == 200, done.text
        return dict(done.json())

    def take(self, session_id: str, *, right: int = 0, missed: int = 0) -> dict[str, Any]:
        """A whole test, start to finish."""
        test = self.start(session_id)
        self.answer(test, right=right, missed=missed)
        return self.hand_in(test)

    def card(self, session_id: str) -> dict[str, Any]:
        """This lesson in the lesson list."""
        overview = self.http.get("/api/curriculum")
        assert overview.status_code == 200, overview.text
        sessions = [s for t in overview.json()["tracks"] for m in t["modules"] for s in m["sessions"]]
        return dict(next(s for s in sessions if s["session"]["session_id"] == session_id))

    def rows(self, table: str, columns: str = "*") -> list[dict[str, Any]]:
        with self.app.state.db.transaction() as conn:
            return list(conn.fetch_all(f"SELECT {columns} FROM {table} WHERE user_id = ? ORDER BY 1, 2", (self.name,)))


def option(test: dict[str, Any], item: dict[str, Any], *, correct: bool) -> str:
    """The id of a right or a mistaken answer, looked up by its words, because the page is never told."""
    question = written(test["session_id"], item["prompt"])
    return str(next(o["option_id"] for o in item["options"] if choice(question, o["label"]).correct is correct))


def label(question: dict[str, Any], option_id: str) -> str:
    """The words of one answer in a result."""
    return str(next(a["label"] for a in question["answers"] if a["option_id"] == option_id))
