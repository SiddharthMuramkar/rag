"""Multi-turn chat: `ragbot chat`. A terminal loop over the same ask() core.

Seams: ``ChatSession.ask(question)`` and ``run_chat(settings, ...)``. History lives in memory for
one session only. Nothing is written to disk.
"""

from __future__ import annotations

from collections import deque

from ragbot.answer import Answer, Turn, ask
from ragbot.config import Settings

HISTORY_TURNS = 6  # completed question and answer pairs carried into each new prompt


class ChatSession:
    """Holds the bounded window of earlier turns for one chat. The oldest turn drops first."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._turns: deque[Turn] = deque(maxlen=HISTORY_TURNS)

    def ask(self, question: str, *, on_phase=None) -> Answer:
        answer = ask(question, settings=self._settings, history=tuple(self._turns), on_phase=on_phase)
        self._turns.append(Turn(question=question, answer=answer.text))
        return answer
