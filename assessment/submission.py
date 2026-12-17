"""Submission evaluation, atomic mastery certification, and result view assembly (§4.2, §4.3, §9.1)."""

from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime

from assessment.ports import AttemptImmutableError
from assessment.remediation import AttemptEvaluation, compute_dependent_session_gates, evaluate_attempt_outcome
from assessment.views import AssessmentResultView
from core.domain import Assessment, Attempt, ConceptBreakdown, ConceptId, ItemGrade, SessionId, UserId
from core.loader import CurriculumCatalog
from persistence.assessment_repo import AssessmentRepository
from persistence.db import Connection
from persistence.mastery_repo import MasteryRepository
from persistence.progression import get_unlock_all, list_completed_session_ids, record_session_completion


def evaluate_session_grades(
    *,
    catalog: CurriculumCatalog,
    session_id: SessionId,
    grades: Sequence[ItemGrade],
) -> AttemptEvaluation:
    """Evaluate graded items against session Objectives and Concept titles to build the diagnostic work order."""
    lesson = catalog.get_lesson(session_id)
    objectives = catalog.get_objectives(session_id)
    concept_names = {c.concept_id: c.name for c in catalog.concept_graph.all_concepts()}
    return evaluate_attempt_outcome(
        lesson=lesson,
        objectives=objectives,
        grades=grades,
        concept_titles=concept_names,
    )


def build_result_view(
    *,
    catalog: CurriculumCatalog,
    repo: AssessmentRepository,
    user_id: UserId,
    assessment: Assessment,
    attempt: Attempt,
    submitted_at: datetime,
    passed: bool,
    evaluation: AttemptEvaluation,
    breakdown: list[ConceptBreakdown],
    grades: list[ItemGrade],
) -> AssessmentResultView:
    """Assemble the immutable per-Concept diagnostic work order and linear next-session unlock gates (§4.3)."""
    session = catalog.get_session(assessment.session_id)
    unlocked, blocked, next_session_id, next_session_title = compute_dependent_session_gates(
        catalog=catalog,
        session_id=assessment.session_id,
        completed_session_ids=list_completed_session_ids(repo.db, user_id=user_id),
        unlock_all=get_unlock_all(repo.db, user_id=user_id),
        attempt_passed=passed,
    )
    return AssessmentResultView(
        assessment_id=assessment.assessment_id,
        attempt_id=attempt.attempt_id,
        session_id=assessment.session_id,
        session_title=session.title,
        submitted_at=submitted_at,
        passed=passed,
        failed_critical_objective_ids=evaluation.failed_critical_objective_ids,
        objective_outcomes=evaluation.objective_outcomes,
        concept_breakdown=breakdown,
        item_grades=grades,
        unlocked_session_ids=unlocked,
        blocked_session_ids=blocked,
        next_session_id=next_session_id,
        next_session_title=next_session_title,
    )


def _find_probing_grade(concept_id: ConceptId, grades: Sequence[ItemGrade]) -> ItemGrade:
    """Return the first ItemGrade probing or remediating concept_id, falling back to the first grade."""
    return next(
        (
            g
            for g in grades
            if concept_id in g.concept_ids or (g.remediation is not None and g.remediation.concept_id == concept_id)
        ),
        grades[0],
    )


def write_attempt_mastery_evidence(
    *,
    conn: Connection,
    mastery_repo: MasteryRepository,
    user_id: UserId,
    assessment: Assessment,
    attempt: Attempt,
    evaluation: AttemptEvaluation,
    submitted_at: datetime,
) -> None:
    """Record immutable assessment_item MasteryEvidence rows inside the active submission transaction (§9.1)."""
    # Only isolated test-surface evidence may grant 'solid' (§9.1); gaps step below 'working'.
    for entry in evaluation.concept_breakdown:
        probing = _find_probing_grade(entry.concept_id, evaluation.enriched_grades)
        mastery_repo.record_assessment_evidence(
            user_id=user_id,
            concept_id=entry.concept_id,
            passed=(entry.status == "solid"),
            attempt_id=attempt.attempt_id,
            item_id=probing.item_id,
            source_id=assessment.assessment_id,
            summary=entry.summary,
            recorded_at=submitted_at,
            connection=conn,
        )


def finalize_submission(
    *,
    catalog: CurriculumCatalog,
    repo: AssessmentRepository,
    mastery_repo: MasteryRepository,
    user_id: UserId,
    assessment: Assessment,
    attempt: Attempt,
    raw_grades: Sequence[ItemGrade],
    submitted_at: datetime,
) -> AssessmentResultView:
    """Evaluate grades, atomically seal the Attempt + write Mastery evidence, and build the result view."""
    evaluation = evaluate_session_grades(catalog=catalog, session_id=assessment.session_id, grades=raw_grades)

    def write_mastery(conn: Connection) -> None:
        write_attempt_mastery_evidence(
            conn=conn,
            mastery_repo=mastery_repo,
            user_id=user_id,
            assessment=assessment,
            attempt=attempt,
            evaluation=evaluation,
            submitted_at=submitted_at,
        )
        if evaluation.passed:
            record_session_completion(
                repo.db,
                user_id=user_id,
                session_id=assessment.session_id,
                completion_kind="test_passed",
                completed_at=submitted_at,
                conn=conn,
            )

    saved = repo.finalize_submitted_attempt(
        attempt_id=attempt.attempt_id,
        submitted_at=submitted_at,
        item_grades=evaluation.enriched_grades,
        concept_breakdown=evaluation.concept_breakdown,
        passed=evaluation.passed,
        response_count=len(attempt.responses),
        write_mastery=write_mastery,
    )
    if not saved:
        raise AttemptImmutableError("The attempt changed while grading. Refresh to see its current status.")

    return build_result_view(
        catalog=catalog,
        repo=repo,
        user_id=user_id,
        assessment=assessment,
        attempt=attempt,
        submitted_at=submitted_at,
        passed=evaluation.passed,
        evaluation=evaluation,
        breakdown=evaluation.concept_breakdown,
        grades=evaluation.enriched_grades,
    )


def load_submitted_result(
    *,
    catalog: CurriculumCatalog,
    repo: AssessmentRepository,
    user_id: UserId,
    assessment: Assessment,
    attempt: Attempt,
) -> AssessmentResultView:
    """Reconstruct the immutable per-Concept diagnostic result for a previously submitted Attempt."""
    if attempt.status != "submitted" or attempt.submitted_at is None or attempt.passed is None:
        raise AttemptImmutableError(f"Attempt {attempt.attempt_id!r} has not been submitted yet.")

    evaluation = evaluate_session_grades(
        catalog=catalog,
        session_id=assessment.session_id,
        grades=attempt.item_grades,
    )
    return build_result_view(
        catalog=catalog,
        repo=repo,
        user_id=user_id,
        assessment=assessment,
        attempt=attempt,
        submitted_at=attempt.submitted_at,
        passed=attempt.passed,
        evaluation=evaluation,
        breakdown=attempt.concept_breakdown or evaluation.concept_breakdown,
        grades=attempt.item_grades,
    )
