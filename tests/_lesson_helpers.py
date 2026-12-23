"""A small lesson without mistakes, for the lesson tests to break in one place at a time."""

from __future__ import annotations

import json
import re
from copy import deepcopy
from pathlib import Path
from typing import Any

GUIDE = Path(__file__).resolve().parents[1] / "docs" / "writing-lessons.md"
NAME = "1_02_income_statements"


def example_step() -> dict[str, Any]:
    """The complete step shown in the guide."""
    blocks = re.findall(r"```json\n(.*?)```", GUIDE.read_text(encoding="utf-8"), re.DOTALL)
    return json.loads(next(block for block in blocks if '"step"' in block))


def a_lesson(name: str = NAME) -> dict[str, Any]:
    """Step 1 is the guide's example. Steps 2 and 3 tell other stories around the same picture."""
    example = example_step()
    ladder = "A painter's ladder will last ten summers. Which summer should carry its price?"
    guitar = "A band sells its old guitar for less than it paid. Did playing it cost them anything?"
    stories = [
        (example["title"], example["simpler"], example["question"]["prompt"]),
        ("When is a ladder used up?", "Your ladder stands in the shed until the apples are ripe.", ladder),
        ("What a guitar costs a song", "A guitar still plays well after a thousand songs.", guitar),
    ]
    steps = []
    for number, (title, simpler, prompt) in enumerate(stories, start=1):
        step = {**deepcopy(example), "step": number, "title": title, "simpler": simpler}
        step["question"]["prompt"] = prompt
        steps.append(step)
    asked = deepcopy(example["question"])
    asked["choices"].sort(key=lambda choice: not choice["correct"])  # here the right answer comes first
    extra = {
        "title": "Paid today for three years of work",
        "text": "You pay a software company for three years of its program. It counts one year of that as sold now, "
        "and treats the other two as something it still owes you.",
        "clip": example["clip"],
    }
    return {
        "session_id": f"session.{name}",
        "steps": steps,
        "more": [deepcopy(extra), deepcopy(extra)],
        "test": [{**deepcopy(asked), "step": number} for number in (1, 1, 2, 2, 3)],
    }


def with_change(place: str, value: object) -> dict[str, Any]:
    """That lesson with one thing replaced, such as `steps.0.title`. None takes it out."""
    lesson = a_lesson()
    *outer, last = [int(key) if key.isdigit() else key for key in place.split(".")]
    block: Any = lesson
    for key in outer:
        block = block[key]
    if value is None:
        del block[last]
    else:
        block[last] = value
    return lesson
