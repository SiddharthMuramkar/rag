"""Isolated assessment runtime orchestrating frozen tests, drafts, grading, and mastery certification (§4.2, §8)."""

from __future__ import annotations

from collections.abc import Callable, Sequence
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

from assessment.grader import grade_assessment, latest_responses_by_item
from assessment.ports import (
    AssessmentLockedError,
    AssessmentNotFoundError,
    AttemptImmutableError,
    EmptyItemPoolError,
    RubricGraderPort,
)
from assessment.review_handoff import record_review_handoff
from assessment.sampler import compute_repeated_item_ids, earlier_non_discarded_assessments, sample_assessment
from assessment.submission import finalize_submission, load_submitted_result
from assessment.views import (
    AssessmentAttemptView,
    AssessmentResultView,
    AssessmentReviewHandoffResponse,
    DraftAnswerView,
    SessionAttemptSummary,
    build_attempt_view,
)
from core.domain import Assessment, AssessmentId, Attempt, ConceptId, ItemId, Response, SessionId, UserId
from core.loader import CurriculumCatalog
from core.progression import compute_curriculum_progression, is_lesson_ready
from mastery.decay import apply_decay, select_due_concepts_for_assessment
from persistence.assessment_repo import AssessmentRepository
from persistence.lab_repo import LabRepository
from persistence.lessons import get_lesson_progress
from persistence.mastery_repo import MasteryRepository
from persistence.progression import get_unlock_all, list_completed_session_ids
from persistence.remediation import get_active_remediation_path


