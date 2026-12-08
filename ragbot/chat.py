"""Multi-turn chat: `ragbot chat`. A terminal loop over the same ask() core.

Seams: ``ChatSession.ask(question)`` and ``run_chat(settings, ...)``. History lives in memory for
one session only. Nothing is written to disk.
"""

from __future__ import annotations

import sys
from collections import deque
from collections.abc import Callable
from typing import TextIO

from ragbot.answer import Answer, Turn, ask
from ragbot.config import Settings, require_keys

HISTORY_TURNS = 6  # completed question and answer pairs carried into each new prompt
QUIT_WORDS = frozenset({"quit", "exit"})


class ChatSession:
    """Holds the bounded window of earlier turns for one chat. The oldest turn drops first."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._turns: deque[Turn] = deque(maxlen=HISTORY_TURNS)

    def ask(self, question: str, *, on_phase=None) -> Answer:
        answer = ask(question, settings=self._settings, history=tuple(self._turns), on_phase=on_phase)
        self._turns.append(Turn(question=question, answer=answer.text))
        return answer


def run_chat(
    settings: Settings,
    *,
    read: Callable[[str], str] | None = None,
    out: TextIO | None = None,
    err: TextIO | None = None,
) -> None:
    """Read questions until quit, then print each answer. Raises MissingKeyError before any turn."""
    read = read or input
    out = out if out is not None else sys.stdout
    require_keys(settings)
    session = ChatSession(settings)
    while True:
        try:
            question = read("you> ").strip()
        except (EOFError, KeyboardInterrupt):
            print(file=out)
            return
        if question.lower() in QUIT_WORDS:
            return
        answer = session.ask(question)
        print(answer.text, file=out)
