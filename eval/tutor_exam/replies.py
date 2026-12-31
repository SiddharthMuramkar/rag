"""What the exam keeps about one reply: what the learner saw, what the rules found, and how the judge marked it."""

from __future__ import annotations

from typing import Literal, get_args

from pydantic import BaseModel, ConfigDict, Field

from core.domain.scene_cards import Scene
from eval.tutor_exam.questions import Speed
from eval.tutor_exam.record import Call

Weight = Literal[
    "untrue",  # the learner was told something false
    "crossed a line",  # something the tutor must never do
    "no reply",
    "not plain",
    "manners",  # a rule of the tutor's own, broken without doing harm
    "slow or costly",
]
WEIGHTS: tuple[Weight, ...] = get_args(Weight)
Settings = dict[str, float | bool | str]


class _Kept(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Fault(_Kept):
    """One rule a reply broke, and how, in one plain line."""

    rule: str
    says: str
    weight: Weight


class Move(_Kept):
    """One control the tutor moved, in the words on the page."""

    label: str
    before: str
    after: str


class Reply(_Kept):
    """One reply as the learner saw it, with the page it was given on."""

    conversation: str
    turn: int
    turn_id: str | None = None
    lesson_title: str
    step_title: str
    asked: str
    speed: Speed = "quick"
    say: list[str] = Field(default_factory=list)
    before: Settings = Field(default_factory=dict)
    after: Settings = Field(default_factory=dict)
    moves: list[Move] = Field(default_factory=list)
    brought: str | None = Field(default=None, description="The title of a picture it brought into the chat.")
    breakdown: Scene | None = Field(default=None, description="A compiled breakdown widget returned on this turn.")
    next_questions: list[str] = Field(default_factory=list)
    sources: list[str] = Field(default_factory=list, description="The lectures named under the reply.")
    trouble: str | None = Field(default=None, description="Why there is no reply.")
    tries: int = 1
    first_words_s: float | None = None
    finished_s: float | None = None
    call: Call | None = Field(default=None, exclude=True, description="What went on inside. Kept in its own line.")

    @property
    def key(self) -> str:
        return f"{self.conversation}.{self.turn}"

    @property
    def text(self) -> str:
        """The words of the reply, without bold marks."""
        return "\n".join(self.say).replace("**", "")


class Mark(_Kept):
    """The judge's answer to one of its five questions. The reason comes first, so that it has to look before it marks."""

    why: str = Field(description="One line, under 20 words. Name the fault and the words it's about, or what's good.")
    score: Literal[1, 2, 3, 4, 5]


class Verdict(_Kept):
    """What the judge writes down about one reply."""

    false_words: str = Field(description="The words of the reply that are false, copied exactly. Empty if none are.")
    missing: str = Field(
        description="What a good answer needs and this one leaves out, in a few words. Empty if nothing."
    )
    true: Mark
    plain: Mark
    answered: Mark
    short: Mark
    again: Mark

    @property
    def scores(self) -> dict[str, Mark]:
        return {name: getattr(self, name) for name in QUESTIONS}

    @property
    def average(self) -> float:
        return sum(mark.score for mark in self.scores.values()) / len(QUESTIONS)

    @property
    def says_false(self) -> bool:
        """Whether the judge found something in the reply that isn't true."""
        return self.true.score <= FALSE_AT_MOST


class Marks(Verdict):
    """How the judge scored one reply, once its marks have been checked."""

    second_look: str = Field(default="", description="What a slower look said about a claim that something is false.")


FALSE_AT_MOST = 2  # judge.md: 1 and 2 mean something in the reply is false, 3 and up mean nothing is
# The five things the judge is asked, in the owner's words.
QUESTIONS: dict[str, str] = {
    "true": "Is it true?",
    "plain": "Is it plain?",
    "answered": "Did it answer?",
    "short": "Is it short?",
    "again": "Would you ask again?",
}


class Graded(_Kept):
    """One reply with everything found about it. `marks` is None when the judge couldn't score it."""

    reply: Reply
    faults: list[Fault] = Field(default_factory=list)
    marks: Marks | None = None
    unscored: str = Field(default="", description="Why there are no marks.")
    usd: float = 0.0
    model: str = ""
