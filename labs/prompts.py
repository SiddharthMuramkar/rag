"""Static system prompt loader, strict Pydantic AI agents, and volatile prompt builders for Real-World Labs."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic_ai import Agent, NativeOutput

from core.domain import Chunk, LabId, Paragraph, TickerSymbol
from labs.library_models import FilingTrapSpec
from labs.models import LabPhase1Inputs, LabPhase1Verification, LabWorkspaceData
from labs.phase2 import Phase2Evaluation

LAB_PROMPT_VERSION = "lab_tutor_v1"
_PROMPT_PATH = Path(__file__).resolve().parent / "prompts" / f"{LAB_PROMPT_VERSION}.md"

LabPromptMode = Literal["phase1_hint", "phase2_defense"]


class LabHintReply(BaseModel):
    """Strict structured output for optional Phase 1 Socratic hints (routed to call_site='tutor')."""

    model_config = ConfigDict(extra="forbid")

    say: list[Paragraph] = Field(min_length=1, max_length=3)


class LabDefenseReply(BaseModel):
    """Strict structured output for Phase 2 defense turns (routed to call_site='tutor_deep')."""

    model_config = ConfigDict(extra="forbid")

    say: list[Paragraph] = Field(min_length=1, max_length=3)
    concept_error_trap_ids: list[str] = Field(default_factory=list)
    asks_stress_question: bool = False
    verdict_accepted: bool = False


@dataclass(frozen=True)
class LabPromptDeps:
    """Runtime context passed into Lab agents (used by deterministic offline adapter and prompt trace)."""

    mode: LabPromptMode
    lab_id: LabId
    anchor_ticker: TickerSymbol
    anchor_name: str
    peer_ticker: TickerSymbol
    peer_name: str
    workspace: LabWorkspaceData
    phase1_inputs: LabPhase1Inputs
    phase1_verification: LabPhase1Verification
    learner_message: str
    active_traps: tuple[FilingTrapSpec, ...] = ()
    deterministic_eval: Phase2Evaluation | None = None
    stress_questions_asked: int = 0


@lru_cache(maxsize=2)
def load_lab_system_prompt() -> str:
    """Load the static, prompt-cacheable Real-World Lab system prefix."""
    return _PROMPT_PATH.read_text(encoding="utf-8").strip()


@lru_cache(maxsize=2)
def build_lab_hint_agent() -> Agent[LabPromptDeps, LabHintReply]:
    """Create the strict NativeOutput agent for Phase 1 Socratic hints."""
    return Agent(
        deps_type=LabPromptDeps,
        output_type=NativeOutput(LabHintReply, strict=True),
        instructions=load_lab_system_prompt(),
        retries=2,
    )


@lru_cache(maxsize=2)
def build_lab_defense_agent() -> Agent[LabPromptDeps, LabDefenseReply]:
    """Create the strict NativeOutput agent for Phase 2 Defend Your Call."""
    return Agent(
        deps_type=LabPromptDeps,
        output_type=NativeOutput(LabDefenseReply, strict=True),
        instructions=load_lab_system_prompt(),
        retries=2,
    )


def _format_metrics_block(
    *,
    anchor_ticker: TickerSymbol,
    peer_ticker: TickerSymbol,
    workspace: LabWorkspaceData,
) -> str:
    lines = [
        f"- {m.label} ({m.path}): {anchor_ticker} = {m.formatted_value} | {peer_ticker} = {m.peer_formatted_value or 'N/A'}"
        for m in workspace.computed_metrics
    ]
    return "\n".join(lines)


def build_phase1_hint_prompt(
    *,
    anchor_ticker: TickerSymbol,
    anchor_name: str,
    peer_ticker: TickerSymbol,
    peer_name: str,
    workspace: LabWorkspaceData,
    inputs: LabPhase1Inputs,
    verification: LabPhase1Verification,
    guide_chunks: Sequence[Chunk],
    learner_message: str,
) -> str:
    """Build volatile Phase 1 hint prompt (strictly ZERO Trap Cards)."""
    pending = [c.label for c in verification.mismatches]
    guide_block = (
        "\n".join(f"- {chunk.text[:280]}" for chunk in guide_chunks[:3])
        if guide_chunks
        else "- Stay anchored to Lessons 1.00-1.04a: accrual profit vs. cash, working capital, OCF - CapEx = FCF, payouts vs. FCF, cash + restricted cash."
    )
    return "\n".join(
        [
            "MODE: PHASE 1 SOCRATIC HINT (Investigate & Commit)",
            f"Anchor Company: {anchor_name} ({anchor_ticker}) | Contrast Peer: {peer_name} ({peer_ticker})",
            f"Current Step: {inputs.step} of 4",
            f"Tagged Lines: {', '.join(inputs.tagged_line_ids) or 'none yet'}",
            f"Open Checks: {', '.join(pending) or 'all verified'}",
            "",
            "Verified Filing Metrics:",
            _format_metrics_block(anchor_ticker=anchor_ticker, peer_ticker=peer_ticker, workspace=workspace),
            "",
            "Syllabus Lab Guide Notes (1_00-1_04a):",
            guide_block,
            "",
            f"Learner question: {learner_message.strip()}",
            "Respond with 1-2 concise Socratic paragraphs without giving away the answer or giving buy/sell advice.",
        ]
    )


def build_phase2_defense_prompt(
    *,
    anchor_ticker: TickerSymbol,
    anchor_name: str,
    peer_ticker: TickerSymbol,
    peer_name: str,
    workspace: LabWorkspaceData,
    inputs: LabPhase1Inputs,
    verification: LabPhase1Verification,
    active_traps: Sequence[FilingTrapSpec],
    evaluation: Phase2Evaluation,
    stress_questions_asked: int,
    learner_message: str,
) -> str:
    """Build volatile Phase 2 defense prompt injecting server-only active-pair Trap Cards."""
    mismatch_lines = (
        "\n".join(f"- [MISMATCH] {m.check_id} ({m.concept_id}): {m.expected_hint}" for m in verification.mismatches)
        if verification.mismatches
        else "- None (all Phase 1 deterministic checks passed)."
    )
    trap_lines = "\n".join(
        "\n".join(
            [
                f"- Trap ID: {trap.trap_id} ({trap.title}) | Concept: {trap.concept_id} | Lesson: {trap.remediation_session_id}",
                f"  Verified Truth: {trap.deterministic_truth}",
                f"  [ERR] Trigger: {trap.concept_error_trigger}",
                f"  [ERR] Prompt: {trap.concept_error_prompt}",
                f"  [OP] Trigger: {trap.opinion_stress_trigger}",
                f"  [OP] Stress Question: {trap.opinion_stress_prompt}",
            ]
        )
        for trap in active_traps
    )
    det_flag_ids = [t.trap_id for t in evaluation.triggered_error_traps]
    return "\n".join(
        [
            "MODE: PHASE 2 DEFEND YOUR CALL (server-only Trap Card envelope)",
            f"Anchor Company: {anchor_name} ({anchor_ticker}) | Contrast Peer: {peer_name} ({peer_ticker})",
            f"Committed Verdict: {inputs.primary_call}",
            f"Pinned Evidence Pills: {', '.join(inputs.selected_evidence_paths)}",
            f"Stated Falsifier: {inputs.falsifier.strip()}",
            f"Stress Questions Already Asked: {stress_questions_asked} (strict cap: <= 1)",
            "",
            "Verified Filing Metrics:",
            _format_metrics_block(anchor_ticker=anchor_ticker, peer_ticker=peer_ticker, workspace=workspace),
            "",
            "Deterministic Phase 1 Check Status:",
            mismatch_lines,
            f"Pre-detected [ERR] Trap IDs: {', '.join(det_flag_ids) or 'none'}",
            "",
            "Server-Only Active Pair Trap Cards (never quote trap IDs or internal labels to the learner):",
            trap_lines,
            "",
            f"Learner defense turn: {learner_message.strip()}",
        ]
    )
