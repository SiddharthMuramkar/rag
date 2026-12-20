"""Non-LLM deterministic finance computation endpoint for Visual controls and Real-World Labs."""

from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from core.domain.visuals import DataModelEntry
from visuals.calculators import FinanceOperation, dispatch_finance_calculation

router = APIRouter(prefix="/api/finance", tags=["finance"])


class FinanceComputeRequest(BaseModel):
    """Typed request payload for POST /api/finance/compute."""

    model_config = ConfigDict(extra="forbid")

    operation: FinanceOperation
    params: dict[str, Any] = Field(default_factory=dict)
    unit_scale: str | None = None


class FinanceComputeResponse(BaseModel):
    """Deterministic calculation output plus flattened A2UI /computed/* data-model entries."""

    model_config = ConfigDict(extra="forbid")

    operation: FinanceOperation
    result: dict[str, Any]
    computed_entries: list[DataModelEntry]
    unit_scale: str | None = None


@router.post("/compute", response_model=FinanceComputeResponse)
def compute_finance_endpoint(req: FinanceComputeRequest) -> FinanceComputeResponse:
    """Execute deterministic Python finance math without invoking any LLM or retrieval service."""
    try:
        computed = dispatch_finance_calculation(
            req.operation,
            req.params,
            unit_scale=req.unit_scale,
        )
    except ValidationError as exc:
        raise HTTPException(
            status_code=422,
            detail=json.loads(exc.json(include_url=False)),
        ) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except (OverflowError, ZeroDivisionError) as exc:
        raise HTTPException(
            status_code=422,
            detail="Calculation overflowed numeric bounds or divided by zero; check input values.",
        ) from exc

    return FinanceComputeResponse(
        operation=computed.operation,
        result=computed.result,
        computed_entries=computed.computed_entries,
        unit_scale=computed.unit_scale,
    )
