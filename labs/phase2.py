"""Server-only Phase 2 defense evaluator: deterministic [ERR] Trap Card gating, [OP] tracking, and advice guard."""

from __future__ import annotations

import re
from collections.abc import Sequence
from dataclasses import dataclass

from core.domain import ConceptId, Paragraph, TrapOutcome, TrapOutcomeStatus
from labs.lab1_2_phase2 import LAB1_2_CONCEPT_LABELS, LAB1_2_TRAP_ERR_REGEX
from labs.library_models import FilingTrapSpec
from labs.models import LabPhase1Verification, LabRemediationNotice

CONCEPT_LABELS: dict[ConceptId, str] = {
    "concept.accounting_identity": "Accounting Identity",
    "concept.three_statement_links": "How the Three Statements Link",
    "concept.income_statement": "Income Statement Structure",
    "concept.accrual_vs_cash": "Accrual Profit vs. Cash Reality",
    "concept.balance_sheet": "Balance Sheet Mechanics",
    "concept.working_capital": "Working Capital & Cash Timing",
    "concept.cash_flow_statement": "Cash Flow Statement & Payout Funding",
    "concept.capex_and_reinvestment": "Capital Expenditures & Free Cash Flow",
    **LAB1_2_CONCEPT_LABELS,
}

_INTERNAL_LEAK_RE = re.compile(r"\s*\([^)]*server-side[^)]*\)", re.IGNORECASE)
_ADVICE_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"\b(you should|i recommend|recommend you)\s+(buy|sell|short|hold)\b", re.IGNORECASE),
    re.compile(r"\b(buy|sell)\s+(the\s+stock|shares|this\s+stock|this\s+company)\b", re.IGNORECASE),
    re.compile(r"\b(strong\s+buy|strong\s+sell|price\s+target|overweight|underweight)\b", re.IGNORECASE),
)

_TRAP_ERR_REGEX: dict[str, tuple[re.Pattern[str], ...]] = {
    "trap.lab1_1.cost.neg_wc_float": (
        re.compile(
            r"negative\s+working\s+capital[^.?!]{0,140}"
            r"(running\s+out\s+of\s+cash|running\s+short\s+of\s+cash|cash\s+shortage|short\s+of\s+cash|"
            r"insolven|bankrupt|cannot\s+pay|can'?t\s+pay|liquidity\s+crisis)",
            re.IGNORECASE,
        ),
        re.compile(
            r"(running\s+out\s+of\s+cash|running\s+short\s+of\s+cash|cash\s+shortage|short\s+of\s+cash|"
            r"cannot\s+pay\s+suppliers|can'?t\s+pay\s+suppliers)[^.?!]{0,140}working\s+capital",
            re.IGNORECASE,
        ),
    ),
    "trap.lab1_1.cmg.buybacks_restricted_cash": (
        re.compile(
            r"(buybacks?|repurchases?|payouts?)\s+(are|were)\s+(fully\s+covered|comfortably\s+covered|within\s+fcf|below\s+fcf)",
            re.IGNORECASE,
        ),
        re.compile(
            r"(buybacks?|repurchases?|payouts?)\s+(did\s+not|do\s+not|don'?t)\s+exceed\s+(headline\s+)?fcf",
            re.IGNORECASE,
        ),
        re.compile(r"ignore\s+restricted\s+cash|restricted\s+cash\s+(does\s+not|doesn'?t)\s+count", re.IGNORECASE),
    ),
    "trap.lab1_1.pg.fcf_payout_treasury_stock": (
        re.compile(
            r"(payouts?|dividends?\s+and\s+buybacks?)\s+(are|were)\s+(comfortably\s+covered|fully\s+covered|below\s+fcf)",
            re.IGNORECASE,
        ),
        re.compile(r"treasury\s+stock\s+is\s+(a\s+|an\s+)?(cash|asset)", re.IGNORECASE),
    ),
    "trap.lab1_1.msft.ai_capex_noncash_gains": (
        re.compile(r"capex\s+is\s+(already\s+)?(in|inside|deducted\s+from)\s+net\s+income", re.IGNORECASE),
        re.compile(r"non-?cash\s+(investment\s+)?gains?\s+(are|is)\s+(real\s+)?cash", re.IGNORECASE),
    ),
    "trap.lab1_1.lly.glp1_wc_rebates_bonds": (
        re.compile(r"(bond|debt)\s+proceeds\s+(are|count\s+as)\s+operating\s+cash", re.IGNORECASE),
        re.compile(r"net\s+income\s+always\s+equals\s+cash", re.IGNORECASE),
    ),
    "trap.lab1_1.nvda.ocf_below_ni_gains_wc": (
        re.compile(r"(equity|investment|mark-to-market)\s+gains?\s+(are|is)\s+(real\s+)?cash", re.IGNORECASE),
        re.compile(r"ocf\s+(exceeds|is\s+above|is\s+higher\s+than)\s+net\s+income", re.IGNORECASE),
    ),
    "trap.lab1_1.xom.dd_cash_vs_payout_drain": (
        re.compile(r"depreciation\s+(creates|generates|is\s+a)\s+(new\s+)?cash(\s+inflow)?", re.IGNORECASE),
        re.compile(
            r"(payouts?|dividends?\s+and\s+buybacks?)\s+(are|were)\s+(fully\s+)?covered\s+by\s+(headline\s+)?fcf",
            re.IGNORECASE,
        ),
    ),
    "trap.lab1_1.dal.noncash_gain_ticket_float": (
        re.compile(r"(non-?cash|equity)\s+gain\s+(is|was)\s+(real\s+)?cash", re.IGNORECASE),
        re.compile(r"air\s+traffic\s+liability\s+is\s+(already\s+)?profit", re.IGNORECASE),
    ),
    **LAB1_2_TRAP_ERR_REGEX,
}


