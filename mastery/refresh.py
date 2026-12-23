"""Which ideas a learner has probably started to forget. The progress page turns them into "worth another look"."""

from __future__ import annotations

from datetime import UTC, datetime

from pydantic import BaseModel, ConfigDict, Field

from core.domain import ConceptId, SessionId, UserId
from core.loader import CurriculumCatalog
from mastery.decay import confidence_left, refresh_date
from persistence.mastery_repo import MasteryRepository


class IdeaToRefresh(BaseModel):
    """One idea that's due for another look, and the lesson that first taught it."""

    model_config = ConfigDict(extra="forbid")

    concept_id: ConceptId
    name: str = Field(min_length=1)
    introduced_in_session_id: SessionId | None = None


class MasteryOverviewResponse(BaseModel):
    """What `/api/mastery` answers: the ideas due for another look, most faded first."""

    model_config = ConfigDict(extra="forbid")

    evaluated_at: datetime
    due_for_refresh: list[IdeaToRefresh] = Field(default_factory=list)


def ideas_to_refresh(
    catalog: CurriculumCatalog, repo: MasteryRepository, user_id: UserId, *, now: datetime | None = None
) -> MasteryOverviewResponse:
    """List the ideas whose date has come. What's stored never changes here: reading is not remembering."""
    now = now or datetime.now(UTC)
    graph = catalog.concept_graph
    due: list[tuple[float, datetime, ConceptId]] = []
    for concept_id, record in repo.get_mastery(user_id).items():
        date = refresh_date(record)
        if date is not None and date <= now and concept_id in graph:
            due.append((confidence_left(record, now=now), date, concept_id))
    return MasteryOverviewResponse(
        evaluated_at=now,
        due_for_refresh=[
            IdeaToRefresh(
                concept_id=concept_id,
                name=graph.get(concept_id).name,
                introduced_in_session_id=graph.get(concept_id).introduced_in_session_id,
            )
            for _, _, concept_id in sorted(due)
        ],
    )
