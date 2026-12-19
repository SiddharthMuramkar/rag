"""Deterministic Lab 1.2 (First-Pass Stock Screen) 4-step Phase 1 verifier against core/finance/lab_screen.py."""

from __future__ import annotations

from labs.lab1_1_data import format_pct
from labs.lab1_2_data import (
    LAB1_2_DIAGNOSTIC_CORRECT_OPTION,
    LAB1_2_LENDER_VERDICTS,
    LAB1_2_OWNER_VERDICTS,
    LAB1_2_REQUIRED_TAG_LINES,
    build_lab1_2_workspace_data,
    format_multiple,
)
from labs.library import verify_company_lab1_2
from labs.library_models import Core8CompanyEntry
from labs.models import (
    LabPhase1Inputs,
    LabPhase1Verification,
    LabStepCheckItem,
)

_MIN_FALSIFIER_CHARS = 12


def _within_ratio_tolerance(actual: float | None, expected: float | None) -> bool:
    if actual is None or expected is None:
        return False
    tol = max(0.5, abs(expected) * 0.02)
    return abs(actual - expected) <= tol


def verify_lab1_2_phase1(
    *,
    anchor: Core8CompanyEntry,
    peer: Core8CompanyEntry,
    inputs: LabPhase1Inputs,
) -> LabPhase1Verification:
    """Deterministically verify all four Lab 1.2 Phase 1 steps against audited -20% screen outputs."""
    data = build_lab1_2_workspace_data(anchor=anchor, peer=peer, inputs=inputs)
    # Canonical -20% revenue shock check required by SPEC §7.2 (independent of exploratory slider position).
    res = verify_company_lab1_2(anchor, shock_pct=-20.0, rd_amort_life=inputs.rd_amort_life_years)
    valid_pill_paths = {p.computed_path for p in data.available_evidence_pills}

    tagged = set(inputs.tagged_line_ids)
    step1_ok = all(line_id in tagged for line_id in LAB1_2_REQUIRED_TAG_LINES)

    roic_expected = res.basis_b_roic_after_tax_pct
    roic_ok = _within_ratio_tolerance(inputs.user_basis_b_roic_pct, roic_expected) or (
        res.rd_adjusted_roic_after_tax_pct is not None
        and _within_ratio_tolerance(inputs.user_basis_b_roic_pct, res.rd_adjusted_roic_after_tax_pct)
    )
    all_in_cov_ok = _within_ratio_tolerance(inputs.user_all_in_coverage, res.all_in_interest_coverage)
    stressed_cov_ok = _within_ratio_tolerance(
        inputs.user_stressed_all_in_coverage,
        res.stressed_all_in_interest_coverage,
    )
    expected_breaks = bool(res.stress_breaks_all_in_coverage)
    breaks_ok = inputs.user_stress_breaks_coverage is expected_breaks
    diag_ok = inputs.screen_diagnostic_choice == LAB1_2_DIAGNOSTIC_CORRECT_OPTION

    lender_ok = inputs.primary_call in LAB1_2_LENDER_VERDICTS
    owner_ok = inputs.secondary_call in LAB1_2_OWNER_VERDICTS
    unique_selected = list(dict.fromkeys(inputs.selected_evidence_paths))
    pills_ok = 2 <= len(unique_selected) <= 3 and all(p in valid_pill_paths for p in unique_selected)
    falsifier_ok = len(" ".join(inputs.falsifier.split())) >= _MIN_FALSIFIER_CHARS

    roic_hint = (
        f"Compute Basis B After-Tax ROIC ({format_pct(res.basis_b_roic_after_tax_pct)})"
        + (
            f" or R&D-adjusted ROIC ({format_pct(res.rd_adjusted_roic_after_tax_pct)})"
            if res.rd_adjusted_roic_after_tax_pct is not None
            else ""
        )
        + " including ASC 842 operating and hidden finance leases without double-counting."
    )

    checks = [
        LabStepCheckItem(
            check_id="spot_screen_lines",
            step=1,
            label="Spot core profitability, lease, interest, and cash lines in the 10-K",
            passed=step1_ok,
            expected_hint=(
                "Tag Operating Income (EBIT), ASC 842 Operating Lease Liabilities, "
                "Gross Interest Expense, and Cash & Short-Term Investments."
            ),
            concept_id="concept.rd_and_lease_capitalization",
            remediation_session_id="session.1_05_accounting_inconsistencies",
        ),
        LabStepCheckItem(
            check_id="basis_b_roic",
            step=2,
            label="Verify Basis B (or R&D-adjusted) After-Tax ROIC",
            passed=roic_ok,
            expected_hint=roic_hint,
            concept_id="concept.roe_and_roic",
            remediation_session_id="session.1_06a_financial_ratios_illustrations",
        ),
        LabStepCheckItem(
            check_id="all_in_coverage",
            step=2,
            label="Verify baseline All-In Interest Coverage (including leases & capitalized interest)",
            passed=all_in_cov_ok,
            expected_hint=(
                f"Divide lease-adjusted EBIT by all-in interest (gross + capitalized + imputed lease interest) "
                f"to get {format_multiple(res.all_in_interest_coverage)}."
            ),
            concept_id="concept.accounting_ratios",
            remediation_session_id="session.1_06_financial_ratios",
        ),
        LabStepCheckItem(
            check_id="stressed_all_in_coverage",
            step=2,
            label="Verify -20% revenue-shock Stressed All-In Interest Coverage",
            passed=stressed_cov_ok,
            expected_hint=(
                f"Under a -20% revenue shock, all-in interest coverage moves to "
                f"{format_multiple(res.stressed_all_in_interest_coverage)}."
            ),
            concept_id="concept.accounting_ratios",
            remediation_session_id="session.1_06a_financial_ratios_illustrations",
        ),
        LabStepCheckItem(
            check_id="stress_breaks_coverage",
            step=2,
            label="Determine whether a -20% revenue shock breaks all-in interest coverage (< 1.0x)",
            passed=breaks_ok,
            expected_hint=(
                f"At {format_multiple(res.stressed_all_in_interest_coverage)} stressed coverage, a -20% shock "
                f"{'breaks' if expected_breaks else 'does not break'} all-in interest coverage (< 1.0x)."
            ),
            concept_id="concept.accounting_ratios",
            remediation_session_id="session.1_06a_financial_ratios_illustrations",
        ),
        LabStepCheckItem(
            check_id="lender_owner_diagnostic",
            step=2,
            label="Separate the Lender downside screen from the Owner return screen",
            passed=diag_ok,
            expected_hint=(
                "Lenders weigh downside debt-service cushion under stress; owners weigh after-tax ROIC, "
                "reinvestment durability, and SBC-adjusted free cash flow."
            ),
            concept_id="concept.roe_and_roic",
            remediation_session_id="session.1_06_financial_ratios",
        ),
        LabStepCheckItem(
            check_id="commit_dual_verdicts_and_pills",
            step=3,
            label="Commit both Lender and Owner verdicts pinned to 2-3 verified figures",
            passed=lender_ok and owner_ok and pills_ok,
            expected_hint=(
                "Pick one Lender verdict (Safe Cushion, Watch Leverage, or Fragile Credit), "
                "one Owner verdict (Watchlist, Dig Deeper, or Pass), and 2 to 3 computed metrics."
            ),
            concept_id="concept.accounting_ratios",
            remediation_session_id="session.1_06a_financial_ratios_illustrations",
        ),
        LabStepCheckItem(
            check_id="state_falsifier",
            step=4,
            label="State what fact or number would change your Lender or Owner call",
            passed=falsifier_ok,
            expected_hint="Write 1 to 2 plain-English sentences naming the concrete shift that would change your call.",
            concept_id="concept.roe_and_roic",
            remediation_session_id="session.1_06a_financial_ratios_illustrations",
        ),
    ]

    mismatches = [c for c in checks if not c.passed]
    return LabPhase1Verification(
        all_passed=len(mismatches) == 0,
        step1_passed=step1_ok,
        step2_passed=roic_ok and all_in_cov_ok and stressed_cov_ok and breaks_ok and diag_ok,
        step3_passed=lender_ok and owner_ok and pills_ok,
        step4_passed=falsifier_ok,
        checks=checks,
        mismatches=mismatches,
    )
