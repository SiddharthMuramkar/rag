"""Constrained runtime breakdown Widget wire contract (LeanBreakdown6)."""

from __future__ import annotations

import re
from enum import StrEnum
from typing import Annotated, Literal

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field


class BreakdownUnsignedFmt(StrEnum):
    USD = "$"
    USD1 = "$1"
    USD2 = "$2"
    USD_BIG = "$big"
    USD_M = "$m"
    USD_B = "$b"
    PCT = "%"
    PCT1 = "%1"
    N = "n"
    N1 = "n1"
    N2 = "n2"
    X1 = "x1"
    X2 = "x2"
    YR = "yr"


class BreakdownFmt(StrEnum):
    USD = "$"
    USD1 = "$1"
    USD2 = "$2"
    PLUS_USD = "+$"
    PLUS_USD1 = "+$1"
    USD_BIG = "$big"
    USD_M = "$m"
    USD_B = "$b"
    PCT = "%"
    PCT1 = "%1"
    PLUS_PCT = "+%"
    PLUS_PCT1 = "+%1"
    N = "n"
    N1 = "n1"
    N2 = "n2"
    X1 = "x1"
    X2 = "x2"
    YR = "yr"


class BreakdownTone(StrEnum):
    BLUE = "blue"
    GREEN = "green"
    RED = "red"
    AMBER = "amber"
    VIOLET = "violet"
    SLATE = "slate"


class BreakdownToneRule(StrEnum):
    BLUE = "blue"
    GREEN = "green"
    RED = "red"
    AMBER = "amber"
    VIOLET = "violet"
    SLATE = "slate"
    AUTO = "auto"


_FMT_ALIASES = {
    "pct": "%",
    "percent": "%",
    "usd": "$",
    "dollars": "$",
    "x": "x1",
    "times": "x1",
    "years": "yr",
    "year": "yr",
}
_VALID_FMT = frozenset(m.value for m in BreakdownFmt)
_VALID_UNSIGNED_FMT = frozenset(m.value for m in BreakdownUnsignedFmt)


def _normalize_fmt(raw: object, *, unsigned: bool = False) -> object:
    if isinstance(raw, StrEnum):
        raw = raw.value
    if not isinstance(raw, str):
        return raw
    mapped = _FMT_ALIASES.get(raw.strip().lower(), raw.strip())
    if unsigned and mapped.startswith("+"):
        mapped = mapped[1:]
    allowed = _VALID_UNSIGNED_FMT if unsigned else _VALID_FMT
    return mapped if mapped in allowed else ("$" if unsigned else "n")


def _normalize_unsigned_fmt(raw: object) -> object:
    return _normalize_fmt(raw, unsigned=True)


def _coerce_name(raw: object) -> object:
    if not isinstance(raw, str):
        return raw
    s = re.sub(r"([a-z0-9])([A-Z])", r"\1_\2", raw.strip())
    s = re.sub(r"[^A-Za-z0-9_]+", "_", s).lower().strip("_")
    if not s or not s[0].isalpha():
        s = f"v_{s}" if s else "v_0"
    return s[:24]


BreakdownName = Annotated[str, BeforeValidator(_coerce_name)]
_CleanFmt = Annotated[BreakdownFmt, BeforeValidator(_normalize_fmt)]
_CleanUnsignedFmt = Annotated[BreakdownUnsignedFmt, BeforeValidator(_normalize_unsigned_fmt)]


class _BreakdownModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class BreakdownSlider(_BreakdownModel):
    type: Literal["slider"] = "slider"
    id: BreakdownName
    label: str
    min: float
    max: float
    step: float
    start: float
    fmt: _CleanFmt = BreakdownFmt.N


class BreakdownSwitch(_BreakdownModel):
    type: Literal["switch"] = "switch"
    id: BreakdownName
    label: str
    start: bool = False


class BreakdownPickOption(_BreakdownModel):
    value: BreakdownName
    label: str


class BreakdownPick(_BreakdownModel):
    type: Literal["pick"] = "pick"
    id: BreakdownName
    label: str
    options: list[BreakdownPickOption] = Field(description="2 to 4 choices (validated in Layer 2).")
    start: BreakdownName


