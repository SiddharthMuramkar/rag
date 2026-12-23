"""Works out what the picture would show at the settings a question names, so the tutor never has to guess a result."""

from __future__ import annotations

import re

from classroom.claims import fits_unit
from classroom.progress import Settings, legal_settings
from classroom.settings import setting_text, slider_value
from core.domain.scene_cards import Scene
from core.domain.scene_controls import SliderControl
from core.scene.state import scene_scope, scene_takeaway
from core.scene.text import format_value

MAX_LINES = 4
_AMOUNT = re.compile(
    r"(?<![\w.])\$?\d[\d,]*(?:\.\d+)?(?:%|\s?(?:percent|years?|months?|k|m|bn|b|thousand|million|billion|trillion)\b)?",
    re.I,
)
_PARTS: tuple[tuple[re.Pattern[str], float], ...] = (
    (re.compile(r"\b(?:by )?(?:a )?half\b", re.I), 0.5),
    (re.compile(r"\b(?:by )?a third\b", re.I), 1 / 3),
    (re.compile(r"\b(?:by )?a quarter\b", re.I), 0.25),
)
_TIMES: tuple[tuple[re.Pattern[str], float], ...] = (
    (re.compile(r"\bhal(?:f as|ve[ds]?|ving)\b", re.I), 0.5),
    (re.compile(r"\b(?:doubl\w+|twice)\b", re.I), 2.0),
    (re.compile(r"\b(?:tripl\w+|three times)\b", re.I), 3.0),
)
_NONE = re.compile(r"\b(?:zero|none|nothing|no \w+ at all|without)\b", re.I)
_ALL = re.compile(r"\b(?:maximum|max|all the way|as (?:far|high|much) as|everything)\b", re.I)


def _named(message: str, control: SliderControl, now: float) -> list[float]:
    """Every value of one slider that a question could mean, as the learner said it."""
    values = [
        value
        for amount in _AMOUNT.findall(message)
        if fits_unit(amount, control) and (value := slider_value(amount, control)) is not None
    ]
    if "%" in control.fmt:
        values += [share for words, share in _PARTS if words.search(message)]
    values += [now * times for words, times in _TIMES if words.search(message)]
    if _NONE.search(message):
        values.append(control.min)
    if _ALL.search(message):
        values.append(control.max)
    return values


def settings_asked_about(message: str, scene: Scene, now: Settings) -> list[str]:
    """One line for each setting the question names: where the control would stop, and what the caption says there."""
    lines: dict[tuple[str, str], str] = {}
    for control in scene.controls:
        if control.type != "slider":
            continue
        for value in _named(message, control, float(now[control.id])):
            there = legal_settings(scene, {**now, control.id: value})
            stops_at = float(there[control.id])
            key = (control.id, setting_text(control, stops_at))
            if stops_at == now[control.id] and control.min <= value <= control.max:
                continue
            caption = scene_takeaway(scene, scene_scope(scene, there)).replace("**", "")
            limit = ""
            if not control.min <= value <= control.max:
                limit = f" (they said {format_value(value, control.fmt)}; this is as far as it goes)"
            lines.setdefault(key, f'- `{control.id}` at {key[1]}{limit}: "{caption}"')
    return list(lines.values())[:MAX_LINES]
