"""Adaptive DAG frontier decomposition, widget selection, and mandatory reassembly (§5.2)."""

from __future__ import annotations

from collections.abc import Mapping
from datetime import UTC, datetime
from uuid import uuid4

from pydantic import BaseModel, ConfigDict

from agent.checks import evaluate_choice_answer, find_expected_choice, is_confusion_signal
from core.dag import MASTERY_RANK, ConceptGraph
from core.domain import (
    BeatId,
    CheckQuestion,
    ConceptId,
    Mastery,
    RemediationPath,
    RemediationStep,
    SessionId,
    UserId,
)
from widgets.registry import list_widget_specs

__all__ = [
    "DecompositionDecision",
    "advance_decomposition",
    "build_decomposition_check",
    "build_reassembly_statement",
    "evaluate_choice_answer",
    "find_expected_choice",
    "is_confusion_signal",
    "select_widget_for_concept",
]


class DecompositionDecision(BaseModel):
    """Output of one adaptive decomposition step guiding the tutor from frontier up to reassembly."""

    model_config = ConfigDict(extra="forbid")

    path: RemediationPath
    active_step_index: int
    active_concept_id: ConceptId
    recommended_widget: str | None
    needs_reassembly: bool
    reassembly_completed: bool
    reassembly_statement: str
    check_question: CheckQuestion | None = None


def select_widget_for_concept(graph: ConceptGraph, concept_id: ConceptId) -> str | None:
    """Discover the best registered widget for a concept purely from widgets.registry (§6.2)."""
    specs = list_widget_specs()
    for spec in specs:
        if concept_id in spec.concept_ids:
            return spec.name
    concept = graph.get(concept_id)
    neighbors = graph.direct_prerequisites(concept_id) + graph.dependents_of(concept_id)
    for neighbor in neighbors:
        for spec in specs:
            if neighbor in spec.concept_ids:
                return spec.name
    for spec in specs:
        for cid in spec.concept_ids:
            if cid in graph and graph.get(cid).track_id == concept.track_id:
                return spec.name
    return None


def build_reassembly_statement(graph: ConceptGraph, path: RemediationPath) -> str:
    """Construct the mandatory explicit reassembly statement stitching frontier -> ... -> target (§5.2)."""
    if len(path.steps) == 1:
        concept = graph.get(path.target_concept_id)
        return (
            f"Putting it back together: {concept.name} simply means {concept.plain_definition} "
            "Now you can hold that single idea as we return to the lesson."
        )

    edge_reasons = {(edge.prerequisite_id, edge.dependent_id): edge.reason for edge in graph.all_edges()}
    chain_ids = [step.concept_id for step in path.steps]
    clauses: list[str] = []
    for idx in range(len(chain_ids) - 1):
        src, dst = chain_ids[idx], chain_ids[idx + 1]
        src_name, dst_name = graph.get(src).name, graph.get(dst).name
        reason = edge_reasons.get((src, dst))
        if reason:
            clauses.append(f"{src_name} feeds into {dst_name} ({reason.rstrip('.')})")
        else:
            clauses.append(f"{src_name} builds up to {dst_name}")
    target_name = graph.get(path.target_concept_id).name
    frontier_name = graph.get(path.frontier_concept_id).name
    return (
        f"Putting it back together, from {frontier_name} all the way back to {target_name}: "
        f"{'; '.join(clauses)}. Put those pieces together and you have {target_name}."
    )


