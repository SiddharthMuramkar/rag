# Diversified Build Progress (Phases 0–7)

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
