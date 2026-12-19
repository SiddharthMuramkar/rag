"""Relational persistence for first-class model_calls observability records (§5.4, §10, §12)."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from core.domain import ModelCallRecord
from persistence.db import Database


def record_model_call(db: Database, record: ModelCallRecord) -> ModelCallRecord:
    """Persist one ModelCallRecord row to SQL model_calls."""
    with db.transaction() as conn:
        conn.execute(
            """
            INSERT INTO model_calls (
                call_id, call_site, model_id, prompt_version, provider, reasoning_effort,
                input_tokens, cached_input_tokens, output_tokens, latency_ms, ttft_ms,
                first_attempt_valid, fallback_used, error, session_id, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                record.call_id,
                record.call_site,
                record.model_id,
                record.prompt_version,
                record.provider,
                record.reasoning_effort,
                record.input_tokens,
                record.cached_input_tokens,
                record.output_tokens,
                record.latency_ms,
                record.ttft_ms,
                1 if record.first_attempt_valid else 0,
                1 if record.fallback_used else 0,
                record.error,
                record.session_id,
                record.created_at.isoformat(),
            ),
        )
    return record


def _row_to_model_call(row: dict[str, Any]) -> ModelCallRecord:
    return ModelCallRecord(
        call_id=str(row["call_id"]),
        call_site=str(row["call_site"]),
        model_id=str(row["model_id"]),
        prompt_version=str(row["prompt_version"]),
        provider=str(row["provider"]) if row.get("provider") is not None else None,
        reasoning_effort=row.get("reasoning_effort"),
        input_tokens=int(row["input_tokens"]),
        cached_input_tokens=int(row.get("cached_input_tokens") or 0),
        output_tokens=int(row["output_tokens"]),
        latency_ms=int(row["latency_ms"]),
        ttft_ms=int(row["ttft_ms"]) if row.get("ttft_ms") is not None else None,
        first_attempt_valid=bool(row["first_attempt_valid"]),
        fallback_used=bool(row.get("fallback_used") or 0),
        error=str(row["error"]) if row["error"] is not None else None,
        session_id=str(row["session_id"]) if row["session_id"] is not None else None,
        created_at=datetime.fromisoformat(str(row["created_at"])),
    )


def list_model_calls(
    db: Database,
    *,
    session_id: str | None = None,
    call_site: str | None = None,
    limit: int = 50,
) -> list[ModelCallRecord]:
    """Return recent model_calls rows ordered newest-first, filtered by optional session or call_site."""
    bounded = max(1, min(limit, 200))
    clauses: list[str] = []
    params: list[Any] = []
    if session_id:
        clauses.append("session_id = ?")
        params.append(session_id)
    if call_site:
        clauses.append("call_site = ?")
        params.append(call_site)
    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    params.append(bounded)
    sql = (
        "SELECT call_id, call_site, model_id, prompt_version, provider, reasoning_effort, "
        "input_tokens, cached_input_tokens, output_tokens, latency_ms, ttft_ms, "
        "first_attempt_valid, fallback_used, error, session_id, created_at "
        f"FROM model_calls {where_sql} ORDER BY created_at DESC, call_id DESC LIMIT ?"
    )
    with db.transaction() as conn:
        rows = conn.fetch_all(sql, params)
    return [_row_to_model_call(row) for row in rows]
