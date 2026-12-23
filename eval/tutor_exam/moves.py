"""What the tutor's moves did to the picture, the way the lesson page carries them out."""

from __future__ import annotations

from classroom.models import ClassroomTurn
from classroom.progress import Settings, legal_settings
from core.domain.scene_cards import Scene
from core.domain.scene_controls import PickControl, SliderControl, SwitchControl
from core.scene.text import format_value
from eval.tutor_exam.replies import Move


def settings_after(scene: Scene, settings: Settings, turn: ClassroomTurn) -> Settings:
    """Where the controls are once the moves are carried out. The page does the same in applyMoves."""
    kinds = {control.id: control.type for control in scene.controls}
    after: dict[str, object] = dict(settings)
    for move in turn.answer.moves:
        kind = kinds.get(move.control)
        if kind == "slider":
            after[move.control] = float(move.value)
        elif kind == "switch":
            after[move.control] = move.value == "on"
        elif kind == "pick":
            after[move.control] = move.value
    return legal_settings(scene, after)


def moves_made(scene: Scene, before: Settings, after: Settings, turn: ClassroomTurn) -> list[Move]:
    """Each move in the words the learner sees on the control."""
    named = {move.control for move in turn.answer.moves}
    return [
        Move(label=control.label, before=_shown(control, before), after=_shown(control, after))
        for control in scene.controls
        if control.id in named
    ]


def _shown(control: SliderControl | SwitchControl | PickControl, settings: Settings) -> str:
    value = settings[control.id]
    if control.type == "slider":
        return format_value(float(value), control.fmt)
    if control.type == "switch":
        return "on" if value else "off"
    return next(option.label for option in control.options if option.value == value)
