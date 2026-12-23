"""What the tutor works from while it writes one reply. Needs no AI library, so saving a lesson never loads one."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field

import pydantic_core

from classroom.context import TurnFacts
from classroom.models import PictureMove, TutorAnswer
from classroom.offline import scripted_answer
from classroom.passages import Passage
from classroom.repair import repair_say
from core.domain.scene_cards import Scene


def _moves_in(raw: object) -> list[PictureMove]:
    """The picture moves of a half-written reply. One that can't be read is left out, as in the finished reply."""
    named = [m for m in raw if isinstance(m, dict) and m.get("control")] if isinstance(raw, list) else []
    return [PictureMove(control=str(m["control"]), value=str(m.get("value", ""))) for m in named]


def read_words(raw_json: str, *, scene: Scene, limit: int) -> list[str] | None:
    """The words of a half-written reply that are safe to show: nothing in them will have to be taken back."""
    try:
        parsed = pydantic_core.from_json(raw_json.strip(), allow_partial="trailing-strings")
    except ValueError:
        return None
    say = parsed.get("say") if isinstance(parsed, dict) else None
    if not isinstance(say, list):
        return None
    fields = list(parsed)
    written = fields[-1] != "say"  # the model has moved on to the next field, so the words are complete
    moves = _moves_in(parsed["moves"]) if "moves" in fields[: fields.index("say")] else None
    return repair_say([t for t in say if isinstance(t, str)], moves, scene=scene, limit=limit, whole=written)


@dataclass
class ClassroomDeps:
    """What the tutor and its checks need for one reply."""

    instructions: str
    facts: TurnFacts
    search: Callable[[str], list[Passage]]
    passages: dict[str, Passage] = field(default_factory=dict)

    def __post_init__(self) -> None:
        self.passages.update({p.source.chunk_id: p for p in self.facts.passages})

    def read_partial(self, raw_json: str) -> TutorAnswer | None:
        """The part of a half-written reply that can be shown now, or None when there is nothing yet."""
        shown = read_words(raw_json, scene=self.facts.step.scene, limit=self.facts.route.word_limit)
        return TutorAnswer(say=shown) if shown else None

    def scripted_answer(self) -> TutorAnswer:
        """The reply used when no AI provider is configured."""
        return scripted_answer(self.facts)
