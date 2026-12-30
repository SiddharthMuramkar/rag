"""Saved progress and tutor conversations of a lesson, and the learner's place that every other page goes by."""

from __future__ import annotations

import json
import logging
from collections.abc import Iterator, Sequence
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from core.domain import SessionId, UserId
from core.domain.steps import LessonStep
from core.reading import step_id
from persistence.db import Connection, Database
from persistence.learner_lock import lock_lesson
from persistence.lessons import reached_the_end
from persistence.progression import CompletionKind, record_session_completion

_LOGGER = logging.getLogger(__name__)
LAST_STEP = 3
MAX_TURNS_SHOWN = 60
_TURN_COLS = "turn_id, session_id, step, kind, question, answer_json, model_call_id, client_turn_id, created_at"
_VALID_ASK_KINDS = frozenset({"ask", "simpler", "example", "deeper", "breakdown"})


class StepRecord(BaseModel):
    """How one step's question has gone so far: the different answers tried in order, and whether to revisit it."""

    model_config = ConfigDict(extra="ignore")

    picks: list[int] = Field(min_length=1)
    seen_at: datetime
    shaky: bool


class SavedProgress(BaseModel):
    """One learner's place in one lesson. `step` is the furthest step they have reached."""

    model_config = ConfigDict(extra="forbid")

    session_id: SessionId
    step: int = Field(default=1, ge=1, le=LAST_STEP)
    answers: dict[str, StepRecord] = Field(default_factory=dict)
    positions: dict[str, dict[str, float | bool | str]] = Field(default_factory=dict)
    updated_at: datetime


class SavedTurn(BaseModel):
    """One question to the tutor with the reply that was given."""

    model_config = ConfigDict(extra="forbid")

    turn_id: str
    session_id: SessionId
    step: int
    kind: str
    question: str
    answer: dict[str, Any]
    model_call_id: str | None = None
    client_turn_id: str
    created_at: datetime


@dataclass(frozen=True)
class LearnerRecord:
    """Everything stored about one learner that a single lesson needs to know."""

    opened_before: bool
    unlock_all: bool
    completed: dict[SessionId, datetime]
    progress: dict[SessionId, SavedProgress]
    turns: list[SavedTurn]


def _when(raw: Any) -> datetime:
    parsed = datetime.fromisoformat(str(raw))
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)


def _turn_from_row(row: dict[str, Any]) -> SavedTurn:
    payload = json.loads(row["answer_json"])
    saved_kind = payload.get("ask_kind") if isinstance(payload, dict) else None
    kind = saved_kind if isinstance(saved_kind, str) and saved_kind in _VALID_ASK_KINDS else row["kind"]
    return SavedTurn(
        turn_id=row["turn_id"],
        session_id=row["session_id"],
        step=row["step"],
        kind=kind,
        question=row["question"],
        model_call_id=row["model_call_id"],
        client_turn_id=row["client_turn_id"],
        answer=payload,
        created_at=_when(row["created_at"]),
    )


def load_learner_record(conn: Connection, user_id: UserId, session_id: SessionId) -> LearnerRecord:
    """Read everything a lesson needs in five small queries on an open connection."""
    me, here = (user_id,), (user_id, session_id)
    opened = conn.fetch_one("SELECT 1 AS found FROM lesson_progress WHERE user_id = ? AND session_id = ?", here)
    prefs = conn.fetch_one("SELECT unlock_all FROM user_preferences WHERE user_id = ?", me)
    completed = conn.fetch_all("SELECT session_id, completed_at FROM session_completions WHERE user_id = ?", me)
    progress = conn.fetch_all(
        "SELECT session_id, step, answers_json, positions_json, updated_at FROM classroom_progress WHERE user_id = ?",
        me,
    )
    turns = conn.fetch_all(
        f"SELECT {_TURN_COLS} FROM classroom_turns WHERE user_id = ? AND session_id = ? "
        "ORDER BY created_at DESC, turn_id DESC LIMIT ?",
        (*here, MAX_TURNS_SHOWN),
    )
    readable = [saved for saved in map(_progress_from_row, progress) if saved is not None]
    return LearnerRecord(
        opened_before=opened is not None,
        unlock_all=bool(prefs and int(prefs["unlock_all"])),
        completed={str(row["session_id"]): _when(row["completed_at"]) for row in completed},
        progress={saved.session_id: saved for saved in readable},
        turns=[_turn_from_row(row) for row in reversed(turns)],
    )


def _progress_from_row(row: dict[str, Any]) -> SavedProgress | None:
    """Read one row. A damaged row is reported and skipped, so it can never lock a learner out of other lessons."""
    try:
        return SavedProgress(
            session_id=row["session_id"],
            step=row["step"],
            answers=json.loads(row["answers_json"]),
            positions=json.loads(row["positions_json"]),
            updated_at=_when(row["updated_at"]),
        )
    except (ValidationError, ValueError):
        _LOGGER.exception("CLASSROOM_ROW_UNREADABLE: skipped saved progress for session=%s", row.get("session_id"))
        return None