class AssessmentRuntime:
    """Architecturally isolated assessment engine — zero imports from tutor agent or RAG retrieval (§4.2)."""

    def __init__(
        self,
        *,
        catalog: CurriculumCatalog,
        repo: AssessmentRepository,
        mastery_repo: MasteryRepository,
        rubric_grader: RubricGraderPort,
        clock: Callable[[], datetime] | None = None,
    ) -> None:
        self._catalog = catalog
        self._repo = repo
        self._mastery_repo = mastery_repo
        self._rubric_grader = rubric_grader
        self._clock = clock or (lambda: datetime.now(UTC))

    def _load_owned(self, user_id: UserId, assessment_id: AssessmentId) -> tuple[Assessment, Attempt]:
        assessment = self._repo.get_assessment(assessment_id)
        attempt = self._repo.get_attempt_for_assessment(assessment_id)
        if assessment is None or attempt is None or assessment.user_id != user_id:
            raise AssessmentNotFoundError(f"Unknown assessment_id {assessment_id!r} for learner.")
        return assessment, attempt

    def _to_attempt_view(
        self,
        assessment: Assessment,
        attempt: Attempt,
        *,
        prior_assessments: Sequence[Assessment] | None = None,
    ) -> AssessmentAttemptView:
        session = self._catalog.get_session(assessment.session_id)
        if prior_assessments is None:
            pairs = self._repo.list_assessments_and_attempts(
                user_id=assessment.user_id, session_id=assessment.session_id
            )
            prior = earlier_non_discarded_assessments(pairs, assessment, attempt)
        else:
            prior = list(prior_assessments)
        pool_items = self._repo.list_pool_items(objective_ids=list(session.objective_ids), active=True) if prior else []
        repeated_ids = compute_repeated_item_ids(assessment=assessment, prior_assessments=prior, pool_items=pool_items)
        return build_attempt_view(
            assessment=assessment,
            attempt=attempt,
            session=session,
            latest_responses=latest_responses_by_item(attempt.responses),
            repeated_item_ids=repeated_ids,
        )

    def _check_assessment_eligibility(
        self, *, user_id: UserId, session_id: SessionId, has_prior_attempts: bool
    ) -> None:
        """Enforce linear session unlock and lesson step completion unless unlock_all is on."""
        if get_unlock_all(self._repo.db, user_id=user_id):
            return
        completed = list_completed_session_ids(self._repo.db, user_id=user_id)
        completed_labs = LabRepository(self._repo.db).list_completed_lab_ids(user_id=user_id)
        progression = compute_curriculum_progression(
            self._catalog, completed_session_ids=completed, completed_lab_ids=completed_labs, unlock_all=False
        )
        state = progression.get_session(session_id)
        if not state.unlocked:
            raise AssessmentLockedError(
                session_id,
                error_code="session_locked",
                locked_reason=state.locked_reason or "Opens after you finish the earlier lesson.",
            )
        if has_prior_attempts or state.completed:
            return
        lesson = self._catalog.get_lesson(session_id)
        progress = get_lesson_progress(self._repo.db, user_id=user_id, session_id=session_id)
        active_rem = get_active_remediation_path(self._repo.db, user_id=user_id, session_id=session_id)
        if not is_lesson_ready(lesson, progress, active_rem):
            raise AssessmentLockedError(
                session_id,
                error_code="lesson_not_ready",
                locked_reason="Finish every step in this lesson before starting its short test.",
            )

    def create_assessment(
        self, *, user_id: UserId, session_id: SessionId, resume_existing: bool = True
    ) -> AssessmentAttemptView:
        """Create and freeze a new Assessment from item_pool (or resume an in_progress Attempt)."""
        try:
            session = self._catalog.get_session(session_id)
        except KeyError as exc:
            raise AssessmentNotFoundError(f"Unknown session_id: {session_id!r}") from exc

        if not session.has_test:
            raise EmptyItemPoolError(f"Session {session_id!r} is an exercise-only lesson and has no post-class test.")

        prior = self._repo.list_assessments_and_attempts(user_id=user_id, session_id=session_id)
        if resume_existing:
            for existing_asmt, existing_att in prior:
                if existing_att.status == "in_progress":
                    return self._to_attempt_view(existing_asmt, existing_att)

        self._check_assessment_eligibility(user_id=user_id, session_id=session_id, has_prior_attempts=bool(prior))

        objectives = self._catalog.get_objectives(session_id)
        pool_items = self._repo.list_pool_items(objective_ids=[o.objective_id for o in objectives], active=True)
        prior_non_discarded = [asmt for asmt, att in prior if att.status != "discarded"]
        previous_sets = [frozenset(i.item_id for i in asmt.items) for asmt in prior_non_discarded]
        now = self._clock()
        raw_mastery = self._mastery_repo.get_mastery(user_id)
        due_concepts = select_due_concepts_for_assessment(
            self._catalog.concept_graph, session, objectives, raw_mastery, now=now, max_items=1
        )
        interleave_pool = self._repo.list_pool_items(active=True) if due_concepts else []
        assessment = sample_assessment(
            user_id=user_id,
            session=session,
            objectives=objectives,
            pool_items=pool_items,
            mastery=apply_decay(raw_mastery, now=now),
            previous_item_sets=previous_sets,
            interleave_candidates=interleave_pool,
            due_concept_ids=due_concepts,
        )
        attempt = Attempt(
            attempt_id=f"att.{uuid4().hex[:16]}",
            assessment_id=assessment.assessment_id,
            user_id=user_id,
            session_id=session_id,
            status="in_progress",
            started_at=now,
        )
        self._repo.create_frozen_assessment(assessment, attempt)
        return self._to_attempt_view(assessment, attempt, prior_assessments=prior_non_discarded)

    def get_assessment_view(self, *, user_id: UserId, assessment_id: AssessmentId) -> AssessmentAttemptView:
        assessment, attempt = self._load_owned(user_id, assessment_id)
        return self._to_attempt_view(assessment, attempt)

    def list_session_attempts(self, *, user_id: UserId, session_id: SessionId) -> list[SessionAttemptSummary]:
        pairs = self._repo.list_assessments_and_attempts(user_id=user_id, session_id=session_id)
        return [
            SessionAttemptSummary(
                assessment_id=asmt.assessment_id,
                attempt_id=att.attempt_id,
                status=att.status,
                passed=att.passed,
                started_at=att.started_at,
                submitted_at=att.submitted_at,
                item_count=len(asmt.items),
            )
            for asmt, att in pairs
        ]

    def save_response(
        self,
        *,
        user_id: UserId,
        assessment_id: AssessmentId,
        item_id: ItemId,
        answer: dict[str, Any],
        work_shown: str | None = None,
    ) -> DraftAnswerView:
        """Append one learner draft response while in_progress; rejects mutations after submit/discard (§4.2)."""
        assessment, attempt = self._load_owned(user_id, assessment_id)
        if attempt.status != "in_progress":
            raise AttemptImmutableError(f"Attempt {attempt.attempt_id!r} is {attempt.status} and immutable.")
        if item_id not in {item.item_id for item in assessment.items}:
            raise AssessmentNotFoundError(f"Item {item_id!r} is not part of frozen assessment {assessment_id!r}.")
        resp = Response(
            response_id=f"resp.{uuid4().hex[:16]}",
            attempt_id=attempt.attempt_id,
            item_id=item_id,
            answer=answer,
            work_shown=work_shown,
            answered_at=datetime.now(UTC),
        )
        if not self._repo.append_response(resp):
            raise AttemptImmutableError("The attempt is no longer in progress.")
        return DraftAnswerView(
            item_id=resp.item_id, answer=resp.answer, work_shown=resp.work_shown, answered_at=resp.answered_at
        )

    def discard_assessment(self, *, user_id: UserId, assessment_id: AssessmentId) -> SessionAttemptSummary:
        """Discard a partial attempt cleanly at the user's choice — never scored as failure (§4.2)."""
        assessment, attempt = self._load_owned(user_id, assessment_id)
        if attempt.status != "in_progress":
            raise AttemptImmutableError(f"Attempt {attempt.attempt_id!r} is already {attempt.status}.")
        if not self._repo.discard_attempt(attempt.attempt_id):
            raise AttemptImmutableError("The attempt is no longer in progress.")
        return SessionAttemptSummary(
            assessment_id=assessment.assessment_id,
            attempt_id=attempt.attempt_id,
            status="discarded",
            passed=None,
            started_at=attempt.started_at,
            submitted_at=None,
            item_count=len(assessment.items),
        )

    def submit_assessment(self, *, user_id: UserId, assessment_id: AssessmentId) -> AssessmentResultView:
        """Seal an in_progress Attempt, grade all frozen Items, write mastery evidence, and return work order."""
        assessment, attempt = self._load_owned(user_id, assessment_id)
        if attempt.status != "in_progress":
            raise AttemptImmutableError(
                f"Attempt {attempt.attempt_id!r} is {attempt.status} and cannot be re-submitted."
            )

        raw_grades = grade_assessment(assessment, attempt.responses, rubric_grader=self._rubric_grader)
        return finalize_submission(
            catalog=self._catalog,
            repo=self._repo,
            mastery_repo=self._mastery_repo,
            user_id=user_id,
            assessment=assessment,
            attempt=attempt,
            raw_grades=raw_grades,
            submitted_at=self._clock(),
        )

    def get_result(self, *, user_id: UserId, assessment_id: AssessmentId) -> AssessmentResultView:
        """Return the immutable per-Concept diagnostic result for a previously submitted Attempt."""
        assessment, attempt = self._load_owned(user_id, assessment_id)
        return load_submitted_result(
            catalog=self._catalog, repo=self._repo, user_id=user_id, assessment=assessment, attempt=attempt
        )

    def start_review_handoff(
        self, *, user_id: UserId, assessment_id: AssessmentId, concept_id: ConceptId, item_id: ItemId | None = None
    ) -> AssessmentReviewHandoffResponse:
        """Transition a missed concept's active misconception(s) to reviewed when entering Review with Tutor."""
        assessment, attempt = self._load_owned(user_id, assessment_id)
        return record_review_handoff(
            catalog=self._catalog,
            repo=self._repo,
            user_id=user_id,
            assessment=assessment,
            attempt=attempt,
            concept_id=concept_id,
            item_id=item_id,
            recorded_at=self._clock(),
        )
