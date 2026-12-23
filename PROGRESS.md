# Where the build stands

## Version 3 (December 2026)

Every lesson was written again as three steps, each with one idea, one picture you can move, one question and one clip. [SPEC.md](SPEC.md) says what it should be, and [docs/release.md](docs/release.md) how to put it live.

| Part | What there is | Check it with |
| --- | --- | --- |
| Lessons | All 163, one file each in `content/lessons/` | `uv run python scripts/publish_lessons.py --check` |
| Lesson page | `web/src/components/player/` and `web/src/components/scene/`, built before anyone opens it | `pnpm --dir web test` |
| Tutor | `classroom/`, beside every step | `RAGBOT_OFFLINE=1 uv run pytest tests/test_classroom_ask.py tests/test_classroom_tutor.py` |
| Short test | Five written questions at the end of a lesson, graded without a model | `RAGBOT_OFFLINE=1 uv run pytest tests/test_short_test.py tests/test_short_test_result.py` |
| Search | Pinecone, with a local index behind it | `RAGBOT_OFFLINE=1 uv run python -m retrieval.cli eval` |
| Earlier versions | Both older lesson players, the older tests and the older pictures are gone. What people did in them still counts. | `RAGBOT_OFFLINE=1 uv run pytest tests/test_old_learners.py tests/test_legacy_history.py` |

To check all of it, run `./scripts/verify.sh`. It hasn't been released yet.

---

The tables below are history. They say what was built at the time. Version 3 replaced much of it, so some of the files and commands they name are gone.

## Version 2 (phases v2.0 to v2.6)

| Phase | Title | Status | Verification Command |
| --- | --- | --- | --- |
| v2.0 | Contracts, 7-Class DAG repair, stdlib math fixes (`lab_checks.py`, `lab_screen.py`, ASC 842), `007`/`008` migrations, `visuals/` & `labs/` boundaries, TS codegen | `done` | `./scripts/verify.sh` |
| v2.1 | Corpus backfill, per-Class coverage ratchet (`corpus_coverage_baseline.json`), hybrid Pinecone cutover, confidence-tiered cascade, 42-case holdout (offline done; live Tier 2 Pinecone calibration pending) | `in_progress` | `RAGBOT_OFFLINE=1 uv run pytest tests/test_retrieval.py` |
| v2.2 | 5-call-site LithosAI stack, `OpenAICompatibleProvider` + `MoonshotAIProvider`, logged `FallbackModel`, 7-frame SSE streaming, 3-layer memory, `/dev/traces` operational telemetry gates | `done` | `RAGBOT_OFFLINE=1 uv run pytest tests/test_inference_stack.py tests/test_dev_traces_telemetry.py` |
| v2.3 | Pure `visuals/` A2UI v1.0 catalog/caps/`@macro` builders, `api/finance.py`, native React 19 renderer (`web/src/components/visuals/`), Class 1 `v2_ladder` Lesson authoring | `done` | `./scripts/verify.sh` |
| v2.4 | Isolated Mastery Tests (Form A/B pools, non-demoting interleaved recall, `misconception_ledger`), revived `/map` Concept Map, `/progress` Decision Brief timeline + Refresh Queue | `done` | `./scripts/verify.sh` |
| v2.5 | Eight companies' filed figures, two optional practice labs (`/learn/lab/[labId]` and a page for each company), Tier 3 benchmark harness (`eval/v2_tutor_benchmark/`), `/dev/traces` SLA gate panel, root doc cutover (`SPEC.md`); paid live Tier 3 + owner calibration + Neon preview pending | `in_progress` | `./scripts/verify.sh` + `uv run python -m eval.v2_tutor_benchmark.cli` |
| v2.6 | Classes 2–7 rollout (VLM/caption backfill, `portfolio.py`, remaining 15 Labs incl. `/learn/beta` absorption into `Lab 5.1`, 5 Class 7 Mastery Tests, legacy `widgets/` retirement) | `pending` | Per-Class Tier 1 + Tier 2 |

Changed in December 2026: the concept map is gone, and `/map` leads to `/progress`. The valuation workbench at `/learn/beta` became `/value`, with the full version at `/value/full`.

---

## Version 1 (phases 0 to 7)

| Phase | Title | Status | Verification Command |
| --- | --- | --- | --- |
| Phase 0 | Contracts (`core/domain/`, Concept DAG, SQL migrations, TS codegen, boundary tests) | `done` | `./scripts/verify.sh` |
| Phase 1 | Retrieval (idempotent ingestion pipeline, Pinecone + in-memory adapters, concept-filtered retrieval, eval harness, `/dev/retrieval`) | `done` | `./scripts/verify.sh` |
| Phase 2 | Widget system (registry, three-file rule, generated types, `/dev/widgets`, 4 widgets + server events) | `done` | `./scripts/verify.sh` |
| Phase 3 | Tutor (Pydantic AI agent, `TutorTurn`, prompt versioning, model adapter, lesson beat rail + resume, adaptive decomposition) | `done` | `./scripts/verify.sh` |
| Phase 4 | Assessment (item pool, generation, `/dev/items`, frozen assessments, isolated `/test/:assessmentId`, deterministic + rubric grading, remediation) | `done` | `./scripts/verify.sh` |
| Phase 5 | Mastery & weave (levels, evidence records, decay, re-surfacing, `ConceptMap`, cross-track callbacks) | `done` | `./scripts/verify.sh` |
| Phase 6 | Depth (remaining widgets incl. `ValuationModel` & `SensitivityTornado`, remaining tracks, Capstone) | `done` | `./scripts/verify.sh` |
| Phase 7 | Legibility (root `ARCHITECTURE.md`, per-module `ARCHITECTURE.md`, `CHANGE-RECIPES.md`, `<=300`-line audit) | `done` | `./scripts/verify.sh` |
