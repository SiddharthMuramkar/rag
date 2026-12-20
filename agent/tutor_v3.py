"""Patient Tutor v3 agent: static-prefix prompt caching + 5 strict=True tools for v2_ladder (#95)."""

from __future__ import annotations

from collections.abc import Sequence
from pathlib import Path
from typing import Any

from pydantic_ai import Agent, ModelRetry, NativeOutput, RunContext
from pydantic_ai.messages import ModelMessage

from agent.finance_tool import ComputeFinanceRequest, FinanceComputeResult, tool_compute_finance_strict
from agent.ladder_state import get_rung
from agent.ports import CallSite, ModelPort
from agent.prefetch import format_v3_prefetched_excerpts
from agent.tools import RetrieveSourceResult, tool_retrieve_source
from agent.tutor_types import TutorDeps, TutorTurnExecution, summarize_visual_context_lines
from agent.tutor_validation import assemble_tutor_turn, validate_tutor_reply
from agent.visual_tools import (
    ComposeVisualRequest,
    PatchVisualRequest,
    RetrieveSourceRequest,
    ShowSceneRequest,
    VisualPatchResult,
    VisualToolResult,
    resolve_step_opening_visual,
    tool_compose_visual,
    tool_patch_visual,
    tool_show_scene,
)
from core.domain import TutorReply
from visuals import VisualValidationError

__all__ = [
    "PROMPT_V3_PATH",
    "PROMPT_V3_VERSION",
    "build_pre_prose_visual_payload",
    "build_v3_static_instructions",
    "build_v3_user_turn_prompt",
    "load_tutor_v3_prompt",
    "run_tutor_v3_turn",
    "tutor_v3_agent",
]

PROMPT_V3_VERSION = "tutor_v3"
PROMPT_V3_PATH = Path(__file__).resolve().parent / "prompts" / f"{PROMPT_V3_VERSION}.md"

_STATIC_TOOL_AND_VISUAL_CONTRACT = """## Static Tool & Visual Contract (5 Strict Tools — 0-Tool Default)
**Default to 0 tool calls.** On `start`, `continue`, and routine lesson replies, the active step visual (`Active Visual Inputs` + `Active Visual Computed`) and current-lesson excerpts (`<volatile_rag_excerpts>`) are ALREADY preloaded before your turn runs. Answer directly as `TutorReply` JSON without calling any tool unless one of the rare explicit conditions below applies. Never chain multiple tools; at most 1 round-trip when truly needed.
1. `show_scene`: RARE — call ONLY if the learner explicitly asks to switch company, macro, or scene parameters. NEVER call on `start`/`continue` or routine turns.
2. `compose_visual`: RARE — call ONLY if the learner explicitly requests a custom visual not covered by the active visual. NEVER call on routine turns.
3. `patch_visual`: RARE — call ONLY if the learner explicitly asks to update a visual input or add an annotation. NEVER call on routine turns or to add unsolicited tutor notes.
4. `compute_finance`: Call ONLY when you need an exact calculation whose scalar result is NOT already in `Active Visual Computed`. Zero LLM arithmetic.
5. `retrieve_source`: RARE — call ONLY with `preview_only=True` when the learner asks about a future-Class topic outside the current Lesson (e.g., WACC in Class 1). NEVER call for current-lesson questions (excerpts are already in `<volatile_rag_excerpts>`)."""


def load_tutor_v3_prompt() -> str:
    """Load the versioned Tutor v3 system prompt from disk (never hardcoded inline)."""
    return PROMPT_V3_PATH.read_text(encoding="utf-8").strip()


def build_v3_static_instructions(deps: TutorDeps) -> str:
    """Assemble the 100% static per-Lesson system prefix for prompt caching (ZERO volatile turn state)."""
    lines: list[str] = [
        f"## Active Lesson Syllabus Card ({deps.session.session_id})",
        f"Session: {deps.session.title} | Tested: {'yes' if deps.session.has_test else 'no'}",
    ]
    lesson = deps.lesson
    if lesson is not None:
        lines.append(f"Lesson ID: {lesson.lesson_id}")
        if lesson.rungs:
            lines.append("Abstraction Ladder Rungs:")
            for rung in lesson.rungs:
                c_names = ", ".join(deps.concept_graph.get(cid).name for cid in rung.concept_ids)
                macro_label = rung.starter_macro or "none"
                lines.append(
                    f"- Rung {rung.rung} — {rung.title} (concepts: {c_names}; starter_macro: {macro_label}): "
                    f"{rung.guiding_question} | Summary: {rung.summary}"
                )
        if lesson.learning_goals:
            lines.append("Background Learning Goals (observe silently; never block Learner navigation):")
            for goal in lesson.learning_goals:
                lines.append(f"- {goal.goal_id}: {goal.statement} | Evidence: {goal.evidence_hint}")
        lines.append(f"Optional Practice Questions Available: {len(lesson.optional_practice)}")
    return "\n\n".join([load_tutor_v3_prompt(), _STATIC_TOOL_AND_VISUAL_CONTRACT, "\n".join(lines)])


