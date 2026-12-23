"""The short test at the end of a lesson. Its questions come from the lesson's own file and nowhere else."""

from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime
from random import Random
from uuid import uuid4

from core.domain import (
    Assessment,
    ChoiceOption,
    Distractor,
    ItemId,
    MultipleChoiceItem,
    Response,
    SlugId,
    UserId,
)
from core.domain.steps import StepLesson, TestQuestion


def _as_item(lesson: StepLesson, number: int, question: TestQuestion, order: Random) -> MultipleChoiceItem:
    """One question with its answers in the order they will be shown.

    Answers are named by where they end up on screen, so a name says nothing about which one is right.
    """
    shown = [(f"opt_{n}", c) for n, c in enumerate(order.sample(question.choices, len(question.choices)), start=1)]
    right_id, right = next((option_id, choice) for option_id, choice in shown if choice.correct)
    return MultipleChoiceItem(
        item_id=f"item.{lesson.session_id.removeprefix('session.')}_t{number}",
        concept_ids=[lesson.steps[question.step - 1].concept_ids[0]],
        step=question.step,
        prompt=question.prompt,
        options=[ChoiceOption(option_id=option_id, label=choice.text) for option_id, choice in shown],
        correct_option_id=right_id,
        explanation=right.reply,
        distractors=[
            Distractor(option_id=option_id, label=choice.text, misconception=choice.reply)
            for option_id, choice in shown
            if not choice.correct
        ],
        his_own=question.his_own,
    )


def new_lesson_test(
    lesson: StepLesson, *, user_id: UserId, now: datetime, last_order: Sequence[ItemId] = ()
) -> Assessment:
    """All of the lesson's questions, shuffled once and then frozen. `last_order` is the order not to repeat."""
    assessment_id = f"asmt.{uuid4().hex[:16]}"
    order = Random(assessment_id)
    items = [_as_item(lesson, n, question, order) for n, question in enumerate(lesson.test, start=1)]
    order.shuffle(items)
    while len(items) > 1 and [item.item_id for item in items] == list(last_order):
        order.shuffle(items)
    return Assessment(
        assessment_id=assessment_id,
        user_id=user_id,
        session_id=lesson.session_id,
        items=items,
        created_at=now,
    )


def picks_of(questions: Sequence[MultipleChoiceItem], responses: Sequence[Response]) -> dict[ItemId, SlugId]:
    """The answer standing on each question: the last one saved. A question nobody answered is left out."""
    choices = {question.item_id: {option.option_id for option in question.options} for question in questions}
    picks: dict[ItemId, SlugId] = {}
    for response in responses:
        picked = response.answer.get("selected_option_id")
        if isinstance(picked, str) and picked in choices.get(response.item_id, ()):
            picks[response.item_id] = picked
    return picks
