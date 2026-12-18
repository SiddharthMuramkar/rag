"""ConceptMap widget schema and real-DAG fixture (the weave, §6.2, §6.3)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from core.domain import ConceptId, MasteryLevel, SessionId, TrackId

TITLE = "Concept Map"
TEACHES = (
    "Seeing how concepts across tracks weave together, which ideas are mastered, frontier, locked, "
    "or due for a refresh, and why prerequisites matter"
)
LEVEL = 1
INTERACTION_HINT = "click any concept node or filter by course and status to inspect prerequisite links"
CONCEPT_IDS = (
    "concept.wacc",
    "concept.risk_free_rate",
    "concept.balance_sheet",
    "concept.cash_flow_statement",
)

ConceptMapStatus = Literal["solid", "working", "introduced", "frontier", "locked"]
ConceptMapDecayStatus = Literal["unseen", "fresh", "aging", "due"]
ConceptMapControl = Literal["select_concept", "track_filter", "status_filter", "toggle_cross_track_only"]

_CONTENT_DIR = Path(__file__).resolve().parents[2] / "content"


class ConceptMapTrack(BaseModel):
    """One curriculum Track column displayed in ConceptMap."""

    model_config = ConfigDict(extra="forbid")

    track_id: TrackId
    number: int = Field(ge=1, le=7)
    title: str = Field(min_length=1)


class ConceptMapNode(BaseModel):
    """One Concept node inside the ConceptMap DAG with live mastery, decay, and unlock state."""

    model_config = ConfigDict(extra="forbid")

    concept_id: ConceptId
    name: str = Field(min_length=1)
    track_id: TrackId
    track_number: int = Field(ge=1, le=7)
    plain_definition: str = Field(min_length=1)
    difficulty: int = Field(ge=1, le=5)
    level: MasteryLevel
    status: ConceptMapStatus
    effective_confidence: float = Field(ge=0.0, le=1.0)
    decay_status: ConceptMapDecayStatus
    needs_resurfacing: bool = False
    evidence_count: int = Field(default=0, ge=0)
    introduced_in_session_id: SessionId | None = None
    unmet_prerequisite_ids: list[ConceptId] = Field(default_factory=list)
    is_current: bool = False
    is_callback: bool = False


class ConceptMapEdge(BaseModel):
    """One directed prerequisite edge between two Concepts, highlighting cross-track weave links."""

    model_config = ConfigDict(extra="forbid")

    prerequisite_id: ConceptId
    dependent_id: ConceptId
    reason: str = Field(min_length=1)
    cross_track: bool = False


class ConceptMapProps(BaseModel):
    """Validated props contract for the ConceptMap widget."""

    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1)
    explanation: str = Field(min_length=1)
    tracks: list[ConceptMapTrack] = Field(min_length=1)
    nodes: list[ConceptMapNode] = Field(min_length=1)
    edges: list[ConceptMapEdge] = Field(default_factory=list)
    selected_concept_id: ConceptId
    current_concept_id: ConceptId | None = None
    highlight_cross_track_only: bool = False

    @model_validator(mode="after")
    def _validate_references(self) -> ConceptMapProps:
        node_ids = {node.concept_id for node in self.nodes}
        if self.selected_concept_id not in node_ids:
            raise ValueError(f"selected_concept_id {self.selected_concept_id!r} not found in nodes.")
        if self.current_concept_id is not None and self.current_concept_id not in node_ids:
            raise ValueError(f"current_concept_id {self.current_concept_id!r} not found in nodes.")
        for edge in self.edges:
            if edge.prerequisite_id not in node_ids or edge.dependent_id not in node_ids:
                raise ValueError(f"Edge {edge.prerequisite_id} -> {edge.dependent_id} references unknown node.")
        return self


class ConceptMapSnapshot(BaseModel):
    """Typed output snapshot emitted when a learner explores or filters the ConceptMap."""

    model_config = ConfigDict(extra="forbid")

    selected_concept_id: ConceptId
    selected_status: ConceptMapStatus
    selected_level: MasteryLevel
    needs_resurfacing: bool
    prerequisite_count: int = Field(ge=0)
    dependent_count: int = Field(ge=0)
    visible_node_count: int = Field(ge=0)
    cross_track_only: bool


class ConceptMapEvent(BaseModel):
    """Typed learner interaction event emitted by ConceptMap (§6.5)."""

    model_config = ConfigDict(extra="forbid")

    control: ConceptMapControl
    old_value: str | bool
    new_value: str | bool
    output_snapshot: ConceptMapSnapshot


PROPS_MODEL = ConceptMapProps
EVENT_MODEL = ConceptMapEvent

_FIXTURE_STATES: dict[ConceptId, tuple[MasteryLevel, float, ConceptMapDecayStatus, int]] = {
    "concept.accounting_identity": ("solid", 0.95, "fresh", 3),
    "concept.balance_sheet": ("solid", 0.62, "due", 3),
    "concept.income_statement": ("solid", 0.95, "fresh", 3),
    "concept.cash_flow_statement": ("solid", 0.92, "aging", 2),
    "concept.accrual_vs_cash": ("working", 0.75, "fresh", 2),
    "concept.revenue_recognition": ("working", 0.75, "fresh", 1),
    "concept.depreciation_amortization": ("working", 0.75, "fresh", 1),
    "concept.working_capital": ("working", 0.51, "due", 2),
    "concept.debt_vs_equity": ("solid", 0.95, "fresh", 3),
    "concept.effective_vs_marginal_tax": ("working", 0.75, "fresh", 2),
    "concept.operating_vs_financial_items": ("working", 0.75, "fresh", 1),
    "concept.accounting_ratios": ("working", 0.72, "aging", 2),
    "concept.time_value_of_money": ("solid", 0.95, "fresh", 3),
    "concept.discounting_compounding": ("solid", 0.95, "fresh", 3),
    "concept.inflation_real_vs_nominal": ("working", 0.75, "fresh", 2),
    "concept.bond_basics": ("solid", 0.95, "fresh", 3),
    "concept.bond_price_yield_inverse": ("working", 0.75, "fresh", 2),
    "concept.risk_free_rate": ("solid", 0.95, "fresh", 3),
    "concept.sovereign_default_spread": ("working", 0.75, "fresh", 2),
    "concept.equity_risk_premium": ("working", 0.75, "fresh", 2),
    "concept.beta_systematic_risk": ("working", 0.75, "fresh", 2),
    "concept.cost_of_equity": ("working", 0.75, "fresh", 2),
    "concept.cost_of_debt_after_tax": ("working", 0.75, "fresh", 2),
    "concept.wacc": ("introduced", 0.4, "fresh", 1),
}

_MASTERY_RANK: dict[MasteryLevel, int] = {"unseen": 0, "introduced": 1, "working": 2, "solid": 3}


def build_fixture() -> ConceptMapProps:
    """Build the canonical ConceptMap fixture from real Track 1 & Track 3 concept seed files."""
    tracks_raw = json.loads((_CONTENT_DIR / "curriculum" / "tracks.json").read_text(encoding="utf-8"))["tracks"]
    track_lookup: dict[str, ConceptMapTrack] = {
        t["track_id"]: ConceptMapTrack(track_id=t["track_id"], number=int(t["number"]), title=str(t["title"]))
        for t in tracks_raw
    }

    raw_concepts: list[dict[str, object]] = []
    raw_edges: list[dict[str, object]] = []
    for seed_file in sorted((_CONTENT_DIR / "concepts").glob("*.json")):
        payload = json.loads(seed_file.read_text(encoding="utf-8"))
        raw_concepts.extend(payload.get("concepts", []))
        raw_edges.extend(payload.get("edges", []))

    track_by_concept = {str(c["concept_id"]): str(c["track_id"]) for c in raw_concepts}
    prereqs_by_concept: dict[str, list[str]] = {str(c["concept_id"]): [] for c in raw_concepts}
    edges: list[ConceptMapEdge] = []
    for edge in raw_edges:
        pre = str(edge["prerequisite_id"])
        dep = str(edge["dependent_id"])
        prereqs_by_concept.setdefault(dep, []).append(pre)
        edges.append(
            ConceptMapEdge(
                prerequisite_id=pre,
                dependent_id=dep,
                reason=str(edge["reason"]),
                cross_track=track_by_concept.get(pre) != track_by_concept.get(dep),
            )
        )

    callback_ids = {
        "concept.risk_free_rate",
        "concept.bond_basics",
        "concept.effective_vs_marginal_tax",
        "concept.accounting_ratios",
    }
    nodes: list[ConceptMapNode] = []
    present_track_ids: set[str] = set()
    for raw in raw_concepts:
        cid = str(raw["concept_id"])
        tid = str(raw["track_id"])
        present_track_ids.add(tid)
        level, eff_conf, decay_status, ev_count = _FIXTURE_STATES.get(cid, ("unseen", 0.0, "unseen", 0))
        unmet = [
            p
            for p in prereqs_by_concept.get(cid, [])
            if _MASTERY_RANK[_FIXTURE_STATES.get(p, ("unseen", 0.0, "unseen", 0))[0]] < _MASTERY_RANK["working"]
        ]
        status: ConceptMapStatus
        if level == "solid":
            status = "solid"
        elif level == "working":
            status = "working"
        elif level == "introduced":
            status = "introduced"
        elif unmet:
            status = "locked"
        else:
            status = "frontier"

        intro = raw.get("introduced_in_session_id")
        nodes.append(
            ConceptMapNode(
                concept_id=cid,
                name=str(raw["name"]),
                track_id=tid,
                track_number=track_lookup[tid].number,
                plain_definition=str(raw["plain_definition"]),
                difficulty=int(str(raw["difficulty"])),
                level=level,
                status=status,
                effective_confidence=eff_conf,
                decay_status=decay_status,
                needs_resurfacing=(decay_status == "due"),
                evidence_count=ev_count,
                introduced_in_session_id=str(intro) if intro else None,
                unmet_prerequisite_ids=unmet,
                is_current=(cid == "concept.wacc"),
                is_callback=(cid in callback_ids),
            )
        )

    tracks = sorted((track_lookup[tid] for tid in present_track_ids), key=lambda t: t.number)
    return ConceptMapProps(
        title="Curriculum Concept Map — How the Tracks Weave Together",
        explanation=(
            "Click any concept to trace which earlier ideas feed into it and which later sessions it unlocks. "
            "Cross-track links show how Track 1 accounting numbers flow directly into Track 3 discount rates."
        ),
        tracks=tracks,
        nodes=nodes,
        edges=edges,
        selected_concept_id="concept.wacc",
        current_concept_id="concept.wacc",
        highlight_cross_track_only=False,
    )
