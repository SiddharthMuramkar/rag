"""Protocol-only seams connecting labs/ to model inference, retrieval, and relational persistence."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Protocol, runtime_checkable

from agent.ports import ModelPort
from core.domain import (
    AnchorCompanySelection,
    BriefId,
    ConceptId,
    DecisionBrief,
    LabId,
    LabSessionState,
    Mastery,
    MisconceptionEntry,
    MisconceptionSourceKind,
    MisconceptionState,
    SessionId,
    TickerSymbol,
    UserId,
)
from retrieval.ports import RetrievalPort


@runtime_checkable
class LabRepositoryPort(Protocol):
    """Persistence contract for Anchor Company selection, Lab sessions, Decision Briefs, and completions."""

    def get_anchor_company(self, user_id: UserId) -> AnchorCompanySelection | None: ...

    def save_anchor_company(self, *, user_id: UserId, ticker: TickerSymbol) -> AnchorCompanySelection: ...

    def get_lab_session(self, *, user_id: UserId, lab_id: LabId) -> LabSessionState | None: ...

    def save_lab_session(self, state: LabSessionState) -> LabSessionState: ...

    def save_decision_brief(self, brief: DecisionBrief) -> DecisionBrief: ...

    def list_decision_briefs(self, *, user_id: UserId) -> list[DecisionBrief]: ...

    def record_lab_completion(self, *, user_id: UserId, lab_id: LabId, brief_id: BriefId) -> None: ...

    def list_completed_lab_ids(self, *, user_id: UserId) -> set[LabId]: ...


@runtime_checkable
class LabMisconceptionPort(Protocol):
    """Minimal misconception_ledger contract used by Phase 2 Lab defense ([ERR] write & clean resolve)."""

    def record_misconception(
        self,
        *,
        user_id: UserId,
        concept_id: ConceptId,
        source_kind: MisconceptionSourceKind,
        source_id: str,
        summary: str,
    ) -> MisconceptionEntry: ...

    def resolve_for_concept(
        self,
        *,
        user_id: UserId,
        concept_id: ConceptId,
    ) -> int: ...

    def list_misconceptions(
        self,
        *,
        user_id: UserId,
        states: Sequence[MisconceptionState] | None = None,
        concept_ids: Sequence[ConceptId] | None = None,
        limit: int = 50,
    ) -> list[MisconceptionEntry]: ...


@runtime_checkable
class LabMasteryRecallPort(Protocol):
    """Minimal active-recall mastery port advancing expanding review_stage on clean Lab defense."""

    def record_active_recall(
        self,
        *,
        user_id: UserId,
        concept_id: ConceptId,
        source_id: str,
        summary: str,
    ) -> Mastery: ...


@runtime_checkable
class LabProgressionPort(Protocol):
    """Read-only progression port reporting completed lessons and unlock_all mode."""

    def completed_session_ids(self, user_id: UserId) -> set[SessionId]: ...

    def is_unlock_all(self, user_id: UserId) -> bool: ...


@dataclass(frozen=True)
class LabRuntimeDeps:
    """Dependency bundle injected into Real-World Lab services using strictly abstract protocol ports."""

    model: ModelPort
    retrieval: RetrievalPort
    repository: LabRepositoryPort
