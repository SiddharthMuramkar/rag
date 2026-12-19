# `api/` — Thin Typed FastAPI Routers (§11)

## What Goes In
- HTTP JSON requests forwarded by the Next.js WorkOS BFF proxy (`/api/bff/<path>` → FastAPI `/<path>`).
- Signed WorkOS learner identity headers (`x-learner-id`, `x-learner-sig`) verified via HMAC-SHA256 against `RAGBOT_BFF_HMAC_SECRET`.

## What Comes Out
- Strictly typed Pydantic v2 response models mirrored into `web/src/generated/api.ts`, `web/src/generated/domain.ts`, and `web/src/generated/widgets.ts` by `scripts/generate_ts_types.py`.
- Unauthenticated health telemetry at `GET /health` reporting database dialect and live catalog counts (7 classes, 163 sessions, 76 concepts, 148 edges, 730 active assessment pool items).

## Module Inventory
- `api/__init__.py` — Re-exports `create_app`.
- `api/app.py` — App factory (`create_app`): resolves database DSN (`DATABASE_URL`, or `DIVERSIFIED_PREVIEW_DATABASE_URL` / `/tmp/diversified-preview.db` on preview), runs SQL migrations, loads the curriculum (7 classes, 163 sessions, 76 concepts, 148 edges), seeds baseline rows and 730 assessment pool items, validates explicit provider/model routing (failing fast in production without silent `offline` fallback), verifies non-empty retrieval corpus on Vercel `production`/`preview`, configures opt-in Logfire telemetry (`api/telemetry.py`), wires services onto `app.state`, mounts learner and maintainer routers, maps exhausted provider calls to HTTP `502` with `call_id` (and retrieval outages to `503`), and serves `GET /health`.
- `api/telemetry.py` — Opt-in Logfire + Pydantic AI telemetry (`configure_telemetry`), active only when `LOGFIRE_TOKEN`/`LOGFIRE_API_KEY` is set, with PII/header scrubbing and `include_content=False` by default.
- `api/identity.py` — Signed WorkOS BFF identity gate (`resolve_user_id`, `require_maintainer`, `is_local_offline`).
- `api/curriculum.py` (`/api/curriculum`):
  - `GET /api/curriculum` — 7 Damodaran Online classes, modules, and 163 sessions with linear unlock/completion state, `unlock_all` flag, `resume_session_id`, and assessment pass/in-progress status.
  - `PUT /api/curriculum/preferences` — persists the learner's `"Unlock all / Jump ahead"` preference (`unlock_all: bool`).
  - `GET /api/curriculum/concepts/{concept_id}` — clickable Concept Drawer card with plain definition, mastery, prerequisites, dependents, and origin session title.
- `api/lesson.py` (`/api/lesson`):
  - `POST /api/lesson/{session_id}/start` — start at Beat 1 or restore exact beat, turns, active remediation, and widget state.
  - `POST /api/lesson/{session_id}/turn` — thin synchronous turn endpoint for deterministic offline tests and jump-beat requests.
  - `POST /api/lesson/{session_id}/turn/stream` — 7-frame SSE streaming turn endpoint (`ack`, `status`, `visual`, `delta`, `reset`, `final`, `error`) opening immediately before check grading or model calls.
  - `POST /api/lesson/{session_id}/progress` — save beat position and widget states without invoking the tutor model.
  - `POST /api/lesson/{session_id}/complete` — marks an exercise-only (`has_test=False`) session complete and returns updated state + `next_session_id`.
- `api/lesson_visual_state.py` (`/api/lesson`):
  - `GET /api/lesson/{lesson_id}/visual-state`, `POST /api/lesson/{lesson_id}/visual-state` — local-first, zero-LLM checkpoint persistence & reload for active A2UI Visual surfaces in `lesson_progress.visual_state_json`.
- `api/labs.py` (`/api/labs`):
  - `GET /api/labs` — active Anchor Company, Core-8 onboarding cards (4 starters + all 8), and client-safe Lab availability (Trap Cards stripped).
  - `POST /api/labs/anchor` — select or switch the Learner's persistent Anchor Company (switching resets active Phase 1 state and persists a neutral `baseline_snapshot`).
  - `GET /api/labs/briefs` — signed-in learner's selected Anchor Company, chronological saved `DecisionBrief` timeline (including neutral `baseline_snapshot` records, optional `?ticker=` filter), and plain-English titles for all 17 Real-World Labs.
  - `POST /api/labs/{lab_id}/skip` — records a neutral `baseline_snapshot` when skipping optional Labs (rejected on Class-end gates).
  - `POST /api/labs/{lab_id}/start`, `POST /api/labs/{lab_id}/checkpoint`, `POST /api/labs/{lab_id}/commit` — Phase 1 workspace start/resume (with validated A2UI `visual_surface`), checkpoint save / **Revise Brief** reopen, and draft commitment into Phase 2 defense.
  - `POST /api/labs/{lab_id}/turn/stream` — 7-frame SSE streaming endpoint for Phase 1 Socratic hints (`tutor`, zero Trap Cards) and Phase 2 *Defend Your Call* (`tutor_deep`, server-only active-pair Trap Cards, `[ERR]` misconception gating, `[OP]` stress question, completed `DecisionBrief` save).
