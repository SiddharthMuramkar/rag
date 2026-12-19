# Diversified Architecture

Diversified is a guided finance curriculum grounded in Aswath Damodaran's lectures, slides, and real filings. Five bounded subsystems share pure Pydantic contracts in `core/domain/` compiled into TypeScript (`scripts/generate_ts_types.py`) and persisted in SQLite locally or Neon PostgreSQL in production (`persistence/`).

## One User Turn Through the Five Subsystems

```mermaid
flowchart LR
    Browser["Two-pane lesson UI (LessonShell: ChatPane + VisualPane/WidgetRenderer)"]
    BFF["Next.js WorkOS BFF (web/src/app/api/bff)"]
    Curriculum["1. Curriculum & Mastery (core/ + mastery/)"]
    Tutor["2. Tutor (agent/service.py + agent/tutor.py)"]
    Widgets["3. Widgets (widgets/registry.py + web/widgets/)"]
    Retrieval["4. Retrieval (retrieval/service.py + VectorStorePort)"]
    DB["SQLite / Postgres (persistence/)"]
    TestUI["Isolated /test UI (AssessmentSurface)"]
    Assessment["5. Assessment (api/assessment.py + assessment/runtime.py)"]

    Browser -->|"Click, answer, or WidgetEvent"| BFF
    BFF -->|"Signed x-learner-id"| Tutor
    Curriculum -->|"Linear unlock, DAG, beat, mastery"| Tutor
    Tutor <-->|"Session-scoped Query / Hits"| Retrieval
    Tutor -->|"Validated WidgetMount"| Widgets
    Widgets -->|"Typed WidgetEvent"| DB
    Tutor -->|"TutorTurn + lesson evidence (max working)"| DB
    Tutor -->|"LessonState"| Browser
    TestUI -->|"Frozen test answers (no agent/retrieval)"| BFF
    BFF --> Assessment
    Assessment -->|"Deterministic + isolated rubric grades"| DB
    DB -->|"solid mastery + evidence ledger"| Curriculum
```

## The Five Subsystems (Browser Click to Persisted Mastery)

### 1. Curriculum
Owns the 7-class Damodaran Online syllabus (`content/curriculum/tracks.json`, `content/concepts/*.json`, `content/sessions/*.json` — 7 classes, 163 sessions, 136 post-class tests, 27 exercise-only sessions, 76 concepts, 148 prerequisite edges), pure Pydantic entities (`core/domain/`), deterministic financial math (`core/finance/`), pure linear progression (`core/progression.py`), and the Concept DAG (`core/dag.py`) alongside time-decayed mastery views (`mastery/service.py`). When a learner opens a lesson or sends a turn from the two-pane lesson (`web/src/components/lesson/LessonShell.tsx`, whose state and calls live in `web/src/components/lesson/useLessonSession.ts`), the Next.js BFF (`web/src/app/api/bff/[...path]/route.ts`) attaches a signed `x-learner-id` and forwards to `api/lesson.py`, where `core/loader.py`, `core/progression.py`, and `core/dag.py` supply the current `Beat`, enforce linear class/session unlocking (respecting persisted `unlock_all`), and resolve cross-track callbacks and due-for-refresh concepts via `mastery/decay.py`.

### 2. Tutor
Owns structured pedagogy, adaptive DAG decomposition, and LLM provider isolation (`agent/service.py`, `agent/turn_planner.py`, `agent/decomposition.py`, `agent/tutor.py`, and `agent/adapters/pydantic_ai_adapter.py`). On each turn, `agent/turn_planner.py` deterministically updates beat position or walks the learner down to their deepest unmastered prerequisite frontier (`core/dag.py`) and back up with a mandatory reassembly chain. `agent/tutor.py` then runs one Pydantic AI agent with the versioned prompt (`agent/prompts/tutor_v2.md`) and typed tools (`agent/tools.py`) to emit a schema-validated `TutorTurn` (`say`, `mount`, `check`, `advance`, `cited`), persisting progress and turns (`persistence/lessons.py`), `model_calls` (`persistence/model_calls.py`), and lesson `MasteryEvidence` (capped strictly at `working` in `persistence/mastery_repo.py`) before returning `LessonState` to the browser.

### 3. Widgets
Owns interactive teaching instruments enforced by the three-file rule (`widgets/schemas/*.py`, `widgets/registry.py`, and `web/widgets/*.tsx`). Every `WidgetMount` from a beat or `TutorTurn` is validated server-side in `widgets/registry.py` and client-side with generated Zod schemas inside `web/src/components/widgets/WidgetRenderer.tsx` (dispatched via generated `web/src/generated/widgetRegistry.ts`). When the learner moves a slider or edits a filing input, client math (`web/src/lib/financeMath.ts`, mirroring `core/finance/`) updates the visual immediately while posting a typed `WidgetEvent` to `api/widgets.py`, which persists to `persistence/widget_events.py` and merges into `lesson_progress.widget_states` so the next tutor turn reacts to the exact manipulation.

