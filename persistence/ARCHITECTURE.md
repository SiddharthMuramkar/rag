# `persistence/` — Relational Storage, Migrations & Repositories

Plain-language guide to how Diversified stores curriculum structure, learner progress, assessments, mastery evidence, observability logs, and legacy course history in SQLite or PostgreSQL (§0.3, §10, §13.2).

## What goes in

- **Database connection string (DSN):** `sqlite:///data/diversified.db` or `:memory:` for local development and tests, or `postgresql://...` / `postgres://...` for Neon in production.
- **Ordered SQL migrations:** Numbered `.sql` files in `migrations/` (`001_initial_schema.sql` defining all 20 normative §10 tables, `002_lesson_turns.sql`, `003_linear_progression.sql` adding `user_preferences` and `session_completions` with `test_passed` / `lesson_completed`, `004_entitlements.sql` adding `learner_entitlements`, `payment_events`, and `checkout_sessions`, `005_turn_idempotency.sql` adding idempotent `client_turn_id` on `lesson_turns`, `006_seed_metadata.sql` adding `seed_metadata` for content-hash startup seed skipping, `007_v2_memory_and_telemetry.sql` adding v2 `review_stage`, `model_calls` telemetry columns, `lesson_progress` ladder/visual/goal columns, and `misconception_ledger`, `008_v2_labs_and_briefs.sql` adding `anchor_companies`, `lab_sessions`, `decision_briefs`, and `lab_completions`, and `009_v2_retrieval_preview_only.sql` adding `preview_only` on `retrieval_calls`).
- **Curriculum seed inputs:** Validated `Track` records, `ConceptGraph`, `CurriculumCatalog` (7 courses, 163 sessions, 76 concepts, 148 prerequisite edges, modules, objectives, beats), and baseline Damodaran post-class assessment items from `content/items/*.json` (730 items across 136 testable sessions).
- **Validated domain models:** `LessonProgress`, `TutorTurn`, `WidgetEvent`, `RemediationPath`, `Item`, `Assessment`, `Attempt`, `Response`, `ItemGrade`, `ConceptBreakdown`, `Mastery`, `MasteryEvidence`, and `ModelCallRecord`, plus a signed-in learner's `user_id` for read-only legacy history lookups.

## What comes out

- **Dialect-normalized transactions (`Database.transaction()`):** Translates `?` SQL placeholders to `%s` on PostgreSQL, enables `PRAGMA foreign_keys = ON` and `WAL` mode on SQLite, and commits or rolls back atomically.
- **Concurrency-safe idempotent migrations (`apply_migrations()`):** Acquires a transaction lock (`pg_advisory_xact_lock` on Postgres, `BEGIN IMMEDIATE` on SQLite), applies unapplied `.sql` files in order, and records each version in `schema_migrations`.
- **Idempotent baseline curriculum rows:** Upserts canonical `tracks`, `concepts`, `concept_edges`, `modules`, `sessions`, `objectives`, `beats`, and the `/dev/widgets` sandbox fixture on startup without wiping learner rows.
- **Lesson resume & telemetry state:** Per-beat checkpoints and merged widget states (`lesson_progress`), per-track resume pointers (`enrollments`), ordered tutor turns (`lesson_turns`), typed `widget_events`, and adaptive decomposition `remediation_paths`.
- **Pre-test item pool & frozen assessments:**
  - `ItemPoolRepository` manages pre-test items in `item_pool` (idempotent startup seeding that preserves `/dev/items` edits, upserts, and filtered lookups).
  - `AssessmentRepository` persists immutable frozen `assessments` (`frozen = 1`), append-only `responses` (locked against closed attempts), clean `discard_attempt` transitions, and **atomic grading + mastery finalization**: `finalize_submitted_attempt()` locks the `in_progress` attempt, confirms no new draft response arrived during grading (`response_count` check), writes the sealed result, and executes `write_mastery(conn)` on the **same SQL connection/transaction** so a concurrent edit or mid-write failure rolls back both the attempt result and mastery evidence together.
