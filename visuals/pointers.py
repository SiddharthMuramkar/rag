"""Strict RFC 6901 JSON Pointer validation, escaping, and component binding inspection."""

from __future__ import annotations

import re
from typing import Literal, cast

from pydantic import BaseModel

from core.domain.visual_bindings import FORBIDDEN_POINTER_SEGMENTS
from core.domain.visuals import (
    AnnotationBinding,
    ComputedBinding,
    DataBinding,
    InputBinding,
    VisualComponent,
)

PointerNamespace = Literal["inputs", "computed", "annotations"]
VALID_NAMESPACES: tuple[PointerNamespace, ...] = ("inputs", "computed", "annotations")

_SEGMENT_RE = re.compile(r"^[A-Za-z0-9_~.-]+$")
_INVALID_TILDE_RE = re.compile(r"~(?![01])")


def escape_pointer_token(token: str) -> str:
    """Escape a single RFC 6901 reference token (`~` -> `~0`, `/` -> `~1`)."""
    if not token:
        raise ValueError("RFC 6901 pointer token must not be empty")
    if token in FORBIDDEN_POINTER_SEGMENTS:
        raise ValueError(f"RFC 6901 pointer token {token!r} is forbidden")
    escaped = token.replace("~", "~0").replace("/", "~1")
    if not _SEGMENT_RE.match(escaped):
        raise ValueError(f"RFC 6901 pointer token contains unsupported characters: {token!r}")
    return escaped


def make_pointer(namespace: PointerNamespace, *segments: str) -> str:
    """Construct a valid RFC 6901 pointer under /inputs/*, /computed/*, or /annotations/*."""
    if namespace not in VALID_NAMESPACES:
        raise ValueError(f"unsupported pointer namespace {namespace!r}")
    if not segments:
        raise ValueError("RFC 6901 pointer requires at least one segment after namespace")
    escaped_segments = [escape_pointer_token(seg) for seg in segments]
    return "/" + namespace + "/" + "/".join(escaped_segments)


def parse_json_pointer(path: str) -> tuple[PointerNamespace, tuple[str, ...]]:
    """Parse and strictly validate an RFC 6901 pointer under /inputs/*, /computed/*, or /annotations/*."""
    if not path or not path.startswith("/"):
        raise ValueError(f"invalid RFC 6901 pointer {path!r}: must start with '/'")
    tokens = path.split("/")[1:]
    if len(tokens) < 2:
        raise ValueError(f"invalid RFC 6901 pointer {path!r}: must include namespace and at least one segment")
    ns_token = tokens[0]
    if ns_token not in VALID_NAMESPACES:
        raise ValueError(f"invalid RFC 6901 pointer {path!r}: namespace {ns_token!r} must be one of {VALID_NAMESPACES}")
    unescaped: list[str] = []
    for raw in tokens[1:]:
        if not raw:
            raise ValueError(f"invalid RFC 6901 pointer {path!r}: empty path segment")
        if not _SEGMENT_RE.match(raw):
            raise ValueError(f"invalid RFC 6901 pointer {path!r}: segment {raw!r} has disallowed characters")
        if _INVALID_TILDE_RE.search(raw):
            raise ValueError(
                f"invalid RFC 6901 pointer {path!r}: invalid '~' escape in segment {raw!r} (only ~0 and ~1 allowed)"
            )
        # RFC 6901 §4: decode ~1 before ~0 so ~01 becomes ~1 instead of /.
        decoded = raw.replace("~1", "/").replace("~0", "~")
        if raw in FORBIDDEN_POINTER_SEGMENTS or decoded in FORBIDDEN_POINTER_SEGMENTS:
            raise ValueError(f"invalid RFC 6901 pointer {path!r}: forbidden segment {raw!r}")
        unescaped.append(decoded)
    return cast(PointerNamespace, ns_token), tuple(unescaped)


def is_valid_rfc6901_pointer(path: str) -> bool:
    """Return True iff path is a strictly valid RFC 6901 pointer in an allowed A2UI namespace."""
    try:
        parse_json_pointer(path)
    except ValueError:
        return False
    return True


def pointer_namespace(path: str) -> PointerNamespace:
    """Return the validated namespace ('inputs', 'computed', or 'annotations') of a pointer."""
    namespace, _ = parse_json_pointer(path)
    return namespace


def validate_pointer_namespace(path: str, expected: PointerNamespace) -> None:
    """Ensure path is a valid RFC 6901 pointer belonging to the expected namespace."""
    actual = pointer_namespace(path)
    if actual != expected:
        raise ValueError(f"pointer {path!r} belongs to namespace {actual!r}; expected namespace {expected!r}")


def iter_typed_bindings(component: VisualComponent) -> list[tuple[str, PointerNamespace | None]]:
    """Collect every (path, expected_namespace) binding nested inside a VisualComponent."""
    found: list[tuple[str, PointerNamespace | None]] = []

    def _collect(value: object) -> None:
        if isinstance(value, ComputedBinding):
            found.append((value.path, "computed"))
        elif isinstance(value, InputBinding):
            found.append((value.path, "inputs"))
        elif isinstance(value, AnnotationBinding):
            found.append((value.path, "annotations"))
        elif isinstance(value, DataBinding):
            found.append((value.path, None))
        elif isinstance(value, list):
            for entry in value:
                _collect(entry)
        elif isinstance(value, BaseModel):
            for field_name in type(value).model_fields:
                _collect(getattr(value, field_name))

    _collect(component)
    return found


def computed_ref(path: str) -> ComputedBinding:
    """Construct a strictly validated ComputedBinding for an RFC 6901 /computed/* pointer."""
    return ComputedBinding.model_validate({"@path": path})


def input_ref(path: str) -> InputBinding:
    """Construct a strictly validated InputBinding for an RFC 6901 /inputs/* pointer."""
    return InputBinding.model_validate({"@path": path})


def annotation_ref(path: str) -> AnnotationBinding:
    """Construct a strictly validated AnnotationBinding for an RFC 6901 /annotations/* pointer."""
    return AnnotationBinding.model_validate({"@path": path})


def validate_component_bindings(component: VisualComponent, issues: list[str]) -> None:
    """Append RFC 6901 and namespace errors for every binding inside a VisualComponent."""
    for path, expected_ns in iter_typed_bindings(component):
        try:
            if expected_ns is None:
                parse_json_pointer(path)
            else:
                validate_pointer_namespace(path, expected_ns)
        except ValueError as err:
            issues.append(f"component {component.id!r}: {err}")
