"""Pure A2UI v1.0 Visual catalog, cognitive caps, and surface validation facade (ADR-0001)."""

from visuals.catalog import (
    COGNITIVE_CAPS,
    INITIAL_MACRO_NAMES,
    PRIMITIVE_RULES,
    VISUAL_CATALOG_ID,
    CognitiveCap,
    PrimitiveRule,
    get_cognitive_cap,
    get_primitive_rule,
    list_primitive_names,
)
from visuals.validator import (
    VisualValidationError,
    validate_snapshot,
    validate_surface_components,
)

__all__ = [
    "COGNITIVE_CAPS",
    "INITIAL_MACRO_NAMES",
    "PRIMITIVE_RULES",
    "VISUAL_CATALOG_ID",
    "CognitiveCap",
    "PrimitiveRule",
    "VisualValidationError",
    "get_cognitive_cap",
    "get_primitive_rule",
    "list_primitive_names",
    "validate_snapshot",
    "validate_surface_components",
]
