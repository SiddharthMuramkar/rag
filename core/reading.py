"""Whether somebody has read a lesson to its end, whichever version of it they read.

Every lesson has three steps. Until December 2026 the lessons of courses 2 to 7 had three parts with other names, and
what people read then still counts.
"""

from __future__ import annotations

from collections.abc import Collection

from core.domain import BeatId, SessionId

STEPS = (1, 2, 3)
_OLDER_PARTS = ("01_framing", "02_mechanics", "03_synthesis")


def step_id(session_id: SessionId, step: int) -> BeatId:
    """What the progress tables call one step of a lesson."""
    return f"beat.{session_id.removeprefix('session.')}.rung_{step}"


def read_every_part(session_id: SessionId, done: Collection[BeatId]) -> bool:
    """Whether every step of the lesson is behind them, or every part of the lesson as it used to be."""
    steps = {step_id(session_id, step) for step in STEPS}
    older = {f"beat.{session_id.removeprefix('session.')}_{part}" for part in _OLDER_PARTS}
    return steps <= set(done) or older <= set(done)
