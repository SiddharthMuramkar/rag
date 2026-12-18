"""Single Pydantic AI Tutor Agent definition, typed TutorDeps, tools, and output validator (§5.1)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from pydantic import BaseModel, ConfigDict, Field
from pydantic_ai import Agent, ModelRetry, RunContext

from agent.ports import (
    LessonEvidenceKind,
    LessonMasteryTarget,
    MasteryStorePort,
    ModelPort,
)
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
from agent.tutor_validation import validate_tutor_turn
from agent.weave import format_tutor_context_block
from core.dag import ConceptGraph
from core.domain import (
    Beat,
    BeatAnchor,
    CheckQuestion,
    Concept,
    ConceptId,
    Mastery,
    ModelCallRecord,
    RemediationPath,
    Session,
    SessionId,
    SlugId,
    TrackId,
    TutorTurn,
    UserId,
    WidgetEvent,
    WidgetMount,
)
from retrieval.ports import RetrievalPort
from widgets.registry import (
    UnknownWidgetError,
    WidgetValidationError,
    describe_catalog_for_agent,
)

PROMPT_VERSION = "tutor_v1"
PROMPT_PATH = Path(__file__).resolve().parent / "prompts" / f"{PROMPT_VERSION}.md"


def load_tutor_prompt() -> str:
    """Load the versioned tutor system prompt from disk (never hardcoded inline, §5.1)."""
    return PROMPT_PATH.read_text(encoding="utf-8").strip()


class TutorDeps(BaseModel):
    """Explicit stateless dependency bundle passed into every tutor turn (§5.1)."""

    model_config = ConfigDict(arbitrary_types_allowed=True)

    user_id: UserId
    session: Session
    beat: Beat
    mastery: dict[ConceptId, Mastery] = Field(default_factory=dict)
    retrieval: RetrievalPort
    callbacks: list[Concept] = Field(default_factory=list)
    declared_callback_ids: list[ConceptId] = Field(default_factory=list)
    resurfaced_callback_ids: list[ConceptId] = Field(default_factory=list)
    concept_graph: ConceptGraph
    mastery_store: MasteryStorePort
    recent_widget_events: list[WidgetEvent] = Field(default_factory=list)
    widget_states: dict[str, dict[str, Any]] = Field(default_factory=dict)
    active_remediation: RemediationPath | None = None
    active_concept_id: ConceptId
    user_action: str = "start"
    user_message: str = ""
    check_passed: bool | None = None
    demonstrated_concept_id: ConceptId | None = None
    active_check: CheckQuestion | None = None
    needs_reassembly: bool = False
    reassembly_completed: bool = False
    reassembly_statement: str | None = None
    recommended_widget: str | None = None
    max_difficulty: int = Field(default=3, ge=1, le=5)


class TutorTurnExecution(BaseModel):
    """Result of one tutor agent invocation pairing structured TutorTurn with its logged ModelCallRecord."""

    model_config = ConfigDict(extra="forbid")

    turn: TutorTurn
    call_record: ModelCallRecord
    retry_count: int = Field(ge=0)


tutor_agent: Agent[TutorDeps, TutorTurn] = Agent(
    model=None,
    name="diversified_tutor",
    deps_type=TutorDeps,
    output_type=TutorTurn,
    retries=2,
)


@tutor_agent.instructions
def _build_tutor_instructions(ctx: RunContext[TutorDeps]) -> str:
    deps = ctx.deps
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
    )
    return "\n\n".join([load_tutor_prompt(), describe_catalog_for_agent(), context_block])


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
    _ = ctx
    try:
        return tool_mount_widget(
            widget,
            overrides=overrides,
            anchor=anchor,
            interactive=interactive,
            report_events=report_events,
        )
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
    _ = ctx
    return tool_compute_finance(operation, params)


@tutor_agent.output_validator
def _validate_tutor_turn(ctx: RunContext[TutorDeps], output: TutorTurn) -> TutorTurn:
    """Enforce server-side widget mount validation, mandatory reassembly, callback weaving, and plain language."""
    return validate_tutor_turn(ctx.deps, output, final_attempt=ctx.last_attempt)


def run_tutor_turn(
    *,
    deps: TutorDeps,
    user_prompt: str,
    model_port: ModelPort,
) -> TutorTurnExecution:
    """Run one stateless tutor turn via ModelPort and return validated TutorTurn + ModelCallRecord."""
    result = model_port.run_structured(
        agent=tutor_agent,
        user_prompt=user_prompt,
        deps=deps,
        call_site="tutor",
        prompt_version=PROMPT_VERSION,
        session_id=deps.session.session_id,
    )
    return TutorTurnExecution(
        turn=result.output,
        call_record=result.call_record,
        retry_count=result.retry_count,
    )