BreakdownControl = Annotated[
    BreakdownSlider | BreakdownSwitch | BreakdownPick,
    Field(discriminator="type"),
]


class BreakdownValue(_BreakdownModel):
    id: BreakdownName
    formula: str


class BreakdownSayRule(_BreakdownModel):
    when: str | None = None
    text: str


class BreakdownBar(_BreakdownModel):
    label: str
    value: str
    tone: BreakdownToneRule = BreakdownToneRule.BLUE


class BreakdownBarsView(_BreakdownModel):
    kind: Literal["bars"] = "bars"
    items: list[BreakdownBar] = Field(description="2 to 6 bars (validated in Layer 2).")
    fmt: _CleanFmt = BreakdownFmt.USD


class BreakdownBridgeStep(_BreakdownModel):
    label: str
    value: str


class BreakdownBridgeView(_BreakdownModel):
    kind: Literal["bridge"] = "bridge"
    start: BreakdownBridgeStep
    moves: list[BreakdownBridgeStep] = Field(description="1 to 5 moves (validated in Layer 2).")
    end_label: str
    fmt: _CleanFmt = BreakdownFmt.USD


class BreakdownPart(_BreakdownModel):
    label: str
    value: str
    tone: BreakdownTone = BreakdownTone.BLUE


class BreakdownTower(_BreakdownModel):
    label: str
    parts: list[BreakdownPart] = Field(description="1 to 4 parts (validated in Layer 2).")


class BreakdownTowersView(_BreakdownModel):
    kind: Literal["towers"] = "towers"
    towers: list[BreakdownTower] = Field(description="1 to 3 towers (validated in Layer 2).")
    fmt: _CleanFmt = BreakdownFmt.USD
    balance: bool = False


class BreakdownReceiptLine(_BreakdownModel):
    label: str
    value: str
    role: Literal["plus", "minus", "total", "sub"] = "plus"


class BreakdownReceiptView(_BreakdownModel):
    kind: Literal["receipt"] = "receipt"
    heading: str
    lines: list[BreakdownReceiptLine] = Field(description="2 to 6 lines; minus lines must evaluate >= 0.")
    fmt: _CleanUnsignedFmt = BreakdownUnsignedFmt.USD


class BreakdownCard(_BreakdownModel):
    title: str
    big: str | None = None
    lines: list[str] = Field(default_factory=list, description="Up to 3 short lines.")
    tone: BreakdownTone = BreakdownTone.BLUE
    win: str | None = None


class BreakdownCardsView(_BreakdownModel):
    kind: Literal["cards"] = "cards"
    cards: list[BreakdownCard] = Field(description="2 to 3 cards (validated in Layer 2).")


class BreakdownTimelineView(_BreakdownModel):
    kind: Literal["timeline"] = "timeline"
    count: str
    first: Literal[0, 1] = 1
    value: str
    rate: str | None = None
    fmt: _CleanFmt = BreakdownFmt.USD
    unit: str = "Year"
    total_label: str | None = None


BreakdownView = Annotated[
    BreakdownBarsView
    | BreakdownBridgeView
    | BreakdownTowersView
    | BreakdownReceiptView
    | BreakdownCardsView
    | BreakdownTimelineView,
    Field(discriminator="kind"),
]


class BreakdownScene(_BreakdownModel):
    """Constrained interactive Breakdown Widget wire specification compiled into a standard Scene."""

    title: str
    controls: list[BreakdownControl] = Field(default_factory=list, description="0 or 1 control (Law 4).")
    values: list[BreakdownValue] = Field(default_factory=list, description="Up to 8 derived formulas.")
    view: BreakdownView
    say: list[BreakdownSayRule] = Field(description="1 to 3 takeaway rules.")


class BreakdownTutorOutput(_BreakdownModel):
    """Structured wire output for breakdown_tutor: prose streams first, then an optional BreakdownScene."""

    say: list[str] = Field(description="1 to 3 short plain-language paragraphs (Law 5: <= 3 numbers/paragraph).")
    breakdown: BreakdownScene | None = None
    next_questions: list[str] = Field(default_factory=list, description="0 to 2 natural follow-up prompts.")
    cited_chunk_ids: list[str] = Field(
        default_factory=list, description="Exact chunk_ids cited from <lecture_passages>."
    )