def build_v3_user_turn_prompt(deps: TutorDeps, *, memory_envelope_block: str = "") -> str:
    """Place ALL volatile per-turn context strictly in the trailing user message to preserve static prefix cache."""
    placement = "in the Visual panel beside the chat" if deps.viewport == "split" else "under the Visual tab"
    goals_txt = ", ".join(f"{gid}={st}" for gid, st in deps.goal_evidence.items()) or "none"
    rung_spec = get_rung(deps.lesson, deps.active_rung) if deps.lesson is not None else None
    rung_label = f"{deps.active_rung} ({rung_spec.title})" if rung_spec is not None else str(deps.active_rung)
    state_lines = [
        "<volatile_turn_state>",
        f"Active Rung: {rung_label} | Phase: {deps.ladder_phase} | Action: {deps.user_action}",
        f"Active Concept: {deps.concept_graph.get(deps.active_concept_id).name} ({deps.active_concept_id})",
        f"Visual Placement: {placement}",
        *summarize_visual_context_lines(
            active_snapshot=deps.active_visual_snapshot,
            visual_state=deps.visual_state,
            visual_context=deps.visual_context,
        ),
        f"Learning Goal Evidence: {goals_txt}",
    ]
    if deps.review_handoff:
        state_lines.append(
            "Review with Tutor Focus: Reteach the active concept with a fresh everyday example; never reveal test answers."
        )
    if deps.ladder_command:
        state_lines.append(f"Learner Command: {deps.ladder_command}")
    if deps.recent_widget_events:
        ev = deps.recent_widget_events[0]
        state_lines.append(f"Recent Interaction: {ev.widget}.{ev.control} changed {ev.old_value!r} -> {ev.new_value!r}")
    if deps.active_remediation is not None:
        state_lines.append(
            f"Active Remediation Target: {deps.concept_graph.get(deps.active_remediation.target_concept_id).name}"
        )
    if deps.needs_reassembly and deps.reassembly_statement:
        state_lines.append(f"MANDATORY REASSEMBLY: {deps.reassembly_statement}")
    if deps.active_practice is not None:
        state_lines.append(f"Optional Practice Prompt: {deps.active_practice.prompt}")
    if deps.check_passed is not None:
        outcome = "correct" if deps.check_passed else "incorrect"
        reason = f" ({deps.check_grade_reason})" if deps.check_grade_reason else ""
        state_lines.append(f"Latest Check Outcome: {outcome}{reason}")
    state_lines.append("</volatile_turn_state>")

    blocks = ["\n".join(state_lines)]
    if deps.prefetched is not None:
        blocks.append(format_v3_prefetched_excerpts(deps.prefetched, max_chars=450))
    if memory_envelope_block.strip():
        blocks.append(memory_envelope_block.strip())
    msg = deps.user_message.strip() or f"[action={deps.user_action}]"
    blocks.append(f"<learner_message>\n{msg}\n</learner_message>")
    return "\n\n".join(blocks)


def _visual_payload(res: VisualToolResult) -> dict[str, Any]:
    return {
        "surface_id": res.surface_id,
        "macro": res.macro,
        "snapshot": res.snapshot.model_dump(mode="json", by_alias=True),
        "envelopes": [env.model_dump(mode="json", by_alias=True) for env in res.envelopes],
    }


def build_pre_prose_visual_payload(deps: TutorDeps) -> dict[str, Any] | None:
    """Resolve and cache the deterministic step-opening A2UI Visual idempotently before Tutor prose runs."""
    if deps.pre_prose_visual_payload is not None:
        return deps.pre_prose_visual_payload
    if deps.pedagogy_version != "v2_ladder" or deps.lesson is None or not deps.lesson.rungs:
        return None
    should_open = deps.user_action in ("start", "continue", "jump_beat") or deps.active_visual_snapshot is None
    if not should_open:
        return None
    rung = get_rung(deps.lesson, deps.active_rung)
    res = resolve_step_opening_visual(deps.session.session_id, deps.active_rung, starter_macro=rung.starter_macro)
    if res is None:
        return None
    deps.active_visual_snapshot = res.snapshot
    deps.pre_prose_visual_payload = _visual_payload(res)
    return deps.pre_prose_visual_payload


tutor_v3_agent: Agent[TutorDeps, TutorReply] = Agent(
    model=None,
    name="diversified_tutor_v3",
    deps_type=TutorDeps,
    output_type=NativeOutput(TutorReply, strict=True),
    retries=2,
)


@tutor_v3_agent.instructions
def _build_v3_instructions(ctx: RunContext[TutorDeps]) -> str:
    return build_v3_static_instructions(ctx.deps)


