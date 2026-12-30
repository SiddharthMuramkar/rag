"""Pure domain contracts for learner-saved Widget snapshots, notes, and Saved Widgets API payloads."""

from __future__ import annotations

from datetime import datetime
from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

from core.domain.ids import SavedWidgetId, SessionId, UserId
from core.domain.scene_cards import Scene
from core.domain.steps import StepNumber

SavedWidgetSourceKind = Literal["lesson_widget", "breakdown_widget"]
ControlPositionValue = bool | float | str

MAX_SAVED_WIDGETS_PER_LEARNER = 200
MAX_SAVED_WIDGET_TITLE_LEN = 96
MAX_SAVED_WIDGET_NOTE_LEN = 500


class _SavedWidgetModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SavedWidgetMetric(_SavedWidgetModel):
    """One deterministic formatted figure extracted from a saved Widget snapshot."""

    label: str = Field(min_length=1, max_length=80)
    formatted: str = Field(min_length=1, max_length=60)
    raw: float | None = None
    tone: str | None = Field(default=None, max_length=20)


class SavedWidgetOutputs(_SavedWidgetModel):
    """Server-recomputed takeaway sentence and summary metrics for a saved Widget."""

    takeaway: str = Field(max_length=400)
    metrics: list[SavedWidgetMetric] = Field(default_factory=list, max_length=6)


class SavedWidget(_SavedWidgetModel):
    """Self-contained snapshot of a Lesson Widget or Tutor Breakdown saved to a learner's Notebook."""

    saved_widget_id: SavedWidgetId
    learner_id: UserId
    source_kind: SavedWidgetSourceKind
    lesson_id: SessionId
    step_index: StepNumber
    turn_id: str | None = Field(default=None, max_length=80)
    title: str = Field(min_length=1, max_length=MAX_SAVED_WIDGET_TITLE_LEN)
    view_kind: str = Field(min_length=1, max_length=32)
    widget_spec: Scene
    control_positions: dict[str, ControlPositionValue] = Field(default_factory=dict)
    computed_outputs: SavedWidgetOutputs
    note: str | None = Field(default=None, max_length=MAX_SAVED_WIDGET_NOTE_LEN)
    created_at: datetime
    updated_at: datetime

    @model_validator(mode="after")
    def _check_provenance(self) -> Self:
        if not self.title.strip():
            raise ValueError("Saved widget title must not be blank")
        if self.source_kind == "breakdown_widget" and not (self.turn_id and self.turn_id.strip()):
            raise ValueError("breakdown_widget requires a non-empty turn_id")
        if self.source_kind == "lesson_widget" and self.turn_id is not None:
            raise ValueError("lesson_widget must have turn_id=None")
        return self


class SavedWidgetSummary(_SavedWidgetModel):
    """Lightweight Saved Widget row for Notebook list responses without full widget_spec JSON."""

    saved_widget_id: SavedWidgetId
    source_kind: SavedWidgetSourceKind
    lesson_id: SessionId
    step_index: StepNumber
    turn_id: str | None = Field(default=None, max_length=80)
    title: str = Field(min_length=1, max_length=MAX_SAVED_WIDGET_TITLE_LEN)
    view_kind: str = Field(min_length=1, max_length=32)
    computed_outputs: SavedWidgetOutputs
    note: str | None = Field(default=None, max_length=MAX_SAVED_WIDGET_NOTE_LEN)
    created_at: datetime
    updated_at: datetime

    @model_validator(mode="after")
    def _check_provenance(self) -> Self:
        if not self.title.strip():
            raise ValueError("Saved widget title must not be blank")
        if self.source_kind == "breakdown_widget" and not (self.turn_id and self.turn_id.strip()):
            raise ValueError("breakdown_widget requires a non-empty turn_id")
        if self.source_kind == "lesson_widget" and self.turn_id is not None:
            raise ValueError("lesson_widget must have turn_id=None")
        return self


class SaveWidgetRequest(_SavedWidgetModel):
    """Lean save request carrying provenance and control positions only; server recomputes spec and math."""

    client_save_id: str = Field(min_length=1, max_length=128)
    source_kind: SavedWidgetSourceKind
    lesson_id: SessionId
    step_index: StepNumber
    turn_id: str | None = Field(default=None, max_length=80)
    control_positions: dict[str, ControlPositionValue] = Field(default_factory=dict)
    title: str | None = Field(default=None, max_length=MAX_SAVED_WIDGET_TITLE_LEN)
    note: str | None = Field(default=None, max_length=MAX_SAVED_WIDGET_NOTE_LEN)

    @model_validator(mode="after")
    def _check_request(self) -> Self:
        if self.title is not None and not self.title.strip():
            raise ValueError("title must not be blank when provided")
        if self.source_kind == "breakdown_widget" and not (self.turn_id and self.turn_id.strip()):
            raise ValueError("breakdown_widget requires a non-empty turn_id")
        if self.source_kind == "lesson_widget" and self.turn_id is not None:
            raise ValueError("lesson_widget must not provide turn_id")
        return self


class UpdateSavedWidgetRequest(_SavedWidgetModel):
    """Partial update request for a saved Widget's title, note, or control positions."""

    title: str | None = Field(default=None, max_length=MAX_SAVED_WIDGET_TITLE_LEN)
    note: str | None = Field(default=None, max_length=MAX_SAVED_WIDGET_NOTE_LEN)
    clear_note: bool = False
    control_positions: dict[str, ControlPositionValue] | None = None

    @model_validator(mode="after")
    def _check_update(self) -> Self:
        if self.title is not None and not self.title.strip():
            raise ValueError("title must not be blank when provided")
        if self.clear_note and self.note is not None:
            raise ValueError("cannot set both clear_note=True and note")
        return self


class CopySavedWidgetRequest(_SavedWidgetModel):
    """Request duplicating an existing saved Widget with optional adjusted title, note, or positions."""

    client_save_id: str = Field(min_length=1, max_length=128)
    title: str | None = Field(default=None, max_length=MAX_SAVED_WIDGET_TITLE_LEN)
    note: str | None = Field(default=None, max_length=MAX_SAVED_WIDGET_NOTE_LEN)
    control_positions: dict[str, ControlPositionValue] | None = None

    @model_validator(mode="after")
    def _check_copy(self) -> Self:
        if self.title is not None and not self.title.strip():
            raise ValueError("title must not be blank when provided")
        return self


class SaveWidgetResponse(_SavedWidgetModel):
    """Response returned when creating, deduping, or copying a saved Widget."""

    widget: SavedWidget
    deduped: bool


class SavedWidgetListResponse(_SavedWidgetModel):
    """Paginated list of Saved Widget summaries returned by GET /api/saved-widgets."""

    items: list[SavedWidgetSummary] = Field(default_factory=list)
    total: int = Field(ge=0)
    next_offset: int | None = None


class DeleteSavedWidgetResponse(_SavedWidgetModel):
    """Confirmation payload returned by DELETE /api/saved-widgets/{saved_widget_id}."""

    deleted: bool
    saved_widget_id: SavedWidgetId
