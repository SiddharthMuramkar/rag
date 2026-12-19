"""Relational persistence for learner Mastery state and auditable MasteryEvidence records (§9, §10)."""

from __future__ import annotations

from contextlib import nullcontext
from datetime import UTC, datetime, timedelta
from typing import Any, Literal
from uuid import uuid4

from core.dag import MASTERY_RANK
from core.domain import (
    AttemptId,
    ConceptId,
    EvidenceKind,
    ItemId,
    Mastery,
    MasteryEvidence,
    MasteryLevel,
    SlugId,
    UserId,
)
from persistence.db import Connection, Database
from persistence.seed import ensure_user

LessonEvidenceKind = Literal["lesson_ack", "beat_check", "widget_event"]
LessonMasteryTarget = Literal["introduced", "working"]

_CONFIDENCE_FOR_LEVEL: dict[MasteryLevel, float] = {
    "unseen": 0.0,
    "introduced": 0.4,
    "working": 0.75,
    "solid": 0.95,
}
_DECAY_DAYS_FOR_LEVEL: dict[MasteryLevel, int] = {
    "unseen": 0,
    "introduced": 3,
    "working": 10,
    "solid": 21,
}


def _row_to_mastery(row: dict[str, Any]) -> Mastery:
    return Mastery(
        user_id=str(row["user_id"]),
        concept_id=str(row["concept_id"]),
        level=row["level"],
        confidence=float(row["confidence"]),
        last_seen=datetime.fromisoformat(str(row["last_seen"])) if row["last_seen"] else None,
        decay_due_at=datetime.fromisoformat(str(row["decay_due_at"])) if row["decay_due_at"] else None,
        evidence_count=int(row["evidence_count"]),
        review_stage=int(row.get("review_stage") or 0),
    )


def _row_to_evidence(row: dict[str, Any]) -> MasteryEvidence:
    return MasteryEvidence(
        evidence_id=str(row["evidence_id"]),
        user_id=str(row["user_id"]),
        concept_id=str(row["concept_id"]),
        kind=row["kind"],
        from_level=row["from_level"],
        to_level=row["to_level"],
        source_id=str(row["source_id"]),
        attempt_id=str(row["attempt_id"]) if row["attempt_id"] else None,
        item_id=str(row["item_id"]) if row["item_id"] else None,
        widget_event_id=str(row["widget_event_id"]) if row["widget_event_id"] else None,
        summary=str(row["summary"]),
        recorded_at=datetime.fromisoformat(str(row["recorded_at"])),
    )


