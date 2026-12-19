"""Thin, typed, independently testable tutor tools — no direct DB, HTTP, or file reads (§5.1, §7.5)."""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from agent.finance_tool import FinanceOperation, tool_compute_finance
from agent.formatting import normalize_excerpt_money, normalize_snapshot_money, resolve_widget_unit_scale
from agent.ports import LessonEvidenceKind, LessonMasteryTarget, MasteryStorePort
from core.domain import (
    BeatAnchor,
    ConceptId,
    Mastery,
    Query,
    SessionId,
    SlugId,
    SourceKind,
    SourceRef,
    TrackId,
    UserId,
    WidgetEvent,
    WidgetMount,
)
from retrieval.ports import RetrievalPort
from widgets.registry import build_fixture_mount

__all__ = [
    "LESSON_SOURCE_KINDS",
    "FinanceOperation",
    "RetrieveSourceResult",
    "RetrievedExcerpt",
    "WidgetEventDigest",
    "WidgetStateSummary",
    "tool_compute_finance",
    "tool_get_mastery",
    "tool_mount_widget",
    "tool_read_widget_state",
    "tool_record_evidence",
    "tool_retrieve_source",
]


LESSON_SOURCE_KINDS: list[SourceKind] = ["lecture", "slide", "sheet", "post"]


class RetrievedExcerpt(BaseModel):
    """Compact grounded excerpt returned by retrieve_source for tutor narration and citation."""

    model_config = ConfigDict(extra="forbid")

    source_ref: SourceRef
    concept_ids: list[ConceptId]
    difficulty: int
    score: float
    text: str


class RetrieveSourceResult(BaseModel):
    """Structured result of concept-filtered retrieval, including relevance-floor guidance (§7.5)."""

    model_config = ConfigDict(extra="forbid")

    found: bool
    hits: list[RetrievedExcerpt] = Field(default_factory=list)
    source_refs: list[SourceRef] = Field(default_factory=list)
    closest_covered_concept: ConceptId | None = None
    preview_only: bool = False
    return_point: str | None = None
    guidance: str


class WidgetEventDigest(BaseModel):
    """Concise view of one learner widget interaction passed to the tutor (§6.5)."""

    model_config = ConfigDict(extra="forbid")

    event_id: SlugId
    widget: str
    control: str
    old_value: Any
    new_value: Any
    output_snapshot: dict[str, Any]


class WidgetStateSummary(BaseModel):
    """Current persisted widget controls plus recent learner interaction deltas."""

    model_config = ConfigDict(extra="forbid")

    widget_states: dict[str, dict[str, Any]] = Field(default_factory=dict)
    recent_events: list[WidgetEventDigest] = Field(default_factory=list)
    latest_event: WidgetEventDigest | None = None


def tool_retrieve_source(
    retrieval: RetrievalPort,
    *,
    text: str,
    concepts: list[ConceptId] | None = None,
    session_ids: list[SessionId] | None = None,
    max_difficulty: int | None = None,
    k: int = 3,
    tracks: list[TrackId] | None = None,
    source_kinds: list[SourceKind] | None = None,
    widen_tracks: list[TrackId] | None = None,
    widen_concepts: list[ConceptId] | None = None,
    closest_fallback_concept: ConceptId | None = None,
    preview_only: bool = False,
    exclude_lab_guide: bool = False,
    return_point: str | None = None,
) -> RetrieveSourceResult:
    """Search Damodaran corpus filtered by session_ids, concept_ids, tracks, or tangent preview_only."""
    concept_list = list(concepts or [])
    if not preview_only and not concept_list and not session_ids and not tracks:
        raise ValueError("retrieve_source requires at least one concept_id, session_id, or track_id filter.")
    if source_kinds is not None:
        resolved_source_kinds: list[SourceKind] | None = (
            [sk for sk in source_kinds if sk != "lab_guide"]
            if (preview_only or exclude_lab_guide)
            else list(source_kinds)
        )
    else:
        resolved_source_kinds = list(LESSON_SOURCE_KINDS) if (preview_only or exclude_lab_guide) else None
    query = Query(
        text=text.strip() or "explain concept",
        concepts=concept_list,
        session_ids=session_ids,
        tracks=tracks,
        max_difficulty=max_difficulty,
        source_kinds=resolved_source_kinds,
        k=max(1, min(k, 8)),
        preview_only=preview_only,
    )
    if (widen_tracks or widen_concepts) and hasattr(retrieval, "search_with_trace"):
        hits = retrieval.search_with_trace(
            query, widen_tracks=widen_tracks, widen_concepts=widen_concepts
        ).hits
    else:
        hits = retrieval.search(query)
        if not hits and not preview_only and (widen_tracks or widen_concepts):
            hits = retrieval.search(
                Query(
                    text=query.text,
                    concepts=list(widen_concepts or ()),
                    tracks=widen_tracks,
                    max_difficulty=max_difficulty,
                    source_kinds=resolved_source_kinds,
                    k=query.k,
                )
            )
    if not hits:
        closest = closest_fallback_concept or (concept_list[0] if concept_list else None)
        return RetrieveSourceResult(
            found=False,
            hits=[],
            source_refs=[],
            closest_covered_concept=closest,
            preview_only=preview_only,
            return_point=return_point,
            guidance=(
                "No curriculum sources matched above the relevance floor. Tell the learner honestly that "
                f"the material does not cover this directly and offer {closest} as the nearest covered idea."
            ),
        )

    excerpts: list[RetrievedExcerpt] = []
    refs: list[SourceRef] = []
    for hit in hits:
        chunk = hit.chunk
        ref = SourceRef(
            chunk_id=chunk.chunk_id,
            source_id=chunk.source_id,
            source_kind=chunk.source_kind,
            locator=chunk.locator,
            title=f"{chunk.source_kind.title()} · {chunk.locator}",
        )
        refs.append(ref)
        excerpts.append(
            RetrievedExcerpt(
                source_ref=ref,
                concept_ids=list(chunk.concept_ids),
                difficulty=chunk.difficulty,
                score=round(hit.score, 4),
                text=normalize_excerpt_money(chunk.text),
            )
        )
    if preview_only:
        back = (
            f" then invite the learner back to {return_point}."
            if return_point
            else " then invite the learner back to the active step."
        )
        guidance = f"Give a brief plain-English preview (1-2 short paragraphs) grounded in these excerpts,{back}"
    else:
        guidance = "Ground factual finance claims in these retrieved excerpts and cite their SourceRefs."
    return RetrieveSourceResult(
        found=True,
        hits=excerpts,
        source_refs=refs,
        closest_covered_concept=None,
        preview_only=preview_only,
        return_point=return_point,
        guidance=guidance,
    )


