"""Pure domain contracts and deterministic state machine for learner purchase entitlements."""

from __future__ import annotations

import re
from datetime import UTC, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from core.domain.ids import UserId

EntitlementStatus = Literal["none", "pending", "active", "past_due", "refunded", "revoked"]
PaymentEventType = Literal[
    "checkout_created",
    "payment_succeeded",
    "payment_failed",
    "payment_refunded",
    "access_revoked",
    "subscription_canceled",
]
AccessDecisionReason = Literal[
    "billing_disabled",
    "active_entitlement",
    "grandfathered",
    "legacy_progress",
    "payment_pending",
    "payment_past_due",
    "entitlement_refunded",
    "entitlement_revoked",
    "purchase_required",
]

_CURRENCY_RE = re.compile(r"^[A-Z]{3}$")
_TERMINAL_STATUSES: frozenset[EntitlementStatus] = frozenset({"refunded", "revoked"})
_CONFIRMED_STATUSES: frozenset[EntitlementStatus] = frozenset({"active", "refunded", "revoked"})
_CHECKOUT_IGNORED_STATUSES: frozenset[EntitlementStatus] = frozenset(
    {"pending", "active", "past_due", "refunded", "revoked"}
)
_EVENT_TO_STATUS: dict[PaymentEventType, EntitlementStatus] = {
    "checkout_created": "pending",
    "payment_succeeded": "active",
    "payment_failed": "past_due",
    "payment_refunded": "refunded",
    "access_revoked": "revoked",
    "subscription_canceled": "revoked",
}
_DENIED_REASON_BY_STATUS: dict[EntitlementStatus, AccessDecisionReason] = {
    "none": "purchase_required",
    "pending": "payment_pending",
    "active": "active_entitlement",
    "past_due": "payment_past_due",
    "refunded": "entitlement_refunded",
    "revoked": "entitlement_revoked",
}


def _normalize_currency(value: str) -> str:
    code = value.strip().upper()
    if not _CURRENCY_RE.fullmatch(code):
        raise ValueError(f"Currency must be a 3-letter ISO code, got {value!r}.")
    return code


def _to_utc(stamp: datetime) -> datetime:
    return stamp.replace(tzinfo=UTC) if stamp.tzinfo is None else stamp.astimezone(UTC)


class OfferPlan(BaseModel):
    """Server-authoritative commercial offer definition verified before honoring payment events."""

    model_config = ConfigDict(extra="forbid")

    offer_id: str = Field(min_length=1, max_length=128)
    name: str = Field(min_length=1, max_length=200)
    currency: str
    amount_cents: int = Field(ge=0)
    active: bool = True

    @field_validator("currency")
    @classmethod
    def _validate_currency(cls, value: str) -> str:
        return _normalize_currency(value)


class LearnerEntitlement(BaseModel):
    """Server-side course access state for one learner, derived strictly from confirmed events."""

    model_config = ConfigDict(extra="forbid")

    user_id: UserId
    status: EntitlementStatus = "none"
    offer_id: str | None = None
    provider: str | None = None
    provider_customer_id: str | None = None
    provider_reference: str | None = None
    grandfathered: bool = False
    granted_at: datetime | None = None
    updated_at: datetime | None = None
    last_event_id: str | None = None


class PaymentWebhookEvent(BaseModel):
    """Normalized provider-confirmed payment lifecycle event consumed by the entitlement reducer."""

    model_config = ConfigDict(extra="forbid")

    provider: str = Field(min_length=1, max_length=64)
    provider_event_id: str = Field(min_length=1, max_length=128)
    event_type: PaymentEventType
    user_id: UserId
    offer_id: str = Field(min_length=1, max_length=128)
    amount_cents: int = Field(ge=0)
    currency: str
    occurred_at: datetime
    provider_reference: str | None = None

    @field_validator("currency")
    @classmethod
    def _validate_currency(cls, value: str) -> str:
        return _normalize_currency(value)


class EntitlementAccessDecision(BaseModel):
    """Deterministic course-access authorization decision returned by evaluate_course_access()."""

    model_config = ConfigDict(extra="forbid")

    allowed: bool
    reason: AccessDecisionReason
    billing_enabled: bool
    status: EntitlementStatus
    grandfathered: bool


def _validate_offer_match(event: PaymentWebhookEvent, expected_offer: OfferPlan) -> None:
    if event.offer_id != expected_offer.offer_id:
        raise ValueError(f"Offer mismatch: {event.offer_id!r} != {expected_offer.offer_id!r}.")
    if event.currency != expected_offer.currency:
        raise ValueError(f"Currency mismatch: {event.currency!r} != {expected_offer.currency!r}.")
    if event.event_type in ("checkout_created", "payment_succeeded"):
        if event.amount_cents != expected_offer.amount_cents:
            raise ValueError(f"Amount mismatch: {event.amount_cents} != {expected_offer.amount_cents} cents.")
        if not expected_offer.active:
            raise ValueError(f"Offer {expected_offer.offer_id!r} is not active for new purchases.")
    elif event.event_type == "payment_refunded" and not (0 <= event.amount_cents <= expected_offer.amount_cents):
        raise ValueError(
            f"Amount mismatch: refund {event.amount_cents} outside 0..{expected_offer.amount_cents} cents."
        )
    elif event.amount_cents < 0:
        raise ValueError(f"Amount mismatch: negative amount {event.amount_cents} cents.")


