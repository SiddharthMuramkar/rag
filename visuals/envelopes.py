"""A2UI v1.0 wire envelope builders, strict validators, action guards, and surface reducer."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from typing import Any

from pydantic import TypeAdapter, ValidationError

from core.domain.visuals import (
    CreateSurface,
    DataModelEntry,
    DataModelValue,
    DeleteSurface,
    UpdateComponents,
    UpdateDataModel,
    VisualAction,
    VisualComponent,
    VisualEnvelope,
    VisualMode,
    VisualSurfaceSnapshot,
)
from visuals.catalog import VISUAL_CATALOG_ID
from visuals.pointers import PointerNamespace, parse_json_pointer, validate_pointer_namespace
from visuals.validator import VisualValidationError, validate_snapshot, validate_surface_components

_ENVELOPE_ADAPTER: TypeAdapter[VisualEnvelope] = TypeAdapter(VisualEnvelope)


def _format_err(err: ValidationError) -> list[str]:
    return [
        f"{'.'.join(str(p) for p in item.get('loc', ()))}: {item.get('msg', 'validation error')}"
        if item.get("loc")
        else str(item.get("msg", "validation error"))
        for item in err.errors()
    ]


def _validate_data_entries(
    entries: Sequence[DataModelEntry],
    *,
    expected_namespace: PointerNamespace | None = None,
) -> None:
    issues: list[str] = []
    seen: set[str] = set()
    for entry in entries:
        try:
            if expected_namespace is None:
                parse_json_pointer(entry.path)
            else:
                validate_pointer_namespace(entry.path, expected_namespace)
        except ValueError as err:
            issues.append(str(err))
        if entry.path in seen:
            issues.append(f"duplicate data_model path {entry.path!r}")
        seen.add(entry.path)
    if issues:
        raise VisualValidationError(issues)


def build_create_surface(
    *,
    surface_id: str,
    title: str,
    mode: VisualMode = "lesson",
    catalog_id: str = VISUAL_CATALOG_ID,
) -> CreateSurface:
    """Build and validate an A2UI v1.0 createSurface envelope."""
    if catalog_id != VISUAL_CATALOG_ID:
        raise VisualValidationError([f"createSurface catalog_id {catalog_id!r} must match {VISUAL_CATALOG_ID!r}"])
    try:
        return CreateSurface(surface_id=surface_id, catalog_id=catalog_id, mode=mode, title=title)
    except ValidationError as err:
        raise VisualValidationError(_format_err(err)) from err


def build_update_components(
    *,
    surface_id: str,
    components: Sequence[VisualComponent],
    mode: VisualMode | None = None,
) -> UpdateComponents:
    """Build and validate an A2UI v1.0 updateComponents envelope."""
    validate_surface_components(components, mode=mode)
    try:
        return UpdateComponents(surface_id=surface_id, components=list(components))
    except ValidationError as err:
        raise VisualValidationError(_format_err(err)) from err


def build_update_data_model(*, surface_id: str, entries: Sequence[DataModelEntry]) -> UpdateDataModel:
    """Build and validate an A2UI v1.0 updateDataModel envelope."""
    if not entries:
        raise VisualValidationError(["updateDataModel requires at least one entry"])
    _validate_data_entries(entries)
    try:
        return UpdateDataModel(surface_id=surface_id, entries=list(entries))
    except ValidationError as err:
        raise VisualValidationError(_format_err(err)) from err


def build_data_patch(*, surface_id: str, values: Mapping[str, DataModelValue]) -> UpdateDataModel:
    """Build a validated UpdateDataModel envelope from a path->value mapping."""
    if not values:
        raise VisualValidationError(["updateDataModel patch must not be empty"])
    try:
        entries = [DataModelEntry(path=path, value=value) for path, value in values.items()]
    except ValidationError as err:
        raise VisualValidationError(_format_err(err)) from err
    return build_update_data_model(surface_id=surface_id, entries=entries)


def build_delete_surface(*, surface_id: str) -> DeleteSurface:
    """Build and validate an A2UI v1.0 deleteSurface envelope."""
    try:
        return DeleteSurface(surface_id=surface_id)
    except ValidationError as err:
        raise VisualValidationError(_format_err(err)) from err


def snapshot_to_envelopes(snapshot: VisualSurfaceSnapshot) -> list[VisualEnvelope]:
    """Compile a validated VisualSurfaceSnapshot into its canonical A2UI v1.0 wire envelope sequence."""
    validate_snapshot(snapshot)
    envelopes: list[VisualEnvelope] = [
        build_create_surface(
            surface_id=snapshot.surface_id,
            title=snapshot.title,
            mode=snapshot.mode,
            catalog_id=snapshot.catalog_id,
        ),
        build_update_components(
            surface_id=snapshot.surface_id,
            components=snapshot.components,
            mode=snapshot.mode,
        ),
    ]
    if snapshot.data_model:
        envelopes.append(build_update_data_model(surface_id=snapshot.surface_id, entries=snapshot.data_model))
    return envelopes


def validate_envelope(envelope: VisualEnvelope, *, mode: VisualMode | None = None) -> None:
    """Validate a single A2UI v1.0 wire envelope."""
    if isinstance(envelope, CreateSurface) and envelope.catalog_id != VISUAL_CATALOG_ID:
        raise VisualValidationError(
            [f"createSurface catalog_id {envelope.catalog_id!r} must match {VISUAL_CATALOG_ID!r}"]
        )
    elif isinstance(envelope, UpdateComponents):
        validate_surface_components(envelope.components, mode=mode)
    elif isinstance(envelope, UpdateDataModel):
        _validate_data_entries(envelope.entries)


def parse_visual_envelope(payload: Mapping[str, Any]) -> VisualEnvelope:
    """Strictly parse and validate a raw wire envelope dict."""
    try:
        env = _ENVELOPE_ADAPTER.validate_python(payload)
    except ValidationError as err:
        raise VisualValidationError(_format_err(err)) from err
    validate_envelope(env)
    return env


def parse_visual_action(payload: Mapping[str, Any]) -> VisualAction:
    """Strictly parse and validate a raw client-to-server VisualAction payload."""
    try:
        action = VisualAction.model_validate(payload)
    except ValidationError as err:
        raise VisualValidationError(_format_err(err)) from err
    validate_action(action)
    return action


def validate_action(action: VisualAction, *, snapshot: VisualSurfaceSnapshot | None = None) -> None:
    """Validate a client VisualAction: changed_inputs must strictly target /inputs/* with zero spoofing."""
    _validate_data_entries(action.changed_inputs, expected_namespace="inputs")
    if snapshot is None:
        return
    issues: list[str] = []
    if action.surface_id != snapshot.surface_id:
        issues.append(f"action surface_id {action.surface_id!r} does not match active surface {snapshot.surface_id!r}")
    if action.component_id not in {comp.id for comp in snapshot.components}:
        issues.append(f"action references unknown component {action.component_id!r} on surface {snapshot.surface_id!r}")
    if issues:
        raise VisualValidationError(issues)


@dataclass
class _MutableSurface:
    surface_id: str
    catalog_id: str
    mode: VisualMode
    title: str
    components: list[VisualComponent] = field(default_factory=list)
    data_map: dict[str, DataModelValue] = field(default_factory=dict)


def apply_envelopes(
    envelopes: Sequence[VisualEnvelope],
    *,
    initial: Mapping[str, VisualSurfaceSnapshot] | None = None,
    validate_final: bool = True,
) -> dict[str, VisualSurfaceSnapshot]:
    """Reduce an ordered stream of A2UI v1.0 wire envelopes into validated VisualSurfaceSnapshots."""
    surfaces: dict[str, _MutableSurface] = {}
    if initial:
        for surface_id, snap in initial.items():
            validate_snapshot(snap)
            surfaces[surface_id] = _MutableSurface(
                surface_id=snap.surface_id,
                catalog_id=snap.catalog_id,
                mode=snap.mode,
                title=snap.title,
                components=list(snap.components),
                data_map={entry.path: entry.value for entry in snap.data_model},
            )

    for env in envelopes:
        if isinstance(env, CreateSurface):
            validate_envelope(env)
            if env.surface_id in surfaces:
                raise VisualValidationError([f"surface {env.surface_id!r} is already active"])
            surfaces[env.surface_id] = _MutableSurface(env.surface_id, env.catalog_id, env.mode, env.title)
        elif isinstance(env, UpdateComponents):
            state = surfaces.get(env.surface_id)
            if state is None:
                raise VisualValidationError([f"updateComponents received for {env.surface_id!r} before createSurface"])
            validate_envelope(env, mode=state.mode)
            state.components = list(env.components)
        elif isinstance(env, UpdateDataModel):
            state = surfaces.get(env.surface_id)
            if state is None:
                raise VisualValidationError([f"updateDataModel received for {env.surface_id!r} before createSurface"])
            validate_envelope(env)
            for entry in env.entries:
                if entry.value is None:
                    state.data_map.pop(entry.path, None)
                else:
                    state.data_map[entry.path] = entry.value
        elif isinstance(env, DeleteSurface):
            if env.surface_id not in surfaces:
                raise VisualValidationError([f"deleteSurface references unknown surface {env.surface_id!r}"])
            del surfaces[env.surface_id]

    result: dict[str, VisualSurfaceSnapshot] = {}
    for surface_id, state in surfaces.items():
        if not state.components:
            raise VisualValidationError([f"surface {surface_id!r} was created without receiving updateComponents"])
        snap = VisualSurfaceSnapshot(
            surface_id=state.surface_id,
            catalog_id=state.catalog_id,
            mode=state.mode,
            title=state.title,
            components=state.components,
            data_model=[DataModelEntry(path=k, value=v) for k, v in state.data_map.items()],
        )
        if validate_final:
            validate_snapshot(snap)
        result[surface_id] = snap
    return result


def validate_envelope_sequence(
    envelopes: Sequence[VisualEnvelope],
    *,
    initial: Mapping[str, VisualSurfaceSnapshot] | None = None,
) -> dict[str, VisualSurfaceSnapshot]:
    """Validate an ordered sequence of A2UI v1.0 wire envelopes and return the resulting snapshots."""
    return apply_envelopes(envelopes, initial=initial, validate_final=True)
