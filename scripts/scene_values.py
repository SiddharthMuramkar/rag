"""Works out what every picture shows at a few positions, for a web test to compare with the browser's own answer.

The formula engine exists twice: core/scene/ in Python and web/src/lib/scene/ in TypeScript. The test in
web/src/lib/scene/parity.test.ts proves they agree. It walks each picture in the same order as this file, so
a change to FORMULAS, WEB_TEST_AT or the walk has to be made in both.
"""

from __future__ import annotations

import json
from collections.abc import Iterator, Mapping
from typing import Any

from core.domain.scene_cards import Scene
from core.domain.steps import StepLesson
from core.lesson_checks.play import WEB_TEST_AT
from core.scene.expr import Value
from core.scene.state import reader, scene_scope, scene_takeaway
from core.scene.text import fill_template

FORMULAS = frozenset(
    ("value", "x", "y", "lo", "hi", "slope", "base", "count", "chance", "mean", "sd", "split", "on", "win", "rate")
)


def render_scene_values(lessons: Mapping[str, StepLesson]) -> str:
    """The whole fixture: for each lesson, each picture, each position, what is said and shown. One lesson a line."""
    lines = [
        f"{json.dumps(slug)}:"
        + json.dumps([_rows(step.scene) for step in lessons[slug].steps], separators=(",", ":"), ensure_ascii=False)
        for slug in sorted(lessons)
    ]
    return "{\n" + ",\n".join(lines) + "\n}\n"


def _rows(scene: Scene) -> list[list[object]]:
    view = scene.view.model_dump(mode="json", exclude_none=True)
    parts = list(_walk(view))
    return [_row(scene, parts, at) for at in _positions(scene)]


def _row(scene: Scene, parts: list[tuple[bool, str]], at: dict[str, object]) -> list[object]:
    """One position: where the controls are, the line under the picture, then its numbers and its labels."""
    scope = scene_scope(scene, at)
    read = reader(scope)

    def work_out(formula: str) -> Value:
        return read(formula, **WEB_TEST_AT)

    numbers = [_short(work_out(text)) for is_formula, text in parts if is_formula]
    labels = [fill_template(text, work_out) for is_formula, text in parts if not is_formula]
    return [at, scene_takeaway(scene, scope), numbers, labels]


def _positions(scene: Scene) -> list[dict[str, object]]:
    """The start, then each control at its other ends while the rest stay where they are."""
    positions: list[dict[str, object]] = [{}]
    for control in scene.controls:
        ends: tuple[object, ...]
        if control.type == "slider":
            ends = (control.min, control.max)
        elif control.type == "switch":
            ends = (not control.start,)
        else:
            ends = tuple(option.value for option in control.options if option.value != control.start)
        positions += [{control.id: end} for end in ends]
    return positions


def _walk(node: Any) -> Iterator[tuple[bool, str]]:
    """Every formula (True) and every text with a number to fill in (False), by field name in alphabetical order."""
    if isinstance(node, list):
        for item in node:
            if not isinstance(item, str):
                yield from _walk(item)
            elif "{" in item:
                yield False, item
    elif isinstance(node, dict):
        for field in sorted(node):
            item = node[field]
            if not isinstance(item, str):
                yield from _walk(item)
            elif field in FORMULAS:
                yield True, item
            elif "{" in item:
                yield False, item


def _short(value: Value) -> object:
    """Eight significant digits: more than the page shows, few enough for two languages to agree on."""
    if isinstance(value, list):
        return [_short(item) for item in value]
    return value if isinstance(value, str) else float(f"{value:.8g}")