def tool_mount_widget(
    widget: str,
    overrides: dict[str, Any] | None = None,
    *,
    anchor: BeatAnchor = "after_text",
    interactive: bool = True,
    report_events: bool = True,
) -> WidgetMount:
    """Build and server-validate a registered WidgetMount from real-data fixtures (§6.2, §6.4)."""
    validated = build_fixture_mount(
        widget,
        overrides=overrides,
        anchor=anchor,
        interactive=interactive,
        report_events=report_events,
    )
    return validated.mount


def tool_read_widget_state(
    widget_states: dict[str, dict[str, Any]],
    recent_events: list[WidgetEvent],
    *,
    widget: str | None = None,
    mounts: Sequence[WidgetMount] = (),
) -> WidgetStateSummary:
    """Return current saved widget control values and recent learner interaction events (§6.5)."""
    filtered_states = {
        k: normalize_snapshot_money(
            v,
            default_unit_scale=resolve_widget_unit_scale(k, payload=v, widget_state=v, mounts=mounts),
        )
        for k, v in widget_states.items()
        if widget is None or k == widget
    }
    filtered_events: list[WidgetEventDigest] = []
    for ev in recent_events:
        if widget is not None and ev.widget != widget:
            continue
        preset_override = ev.new_value if ev.control == "preset_id" and isinstance(ev.new_value, str) else None
        scale = resolve_widget_unit_scale(
            ev.widget,
            payload=ev.output_snapshot,
            widget_state=widget_states.get(ev.widget),
            preset_id=preset_override,
            mounts=mounts,
        )
        filtered_events.append(
            WidgetEventDigest(
                event_id=ev.event_id,
                widget=ev.widget,
                control=ev.control,
                old_value=ev.old_value,
                new_value=ev.new_value,
                output_snapshot=normalize_snapshot_money(ev.output_snapshot, default_unit_scale=scale),
            )
        )
    return WidgetStateSummary(
        widget_states=filtered_states,
        recent_events=filtered_events,
        latest_event=filtered_events[0] if filtered_events else None,
    )


def tool_get_mastery(
    mastery_store: MasteryStorePort,
    *,
    user_id: UserId,
    concept_ids: list[ConceptId] | None = None,
) -> dict[ConceptId, Mastery]:
    """Read learner mastery states via MasteryStorePort, optionally filtered to specific concepts."""
    all_mastery = mastery_store.get_mastery(user_id)
    if not concept_ids:
        return all_mastery
    return {cid: all_mastery.get(cid, Mastery(user_id=user_id, concept_id=cid)) for cid in concept_ids}


def tool_record_evidence(
    mastery_store: MasteryStorePort,
    *,
    user_id: UserId,
    concept_id: ConceptId,
    kind: LessonEvidenceKind,
    target_level: LessonMasteryTarget,
    source_id: str,
    summary: str,
    widget_event_id: SlugId | None = None,
) -> Mastery:
    """Record auditable lesson-side mastery evidence (strictly capped at working, §9.1)."""
    return mastery_store.record_lesson_evidence(
        user_id=user_id,
        concept_id=concept_id,
        kind=kind,
        target_level=target_level,
        source_id=source_id,
        summary=summary,
        widget_event_id=widget_event_id,
    )
