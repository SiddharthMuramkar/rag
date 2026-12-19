"""Pure helpers for Lab session visual_state parsing, draft/baseline briefs, and client-safe workspace views."""

from __future__ import annotations

from datetime import UTC, datetime
from hashlib import sha256
from typing import Any
from uuid import uuid4

from core.domain import (
    BriefId,
    DecisionBrief,
    LabDefinition,
    LabId,
    LabPhase,
    LabSessionState,
    LabSessionStatus,
    Paragraph,
    TickerSymbol,
    UserId,
)
from labs.dispatch import (
    build_visual_surface_for_lab,
    build_workspace_data_for_lab,
    next_session_for_lab,
    validate_verdict_for_lab,
    verify_phase1_for_lab,
)
from labs.errors import InvalidLabInputError
from labs.firewall import strip_trap_cards_for_client
from labs.library import get_baseline_snapshot
from labs.library_models import Core8CompanyEntry
from labs.models import (
    LabCallSiteTag,
    LabCarryoverContext,
    LabConversationTurn,
    LabPhase1Inputs,
    LabRemediationNotice,
    LabWorkspaceView,
)
from labs.phase1 import to_company_card_view


def parse_phase1_inputs(visual_state: dict[str, Any]) -> LabPhase1Inputs:
    """Safely parse persisted Phase 1 learner inputs from LabSessionState.visual_state."""
    raw = visual_state.get("phase1_inputs")
    return LabPhase1Inputs.model_validate(raw) if isinstance(raw, dict) else LabPhase1Inputs()


def parse_turns(visual_state: dict[str, Any]) -> list[LabConversationTurn]:
    """Safely parse persisted right-pane Lab conversation turns from visual_state."""
    raw = visual_state.get("turns")
    return [LabConversationTurn.model_validate(item) for item in raw] if isinstance(raw, list) else []


def parse_blockers(visual_state: dict[str, Any]) -> list[LabRemediationNotice]:
    """Safely parse active Phase 2 remediation blockers from visual_state."""
    raw = visual_state.get("active_blockers")
    return [LabRemediationNotice.model_validate(item) for item in raw] if isinstance(raw, list) else []


def parse_string_set(visual_state: dict[str, Any], key: str) -> set[str]:
    """Extract a deduplicated set of string identifiers stored inside visual_state."""
    raw = visual_state.get(key)
    return {str(v) for v in raw if isinstance(v, str) and v} if isinstance(raw, list) else set()


def append_lab_turns(
    visual_state: dict[str, Any],
    *,
    phase: LabPhase,
    learner_message: str,
    tutor_paragraphs: list[Paragraph],
    call_site: LabCallSiteTag,
    now: datetime,
) -> list[dict[str, object]]:
    """Append learner + tutor turns to visual_state.turns as JSON-serializable dicts."""
    turns = parse_turns(visual_state)
    safe_say = tutor_paragraphs or [
        Paragraph(text="Review the filing numbers in your workspace and try your defense again.")
    ]
    turns.append(
        LabConversationTurn(
            turn_id=f"lturn.{uuid4().hex[:12]}",
            role="learner",
            phase=phase,
            paragraphs=[Paragraph(text=learner_message)],
            created_at=now,
        )
    )
    turns.append(
        LabConversationTurn(
            turn_id=f"lturn.{uuid4().hex[:12]}",
            role="tutor",
            phase=phase,
            paragraphs=safe_say,
            created_at=now,
            call_site=call_site,
        )
    )
    return [t.model_dump(mode="json") for t in turns]


def fresh_visual_state(*, skipped: bool = False) -> dict[str, Any]:
    """Create a clean visual_state dictionary for a new or anchor-reset Lab session."""
    return {
        "phase1_inputs": LabPhase1Inputs().model_dump(mode="json"),
        "turns": [],
        "active_blockers": [],
        "stress_questions_asked": 0,
        "flagged_error_traps": [],
        "flagged_concepts": [],
        "revision_pending": False,
        "skipped": skipped,
        "saved_brief_id": None,
    }


def build_new_lab_session(
    *,
    user_id: UserId,
    lab_id: LabId,
    anchor_ticker: TickerSymbol,
    peer_ticker: TickerSymbol,
    status: LabSessionStatus = "in_progress",
    visual_state: dict[str, Any] | None = None,
) -> LabSessionState:
    """Create a fresh LabSessionState starting in Phase 1 (investigate)."""
    return LabSessionState(
        user_id=user_id,
        lab_id=lab_id,
        anchor_ticker=anchor_ticker,
        peer_ticker=peer_ticker,
        phase="investigate",
        status=status,
        visual_state=visual_state if visual_state is not None else fresh_visual_state(),
        draft_brief=None,
        updated_at=datetime.now(UTC),
    )


def make_baseline_brief_id(*, user_id: UserId, lab_id: LabId, ticker: TickerSymbol) -> BriefId:
    """Build a deterministic, globally unique BriefId for a learner's neutral baseline_snapshot."""
    digest = sha256(f"{user_id}:{lab_id}:{ticker}:baseline".encode()).hexdigest()[:12]
    return f"brief.base.{lab_id.removeprefix('lab.')}.{ticker.lower()}.{digest}"