- `api/assessment.py` (`/api/assessment` — isolated, zero `agent`/`retrieval` imports):
  - `POST /api/assessment/create` — sample and freeze a fresh Assessment from `item_pool` (or resume `in_progress`).
  - `GET /api/assessment/session/{session_id}` — list past and active attempts for one Session.
  - `GET /api/assessment/{assessment_id}` — fetch answer-key-stripped frozen items and draft responses.
  - `POST /api/assessment/{assessment_id}/save` — append-only draft response save while `in_progress` (409 after submit/discard).
  - `POST /api/assessment/{assessment_id}/discard` — discard a partial attempt cleanly without scoring or failing.
  - `POST /api/assessment/{assessment_id}/submit` — seal attempt, run deterministic + isolated rubric grading, write `assessment_item` mastery evidence, return per-Concept work order.
  - `GET /api/assessment/{assessment_id}/result` — fetch immutable per-Concept diagnostic result for a submitted attempt.
- `api/mastery.py` (`/api/mastery`):
  - `GET /api/mastery` — live per-Concept mastery state, time-decayed confidence, due-for-refresh queue, recent evidence, and validated `ConceptMap` `WidgetMount`.
  - `GET /api/mastery/{concept_id}` — one Concept's decay schedule, DAG links, and immutable `MasteryEvidence` audit ledger.
- `api/widgets.py` (`/api/widgets`):
  - `GET /api/widgets/catalog` — all 15 registered widgets with props and event JSON schemas.
  - `POST /api/widgets/validate` — server-side `WidgetMount` validation returning a normalized mount or explicit errors.
  - `POST /api/widgets/events` — validates typed `WidgetEvent` payloads against widget schemas, persists to `widget_events`, and merges state into `lesson_progress.widget_states`.
  - `GET /api/widgets/events` — lists recent persisted `WidgetEvent` rows.
- `api/finance.py` (`/api/finance` — non-LLM, zero `agent`/`retrieval`/`persistence` imports):
  - `POST /api/finance/compute` — validates typed `FinanceComputeRequest` (`operation`, `params`, optional `unit_scale`), dispatches deterministically through `visuals.calculators.dispatch_finance_calculation`, returns `FinanceComputeResponse` with structured `result` plus flattened `/computed/*` `DataModelEntry` rows, and rejects invalid inputs with HTTP 422.
- `api/history.py` (`/api/course/history`):
  - `GET /api/course/history` — read-only compatibility endpoint returning the signed-in learner's previous-course lessons and paginated `test_attempts` via `persistence/legacy_history.py` (`Cache-Control: private, no-store`; rejects `offline-learner` with 401).
- `api/entitlements.py` (`/api/entitlements`, feature-flagged by `DIVERSIFIED_BILLING_ENABLED`, default `0`):
  - `GET /api/entitlements/me` — returns sanitized `LearnerEntitlement` (no provider customer/reference/event secrets) and `EntitlementAccessDecision` (`Cache-Control: private, no-store`; `allowed=True` with `reason="billing_disabled"` while flag is off).
  - `POST /api/entitlements/checkout` — returns HTTP 503 with plain-English message while billing is disabled or unverified.
  - `POST /api/entitlements/reconcile` — HMAC-SHA256-verified payment event reconciliation (`x-billing-signature` + `DIVERSIFIED_BILLING_WEBHOOK_SECRET`), returning HTTP 503 when billing is disabled and enforcing learner ownership plus server-side offer validation.
- `api/dev.py` (`/api/dev`, maintainer-only):
  - `GET /api/dev/retrieval/meta`, `POST /api/dev/retrieval/search`, `GET /api/dev/retrieval/logs` — retrieval playground supporting hybrid dense+sparse status, `session_ids`, `widen_tracks`, `preview_only`, `"lab_guide"` filter, cascade widening tier, `rewritten_query`, `llm_rewrite_used` / latency, rerank scores, and verified DAG presets.
  - `GET /api/dev/widgets/fixtures` — canonical validated fixture mounts for all 15 widgets rendered on `/dev/widgets`.
- `api/dev_items.py` (`/api/dev/items`, maintainer-only):
  - `GET /api/dev/items`, `POST /api/dev/items/generate`, `PATCH /api/dev/items/{item_id}` — pre-test item pool inspection, grounded generation (`reviewed=False`), approval, editing, and deactivation.
