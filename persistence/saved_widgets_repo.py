"""Serialized SQLite/PostgreSQL repository for learner-saved Widget snapshots and notes."""

from __future__ import annotations

import json
from collections.abc import Mapping
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

from pydantic import ValidationError

from core.domain import saved_widgets as sw
from core.domain.ids import SavedWidgetId, SessionId, TrackId, UserId
from core.domain.scene_cards import Scene
from core.domain.steps import StepNumber
from core.scene.snapshot import compute_state_fingerprint, compute_widget_snapshot
from persistence.db import Connection, Database
from persistence.learner_lock import lock_saved_widgets

_W_COLS = "saved_widget_id,user_id,source_kind,lesson_id,step_index,turn_id,title,view_kind,widget_spec_json,control_positions_json,computed_outputs_json,note,created_at,updated_at"
_S_COLS = "w.saved_widget_id,w.source_kind,w.lesson_id,w.step_index,w.turn_id,w.title,w.view_kind,w.computed_outputs_json,w.note,w.created_at,w.updated_at"
_INSERT_SQL = "INSERT INTO saved_widgets (saved_widget_id,user_id,client_save_id,source_kind,lesson_id,step_index,turn_id,title,view_kind,widget_spec_json,control_positions_json,computed_outputs_json,note,state_fingerprint,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)"
_UPDATE_SQL = "UPDATE saved_widgets SET title=?,control_positions_json=?,computed_outputs_json=?,note=?,state_fingerprint=?,updated_at=? WHERE user_id=? AND saved_widget_id=?"
_SLUGS = "1_accounting 2_statistics 3_foundations 4_corporate_finance 5_valuation 6_investment_philosophies 7_corporate_life_cycle"
_TRACK_PREFIX = {f"track.{s}": f"session.{s[0]}_" for s in _SLUGS.split()}
_SEL_BY_ID = f"SELECT {_W_COLS} FROM saved_widgets WHERE user_id = ? AND saved_widget_id = ?"
_SEL_BY_CID = f"SELECT {_W_COLS} FROM saved_widgets WHERE user_id = ? AND client_save_id = ?"
_SEL_BY_FP = f"SELECT {_W_COLS} FROM saved_widgets WHERE user_id = ? AND state_fingerprint = ? ORDER BY updated_at DESC, saved_widget_id DESC LIMIT 1"
_CAP = sw.MAX_SAVED_WIDGETS_PER_LEARNER


class SavedWidgetLimitError(ValueError):
    """Raised when a learner tries to exceed MAX_SAVED_WIDGETS_PER_LEARNER saved widgets."""


def _utc(ts: datetime | None) -> datetime:
    dt = datetime.now(UTC) if ts is None else ts
    return dt.astimezone(UTC) if dt.tzinfo is not None else dt.replace(tzinfo=UTC)


def _clean_title(raw: str | None, fallback: str) -> str:
    return ((raw or "").strip() or fallback.strip() or "Saved widget")[:96].strip() or "Saved widget"


def _copy_title(source_title: str, override: str | None) -> str:
    if override is not None or source_title.endswith(" (copy)"):
        return _clean_title(override or source_title, source_title)
    base = source_title[: sw.MAX_SAVED_WIDGET_TITLE_LEN - 7].rstrip()
    return f"{base} (copy)" if base else "Saved widget (copy)"


def _clean_note(raw: str | None) -> str | None:
    return (raw or "").strip()[: sw.MAX_SAVED_WIDGET_NOTE_LEN] or None


def _row_data(r: dict[str, Any], *, full: bool) -> dict[str, Any]:
    out = {k: r[k] for k in ("saved_widget_id", "source_kind", "lesson_id", "turn_id", "title", "view_kind", "note")}
    out["step_index"], out["computed_outputs"] = int(r["step_index"]), json.loads(str(r["computed_outputs_json"]))
    out["created_at"] = _utc(datetime.fromisoformat(str(r["created_at"])))
    out["updated_at"] = _utc(datetime.fromisoformat(str(r["updated_at"])))
    if full:
        out["learner_id"], out["widget_spec"] = str(r["user_id"]), json.loads(str(r["widget_spec_json"]))
        out["control_positions"] = json.loads(str(r["control_positions_json"]))
    return out


def _to_widget(r: dict[str, Any]) -> sw.SavedWidget:
    return sw.SavedWidget.model_validate(_row_data(r, full=True))


def _enforce_cap(conn: Connection, user_id: UserId) -> None:
    row = conn.fetch_one("SELECT COUNT(*) AS cnt FROM saved_widgets WHERE user_id = ?", (user_id,))
    if int(row["cnt"] if row else 0) >= _CAP:
        raise SavedWidgetLimitError(f"You can keep up to {_CAP} saved widgets in your Notebook.")


