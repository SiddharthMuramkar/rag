"""How much one learner may ask: far more than anyone learning would, and far less than a script would like."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from classroom.limits import ASKED_A_LOT, CAREFUL_A_DAY, QUESTIONS_A_DAY, QUESTIONS_AN_HOUR
from persistence.db import Database
from persistence.migrator import apply_migrations
from persistence.tutor_usage import AskedLately, count_careful, count_question
from tests._classroom_helpers import SIMPLER, Room, fake_model, open_room, reply_json

NOW = datetime(2026, 12, 23, 10, 40, tzinfo=UTC)
GOOD = reply_json("You can spend it, but it isn't yours.")


@pytest.fixture
def room() -> Room:
    return open_room()


def _has_asked(room: Room, questions: int, *, careful: int = 0) -> None:
    with room.app.state.db.transaction() as conn:
        for _ in range(questions):
            count_question(conn, room.learner, room.clock())
        for _ in range(careful):
            count_careful(conn, room.learner, room.clock())


def test_a_learner_who_asks_too_much_gets_the_written_explanation_and_no_model_is_paid(
    room: Room, monkeypatch: pytest.MonkeyPatch
) -> None:
    seen = fake_model(monkeypatch, GOOD)
    _has_asked(room, QUESTIONS_AN_HOUR - 1)
    assert room.ask(message="Is the loan mine?")[-1][0] == "final"
    assert len(seen) == 1

    frames = room.ask(message="And now?", step=2, client_turn_id="turn-2")
    assert [name for name, _ in frames] == ["ack", "error"]
    assert frames[-1][1] == {"code": "asked_a_lot", "message": ASKED_A_LOT, "simpler": SIMPLER[2]}
    assert len(seen) == 1

    room.clock.forward(hours=1)
    assert room.ask(message="And now?", step=2, client_turn_id="turn-3")[-1][0] == "final"


def test_a_whole_day_has_a_limit_too_and_it_wears_off(room: Room, monkeypatch: pytest.MonkeyPatch) -> None:
    fake_model(monkeypatch, GOOD)
    for _ in range(5):
        _has_asked(room, QUESTIONS_A_DAY // 5)
        room.clock.forward(hours=1)
    assert room.ask(message="Is the loan mine?")[-1][1]["code"] == "asked_a_lot"
    room.clock.forward(hours=24)
    assert room.ask(message="Is the loan mine?", client_turn_id="turn-2")[-1][0] == "final"


def test_someone_in_trouble_is_still_answered(room: Room, monkeypatch: pytest.MonkeyPatch) -> None:
    fake_model(monkeypatch, GOOD)
    _has_asked(room, QUESTIONS_AN_HOUR)
    assert room.ask(message="i lost my job and i can't pay my rent")[-1][0] == "final"


def test_after_a_day_of_careful_answers_the_quick_tutor_takes_over(room: Room, monkeypatch: pytest.MonkeyPatch) -> None:
    fake_model(monkeypatch, GOOD)
    _has_asked(room, CAREFUL_A_DAY - 1, careful=CAREFUL_A_DAY - 1)
    hard, quick = "Thinking this through…", "Thinking…"
    waits = [room.ask(message="", kind="deeper", client_turn_id=turn)[1][1]["message"] for turn in ("turn-1", "turn-2")]
    assert waits == [hard, quick]


def test_asking_the_same_question_again_after_a_lost_connection_still_works_at_the_limit(
    room: Room, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake_model(monkeypatch, GOOD)
    _has_asked(room, QUESTIONS_AN_HOUR - 1)
    first = room.ask(message="Is the loan mine?", client_turn_id="turn-1")
    again = room.ask(message="Is the loan mine?", client_turn_id="turn-1")
    assert again[-1] == first[-1]


def test_questions_are_added_up_by_the_hour_and_by_the_day(tmp_path: Path) -> None:
    db = Database(f"sqlite:///{tmp_path / 'usage.db'}")
    apply_migrations(db)

    def ask(when: datetime, who: str = "ana") -> AskedLately:
        with db.transaction() as conn:
            return count_question(conn, who, when)

    assert ask(NOW) == AskedLately(this_hour=1, today=1, careful_today=0)
    assert ask(NOW + timedelta(minutes=19)) == AskedLately(this_hour=2, today=2, careful_today=0)
    with db.transaction() as conn:
        count_careful(conn, "ana", NOW)
    assert ask(NOW + timedelta(minutes=20)) == AskedLately(this_hour=1, today=3, careful_today=1)
    assert ask(NOW + timedelta(hours=1), who="ben") == AskedLately(this_hour=1, today=1, careful_today=0)
    assert ask(NOW + timedelta(hours=24)) == AskedLately(this_hour=1, today=2, careful_today=0)


def test_many_questions_at_once_are_all_counted(tmp_path: Path) -> None:
    db = Database(f"sqlite:///{tmp_path / 'usage.db'}")
    apply_migrations(db)

    def ask(_: int) -> int:
        with db.transaction() as conn:
            return count_question(conn, "ana", NOW).this_hour

    with ThreadPoolExecutor(8) as pool:
        assert sorted(pool.map(ask, range(40))) == list(range(1, 41))
