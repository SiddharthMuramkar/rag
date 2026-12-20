# Diversified

A beginner-first, desktop-first finance curriculum built around Prof. Aswath Damodaran's 7-Class syllabus — lectures, slides, verified public-company exhibits, isolated Mastery Tests, and Real-World Labs.

- **Guided Lessons & Native Visuals** walk beginners through 7 Classes and 163 Lessons (76 concepts, 148 prerequisite edges). Each Lesson pairs interactive left-pane Visuals (`visuals/` A2UI v1.0 wire contracts rendered by native React 19 + SVG in `web/src/components/visuals/`, with frozen `widgets/` fallback for Classes 2–7) with a plain-English Tutor streaming over 7-frame SSE.
- **Isolated Mastery Tests** sit on `/test/:assessmentId`, drawing from Damodaran post-class items across 136 testable Lessons (plus 27 exercise-only Lessons), with non-demoting interleaved recall and deterministic + isolated rubric grading. Only passing an isolated Mastery Test promotes a concept to `solid`.
- **Real-World Labs & Anchor Company** ground learning in frozen audited US GAAP SEC EDGAR 10-K filings for the Core-8 company library (`content/datasets/real_world_lab_library.json`, strictly outside Pinecone) with 24 Class 1 Trap Cards and persistent Decision Briefs.
- **Concept Map & Progress** track mastery (`unseen → introduced → working → solid`) with expanding spaced-recall decay, a calm Refresh Queue, and chronological Anchor Company Decision Briefs across `/map` and `/progress`.
- **Valuation Workbench** remains runnable at `/learn/beta` alongside Damodaran's valuation workflow until absorbed by Class 5 Lab 5.1 in Phase v2.6.

| # | Class | Lessons |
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
browser ──> Next.js 16 WorkOS BFF (web/src/app/api/bff/[...path]/route.ts)
        ──> FastAPI (app:app via api/app.py)
        ──> Bounded packages: core/ · agent/ · visuals/ · widgets/ · labs/ · retrieval/ · assessment/ · mastery/
        ──> SQLite locally / Neon PostgreSQL in production (persistence/)
```

See [SPEC.md](SPEC.md), [ARCHITECTURE.md](ARCHITECTURE.md), [GLOSSARY.md](GLOSSARY.md), and [docs/adr/](docs/adr/) for canonical contracts and architecture decisions.

## Requirements

- Python 3.12+ with [uv](https://docs.astral.sh/uv/)
- Node.js 20.9+ (CI uses Node 24) with pnpm 12

## Offline dev mode (no keys, no network)

Offline mode runs the entire app on deterministic local adapters and an in-memory search index over `prepared/` with zero external network calls. All Tier 1 CI checks and Playwright E2E suites run this way.

```bash
# 1. Build the local retrieval index (once)
RAGBOT_OFFLINE=1 uv run python -m retrieval.cli ingest

# 2. Backend on :8000
RAGBOT_OFFLINE=1 uv run uvicorn app:app --host 127.0.0.1 --port 8000 --reload

# 3. Web app on :3000 (RAGBOT_OFFLINE=1 skips WorkOS sign-in locally)
pnpm --dir web install
RAGBOT_OFFLINE=1 pnpm --dir web dev
```

Open `http://localhost:3000/learn`. A new learner starts with Class 1 Lesson 1 open. The **Unlock all / Jump ahead** switch opens every Lesson and persists via `PUT /api/curriculum/preferences`.

To test signed-in flows locally with a mock learner, run `RAGBOT_OFFLINE=1 RAGBOT_OFFLINE_MOCK_USER=1 pnpm --dir web dev` and visit `/map`, `/progress`, or `/learn/beta`.

## Live mode

Unset `RAGBOT_OFFLINE` and configure credentials in `.env` (backend) and your local web env file (see `web/.env.example`). Routing is explicit (`provider:model` or `RAGBOT_PROVIDER`) with zero silent `OPENAI_API_KEY` sniffing or silent `offline` production fallback:

