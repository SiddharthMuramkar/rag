"""The conversation about one company: how it is kept, and what the tutor is told about the page it happens on."""

from __future__ import annotations

import logging
from collections.abc import Sequence
from dataclasses import dataclass, field
from typing import Any

from pydantic import ValidationError

from classroom.asking import AskedPage, readable_turns
from classroom.context import load_prompt
from core.domain import LabSessionState, TickerSymbol
from labs.models import LabAskRequest, LabTalk
from labs.practice import Practice
from persistence.classroom import SavedTurn

_LOGGER = logging.getLogger(__name__)
_KEY = "talk"  # its own corner of the saved row, so what older versions kept there stays as it was
MOST_TURNS_KEPT = 40


@dataclass(frozen=True)
class Talk:
    """The questions and replies so far, on the steps and about the decision."""

    ticker: TickerSymbol
    steps: list[SavedTurn] = field(default_factory=list)
    decision: list[SavedTurn] = field(default_factory=list)

    def shown(self) -> LabTalk:
        """The same, as the page shows it."""
        return LabTalk(ticker=self.ticker, steps=readable_turns(self.steps), decision=readable_turns(self.decision))

    def answered(self, client_turn_id: str) -> SavedTurn | None:
        """The reply this question already got, if it did."""
        return next((turn for turn in [*self.steps, *self.decision] if turn.client_turn_id == client_turn_id), None)

    def about(self, request: LabAskRequest) -> list[SavedTurn]:
        """The part of the conversation a question belongs to."""
        return self.decision if request.calls else self.steps

    def saved_in(self, state: LabSessionState) -> dict[str, Any]:
        """The row's contents with this conversation in it."""
        kept = {
            "steps": [turn.model_dump(mode="json") for turn in self.steps[-MOST_TURNS_KEPT:]],
            "decision": [turn.model_dump(mode="json") for turn in self.decision[-MOST_TURNS_KEPT:]],
        }
        return {**state.visual_state, _KEY: {"ticker": self.ticker, **kept}}


def read_talk(state: LabSessionState | None, ticker: TickerSymbol | None = None) -> Talk | None:
    """The saved conversation. With a ticker, always one about that company: a new one if they talked about another."""
    kept = state.visual_state.get(_KEY) if state is not None else None
    kept = kept if isinstance(kept, dict) else {}
    about = str(kept.get("ticker", ""))
    if not about or (ticker is not None and about != ticker):
        return Talk(ticker) if ticker is not None else None
    return Talk(about, steps=_readable(kept.get("steps")), decision=_readable(kept.get("decision")))


def _readable(rows: Any) -> list[SavedTurn]:
    """The turns this version can read. A damaged one is reported and left out."""
    turns = []
    for row in rows if isinstance(rows, list) else []:
        try:
            turns.append(SavedTurn.model_validate(row))
        except ValidationError:
            _LOGGER.exception("LAB_TURN_UNREADABLE: skipped one")
    return turns


def page_for(practice: Practice, title: str, request: LabAskRequest, earlier: Sequence[SavedTurn]) -> AskedPage:
    """What the learner is looking at, for the tutor."""
    return AskedPage(
        step=practice.steps[request.step - 1],
        instructions=f"{load_prompt()}\n\n{_card(practice, title, request)}",
        positions=request.positions,
        picks=request.picks,
        turns=earlier,
        pictures=not request.calls,
        allow_breakdown=False,
    )


def _card(practice: Practice, title: str, request: LabAskRequest) -> str:
    """The part of the tutor's instructions that is about this lab."""
    parts = "\n".join(f'- "{step.title}" Afterwards: {step.goal}' for step in practice.steps)
    card = [
        "# This practice",
        f'"{title}", about {practice.company}. They finished the lesson before it and are trying it on a real company.',
        f"Every figure on the page is real, from its yearly report for {practice.year}. Its three parts:",
        parts,
        f'Then they decide: "{practice.decision.title}" Nobody marks that, so never say which answer is right.',
        "Their clinic isn't part of this. Talk about the company, and use everyday examples.",
        f"Don't say whether to buy or sell anything, {practice.company}'s shares included.",
    ]
    if request.calls:
        card += [
            f"What they found: {_found(practice)}",
            "They have decided:",
            *_decided(practice, request.calls),
            _ABOUT_THE_DECISION,
        ]
    return "\n".join(card)


_ABOUT_THE_DECISION = (
    "They were then asked what would change their mind, and that is what their message says. Tell them whether it is a "
    "good thing to watch for this company, and where in next year's report they would see it. If it can't be checked, "
    "help them turn it into something that can."
)


def _found(practice: Practice) -> str:
    """The recap at the top of the decision page, on one line."""
    view = practice.decision.recap.view
    cards = view.cards if view.kind == "cards" else []
    return " ".join(f"{card.title}: {card.big}. {' '.join(card.lines)}." for card in cards)


def _decided(practice: Practice, calls: Sequence[str]) -> list[str]:
    lines = []
    for question, value in zip(practice.decision.questions, calls, strict=False):
        call = next((call for call in question.calls if call.value == value), None)
        if call is not None:
            lines.append(f'- "{question.prompt}" They said "{call.text}" The page replied: "{call.reply}"')
    return lines
