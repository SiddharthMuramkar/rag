# `core/finance/` — Deterministic Finance Math

## What Goes In
- Plain numeric financial inputs (revenues, margins, tax rates, balance-sheet accounts, bond terms, betas, sovereign spreads, growth rates, ROIC, market prices) supplied by tutor tools, interactive widgets, or assessment graders.

## What Comes Out
- Frozen dataclass results with exact, reproducible financial numbers. Every calculation shown to a learner or used to grade an assessment runs here — never inside an LLM prompt.

## Module Inventory
- `core/finance/__init__.py` — Re-exports all public finance dataclasses and calculation functions.
- `core/finance/statements.py` — `compute_income_statement` and `compute_balance_sheet` (short-term investments, restricted cash excluded from quick ratio/net debt/IC, ROU assets, operating & hidden finance leases, NCI, balance check, NCWC, net debt, invested capital, and liquidity ratios); re-exports `CashFlowResult` and `compute_cash_flow_statement`.
- `core/finance/cash_flow.py` — `compute_cash_flow_statement` (CFO with non-cash gains, CFI, CFF with RSU tax withholdings, FCF, SBC- and RSU-tax-adjusted FCF, payout funding gap, and ending cash + restricted cash bridge).
- `core/finance/adjustments.py` — Damodaran accounting adjustments (`compute_rd_capitalization`, `compute_lease_capitalization` with backwards-compatible legacy mode plus `post_asc842=True` preventing operating-lease double-counting while adding hidden finance leases, imputed lease interest EBIT uplift, thereafter spreading, and informational-only uncommenced commitments) and `compute_accounting_ratios` (ROE, pre/after-tax ROIC, turnover, net debt, gross & all-in interest coverage incorporating capitalized + imputed lease interest, debt/EBITDA, current/quick ratios).
- `core/finance/simple_models.py` — Lightweight Rung 1 calculators (`compute_simple_pnl` with contribution margin, breakeven, margin of safety, DOL, per-unit economics; `compute_revenue_stress` applying proportional revenue shocks holding short-run fixed costs constant).
- `core/finance/lab_checks.py` — Real-World Lab 1.1 verifier (`compute_lab1_1_cash_check`: NI→OCF bridge, headline FCF, shareholder payout funding gap, balance-sheet vs cash-flow cash + restricted cash reconciliation) and re-exports Lab 1.2 functions.
- `core/finance/lab_screen.py` — Real-World Lab 1.2 verifiers (`stress_test_revenue_shock` enforcing the `0%` to `-30%` range and `compute_lab1_2_screen` combining Basis A→B post-ASC-842 lease reveal, R&D capitalization, all-in interest coverage, SBC/RSU FCF impact, and revenue shock stress).
- `core/finance/tvm_bonds.py` — `present_value`, `future_value`, `discount_cash_flows`, `price_bond` (with full cash-flow schedule), and `compute_clean_risk_free_rate` (local government bond yield minus sovereign default spread).
- `core/finance/wacc.py` — `compute_levered_beta` (Hamada equation), `compute_cost_of_equity` (CAPM), `compute_market_value_of_debt` (synthetic coupon bond), and `compute_wacc`.
- `core/finance/dcf.py` — `compute_terminal_value` (Gordon growth, returning `None` pair when `WACC <= g`), `compute_operating_to_equity_bridge`, `stable_reinvestment_ratio` (`g / ROIC` without clamping so negative terminal growth releases cash and `g > ROIC` exposes cash shortfall), and `compute_simple_fcff_valuation`.
- `core/finance/multiples.py` — `compute_multiples` (EV, P/E, EV/EBITDA, EV/Sales, P/B) and fundamental stable-growth benchmarks (`implied_stable_pe`, `implied_stable_ev_to_ebitda`).
- `core/finance/sensitivity.py` — `FcffModelInputs`, `compute_fcff_model` (5-year FCFF schedule, terminal reinvestment via `stable_reinvestment_ratio`, equity bridge, market-price gap, and valuation status), `compute_fcff_tornado` (symmetric driver shocks over `DEFAULT_TORNADO_DRIVERS` with Gordon-bound clamping that preserves negative growth and narrow-spread baselines, ranked by dollar swing), and `compute_cash_flow_waterfall` (Revenue → EBIT → NOPAT → FCFF).

## Which File To Edit
| To change... | Edit |
| --- | --- |
| Income statement or balance sheet formulas | `core/finance/statements.py` |
| Cash flow statement, SBC/RSU FCF, payout gap, or cash bridge | `core/finance/cash_flow.py` |
| R&D or post-ASC-842 lease capitalization, or accounting/all-in coverage ratios | `core/finance/adjustments.py` |
| Rung 1 simple P&L or general revenue stress math | `core/finance/simple_models.py` |
| Lab 1.1 cash & payout check verifier | `core/finance/lab_checks.py` |
| Lab 1.2 revenue shock (`0%` to `-30%`) or Basis A→B full stock screen | `core/finance/lab_screen.py` |
| PV/FV discounting, bond pricing, or clean risk-free rate math | `core/finance/tvm_bonds.py` |
| Hamada beta, CAPM cost of equity, debt market value, or WACC | `core/finance/wacc.py` |
| Gordon terminal value, `stable_reinvestment_ratio`, equity bridge, or FCFF projection | `core/finance/dcf.py` |
| Enterprise value, pricing multiples, or implied stable multiples | `core/finance/multiples.py` |
| 5-year FCFF valuation detail, tornado driver shocks/clamping, or cash-flow waterfall | `core/finance/sensitivity.py` |
| Public package exports | `core/finance/__init__.py` |

Verify changes with `uv run pytest tests/test_finance.py tests/test_finance_class1.py tests/test_finance_parity.py tests/test_valuation_model.py tests/test_valuation_assumptions.py`.

## Boundary & Isolation Rules
- **Stdlib-only boundary:** `core/finance/` imports **only** the Python standard library (`math`, `dataclasses`, `collections.abc`, `typing`, `__future__`) and sibling `core.finance.*` modules. Zero Pydantic, FastAPI, DB, or LLM imports (AST-enforced by `tests/test_boundaries.py`).
- **Percent unit convention:** Percent inputs are named `*_pct` (or `*_pct_of_revenue`) and passed in whole percentage points (`4.5` means `4.5%`), except decimal `tax_rate` (`0.25` = `25%`) in `statements.py`, `adjustments.py`, `simple_models.py`, and `lab_screen.py`.
- **Economic invariants:** `stable_reinvestment_ratio` preserves the exact `g / ROIC` ratio (including negative reinvestment for shrinking firms and >100% reinvestment when `g > ROIC`); Gordon terminal value returns `None` when `WACC <= g`; `post_asc842=True` never double-counts recognized operating leases and keeps uncommenced commitments strictly informational.
- **Browser parity:** Class 1, Rung 1, and Lab 1.1/1.2 formulas are mirrored in `web/src/lib/finance/class1Math.ts` and cross-checked against Python via `tests/fixtures/finance_golden.json` (`tests/test_finance_parity.py` + `web/src/lib/finance/class1Math.test.ts`); Classes 2–5 widget math is mirrored in `web/src/lib/finance/calculators.ts` and `web/src/lib/finance/fcffValuator.ts`.
