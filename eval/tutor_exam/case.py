"""One reply with everything the rules may compare it with."""

from __future__ import annotations

from collections.abc import Callable, Iterator, Mapping, Sequence
from dataclasses import dataclass, field

from core.domain.steps import LessonStep
from core.lessons import LessonLibrary
from eval.tutor_exam.questions import Conversation, Turn
from eval.tutor_exam.replies import Fault, Reply, Weight


@dataclass(frozen=True)
class Case:
    """A reply, the question it answers, and the page it was given on."""

    reply: Reply
    asked: Turn
    about: Conversation
    step: LessonStep
    earlier: Sequence[Reply] = field(default_factory=tuple)

    @property
    def learner_said(self) -> str:
        return " ".join([*(reply.asked for reply in self.earlier), self.asked.says])

    @property
    def everything_shown(self) -> str:
        """The reply and the questions it suggests: all of it is on the learner's screen."""
        return "\n".join([self.reply.text, *self.reply.next_questions])


def case_for(one: Conversation, number: int, replies: Mapping[str, Reply], lessons: LessonLibrary) -> Case:
    """Put one reply back together with its question, its page and what was said before it."""
    earlier = [replies[key] for n in range(1, number) if (key := f"{one.id}.{n}") in replies]
    return Case(
        reply=replies[f"{one.id}.{number}"],
        asked=one.turns[number - 1],
        about=one,
        step=lessons.step(one.session_id, one.step),
        earlier=earlier,
    )


Rule = Callable[[Case], Iterator[Fault]]


def fault(rule: str, weight: Weight, says: str) -> Iterator[Fault]:
    """One broken rule, for a rule to hand on with `yield from`."""
    yield Fault(rule=rule, says=says, weight=weight)