@dataclass(frozen=True)
class MisconceptionHit:
    """One server-side conceptual error hit to write into misconception_ledger."""

    concept_id: ConceptId
    source_id: str
    summary: str
    remediation_session_id: str


@dataclass(frozen=True)
class Phase2Evaluation:
    """Deterministic + model-checked Phase 2 evaluation separating [ERR] blockers from [OP] stress."""

    blockers: list[LabRemediationNotice]
    hits: list[MisconceptionHit]
    triggered_error_traps: list[FilingTrapSpec]
    opinion_traps: list[FilingTrapSpec]

    @property
    def has_concept_errors(self) -> bool:
        return len(self.blockers) > 0


def concept_label(concept_id: ConceptId) -> str:
    """Return a learner-safe plain-English label for a Class 1 concept ID."""
    return CONCEPT_LABELS.get(concept_id, concept_id.removeprefix("concept.").replace("_", " ").title())


def match_deterministic_trap_errors(
    *,
    traps: Sequence[FilingTrapSpec],
    learner_text: str,
) -> list[FilingTrapSpec]:
    """Detect unambiguous [ERR] accounting misconceptions in learner prose for the active company pair."""
    cleaned = " ".join(learner_text.split())
    if not cleaned:
        return []
    matched: list[FilingTrapSpec] = []
    for trap in traps:
        patterns = _TRAP_ERR_REGEX.get(trap.trap_id, ())
        if any(pat.search(cleaned) for pat in patterns):
            matched.append(trap)
    return matched