class MasteryRepository:
    """Persists learner mastery and immutable evidence; enforces §9.1 rule that only assessments grant 'solid'."""

    def __init__(self, db: Database) -> None:
        self._db = db

    def get_mastery(self, user_id: UserId) -> dict[ConceptId, Mastery]:
        """Return all stored Mastery records keyed by concept_id for one learner."""
        with self._db.transaction() as conn:
            rows = conn.fetch_all(
                "SELECT user_id, concept_id, level, confidence, last_seen, decay_due_at, evidence_count, review_stage "
                "FROM mastery WHERE user_id = ?",
                (user_id,),
            )
        return {str(row["concept_id"]): _row_to_mastery(row) for row in rows}

    def _write_transition(
        self,
        *,
        user_id: UserId,
        concept_id: ConceptId,
        kind: EvidenceKind,
        source_id: str,
        summary: str,
        attempt_id: AttemptId | None,
        item_id: ItemId | None,
        widget_event_id: SlugId | None,
        compute_next: Any,
        recorded_at: datetime | None = None,
        connection: Connection | None = None,
    ) -> Mastery:
        if connection is None:
            ensure_user(self._db, user_id)
        now = recorded_at.astimezone(UTC) if recorded_at is not None else datetime.now(UTC)
        with nullcontext(connection) if connection is not None else self._db.transaction() as conn:
            existing = conn.fetch_one(
                "SELECT user_id, concept_id, level, confidence, last_seen, decay_due_at, evidence_count, review_stage "
                "FROM mastery WHERE user_id = ? AND concept_id = ?",
                (user_id, concept_id),
            )
            from_level: MasteryLevel = existing["level"] if existing is not None else "unseen"
            prev_count = int(existing["evidence_count"]) if existing is not None else 0
            prev_conf = float(existing["confidence"]) if existing is not None else 0.0
            review_stage = int(existing.get("review_stage") or 0) if existing is not None else 0

            to_level, new_conf = compute_next(from_level, prev_conf)
            decay_due = now + timedelta(days=_DECAY_DAYS_FOR_LEVEL[to_level])
            new_count = prev_count + 1

            conn.execute(
                """
                INSERT INTO mastery (
                    user_id, concept_id, level, confidence, last_seen, decay_due_at, evidence_count, review_stage
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (user_id, concept_id) DO UPDATE SET
                    level = excluded.level,
                    confidence = excluded.confidence,
                    last_seen = excluded.last_seen,
                    decay_due_at = excluded.decay_due_at,
                    evidence_count = excluded.evidence_count,
                    review_stage = excluded.review_stage
                """,
                (
                    user_id,
                    concept_id,
                    to_level,
                    new_conf,
                    now.isoformat(),
                    decay_due.isoformat(),
                    new_count,
                    review_stage,
                ),
            )
            conn.execute(
                """
                INSERT INTO mastery_evidence (
                    evidence_id, user_id, concept_id, kind, from_level, to_level,
                    source_id, attempt_id, item_id, widget_event_id, summary, recorded_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    f"mev.{uuid4().hex[:16]}",
                    user_id,
                    concept_id,
                    kind,
                    from_level,
                    to_level,
                    source_id,
                    attempt_id,
                    item_id,
                    widget_event_id,
                    summary,
                    now.isoformat(),
                ),
            )

        return Mastery(
            user_id=user_id,
            concept_id=concept_id,
            level=to_level,
            confidence=new_conf,
            last_seen=now,
            decay_due_at=decay_due,
            evidence_count=new_count,
            review_stage=review_stage,
        )

    def record_lesson_evidence(
        self,
        *,
        user_id: UserId,
        concept_id: ConceptId,
        kind: LessonEvidenceKind,
        target_level: LessonMasteryTarget,
        source_id: str,
        summary: str,
        widget_event_id: SlugId | None = None,
        recorded_at: datetime | None = None,
        connection: Connection | None = None,
    ) -> Mastery:
        """Record lesson evidence (introduced/working max) and append an immutable mastery_evidence row."""
        if target_level not in ("introduced", "working"):
            raise ValueError(f"Lesson evidence cannot set mastery level {target_level!r}; solid is test-only (§9.1).")

        def _next(from_level: MasteryLevel, prev_conf: float) -> tuple[MasteryLevel, float]:
            to_level: MasteryLevel = (
                target_level if MASTERY_RANK[target_level] > MASTERY_RANK[from_level] else from_level
            )
            return to_level, max(prev_conf, _CONFIDENCE_FOR_LEVEL[to_level])

        return self._write_transition(
            user_id=user_id,
            concept_id=concept_id,
            kind=kind,
            source_id=source_id,
            summary=summary,
            attempt_id=None,
            item_id=None,
            widget_event_id=widget_event_id,
            compute_next=_next,
            recorded_at=recorded_at,
            connection=connection,
        )

    def record_assessment_evidence(
        self,
        *,
        user_id: UserId,
        concept_id: ConceptId,
        passed: bool,
        attempt_id: AttemptId,
        item_id: ItemId,
        source_id: str,
        summary: str,
        recorded_at: datetime | None = None,
        connection: Connection | None = None,
    ) -> Mastery:
        """Record isolated test-surface evidence: passed grants 'solid' (§9.1); failed steps below 'working'."""

        def _next(_from_level: MasteryLevel, prev_conf: float) -> tuple[MasteryLevel, float]:
            if passed:
                return "solid", max(prev_conf, _CONFIDENCE_FOR_LEVEL["solid"])
            return "introduced", 0.35

        return self._write_transition(
            user_id=user_id,
            concept_id=concept_id,
            kind="assessment_item",
            source_id=source_id,
            summary=summary,
            attempt_id=attempt_id,
            item_id=item_id,
            widget_event_id=None,
            compute_next=_next,
            recorded_at=recorded_at,
            connection=connection,
        )

    def list_evidence(
        self,
        *,
        user_id: UserId,
        concept_id: ConceptId | None = None,
        limit: int = 50,
    ) -> list[MasteryEvidence]:
        """Return chronological mastery_evidence records for inspection and per-session traces."""
        bounded = max(1, min(limit, 200))
        clauses = ["user_id = ?"]
        params: list[Any] = [user_id]
        if concept_id:
            clauses.append("concept_id = ?")
            params.append(concept_id)
        params.append(bounded)
        sql = (
            "SELECT evidence_id, user_id, concept_id, kind, from_level, to_level, "
            "source_id, attempt_id, item_id, widget_event_id, summary, recorded_at "
            f"FROM mastery_evidence WHERE {' AND '.join(clauses)} "
            "ORDER BY recorded_at DESC, evidence_id DESC LIMIT ?"
        )
        with self._db.transaction() as conn:
            rows = conn.fetch_all(sql, params)
        return [_row_to_evidence(row) for row in rows]
