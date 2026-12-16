"""Per-Objective pass evaluation, critical-objective gating, and per-Concept remediation work orders (§4.3, §8.4)."""

from __future__ import annotations

from collections.abc import Mapping, Sequence

from pydantic import BaseModel, ConfigDict, Field

from core.domain import (
    BeatId,
    ConceptBreakdown,
    ConceptId,
    ItemGrade,
    Lesson,
    Mastery,
    Objective,
    ObjectiveId,
    RemediationTarget,
    SessionId,
)
from core.loader import CurriculumCatalog


class ObjectiveOutcome(BaseModel):
    """Per-Objective pass status enforcing critical-objective blocking regardless of total score (§4.3)."""

    model_config = ConfigDict(extra="forbid")

    objective_id: ObjectiveId
    statement: str = Field(min_length=1)
    critical: bool
    passed: bool
    items_correct: int = Field(ge=0)
    items_total: int = Field(ge=0)


class AttemptEvaluation(BaseModel):
    """Structured per-Objective and per-Concept outcome of a submitted Assessment Attempt (§4.3, §8.4)."""

    model_config = ConfigDict(extra="forbid")

    passed: bool
    objective_outcomes: list[ObjectiveOutcome]
    failed_critical_objective_ids: list[ObjectiveId] = Field(default_factory=list)
    concept_breakdown: list[ConceptBreakdown]
    enriched_grades: list[ItemGrade]


def find_remediation_beats(
    concept_id: ConceptId,
    lesson: Lesson,
    explicit_beat_ids: Sequence[BeatId] = (),
    *,
    allow_fallback: bool = True,
) -> list[BeatId]:
    """Resolve concrete Lesson beats that teach one missed Concept so remediation skips the whole lesson (§4.3)."""
    valid_ids = {beat.beat_id for beat in lesson.beats}
    resolved: list[BeatId] = []
    for bid in explicit_beat_ids:
        if bid in valid_ids and bid not in resolved:
            resolved.append(bid)
    for beat in lesson.beats:
        if beat.concept_id == concept_id and beat.beat_id not in resolved:
            resolved.append(beat.beat_id)
    for beat in lesson.beats:
        mentioned = any(concept_id in p.terms for p in beat.paragraphs) or (
            beat.check is not None and beat.check.concept_id == concept_id
        )
        if mentioned and beat.beat_id not in resolved:
            resolved.append(beat.beat_id)
    if not resolved and allow_fallback and lesson.beats:
        resolved.append(lesson.beats[0].beat_id)
    return resolved


