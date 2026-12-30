"""Formula Vault HTTP routes (`/api/vault/formulas`): zero LLM calls, strict user scoping."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, HTTPException, Query, Request

from api.identity import resolve_user_id
from core.domain import (
    FormulaId,
    FormulaPinRequest,
    FormulaRecallPrompt,
    FormulaRecallResult,
    FormulaRecallSubmitRequest,
    FormulaVaultItem,
    FormulaVaultResponse,
    TrackId,
)
from mastery.formula_recall import (
    CycleConflictError,
    FormulaNotUnlockedError,
    InvalidRecallSubmissionError,
    PromptStaleError,
    RequestedStage,
    build_recall_prompt,
    submit_recall_attempt,
)
from mastery.formula_vault import VaultStatusFilter, list_vault_formulas, toggle_formula_pin
from persistence.formula_repo import FormulaRepository

router = APIRouter(prefix="/api/vault/formulas", tags=["formula_vault"])


def _formula_repo(state: Any) -> FormulaRepository:
    existing = getattr(state, "formula_repo", None)
    return existing if isinstance(existing, FormulaRepository) else FormulaRepository(state.db)


@router.get("", response_model=FormulaVaultResponse)
def get_formula_vault(
    request: Request,
    track_id: Annotated[TrackId | None, Query()] = None,
    due_only: Annotated[bool, Query()] = False,
    status: Annotated[VaultStatusFilter, Query()] = "all",
    q: Annotated[str | None, Query(max_length=120)] = None,
) -> FormulaVaultResponse:
    """List the learner's unlocked formulas after anti-avalanche lazy backfill."""
    state = request.app.state
    return list_vault_formulas(
        state.catalog,
        state.lessons,
        _formula_repo(state),
        state.misconception_repo,
        resolve_user_id(request),
        track_id=track_id,
        due_only=due_only,
        status=status,
        q=q,
    )


@router.patch("/{formula_id}", response_model=FormulaVaultItem)
def patch_formula_pin(request: Request, formula_id: FormulaId, body: FormulaPinRequest) -> FormulaVaultItem:
    """Toggle pinned state for one unlocked formula."""
    state = request.app.state
    updated = toggle_formula_pin(
        state.catalog,
        state.lessons,
        _formula_repo(state),
        state.misconception_repo,
        resolve_user_id(request),
        formula_id,
        pinned=body.pinned,
    )
    if updated is None:
        raise HTTPException(
            status_code=404,
            detail={"error": "formula_not_unlocked", "message": "This formula is not in your Formula Vault yet."},
        )
    return updated


@router.get("/{formula_id}/recall", response_model=FormulaRecallPrompt)
def get_formula_recall_prompt(
    request: Request,
    formula_id: FormulaId,
    stage: Annotated[RequestedStage, Query()] = "auto",
) -> FormulaRecallPrompt:
    """Return one answer-stripped tap-only active-recall prompt for an unlocked formula."""
    state = request.app.state
    try:
        return build_recall_prompt(
            state.lessons,
            _formula_repo(state),
            state.misconception_repo,
            resolve_user_id(request),
            formula_id,
            requested_stage=stage,
        )
    except FormulaNotUnlockedError as exc:
        raise HTTPException(status_code=404, detail={"error": "formula_not_unlocked", "message": str(exc)}) from exc
    except PromptStaleError as exc:
        raise HTTPException(status_code=409, detail={"error": "prompt_stale", "message": str(exc)}) from exc


@router.post("/{formula_id}/recall/submit", response_model=FormulaRecallResult)
def post_formula_recall_submit(
    request: Request, formula_id: FormulaId, body: FormulaRecallSubmitRequest
) -> FormulaRecallResult:
    """Grade one tap-only recall submission idempotently and update recall schedule, mastery, and misconceptions."""
    state = request.app.state
    try:
        return submit_recall_attempt(
            state.db,
            state.lessons,
            _formula_repo(state),
            state.mastery_repo,
            state.misconception_repo,
            resolve_user_id(request),
            formula_id,
            body,
        )
    except FormulaNotUnlockedError as exc:
        raise HTTPException(status_code=404, detail={"error": "formula_not_unlocked", "message": str(exc)}) from exc
    except PromptStaleError as exc:
        raise HTTPException(status_code=409, detail={"error": "prompt_stale", "message": str(exc)}) from exc
    except CycleConflictError as exc:
        raise HTTPException(status_code=409, detail={"error": "cycle_already_completed", "message": str(exc)}) from exc
    except InvalidRecallSubmissionError as exc:
        raise HTTPException(status_code=422, detail={"error": "invalid_submission", "message": str(exc)}) from exc
