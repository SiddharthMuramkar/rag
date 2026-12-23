"""The rules for one picture: it works, it has something to try, and the line under it keeps up with the learner."""

from __future__ import annotations

import re
from itertools import groupby

from core.domain.scene import CurveView, FlowView, PeopleView
from core.domain.scene_cards import Scene
from core.lesson_checks.facts import ICONS_FILE
from core.lesson_checks.parts import parts_of, pieces_of
from core.lesson_checks.play import BrokenPicture, Moment, look, nearest_goal, play, spell, start_of, stops_of
from core.lesson_checks.report import Notes
from core.lesson_checks.wording import check_braces, words
from core.scene.text import format_value

MOST_TASK_WORDS = 16
MOST_LINE_WORDS = 24  # writers aim for 20; the numbers in a line can make it longer
_BROKEN_NUMBER = re.compile(r"\b(?:nan|inf)\b", re.IGNORECASE)


def check_picture(scene: Scene, notes: Notes, icons: frozenset[str]) -> None:
    """Check one picture at every position of its controls."""
    _check_settings(scene, notes, icons)
    check_braces((part.text for part in parts_of(scene) if part.kind == "plain"), notes)
    if not scene.controls and scene.view.kind != "sort":
        notes.warn("nothing to touch in this picture")
    try:
        moments = play(scene)
    except BrokenPicture as problem:
        notes.error(str(problem))
        return  # until the formulas work, there's nothing to judge
    _check_task(scene, moments, notes)
    _check_lines(scene, moments, notes)
    _check_dragging(scene, notes)


def _check_settings(scene: Scene, notes: Notes, icons: frozenset[str]) -> None:
    """Everything that names something else: an icon, a number format, a line of a chart, the two ends of an arrow."""
    for piece in pieces_of(scene):
        icon, fmt = getattr(piece, "icon", None), getattr(piece, "fmt", None)
        if icon and icon not in icons and not isinstance(piece, PeopleView):  # a crowd has its own four shapes
            notes.error(f"unknown icon '{icon}' (the names are in {ICONS_FILE})")
        if fmt is not None and not _is_format(fmt):
            notes.error(f"unknown number format '{fmt}' (the formats are in docs/writing-lessons.md)")
    if isinstance(scene.view, CurveView):
        last = len(scene.view.lines) - 1
        for dot in scene.view.dots:
            if dot.line > last:
                notes.error(f"a dot sits on line {dot.line}, but the last line is number {last} (they count from 0)")
    if isinstance(scene.view, FlowView):
        nodes = {node.id for node in scene.view.nodes}
        for end in [end for arrow in scene.view.arrows for end in (arrow.start, arrow.end)]:
            if end not in nodes:
                notes.error(f"an arrow starts or ends at “{end}”, which isn't one of the nodes")


def _is_format(fmt: str) -> bool:
    try:
        format_value(1.0, fmt)
    except ValueError:
        return False
    return True


def _check_task(scene: Scene, moments: list[Moment], notes: Notes) -> None:
    """The thing to try: short, not done yet at the start, possible, and worth reaching."""
    if scene.task is None:
        if scene.controls:
            notes.error("the picture has a control but nothing to try (task)")
        return
    length = len(words(scene.task.text))
    if length > MOST_TASK_WORDS:
        notes.error(f"the thing to try is {length} words (max {MOST_TASK_WORDS})")
    start = look(scene, start_of(scene))
    goal = nearest_goal(scene, moments)
    if start.reached:
        notes.error("the thing to try is already done at the start")
    elif goal is None:
        notes.error("the thing to try can never be done")
    elif goal.speaker == start.speaker:
        notes.warn(
            "reaching the goal doesn't change the kind of takeaway: give it a line that says what they have found"
        )


def _check_lines(scene: Scene, moments: list[Moment], notes: Notes) -> None:
    """The takeaway: every version of it can show, is short enough, and says something new as the control moves."""
    speakers = {moment.speaker for moment in moments}
    for i, rule in enumerate(scene.say):
        if i not in speakers:
            notes.error(f"this takeaway can never show: “{rule.text[:60]}…”")
    for moment in moments:
        length = len(words(moment.line))
        where = f" at {spell(moment.at)}" if moment.at else ""
        if length > MOST_LINE_WORDS:
            notes.error(f"takeaway is {length} words (aim for 20, max {MOST_LINE_WORDS}){where}: “{moment.line}”")
            break
        if _BROKEN_NUMBER.search(moment.line):
            notes.error(f"takeaway shows a broken number{where}: “{moment.line}”")
            break
    if not scene.controls:
        return
    if len({moment.line for moment in moments}) == 1:
        notes.warn("the takeaway never changes when the control moves")
    elif len(scene.say) == 1:
        notes.warn("only one takeaway rule: add one for the surprising end of the control")


def _check_dragging(scene: Scene, notes: Notes) -> None:
    """While a learner drags a slider, the line should keep changing."""
    start = start_of(scene)
    for control in scene.controls:
        if control.type != "slider":
            continue
        lines = [look(scene, {**start, control.id: stop}).line for stop in stops_of(control)]
        longest = max(len(list(same)) for _, same in groupby(lines))
        if longest > 4 and longest > 0.4 * len(lines):
            notes.warn(
                f"slider “{control.label}”: the takeaway stays word for word the same "
                f"for {longest} of its {len(lines)} stops"
            )
