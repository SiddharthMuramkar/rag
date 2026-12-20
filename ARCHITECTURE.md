# Diversified Architecture

Diversified v2 is a beginner-first, desktop-first finance curriculum grounded in Prof. Aswath Damodaran's 7-Class syllabus (163 core Lessons, 76 concepts, 148 prerequisite edges), verified public-company filings, isolated Mastery Tests, and multi-Class Real-World Labs. Bounded Python subsystems share pure Pydantic contracts in `core/domain/` compiled into TypeScript (`scripts/generate_ts_types.py`) and persisted in SQLite locally or Neon PostgreSQL in production (`persistence/`).

## One Learner Turn Across the Subsystems

```mermaid
flowchart LR
    Browser["Desktop Workspace\n/learn/[sessionId] · /learn/lab/[labId] · /map · /progress"]
    TestUI["Isolated Test UI\n/test/[assessmentId]"]
    BFF["Next.js WorkOS BFF\nweb/src/app/api/bff"]

    Curriculum["1. Curriculum & Mastery\ncore/ · mastery/"]
    Tutor["2. Tutor & Inference\nagent/ (5-call-site LithosAI · 7-frame SSE)"]
    Visuals["3. Visuals & Legacy Widgets\nvisuals/ (A2UI v1.0) · widgets/ (frozen)"]
    Labs["4. Real-World Labs\nlabs/ (Core-8 library · 24 Trap Cards)"]
    Retrieval["5. Retrieval\nretrieval/ (Hybrid Pinecone · local store)"]
    DB["SQLite / Neon Postgres\npersistence/ (migrations 001..009)"]
    Assessment["6. Isolated Assessment\napi/assessment.py · assessment/"]

    Browser -->|"Turn / visual checkpoint / brief"| BFF
    BFF -->|"Signed x-learner-id"| Tutor & Labs & Visuals & Curriculum
    Curriculum -->|"Linear unlock, DAG, decay, memory"| Tutor & Labs
    Tutor <-->|"Session/concept Query & Hits"| Retrieval
    Tutor -->|"Validated A2UI envelopes / legacy mount"| Visuals
    Tutor -->|"7-frame SSE + model_calls + evidence"| DB
    Labs -.->|"ModelPort protocol only"| Tutor
    Labs -->|"Anchor Company + Decision Briefs"| DB
    TestUI -->|"Frozen answers (zero agent/retrieval/labs)"| BFF --> Assessment
    Assessment -->|"Deterministic + isolated rubric grades + misconceptions"| DB
    DB -->|"solid mastery + evidence ledger"| Curriculum
```

## Bounded Subsystems

### 1. Curriculum, Deterministic Math & Mastery (`core/` + `mastery/`)
Owns the 7-Class Damodaran syllabus (`content/curriculum/tracks.json`, `content/concepts/*.json`, `content/sessions/*.json`), pure Pydantic contracts (`core/domain/` — stdlib + `pydantic` only), authoritative financial math (`core/finance/` — stdlib only, including ASC 842 lease cleanups, all-in interest coverage, and Lab 1.1/1.2 deterministic checks in `core/finance/lab_checks.py` and `core/finance/lab_screen.py`), linear progression (`core/progression.py`), and the repaired acyclic Concept DAG (`core/dag.py`). `mastery/` owns expanding spaced-recall schedules (`mastery/decay.py`, `review_stage` intervals `21d → 45d → 90d → 180d`), the calm Refresh Queue, and live `ConceptMap` projections (`mastery/service.py`, `mastery/views.py`) rendered at `/map` and `/progress`.

### 2. Tutor & LithosAI Inference (`agent/`)
Owns structured pedagogy, adaptive DAG decomposition, 3-layer deterministic cross-Class memory (`agent/memory_envelope.py`), and provider isolation (`agent/adapters/provider_factory.py`, `agent/adapters/event_stream.py`, `agent/adapters/pydantic_ai_adapter.py`). Routes across five explicit call sites (`tutor`, `tutor_deep`, `check_grading`, `rubric_grading`, `item_generation` in `agent/ports.py`) with LithosAI-primary models, logged `FallbackModel` cascades, and 7-frame SSE streaming (`ack`, `status`, `visual`, `delta`, `reset`, `final`, `error` in `agent/tutor_stream.py` and `api/lesson.py`). Persists turns, `model_calls` telemetry (`provider`, `reasoning_effort`, `cached_input_tokens`, `ttft_ms`, `fallback_used`), and lesson evidence (capped strictly at `working` in `persistence/mastery_repo.py`).

