"""Maintainer A2UI v1.0 Visual catalog & @macro preview endpoints for /dev/widgets (§5, §8.3)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from core.domain import (
    ConceptId,
    VisualEnvelope,
    VisualMode,
    VisualPrimitiveName,
    VisualSurfaceSnapshot,
)
from visuals import (
    COGNITIVE_CAPS,
    PRIMITIVE_RULES,
    VISUAL_CATALOG_ID,
    MacroSpec,
    UnknownMacroError,
    VisualValidationError,
    build_macro_snapshot,
    get_macro,
    list_macros,
    snapshot_to_envelopes,
)

router = APIRouter(prefix="/api/dev/visuals", tags=["dev"])


class DevVisualPrimitiveInfo(BaseModel):
    """Composition rule metadata for one registered A2UI v1.0 visual primitive."""

    model_config = ConfigDict(extra="forbid")

    name: VisualPrimitiveName
    is_root: bool
    allowed_parents: list[VisualPrimitiveName]
    allowed_children: list[VisualPrimitiveName]
    summary: str


class DevVisualCognitiveCapInfo(BaseModel):
    """Cognitive load limits enforced on a VisualStage for one layout mode."""

    model_config = ConfigDict(extra="forbid")

    mode: VisualMode
    max_stage_blocks: int
    max_controls: int
    recommended_controls: int


class DevVisualMacroPreview(BaseModel):
    """Server-built validated @macro preview with both snapshot and canonical A2UI v1.0 wire envelopes."""

    model_config = ConfigDict(extra="forbid")

    name: str
    title: str
    summary: str
    mode: VisualMode
    concept_ids: list[ConceptId]
    default_params: dict[str, Any]
    pending_hooks: list[str]
    snapshot: VisualSurfaceSnapshot
    envelopes: list[VisualEnvelope]


class DevVisualMacrosResponse(BaseModel):
    """Complete A2UI v1.0 catalog metadata, cognitive caps, and all registered @macro previews for /dev/widgets."""

    model_config = ConfigDict(extra="forbid")

    catalog_id: str
    primitives: list[DevVisualPrimitiveInfo]
    cognitive_caps: list[DevVisualCognitiveCapInfo]
    macros: list[DevVisualMacroPreview]


class DevVisualMacroPreviewRequest(BaseModel):
    """Custom parameter overrides posted by /dev/widgets to live-preview a registered @macro."""

    model_config = ConfigDict(extra="forbid")

    params: dict[str, Any] = Field(default_factory=dict)


def _build_preview(spec: MacroSpec, params: dict[str, Any] | None = None) -> DevVisualMacroPreview:
    snapshot = build_macro_snapshot(spec.name, params)
    envelopes = snapshot_to_envelopes(snapshot)
    return DevVisualMacroPreview(
        name=spec.name,
        title=spec.title,
        summary=spec.summary,
        mode=spec.mode,
        concept_ids=list(spec.concept_ids),
        default_params=dict(spec.default_params),
        pending_hooks=list(spec.pending_hooks),
        snapshot=snapshot,
        envelopes=envelopes,
    )


@router.get("/macros", response_model=DevVisualMacrosResponse)
def get_dev_visual_macros() -> DevVisualMacrosResponse:
    """Return all 10 A2UI primitives, cognitive caps, and deterministic previews for all registered @macros."""
    primitives = [
        DevVisualPrimitiveInfo(
            name=rule.name,
            is_root=rule.is_root,
            allowed_parents=list(rule.allowed_parents),
            allowed_children=list(rule.allowed_children),
            summary=rule.summary,
        )
        for rule in PRIMITIVE_RULES.values()
    ]
    caps = [
        DevVisualCognitiveCapInfo(
            mode=cap.mode,
            max_stage_blocks=cap.max_stage_blocks,
            max_controls=cap.max_controls,
            recommended_controls=cap.recommended_controls,
        )
        for cap in COGNITIVE_CAPS.values()
    ]
    macros = [_build_preview(spec) for spec in list_macros()]
    return DevVisualMacrosResponse(
        catalog_id=VISUAL_CATALOG_ID,
        primitives=primitives,
        cognitive_caps=caps,
        macros=macros,
    )


@router.post("/macros/{macro_name}/preview", response_model=DevVisualMacroPreview)
def post_dev_visual_macro_preview(
    macro_name: str,
    body: DevVisualMacroPreviewRequest,
) -> DevVisualMacroPreview:
    """Render a validated A2UI v1.0 @macro preview with custom parameter overrides (zero LLM calls)."""
    try:
        spec = get_macro(macro_name)
    except UnknownMacroError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    try:
        return _build_preview(spec, body.params)
    except VisualValidationError as exc:
        raise HTTPException(
            status_code=422,
            detail={
                "error": "invalid_macro_params",
                "issues": list(exc.issues),
                "message": str(exc),
            },
        ) from exc
    except (ValueError, TypeError, OverflowError, ZeroDivisionError) as exc:
        raise HTTPException(
            status_code=422,
            detail={
                "error": "invalid_macro_params",
                "issues": [str(exc)],
                "message": str(exc),
            },
        ) from exc
