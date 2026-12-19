"""Single Pydantic AI Tutor Agent definition, typed TutorDeps, tools, and output validator (§5.1)."""

from __future__ import annotations

from collections.abc import Sequence
from pathlib import Path
from typing import Any

from pydantic_ai import Agent, ModelRetry, NativeOutput, RunContext
from pydantic_ai.messages import ModelMessage

from agent.formatting import normalize_snapshot_money, resolve_widget_unit_scale
from agent.ports import CallSite, LessonEvidenceKind, LessonMasteryTarget, ModelPort
from agent.prefetch import format_prefetched_sources_block, resolve_allowed_widgets_for_beat
from agent.tools import (
    FinanceOperation,
    RetrieveSourceResult,
    WidgetStateSummary,
    tool_compute_finance,
    tool_get_mastery,
    tool_mount_widget,
    tool_read_widget_state,
    tool_record_evidence,
    tool_retrieve_source,
)
from agent.tutor_types import TutorDeps, TutorTurnExecution
from agent.tutor_validation import assemble_tutor_turn, validate_tutor_reply
from agent.weave import format_tutor_context_block
from core.domain import BeatAnchor, ConceptId, Mastery, SessionId, SlugId, TrackId, TutorReply, WidgetMount
from widgets.registry import UnknownWidgetError, WidgetValidationError, describe_catalog_for_agent

__all__ = [
    "PROMPT_PATH",
    "PROMPT_VERSION",
    "TutorDeps",
    "TutorTurnExecution",
    "load_tutor_prompt",
    "run_tutor_turn",
    "tutor_agent",
]

PROMPT_VERSION = "tutor_v2"
PROMPT_PATH = Path(__file__).resolve().parent / "prompts" / f"{PROMPT_VERSION}.md"


def load_tutor_prompt() -> str:
    """Load the versioned tutor system prompt from disk (never hardcoded inline, §5.1)."""
    return PROMPT_PATH.read_text(encoding="utf-8").strip()


tutor_agent: Agent[TutorDeps, TutorReply] = Agent(
    model=None,
    name="diversified_tutor",
    deps_type=TutorDeps,
    output_type=NativeOutput(TutorReply, strict=True),
    retries=2,
)


@tutor_agent.instructions
def _build_tutor_instructions(ctx: RunContext[TutorDeps]) -> str:
    deps = ctx.deps
    visible_widgets = [m.widget for m in (deps.previous_step_mounts or deps.beat.widgets)] or (
        [deps.recommended_widget] if deps.recommended_widget else []
    )
    context_block = format_tutor_context_block(
        session=deps.session,
        beat=deps.beat,
        concept_graph=deps.concept_graph,
        active_concept_id=deps.active_concept_id,
        max_difficulty=deps.max_difficulty,
        callbacks=deps.callbacks,
        declared_ids=deps.declared_callback_ids,
        resurfaced_ids=deps.resurfaced_callback_ids,
        mastery=deps.mastery,
        active_remediation=deps.active_remediation,
        needs_reassembly=deps.needs_reassembly,
        reassembly_statement=deps.reassembly_statement,
        recent_widget_events=deps.recent_widget_events,
        active_check=deps.active_check,
        user_action=deps.user_action,
        user_message=deps.user_message,
        check_passed=deps.check_passed,
        check_grade_reason=deps.check_grade_reason,
        previous_check_had_choices=deps.previous_check_had_choices,
        viewport=deps.viewport,
        total_beats=deps.total_beats,
        visible_widgets=visible_widgets,
        widget_states=deps.widget_states,
        mounted_widgets=(*deps.beat.widgets, *deps.previous_step_mounts),
    )
    allowed_widgets = deps.prefetched.allowed_widgets if deps.prefetched is not None else None
    parts = [load_tutor_prompt(), describe_catalog_for_agent(allowed_widgets), context_block]
    if deps.prefetched is not None:
        parts.append(format_prefetched_sources_block(deps.prefetched))
    return "\n\n".join(parts)


@tutor_agent.tool
def retrieve_source(
    ctx: RunContext[TutorDeps],
    text: str,
    concepts: list[ConceptId] | None = None,
    session_ids: list[SessionId] | None = None,
    max_difficulty: int | None = None,
    k: int = 3,
    tracks: list[TrackId] | None = None,
) -> RetrieveSourceResult:
    """Retrieve Damodaran slides and lectures scoped to the active session by default, with fallback."""
    ceiling = min(max_difficulty, ctx.deps.max_difficulty) if max_difficulty else ctx.deps.max_difficulty
    explicit_concepts = list(concepts or [])
    default_sessions = (
        session_ids
        if session_ids is not None
        else ([] if ctx.deps.active_remediation is not None else [ctx.deps.session.session_id])
    )
    res = tool_retrieve_source(
        ctx.deps.retrieval,
        text=text,
        concepts=explicit_concepts,
        session_ids=default_sessions or None,
        max_difficulty=ceiling,
        k=k,
        tracks=tracks,
        closest_fallback_concept=ctx.deps.active_concept_id,
    )
    if not res.found and default_sessions:
        fallback_concepts = explicit_concepts or [ctx.deps.active_concept_id]
        fallback_tracks = tracks if explicit_concepts else (tracks or [ctx.deps.session.track_id])
        res = tool_retrieve_source(
            ctx.deps.retrieval,
            text=text,
            concepts=fallback_concepts,
            max_difficulty=ceiling,
            k=k,
            tracks=fallback_tracks,
            closest_fallback_concept=ctx.deps.active_concept_id,
        )
    for ref in res.source_refs:
        ctx.deps.retrieved_sources[ref.chunk_id] = ref
    return res


