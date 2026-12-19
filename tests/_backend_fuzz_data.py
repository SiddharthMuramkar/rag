"""Deterministic fuzz tables and boundary fixtures for test_backend_invariants_fuzz.py."""

from __future__ import annotations

from typing import Any

POSTGRES_SQL_CASES: tuple[tuple[str, tuple[Any, ...], int], ...] = (
    ("SELECT * FROM t WHERE a = ? AND b = '?' AND c = 'it''s?'", ("x",), 1),
    ('SELECT * FROM t WHERE payload = \'{"q":"why?","p":"50%"}\' AND id = ?', ("1",), 1),
    ("SELECT * FROM t WHERE name LIKE '%foo%' AND id = ?", ("1",), 1),
    ("SELECT 100 % 7, '50%' FROM t -- ? 100% comment\nWHERE x = ?", (1,), 1),
    ('SELECT /* nested /* ? % */ ? */ "col?" FROM t WHERE k = ?', (1,), 1),
    ("SELECT $$?%$$, $tag$what? 100%$tag$ FROM t WHERE a = ? AND b = ?", (1, 2), 2),
    ("SELECT E'don\\'t touch ? or %' FROM t WHERE id = ?", (1,), 1),
    ('INSERT INTO t (id, v) VALUES (?, \'{"k":"?"}\') ON CONFLICT (id) DO UPDATE SET v = excluded.v', (1,), 1),
    ("SELECT 'INSERT OR REPLACE' WHERE id = ?", (1,), 1),
    ("SELECT 1 WHERE 'a' = 'a' -- 100%", (), 0),
)

SQLITE_ONLY_SQL_CASES: tuple[str, ...] = (
    "INSERT OR REPLACE INTO t VALUES (?)",
    "insert   or   ignore into t values (?)",
    "/* comment */ INSERT OR ABORT INTO t VALUES (1)",
    "INSERT OR FAIL INTO t (id) VALUES (?)",
    "INSERT OR ROLLBACK INTO t (id) VALUES (?)",
)

_FCFF: dict[str, Any] = {
    "base_revenue": 1000,
    "revenue_growth_yr1_5_pct": 10,
    "target_operating_margin_pct": 20,
    "tax_rate_pct": 25,
    "sales_to_capital_ratio": 2,
    "wacc_pct": 9,
    "terminal_growth_pct": 3,
    "shares_outstanding": 100,
}
_RATIOS: dict[str, Any] = {
    "revenue": 1000,
    "ebit": 200,
    "net_income": 150,
    "depreciation": 50,
    "interest_expense": 10,
    "tax_rate": 0.25,
    "book_equity": 500,
    "cash": 100,
}

FINANCE_21_BASE_PAYLOADS: dict[str, dict[str, Any]] = {
    "simple_pnl": {"revenue": 150000, "variable_costs": 45000, "fixed_costs": 75000, "tax_rate": 0.2},
    "revenue_stress": {"revenue": 150000, "variable_costs": 45000, "fixed_costs": 75000, "shock_pct": -20.0},
    "income_statement": {"revenue": 1000, "cogs": 400, "tax_rate": 0.25},
    "balance_sheet": {"cash": 100, "ppe_net": 200, "long_term_debt": 100},
    "cash_flow_statement": {"net_income": 100, "depreciation": 20, "capex": 30},
    "rd_capitalization": {"current_rd": 100, "past_rd_by_year": [80, 90], "amort_life": 3},
    "lease_capitalization": {
        "annual_commitments": [100, 100],
        "pre_tax_cost_of_debt_pct": 5.0,
        "thereafter_commitment": 300,
    },
    "accounting_ratios": {**_RATIOS, "total_debt": 200},
    "lab1_1_cash_check": {
        "net_income": 100,
        "operating_cash_flow": 120,
        "capex": 30,
        "dividends": 10,
        "buybacks": 20,
        "bs_cash": 50,
        "cf_ending_cash_and_restricted": 50,
    },
    "lab1_2_stress_test": {"revenue": 1000, "variable_costs": 400, "fixed_costs": 300, "shock_pct": -20.0},
    "lab1_2_screen": {**_RATIOS, "headline_debt": 200},
    "present_value": {"future_cash_flow": 1000, "discount_rate_pct": 8.0, "years": 5},
    "future_value": {"present_cash_flow": 1000, "annual_rate_pct": 8.0, "years": 5},
    "price_bond": {"face_value": 1000, "coupon_rate_pct": 5.0, "maturity_years": 10, "yield_pct": 6.0},
    "clean_risk_free_rate": {"government_bond_yield_pct": 7.0, "sovereign_default_spread_pct": 2.0},
    "cost_of_equity": {"risk_free_rate_pct": 4.0, "beta": 1.2, "equity_risk_premium_pct": 5.0},
    "wacc": {
        "risk_free_rate_pct": 4.0,
        "beta": 1.1,
        "equity_risk_premium_pct": 5.0,
        "pre_tax_cost_of_debt_pct": 6.0,
        "tax_rate_pct": 25.0,
        "debt_weight_pct": 30.0,
    },
    "cash_flow_waterfall": {
        "revenue": 1000,
        "operating_margin_pct": 20,
        "tax_rate_pct": 25,
        "da_pct_of_revenue": 4,
        "capex_pct_of_revenue": 5,
        "wc_change_pct_of_revenue": 1,
    },
    "fcff_valuation": dict(_FCFF),
    "fcff_tornado": dict(_FCFF),
    "multiples": {
        "market_cap": 5000,
        "total_debt": 500,
        "cash": 200,
        "net_income": 250,
        "ebitda": 450,
        "revenue": 2000,
        "book_equity": 1000,
    },
}

