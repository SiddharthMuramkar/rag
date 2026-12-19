"""Relational database adapter, SQL migrations, baseline seeding, and domain repositories."""

from persistence.assessment_repo import AssessmentRepository
from persistence.db import Connection, Database
from persistence.item_pool import ItemPoolRepository
from persistence.lab_repo import LabRepository
from persistence.lessons import (
    LessonTurnEntry,
    UserTurnAction,
    append_lesson_turn,
    get_lesson_progress,
    list_lesson_progress_for_user,
    list_lesson_turns,
    merge_widget_state,
    upsert_enrollment,
    upsert_lesson_progress,
)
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
from persistence.remediation import (
    get_active_remediation_path,
    list_remediation_paths,
    save_remediation_path,
)
from persistence.seed import (
    DEV_WIDGETS_BEAT_ID,
    DEV_WIDGETS_LESSON_ID,
    DEV_WIDGETS_MODULE_ID,
    DEV_WIDGETS_SESSION_ID,
    ensure_user,
    seed_baseline_rows,
)
from persistence.widget_events import (
    MissingSessionOrBeatError,
    list_widget_events,
    record_widget_event,
)

__all__ = [
    "AssessmentRepository",
    "CompletionKind",
    "Connection",
    "DEV_WIDGETS_BEAT_ID",
    "DEV_WIDGETS_LESSON_ID",
    "DEV_WIDGETS_MODULE_ID",
    "DEV_WIDGETS_SESSION_ID",
    "Database",
    "ItemPoolRepository",
    "LabRepository",
    "LessonEvidenceKind",
    "LessonMasteryTarget",
    "LessonTurnEntry",
    "MasteryRepository",
    "MisconceptionRepository",
    "MissingSessionOrBeatError",
    "UserTurnAction",
    "append_lesson_turn",
    "applied_versions",
    "apply_migrations",
    "ensure_user",
    "get_active_remediation_path",
    "get_lesson_progress",
    "get_unlock_all",
    "list_completed_session_ids",
    "list_lesson_progress_for_user",
    "list_lesson_turns",
    "list_model_calls",
    "list_remediation_paths",
    "list_widget_events",
    "merge_widget_state",
    "record_model_call",
    "record_session_completion",
    "record_widget_event",
    "save_remediation_path",
    "seed_baseline_rows",
    "set_unlock_all",
    "upsert_enrollment",
    "upsert_lesson_progress",
]
