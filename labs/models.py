"""Client-safe Pydantic models for Real-World Lab workspaces, Phase 1 steps, and API views (never Trap Cards)."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from core.domain import (
    AnchorCompanySelection,
    BriefId,
    ConceptId,
    DecisionBrief,
    EvidencePill,
    LabClientView,
    LabPhase,
    LabSessionState,
    LabSessionStatus,
    Paragraph,
    SessionId,
    TickerSymbol,
)
from core.domain.visuals import VisualSurfaceSnapshot
from labs.filing_models import CompanyArchetype
from labs.models_screen import (
    Lab12ClientScreenParams as Lab12ClientScreenParams,
)
from labs.models_screen import (
    LabCarryoverContext as LabCarryoverContext,
)
from labs.models_screen import (
    LabCarryoverSource as LabCarryoverSource,
)

LabStatementKind = Literal["income_statement", "balance_sheet", "cash_flow"]
LabMetricTone = Literal["positive", "caution", "danger", "neutral"]
LabTurnRole = Literal["learner", "tutor"]
LabCallSiteTag = Literal["tutor", "tutor_deep"]
LabBlockerStatus = Literal["active", "resolved"]


class CompanyCardView(BaseModel):
    """Client-safe Core-8 company summary shown in the Anchor Company onboarding picker and Lab header."""

    model_config = ConfigDict(extra="forbid")

    ticker: TickerSymbol
    name: str = Field(min_length=1)
    archetype: CompanyArchetype
    sector: str = Field(min_length=1)
    is_starter: bool
    starter_order: int | None = None
    complexity_note: str | None = None
    fiscal_year_label: str = Field(min_length=1)
    filing_date: str = Field(min_length=1)
    accession_number: str = Field(min_length=1)
    edgar_url: str = Field(min_length=1)
    units_note: str = Field(min_length=1)
    contrast_peer_1_1: TickerSymbol
    contrast_peer_1_2: TickerSymbol


class LabFilingLine(BaseModel):
    """One structured, taggable SEC Form 10-K filing row displayed across Anchor Company and contrast peer."""

    model_config = ConfigDict(extra="forbid")

    line_id: str = Field(min_length=1)
    statement: LabStatementKind
    label: str = Field(min_length=1)
    anchor_value: float
    peer_value: float
    formatted_anchor: str = Field(min_length=1)
    formatted_peer: str = Field(min_length=1)
    computed_path: str = Field(pattern=r"^/computed/[A-Za-z0-9_~.-]+(?:/[A-Za-z0-9_~.-]+)*$")
    taggable: bool = True
    required_tag: bool = False
    filing_ref: str | None = None


class LabComputedMetric(BaseModel):
    """One deterministic /computed/* metric paired across Anchor Company and contrast peer."""

    model_config = ConfigDict(extra="forbid")

    path: str = Field(pattern=r"^/computed/[A-Za-z0-9_~.-]+(?:/[A-Za-z0-9_~.-]+)*$")
    label: str = Field(min_length=1)
    value: float | None = None
    formatted_value: str = Field(min_length=1)
    peer_value: float | None = None
    peer_formatted_value: str | None = None
    tone: LabMetricTone = "neutral"


class ClinicTiebackOption(BaseModel):
    """One plain-English choice in the brief neighborhood-clinic tie-back check inside Lab 1.1."""

    model_config = ConfigDict(extra="forbid")

    option_id: str = Field(min_length=1)
    label: str = Field(min_length=1)


class LabPhase1Inputs(BaseModel):
    """Learner inputs across the four deterministic Phase 1 steps (Investigate & Commit)."""

    model_config = ConfigDict(extra="forbid")

    step: Literal[1, 2, 3, 4] = 1
    tagged_line_ids: list[str] = Field(default_factory=list)
    user_headline_fcf: float | None = None
    user_payout_exceeds_fcf: bool | None = None
    user_cash_reconciled_total: float | None = None
    clinic_tieback_choice: str | None = None
    primary_call: str | None = None
    secondary_call: str | None = None
    selected_evidence_paths: list[str] = Field(default_factory=list)
    falsifier: str = ""
    stress_shock_pct: float = Field(default=-20.0, ge=-30.0, le=0.0)
    include_lease_basis_b: bool = True
    capitalize_rd: bool = True
    rd_amort_life_years: int | None = Field(default=None, ge=1, le=20)
    deduct_sbc_from_fcf: bool = True
    user_basis_b_roic_pct: float | None = None
    user_all_in_coverage: float | None = None
    user_stressed_all_in_coverage: float | None = None
    user_stress_breaks_coverage: bool | None = None
    screen_diagnostic_choice: str | None = None


class LabStepCheckItem(BaseModel):
    """Deterministic verification outcome for a single Phase 1 check."""

    model_config = ConfigDict(extra="forbid")

    check_id: str = Field(min_length=1)
    step: Literal[1, 2, 3, 4]
    label: str = Field(min_length=1)
    passed: bool
    expected_hint: str = Field(min_length=1)
    concept_id: ConceptId
    remediation_session_id: SessionId


class LabPhase1Verification(BaseModel):
    """Deterministic verification summary across all four Phase 1 steps."""

    model_config = ConfigDict(extra="forbid")

    all_passed: bool
    step1_passed: bool
    step2_passed: bool
    step3_passed: bool
    step4_passed: bool
    checks: list[LabStepCheckItem] = Field(default_factory=list)
    mismatches: list[LabStepCheckItem] = Field(default_factory=list)


class LabConversationTurn(BaseModel):
    """One persisted Tutor or Learner turn in the Real-World Lab right pane."""

    model_config = ConfigDict(extra="forbid")

    turn_id: str = Field(min_length=1)
    role: LabTurnRole
    phase: LabPhase
    paragraphs: list[Paragraph] = Field(default_factory=list)
    created_at: datetime
    call_site: LabCallSiteTag | None = None


class LabRemediationNotice(BaseModel):
    """Client-safe Phase 2 conceptual blocker linking directly back to the relevant Class 1 Lesson."""

    model_config = ConfigDict(extra="forbid")

    concept_id: ConceptId
    concept_label: str = Field(min_length=1)
    remediation_session_id: SessionId
    lesson_href: str = Field(min_length=1)
    summary: str = Field(min_length=1)
    status: LabBlockerStatus = "active"


class LabWorkspaceData(BaseModel):
    """Pure deterministic workspace rows, computed metrics, and Lab prompt metadata."""

    model_config = ConfigDict(extra="forbid")

    filing_lines: list[LabFilingLine]
    computed_metrics: list[LabComputedMetric]
    available_evidence_pills: list[EvidencePill]
    verdict_options: list[str]
    primary_verdict_label: str = "Verdict"
    secondary_verdict_label: str | None = None
    secondary_verdict_options: list[str] = Field(default_factory=list)
    clinic_tieback_prompt: str
    clinic_tieback_options: list[ClinicTiebackOption]
    required_tag_line_ids: list[str]
    screen_params: Lab12ClientScreenParams | None = None


class LabWorkspaceView(BaseModel):
    """Complete client-safe Real-World Lab workspace snapshot (guaranteed never to contain Trap Cards)."""

    model_config = ConfigDict(extra="forbid")

    lab: LabClientView
    anchor: CompanyCardView
    peer: CompanyCardView
    session: LabSessionState
    filing_lines: list[LabFilingLine]
    computed_metrics: list[LabComputedMetric]
    available_evidence_pills: list[EvidencePill]
    verdict_options: list[str]
    primary_verdict_label: str = "Verdict"
    secondary_verdict_label: str | None = None
    secondary_verdict_options: list[str] = Field(default_factory=list)
    clinic_tieback_prompt: str
    clinic_tieback_options: list[ClinicTiebackOption]
    required_tag_line_ids: list[str]
    screen_params: Lab12ClientScreenParams | None = None
    carryover: LabCarryoverContext | None = None
    phase1_inputs: LabPhase1Inputs
    phase1_verification: LabPhase1Verification
    turns: list[LabConversationTurn] = Field(default_factory=list)
    active_blockers: list[LabRemediationNotice] = Field(default_factory=list)
    stress_questions_asked: int = Field(default=0, ge=0)
    ready_to_save_brief: bool = False
    saved_brief: DecisionBrief | None = None
    can_revise_brief: bool = False
    next_lesson_session_id: SessionId | None = None
    visual_surface: VisualSurfaceSnapshot | None = None


class LabCatalogItem(BaseModel):
    """One Real-World Lab availability card returned by GET /api/labs."""

    model_config = ConfigDict(extra="forbid")

    lab: LabClientView
    unlocked: bool
    offered: bool
    completed: bool
    skipped: bool
    status: LabSessionStatus
    locked_reason: str | None = None
    latest_brief_id: BriefId | None = None
    next_lesson_session_id: SessionId | None = None


class LabListResponse(BaseModel):
    """Curated Core-8 Anchor Company picker data and Lab availability list returned by GET /api/labs."""

    model_config = ConfigDict(extra="forbid")

    anchor: AnchorCompanySelection | None = None
    starter_companies: list[CompanyCardView]
    all_companies: list[CompanyCardView]
    labs: list[LabCatalogItem]