### 3. Native A2UI Visual System (`visuals/`) & Frozen Legacy Fallback (`widgets/`)
`visuals/` is a strictly pure package (stdlib, `pydantic`, `core.domain`, `core.finance` only) implementing A2UI v1.0 wire semantics (`visuals/envelopes.py`, `visuals/catalog.py`, `visuals/pointers.py`), schema-enforced cognitive caps (`visuals/validator.py`), unified `core/finance/` calculation dispatch (`visuals/calculators.py`), and Class 1 + Lab server `@macro` builders (`visuals/builders/`). Compiled Zod 3 validators and TypeScript unions live in `web/src/generated/visuals.ts` and render through the thin native React 19 + SVG renderer (`web/src/components/visuals/`). Local-first control updates compute in 60 fps parity-tested browser math (`web/src/lib/finance/calculators.ts`) or `POST /api/finance/compute` (`api/finance.py`), persisting debounced checkpoints to `POST /api/lesson/{lesson_id}/visual-state` (`api/lesson_visual_state.py`). Legacy `widgets/` and `web/widgets/` remain frozen as a zero-breakage fallback for `v1_beats` Classes 2–7.

### 4. Real-World Labs (`labs/`)
Owns the verified Core-8 US GAAP SEC EDGAR 10-K library (`content/datasets/real_world_lab_library.json`, strictly excluded from Pinecone), 24 Class 1 Trap Cards, Lab syllabus firewall (`labs/firewall.py`), typed filing/brief models (`labs/filing_models.py`, `labs/library_models.py`), Phase 1/2 runtime orchestration (`labs/service.py`, `labs/phase1.py`, `labs/phase2.py`, `labs/turn_runner.py`, `labs/stream.py`), Lab 1.1/1.2 datasets and workflows (`labs/lab1_1_data.py`, `labs/lab1_2_data.py`, `labs/lab1_2_lines.py`, `labs/lab1_2_phase1.py`, `labs/lab1_2_phase2.py`, `labs/lab1_2_surface.py`), cross-Lab carry-over (`labs/carryover.py`), and persistent Anchor Company / Decision Brief storage (`persistence/lab_repo.py`, `api/labs.py`). Interacts with LLM and retrieval strictly through protocol ports (`agent.ports`, `retrieval.ports`) and never imports `assessment`, `pinecone`, or provider SDKs.

### 5. Retrieval & Corpus Pipeline (`retrieval/`)
Owns the offline five-stage corpus pipeline (`retrieval/pipeline/`), per-Class corpus coverage ratchet (`retrieval/pipeline/corpus_coverage_baseline.json`, `retrieval/pipeline/coverage.py`), and session-/concept-filtered two-stage search (`retrieval/service.py`, `retrieval/query_rewrite.py`, `retrieval/adapters/memory_store.py`, `retrieval/adapters/pinecone_store.py`). Strictly excludes `postclass/` test/solution files and `content/datasets/real_world_lab_library.json` from tutor RAG search.

### 6. Isolated Assessment (`assessment/` + `api/assessment.py`)
Owns frozen, architecturally isolated Mastery Tests (`assessment/runtime.py`, `assessment/sampler.py`, `assessment/grader.py`, `assessment/open_graders.py`, `assessment/remediation.py`, `assessment/submission.py`, `persistence/assessment_repo.py`). Imports neither `agent`, `retrieval`, nor `labs`. Samples unexposed real Damodaran post-class items from `content/items/*.json`, supports `AssessmentItem.role="interleaved_review"` non-demoting spaced recall, writes missed-item cues to `misconception_ledger` (`persistence/misconception_repo.py`), enforces `>= 2/3` (`PASS_THRESHOLD_FRACTION`) on non-critical objectives and `100%` on critical objectives, and remains the sole path that certifies `solid` mastery.

