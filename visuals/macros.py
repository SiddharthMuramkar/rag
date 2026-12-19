"""Server-side @macro registry for deterministic Class 1 & Lab A2UI v1.0 Visual surface builders."""

from __future__ import annotations

import importlib
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from typing import Any

from core.domain.visuals import VisualEnvelope, VisualMode, VisualSurfaceSnapshot
from visuals.catalog import INITIAL_MACRO_NAMES
from visuals.envelopes import snapshot_to_envelopes
from visuals.validator import VisualValidationError, validate_snapshot

MacroBuilder = Callable[[Mapping[str, Any]], VisualSurfaceSnapshot]


class UnknownMacroError(KeyError):
    """Raised when a caller requests a Visual macro name that is not registered."""

    def __init__(self, macro_name: str) -> None:
        self.macro_name = macro_name
        super().__init__(f"Unknown visual macro {macro_name!r}. Registered macros: {sorted(_MACRO_REGISTRY)}")


@dataclass(frozen=True)
class MacroSpec:
    """Metadata and pure builder callable for one registered @macro surface."""

    name: str
    title: str
    summary: str
    mode: VisualMode
    concept_ids: tuple[str, ...]
    default_params: dict[str, Any]
    builder: MacroBuilder
    pending_hooks: tuple[str, ...] = ()


_MACRO_REGISTRY: dict[str, MacroSpec] = {}
_BUILDERS_LOADED = False


def _ensure_builders_loaded() -> None:
    global _BUILDERS_LOADED
    if not _BUILDERS_LOADED:
        _BUILDERS_LOADED = True
        importlib.import_module("visuals.builders")


def macro(
    *,
    name: str,
    title: str,
    summary: str,
    mode: VisualMode = "lesson",
    concept_ids: tuple[str, ...] = (),
    default_params: Mapping[str, Any] | None = None,
    pending_hooks: tuple[str, ...] = (),
) -> Callable[[MacroBuilder], MacroBuilder]:
    """Register a pure server-side A2UI v1.0 macro builder in the global registry."""

    def _decorator(fn: MacroBuilder) -> MacroBuilder:
        if name in _MACRO_REGISTRY:
            raise ValueError(f"Duplicate visual macro registration for {name!r}")
        _MACRO_REGISTRY[name] = MacroSpec(
            name=name,
            title=title,
            summary=summary,
            mode=mode,
            concept_ids=tuple(concept_ids),
            default_params=dict(default_params or {}),
            builder=fn,
            pending_hooks=tuple(pending_hooks),
        )
        return fn

    return _decorator


def list_macros() -> list[MacroSpec]:
    """Return all registered @macro specs in canonical curriculum order (extras sorted alphabetically)."""
    _ensure_builders_loaded()
    order = {macro_name: idx for idx, macro_name in enumerate(INITIAL_MACRO_NAMES)}
    return sorted(_MACRO_REGISTRY.values(), key=lambda spec: (order.get(spec.name, len(order)), spec.name))


def get_macro(name: str) -> MacroSpec:
    """Look up a registered @macro spec by name."""
    _ensure_builders_loaded()
    spec = _MACRO_REGISTRY.get(name)
    if spec is None:
        raise UnknownMacroError(name)
    return spec


def build_macro_snapshot(
    name: str,
    params: Mapping[str, Any] | None = None,
) -> VisualSurfaceSnapshot:
    """Invoke a registered @macro builder with merged params and validate the resulting snapshot."""
    spec = get_macro(name)
    merged: dict[str, Any] = dict(spec.default_params)
    if params:
        unknown_keys = sorted(set(params) - set(spec.default_params))
        if unknown_keys:
            raise VisualValidationError(
                [f"macro {name!r} received unsupported parameter(s): {', '.join(unknown_keys)}"]
            )
        merged.update(params)
    snapshot = spec.builder(merged)
    validate_snapshot(snapshot)
    return snapshot


def build_macro_envelopes(
    name: str,
    params: Mapping[str, Any] | None = None,
) -> list[VisualEnvelope]:
    """Build and compile a registered @macro into its canonical A2UI v1.0 wire envelope sequence."""
    return snapshot_to_envelopes(build_macro_snapshot(name, params))
