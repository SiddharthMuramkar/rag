"""Answers for addresses only the older pages used. Someone can still have one of those pages open in a tab."""

from __future__ import annotations

from fastapi import APIRouter
from fastapi.responses import JSONResponse

OLD_ADDRESSES = (
    "/api/lesson/{rest:path}",
    "/api/widgets/{rest:path}",
    "/api/curriculum/concepts/{concept_id}",
    "/api/mastery/{concept_id}",
    "/api/assessment/session/{session_id}",
    "/api/assessment/{assessment_id}/discard",
    "/api/assessment/{assessment_id}/review-handoff",
    "/api/finance/compute",
    "/api/labs",
    "/api/labs/anchor",
    "/api/labs/{lab_id}/start",
    "/api/labs/{lab_id}/checkpoint",
    "/api/labs/{lab_id}/commit",
    "/api/labs/{lab_id}/skip",
    "/api/labs/{lab_id}/turn/stream",
)
PAGE_UPDATED = "This page has been updated. Refresh it to carry on."

router = APIRouter(include_in_schema=False)


def ask_for_a_refresh() -> JSONResponse:
    return JSONResponse(status_code=410, content={"detail": {"error": "page_updated", "message": PAGE_UPDATED}})


for address in OLD_ADDRESSES:
    router.add_api_route(address, ask_for_a_refresh, methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
