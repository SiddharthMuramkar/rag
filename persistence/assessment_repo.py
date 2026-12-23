"""Stores short tests: the frozen questions, the attempt at them, and every answer that was saved."""

from __future__ import annotations

import json
import logging
from collections.abc import Callable, Collection, Sequence
from dataclasses import dataclass
from datetime import datetime

from core.domain import (
    Assessment,
    AssessmentId,
    Attempt,
    AttemptId,
    ConceptBreakdown,
    ItemGrade,
    Response,
    SessionId,
    UserId,
)
from persistence.assessment_rows import PAIR_SQL, UnreadableTestError, read_pair
from persistence.db import Connection, Database
from persistence.learner_lock import lock_lesson

_LOGGER = logging.getLogger(__name__)
_NEWEST_FIRST = "ORDER BY t.started_at DESC, t.attempt_id DESC"


@dataclass(frozen=True)
class TestStatus:
    """How one test went, for pages that list lessons and never need its questions."""

    __test__ = False  # the name starts with "Test"; this keeps pytest from collecting it
    assessment_id: AssessmentId
    session_id: SessionId
    status: str
    passed: bool | None


class AssessmentRepository:
    """Short tests in the database. Nothing here is ever deleted: a test somebody put aside stays."""

    def __init__(self, db: Database) -> None:
        self._db = db

    @property
    def db(self) -> Database:
        return self._db

    @staticmethod
    def _insert(conn: Connection, assessment: Assessment, attempt: Attempt) -> None:
        conn.execute(
            "INSERT INTO assessments (assessment_id, user_id, session_id, items_json, frozen, created_at) "
            "VALUES (?, ?, ?, ?, 1, ?)",
            (
                assessment.assessment_id,
                assessment.user_id,
                assessment.session_id,
                json.dumps([item.model_dump(mode="json") for item in assessment.items]),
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

    def start_attempt(
        self, assessment: Assessment, attempt: Attempt, *, setting_aside: Collection[AttemptId] = ()
    ) -> tuple[Assessment, Attempt]:
        """Freeze a new test and open it, so that a lesson never has two open tests.

        `setting_aside` names open attempts the learner is not going back to. Any other open attempt was started by
        another tab a moment ago: that one is returned, and nothing new is saved.
        """
        user_id, session_id = assessment.user_id, assessment.session_id
        with self._db.transaction() as conn:
            lock_lesson(conn, user_id=user_id, session_id=session_id, now_iso=attempt.started_at.isoformat())
            open_rows = conn.fetch_all(
                f"{PAIR_SQL} WHERE a.user_id = ? AND a.session_id = ? AND t.status = 'in_progress' {_NEWEST_FIRST}",
                (user_id, session_id),
            )
            for row in open_rows:
                if row["attempt_id"] not in setting_aside:
                    try:
                        return read_pair(conn, row)
                    except UnreadableTestError:
                        pass
                self._discard(conn, str(row["attempt_id"]))
            self._insert(conn, assessment, attempt)
        return assessment, attempt

    def load(self, assessment_id: AssessmentId) -> tuple[Assessment, Attempt] | None:
        """One test with its attempt and answers. Raises UnreadableTestError when it is in a format no longer used."""
        with self._db.transaction() as conn:
            row = conn.fetch_one(f"{PAIR_SQL} WHERE a.assessment_id = ? {_NEWEST_FIRST} LIMIT 1", (assessment_id,))
            return read_pair(conn, row) if row is not None else None

    def list_assessments_and_attempts(
        self, *, user_id: UserId, session_id: SessionId
    ) -> list[tuple[Assessment, Attempt]]:
        """This learner's tests on one lesson, newest first. A test in a format no longer used is left out."""
        pairs: list[tuple[Assessment, Attempt]] = []
        with self._db.transaction() as conn:
            for row in conn.fetch_all(
                f"{PAIR_SQL} WHERE a.user_id = ? AND a.session_id = ? {_NEWEST_FIRST}", (user_id, session_id)
            ):
                try:
                    pairs.append(read_pair(conn, row))
                except UnreadableTestError as exc:
                    _LOGGER.info("OLD_TEST_LEFT_OUT: %s", exc)
        return pairs

    def has_started(self, *, user_id: UserId, session_id: SessionId) -> bool:
        """Whether this learner has ever opened a test on this lesson, whatever questions it had then."""
        with self._db.transaction() as conn:
            row = conn.fetch_one(
                "SELECT 1 AS found FROM attempts WHERE user_id = ? AND session_id = ? LIMIT 1", (user_id, session_id)
            )
        return row is not None

    def list_test_statuses(self, *, user_id: UserId) -> list[TestStatus]:
        """How every test of this learner stands, newest first. Reads no questions, so no old test can break it."""
        with self._db.transaction() as conn:
            rows = conn.fetch_all(
                "SELECT t.assessment_id, t.session_id, t.status, t.passed FROM attempts t "
                f"WHERE t.user_id = ? {_NEWEST_FIRST}",
                (user_id,),
            )
        return [
            TestStatus(
                assessment_id=str(row["assessment_id"]),
                session_id=str(row["session_id"]),
                status=str(row["status"]),
                passed=None if row["passed"] is None else bool(int(row["passed"])),
            )
            for row in rows
        ]

    @staticmethod
    def _lock_open_attempt(conn: Connection, attempt_id: AttemptId) -> bool:
        sql = "UPDATE attempts SET status = status WHERE attempt_id = ? AND status = 'in_progress'"
        return conn.execute(sql, (attempt_id,)).rowcount == 1

    def append_response(self, response: Response) -> bool:
        """Save one answer as a new row. False when the test has been handed in meanwhile."""
        with self._db.transaction() as conn:
            if not self._lock_open_attempt(conn, response.attempt_id):
                return False
            conn.execute(
                "INSERT INTO responses (response_id, attempt_id, item_id, answer_json, answered_at) "
                "VALUES (?, ?, ?, ?, ?)",
                (
                    response.response_id,
                    response.attempt_id,
                    response.item_id,
                    json.dumps(response.answer),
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
            # An answer may have arrived since this result was worked out.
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

    @staticmethod
    def _discard(conn: Connection, attempt_id: AttemptId) -> bool:
        sql = "UPDATE attempts SET status = 'discarded' WHERE attempt_id = ? AND status = 'in_progress'"
        return bool(conn.execute(sql, (attempt_id,)).rowcount == 1)