- **Auditable mastery state:** `MasteryRepository` updates `mastery` (including expanding active-recall `review_stage` via `record_lesson_evidence`, `record_active_recall`, and `record_assessment_evidence(..., role=...)`) and appends immutable `mastery_evidence` rows, enforcing §9.1 and ADR-0004 (passive `lesson_ack` never extends intervals; missed `interleaved_review` preserves earned `solid` mastery while resetting `review_stage = 0` and flagging immediate resurfacing) and accepting an optional shared `Connection` for atomic assessment commits.
- **Cross-Class misconception ledger & Anchor Company briefs:** `MisconceptionRepository` (`persistence/misconception_repo.py`) owns deterministic `active → reviewed → resolved` transitions across SQLite and Postgres with shared-connection atomicity for `assessment/submission.py` and in-lesson check verification. `LabRepository` (`persistence/lab_repo.py`) implements `LabRepositoryPort` for `anchor_companies`, `lab_sessions`, `decision_briefs`, and `lab_completions`.
- **First-class observability tables:** Structured `model_calls` rows (`persistence/model_calls.py`) and `retrieval_calls` rows (schema in `migrations/001_initial_schema.sql` + `migrations/009_v2_retrieval_preview_only.sql`, written and queried via `Database.transaction()` by `retrieval/call_log.py`) stored as relational tables rather than log files.
- **Read-only legacy course history:** `read_legacy_history()` (`persistence/legacy_history.py`) reads previous-course `learner_state` and `test_attempts` tables if they already exist (supporting both Postgres `JSONB`/`TIMESTAMPTZ` and SQLite `TEXT`), strictly scoped to the signed-in learner, with pagination and zero table creation or writes.
- **Purchase entitlements & checkout ledger:** `EntitlementRepository` (`persistence/entitlement_repo.py`) persists per-learner `learner_entitlements`, deduplicated `payment_events` (`UNIQUE(provider, provider_event_id)`), and strictly learner-owned `checkout_sessions`, plus `has_legacy_progress()` grandfathering lookups across existing progress, enrollment, attempt, and completion tables.

## Module map

| File | Responsibility |
| --- | --- |
| `migrations/001_initial_schema.sql` | Initial SQLite + PostgreSQL DDL for the 20 normative §10 tables and core indexes (including `model_calls` and `retrieval_calls`). |
| `migrations/002_lesson_turns.sql` | Adds `lesson_turns` for structured mid-lesson resume and per-session traces. |
| `migrations/003_linear_progression.sql` | Adds `user_preferences` (`unlock_all` toggle) and `session_completions` (`test_passed` / `lesson_completed`) for linear 7-class progression. |
| `migrations/004_entitlements.sql` | Additive SQLite + PostgreSQL DDL for `learner_entitlements`, `payment_events` (`UNIQUE(provider, provider_event_id)`), and `checkout_sessions`. |
| `migrations/005_turn_idempotency.sql` | Adds `client_turn_id` and partial unique index on `lesson_turns` so retries and reloads never duplicate tutor turns. |
| `migrations/006_seed_metadata.sql` | Adds `seed_metadata` table tracking seeded curriculum + item-pool SHA-256 fingerprint for fast cold starts. |
| `migrations/007_v2_memory_and_telemetry.sql` | Strictly additive v2 schema: `mastery.review_stage`, `model_calls` provider/effort/cache/TTFT/fallback telemetry columns, `lesson_progress` `active_rung`/`visual_state_json`/`goal_evidence_json` columns, and `misconception_ledger`. |
| `migrations/008_v2_labs_and_briefs.sql` | Strictly additive v2 Real-World Lab tables: `anchor_companies`, `lab_sessions`, `decision_briefs`, and `lab_completions`. |
| `migrations/009_v2_retrieval_preview_only.sql` | Strictly additive v2 column `retrieval_calls.preview_only` (`0`/`1`) preserving tangent preview telemetry. |
| `persistence/cli.py` | Explicit `uv run diversified-seed` / `python -m persistence.cli` CLI to run migrations and seed curriculum + item pool outside app cold start. |
| `persistence/entitlement_repo.py` | `EntitlementRepository` and `CheckoutSessionRecord`: atomic entitlement upserts, idempotent payment event recording/application, grandfathering checks, and learner-isolated checkout sessions. |
| `persistence/progression.py` | `ProgressionRepository`: persisted `unlock_all` preferences and `session_completions` reads/writes (supports shared `Connection` for atomic assessment commits). |
| `persistence/db.py` | `Database` and `Connection` adapter: dialect detection (`sqlite` / `postgres`), `?` → `%s` translation, SQLite pragmas, and transactional context manager. |
| `persistence/migrator.py` | Concurrency-locked, idempotent numbered `.sql` migration runner and `schema_migrations` version tracker. |
| `persistence/seed.py` | Idempotent `ensure_user()` and `seed_baseline_rows()` for tracks, concepts, `concept_edges` reconciliation (deleting obsolete edges and updating reasons), and the `/dev/widgets` sandbox fixture. |
| `persistence/seed_catalog.py` | Helper `seed_catalog_rows()` upserting `modules`, `sessions`, `objectives`, and `beats` rows from `CurriculumCatalog`. |
| `persistence/lessons.py` | `lesson_progress` (including v2 `active_rung`, `visual_state_json`, `goal_evidence_json`), `enrollments`, `lesson_turns`, and live `merge_widget_state()` persistence for exact resume. |
| `persistence/visual_state.py` | Non-LLM checkpoint read/write helpers (`extract_visual_state`, `save_visual_state_checkpoint`, `load_visual_state_checkpoint`) storing validated A2UI `VisualSurfaceSnapshot` + compact surface history inside `lesson_progress.visual_state_json`. |
| `persistence/widget_events.py` | Validates session/beat ownership, records typed `WidgetEvent` rows to `widget_events`, and merges state into `lesson_progress`. |
| `persistence/remediation.py` | Saves and queries adaptive decomposition `RemediationPath` records (`remediation_paths`). |
| `persistence/item_pool.py` | `ItemPoolRepository`: SQL serialization, idempotent seeding, upserting, and filtered reads for pre-test `item_pool` items. |
| `persistence/assessment_repo.py` | `AssessmentRepository`: delegates item-pool methods to `ItemPoolRepository` and owns frozen `assessments` (including `item_roles`), `attempts`, append-only `responses`, discard, and atomic `finalize_submitted_attempt()`. |
| `persistence/mastery_repo.py` | `MasteryRepository`: `mastery` (including active-recall expanding `review_stage`, `record_active_recall`, and `role`-aware assessment writes) + immutable `mastery_evidence` persistence, §9.1 level rules, and shared-connection transaction support. |
| `persistence/misconception_repo.py` | `MisconceptionRepository`: portable SQLite/Postgres CRUD and strict forward `active → reviewed → resolved` transitions for `misconception_ledger` with shared-connection atomicity. |
| `persistence/lab_repo.py` | `LabRepository`: portable SQLite/Postgres implementation of `LabRepositoryPort` for `anchor_companies`, `lab_sessions`, `decision_briefs`, and `lab_completions`. |
| `persistence/model_calls.py` | Writes and queries first-class `model_calls` observability rows (including provider, reasoning effort, cached input tokens, TTFT, and fallback flag). |
| `persistence/legacy_history.py` | Read-only adapter for previous-course `learner_state` and `test_attempts` history with Postgres/SQLite compatibility and private-field stripping. |
| `persistence/__init__.py` | Public package re-exports (`Database`, `Connection`, `AssessmentRepository`, `ItemPoolRepository`, `LabRepository`, `MasteryRepository`, `MisconceptionRepository`, migration/seed/repository helpers). |

