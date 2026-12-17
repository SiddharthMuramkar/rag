"""Diversified data-driven widget registry, schemas, and server-side mount/event validation (§6)."""

from widgets.registry import (
    REGISTRY,
    UnknownWidgetError,
    ValidatedWidgetMount,
    WidgetSpec,
    WidgetValidationError,
    describe_catalog_for_agent,
    get_fixture_mounts,
    get_widget_spec,
    list_catalog,
    list_widget_specs,
    validate_event,
    validate_mount,
)

__all__ = [
    "REGISTRY",
    "UnknownWidgetError",
    "ValidatedWidgetMount",
    "WidgetSpec",
    "WidgetValidationError",
    "describe_catalog_for_agent",
    "get_fixture_mounts",
    "get_widget_spec",
    "list_catalog",
    "list_widget_specs",
    "validate_event",
    "validate_mount",
]