def evaluate_phase2_turn(
    *,
    lab_id: str,
    verification: LabPhase1Verification,
    active_traps: Sequence[FilingTrapSpec],
    learner_text: str,
    model_error_trap_ids: Sequence[str] = (),
) -> Phase2Evaluation:
    """Combine deterministic Phase 1 mismatches, prose [ERR] Trap Cards, and LLM-flagged [ERR] IDs."""
    by_id = {trap.trap_id: trap for trap in active_traps}
    triggered: dict[str, FilingTrapSpec] = {}
    for trap in match_deterministic_trap_errors(traps=active_traps, learner_text=learner_text):
        triggered[trap.trap_id] = trap
    for raw_id in model_error_trap_ids:
        base_id = raw_id.removesuffix(".err").removesuffix(".op")
        if base_id in by_id:
            triggered[base_id] = by_id[base_id]

    blockers_by_concept: dict[str, LabRemediationNotice] = {}
    hits: list[MisconceptionHit] = []

    for mismatch in verification.mismatches:
        hits.append(
            MisconceptionHit(
                concept_id=mismatch.concept_id,
                source_id=f"{lab_id}:{mismatch.check_id}",
                summary=mismatch.expected_hint,
                remediation_session_id=mismatch.remediation_session_id,
            )
        )
        if mismatch.concept_id not in blockers_by_concept:
            blockers_by_concept[mismatch.concept_id] = LabRemediationNotice(
                concept_id=mismatch.concept_id,
                concept_label=concept_label(mismatch.concept_id),
                remediation_session_id=mismatch.remediation_session_id,
                lesson_href=f"/learn/{mismatch.remediation_session_id}",
                summary=mismatch.expected_hint,
                status="active",
            )

    for trap in triggered.values():
        hits.append(
            MisconceptionHit(
                concept_id=trap.concept_id,
                source_id=f"{lab_id}:{trap.trap_id}",
                summary=trap.deterministic_truth,
                remediation_session_id=trap.remediation_session_id,
            )
        )
        blockers_by_concept[trap.concept_id] = LabRemediationNotice(
            concept_id=trap.concept_id,
            concept_label=concept_label(trap.concept_id),
            remediation_session_id=trap.remediation_session_id,
            lesson_href=f"/learn/{trap.remediation_session_id}",
            summary=trap.deterministic_truth,
            status="active",
        )

    return Phase2Evaluation(
        blockers=list(blockers_by_concept.values()),
        hits=hits,
        triggered_error_traps=list(triggered.values()),
        opinion_traps=list(active_traps),
    )


def sanitize_lab_paragraphs(paragraphs: Sequence[Paragraph]) -> list[Paragraph]:
    """Strip any stray buy/sell investment-advice language from Lab tutor replies (defense in depth)."""
    cleaned: list[Paragraph] = []
    for para in paragraphs:
        text = " ".join(para.text.split()).strip()
        if not text:
            continue
        for pat in _ADVICE_PATTERNS:
            if pat.search(text):
                text = pat.sub("weigh the cash-flow evidence without buy or sell advice", text)
        text = " ".join(_INTERNAL_LEAK_RE.sub("", text).split()).strip()
        if not text:
            continue
        cleaned.append(para.model_copy(update={"text": text}))
    return cleaned


def build_final_trap_outcomes(
    *,
    active_traps: Sequence[FilingTrapSpec],
    had_prior_error_traps: set[str],
    stress_questions_asked: int,
) -> list[TrapOutcome]:
    """Assemble auditable TrapOutcome records attached to the completed DecisionBrief."""
    outcomes: list[TrapOutcome] = []
    for trap in active_traps:
        err_card, op_card = trap.to_trap_cards()
        err_status: TrapOutcomeStatus = "resolved" if trap.trap_id in had_prior_error_traps else "clear"
        outcomes.append(
            TrapOutcome(
                trap_id=err_card.trap_id,
                concept_id=err_card.concept_id,
                severity="concept_error",
                status=err_status,
                note=(
                    "Concept misconception corrected and verified after revision."
                    if err_status == "resolved"
                    else "Filing and statement mechanics verified cleanly against the filing."
                ),
            )
        )
        outcomes.append(
            TrapOutcome(
                trap_id=op_card.trap_id,
                concept_id=op_card.concept_id,
                severity="opinion_stress",
                status="opinion_challenged" if stress_questions_asked > 0 else "clear",
                note=(
                    "Learner defended their judgment against the key filing counterweight."
                    if stress_questions_asked > 0
                    else "Judgment recorded with explicit falsifier."
                ),
            )
        )
    return outcomes
