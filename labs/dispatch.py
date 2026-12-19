"""Central Lab-ID dispatch helpers routing Lab 1.1 and Lab 1.2 data, Phase 1 checks, surfaces, and recall."""

from __future__ import annotations

from core.domain import ConceptId, LabId, LabVerdict, SessionId
from core.domain.visuals import VisualSurfaceSnapshot
from labs.errors import InvalidLabInputError
from labs.lab1_1_data import (
    LAB1_1_ID,
    LAB1_1_NEXT_SESSION_ID,
    LAB1_1_VERDICT_OPTIONS,
    build_lab1_1_workspace_data,
)
from labs.lab1_2_data import (
    LAB1_2_ID,
    LAB1_2_LENDER_VERDICTS,
    LAB1_2_NEXT_SESSION_ID,
    LAB1_2_OWNER_VERDICTS,
    build_lab1_2_workspace_data,
)
from labs.lab1_2_phase1 import verify_lab1_2_phase1
from labs.lab1_2_phase2 import LAB1_2_RECALL_CONCEPTS
from labs.lab1_2_surface import build_lab1_2_visual_surface
from labs.library_models import Core8CompanyEntry
from labs.models import LabPhase1Inputs, LabPhase1Verification, LabWorkspaceData
from labs.phase1 import verify_lab1_1_phase1
from labs.visual_surface import build_lab1_1_visual_surface

SUPPORTED_RUNTIME_LAB_IDS: frozenset[LabId] = frozenset({LAB1_1_ID, LAB1_2_ID})

_LAB1_1_RECALL_CONCEPTS: tuple[ConceptId, ...] = (
    "concept.cash_flow_statement",
    "concept.accrual_vs_cash",
    "concept.capex_and_reinvestment",
    "concept.working_capital",
)


def next_session_for_lab(lab_id: LabId) -> SessionId | None:
    """Return the canonical next Lesson SessionId after completing a supported Lab."""
    if lab_id == LAB1_1_ID:
        return LAB1_1_NEXT_SESSION_ID
    if lab_id == LAB1_2_ID:
        return LAB1_2_NEXT_SESSION_ID
    return None


def recall_concepts_for_lab(lab_id: LabId) -> tuple[ConceptId, ...]:
    """Return the core Class concepts whose active-recall intervals advance when a Lab brief is saved."""
    if lab_id == LAB1_2_ID:
        return LAB1_2_RECALL_CONCEPTS
    return _LAB1_1_RECALL_CONCEPTS


def build_workspace_data_for_lab(
    *,
    lab_id: LabId,
    anchor: Core8CompanyEntry,
    peer: Core8CompanyEntry,
    inputs: LabPhase1Inputs | None = None,
) -> LabWorkspaceData:
    """Dispatch deterministic filing lines, /computed/* metrics, and prompt metadata by LabId."""
    if lab_id == LAB1_2_ID:
        return build_lab1_2_workspace_data(anchor=anchor, peer=peer, inputs=inputs)
    return build_lab1_1_workspace_data(anchor=anchor, peer=peer)


def verify_phase1_for_lab(
    *,
    lab_id: LabId,
    anchor: Core8CompanyEntry,
    peer: Core8CompanyEntry,
    inputs: LabPhase1Inputs,
) -> LabPhase1Verification:
    """Dispatch deterministic 4-step Phase 1 verification by LabId."""
    if lab_id == LAB1_2_ID:
        return verify_lab1_2_phase1(anchor=anchor, peer=peer, inputs=inputs)
    return verify_lab1_1_phase1(anchor=anchor, peer=peer, inputs=inputs)


def build_visual_surface_for_lab(
    *,
    lab_id: LabId,
    anchor: Core8CompanyEntry,
    peer: Core8CompanyEntry,
    workspace: LabWorkspaceData,
    inputs: LabPhase1Inputs,
) -> VisualSurfaceSnapshot:
    """Dispatch validated A2UI v1.0 VisualSurfaceSnapshot assembly by LabId."""
    if lab_id == LAB1_2_ID:
        return build_lab1_2_visual_surface(anchor=anchor, peer=peer, workspace=workspace, inputs=inputs)
    return build_lab1_1_visual_surface(anchor=anchor, peer=peer, workspace=workspace, inputs=inputs)


def validate_verdict_for_lab(lab_id: LabId, inputs: LabPhase1Inputs) -> LabVerdict:
    """Validate and assemble the single (Lab 1.1) or dual Lender+Owner (Lab 1.2) LabVerdict."""
    if lab_id == LAB1_2_ID:
        if inputs.primary_call not in LAB1_2_LENDER_VERDICTS:
            raise InvalidLabInputError(
                "Choose a Lender verdict (Safe Cushion, Watch Leverage, or Fragile Credit) before committing."
            )
        if inputs.secondary_call not in LAB1_2_OWNER_VERDICTS:
            raise InvalidLabInputError("Choose an Owner verdict (Watchlist, Dig Deeper, or Pass) before committing.")
        return LabVerdict(primary_call=inputs.primary_call, secondary_call=inputs.secondary_call)

    if inputs.primary_call not in LAB1_1_VERDICT_OPTIONS:
        raise InvalidLabInputError("Choose Cash-Backed, Mixed — Watch Closely, or Cash Mirage before committing.")
    return LabVerdict(primary_call=inputs.primary_call)
