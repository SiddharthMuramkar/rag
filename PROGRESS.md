# Diversified Build Progress

## Diversified v2 (Phases v2.0–v2.6, per [SPEC.md](SPEC.md) §10)

| Phase | Title | Status | Verification Command |
| --- | --- | --- | --- |
| v2.0 | Contracts, 7-Class DAG repair, stdlib math fixes (`lab_checks.py`, `lab_screen.py`, ASC 842), `007`/`008` migrations, `visuals/` & `labs/` boundaries, TS codegen | `done` | `./scripts/verify.sh` |
| v2.1 | Corpus backfill, per-Class coverage ratchet (`corpus_coverage_baseline.json`), hybrid Pinecone cutover, confidence-tiered cascade, 42-case holdout (offline done; live Tier 2 Pinecone calibration pending) | `in_progress` | `RAGBOT_OFFLINE=1 uv run pytest tests/test_retrieval.py` |
| v2.2 | 5-call-site LithosAI stack, `OpenAICompatibleProvider` + `MoonshotAIProvider`, logged `FallbackModel`, 7-frame SSE streaming, 3-layer memory, `/dev/traces` operational telemetry gates | `done` | `RAGBOT_OFFLINE=1 uv run pytest tests/test_inference_stack.py tests/test_dev_traces_telemetry.py` |
| v2.3 | Pure `visuals/` A2UI v1.0 catalog/caps/`@macro` builders, `api/finance.py`, native React 19 renderer (`web/src/components/visuals/`), Class 1 `v2_ladder` Lesson authoring | `done` | `./scripts/verify.sh` |
| v2.4 | Isolated Mastery Tests (Form A/B pools, non-demoting interleaved recall, `misconception_ledger`), revived `/map` Concept Map, `/progress` Decision Brief timeline + Refresh Queue | `done` | `./scripts/verify.sh` |
| v2.5 | Core-8 Lab library & 24 Class 1 Trap Cards, offline Lab route (`/learn/lab/[labId]`, Lab 1.1, Lab 1.2, Class 2 gate), Tier 3 benchmark harness (`eval/v2_tutor_benchmark/`), `/dev/traces` SLA gate panel, root doc cutover (`SPEC.md`); paid live Tier 3 + owner calibration + Neon preview pending | `in_progress` | `./scripts/verify.sh` + `uv run python -m eval.v2_tutor_benchmark.cli` |
| v2.6 | Classes 2–7 rollout (VLM/caption backfill, `portfolio.py`, remaining 15 Labs incl. `/learn/beta` absorption into `Lab 5.1`, 5 Class 7 Mastery Tests, legacy `widgets/` retirement) | `pending` | Per-Class Tier 1 + Tier 2 |

---

## Diversified v1 Archive (Phases 0–7)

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
