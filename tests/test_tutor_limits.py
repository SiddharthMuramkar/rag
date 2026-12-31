"""How much one learner may ask: far more than anyone learning would, and far less than a script would like."""

from __future__ import annotations

import asyncio
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import httpx
import pytest

from classroom.asking import PreparedAsk
from classroom.limits import (
    BREAKDOWNS_A_DAY,
    CAREFUL_A_DAY,
    CAREFUL_BREAKDOWNS_A_DAY,
    IN_TROUBLE_EXTRA_A_DAY,
    IN_TROUBLE_HELP,
    QUESTIONS_A_DAY,
    QUESTIONS_AN_HOUR,
    wait_message,
    within_reason,
)
from classroom.models import AskRequest, ClassroomTurn, TutorAnswer
from classroom.routing import Route
from classroom.stream import stream_reply
from persistence.db import Connection, Database
from persistence.migrator import apply_migrations
from persistence.turn_claims import (
    AdmissionPlan,
    acquire_turn_claim,
    complete_turn_claim,
    read_turn_claim,
    release_turn_claim,
)
from persistence.tutor_usage import AskedLately, read_usage, record_question, usage_for, usage_hour
from tests._classroom_helpers import FIRST, SECOND, SIMPLER, Room, fake_model, open_room, parse_sse, reply_json

NOW = datetime(2026, 12, 23, 10, 40, tzinfo=UTC)
GOOD = reply_json("You can spend it, but it isn't yours.")
DISTRESS = "i lost my job and i can't pay my rent"


@pytest.fixture
def room() -> Room:
    return open_room()


def _has_asked(room: Room, questions: int, *, careful: int = 0, extra: int = 0) -> None:
    with room.app.state.db.transaction() as conn:
        for i in range(questions):
            record_question(conn, room.learner, room.clock(), careful=i < careful)
        for _ in range(extra):
            record_question(conn, room.learner, room.clock(), extra=True)


def _usage(room: Room) -> AskedLately:
    with room.app.state.db.transaction() as conn:
        return usage_for(conn, room.learner, room.clock())


def test_a_learner_who_asks_too_much_gets_the_written_explanation_and_no_model_is_paid(
    room: Room, monkeypatch: pytest.MonkeyPatch
) -> None:
    seen = fake_model(monkeypatch, GOOD)
    _has_asked(room, QUESTIONS_AN_HOUR - 1)
    assert room.ask(message="Is the loan mine?")[-1][0] == "final"
    assert len(seen) == 1

    frames = room.ask(message="And now?", step=2, client_turn_id="turn-2")
    assert [name for name, _ in frames] == ["ack", "error"]
    assert frames[-1][1] == {
        "code": "asked_a_lot",
        "message": "That's more questions than I can answer at once. Ask me again in an hour. Your lesson still works.",
        "simpler": SIMPLER[2],
    }
    assert len(seen) == 1

    room.clock.forward(hours=1)
    assert room.ask(message="And now?", step=2, client_turn_id="turn-3")[-1][0] == "final"


def test_ten_refusals_do_not_increase_the_count(room: Room, monkeypatch: pytest.MonkeyPatch) -> None:
    seen = fake_model(monkeypatch, GOOD)
    _has_asked(room, QUESTIONS_AN_HOUR)
    for n in range(10):
        frames = room.ask(message=f"Try {n}?", client_turn_id=f"refused-{n}")
        assert frames[-1][1]["code"] == "asked_a_lot"
    assert len(seen) == 0
    assert _usage(room) == AskedLately(this_hour=QUESTIONS_AN_HOUR, today=QUESTIONS_AN_HOUR, careful_today=0)


