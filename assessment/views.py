"""What the test page receives: questions without their answers first, then a result that explains each one."""

from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

from core.domain import (
    Assessment,
    AssessmentId,
    Attempt,
    ChoiceOption,
    ItemId,
    LabId,
    MultipleChoiceItem,
    Response,
    RungNumber,
    Session,
    SessionId,
    SlugId,
)

_HIS_OWN = "Adapted from one of Prof. Damodaran's own test questions."


class AssessmentItemView(BaseModel):
    """One question as shown while the test is open. Nothing here says which answer is right."""

    model_config = ConfigDict(extra="forbid")

    item_id: ItemId
    prompt: str = Field(min_length=1)
    options: list[ChoiceOption] = Field(min_length=2)
    his_own: bool = Field(default=False, description=_HIS_OWN)


class DraftAnswerView(BaseModel):
    """The answer standing on one question while the test is open."""

    model_config = ConfigDict(extra="forbid")

    item_id: ItemId
    answer: dict[str, Any]
    answered_at: datetime


class AssessmentAttemptView(BaseModel):
    """Everything the test page needs to show an open test. The answers stay on the server."""

    model_config = ConfigDict(extra="forbid")

    assessment_id: AssessmentId
    session_id: SessionId
    session_title: str = Field(min_length=1)
    status: Literal["in_progress", "submitted", "discarded"]
    items: list[AssessmentItemView] = Field(description="In the order they are asked.")
    draft_answers: dict[ItemId, DraftAnswerView] = Field(default_factory=dict)


class PostTestMilestoneView(BaseModel):
    """The optional practice lab that follows this lesson."""

    model_config = ConfigDict(extra="forbid")

    lab_id: LabId
    title: str = Field(min_length=1)
    summary: str = Field(min_length=1)
    href: str = Field(min_length=1)


class QuestionResultView(BaseModel):
    """One question looked at again: what the learner picked, what is right and why, and the step that teaches it."""

    model_config = ConfigDict(extra="forbid")

    item_id: ItemId
    prompt: str = Field(min_length=1)
    answers: list[ChoiceOption] = Field(min_length=2, description="In the order they were shown.")
    picked_option_id: SlugId | None = Field(default=None, description="Empty when the question was left unanswered.")
    right_option_id: SlugId
    correct: bool
    reply_to_pick: str | None = None
    reply_to_right: str = Field(min_length=1)
    his_own: bool = Field(default=False, description=_HIS_OWN)
    session_id: SessionId
    step: RungNumber
    step_title: str = Field(min_length=1)
    step_goal: str = Field(min_length=1, description="What that step leaves you able to do.")


class AssessmentResultView(BaseModel):
    """What a finished test shows: how it went, every question explained, and where to go next."""

    model_config = ConfigDict(extra="forbid")

    assessment_id: AssessmentId
    session_id: SessionId
    session_title: str = Field(min_length=1)
    submitted_at: datetime
    passed: bool
    questions: list[QuestionResultView] = Field(description="In the order they were asked.")
    next_session_id: SessionId | None = Field(default=None, description="Only once the learner may open it.")
    next_session_title: str | None = None
    next_lab_milestone: PostTestMilestoneView | None = None


def strip_item_answer_key(item: MultipleChoiceItem) -> AssessmentItemView:
    """Copy across only what may be seen before the test is handed in. A new field stays hidden until named here."""
    return AssessmentItemView(
        item_id=item.item_id, prompt=item.prompt, options=list(item.options), his_own=item.his_own
    )


def draft_of(response: Response) -> DraftAnswerView:
    """A saved answer as the page gets it back."""
    return DraftAnswerView(item_id=response.item_id, answer=response.answer, answered_at=response.answered_at)


def _last_saved(responses: Sequence[Response]) -> dict[ItemId, DraftAnswerView]:
    return {response.item_id: draft_of(response) for response in responses}


def build_attempt_view(*, assessment: Assessment, attempt: Attempt, session: Session) -> AssessmentAttemptView:
    """The open test as the page shows it."""
    return AssessmentAttemptView(
        assessment_id=assessment.assessment_id,
        session_id=assessment.session_id,
        session_title=session.name,
        status=attempt.status,
        items=[strip_item_answer_key(item) for item in assessment.items],
        draft_answers=_last_saved(attempt.responses),
    )