### 7. Maintainer Observability & Evaluation (`api/dev*.py` + `eval/`)
`/dev/traces` (`api/dev_traces.py`, `api/dev_telemetry.py`, `web/src/components/dev/TelemetryGatesPanel.tsx`) aggregates per-`call_site` p50/p90 TTFT, p90 total latency, Turn-2+ prefix cache hit rate (excluding cold Turn 1), fallback counts, SSE `event: reset` rates, and `UsageLimits` breaches against `SPEC.md` §10 SLAs. `eval/v2_tutor_benchmark/` implements the SHA-256-locked 12-persona Tier 3 SSE runner, deterministic Layer A checks, cross-family Kimi K3.1 Pro Layer B judge, blinded 4-transcript owner calibration CLI, and operational telemetry gate evaluator.

## Module Index & Change Recipes

Each active module's `ARCHITECTURE.md` documents its internal helpers behind the stable entrypoints above; step-by-step modification guides live in [CHANGE-RECIPES.md](CHANGE-RECIPES.md).

| Module / Doc | Owns |
| --- | --- |
| [SPEC.md](SPEC.md) | Canonical Diversified v2 product & architecture specification (with [GLOSSARY.md](GLOSSARY.md) and [docs/adr/](docs/adr/)) |
| [core/ARCHITECTURE.md](core/ARCHITECTURE.md) | Curriculum loader (`core/loader.py`), linear progression (`core/progression.py`), and Concept DAG (`core/dag.py`) |
| [core/domain/ARCHITECTURE.md](core/domain/ARCHITECTURE.md) | Pure Pydantic domain entities (stdlib + `pydantic` only) |
| [core/finance/ARCHITECTURE.md](core/finance/ARCHITECTURE.md) | Authoritative deterministic financial math (stdlib only) |
| [persistence/ARCHITECTURE.md](persistence/ARCHITECTURE.md) | SQLite / PostgreSQL migrations (`001`–`009`), seeding, and typed repositories |
| [retrieval/ARCHITECTURE.md](retrieval/ARCHITECTURE.md) | Ingestion pipeline, corpus coverage ratchet, `VectorStorePort`, Pinecone/memory adapters, eval |
| [visuals/ARCHITECTURE.md](visuals/ARCHITECTURE.md) | Pure A2UI v1.0 wire contracts, cognitive caps, `@macro` builders, `core/finance/` dispatch |
| [widgets/ARCHITECTURE.md](widgets/ARCHITECTURE.md) | Frozen legacy widget schemas, central registry, and fixture builders (Classes 2–7 fallback) |
| [labs/ARCHITECTURE.md](labs/ARCHITECTURE.md) | Isolated Real-World Lab Core-8 library loader, syllabus firewall, and Trap Card contracts |
| [agent/ARCHITECTURE.md](agent/ARCHITECTURE.md) | Tutor agent, 7-frame SSE streaming, 5-call-site LithosAI adapters, 3-layer memory envelope |
| [assessment/ARCHITECTURE.md](assessment/ARCHITECTURE.md) | Isolated assessment runtime, deterministic/rubric graders, item bank, non-demoting interleaved recall |
| [mastery/ARCHITECTURE.md](mastery/ARCHITECTURE.md) | Expanding decay schedule, Refresh Queue, and `ConceptMap` projections |
| [api/ARCHITECTURE.md](api/ARCHITECTURE.md) | Thin typed FastAPI routers, non-LLM finance RPC, and `/dev/traces` telemetry gates |
| [eval/v2_tutor_benchmark/ARCHITECTURE.md](eval/v2_tutor_benchmark/ARCHITECTURE.md) | Tier 3 SSE benchmark runner, Layer A contracts, Kimi Layer B judge, owner calibration, SLA gates |
| [web/ARCHITECTURE.md](web/ARCHITECTURE.md) | Next.js 16 App Router surfaces, WorkOS BFF proxy, native A2UI renderer, and generated TS types |
| [web/widgets/ARCHITECTURE.md](web/widgets/ARCHITECTURE.md) | Frozen legacy React + SVG widget renderers |
| [CHANGE-RECIPES.md](CHANGE-RECIPES.md) | Step-by-step recipes and verification commands for common changes |

## Boundary Enforcement

All hard architectural rules (pure `core/domain/`, `core/finance/`, and `visuals/`, isolated `labs/` and `assessment/` runtimes, provider SDK and Pinecone isolation, `<= 300`-line core files, widget three-file rule, zero gamification tokens, and Pydantic-to-TypeScript contract sync) are AST-checked automatically:

```bash
RAGBOT_OFFLINE=1 uv run pytest tests/test_boundaries.py -q
```
