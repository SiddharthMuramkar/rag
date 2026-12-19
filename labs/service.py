"""Core Real-World Lab service: Anchor onboarding, neutral baselines, Phase 1 checkpoints, and Phase 2 turns."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from core.domain import (
    AnchorCompanySelection,
    DecisionBrief,
    LabDefinition,
    LabId,
    LabSessionState,
    UserId,
)
from labs.errors import (
    AnchorRequiredError,
    InvalidLabInputError,
    LabLockedError,
    UnknownLabError,
)
from labs.firewall import strip_trap_cards_for_client
from labs.library import (
    get_company,
    get_contrast_peer,
    get_lab_definition,
    list_all_companies,
    list_starter_companies,
    load_real_world_lab_library,
)
from labs.library_models import Core8CompanyEntry
from labs.models import LabCatalogItem, LabListResponse, LabPhase1Inputs, LabWorkspaceView
from labs.phase1 import LAB1_1_ID, LAB1_1_NEXT_SESSION_ID, to_company_card_view
from labs.ports import (
    LabMasteryRecallPort,
    LabMisconceptionPort,
    LabProgressionPort,
    LabRuntimeDeps,
)
from labs.prompts import LabDefenseReply, LabHintReply
from labs.state import (
    build_baseline_decision_brief,
    build_committed_draft_brief,
    fresh_visual_state,
    parse_phase1_inputs,
    project_lab1_1_workspace_view,
)
from labs.turn_runner import PreparedLabTurn, finalize_lab_turn, prepare_lab_turn

__all__ = [
    "AnchorRequiredError",
    "InvalidLabInputError",
    "LabLockedError",
    "PreparedLabTurn",
    "RealWorldLabService",
    "UnknownLabError",
]


class RealWorldLabService:
    """Orchestrates Anchor Company selection, Lab 1.1 Phase 1/2 state, Trap Card gating, and Decision Briefs."""

    def __init__(
        self,
        *,
        deps: LabRuntimeDeps,
        misconceptions: LabMisconceptionPort,
        mastery: LabMasteryRecallPort,
        progression: LabProgressionPort,
    ) -> None:
        self._deps = deps
        self._misconceptions = misconceptions
        self._mastery = mastery
        self._progression = progression

    @property
    def model_port(self) -> Any:
        return self._deps.model

    def _require_lab(self, lab_id: LabId) -> LabDefinition:
        try:
            return get_lab_definition(lab_id)
        except KeyError as exc:
            raise UnknownLabError(f"Unknown Real-World Lab: {lab_id}") from exc

    def _require_lab1_1_runtime(self, lab_id: LabId) -> LabDefinition:
        lab = self._require_lab(lab_id)
        if lab.lab_id != LAB1_1_ID:
            raise InvalidLabInputError(f"Lab {lab.lab_id} runtime is scheduled for the next milestone.")
        return lab

    def _is_unlocked(self, *, user_id: UserId, lab: LabDefinition) -> tuple[bool, str | None]:
        if self._progression.is_unlock_all(user_id):
            return True, None
        if lab.after_session_id in self._progression.completed_session_ids(user_id):
            return True, None
        label = "Lesson 1.04a" if lab.lab_id == LAB1_1_ID else "Lesson 1.06a"
        return False, f"Finish {label} to unlock {lab.title}."

    def _find_saved_brief(self, *, user_id: UserId, lab_id: LabId, brief_id: str | None) -> DecisionBrief | None:
        if not brief_id:
            return None
        for brief in self._deps.repository.list_decision_briefs(user_id=user_id):
            if brief.brief_id == brief_id and brief.lab_id == lab_id:
                return brief
        return None

    def list_labs(self, *, user_id: UserId) -> LabListResponse:
        """Return Anchor Company selection, Core-8 picker lists (4 starters + all 8), and Lab catalog."""
        library = load_real_world_lab_library()
        anchor = self._deps.repository.get_anchor_company(user_id)
        completed_labs = self._deps.repository.list_completed_lab_ids(user_id=user_id)
        briefs = self._deps.repository.list_decision_briefs(user_id=user_id)
        items: list[LabCatalogItem] = []
        for spec in library.labs:
            lab = get_lab_definition(spec.lab_id)
            unlocked, reason = self._is_unlocked(user_id=user_id, lab=lab)
            sess = self._deps.repository.get_lab_session(user_id=user_id, lab_id=lab.lab_id)
            lab_briefs = [b for b in briefs if b.lab_id == lab.lab_id]
            skipped = bool(sess and sess.visual_state.get("skipped")) or any(
                b.verdict.is_baseline_snapshot for b in lab_briefs
            )
            completed = lab.lab_id in completed_labs
            status = "completed" if completed else (sess.status if sess is not None else "not_started")
            items.append(
                LabCatalogItem(
                    lab=strip_trap_cards_for_client(lab),
                    unlocked=unlocked,
                    offered=unlocked,
                    completed=completed,
                    skipped=skipped and not completed,
                    status=status,
                    locked_reason=reason,
                    latest_brief_id=lab_briefs[-1].brief_id if lab_briefs else None,
                    next_lesson_session_id=LAB1_1_NEXT_SESSION_ID if lab.lab_id == LAB1_1_ID else None,
                )
            )
        return LabListResponse(
            anchor=anchor,
            starter_companies=[to_company_card_view(c) for c in list_starter_companies()],
            all_companies=[to_company_card_view(c) for c in list_all_companies()],
            labs=items,
        )

    def select_anchor(self, *, user_id: UserId, ticker: str) -> AnchorCompanySelection:
        """Persist Anchor Company; on switch, reset active Lab 1.1 session and write neutral baseline."""
        try:
            company = get_company(ticker)
        except KeyError as exc:
            raise InvalidLabInputError(str(exc)) from exc
        prev = self._deps.repository.get_anchor_company(user_id)
        saved = self._deps.repository.save_anchor_company(user_id=user_id, ticker=company.ticker)
        if prev is not None and prev.ticker != company.ticker:
            self._handle_anchor_switch(user_id=user_id, new_ticker=company.ticker)
        return saved

    def _handle_anchor_switch(self, *, user_id: UserId, new_ticker: str) -> None:
        peer = get_contrast_peer(new_ticker, LAB1_1_ID)
        existing = self._deps.repository.get_lab_session(user_id=user_id, lab_id=LAB1_1_ID)
        if existing is not None and existing.status != "completed":
            self._deps.repository.save_lab_session(
                LabSessionState(
                    user_id=user_id, lab_id=LAB1_1_ID, anchor_ticker=new_ticker, peer_ticker=peer,
                    phase="investigate", status="in_progress", visual_state=fresh_visual_state(),
                    draft_brief=None, updated_at=datetime.now(UTC),
                )
            )
        briefs = self._deps.repository.list_decision_briefs(user_id=user_id)
        if not any(b.lab_id == LAB1_1_ID and b.ticker == new_ticker for b in briefs):
            lab11 = get_lab_definition(LAB1_1_ID)
            self._deps.repository.save_decision_brief(
                build_baseline_decision_brief(user_id=user_id, lab=lab11, ticker=new_ticker)
            )

    def skip_lab(self, *, user_id: UserId, lab_id: LabId, ticker: str | None = None) -> DecisionBrief:
        """Record a neutral baseline_snapshot when skipping an optional Lab (rejected on Class-end gates)."""
        lab = self._require_lab(lab_id)
        if lab.is_class_gate:
            raise InvalidLabInputError(f"{lab.title} is a Class-end gate and cannot be skipped.")
        if ticker is not None:
            self.select_anchor(user_id=user_id, ticker=ticker)
        anchor = self._deps.repository.get_anchor_company(user_id)
        if anchor is None:
            raise AnchorRequiredError("Select an Anchor Company before recording a baseline snapshot.")
        baseline = build_baseline_decision_brief(user_id=user_id, lab=lab, ticker=anchor.ticker)
        self._deps.repository.save_decision_brief(baseline)
        peer = get_contrast_peer(anchor.ticker, lab.lab_id)
        existing = self._deps.repository.get_lab_session(user_id=user_id, lab_id=lab.lab_id)
        if existing is None or existing.status != "completed":
            vs = dict(existing.visual_state) if existing is not None else fresh_visual_state(skipped=True)
            vs["skipped"] = True
            self._deps.repository.save_lab_session(
                LabSessionState(
                    user_id=user_id, lab_id=lab.lab_id, anchor_ticker=anchor.ticker, peer_ticker=peer,
                    phase="investigate", status="not_started", visual_state=vs,
                    draft_brief=None, updated_at=datetime.now(UTC),
                )
            )
        return baseline

    def _load_or_init_session(
        self, *, user_id: UserId, lab: LabDefinition
    ) -> tuple[Core8CompanyEntry, Core8CompanyEntry, LabSessionState]:
        unlocked, reason = self._is_unlocked(user_id=user_id, lab=lab)
        if not unlocked:
            raise LabLockedError(lab.lab_id, reason or "Lab is locked.")
        anchor_sel = self._deps.repository.get_anchor_company(user_id)
        if anchor_sel is None:
            raise AnchorRequiredError("Choose your Anchor Company before starting this Lab.")
        anchor = get_company(anchor_sel.ticker)
        peer = get_company(get_contrast_peer(anchor.ticker, lab.lab_id))
        existing = self._deps.repository.get_lab_session(user_id=user_id, lab_id=lab.lab_id)
        if existing is not None and existing.anchor_ticker == anchor.ticker and existing.peer_ticker == peer.ticker:
            if existing.status == "not_started":
                existing = existing.model_copy(update={"status": "in_progress", "updated_at": datetime.now(UTC)})
                self._deps.repository.save_lab_session(existing)
            return anchor, peer, existing
        created = LabSessionState(
            user_id=user_id, lab_id=lab.lab_id, anchor_ticker=anchor.ticker, peer_ticker=peer.ticker,
            phase="investigate", status="in_progress", visual_state=fresh_visual_state(),
            draft_brief=None, updated_at=datetime.now(UTC),
        )
        self._deps.repository.save_lab_session(created)
        return anchor, peer, created

    def start_lab(self, *, user_id: UserId, lab_id: LabId) -> LabWorkspaceView:
        """Start or resume a Real-World Lab for the Learner's active Anchor Company."""
        lab = self._require_lab1_1_runtime(lab_id)
        anchor, peer, session = self._load_or_init_session(user_id=user_id, lab=lab)
        saved_brief = self._find_saved_brief(
            user_id=user_id, lab_id=lab.lab_id, brief_id=session.visual_state.get("saved_brief_id")
        )
        return project_lab1_1_workspace_view(
            lab=lab, anchor=anchor, peer=peer, session=session, saved_brief=saved_brief
        )

    def checkpoint_lab(
        self, *, user_id: UserId, lab_id: LabId, inputs: LabPhase1Inputs | None = None, reopen_phase1: bool = False
    ) -> LabWorkspaceView:
        """Save Phase 1 step inputs or reopen Phase 1 from Phase 2 ('Revise Brief')."""
        lab = self._require_lab1_1_runtime(lab_id)
        anchor, peer, session = self._load_or_init_session(user_id=user_id, lab=lab)
        vs = dict(session.visual_state)
        phase, status = session.phase, session.status
        if reopen_phase1 and session.phase == "defend":
            phase, status, vs["revision_pending"] = "investigate", "in_progress", True
        if inputs is not None:
            vs["phase1_inputs"] = inputs.model_dump(mode="json")
        updated = session.model_copy(
            update={"phase": phase, "status": status, "visual_state": vs, "updated_at": datetime.now(UTC)}
        )
        self._deps.repository.save_lab_session(updated)
        return project_lab1_1_workspace_view(lab=lab, anchor=anchor, peer=peer, session=updated)

    def commit_lab(
        self, *, user_id: UserId, lab_id: LabId, inputs: LabPhase1Inputs | None = None
    ) -> LabWorkspaceView:
        """Lock Phase 1 verdict, 2-3 evidence pills, and falsifier into draft_brief and enter Phase 2 defense."""
        lab = self._require_lab1_1_runtime(lab_id)
        anchor, peer, session = self._load_or_init_session(user_id=user_id, lab=lab)
        vs = dict(session.visual_state)
        active = inputs if inputs is not None else parse_phase1_inputs(vs)
        vs["phase1_inputs"] = active.model_dump(mode="json")
        now = datetime.now(UTC)
        draft = build_committed_draft_brief(
            user_id=user_id, lab=lab, anchor=anchor, peer=peer, session=session, inputs=active, now=now
        )
        vs["revision_pending"] = False
        updated = session.model_copy(
            update={"phase": "defend", "status": "in_progress", "visual_state": vs, "draft_brief": draft, "updated_at": now}
        )
        self._deps.repository.save_lab_session(updated)
        return project_lab1_1_workspace_view(lab=lab, anchor=anchor, peer=peer, session=updated)

    def prepare_turn(self, *, user_id: UserId, lab_id: LabId, message: str) -> PreparedLabTurn:
        """Validate session and prepare either a Phase 1 hint or Phase 2 defense turn."""
        lab = self._require_lab1_1_runtime(lab_id)
        anchor, peer, session = self._load_or_init_session(user_id=user_id, lab=lab)
        return prepare_lab_turn(
            deps=self._deps, user_id=user_id, lab=lab, anchor=anchor, peer=peer, session=session, message=message
        )

    def finalize_turn(self, prepared: PreparedLabTurn, reply: LabHintReply | LabDefenseReply) -> LabWorkspaceView:
        """Finalize a streamed Phase 1 or Phase 2 turn and return the updated client workspace view."""
        return finalize_lab_turn(
            deps=self._deps, misconceptions=self._misconceptions, mastery=self._mastery, prepared=prepared, reply=reply
        )

    def list_briefs(self, *, user_id: UserId) -> list[DecisionBrief]:
        """Return chronological persisted Decision Briefs (including neutral baseline_snapshots)."""
        return self._deps.repository.list_decision_briefs(user_id=user_id)
