# Diversified

A guided finance curriculum built around Prof. Aswath Damodaran's teaching materials — lectures, slides, practice questions, and valuation workbook.

- **Guided lessons** walk beginners through 7 courses and 163 lessons (76 concepts, 148 prerequisite edges). Each lesson combines a plain-English tutor, interactive visuals, comprehension checks, and adaptive prerequisite detours.
- **Short tests** sit on an isolated surface (`/test/:assessmentId`) drawing from 681 real Damodaran post-class practice questions across 136 testable lessons (plus 27 exercise-only lessons).
- **Progress & concept map** tracks mastery (`unseen → introduced → working → solid`) with time decay and auditable evidence at `/progress`. Only passing an isolated short test promotes a concept to `solid`.
- **Valuation workbench** walks through a fictional clinic's cash flows, discount rate, and valuation range alongside a bridge to Damodaran's Excel workbook at `/learn/beta`.

| # | Course | Lessons |
| --- | --- | ---: |
| 1 | Accounting | 12 |
| 2 | Statistics | 14 |
| 3 | Foundations of Finance | 12 |
| 4 | Corporate Finance | 37 |
| 5 | Valuation | 25 |
| 6 | Investment Philosophies | 42 |
| 7 | The Corporate Life Cycle | 21 |
| | **Total** | **163** |

```text
browser ──> Next.js WorkOS BFF (web/src/app/api/bff/[...path]/route.ts)
        ──> FastAPI (app:app via api/app.py)
        ──> 5 bounded subsystems: core/ · agent/ · widgets/ · retrieval/ · assessment/ · mastery/
        ──> SQLite locally / Neon PostgreSQL in production (persistence/)
```

See [ARCHITECTURE.md](ARCHITECTURE.md) and [SPEC.md](SPEC.md) for system contracts and design rules.

## Requirements