- `api/dev_telemetry.py` — Pure operational telemetry-gate aggregation over persisted `model_calls` (`CallSiteTelemetry`, `TelemetryGateCheck`, `DevTracesSummary`, `summarize_model_calls`): computes per-`call_site` p50/p90 TTFT, p90 total latency, Turn-2+ prefix cache hit rate (excluding Turn 1), fallback counts, SSE `event: reset` rate, `UsageLimits` breach counts, and §10 SLA gate checks.
- `api/dev_traces.py` (`/api/dev`, maintainer-only):
  - `GET /api/dev/calls` — recent `model_calls` (including `provider`, `reasoning_effort`, `cached_input_tokens`, `ttft_ms`, `fallback_used`), `retrieval_calls`, and `DevTracesSummary` (aggregate KPIs, per-`call_site` percentiles, Turn-2+ cache hit rate, reset rate, `UsageLimits` breaches, and §10 operational gate checks).
  - `GET /api/dev/sessions/{session_id}/trace` — end-to-end chronological trace and operational telemetry `summary` for one learner Session.
- `api/dev_visuals.py` (`/api/dev/visuals`, maintainer-only):
  - `GET /api/dev/visuals/macros` — returns all 10 A2UI v1.0 primitive rules, cognitive caps, and server-built validated previews for all registered `@macro` surfaces.
  - `POST /api/dev/visuals/macros/{macro_name}/preview` — renders a deterministic `@macro` preview with custom parameter overrides (zero LLM calls).

## Which File To Edit
| To change... | Edit |
| --- | --- |
| App startup, DB/hosting guards, `/health`, or router mounting | `api/app.py` |
| WorkOS BFF HMAC signature verification or maintainer allowlist | `api/identity.py` |
| Curriculum overview or Concept Drawer payloads | `api/curriculum.py` (then run `uv run python scripts/generate_ts_types.py`) |
| Lesson start, turn, or progress checkpoint endpoints | `api/lesson.py` (then run `scripts/generate_ts_types.py`) |
| Real-World Lab catalog, Anchor picker, Phase 1/2 HTTP/SSE endpoints, or Decision Brief history | `api/labs.py` or `labs/` (then run `scripts/generate_ts_types.py`) |
| Isolated assessment endpoints or view payloads | `api/assessment.py` or `assessment/views.py` (then run `scripts/generate_ts_types.py`) |
| Mastery overview, decay queue, or Concept ledger payloads | `api/mastery.py` or `mastery/views.py` (then run `scripts/generate_ts_types.py`) |
| Anchor Company and Decision Brief timeline endpoint | `api/labs.py` or `persistence/lab_repo.py` (then run `scripts/generate_ts_types.py`) |
| Widget catalog, mount validation, or event endpoints | `api/widgets.py` (then run `scripts/generate_ts_types.py`) |
| Non-LLM deterministic finance compute RPC endpoint | `api/finance.py` or `visuals/calculators.py` (then run `scripts/generate_ts_types.py`) |
| Prior-course history compatibility endpoint | `api/history.py` or `persistence/legacy_history.py` |
| Feature-flagged purchase entitlements, checkout gate, or signed reconciliation endpoints | `api/entitlements.py`, `persistence/entitlement_repo.py`, or `core/domain/entitlements.py` |
| Maintainer retrieval playground or widget gallery fixtures | `api/dev.py` (then run `scripts/generate_ts_types.py`) |
| Maintainer item-pool inspection, generation, or review | `api/dev_items.py` (then run `scripts/generate_ts_types.py`) |
| Maintainer `model_calls` / `retrieval_calls`, operational SLA gates, or session traces | `api/dev_traces.py` or `api/dev_telemetry.py` (then run `scripts/generate_ts_types.py`) |

## Boundary & Isolation Rules
- **Signed WorkOS BFF verification:** Every learner router mounts with `Depends(resolve_user_id)`; every `/api/dev*` router mounts with `Depends(require_maintainer)` (checks `RAGBOT_MAINTAINER_IDS`, returns 404 to non-maintainers). Only `GET /health` is unauthenticated.
- **Hosted fail-closed auth & DB isolation:** `is_local_offline()` allows unsigned `offline-learner` requests *only* when `RAGBOT_OFFLINE=1` and `VERCEL_ENV` is not `production` or `preview` (verified by `tests/test_release_contract.py`). Production fails fast if `DATABASE_URL` is not Postgres; preview never reads production `DATABASE_URL`; hosted deployments fail fast if the retrieval corpus is empty.
- **Assessment isolation (§4.2):** `api/assessment.py` never imports `agent`, `retrieval`, `assessment.generator`, or `assessment.adapters` (AST-enforced by `tests/test_boundaries.py`).
- **No gamification (§1.4):** Zero banned tokens (`streak`, `leaderboard`, `badge`, `xp_points`, `countdown`, `timer_seconds`) in `api/` (`tests/test_boundaries.py`).
- **Thin HTTP boundary:** Keep finance math, DAG logic, SQL queries, and LLM calls in their owning packages; regenerate TypeScript types with `uv run python scripts/generate_ts_types.py` after any schema edit.