MACRO_BOUNDARY_OVERRIDES: dict[str, list[dict[str, Any]]] = {
    "clinic_scenario": [{}, {"starting_cash": 0, "collect_invoice": True}, {"billed_invoice": 50000}],
    "three_statements": [{}, {"company": "NFLX", "compare_with": "KO", "revenue_delta_pct": -30}],
    "accrual_vs_cash": [{}, {"view_mode": "waterfall", "upfront_equipment": 0, "collection_lag_quarters": 0}],
    "statement_sorter": [{}, {"preset": "KO"}],
    "accounting_cleanup": [{}, {"company": "NVDA", "amort_life": 10, "post_asc842": False}],
    "ratio_stress": [{}, {"company": "CMG", "revenue_shock_pct": -40, "interest_rate_bump_bps": 400}],
    "lab_workspace": [{}, {"lab_id": "lab_1_2", "company": "NVDA", "revenue_shock_pct": -30, "rd_amort_life": 10}],
}

MACRO_INVALID_CASES: tuple[tuple[str, dict[str, Any]], ...] = (
    ("clinic_scenario", {"starting_cash": float("nan")}),
    ("clinic_scenario", {"starting_cash": float("inf")}),
    ("three_statements", {"revenue_delta_pct": -200}),
    ("three_statements", {"revenue_delta_pct": 1e308}),
    ("accrual_vs_cash", {"upfront_equipment": float("inf")}),
    ("accounting_cleanup", {"amort_life": float("nan")}),
    ("accounting_cleanup", {"cost_of_debt_pct": float("inf")}),
    ("ratio_stress", {"revenue_shock_pct": -200}),
    ("ratio_stress", {"interest_rate_bump_bps": float("inf")}),
    ("lab_workspace", {"rd_amort_life": 999}),
)

DEV_ROUTES: tuple[tuple[str, str, dict[str, Any] | None], ...] = (
    ("GET", "/api/dev/calls", None),
    ("GET", "/api/dev/items", None),
    ("POST", "/api/dev/items/generate", {"concept_id": "concept.accounting_identity"}),
    ("PATCH", "/api/dev/items/item-1", {"active": False}),
    ("GET", "/api/dev/retrieval/logs", None),
    ("GET", "/api/dev/retrieval/meta", None),
    ("POST", "/api/dev/retrieval/search", {"text": "cash", "concepts": [], "k": 2}),
    ("GET", "/api/dev/sessions/session.1_00_preview/trace", None),
    ("GET", "/api/dev/visuals/macros", None),
    ("POST", "/api/dev/visuals/macros/clinic_scenario/preview", {"params": {}}),
    ("GET", "/api/dev/widgets/fixtures", None),
)

MALFORMED_WRITE_ROUTES: tuple[tuple[str, str], ...] = (
    ("POST", "/api/finance/compute"),
    ("POST", "/api/assessment/create"),
    ("PUT", "/api/curriculum/preferences"),
    ("POST", "/api/lesson/session.1_00_preview/visual-state"),
    ("POST", "/api/lesson/session.1_00_preview/turn"),
    ("POST", "/api/widgets/events"),
)

UNKNOWN_ID_ROUTES: tuple[tuple[str, str, dict[str, Any] | None], ...] = (
    ("GET", "/api/curriculum/concepts/concept.nonexistent", None),
    ("GET", "/api/mastery/concept.nonexistent", None),
    ("GET", "/api/lesson/session.unknown/visual-state", None),
    ("POST", "/api/assessment/create", {"session_id": "session.unknown"}),
    ("POST", "/api/dev/visuals/macros/unknown_macro/preview", {"params": {}}),
)
