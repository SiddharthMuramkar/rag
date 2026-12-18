"""Feature-flagged FastAPI router for server-side purchase entitlements and reconciliation."""

from __future__ import annotations

import hmac
import os
from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, ValidationError

from api.identity import resolve_user_id
from core.domain import (
    EntitlementAccessDecision,
    LearnerEntitlement,
    OfferPlan,
    PaymentWebhookEvent,
    evaluate_course_access,
)
from persistence.db import Database
from persistence.entitlement_repo import EntitlementRepository
from persistence.progression import get_unlock_all

router = APIRouter(prefix="/api/entitlements", tags=["entitlements"])
_PRIVATE_HEADERS = {"Cache-Control": "private, no-store"}


def is_billing_enabled() -> bool:
    """Return True only when server-side billing enforcement is explicitly enabled."""
    return os.getenv("DIVERSIFIED_BILLING_ENABLED", "0") == "1"


def get_billing_cutover_at() -> datetime | None:
    """Parse optional DIVERSIFIED_BILLING_CUTOVER_AT ISO-8601 timestamp into UTC, or None when unset/blank."""
    raw = (os.getenv("DIVERSIFIED_BILLING_CUTOVER_AT") or "").strip()
    if not raw:
        return None
    parsed = datetime.fromisoformat(raw)
    return parsed.replace(tzinfo=UTC) if parsed.tzinfo is None else parsed.astimezone(UTC)


class EntitlementMeResponse(BaseModel):
    """Learner-safe entitlement snapshot and course access decision (zero secrets or payment tokens)."""

    model_config = ConfigDict(extra="forbid")

    entitlement: LearnerEntitlement
    decision: EntitlementAccessDecision


class CheckoutCreateRequest(BaseModel):
    """Optional offer selection payload when requesting a hosted checkout session."""

    model_config = ConfigDict(extra="forbid")

    offer_id: str | None = None


class EntitlementReconcileResponse(BaseModel):
    """Result of applying a verified payment event to a learner's entitlement state."""

    model_config = ConfigDict(extra="forbid")

    entitlement: LearnerEntitlement
    decision: EntitlementAccessDecision
    applied: bool


def _sanitize_entitlement(entitlement: LearnerEntitlement) -> LearnerEntitlement:
    """Strip internal provider customer/reference/event identifiers from learner-facing responses."""
    return entitlement.model_copy(
        update={"provider_customer_id": None, "provider_reference": None, "last_event_id": None}
    )


def _verify_webhook_signature(raw_body: bytes, signature: str) -> None:
    secret = (os.getenv("DIVERSIFIED_BILLING_WEBHOOK_SECRET") or "").strip()
    if not secret:
        raise HTTPException(
            status_code=503, detail="Billing webhook verification is not configured.", headers=_PRIVATE_HEADERS
        )
    expected = hmac.digest(secret.encode(), raw_body, "sha256").hex()
    if not signature or not hmac.compare_digest(signature.encode("latin-1"), expected.encode()):
        raise HTTPException(
            status_code=401, detail="Invalid billing reconciliation signature.", headers=_PRIVATE_HEADERS
        )


def _evaluate_learner_access(
    *,
    db: Database,
    repo: EntitlementRepository,
    user_id: str,
    entitlement: LearnerEntitlement | None,
    billing_enabled: bool,
) -> EntitlementAccessDecision:
    if not billing_enabled:
        return evaluate_course_access(entitlement, billing_enabled=False)
    cutover_at = get_billing_cutover_at()
    earliest = repo.earliest_legacy_progress_at(user_id)
    has_legacy = earliest is not None and cutover_at is not None and earliest < cutover_at
    return evaluate_course_access(
        entitlement,
        billing_enabled=billing_enabled,
        has_legacy_progress=has_legacy,
        unlock_all_preference=get_unlock_all(db, user_id=user_id),
        legacy_progress_at=earliest,
        billing_cutover_at=cutover_at,
    )


