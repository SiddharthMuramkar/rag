"""Phase 1 hint & Phase 2 defense turn preparation and state finalization for Real-World Labs."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime
from uuid import uuid4

from agent.ports import CallSite
from core.domain import Chunk, LabDefinition, LabSessionState, Paragraph, UserId
from labs.errors import InvalidLabInputError
from labs.firewall import build_lab_guide_query
from labs.library import get_filing_traps_for_pair
from labs.library_models import Core8CompanyEntry, FilingTrapSpec
from labs.models import (
    LabConversationTurn,
    LabPhase1Inputs,
    LabPhase1Verification,
    LabWorkspaceData,
    LabWorkspaceView,
)
from labs.phase1 import build_lab1_1_workspace_data, verify_lab1_1_phase1
from labs.phase2 import (
    Phase2Evaluation,
    build_final_trap_outcomes,
    evaluate_phase2_turn,
    sanitize_lab_paragraphs,
)
from labs.ports import LabMasteryRecallPort, LabMisconceptionPort, LabRuntimeDeps
from labs.prompts import (
    LabDefenseReply,
    LabHintReply,
    LabPromptDeps,
    build_phase1_hint_prompt,
    build_phase2_defense_prompt,
)
from labs.state import (
    parse_phase1_inputs,
    parse_string_set,
    parse_turns,
    project_lab1_1_workspace_view,
)

_RECALL_CONCEPTS: tuple[str, ...] = (
    "concept.cash_flow_statement",
    "concept.accrual_vs_cash",
    "concept.capex_and_reinvestment",
    "concept.working_capital",
)


@dataclass(frozen=True)
class PreparedLabTurn:
    """Pre-validated runtime turn bundle passed from RealWorldLabService into the SSE streamer."""

    user_id: UserId
    lab: LabDefinition
    anchor: Core8CompanyEntry
    peer: Core8CompanyEntry
    session: LabSessionState
    workspace: LabWorkspaceData
    inputs: LabPhase1Inputs
    verification: LabPhase1Verification
    learner_message: str
    call_site: CallSite
    user_prompt: str
    prompt_deps: LabPromptDeps
    active_traps: tuple[FilingTrapSpec, ...]
    deterministic_eval: Phase2Evaluation | None


def _search_lab_guides(deps: LabRuntimeDeps, lab: LabDefinition, text: str) -> list[Chunk]:
    try:
        return [hit.chunk for hit in deps.retrieval.search(build_lab_guide_query(lab, text=text, k=3))]
    except Exception:
        return []


def prepare_lab_turn(
    *,
    deps: LabRuntimeDeps,
    user_id: UserId,
    lab: LabDefinition,
    anchor: Core8CompanyEntry,
    peer: Core8CompanyEntry,
    session: LabSessionState,
    message: str,
) -> PreparedLabTurn:
    """Prepare either a Phase 1 hint prompt (zero Traps) or Phase 2 defense prompt (server-only Traps)."""
    cleaned = " ".join(message.split()).strip()
    if not cleaned:
        raise InvalidLabInputError("Enter a question or defense statement before sending.")
    if session.phase == "complete":
        raise InvalidLabInputError("This Lab Decision Brief is already completed and saved.")

    inputs = parse_phase1_inputs(session.visual_state)
    workspace = build_lab1_1_workspace_data(anchor=anchor, peer=peer)
    verification = verify_lab1_1_phase1(anchor=anchor, peer=peer, inputs=inputs)

    if session.phase == "investigate":
        guides = _search_lab_guides(deps, lab, cleaned)
        prompt = build_phase1_hint_prompt(
            anchor_ticker=anchor.ticker, anchor_name=anchor.name, peer_ticker=peer.ticker, peer_name=peer.name,
            workspace=workspace, inputs=inputs, verification=verification, guide_chunks=guides, learner_message=cleaned,
        )
        pdeps = LabPromptDeps(
            mode="phase1_hint", lab_id=lab.lab_id, anchor_ticker=anchor.ticker, anchor_name=anchor.name,
            peer_ticker=peer.ticker, peer_name=peer.name, workspace=workspace, phase1_inputs=inputs,
            phase1_verification=verification, learner_message=cleaned,
        )
        return PreparedLabTurn(
            user_id=user_id, lab=lab, anchor=anchor, peer=peer, session=session, workspace=workspace,
            inputs=inputs, verification=verification, learner_message=cleaned, call_site="tutor",
            user_prompt=prompt, prompt_deps=pdeps, active_traps=(), deterministic_eval=None,
        )

    traps = tuple(get_filing_traps_for_pair(lab.lab_id, anchor_ticker=anchor.ticker, peer_ticker=peer.ticker))
    det_eval = evaluate_phase2_turn(
        lab_id=lab.lab_id, verification=verification, active_traps=traps, learner_text=cleaned
    )
    stress_asked = int(session.visual_state.get("stress_questions_asked") or 0)
    prompt = build_phase2_defense_prompt(
        anchor_ticker=anchor.ticker, anchor_name=anchor.name, peer_ticker=peer.ticker, peer_name=peer.name,
        workspace=workspace, inputs=inputs, verification=verification, active_traps=traps, evaluation=det_eval,
        stress_questions_asked=stress_asked, learner_message=cleaned,
    )
    pdeps = LabPromptDeps(
        mode="phase2_defense", lab_id=lab.lab_id, anchor_ticker=anchor.ticker, anchor_name=anchor.name,
        peer_ticker=peer.ticker, peer_name=peer.name, workspace=workspace, phase1_inputs=inputs,
        phase1_verification=verification, learner_message=cleaned, active_traps=traps,
        deterministic_eval=det_eval, stress_questions_asked=stress_asked,
    )
    return PreparedLabTurn(
        user_id=user_id, lab=lab, anchor=anchor, peer=peer, session=session, workspace=workspace,
        inputs=inputs, verification=verification, learner_message=cleaned, call_site="tutor_deep",
        user_prompt=prompt, prompt_deps=pdeps, active_traps=traps, deterministic_eval=det_eval,
    )


def _append_turns(prepared: PreparedLabTurn, reply: LabHintReply | LabDefenseReply, now: datetime) -> list[dict[str, object]]:
    turns = parse_turns(prepared.session.visual_state)
    safe_say = sanitize_lab_paragraphs(reply.say) or [
        Paragraph(text="Review the filing numbers in your workspace and try your defense again.")
    ]
    turns.append(
        LabConversationTurn(
            turn_id=f"lturn.{uuid4().hex[:12]}", role="learner", phase=prepared.session.phase,
            paragraphs=[Paragraph(text=prepared.learner_message)], created_at=now,
        )
    )
    turns.append(
        LabConversationTurn(
            turn_id=f"lturn.{uuid4().hex[:12]}", role="tutor", phase=prepared.session.phase,
            paragraphs=safe_say, created_at=now, call_site=prepared.call_site,
        )
    )
    return [t.model_dump(mode="json") for t in turns]


def finalize_lab_turn(
    *,
    deps: LabRuntimeDeps,
    misconceptions: LabMisconceptionPort,
    mastery: LabMasteryRecallPort,
    prepared: PreparedLabTurn,
    reply: LabHintReply | LabDefenseReply,
) -> LabWorkspaceView:
    """Persist transcript and execute Phase 2 [ERR]/[OP] transitions, misconceptions, brief save, and recall."""
    now = datetime.now(UTC)
    vs = dict(prepared.session.visual_state)
    vs["turns"] = _append_turns(prepared, reply, now)

    if prepared.session.phase == "investigate":
        updated = prepared.session.model_copy(update={"visual_state": vs, "updated_at": now})
        deps.repository.save_lab_session(updated)
        return project_lab1_1_workspace_view(
            lab=prepared.lab, anchor=prepared.anchor, peer=prepared.peer, session=updated
        )

    model_err_ids = reply.concept_error_trap_ids if isinstance(reply, LabDefenseReply) else []
    evaluation = evaluate_phase2_turn(
        lab_id=prepared.lab.lab_id,
        verification=prepared.verification,
        active_traps=prepared.active_traps,
        learner_text=prepared.learner_message,
        model_error_trap_ids=model_err_ids,
    )
    flagged_traps = parse_string_set(vs, "flagged_error_traps")
    flagged_concepts = parse_string_set(vs, "flagged_concepts")

    if evaluation.has_concept_errors:
        for hit in evaluation.hits:
            misconceptions.record_misconception(
                user_id=prepared.user_id, concept_id=hit.concept_id, source_kind="lab_trap",
                source_id=hit.source_id, summary=hit.summary,
            )
            flagged_concepts.add(hit.concept_id)
        for trap in evaluation.triggered_error_traps:
            flagged_traps.add(trap.trap_id)
        vs["flagged_error_traps"] = sorted(flagged_traps)
        vs["flagged_concepts"] = sorted(flagged_concepts)
        vs["active_blockers"] = [b.model_dump(mode="json") for b in evaluation.blockers]
        updated = prepared.session.model_copy(update={"status": "revision_required", "visual_state": vs, "updated_at": now})
        deps.repository.save_lab_session(updated)
        return project_lab1_1_workspace_view(lab=prepared.lab, anchor=prepared.anchor, peer=prepared.peer, session=updated)

    vs["active_blockers"] = []
    stress_asked = int(vs.get("stress_questions_asked") or 0)
    if stress_asked == 0:
        vs["stress_questions_asked"] = 1
        updated = prepared.session.model_copy(update={"status": "in_progress", "visual_state": vs, "updated_at": now})
        deps.repository.save_lab_session(updated)
        return project_lab1_1_workspace_view(lab=prepared.lab, anchor=prepared.anchor, peer=prepared.peer, session=updated)

    for concept_id in sorted(flagged_concepts):
        misconceptions.resolve_for_concept(user_id=prepared.user_id, concept_id=concept_id)
    draft = prepared.session.draft_brief
    if draft is None:
        raise InvalidLabInputError("Commit your Phase 1 Decision Brief before completing defense.")
    outcomes = build_final_trap_outcomes(
        active_traps=prepared.active_traps, had_prior_error_traps=flagged_traps, stress_questions_asked=stress_asked
    )
    final_brief = draft.model_copy(update={"trap_outcomes": outcomes, "updated_at": now})
    deps.repository.save_decision_brief(final_brief)
    deps.repository.record_lab_completion(user_id=prepared.user_id, lab_id=prepared.lab.lab_id, brief_id=final_brief.brief_id)
    for cid in _RECALL_CONCEPTS:
        if cid in prepared.lab.allowed_concept_ids:
            mastery.record_active_recall(
                user_id=prepared.user_id, concept_id=cid, source_id=f"{prepared.lab.lab_id}:{final_brief.brief_id}",
                summary=f"Defended {prepared.anchor.ticker} cash reality in {prepared.lab.title}.",
            )
    vs["saved_brief_id"] = final_brief.brief_id
    completed = prepared.session.model_copy(
        update={"phase": "complete", "status": "completed", "visual_state": vs, "draft_brief": final_brief, "updated_at": now}
    )
    deps.repository.save_lab_session(completed)
    return project_lab1_1_workspace_view(
        lab=prepared.lab, anchor=prepared.anchor, peer=prepared.peer, session=completed, saved_brief=final_brief
    )
