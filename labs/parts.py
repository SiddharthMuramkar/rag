"""Pieces both labs are put together from: numbers in formulas, questions, decisions and the tutor's notes."""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from datetime import date
from typing import Any

from core.domain.scene_cards import CardsView, CompareCard, Scene
from core.domain.scene_controls import SayRule, SceneValue, SliderControl
from core.domain.steps import StepChoice, StepQuestion
from core.scene.expr import Value
from core.scene.functions import round_half_up
from labs.figures import fill, year_of
from labs.library import get_filing_traps_for_pair
from labs.library_models import Core8CompanyEntry
from labs.practice import Call, DecisionQuestion, ReportLine

MOST_NOTE_WORDS = 118


def number(value: Value) -> str:
    """A figure as a formula reads it, to the cent."""
    return repr(round(float(value), 2)) if isinstance(value, int | float) else str(value)


def named(known: Mapping[str, Value], *names: str) -> list[SceneValue]:
    """Figures a picture can use by name."""
    return [SceneValue(id=name, formula=number(known[name])) for name in names]


def by_page(control: str, words: Mapping[str, str], fmt: str = "s") -> str:
    """Words that change with a choice, as one piece of a picture."""
    cases = ",".join(f'"{value}","{text}"' for value, text in words.items())
    return f"{{pick({control},{cases})|{fmt}}}"


def turned(choices: Sequence[StepChoice], place: int) -> list[StepChoice]:
    """The same choices, with the right one at `place`, so it isn't always in the same spot."""
    right = next(i for i, choice in enumerate(choices) if choice.correct)
    start = (right - place) % len(choices)
    return [*choices[start:], *choices[:start]]


def question(prompt: str, choices: Sequence[Mapping[str, Any]]) -> StepQuestion:
    """A written question."""
    return StepQuestion(
        prompt=prompt,
        choices=[StepChoice(text=c["text"], reply=c["reply"], correct=c.get("right", False)) for c in choices],
    )


def decision_question(
    prompt: str,
    calls: Sequence[Mapping[str, str]],
    case: Mapping[str, Any],
    openers: Sequence[str],
    then: Sequence[str],
) -> DecisionQuestion:
    """A decision with an honest reply to each choice: how well it fits the numbers, then both sides of the case.

    `calls` run from the most trusting to the least. A cautious choice hears the case against first.
    """
    order = [call["value"] for call in calls]
    fits = [order.index(value) for value in case["fits"]]
    answered = []
    for place, call in enumerate(calls):
        opener = openers[min(abs(place - fit) for fit in fits)]
        first, second = (case["against"], case["for"]) if place == len(calls) - 1 else (case["for"], case["against"])
        answered.append(Call(value=call["value"], text=call["text"], reply=f"{opener} {first} {then[place]} {second}"))
    return DecisionQuestion(prompt=prompt, calls=answered)


def recap(known: Mapping[str, Value], say: str, cards: Sequence[CompareCard]) -> Scene:
    """What the learner found, side by side."""
    filled = [CompareCard.model_validate(fill(card.model_dump(), known)) for card in cards]
    return Scene(title=f"What you found at {known['name']}", view=CardsView(cards=filled), say=[SayRule(text=say)])


def report_lines(known: Mapping[str, Value], lines: Sequence[Mapping[str, str]]) -> list[ReportLine]:
    """Where the figures are in the report, without the ones this company doesn't have."""
    return [
        ReportLine(says=line["says"], means=line["means"])
        for line in lines
        if "needs" not in line or dollars(known, line["needs"])
    ]


def dollars(known: Mapping[str, Value], name: str) -> float:
    """One figure as a number."""
    value = known[name]
    assert isinstance(value, float)
    return value


def as_printed(known: Mapping[str, Value], name: str) -> float:
    """A figure the way a picture shows it: to a tenth of a billion."""
    return round_half_up(dollars(known, name) / 1e9, 1) * 1e9


def pay_slider(left: float, paid: float) -> SliderControl:
    """Round stops up to a bit past everything it had left, with the real amount as a stop of its own."""
    top = 1.15 * max(left, paid)
    unit = 10 ** math.floor(math.log10(top / 10))
    step = next(unit * size for size in (1, 2, 2.5, 5, 10) if top / (unit * size) <= 13)
    rounds = [step * k for k in range(math.ceil(top / step) + 1)]
    stops = sorted([paid, *(stop for stop in rounds if stop == 0 or abs(stop - paid) > 0.45 * step)])
    return SliderControl(
        id="pay", label="Paid to its owners", min=stops[0], max=stops[-1], step=step, start=0, fmt="$big", stops=stops
    )


def notes(company: Core8CompanyEntry, lab_id: str, figures: Mapping[str, Value], about: str) -> str:
    """What the tutor may know about a page: where it comes from, the exact figures, and what the report adds."""
    filed = date.fromisoformat(company.filing.filing_date)
    listed = "; ".join(
        f"{name} {value / 1e6:,.0f}" for name, value in figures.items() if isinstance(value, (int, float))
    )
    source = (
        f"From the yearly report of {company.name} for {year_of(company)}, filed {filed:%B} {filed.day}, {filed.year}."
    )
    text = f"{source} $ millions: {listed}. {about}"
    for truth in (trap.deterministic_truth for trap in get_filing_traps_for_pair(lab_id, anchor_ticker=company.ticker)):
        longer = f"{text} The report also says: {truth}"
        if len(longer.split()) <= MOST_NOTE_WORDS:
            text = longer
    return text
