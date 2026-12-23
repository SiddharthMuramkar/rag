"""Moves the controls of a picture to every stop they have, and notes what a learner would see there."""

from __future__ import annotations

from collections.abc import Callable, Iterable, Iterator, Sequence
from dataclasses import dataclass
from itertools import product

from core.domain.scene import Cloud, CurveLine, CurveView, DotsView, TimelineView
from core.domain.scene_cards import Scene, SceneView
from core.domain.scene_controls import SceneControl
from core.lesson_checks.parts import Part, parts_of
from core.scene.expr import FormulaError, Value
from core.scene.functions import round_half_up
from core.scene.state import reader, scene_scope, task_done
from core.scene.text import fill_template

Positions = dict[str, float | bool | str]

MOST_STOPS = 120  # a slider with more stops than this is tried at evenly spaced ones, both ends included
LINE_PIECES = 24  # a line is tried at the ends of this many pieces, every third point the page draws it through
MOST_BARS = 60  # the page never draws more bars than this on a timeline
WEB_TEST_AT = {"x": 1.7, "i": 3.0}  # where the web test compares both formula engines (scripts/scene_values.py)
_CANT_BE_WORKED_OUT = (ValueError, TypeError, ArithmeticError, LookupError)


class BrokenPicture(ValueError):
    """Something in the picture can't be worked out. The message says what, and at which position."""


@dataclass(frozen=True)
class Moment:
    """What a picture says with its controls at one position."""

    at: Positions
    speaker: int  # which entry of `say` is showing, counting from 0
    line: str
    reached: bool  # the thing to try is done


def stops_of(control: SceneControl, most: int = MOST_STOPS) -> list[float | bool | str]:
    """Every place a control can rest, in order."""
    if control.type == "switch":
        return [False, True]
    if control.type == "pick":
        return [option.value for option in control.options]
    if control.stops:
        return list(control.stops)
    last = int(round_half_up((control.max - control.min) / control.step))
    steps = range(last + 1) if last <= most else [round(k * last / most) for k in range(most + 1)]
    return [round_half_up(min(control.min + k * control.step, control.max), 9) for k in steps]


def positions_of(scene: Scene) -> Iterator[Positions]:
    """Every combination of the stops of every control. One empty position when there's nothing to move."""
    names = [control.id for control in scene.controls]
    for stops in product(*(stops_of(control) for control in scene.controls)):
        yield dict(zip(names, stops, strict=True))


def start_of(scene: Scene) -> Positions:
    """Where the controls are when the page opens."""
    return {control.id: control.start for control in scene.controls}


def look(scene: Scene, at: Positions, drawing: Sequence[Part] = ()) -> Moment:
    """What the picture says at one position, once everything in `drawing` has been worked out."""
    scope = scene_scope(scene, at)
    read = reader(scope)
    _draw(scene.view, drawing, read)
    speaker = next(i for i, rule in enumerate(scene.say) if rule.when is None or read(rule.when))
    return Moment(at, speaker, fill_template(scene.say[speaker].text, read), task_done(scene, scope))


def play(scene: Scene) -> list[Moment]:
    """Look at the picture at every position, drawing it there the way the page does."""
    drawing = list(parts_of(scene.view))
    moments = []
    for at in positions_of(scene):
        try:
            moments.append(look(scene, at, drawing))
        except _CANT_BE_WORKED_OUT as error:
            raise BrokenPicture(f"formula error{f' at {spell(at)}' if at else ''}: {error}") from error
    return moments


def nearest_goal(scene: Scene, moments: Iterable[Moment]) -> Moment | None:
    """The first position a learner would reach where the thing to try is done."""
    reached = [moment for moment in moments if moment.reached]
    return min(reached, key=lambda moment: _distance(scene, moment.at)) if reached else None


def spell(at: Positions) -> str:
    """A position as text: `loan=30000, broken=on`."""
    return ", ".join(f"{name}={spell_stop(stop)}" for name, stop in at.items())


def spell_stop(stop: float | bool | str) -> str:
    """One stop of a control as text."""
    if isinstance(stop, bool):
        return "on" if stop else "off"
    if isinstance(stop, str):
        return stop
    return str(int(stop)) if stop == int(stop) else f"{stop:.10g}"


def _distance(scene: Scene, at: Positions) -> float:
    """How far a learner has to move the controls from where they start."""
    total = 0.0
    for control in scene.controls:
        stop = at[control.id]
        if control.type == "slider":
            total += abs(float(stop) - control.start) / ((control.max - control.min) or 1)
        elif control.type == "switch":
            total += 0.5 * (bool(stop) != control.start)
        else:
            names = [option.value for option in control.options]
            total += abs(names.index(str(stop)) - names.index(control.start)) / len(names)
    return total


def _draw(view: SceneView, drawing: Sequence[Part], read: Callable[..., Value]) -> None:
    """Work out everything the page works out to draw a picture."""
    for part in drawing:
        if part.kind == "template":
            fill_template(part.text, read)
        elif part.kind == "formula":
            for counter in _counters(view, part, read):
                _number(read, part.text, **counter)


def _counters(view: SceneView, part: Part, read: Callable[..., Value]) -> list[dict[str, float]]:
    """The `x` or `i` the page hands to a formula: an x for each point on a line, an i for each bar or dot."""
    if isinstance(view, CurveView) and isinstance(part.owner, CurveLine):
        low, high = _number(read, view.x.lo), _number(read, view.x.hi)
        places = [low + (high - low) * k / LINE_PIECES for k in range(LINE_PIECES + 1)]
        return [{"x": x} for x in (*places, WEB_TEST_AT["x"])]
    if isinstance(part.owner, TimelineView) and part.field == "value":
        last = min(int(round_half_up(_number(read, part.owner.count))), MOST_BARS)
        return [{"i": float(i)} for i in (*range(part.owner.first, last + 1), WEB_TEST_AT["i"])]
    if isinstance(part.owner, Cloud) or (isinstance(part.owner, DotsView) and part.field == "value"):
        return [{"i": float(i)} for i in range(1, part.owner.count + 1)]
    return [{}]


def _number(read: Callable[..., Value], formula: str, **counter: float) -> float:
    value = read(formula, **counter)
    if not isinstance(value, int | float):
        raise FormulaError(f"“{formula}” gives {value!r}, and the picture needs a number")
    return float(value)
