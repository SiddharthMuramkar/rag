"""Two-phase Real-World Lab turn runner: preparation (Phase 1 hint / Phase 2 defense) and persistence."""

from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import UTC, datetime

from core.domain import Chunk, DecisionBrief, LabDefinition, LabSessionState, UserId
from labs.carryover import resolve_lab_carryover
from labs.dispatch import build_workspace_data_for_lab, recall_concepts_for_lab, verify_phase1_for_lab
from labs.errors import InvalidLabInputError
from labs.firewall import build_lab_guide_query
from labs.library import get_filing_traps_for_pair
from labs.library_models import Core8CompanyEntry, FilingTrapSpec
from labs.models import (
    LabCallSiteTag,
    LabCarryoverContext,
    LabPhase1Inputs,
    LabPhase1Verification,
    LabWorkspaceData,
    LabWorkspaceView,
)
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
    append_lab_turns,
    parse_phase1_inputs,
    parse_string_set,
    project_lab_workspace_view,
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
    call_site: LabCallSiteTag
    user_prompt: str
    prompt_deps: LabPromptDeps
    active_traps: tuple[FilingTrapSpec, ...]
    deterministic_eval: Phase2Evaluation | None
    carryover: LabCarryoverContext | None = None


_LOGGER = logging.getLogger(__name__)


def _search_lab_guides(deps: LabRuntimeDeps, lab: LabDefinition, text: str) -> list[Chunk]:
    try:
        return [hit.chunk for hit in deps.retrieval.search(build_lab_guide_query(lab, text=text, k=3))]
    except Exception:
        _LOGGER.warning("Lab guide retrieval failed for lab=%s", lab.lab_id, exc_info=True)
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
    workspace = build_workspace_data_for_lab(lab_id=lab.lab_id, anchor=anchor, peer=peer, inputs=inputs)
    verification = verify_phase1_for_lab(lab_id=lab.lab_id, anchor=anchor, peer=peer, inputs=inputs)
    carryover = resolve_lab_carryover(
        lab_id=lab.lab_id, anchor=anchor, briefs=deps.repository.list_decision_briefs(user_id=user_id)
    )

    stress_asked = int(session.visual_state.get("stress_questions_asked") or 0)
    if session.phase == "investigate":
        guides = _search_lab_guides(deps, lab, cleaned)
        prompt = build_phase1_hint_prompt(
            lab_id=lab.lab_id,
            anchor_ticker=anchor.ticker,
            anchor_name=anchor.name,
            peer_ticker=peer.ticker,
            peer_name=peer.name,
            workspace=workspace,
            inputs=inputs,
            verification=verification,
            guide_chunks=guides,
            learner_message=cleaned,
            carryover=carryover,
        )
        call_site: LabCallSiteTag = "tutor"
        traps: tuple[FilingTrapSpec, ...] = ()
        det_eval: Phase2Evaluation | None = None
    else:
        traps = tuple(get_filing_traps_for_pair(lab.lab_id, anchor_ticker=anchor.ticker, peer_ticker=peer.ticker))
        det_eval = evaluate_phase2_turn(
            lab_id=lab.lab_id, verification=verification, active_traps=traps, learner_text=cleaned
        )
        prompt = build_phase2_defense_prompt(
            lab_id=lab.lab_id,
            anchor_ticker=anchor.ticker,
            anchor_name=anchor.name,
            peer_ticker=peer.ticker,
            peer_name=peer.name,
            workspace=workspace,
            inputs=inputs,
            verification=verification,
            active_traps=traps,
            evaluation=det_eval,
            stress_questions_asked=stress_asked,
            learner_message=cleaned,
            carryover=carryover,
        )
        call_site = "tutor_deep"

    pdeps = LabPromptDeps(
        mode="phase1_hint" if session.phase == "investigate" else "phase2_defense",
        lab_id=lab.lab_id,
        anchor_ticker=anchor.ticker,
        anchor_name=anchor.name,
        peer_ticker=peer.ticker,
        peer_name=peer.name,
        workspace=workspace,
        phase1_inputs=inputs,
        phase1_verification=verification,
        learner_message=cleaned,
        active_traps=traps,
        deterministic_eval=det_eval,
        stress_questions_asked=0 if session.phase == "investigate" else stress_asked,
        carryover=carryover,
    )

    return PreparedLabTurn(
        user_id=user_id,
        lab=lab,
        anchor=anchor,
        peer=peer,
        session=session,
        workspace=workspace,
        inputs=inputs,
        verification=verification,
        learner_message=cleaned,
        call_site=call_site,
        user_prompt=prompt,
        prompt_deps=pdeps,
        active_traps=traps,
        deterministic_eval=det_eval,
        carryover=carryover,
    )


