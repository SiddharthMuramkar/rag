"""A fixed reply built from the authored step, so the whole lesson works with no AI provider (tests, local work)."""

from __future__ import annotations

from classroom.context import TurnFacts
from classroom.models import PictureMove, TutorAnswer
from classroom.settings import plain_number
from core.scene.state import scene_scope, scene_takeaway

_OPENERS = {
    "ask": "Here is the idea in one line.",
    "simpler": "Let's try it another way.",
    "example": "Here is a small one.",
    "deeper": "Let's push it until it breaks.",
}


def _push(facts: TurnFacts) -> list[PictureMove]:
    """Send the first control somewhere new."""
    for control in facts.step.scene.controls:
        now = facts.settings[control.id]
        if control.type == "slider":
            return [
                PictureMove(control=control.id, value=plain_number(control.min if now == control.max else control.max))
            ]
        if control.type == "switch":
            return [PictureMove(control=control.id, value="off" if now else "on")]
        other = next(option.value for option in control.options if option.value != now)
        return [PictureMove(control=control.id, value=other)]
    return []


def scripted_answer(facts: TurnFacts) -> TutorAnswer:
    """The same question on the same page always gets the same reply. "Go deeper" also moves the picture."""
    step = facts.step
    caption = scene_takeaway(step.scene, scene_scope(step.scene, facts.settings))
    goal = step.goal.removeprefix("You can ").rstrip(".")
    body = {
        "ask": step.opening[-1],
        "simpler": f"Forget the words and look at the picture. {caption}",
        "example": step.simpler,
        "deeper": caption,
    }[facts.kind]
    return TutorAnswer(
        say=[f"{_OPENERS[facts.kind]} {body}", f"Once this clicks, you can {goal}."],
        moves=_push(facts) if facts.kind == "deeper" else [],
        picture=facts.pictures[0].ref if facts.pictures else None,
        next_questions=["What would change this?", "Where would I see this in real life?"],
        cited_chunk_ids=[p.source.chunk_id for p in facts.passages[:1]],
    )
