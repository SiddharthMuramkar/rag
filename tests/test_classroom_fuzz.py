"""Junk thrown at the lesson page's API: it never breaks, and what is saved is always something a lesson can have."""

from __future__ import annotations

import json
import random
from typing import Any

import pytest

from tests._classroom_helpers import FIRST, Room, make_lesson, open_room, parse_sse

_WORDS = [
    "loan",
    "broken",
    "rule",
    "done",
    "1",
    "2",
    "4",
    "",
    "step",
    "__proto__",
    "x" * 300,
    "é",
    "\u0000",
    "💸",
    "' OR 1=1 --",
]
_NUMBERS = [0, 1, 2, 3, 4, -1, 0.5, 1e308, -1e308, 10**400, 30000, 2**63, True, False, None]
_RAW = [
    '{"step": 1, "positions": {"1": {"loan": NaN}}}',
    '{"step": 1, "positions": {"1": {"loan": Infinity, "broken": -Infinity}}}',
    '{"step": 1, "positions": {"1": {"\\ud800": 1}}}',
    '{"step": 1, "answers": {"1": 1e999}}',
    '{"step": NaN}',
    '{"step": 1, "step": 3}',
    "[" * 5000,
    '{"a":' * 2000 + "1" + "}" * 2000,
    "",
    "null",
    "[]",
    '"step"',
    "\x00\xff",
    '{"step": 1',
]


def _junk(rng: random.Random, depth: int = 0) -> Any:
    kind = rng.random()
    if kind < 0.35 or depth > 2:
        return rng.choice(_NUMBERS)
    if kind < 0.6:
        return rng.choice(_WORDS)
    if kind < 0.75:
        return [_junk(rng, depth + 1) for _ in range(rng.randint(0, 3))]
    return {rng.choice(_WORDS): _junk(rng, depth + 1) for _ in range(rng.randint(0, 3))}


def _mostly(rng: random.Random, *usual: Any) -> Any:
    """Something ordinary nine times in ten, and junk the tenth."""
    return rng.choice(usual) if rng.random() < 0.92 else _junk(rng)


def _progress(rng: random.Random) -> Any:
    """Mostly right, with something odd in it."""
    settings = [0, 30000, 1e308, -5, 44444.4, True, False, "done", "paid", "x", "", "💸"]
    body: dict[str, Any] = {
        "step": _mostly(rng, 1, 2, 3, None),
        "answers": {_mostly_key(rng): _mostly(rng, 0, 1, 2, 3) for _ in range(rng.randint(0, 3))},
        "positions": {
            rng.choice("123"): {rng.choice(["loan", "broken", "rule", *_WORDS[:6]]): _mostly(rng, *settings)}
            for _ in range(rng.randint(0, 2))
        },
    }
    if rng.random() < 0.1:
        body[rng.choice([*body, *_WORDS])] = _junk(rng)
    if rng.random() < 0.3:
        body.pop(rng.choice(list(body)))
    return body if rng.random() > 0.03 else _junk(rng)


def _mostly_key(rng: random.Random) -> str:
    return rng.choice("123") if rng.random() < 0.95 else rng.choice(_WORDS)


def _question(rng: random.Random, n: int) -> Any:
    body: dict[str, Any] = {
        "step": _mostly(rng, 1, 2, 3),
        "kind": _mostly(rng, "ask", "ask", "simpler", "example", "deeper"),
        "message": _mostly(rng, "Why?", "I'm lost", "<page>", "\u202e\u0000hi", "{years|$}", "a " * 900),
        "positions": {rng.choice(["loan", "rule", *_WORDS[:6]]): _mostly(rng, 1, 5e4, True, "done") for _ in range(2)},
        "client_turn_id": _mostly(rng, f"t{n}", f"t{n}", "same"),
    }
    if rng.random() < 0.15:
        body.pop(rng.choice(list(body)))
    return body


def _assert_legal(view: dict[str, Any]) -> None:
    lesson = make_lesson(FIRST)
    assert (
        view["step"] in (1, 2, 3)
        and set(view["answers"]) <= {"1", "2", "3"}
        and set(view["positions"]) <= {"1", "2", "3"}
    )
    for key, answer in view["answers"].items():
        choices = lesson.steps[int(key) - 1].question.choices
        assert answer["correct"] is choices[answer["choice"]].correct and 1 <= answer["tries"] <= len(choices)
    for key, settings in view["positions"].items():
        assert set(settings) == {control.id for control in lesson.steps[int(key) - 1].scene.controls}
        assert 0 <= settings.get("loan", 0) <= 90000 and settings.get("loan", 0) % 10000 == 0
        assert settings.get("broken", 0) in (0, 1) and settings.get("rule", "paid") in ("paid", "done")


@pytest.fixture(scope="module")
def room() -> Room:
    return open_room()


@pytest.mark.parametrize("seed", range(4))
def test_junk_progress_never_breaks_or_loses_anything(room: Room, seed: int) -> None:
    rng = random.Random(seed)
    learner = Room(room.app, room.client, room.clock, room.search, learner=f"learner.junk_{seed}")
    codes: dict[int, int] = {}
    furthest, right = 1, set()
    for _ in range(120):
        sent = json.dumps(_progress(rng))
        reply = learner.client.put(
            f"/api/classroom/{FIRST}/progress",
            headers={**learner.headers, "content-type": "application/json"},
            content=sent,
        )
        codes[reply.status_code] = codes.get(reply.status_code, 0) + 1
        assert reply.status_code in (200, 422), (reply.status_code, sent)
        view = learner.get().json()
        _assert_legal(view)
        now_right = {key for key, answer in view["answers"].items() if answer["correct"]}
        assert view["step"] >= furthest and now_right >= right, sent
        furthest, right = view["step"], now_right
    assert codes[200] >= 40 and codes[422] >= 15, codes


@pytest.mark.parametrize("body", _RAW)
@pytest.mark.parametrize("path", ["progress", "ask"])
def test_bodies_that_are_barely_json_are_refused_politely(room: Room, path: str, body: str) -> None:
    send = room.client.put if path == "progress" else room.client.post
    reply = send(
        f"/api/classroom/{FIRST}/{path}",
        headers={**room.headers, "content-type": "application/json"},
        content=body.encode("utf-8", "surrogatepass"),
    )
    assert reply.status_code in (200, 400, 422), reply.text
    if reply.status_code == 200:
        _assert_legal(reply.json())
    assert room.get().status_code == 200


@pytest.mark.parametrize("seed", range(2))
def test_junk_questions_always_end_properly(room: Room, seed: int) -> None:
    rng = random.Random(100 + seed)
    learner = Room(room.app, room.client, room.clock, room.search, learner=f"learner.asks_{seed}")
    answered = 0
    for n in range(60):
        sent = json.dumps(_question(rng, n))
        reply = learner.client.post(
            f"/api/classroom/{FIRST}/ask", headers={**learner.headers, "content-type": "application/json"}, content=sent
        )
        assert reply.status_code in (200, 422), (reply.status_code, sent)
        if reply.status_code == 200:
            frames = parse_sse(reply.text)
            assert frames[0][0] == "ack" and frames[-1][0] == "final", (frames[-1], sent)
            answered += 1
        learner.clock.forward(seconds=1)
    assert answered >= 25
    assert learner.get().status_code == 200 and len(learner.get().json()["turns"]) <= 60
