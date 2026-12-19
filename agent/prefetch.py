"""Server-side turn prefetching and deterministic mastery recording (T7: 3 LLM round trips -> 1)."""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from agent.ports import MasteryStorePort
from agent.tools import RetrieveSourceResult, WidgetStateSummary, tool_read_widget_state, tool_retrieve_source
from core.dag import ConceptGraph
from core.domain import Beat, ConceptId, RemediationPath, Session, SourceKind, TrackId, UserId, WidgetEvent, WidgetMount
from core.loader import CurriculumCatalog
from retrieval.ports import RetrievalPort

_LESSON_PREFETCH_SOURCE_KINDS: list[SourceKind] = ["lecture", "slide", "sheet", "post"]


def resolve_allowed_tracks(
    catalog: CurriculumCatalog,
    session: Session,
    completed_session_ids: set[str],
) -> list[TrackId]:
    """Return current Class plus any fully completed Classes in deterministic track order."""
    allowed: list[TrackId] = [session.track_id]
    for track in sorted(catalog.tracks, key=lambda t: t.number):
        if track.track_id == session.track_id:
            continue
        track_sessions = [
            s.session_id
            for s in catalog.sessions
            if s.track_id == track.track_id
        ]
        if track_sessions and all(sid in completed_session_ids for sid in track_sessions):
            allowed.append(track.track_id)
    return allowed


class PrefetchedTurnContext(BaseModel):
    """Grounded retrieval excerpts, formatted widget state, and step-scoped widgets fetched before the LLM call."""

    model_config = ConfigDict(extra="forbid")

    query: str
    retrieve_result: RetrieveSourceResult
    widget_summary: WidgetStateSummary
    allowed_widgets: list[str] = Field(default_factory=list)


def resolve_allowed_widgets_for_beat(beat: Beat, recommended_widget: str | None = None) -> list[str]:
    """Return the deduplicated list of widget names allowed on this beat."""
    explicit = getattr(beat, "allowed_widgets", None)
    names: list[str] = []
    if explicit:
        names.extend(str(w) for w in explicit if w)
    else:
        names.extend(m.widget for m in beat.widgets)
    if recommended_widget and recommended_widget not in names:
        names.append(recommended_widget)
    return list(dict.fromkeys(names))


def prefetch_turn_context(
    *,
    retrieval: RetrievalPort,
    session: Session,
    beat: Beat,
    concept_graph: ConceptGraph,
    active_concept_id: ConceptId,
    max_difficulty: int,
    user_action: str,
    user_message: str,
    active_remediation: RemediationPath | None,
    widget_states: dict[str, dict[str, Any]],
    recent_widget_events: Sequence[WidgetEvent],
    previous_step_mounts: Sequence[WidgetMount] = (),
    recommended_widget: str | None = None,
    allowed_tracks: Sequence[TrackId] | None = None,
    exclude_lab_guide: bool = False,
) -> PrefetchedTurnContext:
    """Prefetch grounded course excerpts and formatted widget state before invoking the tutor LLM."""
    concept = concept_graph.get(active_concept_id)
    query_text = (
        user_message.strip()
        if user_action == "message" and user_message.strip()
        else f"{session.title} {beat.title} {concept.name}"
    )
    widen_scope = list(dict.fromkeys(allowed_tracks or [session.track_id]))

    if active_remediation is not None:
        res = tool_retrieve_source(
            retrieval,
            text=query_text,
            concepts=[active_concept_id],
            max_difficulty=max_difficulty,
            source_kinds=_LESSON_PREFETCH_SOURCE_KINDS,
            k=3,
            closest_fallback_concept=active_concept_id,
            exclude_lab_guide=exclude_lab_guide,
        )
    else:
        res = tool_retrieve_source(
            retrieval,
            text=query_text,
            session_ids=[session.session_id],
            max_difficulty=max_difficulty,
            source_kinds=_LESSON_PREFETCH_SOURCE_KINDS,
            widen_tracks=widen_scope,
            k=3,
            closest_fallback_concept=active_concept_id,
            exclude_lab_guide=exclude_lab_guide,
        )


    widget_summary = tool_read_widget_state(
        widget_states, list(recent_widget_events), mounts=(*beat.widgets, *previous_step_mounts)
    )
    allowed = resolve_allowed_widgets_for_beat(beat, recommended_widget)
    return PrefetchedTurnContext(
        query=query_text,
        retrieve_result=res,
        widget_summary=widget_summary,
        allowed_widgets=allowed,
    )