## Which file to edit to change behavior X

| To change behavior X | Edit this file |
| --- | --- |
| Add a table, column, check constraint, or index | Add a new numbered `migrations/00N_*.sql` (never edit shipped migrations) |
| Change SQLite pragmas, Postgres connection setup, or placeholder translation | `persistence/db.py` |
| Change migration locking or SQL statement splitting | `persistence/migrator.py` |
| Change startup curriculum seeding, `ensure_user`, `concept_edges` reconciliation, or `/dev/widgets` sandbox rows | `persistence/seed.py` (and `persistence/seed_catalog.py` for modules/sessions/objectives/beats) |
| Change linear progression `unlock_all` preferences or `session_completions` persistence | `persistence/progression.py` |
| Change lesson resume checkpoints, track enrollments, or structured turn history | `persistence/lessons.py` |
| Change widget event validation/storage or how widget changes merge into `lesson_progress` | `persistence/widget_events.py` (and `merge_widget_state` in `persistence/lessons.py`) |
| Change adaptive decomposition path storage or active-path lookup | `persistence/remediation.py` |
| Change pre-test `item_pool` seeding, upserts, or query filters | `persistence/item_pool.py` |
| Change frozen assessment creation, append-only responses, attempt locking, discard, or atomic submit + mastery commit | `persistence/assessment_repo.py` |
| Change mastery level transitions, expanding active-recall intervals, §9.1 test-only `solid` enforcement, or evidence ledger queries | `persistence/mastery_repo.py` (and pure transition rules in `core/domain/mastery.py`) |
| Change `misconception_ledger` state transitions (`active → reviewed → resolved`) or queries | `persistence/misconception_repo.py` |
| Change Anchor Company selection, Lab session checkpoints, Decision Briefs, or Lab completion storage | `persistence/lab_repo.py` |
| Change how `model_calls` rows are stored or filtered | `persistence/model_calls.py` |
| Change how `retrieval_calls` rows are written or queried | `retrieval/call_log.py` (schema in `migrations/001_initial_schema.sql` + `migrations/009_v2_retrieval_preview_only.sql`) |
| Change read-only previous-course history mapping, title lookup, or pagination | `persistence/legacy_history.py` |
| Change purchase entitlements, idempotent payment event storage, legacy grandfathering lookup, or checkout session ownership | `persistence/entitlement_repo.py` (and `migrations/004_entitlements.sql`) |

## Hard rules

- **Never alter an already-shipped migration file** after release; always add the next numbered `.sql` file and keep DDL compatible with both SQLite 3 and PostgreSQL.
- **Frozen assessments & append-only responses:** `assessments` are frozen at creation (`frozen = 1`); `responses` are strictly append-only while an attempt is `in_progress`; `finalize_submitted_attempt()` commits the sealed result and its `mastery`/`mastery_evidence` updates in one transaction.
- **First-class observability:** `model_calls` and `retrieval_calls` are relational SQL tables, never ad-hoc log files.
- **Read-only legacy compatibility:** `legacy_history.py` must never create, migrate, or write to legacy tables, and must never leak private JSON fields across accounts.
- **Referential integrity:** Keep `PRAGMA foreign_keys = ON` active on SQLite; never bypass foreign-key or check constraints.