def _is_duplicate_event(
    current: LearnerEntitlement | None, event: PaymentWebhookEvent, seen_event_ids: frozenset[str]
) -> bool:
    if event.provider_event_id in seen_event_ids or f"{event.provider}:{event.provider_event_id}" in seen_event_ids:
        return True
    return (
        current is not None
        and current.last_event_id == event.provider_event_id
        and current.provider in (None, event.provider)
    )


def _should_ignore_regression(
    current: LearnerEntitlement | None, event: PaymentWebhookEvent, event_time: datetime
) -> bool:
    if current is None or current.status == "none":
        return False
    if event.event_type == "checkout_created" and current.status in _CHECKOUT_IGNORED_STATUSES:
        return True
    if current.status in _TERMINAL_STATUSES and event.event_type == "payment_failed":
        return True
    next_status = _EVENT_TO_STATUS[event.event_type]
    if current.updated_at is not None:
        current_time = _to_utc(current.updated_at)
        if event_time < current_time:
            return not (current.status == "pending" and next_status in _CONFIRMED_STATUSES)
        if (
            event_time == current_time
            and current.status in _TERMINAL_STATUSES
            and next_status not in _TERMINAL_STATUSES
        ):
            return True
    return False


def apply_payment_event(
    current: LearnerEntitlement | None,
    event: PaymentWebhookEvent,
    *,
    expected_offer: OfferPlan | None,
    seen_event_ids: frozenset[str],
    now: datetime,
) -> tuple[LearnerEntitlement, bool]:
    """Apply one confirmed PaymentWebhookEvent deterministically, preserving grandfathering and idempotency."""
    now_utc = _to_utc(now)
    if current is not None and current.user_id != event.user_id:
        raise ValueError(f"Learner mismatch: event {event.user_id!r} != entitlement {current.user_id!r}.")
    if _is_duplicate_event(current, event, seen_event_ids):
        return current or LearnerEntitlement(user_id=event.user_id, status="none", updated_at=now_utc), False
    if expected_offer is not None:
        _validate_offer_match(event, expected_offer)

    event_time = _to_utc(event.occurred_at)
    if _should_ignore_regression(current, event, event_time):
        assert current is not None
        return current, False

    next_status = _EVENT_TO_STATUS[event.event_type]
    prev_granted = _to_utc(current.granted_at) if (current is not None and current.granted_at is not None) else None
    keep_grant = prev_granted is not None and current is not None and current.status not in _TERMINAL_STATUSES
    granted_at = (prev_granted if keep_grant else event_time) if next_status == "active" else prev_granted

    updated = LearnerEntitlement(
        user_id=event.user_id,
        status=next_status,
        offer_id=event.offer_id,
        provider=event.provider,
        provider_customer_id=current.provider_customer_id if current is not None else None,
        provider_reference=event.provider_reference or (current.provider_reference if current is not None else None),
        grandfathered=current.grandfathered if current is not None else False,
        granted_at=granted_at,
        updated_at=event_time,
        last_event_id=event.provider_event_id,
    )
    return updated, True


def evaluate_course_access(
    entitlement: LearnerEntitlement | None,
    *,
    billing_enabled: bool,
    has_legacy_progress: bool = False,
    unlock_all_preference: bool = False,
    legacy_progress_at: datetime | None = None,
    billing_cutover_at: datetime | None = None,
) -> EntitlementAccessDecision:
    """Evaluate course access; unlock_all_preference is strictly navigation-only and never grants paid access."""
    _ = (unlock_all_preference, has_legacy_progress)
    status: EntitlementStatus = entitlement.status if entitlement is not None else "none"
    explicit_gf = entitlement.grandfathered if entitlement is not None else False
    legacy_eligible = (
        status not in _TERMINAL_STATUSES
        and legacy_progress_at is not None
        and billing_cutover_at is not None
        and _to_utc(legacy_progress_at) < _to_utc(billing_cutover_at)
    )
    grandfathered = explicit_gf or legacy_eligible

    reason: AccessDecisionReason
    if not billing_enabled:
        allowed, reason = True, "billing_disabled"
    elif status == "active":
        allowed, reason = True, "active_entitlement"
    elif explicit_gf:
        allowed, reason = True, "grandfathered"
    elif legacy_eligible:
        allowed, reason = True, "legacy_progress"
    else:
        allowed, reason = False, _DENIED_REASON_BY_STATUS[status]

    return EntitlementAccessDecision(
        allowed=allowed,
        reason=reason,
        billing_enabled=billing_enabled,
        status=status,
        grandfathered=grandfathered,
    )
