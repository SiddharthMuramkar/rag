"""Prints the line under each picture at every stop of its control: the quickest way to proofread a picture."""

from __future__ import annotations

from collections.abc import Iterator

from core.domain.scene_cards import Scene
from core.domain.scene_controls import SceneControl
from core.domain.steps import StepLesson
from core.lesson_checks.play import Moment, look, nearest_goal, play, spell, spell_stop, start_of, stops_of

LEGEND = "> where it starts   ✓ the thing to try is done   [2] the second entry of `say` is speaking"
MOST_ROWS = 25  # a longer slider is shown at evenly spaced stops, plus every stop where something changes


def says(lesson: StepLesson) -> Iterator[str]:
    """Every picture of a lesson, line by line. Raises BrokenPicture when a formula doesn't work."""
    yield LEGEND
    for step in lesson.steps:
        yield ""
        yield f"step {step.step} “{step.scene.title}”"
        yield from _picture_says(step.scene)


def _picture_says(scene: Scene) -> Iterator[str]:
    if scene.task is not None:
        yield f"  Try it: {scene.task.text}"
    moments = play(scene)
    if not scene.controls:
        yield f"  {moments[0].line}"
        return
    start = start_of(scene)
    heard = set()
    for control in scene.controls:
        others = {name: stop for name, stop in start.items() if name != control.id}
        yield f"  {control.label}" + (f"   (with {spell(others)})" if others else "")
        row = [look(scene, {**start, control.id: stop}) for stop in stops_of(control)]
        heard |= {moment.speaker for moment in row}
        for moment in _worth_reading(row):
            yield _spoken(moment, control, starts_here=moment.at[control.id] == control.start)
    if len(scene.controls) > 1:
        goal = nearest_goal(scene, moments)
        if goal is not None:
            heard.add(goal.speaker)
            yield f"  the goal is first reached at {spell(goal.at)}: [{goal.speaker + 1}] {goal.line}"
        for moment in moments:
            if moment.speaker not in heard:
                heard.add(moment.speaker)
                yield f"  only with both moved, at {spell(moment.at)}: [{moment.speaker + 1}] {moment.line}"


def _spoken(moment: Moment, control: SceneControl, *, starts_here: bool) -> str:
    marks = (">" if starts_here else " ") + ("✓" if moment.reached else " ")
    return f"   {marks} {spell_stop(moment.at[control.id])}  [{moment.speaker + 1}] {moment.line}"


def _worth_reading(row: list[Moment]) -> list[Moment]:
    """All stops of a short slider. For a long one, evenly spaced stops plus both sides of every change of speaker."""
    last = len(row) - 1
    if last < MOST_ROWS:
        return row
    chosen = {round(k * last / (MOST_ROWS - 1)) for k in range(MOST_ROWS)}
    for k in range(1, len(row)):
        if (row[k].speaker, row[k].reached) != (row[k - 1].speaker, row[k - 1].reached):
            chosen |= {k - 1, k}
    return [row[k] for k in sorted(chosen)]
