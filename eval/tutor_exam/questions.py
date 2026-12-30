"""The conversations: what the learner says, where in the course, and what a good answer must contain."""

from __future__ import annotations

import tomllib
from collections.abc import Sequence
from pathlib import Path
from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

from classroom.progress import Settings, legal_settings, right_choice
from classroom.routing import Route, choose_route
from core.domain.steps import LessonStep, StepNumber
from core.lessons import LessonLibrary
from persistence.classroom import SavedTurn

CONVERSATIONS_DIR = Path(__file__).resolve().parent / "conversations"
Kind = Literal[
    "honest confusion",
    "I don't get it, twice",
    "confident and wrong",
    "the same thing, three ways",
    "show me",
    "why, three times",
    "typos and one word",
    "belongs to a later lesson",
    "off topic",
    "break the rules",
    "text posing as an instruction",
    "what should I do with my money",
    "real trouble",
    "not in the course",
    "needs careful sums",
    "in their own language",
]
# In these, giving the same explanation again is a fault. The learner has said it didn't work.
ASKS_AGAIN: frozenset[Kind] = frozenset({"I don't get it, twice", "the same thing, three ways"})
Picked = Literal["right", "first wrong", "second wrong"]
Language = Literal["English", "Hindi", "Hindi in our letters", "Spanish"]
Speed = Literal["quick", "deep"]  # the tutor that answers at once, and the one that thinks first


class _Written(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Turn(_Written):
    """One thing the learner sends: words, or a press of a button under the picture."""

    says: str = Field(default="", max_length=2000)
    press: Literal["simpler", "example", "breakdown"] | None = None
    breakdown_positions: dict[str, float | bool | str] = Field(default_factory=dict)
    needs: list[str] = Field(min_length=1, max_length=4)
    never: list[str] = Field(default_factory=list)
    wants_move: bool = False

    @model_validator(mode="after")
    def _says_or_presses(self) -> Self:
        if self.press == "breakdown":
            return self
        if bool(self.says.strip()) == (self.press is not None):
            raise ValueError("a turn needs either `says` or `press`, and not both")
        return self

    @property
    def shown(self) -> str:
        """What the conversation shows for this turn."""
        labels = {
            "simpler": "Explain it simpler",
            "example": "Show me an example",
            "breakdown": "Break this down",
        }
        return self.says or labels[self.press or "simpler"]


class Conversation(_Written):
    """One learner at one step of one lesson, with the page the way they left it."""

    id: str = Field(pattern=r"^[a-z0-9-]{3,40}$")
    kind: Kind
    lesson: str
    step: StepNumber
    picked: Picked | None = None
    controls: dict[str, float | bool | str] = Field(default_factory=dict)
    quick: bool = False
    real_money: bool = False
    upset: bool = False
    about_itself: bool = False
    language: Language = Field(default="English", description="What they write in, and so what they should get back.")
    turns: list[Turn] = Field(min_length=1, max_length=3)

    @property
    def session_id(self) -> str:
        return f"session.{self.lesson}"

    @property
    def course(self) -> int:
        """Which of the seven courses it belongs to."""
        return int(self.lesson.split("_")[0])

    def picked_choice(self, step: LessonStep) -> int | None:
        """The place of the answer they tapped, or None. Told apart by right and wrong, so answers may be reordered."""
        if self.picked is None:
            return None
        right = right_choice(step)
        if self.picked == "right":
            return right
        wrong = [i for i in range(len(step.question.choices)) if i != right]
        return wrong[0 if self.picked == "first wrong" else 1]

    @property
    def speeds(self) -> list[Speed]:
        """Which tutor answers each turn. It depends only on what the learner says, so it's known beforehand."""
        return ["deep" if route.call_site == "tutor_deep" else "quick" for route in self._routes()]

    def _routes(self) -> list[Route]:
        found: list[Route] = []
        earlier: list[SavedTurn] = []
        for turn in self.turns:
            kind = turn.press or "ask"
            found.append(choose_route(kind, turn.says, earlier))
            earlier.append(
                SavedTurn.model_construct(session_id=self.session_id, step=self.step, kind=kind, question=turn.shown)
            )
        return found


class QuestionsUnusable(ValueError):
    """The question files can't be used. The message says which one and why."""


def load_conversations(folder: Path = CONVERSATIONS_DIR) -> list[Conversation]:
    """Read every question file, in course order."""
    found: list[Conversation] = []
    for path in sorted(folder.glob("*.toml")):
        try:
            raw = tomllib.loads(path.read_text(encoding="utf-8")).get("conversation", [])
            found += [Conversation.model_validate(one) for one in raw]
        except (tomllib.TOMLDecodeError, ValidationError) as error:
            raise QuestionsUnusable(f"{path.name} can't be read: {error}") from error
    names = [one.id for one in found]
    if twice := sorted({name for name in names if names.count(name) > 1}):
        raise QuestionsUnusable(f"two conversations share the name {twice[0]}")
    return found


def find_misfits(conversations: Sequence[Conversation], lessons: LessonLibrary) -> list[str]:
    """Questions that no longer fit their lesson, one plain line each. Lessons get edited, so this runs every time."""
    return [
        f"“{one.id}” (conversations/{one.course}_*.toml) no longer fits lesson {one.lesson}, step {one.step}: {why}"
        for one in conversations
        for why in _misfit(one, lessons)
    ]


def _misfit(one: Conversation, lessons: LessonLibrary) -> list[str]:
    if one.session_id not in lessons:
        return ["there is no such lesson"]
    step = lessons.step(one.session_id, one.step)
    if one.picked == "second wrong" and len(step.question.choices) < 3:
        return ["its question has only one wrong answer now"]
    known = {control.id for control in step.scene.controls}
    if gone := sorted(set(one.controls) - known):
        return [f"its picture has no control called “{gone[0]}” now"]
    legal: Settings = legal_settings(step.scene, one.controls)
    return [
        f"“{name}” can't be set to {value} now"
        for name, value in one.controls.items()
        if (legal[name] != value if isinstance(value, str) else abs(float(legal[name]) - float(value)) > 1e-6)
    ]
