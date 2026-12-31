# `persistence/`: the database

Everything that has to be there tomorrow: where each learner is, what they answered, what they know, their Formula Vault recall state, their Saved Widgets and notes, what they decided in practice, and a row for every model call and search. SQLite on your own machine, Neon Postgres in production, the same code for both.

## Rules that must stay true

- **A learner never loses anything.** Rows from v1/v2/v3 stay intact, and what they say still counts: finished lessons stay finished, passed tests stay passed, completed pilot lessons lazily backfill `formula_recall_state`, and `tests/test_old_learners.py` verifies upgrade parity.
- **Never edit or delete a migration that has shipped.** Add the next numbered file (latest: `migrations/014_v4_ecosystem.sql`). Migrations are strictly additive — never dropping a table, column, or row — and use one `ADD COLUMN` per `ALTER TABLE` statement for SQLite + Postgres parity.
- **User-only cascades on learner artifacts.** `formula_recall_state`, `formula_recall_attempts`, and `saved_widgets` cascade ONLY on `user_id REFERENCES users(user_id) ON DELETE CASCADE` — never on curriculum tables (`sessions`/`concepts`) so future curriculum refactors cannot wipe learner data.
- **SQL works in both databases.** `Database` turns `?` into `%s` for Postgres. A test reads the statements of a whole lesson as Postgres.
- **What belongs together is saved together.** Assessment results, recall transitions + misconception resolutions, and Saved Widget dedupe/cap checks execute atomically inside transactions.
- **A preview never opens the production database,** whatever its settings say (`target.py`).

## Files

| File | What it does |
| --- | --- |
| `db.py` | Small adapter over SQLite and Postgres: transactions, and a lock so servers starting together set things up one at a time |
| `target.py` | Which database this process may use |
| `startup.py` | One query when the app starts says whether anything has to be brought up to date. Usually nothing has. |
| `migrator.py` | Runs the numbered files in `migrations/` (`001`–`014`), once each |
| `cli.py` | The same work before a deployment instead of during a visit: `python -m persistence.cli seed` |
| `seed.py`, `seed_catalog.py` | Put the course outline in: courses, ideas, links, lessons and their steps. Safe to repeat. |
| `classroom.py` | Lesson state and tutor conversation (`classroom_turns` maps `kind == "breakdown"` to SQL `"ask"` while persisting `"ask_kind"` and compiled `answer.breakdown` inside `answer_json` so migration `010`'s `CHECK` stays untouched). Keeps `lesson_progress` in step. |
| `tutor_usage.py` | Hourly/daily counts including `breakdowns` and `careful_breakdowns` added in `014_v4_ecosystem.sql`. `classroom/limits.py` enforces caps. |
| `turn_claims.py` | Cross-worker single-flight claims (`tutor_turn_claims` with `is_breakdown` from `014`) deduplicating `client_turn_id`, recovering stale claims with breakdown accounting, and refunding on failure. |
| `formula_repo.py` | `FormulaRepository` over `formula_recall_state` and `formula_recall_attempts`: idempotent unlock/backfill, pin toggle, cycle-safe `client_attempt_id` + `recall_cycle` attempt recording. |
| `saved_widgets_repo.py` | `SavedWidgetRepository` over `saved_widgets`: serialized `create_or_dedupe` (`state_fingerprint` dedupe + `<= 200` cap), user-scoped `load_owned_breakdown_scene` (preventing cross-user IDOR), update, copy (`state_fingerprint = NULL`), and delete. |
| `lessons.py` | Where someone is in each lesson, and whether they have read it to the end, in this version or an older one |
| `learner_lock.py` | Serializes per-learner writes (`lock_lesson`, `lock_saved_widgets` with write-first `keep_learner` + Postgres advisory xact locks) so concurrent tabs cannot corrupt state |
| `progression.py` | Which lessons are finished, and the "open every lesson" switch. First finishing time is kept, and a passed test is never turned back into a read lesson. |
| `assessment_repo.py`, `assessment_rows.py` | Short tests: frozen questions, saved answers, results. Unreadable legacy tests raise `UnreadableTestError` so the page offers a fresh test. |
| `mastery_repo.py` | How well someone knows each idea and every evidence row (`record_active_recall(..., passed=...)` preserves non-demoting `solid` mastery) |
| `misconception_repo.py` | Mix-ups (`active` / `reviewed` / `resolved`), including `resolve_for_concept(..., source_prefix=..., connection=...)` called on active recall pass |
| `lab_repo.py` | Practice labs: `anchor_companies`, `lab_sessions`, `decision_briefs`, and `lab_completions` |
| `legacy_history.py` | Results from the earlier course, read only, for `/history` |
| `entitlement_repo.py` | Purchases and payment events. Switched off for now. |
| `model_calls.py` | One row per model call (`prompt_version` separates routine `tutor` from `breakdown_v1`). `retrieval/call_log.py` logs searches. |
| `session_trace.py` | What one learner did in one lesson, for `/dev/traces` |

## Tables that nothing writes any more

The rows are people's history, so the tables stay. `session_trace.py` and `/history` are the only readers.

| Table | What wrote it |
| --- | --- |
| `lesson_turns` | Conversations in the two older lesson pages |
| `widget_events` | Every move of a control in an older widget |
| `remediation_paths` | Detours back to an earlier idea |
| `item_pool` | The older question pool. Nobody reads it. |
| `learner_state`, `test_attempts` | The course before this one. They exist only in production, and no migration creates them. |

`lesson_progress` is still in use, but `widget_states_json` and `goal_evidence_json` belong to older pages, as does most of `visual_state_json`. Two columns of `sessions`, `callbacks_json` and `is_capstone`, are retained unused.

## Which file to edit

| To change | Edit |
| --- | --- |
| A table or a column | A new numbered file in `migrations/` (`015_...`) |
| What a lesson or breakdown turn saves | `classroom.py`, `turn_claims.py`, `tutor_usage.py` |
| Formula Vault or Saved Widget storage | `formula_repo.py`, `saved_widgets_repo.py`, `learner_lock.py` |
| What counts as finished | `progression.py`, `lessons.py` |
| When and how an idea changes level | `core/domain/mastery.py`; `mastery_repo.py` only stores it |
| How a short test is stored | `assessment_repo.py` |
| What a practice lab stores | `lab_repo.py` |
| What the course outline puts in the database | `seed.py`, `seed_catalog.py` |
