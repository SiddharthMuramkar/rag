"""Protocol-only seams connecting labs/ to model inference, retrieval, and relational persistence."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol, runtime_checkable

from agent.ports import ModelPort
from core.domain import (
    AnchorCompanySelection,
    BriefId,
    DecisionBrief,
    LabId,
    LabSessionState,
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


@dataclass(frozen=True)
class LabRuntimeDeps:
    """Dependency bundle injected into Real-World Lab services using strictly abstract protocol ports."""

    model: ModelPort
    retrieval: RetrievalPort
    repository: LabRepositoryPort