def _save_and_project(
    deps: LabRuntimeDeps,
    prepared: PreparedLabTurn,
    updated: LabSessionState,
    *,
    saved_brief: DecisionBrief | None = None,
) -> LabWorkspaceView:
    deps.repository.save_lab_session(updated)
    return project_lab_workspace_view(
        lab=prepared.lab,
        anchor=prepared.anchor,
        peer=prepared.peer,
        session=updated,
        saved_brief=saved_brief,
        carryover=prepared.carryover,
    )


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
    vs["turns"] = append_lab_turns(
        vs,
        phase=prepared.session.phase,
        learner_message=prepared.learner_message,
        tutor_paragraphs=sanitize_lab_paragraphs(reply.say),
        call_site=prepared.call_site,
        now=now,
    )

    if prepared.session.phase == "investigate":
        return _save_and_project(
            deps, prepared, prepared.session.model_copy(update={"visual_state": vs, "updated_at": now})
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
                user_id=prepared.user_id,
                concept_id=hit.concept_id,
                source_kind="lab_trap",
                source_id=hit.source_id,
                summary=hit.summary,
            )
            flagged_concepts.add(hit.concept_id)
        for trap in evaluation.triggered_error_traps:
            flagged_traps.add(trap.trap_id)
        vs["flagged_error_traps"] = sorted(flagged_traps)
        vs["flagged_concepts"] = sorted(flagged_concepts)
        vs["active_blockers"] = [b.model_dump(mode="json") for b in evaluation.blockers]
        updated = prepared.session.model_copy(
            update={"status": "revision_required", "visual_state": vs, "updated_at": now}
        )
        return _save_and_project(deps, prepared, updated)

    vs["active_blockers"] = []
    stress_asked = int(vs.get("stress_questions_asked") or 0)
    if stress_asked == 0:
        vs["stress_questions_asked"] = 1
        updated = prepared.session.model_copy(update={"status": "in_progress", "visual_state": vs, "updated_at": now})
        return _save_and_project(deps, prepared, updated)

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
    deps.repository.record_lab_completion(
        user_id=prepared.user_id, lab_id=prepared.lab.lab_id, brief_id=final_brief.brief_id
    )
    error_free_defense = not flagged_traps and not flagged_concepts and final_brief.revision_count == 0
    if error_free_defense:
        for cid in recall_concepts_for_lab(prepared.lab.lab_id):
            if cid in prepared.lab.allowed_concept_ids:
                mastery.record_active_recall(
                    user_id=prepared.user_id,
                    concept_id=cid,
                    source_id=f"{prepared.lab.lab_id}:{final_brief.brief_id}",
                    summary=f"Defended {prepared.anchor.ticker} filing decision in {prepared.lab.title}.",
                )
    vs["saved_brief_id"] = final_brief.brief_id
    completed = prepared.session.model_copy(
        update={
            "phase": "complete",
            "status": "completed",
            "visual_state": vs,
            "draft_brief": final_brief,
            "updated_at": now,
        }
    )
    return _save_and_project(deps, prepared, completed, saved_brief=final_brief)
