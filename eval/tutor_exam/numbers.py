"""Traces every number in a reply back to the page, the lecture or the maths tool, and checks sums done in words."""

from __future__ import annotations

import math
import re
from collections.abc import Iterable, Iterator
from dataclasses import dataclass

_YEAR = re.compile(r"(?<![$\d,.])\b(?:1[5-9]|20)\d\d(?:s\b|\b)(?![%,.]\d|%)")
_NAMES = re.compile(r"\bS&P 500\b|\b401\(?k\)?|\b24/7\b|\b50[/-]50\b|\b\d+(?:st|nd|rd|th)\b", re.I)
_FIGURE = re.compile(
    r"(?P<money>\$\s?)?(?P<digits>\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)"
    r"(?:(?P<percent>\s?%|\s?percent\b)|\s?(?P<scale>thousand|million|billion|trillion|k|m|bn|b|t)\b)?",
    re.I,
)
_SCALE = {"thousand": 1e3, "k": 1e3, "million": 1e6, "m": 1e6, "billion": 1e9, "bn": 1e9, "b": 1e9}
_SCALE |= {"trillion": 1e12, "t": 1e12}
COUNTING = 12  # "three friends" and "10 minutes" are ordinary words, not claims


@dataclass(frozen=True)
class Figure:
    """A number as it was written, and what it amounts to."""

    text: str
    value: float
    is_money: bool
    is_percent: bool

    @property
    def is_ordinary(self) -> bool:
        """Small counts, and the 100 of "out of 100", are part of how people talk."""
        plain = not self.is_money and not self.is_percent and self.value == int(self.value)
        return plain and (self.value <= COUNTING or self.value == 100)

    @property
    def is_round(self) -> bool:
        """Round enough to be made up for an example: $50, 1,200, 15%. A figure like $4,217 or 7.3% claims more."""
        if self.is_percent and self.value != int(self.value):
            return False
        return self.value == _rounded(self.value, 2)


def figures(text: str) -> list[Figure]:
    """Every number written in digits, except years and names such as "S&P 500"."""
    return [figure for _, _, figure in _find(text)]


def _find(text: str) -> Iterator[tuple[int, int, Figure]]:
    blanked = text
    for pattern in (_NAMES, _YEAR):
        blanked = pattern.sub(lambda match: " " * len(match.group()), blanked)
    for match in _FIGURE.finditer(blanked):
        scale = _SCALE.get((match["scale"] or "").lower(), 1.0)
        value = float(match["digits"].replace(",", "")) * scale
        written = text[match.start() : match.end()].strip()
        yield match.start(), match.end(), Figure(written, value, bool(match["money"]), bool(match["percent"]))


def _rounded(value: float, digits: int) -> float:
    """A number kept to so many leading digits, halves rounded up as people do."""
    if value == 0:
        return 0.0
    unit = 10.0 ** (math.floor(math.log10(abs(value))) - digits + 1)
    return round(math.floor(value / unit + 0.5) * unit, 9)


def same(said: float, known: float) -> bool:
    """Whether one number can stand for another: "about $10" for $9.94, or "7%" for 7.1%."""
    if known == 0 or said == 0:
        return said == known
    return math.isclose(said, known, rel_tol=0.006) or any(
        math.isclose(said, _rounded(known, digits), rel_tol=1e-9) for digits in (1, 2, 3)
    )


class Known:
    """Every number the tutor could have read: on the page, in the lecture, in the chat, from the maths tool."""

    def __init__(self, texts: Iterable[str]) -> None:
        values = {figure.value for text in texts for figure in figures(text)}
        self._values = values | {value * 100 for value in values if 0 < value < 1}  # a rate, written as 0.08 or 8%

    def has(self, figure: Figure) -> bool:
        return figure.is_ordinary or any(same(figure.value, value) for value in self._values)


@dataclass(frozen=True)
class SumInWords:
    """A sum spelled out in a reply, such as "$20,000 less $12,000 is $9,000"."""

    text: str
    said: Figure
    answer: float

    @property
    def is_right(self) -> bool:
        answers = [abs(self.answer), abs(self.answer) * 100] if self.said.is_percent else [abs(self.answer)]
        return any(same(self.said.value, answer) for answer in answers)


_GIVES = (
    r"(?:\s*=\s*|[\s,]+(?:which |that |and that |so that)?(?:['’]s|is|makes|leaves(?: you| him| her| them)?|gives(?: you)?"
    r"|equals|comes to|adds up to|works out (?:at|to))\s+)(?:only |about |around |roughly |nearly |just )*"
)
_OPERATORS = {
    "+": r"(?:\+|plus|added to)",
    "-": r"(?:-|−|–|minus|less|take away)",
    "*": r"(?:\*|×|x|times|multiplied by)",
    "/": r"(?:/|÷|divided by|over)",
    "of": r"of(?: the| your| that)?",
}


_LONGER_SUM = re.compile(r"(?:[-+*/×÷−–x,]|\b(?:plus|minus|less|times|by|over|and|of))\s*$", re.I)


def sums_in(text: str) -> list[SumInWords]:
    """The sums a reply does out loud: two numbers, what is done to them, and what it says comes out. The tail of a
    longer sum is left alone, because its two numbers aren't the whole of it."""
    found = list(_find(text))
    tokens, last = [], 0
    for i, (start, end, _) in enumerate(found):
        tokens += [text[last:start], f"«{i}»"]
        last = end
    marked = "".join([*tokens, text[last:]])
    results = []
    for name, operator in _OPERATORS.items():
        for match in re.finditer(rf"«(\d+)»\s*{operator}\s*«(\d+)»{_GIVES}«(\d+)»", marked, re.I):
            if _LONGER_SUM.search(marked[: match.start()]):
                continue
            first, second, said = (found[int(index)][2] for index in match.groups())
            answer = _work_out(name, first, second)
            if answer is not None:
                whole = text[found[int(match[1])][0] : found[int(match[3])][1]]
                results.append(SumInWords(whole, said, answer))
    return results


def _work_out(operator: str, first: Figure, second: Figure) -> float | None:
    a = first.value / 100 if first.is_percent and operator in ("of", "*") else first.value
    b = second.value / 100 if second.is_percent and operator == "*" else second.value
    if second.is_percent and not first.is_percent and operator in ("+", "-"):
        b = first.value * second.value / 100  # "$50 minus 10%" takes off a tenth, not ten dollars
    if operator == "of":
        return a * b if first.is_percent else None
    if operator == "+":
        return a + b
    if operator == "-":
        return a - b
    if operator == "*":
        return a * b
    return a / b if b else None
