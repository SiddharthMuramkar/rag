# `core/` — Contracts, Concept DAG, Loader, and Finance Math

## What Goes In
- Curriculum seed files under `content/`:
  - `content/curriculum/tracks.json` (7 tracks)
  - `content/concepts/track_*.json` (64 concepts and 115 directed prerequisite edges)
  - `content/sessions/track_*.json` (7 modules, 12 sessions, 45 beats, 19 objectives)
  - `content/datasets/real_statements.json` (hydrated into `$real_statements` widget tokens)
- Per-learner `Mastery` maps (`dict[ConceptId, Mastery]`) and plain numeric financial inputs.

## What Comes Out
- Pure Pydantic v2 domain models (`core/domain/`) compiled into TypeScript interfaces (`web/src/generated/domain.ts`).
- A validated, topologically sorted `ConceptGraph` (`core/dag.py`) answering session unlock eligibility, adaptive decomposition frontiers, and weave callback rules.
- A cross-validated `CurriculumCatalog` (`core/loader.py`) pairing tracks, concepts, modules, sessions, lessons, beats, and objectives.
- Exact deterministic financial calculations (`core/finance/`).

## Module Inventory
- `core/__init__.py` — Re-exports `ConceptGraph`, `CycleError`, `UnknownConceptError`, `MASTERY_RANK`, `DEFAULT_CONTENT_DIR`, `load_concept_graph`, and `load_tracks`.
- `core/dag.py` — `ConceptGraph` DAG engine: rejects cycles (`CycleError`), duplicate IDs/edges, and unknown concepts (`UnknownConceptError`); computes deterministic Kahn topological order; answers `direct_prerequisites`, `prerequisites_of`, `dependents_of`, `is_session_unlockable` (external objective prerequisites `>= working`), `find_frontier` (bottom-up unmastered path), and `validate_session_callbacks` (§3 weave rule).
- `core/loader.py` — Loads and cross-validates `content/curriculum/tracks.json`, `content/concepts/*.json`, and `content/sessions/*.json` (hydrating `$real_statements` tokens from `content/datasets/real_statements.json`) into a frozen `CurriculumCatalog` via `load_tracks`, `load_concept_graph`, and `load_curriculum`.
- `core/domain/` — Pure Pydantic v2 domain contracts (see `core/domain/ARCHITECTURE.md`).
- `core/finance/` — Stdlib-only deterministic finance formulas (see `core/finance/ARCHITECTURE.md`).

## Which File To Edit
| To change... | Edit |
| --- | --- |
| Domain entity shapes, field validation, or slug ID patterns | `core/domain/*.py` (then run `uv run python scripts/generate_ts_types.py`) |
| Session unlock rules, frontier walk, topological order, or weave callback checks | `core/dag.py` (verify with `uv run pytest tests/test_dag.py`) |
| Seed JSON discovery, `$real_statements` hydration, or catalog cross-validation | `core/loader.py` |
| Deterministic finance math (statements, adjustments, bonds, WACC, DCF, multiples, tornado) | `core/finance/*.py` (verify with `uv run pytest tests/test_finance.py tests/test_valuation_model.py tests/test_valuation_assumptions.py`) |
| Curriculum tracks, concept DAG nodes/edges, or authored session beats | `content/curriculum/tracks.json`, `content/concepts/track_*.json`, `content/sessions/track_*.json` |

## Boundary & Isolation Rules
- **Inward-only dependency core:** `core/` never imports FastAPI, database drivers, persistence repositories, retrieval adapters, or LLM provider SDKs.
- **Strict subpackage boundaries:** `core/domain/` imports only Python stdlib + `pydantic`; `core/finance/` imports only Python stdlib (both AST-enforced by `tests/test_boundaries.py`).
- **Fail-loud content validation:** `load_curriculum()` validates every objective concept, beat concept, paragraph term, check concept, and session callback against `ConceptGraph` at startup.
