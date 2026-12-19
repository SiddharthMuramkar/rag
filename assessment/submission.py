"""Submission evaluation, atomic mastery certification, and result view assembly (§4.2, §4.3, §9.1)."""

from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime

from assessment.ports import AttemptImmutableError
from assessment.remediation import AttemptEvaluation, compute_dependent_session_gates, evaluate_attempt_outcome
from assessment.review_handoff import build_post_test_milestone, build_review_handoffs
from assessment.views import AssessmentResultView
from core.domain import (
    Assessment,
    AssessmentItemRole,
    Attempt,
    ConceptBreakdown,
    ConceptId,
    ItemGrade,
    SessionId,
    UserId,
)
from core.loader import CurriculumCatalog
from persistence.assessment_repo import AssessmentRepository
from persistence.db import Connection
from persistence.lab_repo import LabRepository
from persistence.mastery_repo import MasteryRepository
from persistence.misconception_repo import MisconceptionRepository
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
    completed_labs = LabRepository(repo.db).list_completed_lab_ids(user_id=user_id)
    unlocked, blocked, next_session_id, next_session_title = compute_dependent_session_gates(
        catalog=catalog,
        session_id=assessment.session_id,
        completed_session_ids=list_completed_session_ids(repo.db, user_id=user_id),
        completed_lab_ids=completed_labs,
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
        review_handoffs=build_review_handoffs(
            catalog=catalog, assessment=assessment, grades=grades, breakdown=breakdown
        ),
        unlocked_session_ids=unlocked,
        blocked_session_ids=blocked,
        next_session_id=next_session_id,
        next_session_title=next_session_title,
        next_lab_milestone=build_post_test_milestone(
            session_id=assessment.session_id, passed=passed, completed_lab_ids=completed_labs
        ),
    )


def _find_probing_grade_and_role(
    concept_id: ConceptId,
    grades: Sequence[ItemGrade],
    assessment: Assessment,
    *,
    passed: bool,
) -> tuple[ItemGrade, AssessmentItemRole]:
    """Return (probing_grade, role) for concept_id, treating interleaved-only concepts as interleaved_review."""
    matching = [
        g
        for g in grades
        if concept_id in g.concept_ids or (g.remediation is not None and g.remediation.concept_id == concept_id)
    ]
    if not matching:
        return grades[0], assessment.role_for(grades[0].item_id)
    current = [g for g in matching if g.role == "current_lesson" and assessment.role_for(g.item_id) == "current_lesson"]
    candidates = current if current else matching
    role: AssessmentItemRole = "current_lesson" if current else "interleaved_review"
    preferred = [g for g in candidates if g.correct is passed]
    return (preferred[0] if preferred else candidates[0]), role


def _missed_grade_summary(grade: ItemGrade, fallback: str) -> str:
    """Return an answer-key-free misconception summary for one missed ItemGrade."""
    raw = grade.remediation.reason if grade.remediation is not None and grade.remediation.reason.strip() else fallback
    cleaned = " ".join(raw.split("Official solution:", 1)[0].split()).strip()
    return cleaned or fallback


def write_attempt_mastery_evidence(
    *,
    conn: Connection,
    mastery_repo: MasteryRepository,
    user_id: UserId,
    assessment: Assessment,
    attempt: Attempt,
    evaluation: AttemptEvaluation,
    submitted_at: datetime,
    misconception_repo: MisconceptionRepository | None = None,
) -> None:
    """Record mastery evidence and misconception_ledger transitions inside the active submission transaction."""
    breakdown_by_cid = {entry.concept_id: entry for entry in evaluation.concept_breakdown}
    missed_grades: list[tuple[ConceptId, ItemGrade]] = []
    for grade in evaluation.enriched_grades:
        if grade.correct:
            continue
        target_cid = grade.remediation.concept_id if grade.remediation is not None else grade.concept_ids[0]
        missed_grades.append((target_cid, grade))
    missed_concept_ids = {cid for cid, _ in missed_grades}

    for entry in evaluation.concept_breakdown:
        passed = entry.status == "solid"
        probing, role = _find_probing_grade_and_role(
            entry.concept_id, evaluation.enriched_grades, assessment, passed=passed
        )
        mastery_repo.record_assessment_evidence(
            user_id=user_id,
            concept_id=entry.concept_id,
            passed=passed,
            attempt_id=attempt.attempt_id,
            item_id=probing.item_id,
            source_id=assessment.assessment_id,
            summary=entry.summary,
            role=role,
            recorded_at=submitted_at,
            connection=conn,
        )
        if misconception_repo is not None and passed and entry.concept_id not in missed_concept_ids:
            misconception_repo.resolve_for_concept(
                user_id=user_id,
                concept_id=entry.concept_id,
                resolved_at=submitted_at,
                connection=conn,
            )

    if misconception_repo is not None:
        recorded_concepts: set[ConceptId] = set()
        for missed_cid, grade in missed_grades:
            fallback_summary = (
                breakdown_by_cid[missed_cid].summary
                if missed_cid in breakdown_by_cid
                else "Revisit this concept before trying again."
            )
            misconception_repo.record_misconception(
                user_id=user_id,
                concept_id=missed_cid,
                source_kind="assessment_item",
                source_id=grade.item_id,
                summary=_missed_grade_summary(grade, fallback_summary),
                recorded_at=submitted_at,
                connection=conn,
            )
            recorded_concepts.add(missed_cid)
        for entry in evaluation.concept_breakdown:
            if entry.status != "gap" or entry.concept_id in recorded_concepts:
                continue
            probing, _ = _find_probing_grade_and_role(
                entry.concept_id, evaluation.enriched_grades, assessment, passed=False
            )
            misconception_repo.record_misconception(
                user_id=user_id,
                concept_id=entry.concept_id,
                source_kind="assessment_item",
                source_id=probing.item_id,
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
    misconception_repo = MisconceptionRepository(repo.db)

    def write_mastery(conn: Connection) -> None:
        write_attempt_mastery_evidence(
            conn=conn,
            mastery_repo=mastery_repo,
            user_id=user_id,
            assessment=assessment,
            attempt=attempt,
            evaluation=evaluation,
            submitted_at=submitted_at,
            misconception_repo=misconception_repo,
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
