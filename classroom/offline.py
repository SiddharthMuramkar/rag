"""A fixed reply built from the authored step, so the whole lesson works with no AI provider (tests, local work)."""

from __future__ import annotations

from classroom.context import TurnFacts
from classroom.models import BreakdownTutorOutput, PictureMove, RoutineTutorOutput
from classroom.settings import plain_number
from core.domain.scene_breakdown import (
    BreakdownFmt,
    BreakdownReceiptLine,
    BreakdownReceiptView,
    BreakdownSayRule,
    BreakdownScene,
    BreakdownSlider,
    BreakdownUnsignedFmt,
    BreakdownValue,
)
from core.scene.state import scene_scope, scene_takeaway

_OPENERS = {
    "ask": "Here is the idea in one line.",
    "simpler": "Let's try it another way.",
    "example": "Here is a small one.",
    "deeper": "Let's push it until it breaks.",
    "breakdown": "Let's break this down one piece at a time.",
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


def _offline_breakdown(facts: TurnFacts) -> BreakdownTutorOutput:
    """Return a raw BreakdownScene fixture so breakdown_tutor runs real compilation and Layers 2-4 offline."""
    scene = BreakdownScene(
        title="A simple $100 split",
        controls=[
            BreakdownSlider(
                id="share",
                label="Amount taken out",
                min=0.0,
                max=100.0,
                step=10.0,
                start=20.0,
                fmt=BreakdownFmt.USD,
            )
        ],
        values=[BreakdownValue(id="left", formula="100 - share")],
        view=BreakdownReceiptView(
            heading="Starting from a round $100",
            fmt=BreakdownUnsignedFmt.USD,
            lines=[
                BreakdownReceiptLine(label="Starting amount", value="100", role="plus"),
                BreakdownReceiptLine(label="Taken out", value="share", role="minus"),
                BreakdownReceiptLine(label="Amount left", value="left", role="total"),
            ],
        ),
        say=[
            BreakdownSayRule(when="share == 0", text="Nothing comes out, so all **{left|$}** stays."),
            BreakdownSayRule(when=None, text="Taking out {share|$} leaves **{left|$}** behind."),
        ],
    )
    return BreakdownTutorOutput(
        say=[
            "Start with a round $100 and change one piece at a time.",
            "Move the amount taken out to see what stays behind.",
        ],
        breakdown=scene,
        next_questions=[] if facts.route.lost else ["What would change this?", "Where would I see this in real life?"],
        cited_chunk_ids=[p.source.chunk_id for p in facts.passages[:1]],
    )


def scripted_answer(facts: TurnFacts) -> RoutineTutorOutput | BreakdownTutorOutput:
    """Deterministic offline reply. Breakdown routes return raw BreakdownTutorOutput for real Layer 2-4 parity."""
    if facts.route.breakdown:
        return _offline_breakdown(facts)
    step = facts.step
    caption = scene_takeaway(step.scene, scene_scope(step.scene, facts.settings))
    goal = step.goal.removeprefix("You can ").rstrip(".")
    body = {
        "ask": step.opening[-1],
        "simpler": f"Forget the words and look at the widget. {caption}",
        "example": step.simpler,
        "deeper": caption,
        "breakdown": step.simpler,
    }[facts.kind]
    return RoutineTutorOutput(
        say=[f"{_OPENERS[facts.kind]} {body}", f"Once this clicks, you can {goal}."],
        moves=_push(facts) if facts.kind == "deeper" else [],
        picture=facts.pictures[0].ref if facts.pictures else None,
        next_questions=["What would change this?", "Where would I see this in real life?"],
        cited_chunk_ids=[p.source.chunk_id for p in facts.passages[:1]],
    )
