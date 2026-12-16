# `widgets/` — Data-Driven Widget Registry & Schemas (§6)

## What Goes In
- Real financial datasets in `content/datasets/` (`content/datasets/real_statements.json` — Coca-Cola, Netflix, Peloton SEC filings; `content/datasets/damodaran_2026.json` — Jan 2026 ERP, country risk, corporate tax rates, and synthetic credit ratings).
- Unvalidated `WidgetMount` instructions from authored beats (`content/sessions/track_*.json`) or the tutor agent.
- Raw learner interaction payloads (`control`, `old_value`, `new_value`, `output_snapshot`) posted from the browser.

## What Comes Out
- Single-source-of-truth Pydantic v2 props and event contracts for all 15 §6.3 widgets (`widgets/schemas/*.py`), compiled by `scripts/generate_ts_types.py` into TypeScript interfaces, runtime Zod validators, and the client component registry (`web/src/generated/widgets.ts` and `web/src/generated/widgetRegistry.ts`).
- Server-validated `ValidatedWidgetMount` objects (`validate_mount`) and typed widget event models (`validate_event`).
- Runtime catalog metadata (`list_catalog()`, `describe_catalog_for_agent()`) and validated real-data fixtures (`get_fixture_mounts()`) for `/dev/widgets`.

## Module Inventory
- `widgets/__init__.py` — Re-exports `REGISTRY`, `WidgetSpec`, `ValidatedWidgetMount`, error types, validation helpers, fixtures, and catalog formatters.
- `widgets/registry.py` — Central `REGISTRY` of all 15 widgets, import-time fixture validation, `validate_mount()`, `validate_event()`, `build_fixture_mount()`, `get_fixture_mounts()`, `list_catalog()`, and `describe_catalog_for_agent()`.
- `widgets/schemas/__init__.py` — Schema subpackage marker.
- `widgets/schemas/_datasets.py` — Cached loaders (`load_real_statements`, `load_damodaran_market_data`) for `content/datasets/*.json`.
- Registered §6.3 Widget Schemas (`widgets/schemas/*.py`, paired 1:1 with `web/widgets/<Name>.tsx`):
  1. `statement_explorer.py` (`StatementExplorer`) — Linked three financial statements (KO, NFLX, PTON).
  2. `statement_sorter.py` (`StatementSorter`) — Classify unfamiliar real-filing line items onto the right statement and section.
  3. `accrual_vs_cash.py` (`AccrualVsCash`) — Period-by-period accrual profit vs. cash flow on identical transactions.
  4. `time_value_line.py` (`TimeValueLine`) — Discounting future cash flows across rates and horizons.
  5. `bond_builder.py` (`BondBuilder`) — Coupons, principal, bond pricing, and inverse price–yield behavior.
  6. `risk_free_picker.py` (`RiskFreePicker`) — Clean local-currency risk-free rate (yield minus sovereign default spread).
  7. `country_risk_map.py` (`CountryRiskMap`) — Total ERP from mature-market ERP plus revenue-weighted country risk premium.
  8. `cost_of_equity_builder.py` (`CostOfEquityBuilder`) — CAPM cost of equity assembly with explicit input provenance.
  9. `wacc_assembler.py` (`WaccAssembler`) — Market-value-weighted blend of cost of equity and after-tax cost of debt.
  10. `cash_flow_waterfall.py` (`CashFlowWaterfall`) — Revenue → EBIT → after-tax EBIT → net reinvestment → FCFF bridge.
  11. `valuation_model.py` (`ValuationModel`) — End-to-end 5-year FCFF DCF, terminal value, and equity bridge (Coca-Cola, Netflix, Harborview Clinic presets).
  12. `sensitivity_tornado.py` (`SensitivityTornado`) — Ranks valuation drivers by dollar swing in value per share.
  13. `multiples_comparator.py` (`MultiplesComparator`) — Peer P/E and EV/EBITDA comparison with companion fundamentals.
  14. `ratio_drilldown.py` (`RatioDrilldown`) — Traces financial ratios to filing line items and stress-tests coverage and returns.
  15. `concept_map.py` (`ConceptMap`) — Interactive DAG view showing mastered, frontier, locked, and due-for-refresh concepts.

## The Three-File Rule (§6.2)
To add or change a widget, touch **only** these three places and run codegen:
1. `widgets/schemas/<name>.py` — define `TITLE`, `TEACHES`, `CONCEPT_IDS`, `PROPS_MODEL`, `EVENT_MODEL`, and `build_fixture()`.
2. `widgets/registry.py` — add one `("<Name>", "widgets.schemas.<name>")` entry to `REGISTRY`.
3. `web/widgets/<Name>.tsx` — implement the React renderer consuming `WidgetComponentProps<"<Name>">` from `@/generated/widgets`.
4. Run `uv run python scripts/generate_ts_types.py` — regenerates `web/src/generated/widgets.ts` and `web/src/generated/widgetRegistry.ts`.

## Which File To Edit
| To change... | Edit |
| --- | --- |
| Add a new interactive widget | Follow the Three-File Rule (`widgets/schemas/<name>.py`, `widgets/registry.py`, `web/widgets/<Name>.tsx`), then run `uv run python scripts/generate_ts_types.py` |
| Change a widget's props, slider ranges, presets, or event payload | `widgets/schemas/<name>.py`, run `uv run python scripts/generate_ts_types.py`, then update `web/widgets/<Name>.tsx` |
| Change mount/event validation, fixture building, or agent catalog summary | `widgets/registry.py` |
| Update real-company filings or Damodaran market rates | `content/datasets/real_statements.json` or `content/datasets/damodaran_2026.json` (loaded via `widgets/schemas/_datasets.py`) |
| Change underlying deterministic finance formulas | `core/finance/*.py` (and keep `web/src/lib/financeMath.ts` / `web/src/lib/valuationMath.ts` in lockstep) |

## Boundary & Isolation Rules
- **Pure contract boundary:** `widgets/` imports **only** Python stdlib, `pydantic`, `widgets.*`, `core.domain.*`, and `core.finance.*` — never FastAPI, SQL drivers, or LLM/vector provider SDKs (AST-enforced by `tests/test_boundaries.py`).
- **Import-time & CI enforcement:** Loading `widgets/registry.py` validates every widget's `build_fixture()` against its `PROPS_MODEL`; `tests/test_boundaries.py` verifies all 15 widgets satisfy the three-file rule, reference valid DAG `CONCEPT_IDS`, match every `WidgetMount` in `content/sessions/`, and stay synced with generated TypeScript (`scripts/generate_ts_types.py --check`).
- **Real data only:** Never ship placeholder (`foo`/`bar`) data in `build_fixture()`; use verified SEC filings and Damodaran datasets.