- Python 3.12+ with [uv](https://docs.astral.sh/uv/)
- Node.js 20.9+ (CI uses Node 24) with pnpm 12

## Offline dev mode (no keys, no network)

Offline mode runs the entire app on deterministic local models and an in-memory search index over `prepared/` with zero external network calls. All CI checks and E2E suites run this way.

```bash
# 1. Build the local retrieval index (once)
RAGBOT_OFFLINE=1 uv run python -m retrieval.cli ingest

# 2. Backend on :8000
RAGBOT_OFFLINE=1 uv run uvicorn app:app --host 127.0.0.1 --port 8000 --reload

# 3. Web app on :3000 (RAGBOT_OFFLINE=1 skips WorkOS sign-in locally)
pnpm --dir web install
RAGBOT_OFFLINE=1 pnpm --dir web dev
```

Open `http://localhost:3000/learn`. A new learner starts with Course 1 Lesson 1 open. The **Unlock all / Jump ahead** switch opens every lesson and persists via `PUT /api/curriculum/preferences`.

To test the valuation workbench locally with a mock signed-in learner, run `RAGBOT_OFFLINE=1 RAGBOT_OFFLINE_MOCK_USER=1 pnpm --dir web dev` and visit `/learn/beta`.

## Live mode

Unset `RAGBOT_OFFLINE` and configure credentials in `.env` (backend) and your local web env file (see `web/.env.example`):

| Variable | Required | Purpose |
| --- | --- | --- |
| `LITHOSAI_API_KEY` | LithosAI | Authenticates tutor / grading requests to LithosAI |
| `AI_GATEWAY_API_KEY` | Vercel AI Gateway | Authenticates model requests via Vercel AI Gateway (`VERCEL_AI_GATEWAY_API_KEY` or `VERCEL_OIDC_TOKEN` also supported) |
| `OPENAI_API_KEY` | OpenAI / embeddings | Authenticates direct OpenAI models and `OpenAIEmbeddings` |
| `ANTHROPIC_API_KEY` | Anthropic | Authenticates direct Anthropic models |
| `RAGBOT_PROVIDER` | no | Selects `lithosai`, `vercel`, `openai`, `anthropic`, or `auto` |
| `TUTOR_MODEL` | no | Overrides the tutor model for the active provider |
| `GRADING_MODEL` | no | Overrides the isolated rubric & check grading model |
| `ITEM_GEN_MODEL` | no | Overrides the offline pre-test item generator model |
| `PINECONE_API_KEY` | live search | Vector search & reranking via `retrieval/adapters/pinecone_store.py` |
| `DIVERSIFIED_VECTOR_STORE` | no | `pinecone` or `memory` |
| `DIVERSIFIED_EMBEDDINGS` | no | `pinecone`, `openai`, or `local` |
| `DIVERSIFIED_RERANKER` | no | `pinecone` or `local` |
| `DATABASE_URL` | live DB | Neon PostgreSQL DSN (`psycopg` 3); locally defaults to SQLite (`DIVERSIFIED_DB_DSN`) |
| `RAGBOT_BFF_HMAC_SECRET` | live auth | Shared HMAC-SHA256 secret signing `x-learner-id` between Next.js BFF and FastAPI |
| `WORKOS_CLIENT_ID`, `WORKOS_COOKIE_PASSWORD`, `NEXT_PUBLIC_WORKOS_REDIRECT_URI` | live web | WorkOS AuthKit sign-in for the Next.js app |
| `RAGBOT_MAINTAINER_IDS` | maintainer | Comma-separated learner IDs allowed to access `/api/dev/*` |
| `LOGFIRE_TOKEN` | no | Sends traces to Logfire (`LOGFIRE_API_KEY` also supported) |
| `RAGBOT_API_URL` | no | Backend URL reached by the Next.js BFF (default `http://127.0.0.1:8000`) |
| `RAGBOT_OFFLINE` | no | `1` selects offline deterministic mode (local dev & tests only) |

```bash
# Ingest corpus chunks and verify retrieval recall
uv run python -m retrieval.cli ingest
uv run python -m retrieval.cli eval
uv run uvicorn app:app --host 127.0.0.1 --port 8000
```

`GET /health` reports database dialect and live catalog counts.

## Architecture & core contracts

- **Curriculum & DAG (`core/`):** `content/curriculum/tracks.json`, `content/concepts/*.json`, and `content/sessions/*.json` hold the 7 courses, 163 lessons, 76 concepts, and 148 prerequisite edges. `core/loader.py`, `core/progression.py`, and `core/dag.py` enforce linear unlocking and cross-track prerequisites.
- **Tutor (`agent/`):** `agent/service.py`, `agent/turn_planner.py`, `agent/decomposition.py`, and `agent/tutor.py` drive structured `TutorTurn` replies validated against `agent/tutor_validation.py` and `agent/plain_language.py`. Provider SDKs live strictly inside `agent/adapters/pydantic_ai_adapter.py`.
- **Interactive pictures (`widgets/` & `web/widgets/`):** Registered in `widgets/registry.py` under the three-file rule (`widgets/schemas/*.py`, `widgets/registry.py`, `web/widgets/*.tsx`), validated server-side and client-side (`web/src/components/widgets/WidgetRenderer.tsx`). Client calculations mirror `core/finance/` in `web/src/lib/financeMath.ts` and `web/src/lib/finance/calculators.ts`.
- **Retrieval (`retrieval/`):** Five-stage ingestion pipeline (`retrieval/pipeline/`) plus `retrieval/service.py` and adapters in `retrieval/adapters/` (`memory_store.py`, `pinecone_store.py`, `openai_embeddings.py`). Post-class test/solution files are strictly excluded from tutor search.
- **Isolated short tests (`assessment/` & `api/assessment.py`):** Never imports `agent` or `retrieval`. Samples frozen assessments from `content/items/*.json`, strips answer keys while in progress, grades deterministically (`assessment/grader.py`, `assessment/open_graders.py`) plus isolated rubric grading (`assessment/adapters/rubric_grader.py`), and enforces critical objectives (`100%`) plus the canonical **two-thirds (`>= 2/3`)** pass mark (`PASS_THRESHOLD_FRACTION` in `assessment/remediation.py`).
- **Persistence (`persistence/` & `migrations/`):** Dialect-normalized SQLite/PostgreSQL storage (`persistence/db.py`, `persistence/migrator.py`, `persistence/lessons.py`, `persistence/assessment_repo.py`, `persistence/mastery_repo.py`, `persistence/progression.py`).
- **Generated TypeScript contracts (`scripts/generate_ts_types.py`):** Compiles Pydantic schemas to `web/src/generated/domain.ts`, `web/src/generated/api.ts`, `web/src/generated/widgets.ts`, `web/src/generated/widgetRegistry.ts`, and `web/src/generated/courseOutline.ts`.

## Verification

```bash
pnpm --dir web exec playwright install chromium   # once
./scripts/verify.sh                               # locked offline checks, TS codegen, coverage, build, smoke, Playwright E2E
```

Tests marked `@pytest.mark.live` (e.g., `tests/test_live_tutor.py`) call external providers and are deselected during offline verification. Run them intentionally with provider credentials and a turn cap.

## Layout

| Path | What it owns |
| --- | --- |
| `app.py` | Uvicorn & Vercel backend entrypoint (`app = create_app()`) |
| `core/` | Pure domain models (`core/domain/`), deterministic finance math (`core/finance/`), loader, progression, DAG |
| `persistence/` | SQLite/PostgreSQL DB adapter, migration runner, curriculum seeding, typed repositories |
| `migrations/` | Ordered SQLite + PostgreSQL DDL migrations |
| `retrieval/` | Corpus ingestion pipeline, `RetrievalService`, Pinecone/memory/embedding adapters, retrieval eval |
| `widgets/` | Python widget schemas, central registry, fixture builders |
| `agent/` | Structured tutor agent, turn planner, check grading, DAG decomposition, provider adapters |
| `assessment/` | Isolated short-test runtime, frozen sampler, deterministic & rubric graders, remediation |
| `mastery/` | Time-decay schedule, resurfacing queue, `ConceptMap` projections |
| `api/` | Thin FastAPI routers (`api/app.py`, `api/lesson.py`, `api/assessment.py`, `api/curriculum.py`, `api/mastery.py`, `api/widgets.py`, `api/entitlements.py`, `api/history.py`, `api/dev*.py`) |
| `web/src/app/api/bff/[...path]/route.ts` | WorkOS BFF proxy signing `x-learner-id` and streaming SSE/JSON responses |
| `web/src/components/lesson/` | Two-pane lesson workspace (`LessonShell.tsx`, `useLessonSession.ts`, `ChatPane.tsx`, `VisualPane.tsx`) |
| `web/src/components/assessment/` | Isolated short-test surface (`AssessmentSurface.tsx`, `QuestionCard.tsx`, `AssessmentResultView.tsx`) |
| `web/widgets/` | Interactive React + SVG teaching pictures |
| `web/e2e/` | Offline Playwright browser E2E suite |

## HTTP surface

All routes live under `/api` (except `GET /health`). Payloads are snake_case JSON (plus SSE on streaming lesson turns). See `api/ARCHITECTURE.md` for full parameter contracts.

| Method and path | Purpose |
| --- | --- |
| `GET /health` | Database dialect and catalog counts |
| `GET /api/curriculum` | 7 courses, modules, 163 lessons, unlock/completion state, `unlock_all` |
| `PUT /api/curriculum/preferences` | Persist `unlock_all` preference |
| `GET /api/curriculum/concepts/{concept_id}` | Concept drawer card with plain definition, prerequisites, mastery |
| `POST /api/lesson/{session_id}/start` | Start or restore a lesson (`LessonState`) |
| `POST /api/lesson/{session_id}/turn` | Submit a learner turn (`start`, `message`, `answer_check`, `confused`, `continue`, `jump_beat`) |
| `POST /api/lesson/{session_id}/progress` | Save beat position and widget states |
| `POST /api/lesson/{session_id}/complete` | Complete an exercise-only lesson (`has_test=False`) |
| `POST /api/assessment/create` | Sample and freeze a short test (or resume `in_progress`) |
| `GET /api/assessment/session/{session_id}` | List attempts for a lesson |
| `GET /api/assessment/{assessment_id}` | Fetch answer-key-stripped items and draft answers |
| `POST /api/assessment/{assessment_id}/save` | Append-only draft answer save while `in_progress` |
| `POST /api/assessment/{assessment_id}/discard` | Discard an active attempt cleanly |
| `POST /api/assessment/{assessment_id}/submit` | Seal attempt, grade deterministically + rubric, write mastery evidence |
| `GET /api/assessment/{assessment_id}/result` | Fetch immutable per-concept diagnostic result |
| `GET /api/mastery` · `GET /api/mastery/{concept_id}` | Mastery overview, decay queue, `ConceptMap`, and evidence ledger |
| `GET /api/widgets/catalog` · `POST /api/widgets/events` | Registered picture schemas and typed learner interaction events |
| `GET /api/course/history` | Read-only prior-course history for signed-in learners |
| `GET /api/entitlements/me` | Sanitized entitlement status (`DIVERSIFIED_BILLING_ENABLED`) |
| `GET/POST /api/dev/*` | Maintainer-only retrieval playground, widget gallery, item pool, and call traces |