| Variable | Required | Purpose |
| --- | --- | --- |
| `LITHOSAI_API_KEY` | LithosAI (primary) | Authenticates 5-call-site LithosAI requests (`DeepSeek-V4.1-Flash-ultra`, `Kimi-K3.1-Pro-ultra`) |
| `AI_GATEWAY_API_KEY` | Vercel AI Gateway | Optional model routing via Vercel AI Gateway (`VERCEL_AI_GATEWAY_API_KEY` or `VERCEL_OIDC_TOKEN`) |
| `OPENAI_API_KEY` | OpenAI / embeddings | Direct OpenAI models and `OpenAIEmbeddings` |
| `ANTHROPIC_API_KEY` | Anthropic | Direct Anthropic models |
| `RAGBOT_PROVIDER` | no | Selects `lithosai`, `vercel`, `openai`, `anthropic`, or `auto` |
| `TUTOR_MODEL` | no | Overrides routine `tutor` call site |
| `TUTOR_DEEP_MODEL` | no | Overrides escalated `tutor_deep` call site |
| `CHECK_GRADING_MODEL` | no | Overrides in-lesson `check_grading` call site |
| `GRADING_MODEL` | no | Overrides isolated Mastery Test `rubric_grading` call site |
| `ITEM_GEN_MODEL` | no | Overrides offline `item_generation` call site |
| `FALLBACK_MODEL` | no | Optional explicit last-resort fallback logged to `model_calls` |
| `PINECONE_API_KEY` | live search | Vector search & reranking via `retrieval/adapters/pinecone_store.py` |
| `DIVERSIFIED_VECTOR_STORE` | no | `pinecone` or `memory` |
| `DIVERSIFIED_EMBEDDINGS` | no | `pinecone`, `openai`, or `local` |
| `DIVERSIFIED_RERANKER` | no | `pinecone` or `local` |
| `DATABASE_URL` | live DB | Neon PostgreSQL DSN (`psycopg` 3); locally defaults to SQLite (`DIVERSIFIED_DB_DSN`) |
| `RAGBOT_BFF_HMAC_SECRET` | live auth | Shared HMAC-SHA256 secret signing `x-learner-id` between Next.js BFF and FastAPI |
| `WORKOS_CLIENT_ID`, `WORKOS_COOKIE_PASSWORD`, `NEXT_PUBLIC_WORKOS_REDIRECT_URI` | live web | WorkOS AuthKit sign-in for the Next.js app |
| `RAGBOT_MAINTAINER_IDS` | maintainer | Comma-separated learner IDs allowed to access `/api/dev/*` and `/dev/*` |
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

## Architecture & Core Contracts

- **Curriculum, Math & DAG (`core/`):** `content/curriculum/tracks.json`, `content/concepts/*.json`, and `content/sessions/*.json` hold the 7 Classes, 163 Lessons, 76 concepts, and 148 prerequisite edges. `core/finance/` is stdlib-only deterministic math (`adjustments.py`, `statements.py`, `lab_checks.py`, `lab_screen.py`, etc.).
- **Tutor & Inference (`agent/`):** `agent/service.py`, `agent/turn_planner.py`, `agent/decomposition.py`, `agent/tutor.py`, `agent/tutor_stream.py`, and `agent/memory_envelope.py` drive structured replies and 7-frame SSE streaming. Provider SDKs stay strictly inside `agent/adapters/`.
- **Native Visuals (`visuals/` & `web/src/components/visuals/`):** Pure A2UI v1.0 wire contracts, cognitive caps (`visuals/validator.py`), Class 1 + Lab `@macro` builders (`visuals/builders/`), and `core/finance/` dispatch (`visuals/calculators.py`, `api/finance.py`). Frozen legacy `widgets/` & `web/widgets/` remain as Classes 2–7 fallback.
- **Real-World Labs (`labs/`):** Isolated Core-8 SEC EDGAR 10-K loader (`labs/library.py`, `content/datasets/real_world_lab_library.json`), Lab syllabus firewall (`labs/firewall.py`), and Decision Brief persistence (`persistence/lab_repo.py`, `api/labs.py`).
- **Retrieval (`retrieval/`):** Five-stage ingestion pipeline (`retrieval/pipeline/`), corpus coverage ratchet (`retrieval/pipeline/corpus_coverage_baseline.json`), and `retrieval/service.py` backed by `memory_store.py` or `pinecone_store.py`. `postclass/` tests and Lab filings are strictly excluded.
- **Isolated Mastery Tests (`assessment/` & `api/assessment.py`):** Never imports `agent`, `retrieval`, or `labs`. Samples frozen tests from `content/items/*.json`, supports non-demoting interleaved recall and `misconception_ledger` writes, and enforces `100%` on critical objectives plus the canonical **two-thirds (`>= 2/3`)** pass mark (`PASS_THRESHOLD_FRACTION` in `assessment/remediation.py`).
- **Persistence (`persistence/` & `migrations/`):** Dialect-normalized SQLite/PostgreSQL storage (`migrations/001_initial_schema.sql` through `migrations/008_v2_labs_and_briefs.sql`).
- **Generated TypeScript contracts (`scripts/generate_ts_types.py`):** Compiles Pydantic schemas into `web/src/generated/domain.ts`, `web/src/generated/api.ts`, `web/src/generated/visuals.ts`, `web/src/generated/widgets.ts`, `web/src/generated/widgetRegistry.ts`, and `web/src/generated/courseOutline.ts`.

