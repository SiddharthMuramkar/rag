"""Interactive widget registry metadata and learner interaction event models."""

from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from core.domain.ids import BeatId, SessionId, SlugId, UserId, WidgetName


class Widget(BaseModel):
    """A registered interactive teaching artifact describing its schema and renderer, emitted by the widget registry."""

    model_config = ConfigDict(extra="forbid")

    name: WidgetName
    title: str = Field(min_length=1)
    teaches: str = Field(min_length=1)
    component_name: WidgetName
    props_schema: dict[str, Any]
    event_schema: dict[str, Any]


class WidgetEvent(BaseModel):
    """A typed control manipulation performed by a learner inside a widget, emitted by the web client and stored by the lesson API."""

    model_config = ConfigDict(extra="forbid")

    event_id: SlugId
    user_id: UserId
    session_id: SessionId
    beat_id: BeatId
    widget: WidgetName
    control: str = Field(min_length=1)
    old_value: Any
    new_value: Any
    output_snapshot: dict[str, Any] = Field(default_factory=dict)
    recorded_at: datetime
