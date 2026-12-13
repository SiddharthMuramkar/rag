"""Deterministic financial math helpers and statement scenario computations."""

from ragbot.finance.math_engine import (
    AccountingRatiosResult,
    BalanceSheetResult,
    CashFlowResult,
    IncomeStatementResult,
    LeaseCapitalizationResult,
    RdCapitalizationResult,
    StatementScenarioSnapshot,
    compute_accounting_ratios,
    compute_balance_sheet,
    compute_cash_flow_statement,
    compute_income_statement,
    compute_lease_capitalization,
    compute_rd_capitalization,
    compute_statement_scenario,
    verify_widget_numbers,
)

__all__ = [
    "AccountingRatiosResult",
    "BalanceSheetResult",
    "CashFlowResult",
    "IncomeStatementResult",
    "LeaseCapitalizationResult",
    "RdCapitalizationResult",
    "StatementScenarioSnapshot",
    "compute_accounting_ratios",
    "compute_balance_sheet",
    "compute_cash_flow_statement",
    "compute_income_statement",
    "compute_lease_capitalization",
    "compute_rd_capitalization",
    "compute_statement_scenario",
    "verify_widget_numbers",
]