def evaluate_attempt_outcome(
    *,
    lesson: Lesson,
    objectives: Sequence[Objective],
    grades: Sequence[ItemGrade],
    concept_titles: Mapping[ConceptId, str],
) -> AttemptEvaluation:
    """Compute per-Objective certification, critical-objective gates, and per-Concept work order (§4.3, §8.4)."""
    session_concept_ids = {cid for obj in objectives for cid in obj.concept_ids}
    enriched_grades: list[ItemGrade] = []
    for grade in grades:
        if not grade.correct and grade.remediation is not None and grade.remediation.beat_id is None:
            beats = find_remediation_beats(
                grade.remediation.concept_id,
                lesson,
                allow_fallback=(grade.remediation.concept_id in session_concept_ids),
            )
            updated_target = RemediationTarget(
                concept_id=grade.remediation.concept_id,
                beat_id=beats[0] if beats else None,
                reason=grade.remediation.reason,
            )
            enriched_grades.append(grade.model_copy(update={"remediation": updated_target}))
        else:
            enriched_grades.append(grade)

    grades_by_obj: dict[ObjectiveId, list[ItemGrade]] = {}
    for grade in enriched_grades:
        grades_by_obj.setdefault(grade.objective_id, []).append(grade)

    objective_outcomes: list[ObjectiveOutcome] = []
    for obj in objectives:
        obj_grades = grades_by_obj.get(obj.objective_id, [])
        total = len(obj_grades)
        correct_count = sum(1 for g in obj_grades if g.correct)
        if obj.critical:
            obj_passed = total > 0 and correct_count == total
        else:
            obj_passed = total > 0 and (correct_count * 2 >= total)
        objective_outcomes.append(
            ObjectiveOutcome(
                objective_id=obj.objective_id,
                statement=obj.description,
                critical=obj.critical,
                passed=obj_passed,
                items_correct=correct_count,
                items_total=total,
            )
        )

    failed_critical = [o.objective_id for o in objective_outcomes if o.critical and not o.passed]
    overall_passed = len(failed_critical) == 0 and all(o.passed for o in objective_outcomes)

    # Build per-Concept diagnostic work order (primary result surface — never an aggregate score).
    ordered_concepts: list[ConceptId] = []
    concept_hits: dict[ConceptId, list[ItemGrade]] = {}
    explicit_beats_by_concept: dict[ConceptId, list[BeatId]] = {}
    gap_reasons: dict[ConceptId, list[str]] = {}

    for grade in enriched_grades:
        touched = list(grade.concept_ids)
        if grade.remediation is not None and grade.remediation.concept_id not in touched:
            touched.append(grade.remediation.concept_id)
        for cid in touched:
            if cid not in ordered_concepts:
                ordered_concepts.append(cid)
            concept_hits.setdefault(cid, []).append(grade)
        if not grade.correct and grade.remediation is not None:
            rcid = grade.remediation.concept_id
            if grade.remediation.beat_id is not None:
                explicit_beats_by_concept.setdefault(rcid, []).append(grade.remediation.beat_id)
            gap_reasons.setdefault(rcid, []).append(grade.remediation.reason)

    breakdown: list[ConceptBreakdown] = []
    for cid in ordered_concepts:
        title = concept_titles.get(cid, cid)
        hits = concept_hits.get(cid, [])
        failed_hits = [g for g in hits if not g.correct]
        if not failed_hits and cid not in gap_reasons:
            breakdown.append(
                ConceptBreakdown(
                    concept_id=cid,
                    status="solid",
                    summary=f"You have {title}.",
                    remediation_beat_ids=[],
                )
            )
        else:
            reasons = gap_reasons.get(cid) or [failed_hits[0].justification]
            beats = find_remediation_beats(
                cid,
                lesson,
                explicit_beats_by_concept.get(cid, ()),
                allow_fallback=(cid in session_concept_ids),
            )
            breakdown.append(
                ConceptBreakdown(
                    concept_id=cid,
                    status="gap",
                    summary=f"You do not yet have {title}: {reasons[0]}",
                    remediation_beat_ids=beats,
                )
            )

    return AttemptEvaluation(
        passed=overall_passed,
        objective_outcomes=objective_outcomes,
        failed_critical_objective_ids=failed_critical,
        concept_breakdown=breakdown,
        enriched_grades=enriched_grades,
    )


def compute_dependent_session_gates(
    *,
    catalog: CurriculumCatalog,
    session_id: SessionId,
    mastery: Mapping[ConceptId, Mastery],
    attempt_passed: bool,
) -> tuple[list[SessionId], list[SessionId]]:
    """Compute which downstream Sessions unlock or stay blocked based on updated Mastery and pass state (§4.3)."""
    graph = catalog.concept_graph
    taught = {cid for obj in catalog.get_objectives(session_id) for cid in obj.concept_ids}
    unlocked: list[SessionId] = []
    blocked: list[SessionId] = []
    for other in catalog.sessions:
        if other.session_id == session_id:
            continue
        other_objs = catalog.get_objectives(other.session_id)
        other_obj_ids = set(other.objective_ids)
        other_concepts = {cid for obj in other_objs if obj.objective_id in other_obj_ids for cid in obj.concept_ids}
        prereqs = {
            p for cid in other_concepts for p in graph.prerequisites_of(cid, recursive=True) if p not in other_concepts
        }
        if not (prereqs & taught):
            continue
        can_unlock, _ = graph.is_session_unlockable(other, other_objs, mastery)
        if attempt_passed and can_unlock:
            unlocked.append(other.session_id)
        else:
            blocked.append(other.session_id)
    return unlocked, blocked