def reconcile_payment_event(
    *,
    db: Database,
    repo: EntitlementRepository,
    event: PaymentWebhookEvent,
    expected_offer: OfferPlan | None,
    billing_enabled: bool | None = None,
) -> EntitlementReconcileResponse:
    """Internal service helper to record and apply one verified payment event idempotently."""
    updated, applied = repo.record_and_apply_event(event, expected_offer=expected_offer)
    enabled = is_billing_enabled() if billing_enabled is None else billing_enabled
    decision = _evaluate_learner_access(
        db=db,
        repo=repo,
        user_id=event.user_id,
        entitlement=updated,
        billing_enabled=enabled,
    )
    return EntitlementReconcileResponse(entitlement=_sanitize_entitlement(updated), decision=decision, applied=applied)


@router.get("/me", response_model=EntitlementMeResponse)
def get_my_entitlement(request: Request, response: Response) -> EntitlementMeResponse:
    """Return the signed-in learner's entitlement state and course-access decision."""
    user_id = resolve_user_id(request)
    db: Database = request.app.state.db
    repo: EntitlementRepository = request.app.state.entitlement_repo

    stored = repo.get_entitlement(user_id)
    decision = _evaluate_learner_access(
        db=db,
        repo=repo,
        user_id=user_id,
        entitlement=stored,
        billing_enabled=is_billing_enabled(),
    )
    learner_view = _sanitize_entitlement(stored or LearnerEntitlement(user_id=user_id, status="none"))
    response.headers.update(_PRIVATE_HEADERS)
    return EntitlementMeResponse(entitlement=learner_view, decision=decision)


@router.post("/checkout")
def post_create_checkout(request: Request, _body: CheckoutCreateRequest | None = None) -> dict[str, str]:
    """Fail closed with HTTP 503 while paid checkout is disabled or unverified."""
    resolve_user_id(request)
    if not is_billing_enabled():
        raise HTTPException(
            status_code=503,
            detail="Paid checkout is not enabled yet. Course access is currently open without a purchase.",
            headers=_PRIVATE_HEADERS,
        )
    raise HTTPException(
        status_code=503,
        detail="Checkout is unavailable until a verified payment provider and offer are configured.",
        headers=_PRIVATE_HEADERS,
    )


@router.post("/reconcile", response_model=EntitlementReconcileResponse)
async def post_reconcile_entitlement(request: Request, response: Response) -> EntitlementReconcileResponse:
    """Apply a signed, server-verified payment event; disabled (503) when billing flag is off."""
    user_id = resolve_user_id(request)
    if not is_billing_enabled():
        raise HTTPException(
            status_code=503,
            detail="Billing reconciliation is disabled while paid checkout is turned off.",
            headers=_PRIVATE_HEADERS,
        )

    raw_body = await request.body()
    _verify_webhook_signature(raw_body, request.headers.get("x-billing-signature", ""))
    try:
        event = PaymentWebhookEvent.model_validate_json(raw_body)
    except ValidationError as exc:
        raise HTTPException(
            status_code=422, detail=exc.errors(include_context=False), headers=_PRIVATE_HEADERS
        ) from exc

    if event.user_id != user_id:
        raise HTTPException(
            status_code=403, detail="Payment event does not belong to the signed-in learner.", headers=_PRIVATE_HEADERS
        )

    offers: dict[str, OfferPlan] = getattr(request.app.state, "entitlement_offers", {})
    if not offers:
        raise HTTPException(
            status_code=503, detail="No verified billing offer is configured.", headers=_PRIVATE_HEADERS
        )
    expected_offer = offers.get(event.offer_id)
    if expected_offer is None:
        raise HTTPException(status_code=400, detail="Unknown or unverified offer_id.", headers=_PRIVATE_HEADERS)

    try:
        result = reconcile_payment_event(
            db=request.app.state.db,
            repo=request.app.state.entitlement_repo,
            event=event,
            expected_offer=expected_offer,
            billing_enabled=True,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc), headers=_PRIVATE_HEADERS) from exc

    response.headers.update(_PRIVATE_HEADERS)
    return result
