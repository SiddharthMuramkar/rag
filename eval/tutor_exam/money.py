"""What the exam costs: the price of a call, an estimate before it starts, and a limit that four at once can't pass."""

from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncIterator, Iterable, Mapping
from contextlib import asynccontextmanager
from dataclasses import dataclass
from pathlib import Path

from core.domain import ModelCallRecord
from eval.tutor_exam.questions import Speed
from eval.tutor_exam.trouble import cost_nothing

PRICES_FILE = Path(__file__).resolve().parent / "prices.json"
MILLION = 1_000_000


@dataclass(frozen=True)
class Tokens:
    """How much text went in and out of one call. `cached` is the part of `sent` the provider already had."""

    sent: int
    cached: int
    written: int


# What one call usually needs. What is sent was measured on this exam's own prompts, at four letters to a token. What
# the thinking models write is a guess on the high side: ADR 0002 measured 1,700 tokens for the slower tutor at low
# effort, and it now thinks at high effort.
USUAL: Mapping[str, Tokens] = {
    "quick": Tokens(sent=4200, cached=2000, written=150),
    "deep": Tokens(sent=4300, cached=0, written=3800),
    "judge": Tokens(sent=2400, cached=1000, written=900),
}
# The most one call can use: nothing in the cache, and every token it's allowed to write.
MOST: Mapping[str, Tokens] = {
    "quick": Tokens(sent=8000, cached=0, written=1600),
    "deep": Tokens(sent=8000, cached=0, written=8192),
    "judge": Tokens(sent=8000, cached=0, written=6000),
}


@dataclass(frozen=True)
class Price:
    """Dollars for a million tokens."""

    input: float
    cached: float
    output: float

    def of(self, tokens: Tokens) -> float:
        """What one call costs."""
        fresh = max(0, tokens.sent - tokens.cached)
        return (fresh * self.input + tokens.cached * self.cached + tokens.written * self.output) / MILLION


class Prices:
    """The price list, in eval/tutor_exam/prices.json."""

    def __init__(self, models: Mapping[str, Price]) -> None:
        self._models = {_short(name): price for name, price in models.items()}

    @classmethod
    def load(cls, path: Path = PRICES_FILE) -> Prices:
        raw = json.loads(path.read_text(encoding="utf-8"))["models"]
        return cls({name: Price(row["input"], row["cached"], row["output"]) for name, row in raw.items()})

    def knows(self, model: str) -> bool:
        return _short(model) in self._models

    def find(self, model: str, *, asked_for: str = "") -> Price:
        """The price of a model. Providers sometimes answer under another name, so what was asked for counts too.
        A model nobody has listed is counted at the highest price there is, never at nothing."""
        for name in (model, asked_for):
            if self.knows(name):
                return self._models[_short(name)]
        return max(self._models.values(), key=lambda price: price.output)


def _short(model: str) -> str:
    return model.lower().rsplit("/", 1)[-1]


class LimitReached(RuntimeError):
    """The next call could take the exam past its spending limit, so it isn't made."""


class Purse:
    """What has been spent, and what is set aside for calls that are still running."""

    def __init__(self, limit: float, spent: float = 0.0) -> None:
        self.limit = limit
        self.spent = spent
        self._set_aside: list[float] = []  # one amount for each running call
        self._change = asyncio.Condition()

    @asynccontextmanager
    async def room_for(self, most: float) -> AsyncIterator[None]:
        """Set aside the most a call can cost while it runs. When that doesn't fit, wait for what other calls really
        cost. With nothing else running, the limit is reached."""
        async with self._change:
            while self.spent + sum(self._set_aside) + most > self.limit:
                if not self._set_aside:
                    raise LimitReached
                await self._change.wait()
            self._set_aside.append(most)
        try:
            yield
        finally:
            async with self._change:
                self._set_aside.remove(most)
                self._change.notify_all()

    def pay(self, usd: float) -> None:
        self.spent += usd


@dataclass(frozen=True)
class Models:
    """Which model does each job."""

    quick: str
    deep: str
    judge: str

    def of(self, job: str) -> str:
        return {"quick": self.quick, "deep": self.deep, "judge": self.judge}[job]


@dataclass(frozen=True)
class Tariff:
    """Prices put together with who does what."""

    prices: Prices
    models: Models

    def usual(self, job: str) -> float:
        return self.prices.find(self.models.of(job)).of(USUAL[job])

    def most(self, job: str) -> float:
        return self.prices.find(self.models.of(job)).of(MOST[job])

    def charge(self, job: str, record: ModelCallRecord | None) -> float:
        """What a call cost. One that failed halfway doesn't say, so it counts at the usual price, never as free."""
        if record is None or record.error:
            return 0.0 if record and cost_nothing(record.error or "") else self.usual(job)
        tokens = Tokens(record.input_tokens, record.cached_input_tokens, record.output_tokens)
        paid = self.prices.find(record.model_id, asked_for=self.models.of(job)).of(tokens)
        return paid + (self.usual(job) if self.is_backup(job, record) else 0.0)  # the one that gave up may charge too

    def is_backup(self, job: str, record: ModelCallRecord) -> bool:
        """Whether another model had to step in. A provider that answers under a shorter name isn't another model."""
        return record.fallback_used and _short(record.model_id) != _short(self.models.of(job))

    def unlisted(self) -> list[str]:
        """Models with no price of their own, so the owner can add one."""
        names = dict.fromkeys((self.models.quick, self.models.deep, self.models.judge))
        return [name for name in names if not self.prices.knows(name)]


@dataclass(frozen=True)
class Estimate:
    """What is still to pay, split by who is paid."""

    tutor: float
    judge: float

    @property
    def total(self) -> float:
        return self.tutor + self.judge


def estimate(speeds: Iterable[Speed], *, to_judge: int, tariff: Tariff) -> Estimate:
    """What the given replies will cost to get, and `to_judge` replies to mark."""
    return Estimate(tutor=sum(map(tariff.usual, speeds)), judge=to_judge * tariff.usual("judge"))


def dollars(usd: float) -> str:
    """Money as a person says it: "$2.10", "12 cents", "less than a cent"."""
    if usd >= 0.995:
        return f"${usd:,.2f}"
    cents = round(usd * 100)
    return "less than a cent" if cents < 1 else "1 cent" if cents == 1 else f"{cents} cents"
