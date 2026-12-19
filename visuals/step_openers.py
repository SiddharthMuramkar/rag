"""Deterministic Class 1 step-opener registry keyed by (session_id, rung, starter_macro)."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from core.domain.visuals import VisualEnvelope, VisualSurfaceSnapshot
from visuals.envelopes import snapshot_to_envelopes
from visuals.macros import build_macro_snapshot


class UnknownStepOpenerError(KeyError):
    """Raised when no deterministic step opener matches (session_id, rung, starter_macro)."""


@dataclass(frozen=True)
class StepOpenerSpec:
    """Deterministic starter @macro configuration for a Class 1 (session_id, rung) step."""

    session_id: str
    rung: int
    starter_macro: str
    scene_id: str
    params: Mapping[str, Any]
    single_company_only: bool = True


def _clinic(
    cash: float,
    loan: float,
    sales: float,
    billed: float,
    opex: float,
    equip: float,
    *,
    var: float = 0.0,
    collect: bool = False,
) -> dict[str, Any]:
    return {
        "starting_cash": cash,
        "bank_loan": loan,
        "cash_sales": sales,
        "billed_invoice": billed,
        "variable_costs": var,
        "operating_expenses": opex,
        "equipment_purchase": equip,
        "collect_invoice": collect,
    }


def _stmt(company: str, compare: str = "NONE", delta: float = 0.0) -> dict[str, Any]:
    return {"company": company, "compare_with": compare, "revenue_delta_pct": delta}


def _accrual(mode: str, equip: float, lag: int = 1) -> dict[str, Any]:
    return {"view_mode": mode, "upfront_equipment": equip, "collection_lag_quarters": lag}


def _sorter(preset: str) -> dict[str, Any]:
    return {"preset": preset, "assignments": {}}


def _cleanup(company: str, life: int = 5, *, post_asc842: bool = True) -> dict[str, Any]:
    return {"company": company, "amort_life": life, "post_asc842": post_asc842}


def _ratio(company: str, shock: float = 0.0, bump: float = 0.0) -> dict[str, Any]:
    return {"company": company, "revenue_shock_pct": shock, "interest_rate_bump_bps": bump}


_SpecRow = tuple[str, int, str, str, dict[str, Any], bool]

_ROWS: tuple[_SpecRow, ...] = (
    # 1_00: Accounting Preview (zero SEC filings, Neighborhood Clinic only)
    ("session.1_00_preview", 1, "clinic_scenario", "opening_day_identity", _clinic(50000, 30000, 0, 0, 0, 0), True),
    (
        "session.1_00_preview",
        2,
        "clinic_scenario",
        "invoice_collection",
        _clinic(50000, 30000, 0, 1000, 0, 12000),
        True,
    ),
    (
        "session.1_00_preview",
        3,
        "clinic_scenario",
        "three_question_preview",
        _clinic(50000, 30000, 1000, 0, 0, 12000, collect=True),
        True,
    ),
    # 1_01: Financial Statements Overview
    (
        "session.1_01_financial_statements_overview",
        1,
        "clinic_scenario",
        "snapshot_vs_flow",
        _clinic(100000, 0, 10000, 20000, 12000, 18000),
        True,
    ),
    ("session.1_01_financial_statements_overview", 2, "statement_sorter", "ko_statement_sort", _sorter("KO"), True),
    ("session.1_01_financial_statements_overview", 3, "three_statements", "ko_fy2019_bridge", _stmt("KO"), True),
    # 1_02: Income Statements
    (
        "session.1_02_income_statements",
        1,
        "clinic_scenario",
        "clinic_month1_pnl",
        _clinic(100000, 0, 75000, 45000, 44000, 0, var=36000),
        True,
    ),
    ("session.1_02_income_statements", 2, "accrual_vs_cash", "clinic_accrual_timing", _accrual("grouped", 15000), True),
    ("session.1_02_income_statements", 3, "three_statements", "ko_fy2019_is", _stmt("KO"), True),
    # 1_02a: Income Statements Illustrations (single PTON R1-R2; contrast KO R3)
    ("session.1_02a_income_statements_illustrations", 1, "three_statements", "pton_fy2019_is", _stmt("PTON"), True),
    (
        "session.1_02a_income_statements_illustrations",
        2,
        "three_statements",
        "pton_margin_stress",
        _stmt("PTON", delta=20.0),
        True,
    ),
    (
        "session.1_02a_income_statements_illustrations",
        3,
        "three_statements",
        "pton_vs_ko_is",
        _stmt("PTON", "KO"),
        False,
    ),
    # 1_03: Balance Sheets
    (
        "session.1_03_balance_sheets",
        1,
        "clinic_scenario",
        "clinic_bs_snapshot",
        _clinic(100000, 80000, 10000, 28000, 12000, 120000),
        True,
    ),
    (
        "session.1_03_balance_sheets",
        2,
        "clinic_scenario",
        "clinic_dep_wc",
        _clinic(100000, 80000, 10000, 40000, 20000, 100000),
        True,
    ),
    ("session.1_03_balance_sheets", 3, "three_statements", "ko_fy2019_bs", _stmt("KO"), True),
    # 1_03a: Balance Sheets Illustrations (single PTON R1-R2; contrast NFLX R3)
    ("session.1_03a_balance_sheets_illustrations", 1, "three_statements", "pton_fy2019_bs", _stmt("PTON"), True),
    ("session.1_03a_balance_sheets_illustrations", 2, "statement_sorter", "nflx_bs_sort", _sorter("NFLX"), True),
    (
        "session.1_03a_balance_sheets_illustrations",
        3,
        "three_statements",
        "pton_vs_nflx_bs",
        _stmt("PTON", "NFLX"),
        False,
    ),
    # 1_04: Cash Flow Statements
    (
        "session.1_04_cashflow_statements",
        1,
        "clinic_scenario",
        "clinic_cf_bridge",
        _clinic(100000, 80000, 10000, 25000, 17000, 120000),
        True,
    ),
    ("session.1_04_cashflow_statements", 2, "accrual_vs_cash", "clinic_ocf_fcf", _accrual("waterfall", 20000), True),
    ("session.1_04_cashflow_statements", 3, "three_statements", "ko_fy2019_cf", _stmt("KO"), True),
    # 1_04a: Cash Flow Statements Illustrations (single NFLX R1-R2; contrast KO R3)
    ("session.1_04a_cashflow_statements_illustrations", 1, "three_statements", "nflx_content_gap", _stmt("NFLX"), True),
    (
        "session.1_04a_cashflow_statements_illustrations",
        2,
        "statement_sorter",
        "lifecycle_cf_sort",
        _sorter("NFLX"),
        True,
    ),
    (
        "session.1_04a_cashflow_statements_illustrations",
        3,
        "three_statements",
        "nflx_vs_ko_cf",
        _stmt("NFLX", "KO"),
        False,
    ),
    # 1_05: Accounting Inconsistencies
    ("session.1_05_accounting_inconsistencies", 1, "accounting_cleanup", "rd_paradox", _cleanup("AMGN", 5), True),
    (
        "session.1_05_accounting_inconsistencies",
        2,
        "accounting_cleanup",
        "cleanup_sandbox",
        _cleanup("AMGN", 5, post_asc842=False),
        True,
    ),
    ("session.1_05_accounting_inconsistencies", 3, "accounting_cleanup", "four_cleanups", _cleanup("JWN", 5), True),
    # 1_05a: Accounting Inconsistencies Illustrations (single AMGN R1-R2; contrast JWN R3)
    (
        "session.1_05a_accounting_inconsistencies_illustrations",
        1,
        "accounting_cleanup",
        "amgen_rd_open",
        _cleanup("AMGN", 10),
        True,
    ),
    (
        "session.1_05a_accounting_inconsistencies_illustrations",
        2,
        "accounting_cleanup",
        "amgen_rd_life",
        _cleanup("AMGN", 10),
        True,
    ),
    (
        "session.1_05a_accounting_inconsistencies_illustrations",
        3,
        "accounting_cleanup",
        "jwn_post_asc842",
        _cleanup("JWN", 5),
        False,
    ),
    # 1_06: Financial Ratios
    ("session.1_06_financial_ratios", 1, "ratio_stress", "ko_four_families", _ratio("KO"), True),
    ("session.1_06_financial_ratios", 2, "ratio_stress", "ko_leverage_stress", _ratio("KO", -10, 200), True),
    ("session.1_06_financial_ratios", 3, "ratio_stress", "ko_roic_dupont", _ratio("KO"), True),
    # 1_06a: Financial Ratios Illustrations (single KO R1-R2; contrast NFLX R3)
    ("session.1_06a_financial_ratios_illustrations", 1, "ratio_stress", "ko_scorecard", _ratio("KO"), True),
    ("session.1_06a_financial_ratios_illustrations", 2, "ratio_stress", "ko_downturn", _ratio("KO", -15, 200), True),
    (
        "session.1_06a_financial_ratios_illustrations",
        3,
        "ratio_stress",
        "nflx_lender_owner",
        _ratio("NFLX", -20, 200),
        False,
    ),
)

CLASS1_STEP_OPENERS: dict[tuple[str, int], StepOpenerSpec] = {
    (sid, rung): StepOpenerSpec(sid, rung, m, scene, params, single) for sid, rung, m, scene, params, single in _ROWS
}


def list_step_openers(session_id: str | None = None) -> list[StepOpenerSpec]:
    """Return deterministic Class 1 step openers, optionally filtered to one session_id."""
    if session_id is None:
        return list(CLASS1_STEP_OPENERS.values())
    return [spec for spec in CLASS1_STEP_OPENERS.values() if spec.session_id == session_id]


def resolve_step_opener(session_id: str, rung: int, *, starter_macro: str | None = None) -> StepOpenerSpec:
    """Look up the deterministic step opener for (session_id, rung), verifying starter_macro if provided."""
    spec = CLASS1_STEP_OPENERS.get((session_id, rung))
    if spec is None:
        raise UnknownStepOpenerError(f"No step opener registered for ({session_id!r}, rung={rung})")
    if starter_macro is not None and spec.starter_macro != starter_macro:
        raise UnknownStepOpenerError(
            f"Step opener ({session_id!r}, rung={rung}) expects macro {spec.starter_macro!r}, got {starter_macro!r}"
        )
    return spec


def build_step_opener_snapshot(
    session_id: str,
    rung: int,
    *,
    starter_macro: str | None = None,
    overrides: Mapping[str, Any] | None = None,
) -> VisualSurfaceSnapshot:
    """Build and validate the deterministic A2UI snapshot for a Class 1 (session_id, rung) step."""
    spec = resolve_step_opener(session_id, rung, starter_macro=starter_macro)
    merged: dict[str, Any] = dict(spec.params)
    if overrides:
        merged.update(overrides)
    return build_macro_snapshot(spec.starter_macro, merged)


def build_step_opener_envelopes(
    session_id: str,
    rung: int,
    *,
    starter_macro: str | None = None,
    overrides: Mapping[str, Any] | None = None,
) -> list[VisualEnvelope]:
    """Build the ordered A2UI wire envelopes for a Class 1 (session_id, rung) step opener."""
    return snapshot_to_envelopes(
        build_step_opener_snapshot(session_id, rung, starter_macro=starter_macro, overrides=overrides)
    )