def build_decomposition_check(graph: ConceptGraph, concept_id: ConceptId) -> CheckQuestion:
    """Generate a single-idea comprehension probe for one prerequisite step inside remediation (T1)."""
    concept = graph.get(concept_id)
    correct = concept.plain_definition.strip()
    distractors = [
        item.strip() for item in concept.misconceptions if item.strip() and item.strip().lower() != correct.lower()
    ]
    fallbacks = [
        f"{concept.name} only tracks cash moving in or out of a bank account on the exact day it happens.",
        f"{concept.name} stays fixed at the same number across every company and time period.",
    ]
    for fb in fallbacks:
        if len(distractors) >= 2:
            break
        if fb.lower() != correct.lower() and fb not in distractors:
            distractors.append(fb)
    return CheckQuestion(
        prompt=f"Quick check before we build back up — which statement best describes {concept.name}?",
        concept_id=concept_id,
        expected_idea=correct,
        choices=[correct, distractors[0], distractors[1]],
        correct_choice=correct,
    )


def advance_decomposition(
    *,
    graph: ConceptGraph,
    user_id: UserId,
    session_id: SessionId,
    target_concept_id: ConceptId,
    mastery: Mapping[str, Mastery],
    active_path: RemediationPath | None,
    step_demonstrated: bool,
    beat_id: BeatId | None = None,
) -> DecompositionDecision:
    """Start or advance an unbounded DAG frontier-to-target RemediationPath (§5.2)."""
    if active_path is None:
        chain = graph.find_frontier(target_concept_id, mastery)
        if len(chain) == 1:
            direct = graph.direct_prerequisites(target_concept_id)
            if direct:
                weakest = min(
                    direct,
                    key=lambda cid: (
                        MASTERY_RANK[mastery[cid].level] if cid in mastery else 0,
                        mastery[cid].confidence if cid in mastery else 0.0,
                    ),
                )
                chain = [weakest, target_concept_id]
        steps = [
            RemediationStep(
                concept_id=cid,
                beat_id=beat_id,
                widget_used=select_widget_for_concept(graph, cid),
                demonstrated=False,
            )
            for cid in chain
        ]
        path = RemediationPath(
            path_id=f"rem.{uuid4().hex[:12]}",
            user_id=user_id,
            session_id=session_id,
            target_concept_id=target_concept_id,
            frontier_concept_id=chain[0],
            steps=steps,
            reassembled=False,
            created_at=datetime.now(UTC),
        )
        active_cid = path.steps[0].concept_id
        return DecompositionDecision(
            path=path,
            active_step_index=0,
            active_concept_id=active_cid,
            recommended_widget=path.steps[0].widget_used,
            needs_reassembly=len(path.steps) == 1,
            reassembly_completed=False,
            reassembly_statement=build_reassembly_statement(graph, path),
            check_question=build_decomposition_check(graph, active_cid),
        )

    updated_steps = [step.model_copy() for step in active_path.steps]
    pending = [idx for idx, step in enumerate(updated_steps) if not step.demonstrated]
    active_idx = pending[0] if pending else len(updated_steps) - 1

    if step_demonstrated and pending:
        updated_steps[active_idx] = updated_steps[active_idx].model_copy(update={"demonstrated": True})
        pending = [idx for idx, step in enumerate(updated_steps) if not step.demonstrated]

    if not pending:
        completed = active_path.model_copy(update={"steps": updated_steps, "reassembled": True})
        return DecompositionDecision(
            path=completed,
            active_step_index=len(updated_steps) - 1,
            active_concept_id=completed.target_concept_id,
            recommended_widget=updated_steps[-1].widget_used,
            needs_reassembly=True,
            reassembly_completed=True,
            reassembly_statement=build_reassembly_statement(graph, completed),
            check_question=None,
        )

    next_idx = pending[0]
    next_path = active_path.model_copy(update={"steps": updated_steps, "reassembled": False})
    active_cid = updated_steps[next_idx].concept_id
    return DecompositionDecision(
        path=next_path,
        active_step_index=next_idx,
        active_concept_id=active_cid,
        recommended_widget=updated_steps[next_idx].widget_used,
        needs_reassembly=(next_idx == len(updated_steps) - 1),
        reassembly_completed=False,
        reassembly_statement=build_reassembly_statement(graph, next_path),
        check_question=build_decomposition_check(graph, active_cid),
    )
