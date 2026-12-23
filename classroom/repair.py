"""Fixes a tutor reply instead of asking for another one: drops what does not exist, clamps what does, trims the rest."""

from __future__ import annotations

import re
from collections.abc import Collection, Mapping

from classroom.claims import keep_honest
from classroom.models import PictureMove, PictureRef, TutorAnswer
from classroom.settings import repair_moves
from classroom.wording import fit, tidy
from core.domain.scene_cards import Scene

MAX_NEXT_QUESTIONS = 2
MAX_QUESTION_CHARS = 90
MAX_SOURCES = 3


def _use_labels(text: str, scene: Scene) -> str:
    """Call a control what the learner sees on it, never by its inside name."""
    for control in scene.controls:
        name = re.escape(control.id)
        text = re.sub(f"`{name}`", f"“{control.label}”", text)
        if "_" in control.id:
            text = re.sub(rf"\b{name}\b", f"“{control.label}”", text)
    return text


def repair_say(
    say: list[str], moves: list[PictureMove] | None, *, scene: Scene, limit: int, whole: bool = True
) -> list[str]:
    """The words of a reply, ready to show. `moves` is None while they aren't known yet; see `wording.fit` for `whole`."""
    honest = keep_honest([_use_labels(text, scene) for text in say], moves, scene, whole=whole)
    return fit(honest, limit, whole=whole)


def _repair_questions(questions: list[str], asked: str) -> list[str]:
    seen = {asked.strip().lower().rstrip("?. ")}
    kept: list[str] = []
    for raw in questions:
        text = tidy(raw).strip("\"“”'* ")
        key = text.lower().rstrip("?. ")
        if not key or key in seen or len(text) > MAX_QUESTION_CHARS:
            continue
        seen.add(key)
        kept.append(text if text.endswith(("?", "؟", "？")) else text.rstrip(".।۔。") + "?")
    return kept[:MAX_NEXT_QUESTIONS]


def repair_answer(
    answer: TutorAnswer,
    *,
    scene: Scene,
    limit: int,
    asked: str,
    pictures: Collection[PictureRef],
    passages: Mapping[str, object],
) -> TutorAnswer:
    """Make a reply safe and tidy. Anything it names that was never offered to it is quietly left out."""
    cited = [cid for raw in answer.cited_chunk_ids if (cid := raw.strip().strip("[]")) in passages]
    return TutorAnswer(
        say=repair_say(answer.say, answer.moves, scene=scene, limit=limit),
        moves=repair_moves(answer.moves, scene),
        picture=answer.picture if answer.picture in pictures else None,
        next_questions=_repair_questions(answer.next_questions, asked),
        cited_chunk_ids=list(dict.fromkeys(cited))[:MAX_SOURCES],
    )
