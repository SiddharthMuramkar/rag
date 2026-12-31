"""What the tutor works from while it writes one reply. Needs no AI library, so saving a lesson never loads one."""

from __future__ import annotations

import math
import re
from collections.abc import Callable
from dataclasses import dataclass, field

import pydantic_core

from classroom.context import TurnFacts
from classroom.models import BreakdownTutorOutput, PictureMove, RoutineTutorOutput, TutorAnswer
from classroom.offline import scripted_answer
from classroom.passages import Passage
from classroom.repair import repair_say
from core.domain.scene_cards import Scene

BUILDING_BREAKDOWN_STATUS = "Building a breakdown widget…"
_WORKED_NUM_RE = re.compile(r"-?\d+(?:,\d{3})*(?:\.\d+)?%?")


def _moves_in(raw: object) -> list[PictureMove]:
    """The picture moves of a half-written reply. One that can't be read is left out, as in the finished reply."""
    named = [m for m in raw if isinstance(m, dict) and m.get("control")] if isinstance(raw, list) else []
    return [PictureMove(control=str(m["control"]), value=str(m.get("value", ""))) for m in named]


def read_words(raw_json: str, *, scene: Scene, limit: int, known_moves: bool = False) -> list[str] | None:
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
    if known_moves:
        moves: list[PictureMove] | None = []
    else:
        moves = _moves_in(parsed["moves"]) if "moves" in fields[: fields.index("say")] else None
    return repair_say([t for t in say if isinstance(t, str)], moves, scene=scene, limit=limit, whole=written)


@dataclass
class ClassroomDeps:
    """What the tutor and its checks need for one reply."""

    instructions: str
    facts: TurnFacts
    search: Callable[[str], list[Passage]]
    passages: dict[str, Passage] = field(default_factory=dict)
    validated_breakdown: Scene | None = None
    worked_numbers: set[float] = field(default_factory=set)
    breakdown_dropped_code: str | None = None
    breakdown_dropped_reason: str | None = None

    def __post_init__(self) -> None:
        self.passages.update({p.source.chunk_id: p for p in self.facts.passages})

    def read_partial(self, raw_json: str) -> TutorAnswer | None:
        """The part of a half-written reply that can be shown now, or None when there is nothing yet."""
        shown = read_words(
            raw_json,
            scene=self.facts.step.scene,
            limit=self.facts.route.word_limit,
            known_moves=self.facts.route.breakdown,
        )
        return TutorAnswer(say=shown) if shown else None

    def read_status(self, raw_json: str) -> str | None:
        """Emit a quiet build status line once top-level `breakdown` begins streaming in partial JSON."""
        if not self.facts.route.breakdown:
            return None
        try:
            parsed = pydantic_core.from_json(raw_json.strip(), allow_partial="trailing-strings")
        except ValueError:
            return None
        if isinstance(parsed, dict) and parsed.get("breakdown") is not None:
            return BUILDING_BREAKDOWN_STATUS
        return None

    def record_worked_output(self, result_text: str) -> None:
        """Extract finite numbers computed by `work_out` so Layer 4 grounding accepts them."""
        if "=" not in result_text:
            return
        rhs = result_text.split("=", 1)[1]
        for token in _WORKED_NUM_RE.findall(rhs):
            pct = token.endswith("%")
            cleaned = token.rstrip("%").replace(",", "")
            try:
                val = float(cleaned)
            except ValueError:
                continue
            if math.isfinite(val):
                self.worked_numbers.add(val)
                if pct:
                    self.worked_numbers.add(val / 100.0)

    def scripted_answer(self) -> RoutineTutorOutput | BreakdownTutorOutput:
        """The reply used when no AI provider is configured."""
        return scripted_answer(self.facts)
