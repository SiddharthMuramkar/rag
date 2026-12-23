"""Where a finished test leads: the next lesson once it is open, and the practice lab that follows this one."""

from __future__ import annotations

from collections.abc import Collection

from assessment.views import PostTestMilestoneView
from core.domain import Session, SessionId
from core.lab_milestones import default_enabled_lab_ids, lab_milestone_after_session
from core.loader import CurriculumCatalog
from core.progression import compute_curriculum_progression


def next_open_lesson(
    catalog: CurriculumCatalog,
    session_id: SessionId,
    *,
    completed_session_ids: Collection[SessionId],
    unlock_all: bool,
) -> Session | None:
    """The lesson after this one, if the learner may open it. A test result makes no difference to that."""
    progression = compute_curriculum_progression(
        catalog,
        completed_session_ids=completed_session_ids,
        unlock_all=unlock_all,
    )
    next_id = progression.get_session(session_id).next_session_id
    if next_id is None or not progression.get_session(next_id).unlocked:
        return None
    return catalog.get_session(next_id)


def lab_after(
    session_id: SessionId, *, lesson_finished: bool, completed_lab_ids: Collection[str]
) -> PostTestMilestoneView | None:
    """The practice lab that follows this lesson, if it is built and not done yet. It is only ever an offer."""
    milestone = lab_milestone_after_session(session_id) if lesson_finished else None
    if milestone is None or milestone.lab_id not in default_enabled_lab_ids() or milestone.lab_id in completed_lab_ids:
        return None
    return PostTestMilestoneView(
        lab_id=milestone.lab_id,
        title=milestone.title,
        summary=milestone.summary,
        href=f"/learn/lab/{milestone.lab_id}",
    )
