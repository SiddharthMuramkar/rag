"""Relational persistence for item_pool, frozen assessments, attempts, and append-only responses (§8, §10)."""

from __future__ import annotations

import json
from collections.abc import Callable, Sequence
from datetime import datetime
from typing import Any

from pydantic import TypeAdapter

from core.domain import (
    Assessment,
    AssessmentId,
    Attempt,
    AttemptId,
    ConceptBreakdown,
    FormGroup,
    Item,
    ItemGrade,
    ItemId,
    ItemProvenance,
    ObjectiveId,
    Response,
    SessionId,
    UserId,
)
from persistence.db import Connection, Database
from persistence.item_pool import ItemPoolRepository
from persistence.seed import ensure_user

_ITEMS_ADAPTER: TypeAdapter[list[Item]] = TypeAdapter(list[Item])
_GRADES_ADAPTER: TypeAdapter[list[ItemGrade]] = TypeAdapter(list[ItemGrade])
_BREAKDOWN_ADAPTER: TypeAdapter[list[ConceptBreakdown]] = TypeAdapter(list[ConceptBreakdown])


def _row_to_assessment(row: dict[str, Any]) -> Assessment:
    raw = json.loads(str(row["items_json"]))
    if isinstance(raw, dict):
        items = _ITEMS_ADAPTER.validate_python(raw.get("items", []))
        item_roles = dict(raw.get("item_roles", {}))
    else:
        items = _ITEMS_ADAPTER.validate_python(raw)
        item_roles = {}
    return Assessment(
        assessment_id=str(row["assessment_id"]),
        user_id=str(row["user_id"]),
        session_id=str(row["session_id"]),
        items=items,
        item_roles=item_roles,
        created_at=datetime.fromisoformat(str(row["created_at"])),
        frozen=True,
    )


def _row_to_response(row: dict[str, Any]) -> Response:
    return Response(
        response_id=str(row["response_id"]),
        attempt_id=str(row["attempt_id"]),
        item_id=str(row["item_id"]),
        answer=json.loads(str(row["answer_json"])),
        work_shown=str(row["work_shown"]) if row["work_shown"] is not None else None,
        answered_at=datetime.fromisoformat(str(row["answered_at"])),
    )


def _fetch_responses(conn: Connection, attempt_id: str) -> list[Response]:
    rows = conn.fetch_all(
        "SELECT response_id, attempt_id, item_id, answer_json, work_shown, answered_at "
        "FROM responses WHERE attempt_id = ? ORDER BY answered_at ASC, response_id ASC",
        (attempt_id,),
    )
    return [_row_to_response(r) for r in rows]


def _row_to_attempt(row: dict[str, Any], responses: list[Response]) -> Attempt:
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