def test_wait_wording_matches_on_the_hour_mid_hour_fifty_nine_and_daily_limit(
    room: Room, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake_model(monkeypatch, GOOD)
    at_limit = AskedLately(this_hour=QUESTIONS_AN_HOUR, today=QUESTIONS_AN_HOUR, careful_today=0)
    assert "Ask me again in an hour." in wait_message(at_limit, datetime(2026, 12, 23, 10, 0, tzinfo=UTC))
    assert "Ask me again in about 20 minutes." in wait_message(at_limit, datetime(2026, 12, 23, 10, 40, tzinfo=UTC))
    assert "Ask me again in a minute." in wait_message(at_limit, datetime(2026, 12, 23, 10, 59, tzinfo=UTC))
    at_daily = AskedLately(this_hour=10, today=QUESTIONS_A_DAY, careful_today=0)
    assert "Ask me again tomorrow." in wait_message(at_daily, datetime(2026, 12, 23, 10, 59, tzinfo=UTC))

    _has_asked(room, QUESTIONS_AN_HOUR)
    room.clock.now = datetime(2026, 12, 1, 9, 0, tzinfo=UTC)
    assert "Ask me again in an hour." in room.ask(message="Now?", client_turn_id="t0")[-1][1]["message"]
    room.clock.now = datetime(2026, 12, 1, 9, 40, tzinfo=UTC)
    assert "Ask me again in about 20 minutes." in room.ask(message="Now?", client_turn_id="t40")[-1][1]["message"]
    room.clock.now = datetime(2026, 12, 1, 9, 59, tzinfo=UTC)
    assert "Ask me again in a minute." in room.ask(message="Now?", client_turn_id="t59")[-1][1]["message"]


def test_a_whole_day_has_a_limit_too_and_it_wears_off(room: Room, monkeypatch: pytest.MonkeyPatch) -> None:
    fake_model(monkeypatch, GOOD)
    for _ in range(5):
        _has_asked(room, QUESTIONS_A_DAY // 5)
        room.clock.forward(hours=1)
    refused = room.ask(message="Is the loan mine?")[-1][1]
    assert refused["code"] == "asked_a_lot" and "Ask me again tomorrow." in refused["message"]
    assert _usage(room).today == QUESTIONS_A_DAY
    room.clock.forward(hours=24)
    assert room.ask(message="Is the loan mine?", client_turn_id="turn-2")[-1][0] == "final"


def test_someone_in_trouble_gets_ten_extra_replies_then_kind_help_and_never_a_refusal(
    room: Room, monkeypatch: pytest.MonkeyPatch
) -> None:
    seen = fake_model(monkeypatch, GOOD)
    _has_asked(room, QUESTIONS_AN_HOUR)

    for n in range(IN_TROUBLE_EXTRA_A_DAY):
        frames = room.ask(message=DISTRESS, client_turn_id=f"upset-{n}")
        assert frames[-1][0] == "final"
    assert len(seen) == IN_TROUBLE_EXTRA_A_DAY
    assert _usage(room) == AskedLately(
        this_hour=QUESTIONS_AN_HOUR, today=QUESTIONS_AN_HOUR, careful_today=0, extra_today=IN_TROUBLE_EXTRA_A_DAY
    )

    # Past the 10 extra tutor replies: fixed, kind help pointing to real people; zero model call, never "asked_a_lot".
    capped = room.ask(message=DISTRESS, client_turn_id="upset-capped")
    assert [name for name, _ in capped] == ["ack", "final"]
    assert capped[-1][1]["turn"]["answer"]["say"] == list(IN_TROUBLE_HELP)
    assert "more questions" not in " ".join(capped[-1][1]["turn"]["answer"]["say"]).lower()
    assert len(seen) == IN_TROUBLE_EXTRA_A_DAY
    assert _usage(room).extra_today == IN_TROUBLE_EXTRA_A_DAY

    # Replaying the same turn id returns the same fixed reply cleanly.
    replayed = room.ask(message=DISTRESS, client_turn_id="upset-capped")
    assert replayed[-1] == capped[-1] and len(seen) == IN_TROUBLE_EXTRA_A_DAY


def test_after_a_day_of_careful_answers_the_quick_tutor_takes_over(room: Room, monkeypatch: pytest.MonkeyPatch) -> None:
    fake_model(monkeypatch, GOOD)
    _has_asked(room, CAREFUL_A_DAY - 1, careful=CAREFUL_A_DAY - 1)
    hard, quick = "Thinking this through…", "Thinking…"
    waits = [room.ask(message="", kind="deeper", client_turn_id=turn)[1][1]["message"] for turn in ("turn-1", "turn-2")]
    assert waits == [hard, quick]


def test_same_client_turn_id_sent_twice_counts_once_completed_and_inflight(
    room: Room, monkeypatch: pytest.MonkeyPatch
) -> None:
    seen = fake_model(monkeypatch, GOOD)
    first = room.ask(message="Is the loan mine?", client_turn_id="turn-1")
    again = room.ask(message="Is the loan mine?", client_turn_id="turn-1")
    assert again[-1] == first[-1] and len(seen) == 1
    assert _usage(room) == AskedLately(this_hour=1, today=1, careful_today=0)

    # Also safe right at the limit.
    _has_asked(room, QUESTIONS_AN_HOUR - 1)
    at_limit_replay = room.ask(message="Is the loan mine?", client_turn_id="turn-1")
    assert at_limit_replay[-1] == first[-1] and _usage(room).this_hour == QUESTIONS_AN_HOUR


def test_concurrent_requests_with_same_turn_id_count_once_over_http(
    room: Room, monkeypatch: pytest.MonkeyPatch
) -> None:
    gate = asyncio.Event()
    seen = fake_model(monkeypatch, GOOD, before=gate.wait)

    async def _run() -> None:
        transport = httpx.ASGITransport(app=room.app)
        payload = {"step": 1, "kind": "ask", "message": "Is the loan mine?", "client_turn_id": "turn-dup"}
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            reqs = [
                asyncio.create_task(client.post(f"/api/classroom/{FIRST}/ask", headers=room.headers, json=payload))
                for _ in range(5)
            ]
            while not seen:
                await asyncio.sleep(0.01)
            gate.set()
            responses = await asyncio.gather(*reqs)
        assert all(r.status_code == 200 for r in responses)
        finals = [parse_sse(r.text)[-1][1]["turn"] for r in responses]
        assert all(turn == finals[0] for turn in finals)

    asyncio.run(asyncio.wait_for(_run(), timeout=20))
    assert len(seen) == 1
    assert _usage(room) == AskedLately(this_hour=1, today=1, careful_today=0)


def test_inflight_direct_double_prepare_counts_once(room: Room, monkeypatch: pytest.MonkeyPatch) -> None:
    seen = fake_model(monkeypatch, GOOD)

    def _prepare() -> PreparedAsk:
        req = AskRequest.model_validate({"step": 1, "message": "Is it mine?", "client_turn_id": "turn-direct"})
        prepared = room.service.prepare_ask(user_id=room.learner, session_id=FIRST, request=req)
        assert isinstance(prepared, PreparedAsk)
        return prepared

    async def _read() -> str:
        return "".join([frame async for frame in stream_reply(room.service, _prepare())])

    async def _both() -> tuple[str, str, str]:
        return await asyncio.gather(_read(), _read(), _read())

    one, two, three = asyncio.run(_both())
    assert one == two == three and len(seen) == 1
    assert _usage(room) == AskedLately(this_hour=1, today=1, careful_today=0)


def test_locked_lesson_does_not_count_against_usage(room: Room) -> None:
    res = room.client.post(
        f"/api/classroom/{SECOND}/ask",
        headers=room.headers,
        json={"step": 1, "kind": "ask", "message": "Can I ask here?", "client_turn_id": "locked-1"},
    )
    assert res.status_code == 403
    assert _usage(room) == AskedLately(this_hour=0, today=0, careful_today=0)


def test_questions_are_added_up_by_the_hour_and_by_the_day(tmp_path: Path) -> None:
    db = Database(f"sqlite:///{tmp_path / 'usage.db'}")
    apply_migrations(db)

    def ask(when: datetime, who: str = "ana", *, careful: bool = False, extra: bool = False) -> AskedLately:
        with db.transaction() as conn:
            return record_question(conn, who, when, careful=careful, extra=extra)

    assert ask(NOW) == AskedLately(this_hour=1, today=1, careful_today=0, extra_today=0)
    assert ask(NOW + timedelta(minutes=19), careful=True) == AskedLately(
        this_hour=2, today=2, careful_today=1, extra_today=0
    )
    assert ask(NOW + timedelta(minutes=20)) == AskedLately(this_hour=1, today=3, careful_today=1, extra_today=0)
    assert ask(NOW + timedelta(minutes=25), extra=True) == AskedLately(
        this_hour=1, today=3, careful_today=1, extra_today=1
    )
    assert ask(NOW + timedelta(hours=1), who="ben") == AskedLately(this_hour=1, today=1, careful_today=0, extra_today=0)
    assert ask(NOW + timedelta(hours=24)) == AskedLately(this_hour=1, today=2, careful_today=0, extra_today=1)


def test_fifty_concurrent_requests_count_accurately_and_enforce_limit_on_sqlite(tmp_path: Path) -> None:
    db = Database(f"sqlite:///{tmp_path / 'usage.db'}")
    apply_migrations(db)

    def bump(_: int) -> int:
        with db.transaction() as conn:
            return record_question(conn, "ana", NOW).this_hour

    with ThreadPoolExecutor(16) as pool:
        assert sorted(pool.map(bump, range(50))) == list(range(1, 51))

    # Full prepare_ask race right across the hourly boundary on file-backed SQLite: 50 threads, only 10 slots left.
    file_room = open_room(dsn=f"sqlite:///{tmp_path / 'race.db'}")
    _has_asked(file_room, QUESTIONS_AN_HOUR - 10)

    def attempt(n: int) -> bool:
        req = AskRequest.model_validate({"step": 1, "message": f"Question {n}?", "client_turn_id": f"race-{n}"})
        prepared = file_room.service.prepare_ask(user_id=file_room.learner, session_id=FIRST, request=req)
        assert isinstance(prepared, PreparedAsk)
        return prepared.refusal is None

    with ThreadPoolExecutor(16) as pool:
        admitted = list(pool.map(attempt, range(50)))
    assert sum(admitted) == 10
    assert _usage(file_room) == AskedLately(this_hour=QUESTIONS_AN_HOUR, today=QUESTIONS_AN_HOUR, careful_today=0)


def test_postgres_read_usage_acquires_advisory_lock_before_reading() -> None:
    executed: list[tuple[str, tuple[Any, ...]]] = []

    class _FakeCursor:
        description = (
            ("this_hour",),
            ("today",),
            ("careful_today",),
            ("extra_today",),
            ("breakdowns_today",),
            ("careful_breakdowns_today",),
        )

        def execute(self, sql: str, params: tuple[Any, ...]) -> None:
            executed.append((sql, params))

        def fetchone(self) -> tuple[int, int, int, int, int, int]:
            return (5, 12, 2, 1, 4, 2)

    class _FakeRaw:
        def cursor(self) -> _FakeCursor:
            return _FakeCursor()

    conn = Connection(_FakeRaw(), "postgres")
    asked = read_usage(conn, "user.pg", NOW)
    assert asked == AskedLately(
        this_hour=5, today=12, careful_today=2, extra_today=1, breakdowns_today=4, careful_breakdowns_today=2
    )
    assert any("pg_advisory_xact_lock" in sql and params == ("usage:user.pg",) for sql, params in executed)
    lock_idx = next(i for i, (sql, _) in enumerate(executed) if "pg_advisory_xact_lock" in sql)
    select_idx = next(i for i, (sql, _) in enumerate(executed) if "FROM tutor_usage" in sql)
    assert lock_idx < select_idx


def test_stale_claim_takeover_reuses_usage_slot_and_fences_dead_worker(
    room: Room, monkeypatch: pytest.MonkeyPatch
) -> None:
    seen = fake_model(monkeypatch, GOOD)
    scope = f"lesson:{FIRST}"
    # Simulate Worker A claiming and counting the question, then dying before completing it.
    first = acquire_turn_claim(
        room.app.state.db,
        user_id=room.learner,
        stream_scope=scope,
        client_turn_id="stale-1",
        now=room.clock(),
        ttl_seconds=60.0,
        plan_for=lambda _asked: AdmissionPlan(admit=True),
    )
    assert first.kind == "claimed" and first.owner_token is not None
    dead_owner = first.owner_token
    assert _usage(room) == AskedLately(this_hour=1, today=1, careful_today=0)

    # Advance past the claim TTL so Worker B takes over the expired slot without double-counting.
    room.clock.forward(seconds=65)
    frames = room.ask(message="Is the loan mine?", client_turn_id="stale-1")
    assert frames[-1][0] == "final" and len(seen) == 1
    assert _usage(room) == AskedLately(this_hour=1, today=1, careful_today=0)

    # Dead Worker A waking up late cannot overwrite or delete Worker B's completed claim.
    assert (
        complete_turn_claim(
            room.app.state.db,
            user_id=room.learner,
            stream_scope=scope,
            client_turn_id="stale-1",
            owner_token=dead_owner,
            turn_json="{}",
            now=room.clock(),
        )
        is False
    )
    assert (
        release_turn_claim(
            room.app.state.db,
            user_id=room.learner,
            stream_scope=scope,
            client_turn_id="stale-1",
            owner_token=dead_owner,
            now=room.clock(),
        )
        is False
    )
    claim = read_turn_claim(room.app.state.db, user_id=room.learner, stream_scope=scope, client_turn_id="stale-1")
    assert claim is not None and claim.status == "completed" and claim.owner_token != dead_owner


def test_failed_reply_releases_claim_and_refunds_usage_for_retry(room: Room, monkeypatch: pytest.MonkeyPatch) -> None:
    fake_model(monkeypatch, error=RuntimeError("provider down"))
    failed = room.ask(message="Is the loan mine?", client_turn_id="retry-me")
    assert failed[-1][0] == "error" and failed[-1][1]["code"] == "tutor_unavailable"
    assert _usage(room) == AskedLately(this_hour=0, today=0, careful_today=0)
    assert (
        read_turn_claim(
            room.app.state.db, user_id=room.learner, stream_scope=f"lesson:{FIRST}", client_turn_id="retry-me"
        )
        is None
    )

    seen = fake_model(monkeypatch, GOOD)
    succeeded = room.ask(message="Is the loan mine?", client_turn_id="retry-me")
    assert succeeded[-1][0] == "final" and len(seen) == 1
    assert _usage(room) == AskedLately(this_hour=1, today=1, careful_today=0)


def test_joined_inflight_polls_until_other_worker_completes_or_releases(
    room: Room, monkeypatch: pytest.MonkeyPatch
) -> None:
    from classroom import stream as classroom_stream

    monkeypatch.setattr(classroom_stream, "POLL_INTERVAL_S", 0.01)
    scope = f"lesson:{FIRST}"
    # Worker A holds an active DB claim for "remote-done" (no in-memory _WRITING entry in this process).
    claim_done = acquire_turn_claim(
        room.app.state.db,
        user_id=room.learner,
        stream_scope=scope,
        client_turn_id="remote-done",
        now=room.clock(),
        ttl_seconds=60.0,
        plan_for=lambda _asked: AdmissionPlan(admit=True),
    )
    assert claim_done.kind == "claimed" and claim_done.owner_token is not None
    expected_turn = ClassroomTurn(
        turn_id="turn.remote",
        client_turn_id="remote-done",
        step=1,
        kind="ask",
        question="Is the loan mine?",
        answer=TutorAnswer(say=["Answered on Worker A."]),
        created_at=room.clock(),
    )

    async def _poll_then_complete() -> list[tuple[str, dict[str, Any]]]:
        transport = httpx.ASGITransport(app=room.app)
        payload = {"step": 1, "kind": "ask", "message": "Is the loan mine?", "client_turn_id": "remote-done"}
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            task = asyncio.create_task(client.post(f"/api/classroom/{FIRST}/ask", headers=room.headers, json=payload))
            await asyncio.sleep(0.05)
            assert complete_turn_claim(
                room.app.state.db,
                user_id=room.learner,
                stream_scope=scope,
                client_turn_id="remote-done",
                owner_token=claim_done.owner_token or "",
                turn_json=expected_turn.model_dump_json(),
                now=room.clock(),
            )
            resp = await task
        assert resp.status_code == 200
        return parse_sse(resp.text)

    frames = asyncio.run(asyncio.wait_for(_poll_then_complete(), timeout=10))
    assert [name for name, _ in frames] == ["ack", "status", "final"]
    assert frames[-1][1]["turn"]["answer"]["say"] == ["Answered on Worker A."]
    assert _usage(room) == AskedLately(this_hour=1, today=1, careful_today=0)

    # Worker A holds an active DB claim for "remote-fail" and then releases it on failure -> Worker B gets error.
    claim_fail = acquire_turn_claim(
        room.app.state.db,
        user_id=room.learner,
        stream_scope=scope,
        client_turn_id="remote-fail",
        now=room.clock(),
        ttl_seconds=60.0,
        plan_for=lambda _asked: AdmissionPlan(admit=True),
    )
    assert claim_fail.kind == "claimed" and claim_fail.owner_token is not None

    async def _poll_then_release() -> list[tuple[str, dict[str, Any]]]:
        transport = httpx.ASGITransport(app=room.app)
        payload = {"step": 1, "kind": "ask", "message": "Is the loan mine?", "client_turn_id": "remote-fail"}
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            task = asyncio.create_task(client.post(f"/api/classroom/{FIRST}/ask", headers=room.headers, json=payload))
            await asyncio.sleep(0.05)
            assert release_turn_claim(
                room.app.state.db,
                user_id=room.learner,
                stream_scope=scope,
                client_turn_id="remote-fail",
                owner_token=claim_fail.owner_token or "",
                now=room.clock(),
            )
            resp = await task
        assert resp.status_code == 200
        return parse_sse(resp.text)

    failed_frames = asyncio.run(asyncio.wait_for(_poll_then_release(), timeout=10))
    assert failed_frames[-1][0] == "error" and failed_frames[-1][1]["code"] == "tutor_unavailable"
    assert _usage(room) == AskedLately(this_hour=1, today=1, careful_today=0)
    assert usage_hour(room.clock()) == "2026-12-01T09"


def test_breakdown_daily_caps_and_collision_precedence() -> None:
    flash_bd = Route(call_site="tutor", word_limit=70, lost=False, breakdown=True)
    kimi_bd = Route(call_site="tutor_deep", word_limit=130, lost=True, breakdown=True)

    # Under caps: unchanged.
    ok = within_reason(
        kimi_bd,
        AskedLately(this_hour=1, today=5, careful_today=5, breakdowns_today=10, careful_breakdowns_today=7),
    )
    assert ok == kimi_bd

    # breakdowns_today >= 40 on Flash breakdown -> downgrades to Flash prose.
    bd_cap_flash = within_reason(flash_bd, AskedLately(1, 40, 0, breakdowns_today=BREAKDOWNS_A_DAY))
    assert (bd_cap_flash.call_site, bd_cap_flash.breakdown) == ("tutor", False)

    # breakdowns_today >= 40 on Kimi breakdown with careful_today < 30 -> Kimi prose.
    bd_cap_kimi = within_reason(kimi_bd, AskedLately(1, 40, 5, breakdowns_today=BREAKDOWNS_A_DAY))
    assert (bd_cap_kimi.call_site, bd_cap_kimi.word_limit, bd_cap_kimi.breakdown) == ("tutor_deep", 130, False)

    # breakdowns_today >= 40 AND careful_today >= 30 -> Flash prose.
    both_cap = within_reason(kimi_bd, AskedLately(1, 40, CAREFUL_A_DAY, breakdowns_today=BREAKDOWNS_A_DAY))
    assert (both_cap.call_site, both_cap.breakdown) == ("tutor", False)

    # breakdowns_today < 40 AND careful_breakdowns_today >= 8 -> downgrades Kimi breakdown to Flash breakdown.
    cb_cap = within_reason(
        kimi_bd,
        AskedLately(1, 10, 8, breakdowns_today=10, careful_breakdowns_today=CAREFUL_BREAKDOWNS_A_DAY),
    )
    assert (cb_cap.call_site, cb_cap.breakdown) == ("tutor", True)

    # breakdowns_today < 40 AND careful_today >= 30 -> downgrades Kimi breakdown to Flash breakdown.
    c_cap = within_reason(
        kimi_bd,
        AskedLately(1, 35, CAREFUL_A_DAY, breakdowns_today=10, careful_breakdowns_today=2),
    )
    assert (c_cap.call_site, c_cap.breakdown) == ("tutor", True)


def test_breakdown_usage_record_refund_and_stale_takeover_slot_8(room: Room) -> None:
    from classroom.admission import admit_ask

    scope = f"lesson:{FIRST}"
    # Seed 7 careful breakdowns so slot #8 is the final careful breakdown allowed today.
    with room.app.state.db.transaction() as conn:
        for _ in range(CAREFUL_BREAKDOWNS_A_DAY - 1):
            record_question(conn, room.learner, room.clock(), careful=True, breakdown=True)
    assert _usage(room).careful_breakdowns_today == 7

    # Worker A claims slot #8 (is_careful=True, is_breakdown=True) and dies before finishing.
    first = acquire_turn_claim(
        room.app.state.db,
        user_id=room.learner,
        stream_scope=scope,
        client_turn_id="bd-slot-8",
        now=room.clock(),
        ttl_seconds=60.0,
        plan_for=lambda _asked: AdmissionPlan(admit=True, careful=True, breakdown=True),
    )
    assert first.kind == "claimed" and first.owner_token is not None
    assert _usage(room).breakdowns_today == 8 and _usage(room).careful_breakdowns_today == 8

    # Worker B takes over after TTL via admit_ask; reclaimed slot #8 must NOT falsely downgrade to Flash!
    from classroom.ask_prep import prepare_lesson_ask

    room.clock.forward(seconds=65)
    req = AskRequest.model_validate(
        {"step": 1, "kind": "ask", "message": "I still don't get it", "client_turn_id": "bd-slot-8"}
    )
    course = room.service._courses[room.service._sessions[FIRST].track_id]
    with room.app.state.db.transaction() as conn:
        ask = prepare_lesson_ask(
            conn,
            room.service._lessons,
            course,
            FIRST,
            room.learner,
            req,
            now=room.clock(),
            catalog=room.service._catalog,
        )
    admitted = admit_ask(room.app.state.db, ask, now=room.clock())
    assert isinstance(admitted, PreparedAsk)
    assert admitted.facts.route.call_site == "tutor_deep"
    assert admitted.facts.route.breakdown is True
    assert _usage(room).breakdowns_today == 8 and _usage(room).careful_breakdowns_today == 8

    # If Worker B fails and releases the claim, both breakdown counters are cleanly refunded back to 7.
    assert release_turn_claim(
        room.app.state.db,
        user_id=room.learner,
        stream_scope=scope,
        client_turn_id="bd-slot-8",
        owner_token=admitted.claim_owner or "",
        now=room.clock(),
    )
    assert _usage(room).breakdowns_today == 7 and _usage(room).careful_breakdowns_today == 7