def build_baseline_decision_brief(
    *,
    user_id: UserId,
    lab: LabDefinition,
    ticker: TickerSymbol,
    now: datetime | None = None,
) -> DecisionBrief:
    """Construct the deterministic neutral baseline_snapshot DecisionBrief (zero fabricated opinions)."""
    snap = get_baseline_snapshot(ticker, lab.lab_id)
    ts = now or datetime.now(UTC)
    return DecisionBrief(
        brief_id=make_baseline_brief_id(user_id=user_id, lab_id=lab.lab_id, ticker=snap.ticker),
        user_id=user_id,
        lab_id=lab.lab_id,
        class_number=lab.class_number,
        ticker=snap.ticker,
        peer_ticker=snap.peer_ticker,
        verdict=snap.verdict,
        evidence_pills=list(snap.evidence_pills),
        falsifier=" ".join(snap.neutral_filing_truths),
        trap_outcomes=[],
        revision_count=0,
        created_at=ts,
        updated_at=ts,
    )


def build_committed_draft_brief(
    *,
    user_id: UserId,
    lab: LabDefinition,
    anchor: Core8CompanyEntry,
    peer: Core8CompanyEntry,
    session: LabSessionState,
    inputs: LabPhase1Inputs,
    now: datetime,
) -> DecisionBrief:
    """Validate Step 3/4 commitment fields and construct (or revise) the Phase 2 draft DecisionBrief."""
    workspace = build_workspace_data_for_lab(lab_id=lab.lab_id, anchor=anchor, peer=peer, inputs=inputs)
    pills_by_path = {p.computed_path: p for p in workspace.available_evidence_pills}
    unique_paths = list(dict.fromkeys(inputs.selected_evidence_paths))
    verdict = validate_verdict_for_lab(lab.lab_id, inputs)
    if not (2 <= len(unique_paths) <= 3) or any(p not in pills_by_path for p in unique_paths):
        raise InvalidLabInputError("Pin 2 to 3 verified filing metrics before committing your call.")
    falsifier = " ".join(inputs.falsifier.split()).strip()
    if len(falsifier) < 12:
        raise InvalidLabInputError("Write a 1 to 2 sentence falsifier naming what would change your mind.")

    prior = session.draft_brief
    is_rev = bool(session.visual_state.get("revision_pending")) or (
        prior is not None and session.status == "revision_required"
    )
    rev_count = (
        (prior.revision_count + 1)
        if (prior is not None and is_rev)
        else (prior.revision_count if prior is not None else 0)
    )
    return DecisionBrief(
        brief_id=prior.brief_id if prior is not None else f"brief.{uuid4().hex[:16]}",
        user_id=user_id,
        lab_id=lab.lab_id,
        class_number=lab.class_number,
        ticker=anchor.ticker,
        peer_ticker=peer.ticker,
        verdict=verdict,
        evidence_pills=[pills_by_path[p] for p in unique_paths],
        falsifier=falsifier,
        trap_outcomes=[],
        revision_count=rev_count,
        created_at=prior.created_at if prior is not None else now,
        updated_at=now,
    )


def project_lab_workspace_view(
    *,
    lab: LabDefinition,
    anchor: Core8CompanyEntry,
    peer: Core8CompanyEntry,
    session: LabSessionState,
    saved_brief: DecisionBrief | None = None,
    carryover: LabCarryoverContext | None = None,
) -> LabWorkspaceView:
    """Build a strictly client-safe LabWorkspaceView (guaranteed zero server-only Trap Cards)."""
    vs = session.visual_state
    inputs = parse_phase1_inputs(vs)
    workspace = build_workspace_data_for_lab(lab_id=lab.lab_id, anchor=anchor, peer=peer, inputs=inputs)
    verification = verify_phase1_for_lab(lab_id=lab.lab_id, anchor=anchor, peer=peer, inputs=inputs)
    stress_asked = int(vs.get("stress_questions_asked") or 0)
    can_revise = session.phase == "defend" and session.status in ("revision_required", "in_progress")

    return LabWorkspaceView(
        lab=strip_trap_cards_for_client(lab),
        anchor=to_company_card_view(anchor),
        peer=to_company_card_view(peer),
        session=session,
        filing_lines=workspace.filing_lines,
        computed_metrics=workspace.computed_metrics,
        available_evidence_pills=workspace.available_evidence_pills,
        verdict_options=workspace.verdict_options,
        primary_verdict_label=workspace.primary_verdict_label,
        secondary_verdict_label=workspace.secondary_verdict_label,
        secondary_verdict_options=workspace.secondary_verdict_options,
        clinic_tieback_prompt=workspace.clinic_tieback_prompt,
        clinic_tieback_options=workspace.clinic_tieback_options,
        required_tag_line_ids=workspace.required_tag_line_ids,
        screen_params=workspace.screen_params,
        carryover=carryover,
        phase1_inputs=inputs,
        phase1_verification=verification,
        turns=parse_turns(vs),
        active_blockers=parse_blockers(vs),
        stress_questions_asked=stress_asked,
        ready_to_save_brief=session.phase == "complete" and saved_brief is not None,
        saved_brief=saved_brief,
        can_revise_brief=can_revise,
        next_lesson_session_id=next_session_for_lab(lab.lab_id),
        visual_surface=build_visual_surface_for_lab(
            lab_id=lab.lab_id, anchor=anchor, peer=peer, workspace=workspace, inputs=inputs
        ),
    )


project_lab1_1_workspace_view = project_lab_workspace_view
