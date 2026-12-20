"""Strict A2UI v1.0 Visual tool contracts and pure handlers for v2_ladder Tutor v3 (#95)."""

from __future__ import annotations

from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field

from core.domain import ConceptId, SessionId, SurfaceId, TrackId
from core.domain.visuals import (
    DataModelEntry,
    VisualComponent,
    VisualEnvelope,
    VisualSurfaceSnapshot,
)
from visuals import (
    VISUAL_CATALOG_ID,
    UnknownStepOpenerError,
    VisualValidationError,
    apply_envelopes,
    build_macro_snapshot,
    build_step_opener_snapshot,
    build_update_data_model,
    snapshot_to_envelopes,
    validate_snapshot,
)

__all__ = [
    "AccountingCleanupScene",
    "AccrualVsCashScene",
    "ClinicScenarioScene",
    "ComposeVisualRequest",
    "PatchVisualRequest",
    "RatioStressScene",
    "RetrieveSourceRequest",
    "ShowSceneRequest",
    "StatementSorterScene",
    "ThreeStatementsScene",
    "VisualPatchResult",
    "VisualToolResult",
    "resolve_step_opening_visual",
    "tool_compose_visual",
    "tool_patch_visual",
    "tool_show_scene",
]

_LESSON_MACROS = frozenset(
    {
        "clinic_scenario",
        "three_statements",
        "accrual_vs_cash",
        "statement_sorter",
        "accounting_cleanup",
        "ratio_stress",
    }
)


