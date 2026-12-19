"""Answer-key-free post-submit Review with Tutor handoffs and misconception state transitions (#100)."""

from __future__ import annotations

from collections.abc import Collection, Mapping, Sequence
from datetime import datetime

import core.progression as core_progression
from assessment.ports import AssessmentNotFoundError, AttemptImmutableError
from assessment.remediation import find_remediation_beats, strip_rubric_points
from assessment.views import AssessmentReviewHandoffResponse, PostTestMilestoneView, ReviewHandoffView
from core.domain import (
    Assessment,
    Attempt,
    BeatId,
    ConceptBreakdown,
    ConceptId,
    Item,
    ItemGrade,
    ItemId,
    Lesson,
    ObjectiveId,
    RungNumber,
    SessionId,
    UserId,
)
from core.lab_milestones import lab_milestone_after_session
from core.loader import CurriculumCatalog
from persistence.assessment_repo import AssessmentRepository
from persistence.misconception_repo import MisconceptionRepository

_DEFAULT_RUNG_BY_TYPE: dict[str, RungNumber] = {
    "multiple_choice": 1,
    "numeric": 2,
    "classification": 2,
    "model_task": 2,
    "interpretation": 3,
}


def _resolve_target_session(
    *,
    catalog: CurriculumCatalog,
    current_session_id: SessionId,
    current_concept_ids: set[ConceptId],
    objective_to_session: Mapping[ObjectiveId, SessionId],
    grade: ItemGrade,
    concept_id: ConceptId,
) -> SessionId:
    """Route earlier-lesson and prerequisite misses back to the earlier Lesson teaching that concept."""
    concept = catalog.concept_graph.get(concept_id) if concept_id in catalog.concept_graph else None
    intro_sid = (
        concept.introduced_in_session_id
        if concept is not None and concept.introduced_in_session_id is not None
        else current_session_id
    )

    if grade.role == "interleaved_review":
        obj_sid = objective_to_session.get(grade.objective_id)
        if obj_sid is not None and obj_sid != current_session_id:
            return obj_sid
        return intro_sid

    if concept_id in current_concept_ids:
        return current_session_id
    return intro_sid


def _resolve_target_rung_and_beat(
    *,
    target_lesson: Lesson,
    item: Item | None,
    concept_id: ConceptId,
    explicit_beat_id: BeatId | None,
) -> tuple[RungNumber, BeatId | None]:
    """Choose the target Abstraction Ladder rung (1|2|3) and optional v1 beat fallback."""
    default_rung: RungNumber = _DEFAULT_RUNG_BY_TYPE.get(item.item_type if item is not None else "", 1)
    if target_lesson.pedagogy_version == "v2_ladder":
        matching_rungs = [r.rung for r in target_lesson.rungs if concept_id in r.concept_ids]
        if default_rung in matching_rungs:
            return default_rung, None
        if matching_rungs:
            closest = min(matching_rungs, key=lambda r: (abs(r - default_rung), r))
            return closest, None
        return default_rung, None

    explicit = (explicit_beat_id,) if explicit_beat_id is not None else ()
    beats = find_remediation_beats(concept_id, target_lesson, explicit, allow_fallback=True)
    return default_rung, (beats[0] if beats else None)


def _clean_handoff_summary(
    *,
    concept_title: str,
    target_session_title: str,
    breakdown_entry: ConceptBreakdown | None,
) -> str:
    """Produce a calm, answer-key-free concept review prompt without exposing test solutions."""
    if breakdown_entry is not None and breakdown_entry.status == "gap":
        cleaned = strip_rubric_points(breakdown_entry.summary.split("Official solution:", 1)[0]).strip()
        if cleaned:
            return cleaned
    return f"Review {concept_title} with the tutor in {target_session_title}."


