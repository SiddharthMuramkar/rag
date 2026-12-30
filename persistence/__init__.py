"""Relational database adapter, SQL migrations, baseline seeding, and domain repositories."""

from persistence.assessment_repo import AssessmentRepository
from persistence.db import Connection, Database
from persistence.lab_repo import LabRepository
from persistence.lessons import LessonPlace, has_read_to_the_end, list_lesson_places
from persistence.mastery_repo import LessonEvidenceKind, LessonMasteryTarget, MasteryRepository
from persistence.migrator import applied_versions, apply_migrations
from persistence.misconception_repo import MisconceptionRepository
from persistence.model_calls import list_model_calls, record_model_call
from persistence.progression import (
    CompletionKind,
    get_unlock_all,
    list_completed_session_ids,
    record_session_completion,
    set_unlock_all,
)
from persistence.saved_widgets_repo import SavedWidgetLimitError, SavedWidgetRepository
from persistence.seed import ensure_user, seed_baseline_rows

__all__ = [
    "AssessmentRepository",
    "CompletionKind",
    "Connection",
    "Database",
    "LabRepository",
    "LessonPlace",
    "LessonEvidenceKind",
    "LessonMasteryTarget",
    "MasteryRepository",
    "MisconceptionRepository",
    "SavedWidgetLimitError",
    "SavedWidgetRepository",
    "applied_versions",
    "apply_migrations",
    "ensure_user",
    "get_unlock_all",
    "has_read_to_the_end",
    "list_completed_session_ids",
    "list_lesson_places",
    "list_model_calls",
    "record_model_call",
    "record_session_completion",
    "seed_baseline_rows",
    "set_unlock_all",
]
