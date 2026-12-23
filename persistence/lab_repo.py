"""What is stored about the practice labs: the company looked at last, decisions, conversations and finished labs."""

from __future__ import annotations

import json
from contextlib import nullcontext
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from core.domain import (
    AnchorCompanySelection,
    BriefId,
    DecisionBrief,
    LabId,
    LabSessionState,
    SessionId,
    TickerSymbol,
    UserId,
)
from persistence.db import Connection, Database
from persistence.seed import ensure_user

_BRIEF_COLS = (
    "brief_id, user_id, lab_id, class_number, ticker, peer_ticker, verdict_json, "
    "evidence_pills_json, falsifier, trap_outcomes_json, revision_count, created_at, updated_at"
)


def _utc(ts: datetime | None) -> datetime:
    if ts is None:
        return datetime.now(UTC)
    return ts.astimezone(UTC) if ts.tzinfo is not None else ts.replace(tzinfo=UTC)


def _row_to_anchor(row: dict[str, Any]) -> AnchorCompanySelection:
    return AnchorCompanySelection(
        user_id=str(row["user_id"]),
        ticker=str(row["ticker"]),
        selected_at=datetime.fromisoformat(str(row["selected_at"])),
        updated_at=datetime.fromisoformat(str(row["updated_at"])),
    )


def _row_to_brief(row: dict[str, Any]) -> DecisionBrief:
    return DecisionBrief.model_validate(
        {
            "brief_id": str(row["brief_id"]),
            "user_id": str(row["user_id"]),
            "lab_id": str(row["lab_id"]),
            "class_number": int(row["class_number"]),
            "ticker": str(row["ticker"]),
            "peer_ticker": str(row["peer_ticker"]),
            "verdict": json.loads(str(row["verdict_json"])),
            "evidence_pills": json.loads(str(row["evidence_pills_json"])),
            "falsifier": str(row["falsifier"]),
            "trap_outcomes": json.loads(str(row["trap_outcomes_json"])),
            "revision_count": int(row["revision_count"]),
            "created_at": str(row["created_at"]),
            "updated_at": str(row["updated_at"]),
        }
    )


def _row_to_lab_session(row: dict[str, Any]) -> LabSessionState:
    raw_draft = row["draft_brief_json"]
    draft = DecisionBrief.model_validate(json.loads(str(raw_draft))) if raw_draft else None
    return LabSessionState(
        user_id=str(row["user_id"]),
        lab_id=str(row["lab_id"]),
        anchor_ticker=str(row["anchor_ticker"]),
        peer_ticker=str(row["peer_ticker"]),
        phase=row["phase"],
        status=row["status"],
        visual_state=json.loads(str(row["visual_state_json"])),
        draft_brief=draft,
        updated_at=datetime.fromisoformat(str(row["updated_at"])),
    )


@dataclass(frozen=True)
class LabRecord:
    """Everything stored about one learner that a single lab needs to know."""

    lesson_finished: bool
    unlock_all: bool
    completed_lab_ids: set[LabId]
    company: TickerSymbol | None
    decisions: list[DecisionBrief]
    session: LabSessionState | None


