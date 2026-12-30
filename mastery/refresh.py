"""Which ideas a learner has probably started to forget. Powers Worth Another Look via the unified scheduler."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from core.domain import ConceptId, FormulaId, FormulaRecallStage, MisconceptionEntry, SessionId, UserId
from core.domain.steps import StepNumber
from core.formulas import index_lesson_formulas
from core.lessons import LessonLibrary
from core.loader import CurriculumCatalog
from mastery.scheduler import rank_refresh_items
from persistence.formula_repo import FormulaRepository
from persistence.mastery_repo import MasteryRepository
from persistence.misconception_repo import MisconceptionRepository

_STAGES: tuple[FormulaRecallStage, ...] = ("cloze", "cloze", "parsons", "trap", "transfer", "transfer")


class RefreshChoice(BaseModel):
    """Answer-stripped choice shown inline on Worth Another Look (omits `correct`)."""

    model_config = ConfigDict(extra="forbid")
    text: str = Field(min_length=1)
    reply: str = Field(min_length=1)


class RefreshStepQuestion(BaseModel):
    """Answer-stripped lesson step check embedded on a non-formula Worth Another Look item."""

    model_config = ConfigDict(extra="forbid")
    prompt: str = Field(min_length=1)
    choices: list[RefreshChoice] = Field(min_length=2)


class IdeaToRefresh(BaseModel):
    """One due idea or formula for Worth Another Look, ranked by the unified scheduler."""

    model_config = ConfigDict(extra="forbid")
    concept_id: ConceptId
    name: str = Field(min_length=1)
    introduced_in_session_id: SessionId | None = None
    action_kind: Literal["formula_recall", "step_check"] = "step_check"
    formula_id: FormulaId | None = None
    formula_symbol: str | None = None
    due_stage: FormulaRecallStage | None = None
    step: StepNumber | None = None
    step_question: RefreshStepQuestion | None = None
    has_active_misconception: bool = False
    misconception_summary: str | None = None
    last_seen_at: datetime | None = None


class MasteryOverviewResponse(BaseModel):
    """What `/api/mastery` answers: ideas due for another look, ordered by unified priority."""

    model_config = ConfigDict(extra="forbid")
    evaluated_at: datetime
    due_for_refresh: list[IdeaToRefresh] = Field(default_factory=list)


def _due_stage(review_stage: int, *, has_misconception: bool) -> FormulaRecallStage:
    return "trap" if has_misconception else _STAGES[min(review_stage, 5)]


def _find_step_check(
    lessons: LessonLibrary | None, concept_id: ConceptId, preferred_session: SessionId | None
) -> tuple[StepNumber, RefreshStepQuestion] | None:
    if lessons is None:
        return None
    order = ([preferred_session] if preferred_session and preferred_session in lessons else []) + [
        sid for sid in lessons.lessons if sid != preferred_session
    ]
    for sid in order:
        for step in lessons.get(sid).steps:
            if concept_id in step.concept_ids:
                return step.step, RefreshStepQuestion(
                    prompt=step.question.prompt,
                    choices=[RefreshChoice(text=c.text, reply=c.reply) for c in step.question.choices],
                )
    return None


def ideas_to_refresh(
    catalog: CurriculumCatalog, repo: MasteryRepository, user_id: UserId, *, now: datetime | None = None,
    lessons: LessonLibrary | None = None, formula_repo: FormulaRepository | None = None,
    misconception_repo: MisconceptionRepository | None = None,
) -> MasteryOverviewResponse:  # fmt: skip
    """List ideas due for another look ordered by Tier 0 misconception -> Tier 1 formula -> Tier 2 mastery."""
    now = now or datetime.now(UTC)
    graph = catalog.concept_graph
    active_map: dict[ConceptId, MisconceptionEntry] = {}
    if misconception_repo is not None:
        for entry in misconception_repo.list_misconceptions(user_id=user_id, states=["active"], limit=200):
            active_map.setdefault(entry.concept_id, entry)
    f_index = index_lesson_formulas(lessons) if lessons is not None else {}
    ranked = rank_refresh_items(
        known_concepts=frozenset(c.concept_id for c in graph.all_concepts()), mastery=repo.get_mastery(user_id),
        formulas=formula_repo.list_states(user_id) if formula_repo is not None else [],
        active_misconceptions=active_map, now=now,
    )  # fmt: skip
    items: list[IdeaToRefresh] = []
    for cand in ranked:
        concept, has_misc = graph.get(cand.concept_id), cand.misconception is not None
        misc_summary = cand.misconception.summary if cand.misconception is not None else None
        if cand.formula is not None and cand.formula.formula_id in f_index:
            _, step_num, step_formula = f_index[cand.formula.formula_id]
            items.append(IdeaToRefresh(
                concept_id=cand.concept_id, name=concept.name,
                introduced_in_session_id=cand.formula.session_id or concept.introduced_in_session_id,
                action_kind="formula_recall", formula_id=cand.formula.formula_id, formula_symbol=step_formula.symbol,
                due_stage=_due_stage(cand.formula.review_stage, has_misconception=has_misc), step=step_num,
                has_active_misconception=has_misc, misconception_summary=misc_summary, last_seen_at=cand.last_seen_at,
            ))  # fmt: skip
            continue
        found = _find_step_check(lessons, cand.concept_id, concept.introduced_in_session_id)
        items.append(IdeaToRefresh(
            concept_id=cand.concept_id, name=concept.name, introduced_in_session_id=concept.introduced_in_session_id,
            action_kind="step_check", step=found[0] if found else None, step_question=found[1] if found else None,
            has_active_misconception=has_misc, misconception_summary=misc_summary, last_seen_at=cand.last_seen_at,
        ))  # fmt: skip
    return MasteryOverviewResponse(evaluated_at=now, due_for_refresh=items)