def record_deterministic_mastery(
    *,
    mastery_store: MasteryStorePort,
    concept_graph: ConceptGraph,
    user_id: UserId,
    beat: Beat,
    user_action: str,
    active_concept_id: ConceptId,
    active_remediation: RemediationPath | None,
    check_passed: bool | None,
    demonstrated_concept_id: ConceptId | None,
    connection: Any = None,
) -> None:
    """Record introduced/working mastery deterministically on step entry and check pass without an LLM tool round."""
    extra_kw: dict[str, Any] = {"connection": connection} if connection is not None else {}
    if user_action in ("start", "continue", "jump_beat"):
        concept = concept_graph.get(active_concept_id)
        mastery_store.record_lesson_evidence(
            user_id=user_id,
            concept_id=active_concept_id,
            kind="lesson_ack",
            target_level="introduced",
            source_id=beat.beat_id,
            summary=f"Introduced {concept.name} in the step “{beat.title}”.",
            **extra_kw,
        )
        return

    if check_passed is True and demonstrated_concept_id is not None:
        demo_ids: list[ConceptId] = [demonstrated_concept_id]
        if active_remediation is None and beat.check is not None and beat.check.concept_id not in demo_ids:
            demo_ids.append(beat.check.concept_id)
        if active_remediation is None and beat.concept_id not in demo_ids:
            demo_ids.append(beat.concept_id)
        for cid in demo_ids:
            demo = concept_graph.get(cid)
            mastery_store.record_lesson_evidence(
                user_id=user_id,
                concept_id=demo.concept_id,
                kind="beat_check",
                target_level="working",
                source_id=beat.beat_id,
                summary=f"Showed {demo.name} with a correct answer in the step “{beat.title}”.",
                **extra_kw,
            )


def format_prefetched_sources_block(prefetched: PrefetchedTurnContext) -> str:
    """Format prefetched excerpts with exact SourceRef fields so the tutor can reply in 1 LLM call."""
    res = prefetched.retrieve_result
    lines = [
        "## Prefetched Course Sources (cite directly — no need to call retrieve_source unless changing topic)",
        f"Search query: {prefetched.query!r}",
    ]
    if res.found and res.hits:
        for idx, (hit, ref) in enumerate(zip(res.hits[:3], res.source_refs[:3], strict=False), start=1):
            snippet = " ".join(hit.text.split())[:950]
            lines.append(
                f"{idx}. chunk_id={ref.chunk_id} | source_id={ref.source_id} | "
                f"source_kind={ref.source_kind} | locator={ref.locator!r} | title={ref.title!r}\n"
                f"   excerpt={snippet}"
            )
    else:
        closest = res.closest_covered_concept or "none"
        lines.append(f"No direct hit above relevance floor (closest_covered_concept={closest}). {res.guidance}")
    return "\n".join(lines)


def format_v3_prefetched_excerpts(prefetched: PrefetchedTurnContext, *, max_chars: int = 950) -> str:
    """Format compact volatile RAG excerpts for Tutor v3 user prompt, strictly capped at `max_chars`."""
    res = prefetched.retrieve_result
    header = "<volatile_rag_excerpts>"
    footer = "</volatile_rag_excerpts>"
    if not (res.found and res.hits):
        closest = res.closest_covered_concept or "none"
        body = f"No direct hit (closest={closest})."
        return f"{header}\n{body}\n{footer}"[:max_chars]

    budget = max(80, max_chars - len(header) - len(footer) - 2)
    lines: list[str] = []
    used = 0
    for hit, ref in zip(res.hits[:3], res.source_refs[:3], strict=False):
        prefix = f"- [{ref.chunk_id} | {ref.source_kind} {ref.locator}] "
        remaining = budget - used - len(prefix) - (1 if lines else 0)
        if remaining <= 24:
            break
        snippet = " ".join(hit.text.split())
        if len(snippet) > remaining:
            snippet = snippet[: max(1, remaining - 1)].rstrip() + "…"
        line = f"{prefix}{snippet}"
        lines.append(line)
        used += len(line) + (1 if len(lines) > 1 else 0)
    return f"{header}\n" + "\n".join(lines) + f"\n{footer}"
