"""Typed FastAPI router for widget catalog discovery, mount validation, and learner events (§6, §11)."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from api.identity import resolve_user_id
from core.domain import (
    BeatAnchor,
    BeatId,
    SessionId,
    Widget,
    WidgetEvent,
    WidgetMount,
    WidgetName,
)
from persistence.db import Database
from persistence.widget_events import (
    MissingSessionOrBeatError,
    list_widget_events,
    record_widget_event,
)
from widgets.registry import (
    UnknownWidgetError,
    WidgetValidationError,
    list_catalog,
    validate_event,
    validate_mount,
)

router = APIRouter(prefix="/api/widgets", tags=["widgets"])


class WidgetCatalogResponse(BaseModel):
    """Registered widget catalog discovered dynamically from widgets/registry.py."""

    model_config = ConfigDict(extra="forbid")

    widgets: list[Widget]


class WidgetValidateRequest(BaseModel):
    """Unvalidated mount payload submitted to check server-side schema conformance (§6.4)."""

    model_config = ConfigDict(extra="forbid")

    widget: str = Field(min_length=1)
    props: dict[str, Any]
    anchor: BeatAnchor = "after_text"
    interactive: bool = True
    report_events: bool = True


class WidgetValidateResponse(BaseModel):
    """Explicit validation outcome returning either a normalized WidgetMount or named errors."""

    model_config = ConfigDict(extra="forbid")

    valid: bool
    widget: str
    mount: WidgetMount | None = None
    errors: list[str] = Field(default_factory=list)


class WidgetEventCreateRequest(BaseModel):
    """Typed widget interaction posted by WidgetRenderer whenever a learner adjusts a control (§6.5)."""

    model_config = ConfigDict(extra="forbid")

    session_id: SessionId
    beat_id: BeatId
    widget: WidgetName
    control: str = Field(min_length=1)
    old_value: Any = None
    new_value: Any = None
    output_snapshot: dict[str, Any] = Field(default_factory=dict)


class WidgetEventCreateResponse(BaseModel):
    """Persisted WidgetEvent returned after strict per-widget schema validation and SQL storage."""

    model_config = ConfigDict(extra="forbid")

    event: WidgetEvent


class WidgetEventListResponse(BaseModel):
    """Recent persisted WidgetEvent records for inspection or tutor replay."""

    model_config = ConfigDict(extra="forbid")

    events: list[WidgetEvent]


@router.get("/catalog", response_model=WidgetCatalogResponse)
def get_widget_catalog() -> WidgetCatalogResponse:
    """Return every widget registered in widgets/registry.py with its props and event JSON schemas."""
    return WidgetCatalogResponse(widgets=list_catalog())


@router.post("/validate", response_model=WidgetValidateResponse)
def post_validate_widget(body: WidgetValidateRequest) -> WidgetValidateResponse:
    """Validate a candidate WidgetMount against the registry; never silently skip invalid props."""
    try:
        candidate = WidgetMount(
            widget=body.widget,
            props=body.props,
            anchor=body.anchor,
            interactive=body.interactive,
            report_events=body.report_events,
        )
        validated = validate_mount(candidate)
    except UnknownWidgetError as exc:
        return WidgetValidateResponse(valid=False, widget=body.widget, mount=None, errors=[str(exc)])
    except WidgetValidationError as exc:
        return WidgetValidateResponse(valid=False, widget=body.widget, mount=None, errors=exc.errors)
    except ValidationError as exc:
        errors = [
            f"{'.'.join(str(p) for p in err.get('loc', ())) or '<root>'}: {err.get('msg', 'invalid')}"
            for err in exc.errors()
        ]
        return WidgetValidateResponse(valid=False, widget=body.widget, mount=None, errors=errors)

    return WidgetValidateResponse(
        valid=True,
        widget=validated.spec.name,
        mount=validated.mount,
        errors=[],
    )


@router.post("/events", response_model=WidgetEventCreateResponse, status_code=201)
def post_widget_event(
    body: WidgetEventCreateRequest,
    request: Request,
) -> WidgetEventCreateResponse:
    """Validate a typed WidgetEvent against its widget schema and persist it to SQL."""
    try:
        typed_payload = validate_event(
            body.widget,
            control=body.control,
            old_value=body.old_value,
            new_value=body.new_value,
            output_snapshot=body.output_snapshot,
        )
    except UnknownWidgetError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except WidgetValidationError as exc:
        raise HTTPException(status_code=422, detail={"widget": exc.widget_name, "errors": exc.errors}) from exc

    normalized = typed_payload.model_dump(mode="json")
    try:
        event = WidgetEvent(
            event_id=f"wevt.{uuid4().hex[:16]}",
            user_id=resolve_user_id(request),
            session_id=body.session_id,
            beat_id=body.beat_id,
            widget=body.widget,
            control=str(normalized["control"]),
            old_value=normalized.get("old_value"),
            new_value=normalized.get("new_value"),
            output_snapshot=dict(normalized.get("output_snapshot") or {}),
            recorded_at=datetime.now(UTC),
        )
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    db: Database = request.app.state.db
    try:
        persisted = record_widget_event(db, event)
    except MissingSessionOrBeatError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return WidgetEventCreateResponse(event=persisted)


@router.get("/events", response_model=WidgetEventListResponse)
def get_widget_events(
    request: Request,
    session_id: str | None = None,
    widget: str | None = None,
    limit: int = 25,
) -> WidgetEventListResponse:
    """Return recent persisted WidgetEvent rows scoped to the authenticated learner."""
    db: Database = request.app.state.db
    user_id = resolve_user_id(request)
    events = list_widget_events(db, user_id=user_id, session_id=session_id, widget=widget, limit=limit)
    return WidgetEventListResponse(events=events)
