# `web/widgets/` — Interactive Teaching Widget Renderers (§6)

`web/widgets/` holds the 16 interactive React + SVG teaching widgets that make finance concepts concrete and manipulable. Every widget is paired with a Python Pydantic schema in `widgets/schemas/` and hosted through a single validating renderer in `web/src/components/widgets/WidgetRenderer.tsx`.

## What Goes In
- `WidgetComponentProps<K>` from `web/src/generated/widgets.ts`:
  - `props`: runtime Zod-validated props matching `widgets/schemas/<name>.py`.
  - `interactive`: whether learner controls are enabled or read-only.
  - `reportEvents`: whether interactions should report typed events back to the host.
  - `onWidgetEvent`: typed callback accepting `WidgetEventMap[K]`.
- Real-company filing snapshots and Damodaran market rates sourced from `content/datasets/` (`real_statements.json`, `damodaran_2026.json`) via `widgets/schemas/_datasets.py` and passed through `WidgetMount.props`.

## What Comes Out
- Self-explanatory interactive React + SVG widgets that stand alone even with chat hidden (§6.1):
  - Plain-language title, one-line explanation, real-company/real-rate dataset badge, labeled axes and units.
  - Manipulable controls, consequence-of-being-wrong callouts, and `<Abbrev />` expansions for every abbreviation (§6.1.5).
  - Strongly typed `WidgetEvent` payloads (`control`, `old_value`, `new_value`, `output_snapshot`) on every learner interaction.

## The 16 §6.3 Widgets
All 16 widgets are registered in `widgets/registry.py`, validated on both server and client, and exercised across curriculum beats (verified by `tests/test_boundaries.py`):

| Widget | Schema (`widgets/schemas/`) | Renderer (`web/widgets/`) | Teaches / Focus | Controls & Client Math |
| --- | --- | --- | --- | --- |
| `ClinicInvoice` | `widgets/schemas/clinic_invoice.py` | `web/widgets/ClinicInvoice.tsx` | Everyday opening exercise showing profit stays fixed while bank cash and unpaid customer bills move | `payment_timing` (`web/src/lib/finance/calculators.ts`) |
| `StatementExplorer` | `widgets/schemas/statement_explorer.py` | `web/widgets/StatementExplorer.tsx` | Three financial statements and cross-statement line-item links | `company_select`, `statement_tab`, `row_select`, `follow_link` |
| `StatementSorter` | `widgets/schemas/statement_sorter.py` | `web/widgets/StatementSorter.tsx` | Classifying unfamiliar real-filing line items onto the right statement and section | `place_item`, `reset` |
| `AccrualVsCash` | `widgets/schemas/accrual_vs_cash.py` | `web/widgets/AccrualVsCash.tsx` | Period-by-period accrual profit vs. cash flow for identical transactions | `step_period`, `toggle_cumulative` |
| `TimeValueLine` | `widgets/schemas/time_value_line.py` | `web/widgets/TimeValueLine.tsx` | Discounting future cash flows across rates and horizons | `discount_rate_pct`, `horizon_years`, `annual_cash_flow` (`web/src/lib/financeMath.ts`) |
| `BondBuilder` | `widgets/schemas/bond_builder.py` | `web/widgets/BondBuilder.tsx` | Coupons, principal, bond pricing, and inverse price–yield behavior | `face_value`, `coupon_rate_pct`, `maturity_years`, `yield_pct` (`web/src/lib/financeMath.ts`) |
| `RiskFreePicker` | `widgets/schemas/risk_free_picker.py` | `web/widgets/RiskFreePicker.tsx` | Clean local-currency risk-free rate = government bond yield minus sovereign default spread | `country_select`, `govt_bond_yield_pct`, `deduct_default_spread` (`web/src/lib/financeMath.ts`) |
| `CountryRiskMap` | `widgets/schemas/country_risk_map.py` | `web/widgets/CountryRiskMap.tsx` | Total ERP = mature-market ERP + country risk premium weighted by revenue exposure | `country_select`, `revenue_exposure_pct` (`web/src/lib/financeMath.ts`) |
| `CostOfEquityBuilder` | `widgets/schemas/cost_of_equity_builder.py` | `web/widgets/CostOfEquityBuilder.tsx` | CAPM cost of equity from Rf, beta, and ERP with input provenance | `risk_free_rate_pct`, `beta`, `equity_risk_premium_pct`, `inspect_guide` (`web/src/lib/financeMath.ts`, `web/src/lib/valuationMath.ts`) |
| `WaccAssembler` | `widgets/schemas/wacc_assembler.py` | `web/widgets/WaccAssembler.tsx` | Blending cost of equity and after-tax cost of debt by market-value weights into WACC | `risk_free_rate_pct`, `beta`, `equity_risk_premium_pct`, `pre_tax_cost_of_debt_pct`, `tax_rate_pct`, `debt_weight_pct` (`web/src/lib/financeMath.ts`) |
| `CashFlowWaterfall` | `widgets/schemas/cash_flow_waterfall.py` | `web/widgets/CashFlowWaterfall.tsx` | Revenue through operating taxes and net reinvestment down to FCFF | `revenue`, `operating_margin_pct`, `tax_rate_pct`, `da_pct_of_revenue`, `capex_pct_of_revenue`, `wc_change_pct_of_revenue` (`web/src/lib/financeMath.ts`, `web/src/lib/valuationMath.ts`) |
| `ValuationModel` | `widgets/schemas/valuation_model.py` | `web/widgets/ValuationModel.tsx` | End-to-end 5-year FCFF DCF with reinvestment, terminal value, and equity bridge | `preset_id`, `revenue_growth_yr1_5_pct`, `target_operating_margin_pct`, `tax_rate_pct`, `sales_to_capital_ratio`, `wacc_pct`, `terminal_growth_pct`, `terminal_roic_pct`, `excess_cash`, `debt` (`web/src/lib/financeMath.ts`, `web/src/lib/valuationMath.ts`) |
| `SensitivityTornado` | `widgets/schemas/sensitivity_tornado.py` | `web/widgets/SensitivityTornado.tsx` | Ranking six valuation drivers by dollar swing in value per share | `select_driver`, `shock_scale`, `what_if_delta` (`web/src/lib/valuationMath.ts`) |
| `MultiplesComparator` | `widgets/schemas/multiples_comparator.py` | `web/widgets/MultiplesComparator.tsx` | Peer P/E and EV/EBITDA comparison with companion fundamentals to spot cheap traps | `metric_toggle`, `target_ticker`, `adjust_for_fundamentals`, `target_growth_override_pct`, `target_wacc_override_pct` (`web/src/lib/financeMath.ts`) |
| `RatioDrilldown` | `widgets/schemas/ratio_drilldown.py` | `web/widgets/RatioDrilldown.tsx` | Tracing accounting ratios to exact filing line items and stress-testing coverage/returns | `company_select`, `ratio_select`, `numerator_stress_pct` |
| `ConceptMap` | `widgets/schemas/concept_map.py` | `web/widgets/ConceptMap.tsx` | Cross-track mastery DAG showing `solid`/`working`/`introduced`/`frontier`/`locked` and refresh status | `select_concept`, `track_filter`, `status_filter`, `toggle_cross_track_only` |

