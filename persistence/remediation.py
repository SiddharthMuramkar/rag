"""Relational persistence for adaptive decomposition RemediationPath records (§5.2, §10)."""

from __future__ import annotations

import json
from datetime import datetime
from typing import Any

from core.domain import RemediationPath, RemediationStep, SessionId, UserId
from persistence.db import Database
from persistence.seed import ensure_user


def save_remediation_path(db: Database, path: RemediationPath) -> RemediationPath:
    """Insert or update an adaptive decomposition RemediationPath record (§5.2)."""
    ensure_user(db, path.user_id)
    with db.transaction() as conn:
        conn.execute(
            """
            INSERT INTO remediation_paths (
                path_id, user_id, session_id, target_concept_id, frontier_concept_id,
                steps_json, reassembled, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (path_id) DO UPDATE SET
                steps_json = excluded.steps_json,
                reassembled = excluded.reassembled
            """,
            (
                path.path_id,
                path.user_id,
                path.session_id,
                path.target_concept_id,
                path.frontier_concept_id,
                json.dumps([step.model_dump(mode="json") for step in path.steps]),
                1 if path.reassembled else 0,
                path.created_at.isoformat(),
            ),
        )
    return path


def _row_to_remediation(row: dict[str, Any]) -> RemediationPath:
    raw_steps = json.loads(str(row["steps_json"]))
    return RemediationPath(
        path_id=str(row["path_id"]),
        user_id=str(row["user_id"]),
        session_id=str(row["session_id"]),
        target_concept_id=str(row["target_concept_id"]),
        frontier_concept_id=str(row["frontier_concept_id"]),
        steps=[RemediationStep.model_validate(item) for item in raw_steps],
        reassembled=bool(row["reassembled"]),
        created_at=datetime.fromisoformat(str(row["created_at"])),
    )


def get_active_remediation_path(
    db: Database,
    *,
    user_id: UserId,
    session_id: SessionId,
) -> RemediationPath | None:
    """Return the most recent un-reassembled RemediationPath for a learner's Session, if any."""
    with db.transaction() as conn:
        row = conn.fetch_one(
            "SELECT path_id, user_id, session_id, target_concept_id, frontier_concept_id, "
            "steps_json, reassembled, created_at "
            "FROM remediation_paths WHERE user_id = ? AND session_id = ? AND reassembled = 0 "
            "ORDER BY created_at DESC LIMIT 1",
            (user_id, session_id),
        )
    return _row_to_remediation(row) if row is not None else None


def list_remediation_paths(
    db: Database,
    *,
    user_id: UserId | None = None,
    session_id: SessionId | None = None,
) -> list[RemediationPath]:
    """List recorded RemediationPaths chronologically for resume and maintainer trace inspection."""
    clauses: list[str] = []
    params: list[Any] = []
    if user_id:
        clauses.append("user_id = ?")
        params.append(user_id)
    if session_id:
        clauses.append("session_id = ?")
        params.append(session_id)
    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    with db.transaction() as conn:
        rows = conn.fetch_all(
            "SELECT path_id, user_id, session_id, target_concept_id, frontier_concept_id, "
            f"steps_json, reassembled, created_at FROM remediation_paths {where_sql} "
            "ORDER BY created_at ASC",
            params,
        )
    return [_row_to_remediation(row) for row in rows]
