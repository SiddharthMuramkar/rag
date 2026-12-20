# `core/` — Contracts, Concept DAG, Loader, and Finance Math

## What Goes In
- Curriculum seed files under `content/`:
  - `content/curriculum/tracks.json` (7 Damodaran Online classes)
  - `content/concepts/track_*.json` (76 concepts and 148 directed prerequisite edges)
  - `content/sessions/track_*.json` (163 sessions: 136 testable + 27 exercise-only, 489 beats, 163 objectives)
  - `content/datasets/real_statements.json` (hydrated into `$real_statements` widget tokens)
- Per-learner `Mastery` maps (`dict[ConceptId, Mastery]`) and plain numeric financial inputs.

## What Comes Out
- Pure Pydantic v2 domain models (`core/domain/`) compiled into TypeScript interfaces (`web/src/generated/domain.ts`).
- A validated, topologically sorted `ConceptGraph` (`core/dag.py`) answering adaptive decomposition frontiers and weave callback rules.
- Pure linear curriculum progression (`core/progression.py`) ordering all 163 sessions across the 7 classes, computing unlock/completion states (with `unlock_all` bypass), and resolving `next_session_id` and `resume_session_id`.
- A cross-validated `CurriculumCatalog` (`core/loader.py`) pairing tracks, concepts, modules, sessions, lessons, beats, and objectives.
- Exact deterministic financial calculations (`core/finance/`).

## Module Inventory
- `core/__init__.py` — Re-exports `ConceptGraph`, `BackwardEdgeError`, `CycleError`, `UnknownConceptError`, `MASTERY_RANK`, `DEFAULT_CONTENT_DIR`, `load_concept_graph`, and `load_tracks`.
- `core/dag.py` — `ConceptGraph` DAG engine: rejects cycles (`CycleError`), backward cross-Class edges (`BackwardEdgeError`), duplicate IDs/edges, and unknown concepts (`UnknownConceptError`); computes deterministic Kahn topological order; answers `direct_prerequisites`, `prerequisites_of`, `dependents_of`, `is_session_unlockable` (external objective prerequisites `>= working`), `find_frontier` (bottom-up unmastered path), and `validate_session_callbacks` (§3 weave rule).
- `core/progression.py` — Pure linear progression engine (`compute_curriculum_progression`, `ordered_sessions`, `next_session_id`) computing session/class/lab lock states, enabled Class-end Lab gates, completion counts, `resume_session_id`, and `unlock_all` overrides without DB or HTTP imports.
- `core/lab_milestones.py` — Canonical 17 Real-World Lab milestone catalog (`REAL_WORLD_LAB_MILESTONES`) anchoring mid-Class recommended Labs and Class-end gating Labs across Classes 1–7.
- `core/loader.py` — Loads and cross-validates `content/curriculum/tracks.json`, `content/concepts/*.json`, and `content/sessions/*.json` (hydrating `$real_statements` tokens from `content/datasets/real_statements.json`) into a frozen `CurriculumCatalog` via `load_tracks`, `load_concept_graph`, and `load_curriculum`.
- `core/domain/` — Pure Pydantic v2 domain contracts (see `core/domain/ARCHITECTURE.md`).
- `core/finance/` — Stdlib-only deterministic finance formulas (see `core/finance/ARCHITECTURE.md`).

## Which File To Edit
| To change... | Edit |
| --- | --- |
| Domain entity shapes, field validation, or slug ID patterns | `core/domain/*.py` (then run `uv run python scripts/generate_ts_types.py`) |
| Linear class/session/lab unlocking, `unlock_all`, or `next_session_id` rules | `core/progression.py` or `core/lab_milestones.py` (verify with `uv run pytest tests/test_progression.py`) |
| Concept DAG frontier walk, topological order, or weave callback checks | `core/dag.py` (verify with `uv run pytest tests/test_dag.py`) |
| Seed JSON discovery, `$real_statements` hydration, or catalog cross-validation | `core/loader.py` |
| Deterministic finance math (statements, adjustments, bonds, WACC, DCF, multiples, tornado) | `core/finance/*.py` (verify with `uv run pytest tests/test_finance.py tests/test_valuation_model.py tests/test_valuation_assumptions.py`) |
| Curriculum tracks, concept DAG nodes/edges, or authored session beats | `content/curriculum/tracks.json`, `content/concepts/track_*.json`, `content/sessions/track_*.json` |

## Boundary & Isolation Rules
- **Inward-only dependency core:** `core/` never imports FastAPI, database drivers, persistence repositories, retrieval adapters, or LLM provider SDKs.
- **Strict subpackage boundaries:** `core/domain/` imports only Python stdlib + `pydantic`; `core/finance/` imports only Python stdlib (both AST-enforced by `tests/test_boundaries.py`).
- **Fail-loud content validation:** `load_curriculum()` validates every objective concept, beat concept, paragraph term, check concept, and session callback against `ConceptGraph` at startup.