## Verification & Tiered Benchmarks

```bash
pnpm --dir web exec playwright install chromium   # once
./scripts/verify.sh                               # Tier 1 locked offline checks, TS codegen, coverage, build, smoke, Playwright E2E

# Tier 3 v2 Tutor & Lab benchmark CLI (offline smoke at $0 or --live with LithosAI keys)
uv run python -m eval.v2_tutor_benchmark.cli --help
```

Tests marked `@pytest.mark.live` (e.g., `tests/test_live_tutor.py`) and `--live` Tier 2/3 benchmark commands call external providers and are excluded from offline CI. Run them intentionally with provider credentials and a turn budget.

## Layout

| Path | What it owns |
| --- | --- |
| `app.py` | Uvicorn & Vercel backend entrypoint (`app = create_app()`) |
| `core/` | Pure domain models (`core/domain/`), stdlib finance math (`core/finance/`), loader, progression, DAG |
| `persistence/` | SQLite/PostgreSQL adapter, migration runner, seeding, typed repositories (`misconception_repo.py`, `lab_repo.py`, etc.) |
| `migrations/` | Ordered SQLite + PostgreSQL DDL migrations (`001`–`008`) |
| `retrieval/` | Corpus ingestion pipeline, coverage ratchet, `RetrievalService`, Pinecone/memory adapters, eval |
| `visuals/` | Pure A2UI v1.0 wire contracts, cognitive caps, `@macro` builders, `core/finance/` calculator dispatch |
| `widgets/` | Frozen legacy widget schemas, central registry, fixture builders (Classes 2–7 fallback) |
| `labs/` | Isolated Real-World Lab Core-8 filing loader, Trap Card models, syllabus firewall |
| `agent/` | Structured Tutor agent, 7-frame SSE streaming, 5-call-site LithosAI adapters, 3-layer memory envelope |
| `assessment/` | Isolated Mastery Test runtime, frozen sampler, deterministic & rubric graders, remediation |
| `mastery/` | Expanding decay schedule, Refresh Queue, `ConceptMap` projections |
| `api/` | Thin FastAPI routers (`api/app.py`, `api/lesson.py`, `api/lesson_visual_state.py`, `api/finance.py`, `api/labs.py`, `api/assessment.py`, `api/curriculum.py`, `api/mastery.py`, `api/widgets.py`, `api/entitlements.py`, `api/history.py`, `api/dev*.py`) |
| `eval/v2_tutor_benchmark/` | SHA-256-locked 12-persona Tier 3 SSE runner, Layer A contracts, Kimi Layer B judge, owner calibration CLI, SLA gates |
| `web/src/app/api/bff/[...path]/route.ts` | WorkOS BFF proxy signing `x-learner-id` and streaming SSE/JSON responses |
| `web/src/components/visuals/` | Thin native React 19 + SVG A2UI v1.0 renderer and 10 primitives |
| `web/src/components/lesson/` | Desktop two-pane Lesson workspace (`LessonShell.tsx`, `useLessonSession.ts`, `ChatPane.tsx`, `VisualPane.tsx`) |
| `web/src/components/assessment/` | Isolated Mastery Test surface (`AssessmentSurface.tsx`, `QuestionCard.tsx`, `AssessmentResultView.tsx`) |
| `web/widgets/` | Frozen legacy React + SVG teaching widgets |
| `web/e2e/` | Offline Playwright browser E2E suite |

