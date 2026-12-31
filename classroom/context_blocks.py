"""Plain-text prompt blocks assembled for each tutor turn, keeping classroom/context.py concise."""

from __future__ import annotations

from collections.abc import Sequence
from typing import TYPE_CHECKING

from classroom.asked_for import settings_asked_about
from classroom.passages import Passage
from classroom.progress import Settings, legal_settings, right_choice
from classroom.settings import plain_number
from core.domain.scene_cards import Scene
from core.domain.steps import LessonStep
from core.scene.state import describe_scene, scene_scope, scene_takeaway

if TYPE_CHECKING:
    from classroom.context import Ideas, TurnFacts

_LOST = (
    "This step has not landed, and the explanations so far are the reason. Drop them. Take one smaller step with a "
    "new everyday example, and go back to the idea underneath. Say less, not more."
)
_UPSET = (
    "They may be having a hard time. Leave the lesson, the picture and any suggestions alone. Answer the person first, "
    "kindly and in a few plain sentences, then point them to people who can really help. If anyone could be in danger, "
    "say to call the local emergency number now."
)


def as_data(text: str) -> str:
    """Stop outside text from closing its block or opening another one."""
    return text.replace("<", "‹").replace(">", "›")


def list_passages(passages: Sequence[Passage]) -> str:
    """Lecture passages with the ids a reply cites them by."""
    return "\n\n".join(f"[{p.source.chunk_id}] {as_data(p.source.title)}\n{as_data(p.text)}" for p in passages)


def other_settings(scene: Scene, now: Settings) -> list[str]:
    """What the caption would say if a control were somewhere else, so the tutor never has to guess a result."""
    lines: list[str] = []
    here = scene_takeaway(scene, scene_scope(scene, now))
    for control in scene.controls:
        options: list[object]
        if control.type == "slider":
            span = control.max - control.min
            options = [control.min + span * share for share in (0, 0.25, 0.5, 0.75, 1)]
        elif control.type == "switch":
            options = [not now[control.id]]
        else:
            options = [option.value for option in control.options]
        seen = {now[control.id]}
        for option in options:
            there = legal_settings(scene, {**now, control.id: option})
            value = there[control.id]
            caption = scene_takeaway(scene, scene_scope(scene, there))
            if value in seen or caption == here:
                continue
            seen.add(value)
            shown = value if isinstance(value, str) else plain_number(float(value))
            if control.type == "switch":
                shown = "on" if value else "off"
            lines.append(f'- `{control.id}` at {shown}: "{caption.replace("**", "")}"')
    return lines


def question_block(step: LessonStep, picks: list[int]) -> list[str]:
    """Describe the step's multiple-choice question and what the learner picked."""
    right = right_choice(step)
    lines = [f'Question on the page: "{step.question.prompt}"']
    for i, choice in enumerate(step.question.choices):
        lines.append(f'- "{choice.text}"' + (" (this is the right one)" if i == right else ""))
    if not picks:
        lines.append("They have not answered it yet. Unless they ask you outright, don't say which answer is right.")
        return lines
    last = step.question.choices[picks[-1]]
    verdict = "right" if last.correct else "wrong"
    lines.append(f'They picked "{last.text}", which is {verdict}. The page told them: "{last.reply}"')
    if len(picks) > 1 and last.correct:
        lines.append("They got there after picking a wrong answer first.")
    return lines


def page_block(facts: TurnFacts) -> str:
    """Render the current lesson page, widget settings, and step question inside <page>."""
    step = facts.step
    lines = [f'The page they are on: "{step.title}"', *step.opening, "", describe_scene(step.scene, facts.settings)]
    if elsewhere := other_settings(step.scene, facts.settings):
        lines += ["What the caption says at other settings:", *elsewhere]
    if asked := settings_asked_about(facts.message, step.scene, facts.settings):
        lines += ["What it says at the numbers in their question, if that's what they mean:", *asked]
    lines += ["", *question_block(step, facts.picks)]
    if step.notes:
        lines += ["", f"Where the facts on this page come from (for you, not to read out): {step.notes}"]
    return "<page>\n" + "\n".join(lines) + "\n</page>"


def active_breakdown_block(facts: TurnFacts) -> str | None:
    """Render the learner's currently open breakdown widget inside <active_breakdown>, if any."""
    if facts.active_breakdown is None:
        return None
    pos = legal_settings(facts.active_breakdown, facts.breakdown_positions or {})
    return "<active_breakdown>\n" + describe_scene(facts.active_breakdown, pos) + "\n</active_breakdown>"


def ideas_block(ideas: Ideas) -> str:
    """Render met, ahead, and asked-early concepts inside <learner_knows>."""
    lines = [f"Ideas they have met: {', '.join(ideas.met) or 'none yet'}."]
    if ideas.met:
        lines.append("Those are textbook names. The lessons use plainer words, so don't assume they know the terms.")
    if ideas.ahead:
        lines.append(f"Ideas they have not met yet: {', '.join(ideas.ahead)}.")
    if ideas.asked_early:
        lines.append(f"Their question touches: {'; '.join(ideas.asked_early)}.")
    return "<learner_knows>\n" + "\n".join(lines) + "\n</learner_knows>"


def situation_block(facts: TurnFacts) -> str:
    """Render this turn's interaction mode, distress/lost guidance, and word limit inside <this_turn>."""
    lines: list[str] = []
    if facts.kind == "simpler":
        lines.append(
            f'They have already read the simpler version on the page: "{facts.step.simpler}" It did not help. Explain '
            "the same idea with a different everyday object, in two or three short sentences and no finance words."
        )
    elif facts.kind == "example":
        lines.append(
            "They asked for an example. Give one small, concrete example from ordinary life with round numbers. "
            "Don't reuse the one on the page or any you have already used here."
        )
    elif facts.kind == "deeper":
        lines.append("They want to go deeper. Take this idea one level further: why it works, or where it breaks.")
    elif facts.kind == "breakdown":
        lines.append(
            "They tapped Break this down. Isolate the single underlying mechanism with one clear breakdown widget "
            "and short plain words."
        )
    if facts.route.upset:
        lines.append(_UPSET)
    elif facts.route.lost:
        lines.append(_LOST)
    lines.append(f"Word limit for this reply: {facts.route.word_limit}.")
    return "<this_turn>\n" + "\n".join(lines) + "\n</this_turn>"