class _StrictToolInput(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ClinicScenarioScene(_StrictToolInput):
    """Neighborhood Clinic three-statement sandbox scene (Rung 1-2 intuition)."""

    macro: Literal["clinic_scenario"] = "clinic_scenario"
    starting_cash: float | None = None
    bank_loan: float | None = None
    cash_sales: float | None = None
    billed_invoice: float | None = None
    variable_costs: float | None = None
    operating_expenses: float | None = None
    equipment_purchase: float | None = None
    collect_invoice: bool | None = None
    annotation: str | None = None


class ThreeStatementsScene(_StrictToolInput):
    """Real-company three-statement exhibit (KO, PTON, NFLX, etc.) with optional peer contrast."""

    macro: Literal["three_statements"] = "three_statements"
    company: str | None = None
    compare_with: str | None = None
    revenue_delta_pct: float | None = None
    annotation: str | None = None


class AccrualVsCashScene(_StrictToolInput):
    """Accrual profit vs. cash-flow timing comparison chart (grouped or waterfall)."""

    macro: Literal["accrual_vs_cash"] = "accrual_vs_cash"
    view_mode: Literal["grouped", "waterfall"] | None = None
    upfront_equipment: float | None = None
    collection_lag_quarters: int | None = None
    annotation: str | None = None


class StatementSorterScene(_StrictToolInput):
    """Interactive statement line-item classification board for a named company preset."""

    macro: Literal["statement_sorter"] = "statement_sorter"
    preset: str | None = None
    annotation: str | None = None


class AccountingCleanupScene(_StrictToolInput):
    """R&D and operating-lease capitalization cleanup sandbox (AMGN, JWN)."""

    macro: Literal["accounting_cleanup"] = "accounting_cleanup"
    company: str | None = None
    amort_life: int | None = None
    cost_of_debt_pct: float | None = None
    post_asc842: bool | None = None
    annotation: str | None = None


class RatioStressScene(_StrictToolInput):
    """Financial ratios and downturn stress simulator (KO, NFLX, etc.)."""

    macro: Literal["ratio_stress"] = "ratio_stress"
    company: str | None = None
    revenue_shock_pct: float | None = None
    interest_rate_bump_bps: float | None = None
    annotation: str | None = None


ShowSceneRequest = Annotated[
    ClinicScenarioScene
    | ThreeStatementsScene
    | AccrualVsCashScene
    | StatementSorterScene
    | AccountingCleanupScene
    | RatioStressScene,
    Field(discriminator="macro"),
]


class ComposeVisualRequest(_StrictToolInput):
    """Strict input for `compose_visual` in Lesson mode (capped at <=4 blocks, <=3 controls)."""

    surface_id: SurfaceId
    title: str = Field(min_length=1)
    components: list[VisualComponent] = Field(min_length=1)
    data_model: list[DataModelEntry] = Field(default_factory=list)


class PatchVisualRequest(_StrictToolInput):
    """Strict input for `patch_visual` updating /annotations/*, /inputs/*, or /computed/* entries."""

    surface_id: SurfaceId
    entries: list[DataModelEntry] = Field(min_length=1)


class RetrieveSourceRequest(_StrictToolInput):
    """Strict input for `retrieve_source`, supporting `preview_only=True` for out-of-Class tangents."""

    text: str = Field(min_length=1)
    concepts: list[ConceptId] | None = None
    session_ids: list[SessionId] | None = None
    tracks: list[TrackId] | None = None
    max_difficulty: Annotated[int, Field(ge=1, le=5)] | None = None
    k: Annotated[int, Field(ge=1, le=8)] = 3
    preview_only: bool = False


class VisualToolResult(BaseModel):
    """Validated A2UI v1.0 Visual surface output returned by `show_scene` and `compose_visual`."""

    model_config = ConfigDict(extra="forbid")

    surface_id: SurfaceId
    macro: str | None = None
    title: str
    snapshot: VisualSurfaceSnapshot
    envelopes: list[VisualEnvelope]
    summary: str


class VisualPatchResult(BaseModel):
    """Validated A2UI v1.0 data-model patch output returned by `patch_visual`."""

    model_config = ConfigDict(extra="forbid")

    surface_id: SurfaceId
    envelopes: list[VisualEnvelope]
    snapshot: VisualSurfaceSnapshot | None = None
    updated_paths: list[str]


def _apply_annotation(snapshot: VisualSurfaceSnapshot, annotation: str | None) -> VisualSurfaceSnapshot:
    if not annotation or not annotation.strip():
        return snapshot
    patch = build_update_data_model(
        surface_id=snapshot.surface_id,
        entries=[DataModelEntry(path="/annotations/tutor_note", value=annotation.strip())],
    )
    updated = apply_envelopes([patch], initial={snapshot.surface_id: snapshot})
    return updated[snapshot.surface_id]


def tool_show_scene(request: ShowSceneRequest) -> VisualToolResult:
    """Build and validate one of the 6 Lesson @macro Visuals and compile its A2UI wire envelopes."""
    raw = request.model_dump(exclude={"macro", "annotation"}, exclude_none=True)
    snapshot = build_macro_snapshot(request.macro, raw)
    snapshot = _apply_annotation(snapshot, request.annotation)
    envelopes = snapshot_to_envelopes(snapshot)
    return VisualToolResult(
        surface_id=snapshot.surface_id,
        macro=request.macro,
        title=snapshot.title,
        snapshot=snapshot,
        envelopes=envelopes,
        summary=f"Displayed {snapshot.title} ({request.macro}).",
    )


def resolve_step_opening_visual(
    session_id: SessionId,
    rung: int,
    *,
    starter_macro: str | None = None,
    overrides: dict[str, Any] | None = None,
) -> VisualToolResult | None:
    """Deterministically build the authored step-opening Visual for (session_id, rung) before prose."""
    try:
        snapshot = build_step_opener_snapshot(
            session_id,
            rung,
            starter_macro=starter_macro,
            overrides=overrides,
        )
        macro_name = starter_macro or snapshot.surface_id.removeprefix("surf.").split(".")[0]
        if starter_macro is None:
            from visuals.step_openers import resolve_step_opener

            macro_name = resolve_step_opener(session_id, rung).starter_macro
    except UnknownStepOpenerError:
        if starter_macro is None or starter_macro not in _LESSON_MACROS:
            return None
        snapshot = build_macro_snapshot(starter_macro, overrides)
        macro_name = starter_macro
    envelopes = snapshot_to_envelopes(snapshot)
    return VisualToolResult(
        surface_id=snapshot.surface_id,
        macro=macro_name,
        title=snapshot.title,
        snapshot=snapshot,
        envelopes=envelopes,
        summary=f"Opened step Visual {snapshot.title}.",
    )


def tool_compose_visual(request: ComposeVisualRequest) -> VisualToolResult:
    """Validate a bounded Lesson A2UI visual composition (<=4 blocks, <=3 controls) and compile envelopes."""
    if any(comp.component == "DecisionPrompt" for comp in request.components):
        raise VisualValidationError(["DecisionPrompt is Lab-only and cannot be composed inside a Lesson surface."])
    snapshot = VisualSurfaceSnapshot(
        surface_id=request.surface_id,
        catalog_id=VISUAL_CATALOG_ID,
        mode="lesson",
        title=request.title,
        components=list(request.components),
        data_model=list(request.data_model),
    )
    validate_snapshot(snapshot)
    envelopes = snapshot_to_envelopes(snapshot)
    return VisualToolResult(
        surface_id=snapshot.surface_id,
        macro=None,
        title=snapshot.title,
        snapshot=snapshot,
        envelopes=envelopes,
        summary=f"Composed Lesson Visual {snapshot.title}.",
    )


def tool_patch_visual(
    request: PatchVisualRequest,
    *,
    active_snapshot: VisualSurfaceSnapshot | None = None,
) -> VisualPatchResult:
    """Emit a validated A2UI updateDataModel patch and optionally reduce it onto the active snapshot."""
    envelope = build_update_data_model(surface_id=request.surface_id, entries=request.entries)
    updated_snapshot: VisualSurfaceSnapshot | None = None
    if active_snapshot is not None and active_snapshot.surface_id == request.surface_id:
        reduced = apply_envelopes([envelope], initial={active_snapshot.surface_id: active_snapshot})
        updated_snapshot = reduced[request.surface_id]
    return VisualPatchResult(
        surface_id=request.surface_id,
        envelopes=[envelope],
        snapshot=updated_snapshot,
        updated_paths=[entry.path for entry in request.entries],
    )