def _insert(conn: Connection, w: sw.SavedWidget, cid: str, fp: str | None) -> sw.SavedWidget:
    a = (w.saved_widget_id, w.learner_id, cid, w.source_kind, w.lesson_id, int(w.step_index), w.turn_id, w.title)
    b = (w.view_kind, w.widget_spec.model_dump_json(), json.dumps(w.control_positions, sort_keys=True))
    c = (w.computed_outputs.model_dump_json(), w.note, fp, w.created_at.isoformat(), w.updated_at.isoformat())
    conn.execute(_INSERT_SQL, a + b + c)
    return w


class SavedWidgetRepository:
    """Serialized persistence for Saved Widgets with per-learner locking and strict ownership scoping."""

    def __init__(self, db: Database) -> None:
        self._db = db

    def load_owned_breakdown_scene(
        self, user_id: UserId, lesson_id: SessionId, step_index: StepNumber, turn_id: str
    ) -> Scene | None:
        """Load a Tutor Breakdown Scene strictly owned by `user_id` for the given lesson, step, and turn."""
        q = "SELECT answer_json FROM classroom_turns WHERE user_id=? AND session_id=? AND step=? AND turn_id=?"
        with self._db.transaction() as conn:
            row = conn.fetch_one(q, (user_id, lesson_id, int(step_index), turn_id))
        if not row:
            return None
        try:
            ans = json.loads(str(row["answer_json"])).get("answer")
            brk = ans.get("breakdown") if isinstance(ans, dict) else None
            return Scene.model_validate(brk) if isinstance(brk, dict) else None
        except (ValidationError, ValueError, TypeError, AttributeError):
            return None

    def create_or_dedupe(
        self,
        *,
        user_id: UserId,
        client_save_id: str,
        source_kind: sw.SavedWidgetSourceKind,
        lesson_id: SessionId,
        step_index: StepNumber,
        turn_id: str | None,
        scene: Scene,
        control_positions: Mapping[str, sw.ControlPositionValue],
        computed_outputs: sw.SavedWidgetOutputs,
        state_fingerprint: str | None,
        title: str | None = None,
        note: str | None = None,
        now: datetime | None = None,
    ) -> tuple[sw.SavedWidget, bool]:
        """Insert a Saved Widget or return an existing row matched by client_save_id or state_fingerprint."""
        ts = _utc(now)
        with self._db.transaction() as conn:
            lock_saved_widgets(conn, user_id=user_id, now_iso=ts.isoformat())
            if (by_c := conn.fetch_one(_SEL_BY_CID, (user_id, client_save_id))) is not None:
                return _to_widget(by_c), True
            if state_fingerprint and (by_f := conn.fetch_one(_SEL_BY_FP, (user_id, state_fingerprint))) is not None:
                return _to_widget(by_f), True
            _enforce_cap(conn, user_id)
            wid, pos = f"sw.{uuid4().hex[:16]}", dict(control_positions)
            data: dict[str, Any] = {"saved_widget_id": wid, "learner_id": user_id, "source_kind": source_kind}
            data |= {"lesson_id": lesson_id, "step_index": step_index, "turn_id": turn_id, "view_kind": scene.view.kind}
            data |= {"title": _clean_title(title, scene.title), "widget_spec": scene, "note": _clean_note(note)}
            data |= {"control_positions": pos, "computed_outputs": computed_outputs, "created_at": ts, "updated_at": ts}
            return _insert(conn, sw.SavedWidget.model_validate(data), client_save_id, state_fingerprint), False

    def list_for_user(
        self,
        user_id: UserId,
        *,
        lesson_id: SessionId | None = None,
        track_id: TrackId | None = None,
        source_kind: sw.SavedWidgetSourceKind | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> sw.SavedWidgetListResponse:
        """Return lightweight SavedWidgetSummary rows ordered newest-updated first."""
        lim, off = max(1, min(int(limit), 100)), max(0, int(offset))
        clauses, params = ["w.user_id = ?"], [user_id]
        for col, val in (("w.lesson_id = ?", lesson_id), ("w.source_kind = ?", source_kind)):
            if val is not None:
                clauses.append(col)
                params.append(val)
        if track_id is not None:
            px = _TRACK_PREFIX.get(track_id)
            sql_t = "(s.track_id = ? OR (s.track_id IS NULL AND substr(w.lesson_id,1,10) = ?))"
            clauses.append(sql_t if px else "s.track_id = ?")
            params.extend([track_id, px] if px else [track_id])
        where, frm = " AND ".join(clauses), "FROM saved_widgets w LEFT JOIN sessions s ON s.session_id = w.lesson_id"
        tail = "ORDER BY w.updated_at DESC, w.saved_widget_id DESC LIMIT ? OFFSET ?"
        with self._db.transaction() as conn:
            trow = conn.fetch_one(f"SELECT COUNT(*) AS cnt {frm} WHERE {where}", params)
            rows = conn.fetch_all(f"SELECT {_S_COLS} {frm} WHERE {where} {tail}", [*params, lim, off])
        total = int(trow["cnt"] if trow else 0)
        items = [sw.SavedWidgetSummary.model_validate(_row_data(r, full=False)) for r in rows]
        nxt = off + len(items) if off + len(items) < total else None
        return sw.SavedWidgetListResponse(items=items, total=total, next_offset=nxt)

    def get_for_user(self, user_id: UserId, saved_widget_id: SavedWidgetId) -> sw.SavedWidget | None:
        """Fetch one full SavedWidget owned by `user_id`, or None if missing or owned by another user."""
        with self._db.transaction() as conn:
            row = conn.fetch_one(_SEL_BY_ID, (user_id, saved_widget_id))
        return _to_widget(row) if row is not None else None

    def update_for_user(
        self,
        user_id: UserId,
        saved_widget_id: SavedWidgetId,
        *,
        title: str | None = None,
        note: str | None = None,
        clear_note: bool = False,
        control_positions: Mapping[str, sw.ControlPositionValue] | None = None,
        now: datetime | None = None,
    ) -> sw.SavedWidget | None:
        """Update title/note/positions on an owned SavedWidget, recomputing outputs and preserving NULL fingerprints."""
        ts = _utc(now)
        sel = f"SELECT {_W_COLS}, state_fingerprint FROM saved_widgets WHERE user_id = ? AND saved_widget_id = ?"
        with self._db.transaction() as conn:
            lock_saved_widgets(conn, user_id=user_id, now_iso=ts.isoformat())
            if (row := conn.fetch_one(sel, (user_id, saved_widget_id))) is None:
                return None
            cur = _to_widget(row)
            cur_fp = str(row["state_fingerprint"]) if row["state_fingerprint"] is not None else None
            nt = _clean_title(title, cur.title) if title is not None else cur.title
            nn = None if clear_note else (_clean_note(note) if note is not None else cur.note)
            pos, out, fp = cur.control_positions, cur.computed_outputs, cur_fp
            if control_positions is not None:
                pos, out = compute_widget_snapshot(cur.widget_spec, control_positions)
                if cur_fp:
                    fp = compute_state_fingerprint(cur.source_kind, cur.lesson_id, cur.step_index, cur.turn_id, pos)
            p1 = (nt, json.dumps(pos, sort_keys=True), out.model_dump_json(), nn)
            conn.execute(_UPDATE_SQL, p1 + (fp, ts.isoformat(), user_id, saved_widget_id))
            upd: dict[str, Any] = {"title": nt, "control_positions": pos, "computed_outputs": out}
            return cur.model_copy(update=upd | {"note": nn, "updated_at": ts})

    def copy_for_user(
        self,
        user_id: UserId,
        saved_widget_id: SavedWidgetId,
        *,
        client_save_id: str,
        title: str | None = None,
        note: str | None = None,
        control_positions: Mapping[str, sw.ControlPositionValue] | None = None,
        now: datetime | None = None,
    ) -> tuple[sw.SavedWidget, bool] | None:
        """Duplicate an owned SavedWidget with state_fingerprint=NULL, idempotent on client_save_id."""
        ts = _utc(now)
        with self._db.transaction() as conn:
            lock_saved_widgets(conn, user_id=user_id, now_iso=ts.isoformat())
            if (src_row := conn.fetch_one(_SEL_BY_ID, (user_id, saved_widget_id))) is None:
                return None
            if (dup_row := conn.fetch_one(_SEL_BY_CID, (user_id, client_save_id))) is not None:
                return _to_widget(dup_row), True
            _enforce_cap(conn, user_id)
            src = _to_widget(src_row)
            pos, out = src.control_positions, src.computed_outputs
            if control_positions is not None:
                pos, out = compute_widget_snapshot(src.widget_spec, control_positions)
            upd: dict[str, Any] = {"saved_widget_id": f"sw.{uuid4().hex[:16]}", "title": _copy_title(src.title, title)}
            upd |= {"control_positions": pos, "computed_outputs": out, "created_at": ts, "updated_at": ts}
            upd["note"] = _clean_note(note) if note is not None else src.note
            return _insert(conn, src.model_copy(update=upd), client_save_id, None), False

    def delete_for_user(self, user_id: UserId, saved_widget_id: SavedWidgetId) -> bool:
        """Delete one SavedWidget owned by `user_id`. Returns True if a row was removed."""
        q = "DELETE FROM saved_widgets WHERE user_id = ? AND saved_widget_id = ?"
        with self._db.transaction() as conn:
            cur = conn.execute(q, (user_id, saved_widget_id))
        return int(cur.rowcount or 0) > 0
