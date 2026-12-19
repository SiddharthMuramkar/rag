# `visuals/` — Pure A2UI v1.0 Visual Catalog, Wire Envelopes & `@macro` Builders

Plain-language guide to how Diversified defines, validates, compiles, and builds left-pane interactive **Visuals** using A2UI v1.0 wire semantics (ADR-0001).

## What Goes In
- Typed A2UI v1.0 wire components, envelopes, actions, and surface snapshots from `core/domain/visuals.py` (`VisualStage`, `MetricStrip`, `EquationBar`, `ComparisonTable`, `ChartSeries`, `ConceptSorter`, `ControlGroup`, `Callout`, `FlowDiagram`, `DecisionPrompt`, `CreateSurface`, `UpdateComponents`, `UpdateDataModel`, `DeleteSurface`, `VisualAction`, and `VisualSurfaceSnapshot`).
- Layout mode (`lesson`, `lab`, or `assessment`), learner control parameter dicts, and deterministic financial calculations from stdlib-only `core/finance/`.

## What Comes Out
- Authoritative primitive catalog metadata (`VISUAL_CATALOG_ID`, `PRIMITIVE_RULES` with bidirectional `allowed_parents` / `allowed_children`, `COGNITIVE_CAPS`, and `INITIAL_MACRO_NAMES`).
- RFC 6901 JSON Pointer parsing and namespace enforcement (`/inputs/*`, `/computed/*`, `/annotations/*`) via `visuals/pointers.py`.
- Strict structural, cognitive-cap (`lesson`: `<= 4` blocks / `<= 3` controls; `lab`: `<= 6` blocks / `<= 6` grouped controls), and `/computed/*`-only binding validation (`validate_surface_components()`, `validate_snapshot()`, `parse_visual_snapshot()`).
- Canonical A2UI v1.0 wire envelope builders, action validators (strict `/inputs/*`-only mutation guard), and pure envelope sequence reducer (`snapshot_to_envelopes()`, `apply_envelopes()`, `validate_action()`, `validate_envelope_sequence()`).
- 7 registered `@macro` server builders covering Class 1 and Real-World Labs (`clinic_scenario`, `three_statements`, `accrual_vs_cash`, `statement_sorter`, `accounting_cleanup`, `ratio_stress`, `lab_workspace`) backed by audited real-company baselines.

## Module Inventory
- `visuals/__init__.py` — Public re-export facade for catalog metadata, RFC 6901 pointers, validators, wire envelopes, unified finance dispatch, and `@macro` registry.
- `visuals/catalog.py` — Defines the 10 allowed primitive rules (`allowed_parents` / `allowed_children`), mode cognitive caps, and canonical macro names.
- `visuals/pointers.py` — RFC 6901 JSON Pointer encoder/decoder (`~1`/`~0`), namespace classifier, and typed binding walker.
- `visuals/validator.py` — Validates flat component trees, bidirectional parent/child rules, control bounds/uniqueness, cognitive caps, and complete `/computed/*` coverage.
- `visuals/envelopes.py` — A2UI v1.0 envelope builders (`createSurface`, `updateComponents`, `updateDataModel`, `deleteSurface`), `VisualAction` validator, and pure `apply_envelopes()` reducer (including `value=None` deletion).
- `visuals/calculator_class1_models.py` — Strict Pydantic input models for Rung 1, Class 1, and Lab 1.1/1.2 operations.
- `visuals/calculator_core_models.py` — Strict Pydantic input models for Classes 2–5 operations plus the authoritative `FinanceOperation` union and `FINANCE_PARAM_MODELS` registry.
- `visuals/calculators.py` — Unified deterministic dispatcher (`dispatch_finance_calculation`, `FinanceComputeResult`, `flatten_computed_entries`) shared by Visual macros, `POST /api/finance/compute`, and `agent/finance_tool.py`.
- `visuals/macros.py` — `@macro` decorator registry, `MacroSpec`, `list_macros()`, `get_macro()`, `build_macro_snapshot()`, `build_macro_envelopes()`.
- `visuals/builders/` — Deterministic macro implementations and audited company baselines:
  - `company_data.py` — Audited FY2019 KO/NFLX/PTON & AMGN/NVDA R&D/lease baselines (pure Python, zero I/O).
  - `lab_data.py` — Audited FY2025/FY2026 COST/NVDA/XOM/CMG 10-K baselines for Real-World Labs.
  - `clinic.py` — `clinic_scenario` (Class 1 cash vs accrual revenue timing).
  - `statements.py` — `three_statements` (KO/NFLX/PTON 3-statement explorer with `flow_links`).
  - `accrual.py` — `accrual_vs_cash` (4-quarter timing divergence & exact cumulative convergence).
  - `sorter.py` — `statement_sorter` (6 real KO/NFLX 10-K items across IS / BS / CF buckets).
  - `cleanup.py` — `accounting_cleanup` (Amgen/Nvidia R&D capitalization & post-ASC 842 lease hygiene).
  - `ratios.py` — `ratio_stress` (KO/NFLX/CMG operating leverage shock & all-in interest coverage).
  - `lab.py` — `lab_workspace` (`mode="lab"` workspace with presets, taggable table, waterfall, and `DecisionPrompt`).

## Which File To Edit
| To change... | Edit |
| --- | --- |
| Primitive parent/child composition rules, cognitive caps, or canonical macro names | `visuals/catalog.py` |
| RFC 6901 JSON Pointer escaping or namespace checks | `visuals/pointers.py` |
| Structural tree checks, control counting, or `/computed/*` binding coverage | `visuals/validator.py` |
| Wire envelope compilation, `VisualAction` `/inputs/*` guard, or `apply_envelopes()` | `visuals/envelopes.py` |
| Strict input validation schemas for deterministic finance operations | `visuals/calculator_class1_models.py`, `visuals/calculator_core_models.py` |
| Unified deterministic finance dispatch or `/computed/*` data-model flattening | `visuals/calculators.py` |
| `@macro` decorator registration or lookup behavior | `visuals/macros.py` |
| Individual Class 1 / Lab visual macro builders or audited company baselines | `visuals/builders/*.py` |
| Public package exports | `visuals/__init__.py` |
| Underlying A2UI wire models or RFC 6901 `@path` bindings | `core/domain/visual_bindings.py`, `core/domain/visual_components.py`, `core/domain/visuals.py` |

## Boundary & Isolation Rules
- **Strictly pure package (AST-enforced):** `visuals/` imports **only** Python stdlib, `pydantic`, `visuals.*`, `core.domain.*`, and `core.finance.*` — never `persistence`, `agent`, `labs`, `retrieval`, `assessment`, FastAPI, or provider SDKs.
- **Zero LLM arithmetic:** Every output figure binds strictly to server-owned `/computed/*` paths computed in Python; literal numeric outputs are rejected.
- **Zero external A2UI SDKs:** `@a2ui/*` and `a2ui-agent-sdk` remain permanently banned; wire semantics compile directly to `web/src/generated/visuals.ts` with Zod 3 validation.
- **File budget:** Every module stays at or below 300 lines with `>= 85%` offline test coverage.