@tutor_v3_agent.tool(strict=True)
def show_scene(ctx: RunContext[TutorDeps], request: ShowSceneRequest) -> VisualToolResult:
    """RARE — call ONLY when the learner explicitly asks to switch company, scene, or visual parameters. NEVER call on start/continue or routine replies (the step visual is already open)."""
    try:
        res = tool_show_scene(request)
    except VisualValidationError as exc:
        raise ModelRetry(f"Invalid show_scene parameters: {exc}") from exc
    ctx.deps.active_visual_snapshot = res.snapshot
    ctx.deps.emitted_visual_results.append(_visual_payload(res))
    return res


@tutor_v3_agent.tool(strict=True)
def compose_visual(ctx: RunContext[TutorDeps], request: ComposeVisualRequest) -> VisualToolResult:
    """RARE — call ONLY when the learner explicitly requests a custom visual not covered by the active visual. NEVER call on routine turns."""
    try:
        res = tool_compose_visual(request)
    except VisualValidationError as exc:
        raise ModelRetry(f"Visual composition failed Lesson validation: {exc}") from exc
    ctx.deps.active_visual_snapshot = res.snapshot
    ctx.deps.emitted_visual_results.append(_visual_payload(res))
    return res


@tutor_v3_agent.tool(strict=True)
def patch_visual(ctx: RunContext[TutorDeps], request: PatchVisualRequest) -> VisualPatchResult:
    """RARE — call ONLY when the learner explicitly asks to update an input or annotate the visual. NEVER call on routine turns or to add routine tutor notes."""
    try:
        res = tool_patch_visual(request, active_snapshot=ctx.deps.active_visual_snapshot)
    except VisualValidationError as exc:
        raise ModelRetry(f"Invalid patch_visual payload: {exc}") from exc
    if res.snapshot is not None:
        ctx.deps.active_visual_snapshot = res.snapshot
    ctx.deps.emitted_visual_results.append(
        {
            "surface_id": res.surface_id,
            "envelopes": [e.model_dump(mode="json", by_alias=True) for e in res.envelopes],
            "snapshot": res.snapshot.model_dump(mode="json", by_alias=True) if res.snapshot else None,
        }
    )
    return res


@tutor_v3_agent.tool(strict=True)
def compute_finance(ctx: RunContext[TutorDeps], request: ComputeFinanceRequest) -> FinanceComputeResult:
    """Call ONLY when you need a calculation whose result is NOT already in Active Visual Computed."""
    del ctx
    return tool_compute_finance_strict(request)


@tutor_v3_agent.tool(strict=True)
def retrieve_source(ctx: RunContext[TutorDeps], request: RetrieveSourceRequest) -> RetrieveSourceResult:
    """RARE — call ONLY with preview_only=True when the learner asks about a future-Class topic outside the current lesson (e.g. WACC in Class 1). Current-lesson excerpts are ALREADY preloaded in <volatile_rag_excerpts>; NEVER call for current-lesson questions."""
    deps = ctx.deps
    return_point = f"{deps.session.title} · Step {deps.active_rung}"
    ceiling = (
        None
        if request.preview_only
        else (min(request.max_difficulty, deps.max_difficulty) if request.max_difficulty else deps.max_difficulty)
    )
    sessions, tracks = request.session_ids, request.tracks
    if not sessions and not request.concepts and not tracks:
        tracks = sorted({c.track_id for c in deps.concept_graph.all_concepts()}) if request.preview_only else None
        sessions = None if request.preview_only else [deps.session.session_id]
    res = tool_retrieve_source(
        deps.retrieval,
        text=request.text,
        concepts=request.concepts,
        session_ids=sessions,
        tracks=tracks,
        max_difficulty=ceiling,
        k=request.k,
        closest_fallback_concept=deps.active_concept_id,
        preview_only=request.preview_only,
        exclude_lab_guide=not request.preview_only,
        return_point=return_point if request.preview_only else None,
    )
    for ref in res.source_refs:
        deps.retrieved_sources[ref.chunk_id] = ref
    return res


@tutor_v3_agent.output_validator
def _validate_v3_output(ctx: RunContext[TutorDeps], output: TutorReply) -> TutorReply:
    if ctx.partial_output:
        return output
    return validate_tutor_reply(ctx.deps, output, final_attempt=ctx.last_attempt)


def run_tutor_v3_turn(
    *,
    deps: TutorDeps,
    user_prompt: str,
    model_port: ModelPort,
    message_history: Sequence[ModelMessage] | None = None,
) -> TutorTurnExecution:
    """Execute one stateless Patient Tutor v3 turn with UsageLimits(request_limit=4) via ModelPort."""
    build_pre_prose_visual_payload(deps)
    call_site: CallSite = "tutor_deep" if deps.use_deep_tutor else "tutor"
    result = model_port.run_structured(
        agent=tutor_v3_agent,
        user_prompt=user_prompt,
        deps=deps,
        call_site=call_site,
        prompt_version=PROMPT_V3_VERSION,
        session_id=deps.session.session_id,
        message_history=message_history,
    )
    return TutorTurnExecution(
        turn=assemble_tutor_turn(deps, result.output),
        reply=result.output,
        call_record=result.call_record,
        retry_count=result.retry_count,
    )