class AssessmentRepository:
    """SQL repository for item_pool, immutable frozen assessments, attempts, and append-only responses."""

    def __init__(self, db: Database) -> None:
        self._db = db
        self._item_pool = ItemPoolRepository(db)

    @property
    def db(self) -> Database:
        return self._db

    def seed_item_pool(self, items: Sequence[Item]) -> int:
        """Idempotently seed baseline items without clobbering maintainer edits from /dev/items."""
        return self._item_pool.seed_item_pool(items)

    def upsert_pool_item(self, item: Item) -> Item:
        """Insert or update an Item inside item_pool (used by generator and /dev/items edits)."""
        return self._item_pool.upsert_pool_item(item)

    def get_pool_item(self, item_id: ItemId) -> Item | None:
        return self._item_pool.get_pool_item(item_id)

    def list_pool_items(
        self,
        *,
        objective_ids: Sequence[ObjectiveId] | None = None,
        reviewed: bool | None = None,
        active: bool | None = None,
        provenance: ItemProvenance | None = None,
        form_group: FormGroup | None = None,
        exhibit_ready: bool | None = None,
    ) -> list[Item]:
        return self._item_pool.list_pool_items(
            objective_ids=objective_ids,
            reviewed=reviewed,
            active=active,
            provenance=provenance,
            form_group=form_group,
            exhibit_ready=exhibit_ready,
        )

    def create_frozen_assessment(self, assessment: Assessment, attempt: Attempt) -> None:
        """Persist an immutable frozen Assessment snapshot together with its initial in_progress Attempt."""
        ensure_user(self._db, assessment.user_id)
        serialized_items = [item.model_dump(mode="json") for item in assessment.items]
        payload: Any = (
            {"items": serialized_items, "item_roles": dict(assessment.item_roles)}
            if assessment.item_roles
            else serialized_items
        )
        items_json = json.dumps(payload)
        with self._db.transaction() as conn:
            conn.execute(
                "INSERT INTO assessments (assessment_id, user_id, session_id, items_json, frozen, created_at) "
                "VALUES (?, ?, ?, ?, 1, ?)",
                (
                    assessment.assessment_id,
                    assessment.user_id,
                    assessment.session_id,
                    items_json,
                    assessment.created_at.isoformat(),
                ),
            )
            conn.execute(
                "INSERT INTO attempts (attempt_id, assessment_id, user_id, session_id, status, started_at, "
                "submitted_at, item_grades_json, concept_breakdown_json, passed) "
                "VALUES (?, ?, ?, ?, ?, ?, NULL, '[]', '[]', NULL)",
                (
                    attempt.attempt_id,
                    attempt.assessment_id,
                    attempt.user_id,
                    attempt.session_id,
                    attempt.status,
                    attempt.started_at.isoformat(),
                ),
            )

    def get_assessment(self, assessment_id: AssessmentId) -> Assessment | None:
        with self._db.transaction() as conn:
            row = conn.fetch_one(
                "SELECT assessment_id, user_id, session_id, items_json, created_at "
                "FROM assessments WHERE assessment_id = ?",
                (assessment_id,),
            )
        return _row_to_assessment(row) if row is not None else None

    def get_attempt_for_assessment(self, assessment_id: AssessmentId) -> Attempt | None:
        with self._db.transaction() as conn:
            row = conn.fetch_one(
                "SELECT attempt_id, assessment_id, user_id, session_id, status, started_at, submitted_at, "
                "item_grades_json, concept_breakdown_json, passed FROM attempts "
                "WHERE assessment_id = ? ORDER BY started_at DESC LIMIT 1",
                (assessment_id,),
            )
            if row is None:
                return None
            return _row_to_attempt(row, _fetch_responses(conn, str(row["attempt_id"])))

    def list_assessments_and_attempts(
        self,
        *,
        user_id: UserId,
        session_id: SessionId | None = None,
    ) -> list[tuple[Assessment, Attempt]]:
        """Return reverse-chronological (Assessment, Attempt) pairs for retake freshness and status."""
        clauses = ["a.user_id = ?"]
        params: list[Any] = [user_id]
        if session_id is not None:
            clauses.append("a.session_id = ?")
            params.append(session_id)
        sql = (
            "SELECT a.assessment_id, a.user_id, a.session_id, a.items_json, a.created_at, "
            "t.attempt_id, t.status, t.started_at, t.submitted_at, "
            "t.item_grades_json, t.concept_breakdown_json, t.passed "
            "FROM assessments a JOIN attempts t ON t.assessment_id = a.assessment_id "
            f"WHERE {' AND '.join(clauses)} ORDER BY t.started_at DESC, t.attempt_id DESC"
        )
        with self._db.transaction() as conn:
            rows = conn.fetch_all(sql, params)
            return [
                (_row_to_assessment(row), _row_to_attempt(row, _fetch_responses(conn, str(row["attempt_id"]))))
                for row in rows
            ]

    @staticmethod
    def _lock_open_attempt(conn: Connection, attempt_id: AttemptId) -> bool:
        sql = "UPDATE attempts SET status = status WHERE attempt_id = ? AND status = 'in_progress'"
        return conn.execute(sql, (attempt_id,)).rowcount == 1

    def append_response(self, response: Response) -> bool:
        """Append one learner response row (responses table is strictly append-only, §10)."""
        with self._db.transaction() as conn:
            if not self._lock_open_attempt(conn, response.attempt_id):
                return False
            conn.execute(
                "INSERT INTO responses (response_id, attempt_id, item_id, answer_json, work_shown, answered_at) "
                "VALUES (?, ?, ?, ?, ?, ?)",
                (
                    response.response_id,
                    response.attempt_id,
                    response.item_id,
                    json.dumps(response.answer),
                    response.work_shown,
                    response.answered_at.isoformat(),
                ),
            )
            return True

    def finalize_submitted_attempt(
        self,
        *,
        attempt_id: AttemptId,
        submitted_at: datetime,
        item_grades: Sequence[ItemGrade],
        concept_breakdown: Sequence[ConceptBreakdown],
        passed: bool,
        response_count: int,
        write_mastery: Callable[[Connection], None],
    ) -> bool:
        """Commit the frozen result and its mastery evidence together."""
        with self._db.transaction() as conn:
            if not self._lock_open_attempt(conn, attempt_id):
                return False
            # A draft may have arrived while the rubric grader was running.
            latest = conn.fetch_one("SELECT count(*) AS total FROM responses WHERE attempt_id = ?", (attempt_id,))
            if latest is None or latest["total"] != response_count:
                return False
            conn.execute(
                "UPDATE attempts SET status = 'submitted', submitted_at = ?, item_grades_json = ?, "
                "concept_breakdown_json = ?, passed = ? WHERE attempt_id = ? AND status = 'in_progress'",
                (
                    submitted_at.isoformat(),
                    json.dumps([g.model_dump(mode="json") for g in item_grades]),
                    json.dumps([b.model_dump(mode="json") for b in concept_breakdown]),
                    1 if passed else 0,
                    attempt_id,
                ),
            )
            write_mastery(conn)
            return True

    def discard_attempt(self, attempt_id: AttemptId) -> bool:
        """Discard an in_progress Attempt cleanly without scoring or failing (§4.2)."""
        sql = "UPDATE attempts SET status = 'discarded' WHERE attempt_id = ? AND status = 'in_progress'"
        with self._db.transaction() as conn:
            return conn.execute(sql, (attempt_id,)).rowcount == 1
