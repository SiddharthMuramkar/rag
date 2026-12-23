"""Turns saved test rows back into assessments and attempts."""

from __future__ import annotations

import json
from datetime import datetime
from typing import Any

from pydantic import TypeAdapter

from core.domain import (
    Assessment,
    AssessmentId,
    Attempt,
    ConceptBreakdown,
    ItemGrade,
    MultipleChoiceItem,
    Response,
    SessionId,
    UserId,
)
from persistence.db import Connection

_ITEMS_ADAPTER: TypeAdapter[list[MultipleChoiceItem]] = TypeAdapter(list[MultipleChoiceItem])
_GRADES_ADAPTER: TypeAdapter[list[ItemGrade]] = TypeAdapter(list[ItemGrade])
_BREAKDOWN_ADAPTER: TypeAdapter[list[ConceptBreakdown]] = TypeAdapter(list[ConceptBreakdown])

#: One row per test with its attempt, for `read_pair`.
PAIR_SQL = (
    "SELECT a.assessment_id, a.user_id, a.session_id, a.items_json, a.created_at, "
    "t.attempt_id, t.status, t.started_at, t.submitted_at, t.item_grades_json, t.concept_breakdown_json, t.passed "
    "FROM assessments a JOIN attempts t ON t.assessment_id = a.assessment_id"
)


class UnreadableTestError(ValueError):
    """A saved test from before the lessons had their own questions. It belongs to a learner, so never just drop it."""

    def __init__(self, assessment_id: AssessmentId, user_id: UserId, session_id: SessionId) -> None:
        self.user_id = user_id
        self.session_id = session_id
        super().__init__(f"Saved test {assessment_id} is in a format that is no longer used.")


def _assessment(row: dict[str, Any]) -> Assessment:
    return Assessment(
        assessment_id=str(row["assessment_id"]),
        user_id=str(row["user_id"]),
        session_id=str(row["session_id"]),
        items=_ITEMS_ADAPTER.validate_json(str(row["items_json"])),
        created_at=datetime.fromisoformat(str(row["created_at"])),
    )


def _response(row: dict[str, Any]) -> Response:
    return Response(
        response_id=str(row["response_id"]),
        attempt_id=str(row["attempt_id"]),
        item_id=str(row["item_id"]),
        answer=json.loads(str(row["answer_json"])),
        answered_at=datetime.fromisoformat(str(row["answered_at"])),
    )


def _attempt(row: dict[str, Any], responses: list[Response]) -> Attempt:
    passed_raw = row["passed"]
    return Attempt(
        attempt_id=str(row["attempt_id"]),
        assessment_id=str(row["assessment_id"]),
        user_id=str(row["user_id"]),
        session_id=str(row["session_id"]),
        status=row["status"],
        started_at=datetime.fromisoformat(str(row["started_at"])),
        submitted_at=datetime.fromisoformat(str(row["submitted_at"])) if row["submitted_at"] else None,
        responses=responses,
        item_grades=_GRADES_ADAPTER.validate_python(json.loads(str(row["item_grades_json"]))),
        concept_breakdown=_BREAKDOWN_ADAPTER.validate_python(json.loads(str(row["concept_breakdown_json"]))),
        passed=None if passed_raw is None else bool(int(passed_raw)),
    )


def read_pair(conn: Connection, row: dict[str, Any]) -> tuple[Assessment, Attempt]:
    """Read one `PAIR_SQL` row and its answers, or raise UnreadableTestError."""
    answers = conn.fetch_all(
        "SELECT response_id, attempt_id, item_id, answer_json, answered_at "
        "FROM responses WHERE attempt_id = ? ORDER BY answered_at ASC, response_id ASC",
        (row["attempt_id"],),
    )
    try:
        return _assessment(row), _attempt(row, [_response(answer) for answer in answers])
    except ValueError as exc:
        raise UnreadableTestError(row["assessment_id"], str(row["user_id"]), str(row["session_id"])) from exc