@tutor_agent.tool
def mount_widget(
    ctx: RunContext[TutorDeps],
    widget: str,
    overrides: dict[str, Any] | None = None,
    anchor: BeatAnchor = "after_text",
    interactive: bool = True,
    report_events: bool = True,
) -> WidgetMount:
    """Build a validated widget with real data. Omit overrides to use the curated data as-is."""
    allowed = (
        list(ctx.deps.prefetched.allowed_widgets)
        if ctx.deps.prefetched is not None and ctx.deps.prefetched.allowed_widgets
        else resolve_allowed_widgets_for_beat(ctx.deps.beat, ctx.deps.recommended_widget)
    )
    if allowed and widget not in allowed:
        raise ModelRetry(f"Widget {widget!r} is not allowed on this step. Allowed widgets: {allowed}.")
    try:
        mounted = tool_mount_widget(
            widget,
            overrides=overrides,
            anchor=anchor,
            interactive=interactive,
            report_events=report_events,
        )
        ctx.deps.tool_mounted_widgets.append(mounted)
        return mounted
    except (UnknownWidgetError, WidgetValidationError) as exc:
        raise ModelRetry(f"{exc}. Use a registered widget name and omit overrides to use its real data.") from exc


@tutor_agent.tool
def read_widget_state(
    ctx: RunContext[TutorDeps],
    widget: str | None = None,
) -> WidgetStateSummary:
    """Inspect current saved widget control values and recent learner widget events (§6.5)."""
    return tool_read_widget_state(
        ctx.deps.widget_states,
        ctx.deps.recent_widget_events,
        widget=widget,
        mounts=(*ctx.deps.beat.widgets, *ctx.deps.previous_step_mounts),
    )


@tutor_agent.tool
def get_mastery(
    ctx: RunContext[TutorDeps],
    concept_ids: list[ConceptId] | None = None,
) -> dict[ConceptId, Mastery]:
    """Read current mastery states for the learner through MasteryStorePort."""
    return tool_get_mastery(
        ctx.deps.mastery_store,
        user_id=ctx.deps.user_id,
        concept_ids=concept_ids,
    )


@tutor_agent.tool
def record_evidence(
    ctx: RunContext[TutorDeps],
    concept_id: ConceptId,
    kind: LessonEvidenceKind,
    target_level: LessonMasteryTarget,
    source_id: str,
    summary: str,
    widget_event_id: SlugId | None = None,
) -> Mastery:
    """Record auditable lesson mastery evidence (introduced or working max; never solid, §9.1)."""
    return tool_record_evidence(
        ctx.deps.mastery_store,
        user_id=ctx.deps.user_id,
        concept_id=concept_id,
        kind=kind,
        target_level=target_level,
        source_id=source_id,
        summary=summary,
        widget_event_id=widget_event_id,
    )


@tutor_agent.tool
def compute_finance(
    ctx: RunContext[TutorDeps],
    operation: FinanceOperation,
    params: dict[str, Any],
) -> dict[str, Any]:
    """Compute exact finance math via core/finance/ so the model never performs arithmetic (§7.5)."""
    raw = tool_compute_finance(operation, params)
    mounts = (*ctx.deps.beat.widgets, *ctx.deps.previous_step_mounts)
    unit_scale = raw.get("unit_scale")
    if not isinstance(unit_scale, str) or not unit_scale.strip():
        if operation == "cash_flow_waterfall":
            unit_scale = resolve_widget_unit_scale(
                "CashFlowWaterfall",
                payload=params,
                widget_state=ctx.deps.widget_states.get("CashFlowWaterfall"),
                mounts=mounts,
            )
        elif operation in ("fcff_valuation", "fcff_tornado"):
            unit_scale = resolve_widget_unit_scale(
                "ValuationModel",
                payload=params,
                widget_state=ctx.deps.widget_states.get("ValuationModel"),
                mounts=mounts,
            )
        else:
            unit_scale = "dollars"
    enriched = {**raw, "unit_scale": unit_scale} if "unit_scale" not in raw else raw
    return {**enriched, "formatted": normalize_snapshot_money(enriched, default_unit_scale=unit_scale)}


@tutor_agent.output_validator
def _validate_tutor_turn(ctx: RunContext[TutorDeps], output: TutorReply) -> TutorReply:
    """Enforce server-side reassembly, callback weaving, pacing, and inline plain-language scrubbing."""
    if ctx.partial_output:
        return output
    return validate_tutor_reply(ctx.deps, output, final_attempt=ctx.last_attempt)


def run_tutor_turn(
    *,
    deps: TutorDeps,
    user_prompt: str,
    model_port: ModelPort,
    message_history: Sequence[ModelMessage] | None = None,
) -> TutorTurnExecution:
    """Run one stateless tutor turn via ModelPort and return assembled TutorTurn + ModelCallRecord."""
    call_site: CallSite = "tutor_deep" if deps.use_deep_tutor else "tutor"
    result = model_port.run_structured(
        agent=tutor_agent,
        user_prompt=user_prompt,
        deps=deps,
        call_site=call_site,
        prompt_version=PROMPT_VERSION,
        session_id=deps.session.session_id,
        message_history=message_history,
    )
    return TutorTurnExecution(
        turn=assemble_tutor_turn(deps, result.output),
        reply=result.output,
        call_record=result.call_record,
        retry_count=result.retry_count,
    )
