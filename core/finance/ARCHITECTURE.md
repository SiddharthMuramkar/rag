# `core/finance/` — Deterministic Finance Math

## What Goes In
- Plain numeric financial inputs (revenues, margins, tax rates, balance-sheet accounts, bond terms, betas, sovereign spreads, growth rates, ROIC, market prices) supplied by tutor tools, interactive widgets, or assessment graders.

## What Comes Out
- Frozen dataclass results with exact, reproducible financial numbers. Every calculation shown to a learner or used to grade an assessment runs here — never inside an LLM prompt.

## Module Inventory
- `core/finance/__init__.py` — Re-exports all public finance dataclasses and calculation functions.
- `core/finance/statements.py` — `compute_income_statement`, `compute_balance_sheet` (with balance check, non-cash working capital, invested capital, and liquidity ratios), and `compute_cash_flow_statement` (CFO, CFI, CFF, FCF).
- `core/finance/adjustments.py` — Damodaran accounting adjustments (`compute_rd_capitalization`, `compute_lease_capitalization`) and `compute_accounting_ratios` (ROE, pre/after-tax ROIC, turnover, interest coverage, debt/EBITDA, current/quick ratios).
- `core/finance/tvm_bonds.py` — `present_value`, `future_value`, `discount_cash_flows`, `price_bond` (with full cash-flow schedule), and `compute_clean_risk_free_rate` (local government bond yield minus sovereign default spread).
- `core/finance/wacc.py` — `compute_levered_beta` (Hamada equation), `compute_cost_of_equity` (CAPM), `compute_market_value_of_debt` (synthetic coupon bond), and `compute_wacc`.
- `core/finance/dcf.py` — `compute_terminal_value` (Gordon growth, returning `None` pair when `WACC <= g`), `compute_operating_to_equity_bridge`, `stable_reinvestment_ratio` (`g / ROIC` without clamping so negative terminal growth releases cash and `g > ROIC` exposes cash shortfall), and `compute_simple_fcff_valuation`.
- `core/finance/multiples.py` — `compute_multiples` (EV, P/E, EV/EBITDA, EV/Sales, P/B) and fundamental stable-growth benchmarks (`implied_stable_pe`, `implied_stable_ev_to_ebitda`).
- `core/finance/sensitivity.py` — `FcffModelInputs`, `compute_fcff_model` (5-year FCFF schedule, terminal reinvestment via `stable_reinvestment_ratio`, equity bridge, market-price gap, and valuation status), `compute_fcff_tornado` (symmetric driver shocks over `DEFAULT_TORNADO_DRIVERS` with Gordon-bound clamping that preserves negative growth and narrow-spread baselines, ranked by dollar swing), and `compute_cash_flow_waterfall` (Revenue → EBIT → NOPAT → FCFF).

## Which File To Edit
| To change... | Edit |
| --- | --- |
| Income statement, balance sheet, or cash flow statement formulas | `core/finance/statements.py` |
| R&D or operating-lease capitalization, or accounting ratios | `core/finance/adjustments.py` |
| PV/FV discounting, bond pricing, or clean risk-free rate math | `core/finance/tvm_bonds.py` |
| Hamada beta, CAPM cost of equity, debt market value, or WACC | `core/finance/wacc.py` |
| Gordon terminal value, `stable_reinvestment_ratio`, equity bridge, or FCFF projection | `core/finance/dcf.py` |
| Enterprise value, pricing multiples, or implied stable multiples | `core/finance/multiples.py` |
| 5-year FCFF valuation detail, tornado driver shocks/clamping, or cash-flow waterfall | `core/finance/sensitivity.py` |
| Public package exports | `core/finance/__init__.py` |

Verify changes with `uv run pytest tests/test_finance.py tests/test_valuation_model.py tests/test_valuation_assumptions.py`.

## Boundary & Isolation Rules
- **Stdlib-only boundary:** `core/finance/` imports **only** the Python standard library (`math`, `dataclasses`, `collections.abc`, `typing`, `__future__`) and sibling `core.finance.*` modules. Zero Pydantic, FastAPI, DB, or LLM imports (AST-enforced by `tests/test_boundaries.py`).
- **Percent unit convention:** Percent inputs are named `*_pct` (or `*_pct_of_revenue`) and passed in whole percentage points (`4.5` means `4.5%`), except decimal `tax_rate` (`0.25` = `25%`) in `statements.py` and `adjustments.py`.
- **Economic invariants:** `stable_reinvestment_ratio` preserves the exact `g / ROIC` ratio (including negative reinvestment for shrinking firms and >100% reinvestment when `g > ROIC`); Gordon terminal value returns `None` when `WACC <= g`.
- **Widget math parity:** Changes to formulas surfaced in interactive widgets must stay mirrored in `web/src/lib/financeMath.ts` and `web/src/lib/valuationMath.ts`.
