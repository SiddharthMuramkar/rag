"""When a learner may start a short test."""

from __future__ import annotations

from assessment.ports import AssessmentLockedError
from core.domain import SessionId, UserId
from core.loader import CurriculumCatalog
from core.progression import compute_curriculum_progression
from persistence.db import Database
from persistence.lessons import has_read_to_the_end
from persistence.progression import get_unlock_all, list_completed_session_ids


def check_may_start(
    catalog: CurriculumCatalog, db: Database, *, user_id: UserId, session_id: SessionId, started_before: bool
) -> None:
    """Raise AssessmentLockedError unless the lesson is open and has been read to the end, or every lesson is open."""
    if get_unlock_all(db, user_id=user_id):
        return
    progression = compute_curriculum_progression(
        catalog,
        completed_session_ids=list_completed_session_ids(db, user_id=user_id),
        unlock_all=False,
    )
    state = progression.get_session(session_id)
    if not state.unlocked:
        raise AssessmentLockedError(
            session_id,
            error_code="session_locked",
            locked_reason=state.locked_reason or "Opens after you finish the earlier lesson.",
        )
    if started_before or state.completed or has_read_to_the_end(db, user_id=user_id, session_id=session_id):
        return
    raise AssessmentLockedError(
        session_id,
        error_code="lesson_not_ready",
        locked_reason="Finish every step in this lesson before starting its short test.",
    )