## HTTP Surface

All routes live under `/api` (except `GET /health`). Payloads are snake_case JSON (plus 7-frame SSE on streaming turns). See `api/ARCHITECTURE.md` for full parameter contracts.

| Method and path | Purpose |
| --- | --- |
| `GET /health` | Database dialect and catalog counts |
| `GET /api/curriculum` | 7 Classes, modules, 163 Lessons, unlock/completion state, `unlock_all` |
| `PUT /api/curriculum/preferences` | Persist `unlock_all` preference |
| `GET /api/curriculum/concepts/{concept_id}` | Concept drawer card with plain definition, prerequisites, mastery |
| `POST /api/lesson/{session_id}/start` | Start or restore a Lesson (`LessonState`) |
| `POST /api/lesson/{session_id}/turn` | Thin synchronous learner turn endpoint for offline tests |
| `POST /api/lesson/{session_id}/turn/stream` | 7-frame SSE streaming Lesson turn (`ack`/`status`/`visual`/`delta`/`reset`/`final`/`error`) |
| `GET/POST /api/lesson/{lesson_id}/visual-state` | Local-first debounced A2UI Visual checkpoint persistence (zero LLM) |
| `POST /api/lesson/{session_id}/progress` | Save beat/rung position and widget states |
| `POST /api/lesson/{session_id}/complete` | Complete an exercise-only Lesson (`has_test=False`) |
| `POST /api/finance/compute` | Non-LLM deterministic `core/finance/` computation RPC returning `/computed/*` entries |
| `GET /api/labs` | Active Anchor Company, Core-8 company cards, and client-safe Lab catalog |
| `POST /api/labs/anchor` | Select or switch the learner's persistent Anchor Company |
| `GET /api/labs/briefs` | Signed-in learner's Anchor Company and chronological Decision Briefs timeline |
| `POST /api/labs/{lab_id}/skip` | Record a neutral baseline snapshot when skipping an optional Lab |
| `POST /api/labs/{lab_id}/start` | Start or resume a Real-World Lab workspace for the active Anchor Company |
| `POST /api/labs/{lab_id}/checkpoint` | Save Phase 1 Lab inputs or reopen Phase 1 from Phase 2 (`Revise Brief`) |
| `POST /api/labs/{lab_id}/commit` | Lock Phase 1 verdict, evidence pills, and falsifier into Phase 2 defense |
| `POST /api/labs/{lab_id}/turn/stream` | Stream a Phase 1 hint or Phase 2 Lab defense turn over 7-frame SSE |
| `POST /api/assessment/create` | Sample and freeze a Mastery Test (or resume `in_progress`) |
| `GET /api/assessment/session/{session_id}` | List attempts for a Lesson |
| `GET /api/assessment/{assessment_id}` | Fetch answer-key-stripped items and draft answers |
| `POST /api/assessment/{assessment_id}/save` | Append-only draft answer save while `in_progress` |
| `POST /api/assessment/{assessment_id}/discard` | Discard an active attempt cleanly |
| `POST /api/assessment/{assessment_id}/submit` | Seal attempt, grade deterministically + rubric, write mastery evidence & misconceptions |
| `GET /api/assessment/{assessment_id}/result` | Fetch immutable per-concept diagnostic result |
| `POST /api/assessment/{assessment_id}/review-handoff` | Record Review-with-Tutor handoff for a missed concept without leaking answer keys |
| `GET /api/mastery` · `GET /api/mastery/{concept_id}` | Mastery overview, Refresh Queue, `ConceptMap`, and evidence ledger |
| `GET /api/widgets/catalog` · `POST /api/widgets/events` | Legacy widget schemas and typed learner interaction events |
| `GET /api/course/history` | Read-only prior-course history for signed-in learners |
| `GET /api/entitlements/me` | Sanitized entitlement status (`DIVERSIFIED_BILLING_ENABLED`) |
| `GET/POST /api/dev/*` | Maintainer-only retrieval playground, A2UI macro preview (`/api/dev/visuals/macros`), widget gallery, item pool, and `/api/dev/calls` + session traces with §10 operational telemetry gates |