class ClassroomVisit:
    """One open connection for one learner in one lesson."""

    def __init__(self, db: Database, conn: Connection, user_id: UserId, session_id: SessionId) -> None:
        self._db = db
        self.conn = conn
        self.user_id = user_id
        self.session_id = session_id

    def load(self) -> LearnerRecord:
        """Read everything a lesson needs in five small queries."""
        return load_learner_record(self.conn, self.user_id, self.session_id)

    def save_progress(self, saved: SavedProgress) -> None:
        """Write this lesson's progress over whatever was there."""
        body = saved.model_dump(mode="json")
        self.conn.execute(
            "INSERT INTO classroom_progress (user_id, session_id, step, answers_json, positions_json, updated_at) "
            "VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (user_id, session_id) DO UPDATE SET "
            "step = excluded.step, answers_json = excluded.answers_json, "
            "positions_json = excluded.positions_json, updated_at = excluded.updated_at",
            (
                self.user_id,
                self.session_id,
                saved.step,
                json.dumps(body["answers"]),
                json.dumps(body["positions"]),
                saved.updated_at.isoformat(),
            ),
        )

    def save_place(
        self, saved: SavedProgress, *, step: LessonStep, done_steps: Sequence[int], is_here: bool = True
    ) -> None:
        """Keep the learner's place where the lesson list, the progress page and the short test look for it.

        Whatever an earlier version of the course saved in the same row stays. Pass `is_here=False` for an answer
        given from another lesson: it must not make this the lesson to carry on with.
        """
        here = step_id(self.session_id, saved.step)
        # The course puts this row here when it is seeded. A learner's save must not depend on that.
        self.conn.execute(
            "INSERT INTO beats (beat_id, session_id, sort_order, concept_id, title, paragraphs_json) "
            "VALUES (?, ?, ?, ?, ?, '[]') ON CONFLICT (beat_id) DO NOTHING",
            (here, self.session_id, step.step, step.concept_ids[0], step.title),
        )
        old = self.conn.fetch_one(
            "SELECT completed_beat_ids_json, visual_state_json, updated_at FROM lesson_progress "
            "WHERE user_id = ? AND session_id = ?",
            (self.user_id, self.session_id),
        ) or {"completed_beat_ids_json": "[]", "visual_state_json": "{}", "updated_at": None}
        done = dict.fromkeys(
            [*json.loads(old["completed_beat_ids_json"]), *(step_id(self.session_id, n) for n in done_steps)]
        )
        kept = json.loads(old["visual_state_json"] or "{}")
        kept["ladder"] = {
            **(kept["ladder"] if isinstance(kept.get("ladder"), dict) else {}),
            "wrap_up_reached": reached_the_end(old["visual_state_json"]) or saved.step == LAST_STEP,
        }
        self.conn.execute(
            "INSERT INTO lesson_progress (user_id, session_id, current_beat_id, completed_beat_ids_json, "
            "active_rung, visual_state_json, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?) "
            "ON CONFLICT (user_id, session_id) DO UPDATE SET current_beat_id = excluded.current_beat_id, "
            "completed_beat_ids_json = excluded.completed_beat_ids_json, active_rung = excluded.active_rung, "
            "visual_state_json = excluded.visual_state_json, updated_at = excluded.updated_at",
            (
                self.user_id,
                self.session_id,
                here,
                json.dumps(list(done)),
                saved.step,
                json.dumps(kept),
                saved.updated_at.isoformat() if is_here or not old["updated_at"] else old["updated_at"],
            ),
        )

    def complete(self, kind: CompletionKind, now: datetime) -> None:
        """Mark this lesson finished."""
        record_session_completion(
            self._db,
            user_id=self.user_id,
            session_id=self.session_id,
            completion_kind=kind,
            completed_at=now,
            conn=self.conn,
        )

    def find_turn(self, client_turn_id: str) -> SavedTurn | None:
        """The saved reply to a question the page has already sent once."""
        row = self.conn.fetch_one(
            f"SELECT {_TURN_COLS} FROM classroom_turns WHERE user_id = ? AND session_id = ? AND client_turn_id = ?",
            (self.user_id, self.session_id, client_turn_id),
        )
        return _turn_from_row(row) if row is not None else None

    def add_turn(self, turn: SavedTurn) -> SavedTurn:
        """Save one reply. If the same question was answered in the meantime, the first saved reply wins."""
        sql_kind = "ask" if turn.kind == "breakdown" else turn.kind
        payload = {**turn.answer, "ask_kind": turn.kind}
        self.conn.execute(
            f"INSERT INTO classroom_turns (user_id, {_TURN_COLS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) "
            "ON CONFLICT (user_id, session_id, client_turn_id) DO NOTHING",
            (
                self.user_id,
                turn.turn_id,
                turn.session_id,
                turn.step,
                sql_kind,
                turn.question,
                json.dumps(payload),
                turn.model_call_id,
                turn.client_turn_id,
                turn.created_at.isoformat(),
            ),
        )
        return self.find_turn(turn.client_turn_id) or turn


class ClassroomRepository:
    """Opens visits. Every visit is one transaction on one connection."""

    def __init__(self, db: Database) -> None:
        self._db = db

    @contextmanager
    def visit(
        self, user_id: UserId, session_id: SessionId, *, writing_at: datetime | None = None
    ) -> Iterator[ClassroomVisit]:
        """Open a visit. Pass `writing_at` to save something: saves for the same lesson then happen one at a time."""
        with self._db.transaction() as conn:
            if writing_at is not None:
                lock_lesson(conn, user_id=user_id, session_id=session_id, now_iso=writing_at.isoformat())
            yield ClassroomVisit(self._db, conn, user_id, session_id)
