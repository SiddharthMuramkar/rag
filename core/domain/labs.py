"""Pure domain contracts for Real-World Labs, Anchor Company selections, Decision Briefs, and server-only Trap Cards."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

from core.domain.ids import (
    BriefId,
    ConceptId,
    LabId,
    SessionId,
    TickerSymbol,
    TrackId,
    TrapCardId,
    UserId,
)

LabPhase = Literal["investigate", "defend", "complete"]
LabSessionStatus = Literal["not_started", "in_progress", "revision_required", "completed"]
TrapCardSeverity = Literal["concept_error", "opinion_stress"]
TrapOutcomeStatus = Literal["clear", "error_flagged", "opinion_challenged", "resolved"]
ClassNumber = Literal[1, 2, 3, 4, 5, 6, 7]

_COMPUTED_PATH_PATTERN = r"^/computed/[A-Za-z0-9_~.-]+(?:/[A-Za-z0-9_~.-]+)*$"


class AnchorCompanySelection(BaseModel):
    """The persistent Anchor Company chosen by a Learner from the curated library across all seven Classes."""

    model_config = ConfigDict(extra="forbid")

    user_id: UserId
    ticker: TickerSymbol
    selected_at: datetime
    updated_at: datetime


class TrapCard(BaseModel):
    """A server-only Phase 2 misconception or opinion challenge card never serialized to client Phase 1 payloads."""

    model_config = ConfigDict(extra="forbid")

    trap_id: TrapCardId
    lab_id: LabId
    ticker: TickerSymbol
    peer_ticker: TickerSymbol | None = None
    concept_id: ConceptId
    severity: TrapCardSeverity
    trigger_condition: str = Field(min_length=1)
    challenge_prompt: str = Field(min_length=1)
    remediation_session_id: SessionId


class LabClientView(BaseModel):
    """Client-safe Real-World Lab metadata omitting server-only Trap Cards."""

    model_config = ConfigDict(extra="forbid")

    lab_id: LabId
    track_id: TrackId
    class_number: ClassNumber
    after_session_id: SessionId
    title: str = Field(min_length=1)
    summary: str = Field(min_length=1)
    is_class_gate: bool = False
    allowed_concept_ids: list[ConceptId] = Field(min_length=1)
    starter_macro: str = Field(default="lab_workspace", min_length=1)


class LabDefinition(BaseModel):
    """An authored Real-World Lab milestone including its syllabus firewall concepts and server-only Trap Cards."""

    model_config = ConfigDict(extra="forbid")

    lab_id: LabId
    track_id: TrackId
    class_number: ClassNumber
    after_session_id: SessionId
    title: str = Field(min_length=1)
    summary: str = Field(min_length=1)
    is_class_gate: bool = False
    allowed_concept_ids: list[ConceptId] = Field(min_length=1)
    starter_macro: str = Field(default="lab_workspace", min_length=1)
    trap_cards: list[TrapCard] = Field(default_factory=list)

    def to_client_view(self) -> LabClientView:
        return LabClientView(
            lab_id=self.lab_id,
            track_id=self.track_id,
            class_number=self.class_number,
            after_session_id=self.after_session_id,
            title=self.title,
            summary=self.summary,
            is_class_gate=self.is_class_gate,
            allowed_concept_ids=list(self.allowed_concept_ids),
            starter_macro=self.starter_macro,
        )


class EvidencePill(BaseModel):
    """One verified deterministic metric pinned to a Decision Brief strictly via a /computed/* JSON Pointer path."""

    model_config = ConfigDict(extra="forbid")

    label: str = Field(min_length=1)
    computed_path: str = Field(pattern=_COMPUTED_PATH_PATTERN)
    formatted_value: str = Field(min_length=1)


class LabVerdict(BaseModel):
    """The concrete judgment call(s) recorded by a Learner or deterministic baseline snapshot in a Decision Brief."""

    model_config = ConfigDict(extra="forbid")

    primary_call: str = Field(min_length=1)
    secondary_call: str | None = None
    is_baseline_snapshot: bool = False


class TrapOutcome(BaseModel):
    """The recorded Phase 2 evaluation result for one Trap Card during a Real-World Lab defense."""

    model_config = ConfigDict(extra="forbid")

    trap_id: TrapCardId
    concept_id: ConceptId
    severity: TrapCardSeverity
    status: TrapOutcomeStatus
    note: str = Field(min_length=1)


class DecisionBrief(BaseModel):
    """The structured judgment artifact saved by a Learner to complete a Real-World Lab."""

    model_config = ConfigDict(extra="forbid")

    brief_id: BriefId
    user_id: UserId
    lab_id: LabId
    class_number: ClassNumber
    ticker: TickerSymbol
    peer_ticker: TickerSymbol
    verdict: LabVerdict
    evidence_pills: list[EvidencePill] = Field(min_length=2, max_length=3)
    falsifier: str = Field(min_length=1)
    trap_outcomes: list[TrapOutcome] = Field(default_factory=list)
    revision_count: int = Field(default=0, ge=0)
    created_at: datetime
    updated_at: datetime


class LabSessionState(BaseModel):
    """In-progress or completed Real-World Lab checkpoint persisted for one Learner and Lab."""

    model_config = ConfigDict(extra="forbid")

    user_id: UserId
    lab_id: LabId
    anchor_ticker: TickerSymbol
    peer_ticker: TickerSymbol
    phase: LabPhase = "investigate"
    status: LabSessionStatus = "in_progress"
    visual_state: dict[str, Any] = Field(default_factory=dict)
    draft_brief: DecisionBrief | None = None
    updated_at: datetime