def build_review_handoffs(
    *,
    catalog: CurriculumCatalog,
    assessment: Assessment,
    grades: Sequence[ItemGrade],
    breakdown: Sequence[ConceptBreakdown],
) -> list[ReviewHandoffView]:
    """Build one answer-key-free ReviewHandoffView per missed question, even when the Attempt passed."""
    item_by_id = {it.item_id: it for it in assessment.items}
    breakdown_by_cid = {entry.concept_id: entry for entry in breakdown}
    current_concept_ids = {cid for obj in catalog.get_objectives(assessment.session_id) for cid in obj.concept_ids}
    objective_to_session: dict[ObjectiveId, SessionId] = {
        obj_id: sess.session_id for sess in catalog.sessions for obj_id in sess.objective_ids
    }

    handoffs: list[ReviewHandoffView] = []
    for grade in grades:
        if grade.correct:
            continue
        concept_id = grade.remediation.concept_id if grade.remediation is not None else grade.concept_ids[0]
        concept_title = (
            catalog.concept_graph.get(concept_id).name if concept_id in catalog.concept_graph else concept_id
        )
        target_session_id = _resolve_target_session(
            catalog=catalog,
            current_session_id=assessment.session_id,
            current_concept_ids=current_concept_ids,
            objective_to_session=objective_to_session,
            grade=grade,
            concept_id=concept_id,
        )
        target_session = catalog.get_session(target_session_id)
        target_lesson = catalog.get_lesson(target_session_id)
        explicit_beat = (
            grade.remediation.beat_id
            if (grade.remediation is not None and target_session_id == assessment.session_id)
            else None
        )
        target_rung, target_beat_id = _resolve_target_rung_and_beat(
            target_lesson=target_lesson,
            item=item_by_id.get(grade.item_id),
            concept_id=concept_id,
            explicit_beat_id=explicit_beat,
        )
        handoffs.append(
            ReviewHandoffView(
                item_id=grade.item_id,
                concept_id=concept_id,
                concept_title=concept_title,
                target_session_id=target_session_id,
                target_session_title=target_session.title,
                target_rung=target_rung,
                target_beat_id=target_beat_id,
                is_earlier_lesson=(target_session_id != assessment.session_id),
                summary=_clean_handoff_summary(
                    concept_title=concept_title,
                    target_session_title=target_session.title,
                    breakdown_entry=breakdown_by_cid.get(concept_id),
                ),
            )
        )
    return handoffs


def record_review_handoff(
    *,
    catalog: CurriculumCatalog,
    repo: AssessmentRepository,
    user_id: UserId,
    assessment: Assessment,
    attempt: Attempt,
    concept_id: ConceptId,
    item_id: ItemId | None,
    recorded_at: datetime,
) -> AssessmentReviewHandoffResponse:
    """Validate a submitted missed-question handoff and mark its active misconception(s) reviewed."""
    if attempt.status != "submitted":
        raise AttemptImmutableError(f"Attempt {attempt.attempt_id!r} must be submitted before starting tutor review.")

    handoffs = build_review_handoffs(
        catalog=catalog,
        assessment=assessment,
        grades=attempt.item_grades,
        breakdown=attempt.concept_breakdown,
    )
    matched: ReviewHandoffView | None = None
    if item_id is not None:
        matched = next((h for h in handoffs if h.item_id == item_id and h.concept_id == concept_id), None)
        if matched is None:
            matched = next((h for h in handoffs if h.item_id == item_id), None)
    else:
        matched = next((h for h in handoffs if h.concept_id == concept_id), None)

    if matched is None:
        raise AssessmentNotFoundError(
            f"No missed question for concept {concept_id!r} on submitted assessment {assessment.assessment_id!r}."
        )

    misc_repo = MisconceptionRepository(repo.db)
    reviewed_count = misc_repo.mark_concept_reviewed(
        user_id=user_id,
        concept_id=matched.concept_id,
        updated_at=recorded_at,
    )
    missed_grade = next((g for g in attempt.item_grades if g.item_id == matched.item_id and not g.correct), None)
    if missed_grade is not None and missed_grade.concept_ids:
        primary_cid = missed_grade.concept_ids[0]
        if primary_cid != matched.concept_id:
            reviewed_count += misc_repo.mark_concept_reviewed(
                user_id=user_id,
                concept_id=primary_cid,
                updated_at=recorded_at,
            )
    return AssessmentReviewHandoffResponse(handoff=matched, reviewed_count=reviewed_count)


def build_post_test_milestone(
    *,
    session_id: SessionId,
    passed: bool,
    completed_lab_ids: Collection[str],
) -> PostTestMilestoneView | None:
    """Return an optional Lab offer or incomplete Class-end gate CTA anchored after a passed test."""
    if not passed:
        return None
    milestone = lab_milestone_after_session(session_id)
    if milestone is None:
        return None
    enabled = set(core_progression.default_enabled_lab_ids())
    if milestone.lab_id not in enabled or milestone.lab_id in set(completed_lab_ids):
        return None
    unlocks_class = milestone.class_number + 1 if milestone.is_class_gate and milestone.class_number < 7 else None
    return PostTestMilestoneView(
        lab_id=milestone.lab_id,
        title=milestone.title,
        summary=milestone.summary,
        is_class_gate=milestone.is_class_gate,
        unlocks_class_number=unlocks_class,
        href=f"/learn/lab/{milestone.lab_id}",
    )
