"""Reads picture settings the way people write them ("20 years", "12%", "$2M") and keeps them to what a control allows."""

from __future__ import annotations

import math
import re

from classroom.models import PictureMove
from classroom.progress import legal_settings
from core.domain.scene_cards import Scene
from core.domain.scene_controls import PickControl, SliderControl, SwitchControl

Control = SliderControl | SwitchControl | PickControl

_NUMBER = re.compile(
    r"^(?P<sign>[-−+]?)\$?(?P<digits>\d[\d,]*\.?\d*|\.\d+)\s*(?P<unit>%|k|m|b|t|bn|thousand|million|billion|trillion)?\b",
    re.I,
)
_SCALE = {"k": 1e3, "thousand": 1e3, "m": 1e6, "million": 1e6, "b": 1e9, "bn": 1e9, "billion": 1e9}
_SCALE |= {"t": 1e12, "trillion": 1e12}
_ON = frozenset({"on", "true", "yes", "1", "1.0"})
_OFF = frozenset({"off", "false", "no", "0", "0.0"})


def plain_number(value: float) -> str:
    """A number the browser can read back: no commas, no exponent, no trailing zeros."""
    return f"{value:.9f}".rstrip("0").rstrip(".") if value else "0"


def slider_value(text: str, control: SliderControl) -> float | None:
    """Read "20", "20 years", "12%", "$50,000" or "$2M" the way the person writing it meant it."""
    found = _NUMBER.match(text.strip())
    if found is None:
        return None
    number = float(found["digits"].replace(",", "")) * (-1 if found["sign"] in ("-", "−") else 1)
    unit = (found["unit"] or "").lower()
    if number and unit in _SCALE:  # "$2M" means 2 on a slider that already counts in millions
        top = max(abs(control.min), abs(control.max))
        return min(number * _SCALE[unit], number, key=lambda reading: abs(math.log10(abs(reading) / top)))
    readings = [number]
    if unit == "%":
        readings = [number / 100, number]
    elif "%" in control.fmt:
        readings = [number, number / 100]
    return next((r for r in readings if control.min <= r <= control.max), readings[0])


def _setting(text: str, control: Control) -> float | bool | str | None:
    word = text.strip().lower()
    if control.type == "slider":
        return slider_value(text, control)
    if control.type == "switch":
        return True if word in _ON else False if word in _OFF else None
    return next((o.value for o in control.options if word in (o.value.lower(), o.label.lower())), None)


def setting_text(control: Control, value: float | bool | str) -> str:
    """A setting as the browser and the tutor write it: "20", "on" or an option's name."""
    if control.type == "switch":
        return "on" if value else "off"
    return value if isinstance(value, str) else plain_number(float(value))


def repair_moves(moves: list[PictureMove], scene: Scene) -> list[PictureMove]:
    """Keep moves that name a real control and a readable setting, clamped to what the control allows."""
    controls = {control.id: control for control in scene.controls}
    wanted: dict[str, float | bool | str] = {}
    for move in moves:
        name = move.control.strip().strip("`")
        setting = _setting(move.value, controls[name]) if name in controls else None
        if setting is not None:
            wanted[name] = setting
    legal = legal_settings(scene, wanted)
    return [PictureMove(control=name, value=setting_text(controls[name], legal[name])) for name in wanted]
