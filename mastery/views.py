"""Typed mastery API response contracts and live ConceptMap widget projection (§6.3, §9)."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from core.dag import ConceptGraph
from core.domain import (
    ConceptId,
    MasteryEvidence,
    MasteryLevel,
    SessionId,
    Track,
    TrackId,
    UserId,
    WidgetMount,
)
from mastery.decay import DecayStatus
from widgets.registry import validate_mount
from widgets.schemas.concept_map import (
    ConceptMapEdge,
    ConceptMapNode,
    ConceptMapProps,
    ConceptMapStatus,
    ConceptMapTrack,
)


class MasterySummary(BaseModel):
    """Aggregate concept-state counts across the curriculum."""

    model_config = ConfigDict(extra="forbid")

    total_concepts: int = Field(ge=0)
    solid_count: int = Field(ge=0)
    working_count: int = Field(ge=0)
    introduced_count: int = Field(ge=0)
    unseen_count: int = Field(ge=0)
    frontier_count: int = Field(ge=0)
    locked_count: int = Field(ge=0)
    due_for_refresh_count: int = Field(ge=0)


class ConceptMasteryStatus(BaseModel):
    """Live per-Concept mastery status combining stored evidence, time decay, and DAG unlock state."""

    model_config = ConfigDict(extra="forbid")

    concept_id: ConceptId
    name: str = Field(min_length=1)
    track_id: TrackId
    track_number: int = Field(ge=1, le=7)
    track_title: str = Field(min_length=1)
    plain_definition: str = Field(min_length=1)
    difficulty: int = Field(ge=1, le=5)
    introduced_in_session_id: SessionId | None = None
    level: MasteryLevel
    status: ConceptMapStatus
    stored_confidence: float = Field(ge=0.0, le=1.0)
    effective_confidence: float = Field(ge=0.0, le=1.0)
    decay_status: DecayStatus
    days_since_seen: float | None = Field(default=None, ge=0.0)
    days_until_due: float | None = None
    needs_resurfacing: bool = False
    last_seen: datetime | None = None
    decay_due_at: datetime | None = None
    evidence_count: int = Field(default=0, ge=0)
    review_stage: int = Field(default=0, ge=0, le=5)
    is_frontier: bool = False
    is_locked: bool = False
    unmet_prerequisite_ids: list[ConceptId] = Field(default_factory=list)
    prerequisite_ids: list[ConceptId] = Field(default_factory=list)
    dependent_ids: list[ConceptId] = Field(default_factory=list)


class ConceptEdgeInfo(BaseModel):
    """One prerequisite or dependent relationship shown on a Concept's inspection ledger."""

    model_config = ConfigDict(extra="forbid")

    concept_id: ConceptId
    name: str = Field(min_length=1)
    track_id: TrackId
    level: MasteryLevel
    reason: str = Field(min_length=1)
    cross_track: bool = False


class MasteryOverviewResponse(BaseModel):
    """Complete /api/mastery response pairing per-Concept mastery state, due queue, evidence, and ConceptMap mount."""

    model_config = ConfigDict(extra="forbid")

    user_id: UserId
    evaluated_at: datetime
    summary: MasterySummary
    concepts: list[ConceptMasteryStatus]
    due_for_refresh: list[ConceptMasteryStatus] = Field(default_factory=list)
    recent_evidence: list[MasteryEvidence] = Field(default_factory=list)
    concept_map_mount: WidgetMount


class ConceptMasteryDetailResponse(BaseModel):
    """Complete /api/mastery/{concept_id} audit ledger answering why Diversified thinks a learner knows one Concept."""

    model_config = ConfigDict(extra="forbid")

    user_id: UserId
    evaluated_at: datetime
    status: ConceptMasteryStatus
    prerequisites: list[ConceptEdgeInfo] = Field(default_factory=list)
    dependents: list[ConceptEdgeInfo] = Field(default_factory=list)
    evidence: list[MasteryEvidence] = Field(default_factory=list)


def derive_node_status(level: MasteryLevel, *, is_locked: bool) -> ConceptMapStatus:
    """Map a Concept's mastery level and prerequisite lock state onto the five ConceptMap statuses."""
    if level == "solid":
        return "solid"
    if level == "working":
        return "working"
    if level == "introduced":
        return "introduced"
    return "locked" if is_locked else "frontier"


def build_concept_map_mount(
    *,
    graph: ConceptGraph,
    tracks_by_id: Mapping[TrackId, Track],
    statuses: Sequence[ConceptMasteryStatus],
    current_concept_id: ConceptId | None = None,
    callback_concept_ids: Sequence[ConceptId] = (),
) -> WidgetMount:
    """Project live ConceptMasteryStatus entries into a server-validated ConceptMap WidgetMount."""
    callback_set = set(callback_concept_ids)
    present_tracks = {s.track_id for s in statuses}
    tracks = [
        ConceptMapTrack(track_id=t.track_id, number=t.number, title=t.title)
        for t in sorted((tracks_by_id[tid] for tid in present_tracks), key=lambda tr: tr.number)
    ]
    nodes = [
        ConceptMapNode(
            concept_id=s.concept_id,
            name=s.name,
            track_id=s.track_id,
            track_number=s.track_number,
            plain_definition=s.plain_definition,
            difficulty=s.difficulty,
            level=s.level,
            status=s.status,
            effective_confidence=s.effective_confidence,
            decay_status=s.decay_status,
            needs_resurfacing=s.needs_resurfacing,
            evidence_count=s.evidence_count,
            introduced_in_session_id=s.introduced_in_session_id,
            unmet_prerequisite_ids=list(s.unmet_prerequisite_ids),
            is_current=(s.concept_id == current_concept_id),
            is_callback=(s.concept_id in callback_set),
        )
        for s in statuses
    ]
    track_by_cid = {s.concept_id: s.track_id for s in statuses}
    edges = [
        ConceptMapEdge(
            prerequisite_id=edge.prerequisite_id,
            dependent_id=edge.dependent_id,
            reason=edge.reason,
            cross_track=(track_by_cid.get(edge.prerequisite_id) != track_by_cid.get(edge.dependent_id)),
        )
        for edge in graph.all_edges()
    ]
    selected = current_concept_id
    if selected is None:
        due_first = next((s.concept_id for s in statuses if s.needs_resurfacing), None)
        frontier_first = next((s.concept_id for s in statuses if s.is_frontier), None)
        selected = due_first or frontier_first or statuses[0].concept_id

    props = ConceptMapProps(
        title="Your Concept Map — Mastery & Cross-Track Weave",
        explanation=(
            "Every node reflects real evidence from your lessons and isolated tests. "
            "Click any concept to inspect prerequisites, dependents, decay status, and why Diversified knows what you know."
        ),
        tracks=tracks,
        nodes=nodes,
        edges=edges,
        selected_concept_id=selected,
        current_concept_id=current_concept_id,
        highlight_cross_track_only=False,
    )
    mount = WidgetMount(
        widget="ConceptMap",
        props=props.model_dump(mode="json"),
        anchor="after_text",
        interactive=True,
        report_events=True,
    )
    return validate_mount(mount).mount
