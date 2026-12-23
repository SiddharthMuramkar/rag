"""Where each learner is in each lesson. One table for every version of the course, so nobody loses their place."""

from __future__ import annotations

import json
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict

from core.domain import BeatId, SessionId, UserId
from core.reading import read_every_part
from persistence.db import Database

_PLACE_SQL = (
    "SELECT session_id, current_beat_id, completed_beat_ids_json, visual_state_json, updated_at "
    "FROM lesson_progress WHERE user_id = ?"
)


class LessonPlace(BaseModel):
    """One learner's place in one lesson."""

    model_config = ConfigDict(extra="forbid")

    session_id: SessionId
    current_step_id: BeatId
    read_to_the_end: bool
    updated_at: datetime


def reached_the_end(visual_state_json: Any) -> bool:
    """Whether the end was reached at any time. The column's name is from an older lesson page, which kept it there."""
    ladder = json.loads(str(visual_state_json or "{}")).get("ladder")
    return isinstance(ladder, dict) and bool(ladder.get("wrap_up_reached"))


def _place_from_row(row: dict[str, Any]) -> LessonPlace:
    session_id = str(row["session_id"])
    done = json.loads(str(row["completed_beat_ids_json"]))
    return LessonPlace(
        session_id=session_id,
        current_step_id=str(row["current_beat_id"]),
        read_to_the_end=reached_the_end(row["visual_state_json"]) or read_every_part(session_id, done),
        updated_at=datetime.fromisoformat(str(row["updated_at"])),
    )


def list_lesson_places(db: Database, *, user_id: UserId) -> dict[SessionId, LessonPlace]:
    """This learner's place in every lesson they have ever opened."""
    with db.transaction() as conn:
        places = [_place_from_row(row) for row in conn.fetch_all(_PLACE_SQL, (user_id,))]
    return {place.session_id: place for place in places}


def has_read_to_the_end(db: Database, *, user_id: UserId, session_id: SessionId) -> bool:
    """Whether this learner has been through the whole lesson, in this version or an earlier one."""
    with db.transaction() as conn:
        row = conn.fetch_one(f"{_PLACE_SQL} AND session_id = ?", (user_id, session_id))
    return row is not None and _place_from_row(row).read_to_the_end