class LabRepository:
    """Reads and writes the practice labs' four tables."""

    def __init__(self, db: Database) -> None:
        self._db = db

    def load(self, *, user_id: UserId, lab_id: LabId, after_session_id: SessionId, connection: Connection) -> LabRecord:
        """Read everything about one lab over one connection. `after_session_id` is the lesson that opens it."""
        prefs = connection.fetch_one("SELECT unlock_all FROM user_preferences WHERE user_id = ?", (user_id,))
        lesson = connection.fetch_one(
            "SELECT 1 AS found FROM session_completions WHERE user_id = ? AND session_id = ?",
            (user_id, after_session_id),
        )
        last = self.get_anchor_company(user_id, connection=connection)
        briefs = self.list_decision_briefs(user_id=user_id, connection=connection)
        return LabRecord(
            lesson_finished=lesson is not None,
            unlock_all=bool(prefs and int(prefs["unlock_all"])),
            completed_lab_ids=self.list_completed_lab_ids(user_id=user_id, connection=connection),
            company=last.ticker if last else None,
            decisions=[b for b in briefs if b.lab_id == lab_id and not b.verdict.is_baseline_snapshot],
            session=self.get_lab_session(user_id=user_id, lab_id=lab_id, connection=connection),
        )

    def get_anchor_company(
        self,
        user_id: UserId,
        *,
        connection: Connection | None = None,
    ) -> AnchorCompanySelection | None:
        with nullcontext(connection) if connection is not None else self._db.transaction() as conn:
            row = conn.fetch_one(
                "SELECT user_id, ticker, selected_at, updated_at FROM anchor_companies WHERE user_id = ?",
                (user_id,),
            )
        return _row_to_anchor(row) if row is not None else None

    def save_anchor_company(
        self,
        *,
        user_id: UserId,
        ticker: TickerSymbol,
        now: datetime | None = None,
        connection: Connection | None = None,
    ) -> AnchorCompanySelection:
        if connection is None:
            ensure_user(self._db, user_id)
        ts = _utc(now)
        with nullcontext(connection) if connection is not None else self._db.transaction() as conn:
            earlier = self.get_anchor_company(user_id, connection=conn)
            selected_at = earlier.selected_at if earlier is not None else ts
            conn.execute(
                "INSERT INTO anchor_companies (user_id, ticker, selected_at, updated_at) "
                "VALUES (?, ?, ?, ?) "
                "ON CONFLICT (user_id) DO UPDATE SET ticker = excluded.ticker, updated_at = excluded.updated_at",
                (user_id, ticker, selected_at.isoformat(), ts.isoformat()),
            )
        return AnchorCompanySelection(user_id=user_id, ticker=ticker, selected_at=selected_at, updated_at=ts)

    def get_lab_session(
        self,
        *,
        user_id: UserId,
        lab_id: LabId,
        connection: Connection | None = None,
    ) -> LabSessionState | None:
        with nullcontext(connection) if connection is not None else self._db.transaction() as conn:
            row = conn.fetch_one(
                "SELECT user_id, lab_id, anchor_ticker, peer_ticker, phase, visual_state_json, "
                "draft_brief_json, status, updated_at FROM lab_sessions WHERE user_id = ? AND lab_id = ?",
                (user_id, lab_id),
            )
        return _row_to_lab_session(row) if row is not None else None

    def save_lab_session(
        self,
        state: LabSessionState,
        *,
        connection: Connection | None = None,
    ) -> LabSessionState:
        if connection is None:
            ensure_user(self._db, state.user_id)
        updated_iso = _utc(state.updated_at).isoformat()
        draft_json = state.draft_brief.model_dump_json() if state.draft_brief is not None else None
        with nullcontext(connection) if connection is not None else self._db.transaction() as conn:
            conn.execute(
                "INSERT INTO lab_sessions ("
                "user_id, lab_id, anchor_ticker, peer_ticker, phase, visual_state_json, "
                "draft_brief_json, status, updated_at"
                ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) "
                "ON CONFLICT (user_id, lab_id) DO UPDATE SET "
                "anchor_ticker = excluded.anchor_ticker, peer_ticker = excluded.peer_ticker, "
                "phase = excluded.phase, visual_state_json = excluded.visual_state_json, "
                "draft_brief_json = excluded.draft_brief_json, status = excluded.status, "
                "updated_at = excluded.updated_at",
                (
                    state.user_id,
                    state.lab_id,
                    state.anchor_ticker,
                    state.peer_ticker,
                    state.phase,
                    json.dumps(state.visual_state, sort_keys=True),
                    draft_json,
                    state.status,
                    updated_iso,
                ),
            )
        return state

    def save_decision_brief(
        self,
        brief: DecisionBrief,
        *,
        connection: Connection | None = None,
    ) -> DecisionBrief:
        if connection is None:
            ensure_user(self._db, brief.user_id)
        with nullcontext(connection) if connection is not None else self._db.transaction() as conn:
            cursor = conn.execute(
                f"INSERT INTO decision_briefs ({_BRIEF_COLS}) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) "
                "ON CONFLICT (brief_id) DO UPDATE SET "
                "ticker = excluded.ticker, peer_ticker = excluded.peer_ticker, "
                "verdict_json = excluded.verdict_json, evidence_pills_json = excluded.evidence_pills_json, "
                "falsifier = excluded.falsifier, trap_outcomes_json = excluded.trap_outcomes_json, "
                "revision_count = excluded.revision_count, updated_at = excluded.updated_at "
                "WHERE decision_briefs.user_id = excluded.user_id",
                (
                    brief.brief_id,
                    brief.user_id,
                    brief.lab_id,
                    brief.class_number,
                    brief.ticker,
                    brief.peer_ticker,
                    brief.verdict.model_dump_json(),
                    json.dumps([p.model_dump(mode="json") for p in brief.evidence_pills]),
                    brief.falsifier,
                    json.dumps([t.model_dump(mode="json") for t in brief.trap_outcomes]),
                    brief.revision_count,
                    _utc(brief.created_at).isoformat(),
                    _utc(brief.updated_at).isoformat(),
                ),
            )
            if int(cursor.rowcount or 0) != 1:
                raise PermissionError(
                    f"Decision brief {brief.brief_id!r} belongs to another user and cannot be overwritten."
                )
        return brief

    def list_decision_briefs(
        self,
        *,
        user_id: UserId,
        ticker: TickerSymbol | None = None,
        max_class_number: int | None = None,
        connection: Connection | None = None,
    ) -> list[DecisionBrief]:
        clauses = ["user_id = ?"]
        params: list[Any] = [user_id]
        if ticker is not None:
            clauses.append("ticker = ?")
            params.append(ticker)
        if max_class_number is not None:
            clauses.append("class_number <= ?")
            params.append(max_class_number)
        sql = (
            f"SELECT {_BRIEF_COLS} FROM decision_briefs WHERE {' AND '.join(clauses)} "
            "ORDER BY class_number ASC, created_at ASC, brief_id ASC"
        )
        with nullcontext(connection) if connection is not None else self._db.transaction() as conn:
            rows = conn.fetch_all(sql, params)
        return [_row_to_brief(row) for row in rows]

    def record_lab_completion(
        self,
        *,
        user_id: UserId,
        lab_id: LabId,
        brief_id: BriefId,
        completed_at: datetime | None = None,
        connection: Connection | None = None,
    ) -> None:
        if connection is None:
            ensure_user(self._db, user_id)
        ts_iso = _utc(completed_at).isoformat()
        with nullcontext(connection) if connection is not None else self._db.transaction() as conn:
            owner_row = conn.fetch_one("SELECT user_id FROM decision_briefs WHERE brief_id = ?", (brief_id,))
            if owner_row is None or str(owner_row["user_id"]) != user_id:
                raise PermissionError(f"Decision brief {brief_id!r} does not belong to user {user_id!r}.")
            conn.execute(
                "INSERT INTO lab_completions (user_id, lab_id, brief_id, completed_at) "
                "VALUES (?, ?, ?, ?) "
                "ON CONFLICT (user_id, lab_id) DO UPDATE SET "
                "brief_id = excluded.brief_id, completed_at = excluded.completed_at",
                (user_id, lab_id, brief_id, ts_iso),
            )

    def list_completed_lab_ids(
        self,
        *,
        user_id: UserId,
        connection: Connection | None = None,
    ) -> set[LabId]:
        with nullcontext(connection) if connection is not None else self._db.transaction() as conn:
            rows = conn.fetch_all("SELECT lab_id FROM lab_completions WHERE user_id = ?", (user_id,))
        return {str(row["lab_id"]) for row in rows}
