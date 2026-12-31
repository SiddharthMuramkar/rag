"""Cross-worker admission, claim completion, polling, and release for tutor turns (zero AI-library imports)."""

from __future__ import annotations

from collections.abc import Callable, Mapping
from dataclasses import replace
from datetime import datetime
from typing import Literal

from classroom.asking import PreparedAsk, parse_cached_turn
from classroom.inflight import is_inflight
from classroom.limits import LimitDecision, check_limit, within_reason
from classroom.models import ClassroomTurn
from persistence.db import Connection, Database
from persistence.turn_claims import (
    AdmissionPlan,
    acquire_turn_claim,
    complete_turn_claim,
    read_turn_claim,
    release_turn_claim,
)
from persistence.tutor_usage import AskedLately

# Strictly longer than SEARCH_PATIENCE_S + DEADLINE_S so a live reply is never taken over mid-stream.
CLAIM_TTL_S: Mapping[str, float] = {"tutor": 70.0, "tutor_deep": 120.0}


def _scope_for(ask: PreparedAsk) -> str:
    return ask.stream_scope or f"lesson:{ask.session_id}"


def admit_ask(
    db: Database,
    ask: PreparedAsk,
    *,
    now: datetime,
    find_saved_turn: Callable[[Connection], str | None] | None = None,
) -> PreparedAsk | ClassroomTurn:
    """Apply limits and claim this client_turn_id once across all workers before calling the model."""
    scope = _scope_for(ask)
    if is_inflight(ask.user_id, scope, ask.request.client_turn_id):
        return ask

    decision_box: list[LimitDecision] = []

    def _plan(asked: AskedLately) -> AdmissionPlan:
        decision = check_limit(ask.facts.route, asked, now)
        decision_box.clear()
        decision_box.append(decision)
        if decision.refusal is not None:
            return AdmissionPlan(admit=False)
        if decision.fixed_reply is not None:
            return AdmissionPlan(admit=True, count_usage=False)
        return AdmissionPlan(
            admit=True,
            careful=decision.route.call_site == "tutor_deep",
            extra=decision.extra,
            breakdown=decision.route.breakdown,
            count_usage=True,
        )

    outcome = acquire_turn_claim(
        db,
        user_id=ask.user_id,
        stream_scope=scope,
        client_turn_id=ask.request.client_turn_id,
        now=now,
        ttl_seconds=CLAIM_TTL_S[ask.facts.route.call_site],
        plan_for=_plan,
        find_saved_turn=find_saved_turn,
    )
    if outcome.kind == "replay" and outcome.turn_json is not None:
        return parse_cached_turn(outcome.turn_json)
    if outcome.kind == "inflight":
        return replace(ask, stream_scope=scope, joined_inflight=True)
    if outcome.kind == "refused":
        refusal = decision_box[0].refusal if decision_box else None
        return replace(ask, stream_scope=scope, refusal=refusal)
    if outcome.reused_kind is not None:
        if outcome.reused_kind == "extra":
            route = ask.facts.route
        else:
            adjusted = replace(
                outcome.asked,
                careful_today=max(0, outcome.asked.careful_today - (1 if outcome.reused_kind == "careful" else 0)),
                breakdowns_today=max(0, outcome.asked.breakdowns_today - (1 if outcome.reused_breakdown else 0)),
                careful_breakdowns_today=max(
                    0,
                    outcome.asked.careful_breakdowns_today
                    - (1 if outcome.reused_breakdown and outcome.reused_kind == "careful" else 0),
                ),
            )
            route = within_reason(ask.facts.route, adjusted)
        return replace(ask, stream_scope=scope, claim_owner=outcome.owner_token, facts=replace(ask.facts, route=route))

    decision = decision_box[0]
    if decision.fixed_reply is not None:
        return replace(ask, stream_scope=scope, claim_owner=outcome.owner_token, fixed_reply=decision.fixed_reply)
    return replace(
        ask,
        stream_scope=scope,
        claim_owner=outcome.owner_token,
        facts=replace(ask.facts, route=decision.route),
    )


def finish_claim(db: Database, ask: PreparedAsk, turn: ClassroomTurn, *, now: datetime) -> bool:
    """Record the finished turn on this worker's claim so concurrent or later retries replay it."""
    if ask.claim_owner is None:
        return False
    return complete_turn_claim(
        db,
        user_id=ask.user_id,
        stream_scope=_scope_for(ask),
        client_turn_id=ask.request.client_turn_id,
        owner_token=ask.claim_owner,
        turn_json=turn.model_dump_json(),
        now=now,
    )


def abandon_claim(db: Database, ask: PreparedAsk, *, now: datetime) -> bool:
    """Release this worker's claim and refund its counted usage when a reply fails or times out."""
    if ask.claim_owner is None:
        return False
    return release_turn_claim(
        db,
        user_id=ask.user_id,
        stream_scope=_scope_for(ask),
        client_turn_id=ask.request.client_turn_id,
        owner_token=ask.claim_owner,
        now=now,
    )


def poll_claim(
    db: Database, ask: PreparedAsk, *, now: datetime
) -> tuple[Literal["inflight", "completed", "missing", "expired"], ClassroomTurn | None]:
    """Check whether another worker's claim has finished, failed, or expired."""
    row = read_turn_claim(
        db, user_id=ask.user_id, stream_scope=_scope_for(ask), client_turn_id=ask.request.client_turn_id
    )
    if row is None:
        return "missing", None
    if row.status == "completed" and row.turn_json is not None:
        return "completed", parse_cached_turn(row.turn_json)
    if row.expires_at <= now:
        return "expired", None
    return "inflight", None
