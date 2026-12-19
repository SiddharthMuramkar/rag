# `visuals/` — Pure A2UI v1.0 Visual Catalog, Cognitive Caps & Surface Validation

Plain-language guide to how Diversified defines and validates left-pane interactive **Visuals** using A2UI v1.0 wire semantics (ADR-0001).

## What Goes In
- Typed A2UI v1.0 wire components and surface snapshots from `core/domain/visuals.py` (`VisualStage`, `MetricStrip`, `EquationBar`, `ComparisonTable`, `ChartSeries`, `ConceptSorter`, `ControlGroup`, `Callout`, `FlowDiagram`, `DecisionPrompt`, and `VisualSurfaceSnapshot`).
- Layout mode (`lesson`, `lab`, or `assessment`) and deterministic financial figures computed in stdlib-only `core/finance/`.

## What Comes Out
- Authoritative primitive catalog metadata (`VISUAL_CATALOG_ID`, `PRIMITIVE_RULES` with `allowed_parents` and `allowed_children`, and `INITIAL_MACRO_NAMES`).
- Mode-scoped cognitive caps (`COGNITIVE_CAPS`: max 4 stage blocks and max 3 controls in `lesson` mode; max 6 grouped controls in `lab` mode).
- Strict structural and data-binding validation (`validate_surface_components()`, `validate_snapshot()`) guaranteeing a single `VisualStage` root, zero orphan or dangling component IDs, matching table column counts, valid diagram links, and complete `/computed/*` data-model coverage.

## Module Inventory
- `visuals/__init__.py` — Public re-export facade for catalog metadata, cognitive caps, and validators.
- `visuals/catalog.py` — Defines the 10 allowed primitive rules (`allowed_parents` / `allowed_children`), mode cognitive caps, and initial macro identifiers.
- `visuals/validator.py` — Validates flat component trees, cognitive caps, table/flow structural invariants, and `/computed/*` binding coverage on `VisualSurfaceSnapshot`.

## Which File To Edit
| To change... | Edit |
| --- | --- |
| Primitive parent/child composition rules, cognitive caps, or registered macro names | `visuals/catalog.py` |
| Structural tree checks, control counting, or snapshot `/computed/*` binding verification | `visuals/validator.py` |
| Public package exports | `visuals/__init__.py` |
| Underlying A2UI wire models or RFC 6901 `@path` bindings | `core/domain/visual_bindings.py`, `core/domain/visual_components.py`, `core/domain/visuals.py` |

## Boundary & Isolation Rules
- **Strictly pure package (AST-enforced):** `visuals/` imports **only** Python stdlib, `pydantic`, `visuals.*`, `core.domain.*`, and `core.finance.*` — never `persistence`, `agent`, `labs`, `retrieval`, `assessment`, FastAPI, or provider SDKs.
- **Zero LLM arithmetic:** Every output figure binds strictly to server-owned `/computed/*` paths verified against `core/finance/`.
- **Zero external A2UI SDKs:** `@a2ui/*` and `a2ui-agent-sdk` remain permanently banned; wire semantics compile directly to `web/src/generated/visuals.ts` with Zod 3 validation.
- **File budget:** Every module stays at or below 300 lines with `>= 85%` offline test coverage.
