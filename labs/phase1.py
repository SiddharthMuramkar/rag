"""Deterministic Lab 1.1 (Follow the Cash) 4-step Phase 1 verifier (1_00-1_04a firewall)."""

from __future__ import annotations

from labs.lab1_1_data import (
    LAB1_1_AFTER_SESSION_ID,
    LAB1_1_CLINIC_CORRECT_OPTION,
    LAB1_1_CLINIC_OPTIONS,
    LAB1_1_CLINIC_TIEBACK_PROMPT,
    LAB1_1_ID,
    LAB1_1_NEXT_SESSION_ID,
    LAB1_1_REQUIRED_TAG_LINES,
    LAB1_1_VERDICT_OPTIONS,
    build_lab1_1_workspace_data,
    format_pct,
    format_usd_millions,
    to_company_card_view,
)
from labs.library import verify_company_lab1_1
from labs.library_models import Core8CompanyEntry
from labs.models import (
    LabPhase1Inputs,
    LabPhase1Verification,
    LabStepCheckItem,
)

_MIN_FALSIFIER_CHARS = 12


def _within_tolerance(actual: float | None, expected: float) -> bool:
    if actual is None:
        return False
    tol = max(1.0, abs(expected) * 0.01)
    return abs(actual - expected) <= tol


def verify_lab1_1_phase1(
    *,
    anchor: Core8CompanyEntry,
    peer: Core8CompanyEntry,
    inputs: LabPhase1Inputs,
) -> LabPhase1Verification:
    """Deterministically verify all four Lab 1.1 Phase 1 steps against core/finance/lab_checks.py."""
    data = build_lab1_1_workspace_data(anchor=anchor, peer=peer)
    chk = verify_company_lab1_1(anchor)
    valid_pill_paths = {p.computed_path for p in data.available_evidence_pills}

    tagged = set(inputs.tagged_line_ids)
    step1_ok = all(line_id in tagged for line_id in LAB1_1_REQUIRED_TAG_LINES)

    fcf_ok = _within_tolerance(inputs.user_headline_fcf, chk.headline_fcf)
    payout_ok = inputs.user_payout_exceeds_fcf is chk.payout_exceeds_fcf
    cash_ok = _within_tolerance(inputs.user_cash_reconciled_total, chk.bs_cash_and_restricted)
    clinic_ok = inputs.clinic_tieback_choice == LAB1_1_CLINIC_CORRECT_OPTION

    verdict_ok = inputs.primary_call in LAB1_1_VERDICT_OPTIONS
    unique_selected = list(dict.fromkeys(inputs.selected_evidence_paths))
    pills_ok = 2 <= len(unique_selected) <= 3 and all(p in valid_pill_paths for p in unique_selected)
    falsifier_ok = len(" ".join(inputs.falsifier.split())) >= _MIN_FALSIFIER_CHARS

    checks = [
        LabStepCheckItem(
            check_id="spot_filing_lines",
            step=1,
            label="Spot core cash-bridge lines in the 10-K",
            passed=step1_ok,
            expected_hint=(
                "Tag Net Income, Operating Cash Flow, Capital Expenditures, and Ending Cash & Restricted Cash."
            ),
            concept_id="concept.three_statement_links",
            remediation_session_id="session.1_04_cashflow_statements",
        ),
        LabStepCheckItem(
            check_id="headline_fcf",
            step=2,
            label="Compute Headline Free Cash Flow (OCF - CapEx)",
            passed=fcf_ok,
            expected_hint=(
                f"Subtract Capital Expenditures ({format_usd_millions(chk.capex)}) from Operating Cash Flow "
                f"({format_usd_millions(chk.operating_cash_flow)}) to reach {format_usd_millions(chk.headline_fcf)}."
            ),
            concept_id="concept.capex_and_reinvestment",
            remediation_session_id="session.1_04_cashflow_statements",
        ),
        LabStepCheckItem(
            check_id="payout_funding",
            step=2,
            label="Check whether Dividends + Buybacks exceed Headline FCF",
            passed=payout_ok,
            expected_hint=(
                f"Compare total payouts ({format_usd_millions(chk.total_shareholder_payout)}) against Headline FCF "
                f"({format_usd_millions(chk.headline_fcf)}), not pre-CapEx OCF."
            ),
            concept_id="concept.cash_flow_statement",
            remediation_session_id="session.1_04a_cashflow_statements_illustrations",
        ),
        LabStepCheckItem(
            check_id="cash_reconciliation",
            step=2,
            label="Reconcile Balance Sheet Cash + Restricted Cash to Ending Cash Flow",
            passed=cash_ok,
            expected_hint=(
                f"Add Balance Sheet cash ({format_usd_millions(anchor.latest_balance_sheet.cash)}) and "
                f"restricted cash ({format_usd_millions(anchor.latest_balance_sheet.restricted_cash)}) "
                f"to match Cash Flow ending cash ({format_usd_millions(chk.cf_ending_cash_and_restricted)})."
            ),
            concept_id="concept.three_statement_links",
            remediation_session_id="session.1_04_cashflow_statements",
        ),
        LabStepCheckItem(
            check_id="clinic_tieback",
            step=2,
            label="Tie cash reality back to the neighborhood clinic",
            passed=clinic_ok,
            expected_hint="Connect profit vs. cash gaps to payment timing (working capital) and non-cash items.",
            concept_id="concept.accrual_vs_cash",
            remediation_session_id="session.1_02_income_statements",
        ),
        LabStepCheckItem(
            check_id="commit_verdict_and_pills",
            step=3,
            label="Commit a concrete verdict pinned to 2-3 verified figures",
            passed=verdict_ok and pills_ok,
            expected_hint="Pick Cash-Backed, Mixed — Watch Closely, or Cash Mirage and pin 2 to 3 computed metrics.",
            concept_id="concept.cash_flow_statement",
            remediation_session_id="session.1_04a_cashflow_statements_illustrations",
        ),
        LabStepCheckItem(
            check_id="state_falsifier",
            step=4,
            label="State what fact or number would change your mind",
            passed=falsifier_ok,
            expected_hint="Write 1 to 2 plain-English sentences naming the concrete shift that would change your call.",
            concept_id="concept.accrual_vs_cash",
            remediation_session_id="session.1_04a_cashflow_statements_illustrations",
        ),
    ]

    mismatches = [c for c in checks if not c.passed]
    return LabPhase1Verification(
        all_passed=len(mismatches) == 0,
        step1_passed=step1_ok,
        step2_passed=fcf_ok and payout_ok and cash_ok and clinic_ok,
        step3_passed=verdict_ok and pills_ok,
        step4_passed=falsifier_ok,
        checks=checks,
        mismatches=mismatches,
    )


__all__ = [
    "LAB1_1_AFTER_SESSION_ID",
    "LAB1_1_CLINIC_CORRECT_OPTION",
    "LAB1_1_CLINIC_OPTIONS",
    "LAB1_1_CLINIC_TIEBACK_PROMPT",
    "LAB1_1_ID",
    "LAB1_1_NEXT_SESSION_ID",
    "LAB1_1_REQUIRED_TAG_LINES",
    "LAB1_1_VERDICT_OPTIONS",
    "build_lab1_1_workspace_data",
    "format_pct",
    "format_usd_millions",
    "to_company_card_view",
    "verify_lab1_1_phase1",
]