## The Three-File Rule (§6.2)
To add a new widget, touch **only** three source files and regenerate contracts:
1. **`widgets/schemas/<snake_name>.py`** — define `PROPS_MODEL`, `EVENT_MODEL`, `TITLE`, `TEACHES`, `CONCEPT_IDS`, and real-data `build_fixture()`.
2. **`widgets/registry.py`** — add one `("<PascalName>", "widgets.schemas.<snake_name>")` entry to `REGISTRY`.
3. **`web/widgets/<PascalName>.tsx`** — export a default React client component typed with `WidgetComponentProps<"<PascalName>">` from `@/generated/widgets`, wrapped in `WidgetFrame` and using `Abbrev` / `renderTextWithAbbrevs`.
4. **Run codegen** — `uv run python scripts/generate_ts_types.py` regenerates `web/src/generated/widgets.ts` (TypeScript types + Zod prop schemas) and `web/src/generated/widgetRegistry.ts` (`WIDGET_COMPONENTS` lookup map).

`tests/test_boundaries.py` enforces that every registered widget satisfies the three-file rule, references valid `CONCEPT_IDS`, matches generated TypeScript contracts (`--check`), and passes registry validation for every curriculum beat mount.

## Host, Chrome, Abbreviations & Event Reporting
- **Widget host (`WidgetRenderer`)**: `web/src/components/widgets/WidgetRenderer.tsx` is the single host component that renders widgets on `/learn/[sessionId]` (the lesson's picture pane, `web/src/components/lesson/VisualPane.tsx`), `/test/[assessmentId]` (`model_task` questions, `web/src/components/assessment/answers/ModelTaskInput.tsx`), and `/dev/widgets`. Learners see a widget as "the picture"; the word "widget" never appears in learner copy. For every `WidgetMount`, it:
  1. Checks `isRegisteredWidgetName(mount.widget)` (`UNKNOWN_WIDGET` error if missing).
  2. Runs `validateWidgetProps(mount.widget, mount.props)` against generated Zod schemas (`INVALID_PROPS` error if malformed).
  3. Wraps `WIDGET_COMPONENTS[mount.widget]` in `WidgetRenderBoundary` (`RENDER_ERROR` on uncaught render exceptions).
  4. Renders `web/src/components/widgets/WidgetErrorCard.tsx` (`role="alert"`) on any failure so broken mounts are always surfaced visibly and never fail silently.
- **Standard frame & sliders**: `web/src/components/widgets/WidgetFrame.tsx` provides consistent card chrome (dataset badge, interactive vs. read-only indicator, title, and one-line explanation passed through `renderTextWithAbbrevs`). `web/src/components/widgets/WidgetSlider.tsx` renders accessible range sliders with tabular live readouts.
- **Abbreviation hover rule (§6.1.5)**: `web/src/components/widgets/Abbrev.tsx` provides `<Abbrev term="..." />`, `renderTextWithAbbrevs()`, and `GLOSSARY_EXPANSIONS`. Every finance abbreviation on screen reveals its plain-language definition on hover, keyboard focus, or click (`Enter`/`Space` toggles, `Escape` closes) — no unexplained abbreviation appears anywhere inside a widget.
- **Typed `WidgetEvent` reporting**:
  - When `mount.report_events` is `true` and both `sessionId` and `beatId` are passed (the lesson picture pane in `web/src/components/lesson/VisualPane.tsx` and the gallery in `web/src/components/dev/WidgetsGallery.tsx`), `WidgetRenderer` posts `{ session_id, beat_id, widget, control, old_value, new_value, output_snapshot }` to `POST /api/bff/api/widgets/events`. FastAPI (`api/widgets.py`) validates the payload against `EVENT_MODEL`, writes SQL `widget_events`, and merges state into `lesson_progress.widget_states`. Any sync failure renders a visible alert below the widget.
  - When mounted without `sessionId`/`beatId` (`model_task` questions in `web/src/components/assessment/answers/ModelTaskInput.tsx`, picked by `AssessmentItemInput.tsx`) `WidgetRenderer` invokes `onLocalEvent` only and sends zero network events to `/api/bff/api/widgets/events`.
- **Saved-state hydration**: On lesson resume, `web/src/components/lesson/VisualPane.tsx` calls `web/src/components/lesson/hydrateMount.ts` (`hydrateMountWithSavedState`), which merges persisted `LessonProgress.widget_states` back into `mount.props`, copying only keys already declared on `mount.props` (plus restoring `StatementExplorer`'s `_last_snapshot` selection) so strict Zod prop schemas stay valid.
- **`/dev/widgets` gallery**: `web/src/app/dev/widgets/page.tsx` and `web/src/components/dev/WidgetsGallery.tsx` fetch canonical fixtures for all 16 widgets (`GET /api/bff/api/dev/widgets/fixtures`), mount deliberate `INVALID_PROPS` and `UNKNOWN_WIDGET` error demos, and show the live persisted `widget_events` log for `session.dev_widgets`.
- **Widget tests**: `web/widgets/widgets.test.tsx`, `web/widgets/phase6Widgets.test.tsx`, `web/widgets/ConceptMap.test.tsx`, and `web/src/components/widgets/WidgetRenderer.test.tsx`.

## Which File To Edit To Change Behavior X
| To change… | Edit… |
| --- | --- |
| Add a new widget (three-file rule, §6.2) | Create `widgets/schemas/<snake_name>.py`, add one line in `widgets/registry.py`, create `web/widgets/<PascalName>.tsx`, then run `uv run python scripts/generate_ts_types.py` |
| Change a widget's inputs, bounds, fixture, or event schema | `widgets/schemas/<snake_name>.py` → run `uv run python scripts/generate_ts_types.py` → update `web/widgets/<PascalName>.tsx` |
| Change a widget's visual layout, chart, or callout copy | `web/widgets/<PascalName>.tsx` |
| Change validation, error cards, or `WidgetEvent` posting in the host | `web/src/components/widgets/WidgetRenderer.tsx` and `web/src/components/widgets/WidgetErrorCard.tsx` |
| Change card chrome or range slider controls | `web/src/components/widgets/WidgetFrame.tsx` and `web/src/components/widgets/WidgetSlider.tsx` |
| Add or refine a finance abbreviation expansion (§6.1.5) | `web/src/components/widgets/Abbrev.tsx` (`GLOSSARY_EXPANSIONS`) |
| Change how persisted widget states re-hydrate into a lesson mount | `web/src/components/lesson/hydrateMount.ts` (called from `web/src/components/lesson/VisualPane.tsx`) |
| Change deterministic client-side finance preview math | `web/src/lib/financeMath.ts` or `web/src/lib/valuationMath.ts` (keep identical to `core/finance/`) |
| Inspect all 16 widgets, error demos, or persisted widget events | `web/src/app/dev/widgets/page.tsx` and `web/src/components/dev/WidgetsGallery.tsx` |
| Update real-company filings or Damodaran rate datasets | `content/datasets/` (`real_statements.json`, `damodaran_2026.json`) loaded by `widgets/schemas/_datasets.py` |

## Hard Rules
- **Follow the three-file rule (§6.2)**: Never manually register a widget in `web/src/generated/widgetRegistry.ts` or `web/src/generated/widgets.ts` — always regenerate via `scripts/generate_ts_types.py`.
- **No unexplained abbreviations (§6.1.5)**: Wrap finance terms in `<Abbrev />` or pass dynamic copy through `renderTextWithAbbrevs`.
- **No silent mount failures**: All rendering goes through `WidgetRenderer` so unknown names, invalid props, and runtime exceptions render `WidgetErrorCard`.
- **Real data only**: Never ship placeholder (`foo`/`bar`) figures; all fixtures and defaults use real filings and market rates from `content/datasets/`.
- **Deterministic math parity**: Keep `web/src/lib/financeMath.ts` and `web/src/lib/valuationMath.ts` synchronized with `core/finance/` (`valuationMath.test.ts`, `valuationMath.terminal.test.ts`, `financeMath.test.ts`).