### 4. Retrieval
Owns offline five-stage corpus ingestion (`retrieval/pipeline/`) and session- and concept-filtered, two-stage RAG search (`retrieval/service.py`, `retrieval/ports.py`, `retrieval/adapters/factory.py`) across all 7 Damodaran classes' slides, lecture transcripts, and verified datasets (strictly excluding `postclass/` test/solution files). Whenever `agent/tutor.py` grounds an explanation through `retrieve_source` (or `/dev/items` generates candidate questions), `retrieval/service.py` filters by active `session_ids` (falling back to track/concept scope if needed) and `max_difficulty` through `VectorStorePort` (`retrieval/adapters/memory_store.py` offline or `retrieval/adapters/pinecone_store.py` in production), reranks candidates above a relevance floor, logs the query to `retrieval_calls`, and returns citable `Hit` records so the tutor never invents finance facts or hides corpus gaps.

### 5. Assessment
Owns frozen, architecturally isolated evaluation (`api/assessment.py`, `assessment/runtime.py`, `assessment/sampler.py`, `assessment/grader.py`, `assessment/open_graders.py`, `assessment/remediation.py`, `persistence/assessment_repo.py`). On `/test/:assessmentId` (`web/src/components/assessment/AssessmentSurface.tsx`), the runtime imports neither `agent` nor `retrieval`: it samples unexposed real Damodaran post-class test items from `item_pool` (`content/items/*.json`, 681 items across 136 testable sessions), strips answer keys while `in_progress`, grades closed/numeric/classification and `core/finance/`-recomputed `model_task` answers deterministically, and grades `interpretation` items through an isolated `RubricGraderPort` (`assessment/adapters/rubric_grader.py`) seeing only item, rubric, and response. Submitting an attempt evaluates critical `Objective` gates (`>= 2/3` two-thirds pass mark on non-critical objectives; `100%` on critical objectives), appends Damodaran's `Official solution:` explanations, returns per-Concept remediation beats plus `next_session_id`, and atomically writes `session_completions` and immutable `assessment_item` `MasteryEvidence` — the sole path that certifies `solid` mastery.

## Module Index & Change Recipes

Each module's `ARCHITECTURE.md` documents its internal helpers behind the stable entrypoints above; step-by-step modification guides live in [CHANGE-RECIPES.md](CHANGE-RECIPES.md).

| Module / Doc | Owns |
| --- | --- |
| [core/ARCHITECTURE.md](core/ARCHITECTURE.md) | Curriculum loader (`core/loader.py`), linear progression (`core/progression.py`), and Concept DAG (`core/dag.py`) |
| [core/domain/ARCHITECTURE.md](core/domain/ARCHITECTURE.md) | Pure Pydantic domain entities (stdlib + `pydantic` only) |
| [core/finance/ARCHITECTURE.md](core/finance/ARCHITECTURE.md) | Authoritative deterministic financial math (stdlib only) |
| [persistence/ARCHITECTURE.md](persistence/ARCHITECTURE.md) | SQLite / PostgreSQL migrations, seeding, and typed repositories |
| [retrieval/ARCHITECTURE.md](retrieval/ARCHITECTURE.md) | Ingestion pipeline, `VectorStorePort`, Pinecone/memory adapters, eval |
| [widgets/ARCHITECTURE.md](widgets/ARCHITECTURE.md) | Python widget schemas, central registry, and fixture builders |
| [agent/ARCHITECTURE.md](agent/ARCHITECTURE.md) | Tutor agent, turn planner, adaptive decomposition, model routing |
| [assessment/ARCHITECTURE.md](assessment/ARCHITECTURE.md) | Isolated assessment runtime, deterministic/rubric graders, item bank |
| [mastery/ARCHITECTURE.md](mastery/ARCHITECTURE.md) | Decay schedule, resurfacing queues, and `ConceptMap` projections |
| [api/ARCHITECTURE.md](api/ARCHITECTURE.md) | Thin typed FastAPI routers and app factory (`api/app.py`) |
| [web/ARCHITECTURE.md](web/ARCHITECTURE.md) | Next.js App Router surfaces, WorkOS BFF proxy, and generated TS types |
| [web/widgets/ARCHITECTURE.md](web/widgets/ARCHITECTURE.md) | Interactive React + SVG widget renderers |
| [CHANGE-RECIPES.md](CHANGE-RECIPES.md) | Step-by-step recipes and verification commands for common changes |

## Boundary Enforcement

All hard architectural rules (pure `core/domain/` and `core/finance/`, provider SDK and Pinecone isolation, isolated assessment runtime and `/test` UI, `<= 300`-line core files, widget three-file rule, and Pydantic-to-TypeScript contract sync) are AST-checked automatically:

```bash
RAGBOT_OFFLINE=1 uv run pytest tests/test_boundaries.py -q
```
