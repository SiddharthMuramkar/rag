# `api/`: the addresses

Everything the website asks the backend for comes through here. Each file is thin: it checks who is asking, calls the package that knows the answer, and returns strict Pydantic JSON.

The browser never calls these addresses directly. It calls `/api/bff/…` on the website, which adds a signed learner id and forwards `GET`/`POST`/`PUT`/`PATCH`/`DELETE` and SSE streams (`web/src/app/api/bff/[...path]/route.ts`).

## Who may ask

- **Learners:** every address needs a learner id signed by the website (`identity.py`). Only `GET /health` is open to anyone.
- **Maintainers:** everything under `/api/dev` answers 404 to anybody who isn't on the `RAGBOT_MAINTAINER_IDS` list.
- **Your own machine:** with `RAGBOT_OFFLINE=1` a call without a signature is fine. On a deployment it never is, even with that switch on.

## Addresses

| File | Address | What it does |
| --- | --- | --- |
| `classroom.py` | `GET /api/classroom/{lesson}` | A lesson as this learner left it: step, answers, Widget positions, conversation (with Breakdowns and sanitized citations), next lesson, warm-up |
| | `PUT …/progress` | Saves step, answers (including inline Worth Another Look recall checks), and Widget positions; auto-adds step formulas. Safe to repeat, late, or from two tabs |
| | `POST …/ask` | Streams one Tutor or Breakdown reply (`ack`, `status`, `delta`, `final`, `error`) |
| | `POST …/finish` | Finishes the lesson, auto-adds any remaining lesson formulas, and opens the next lesson |
| `formula_vault.py` | `GET /api/vault/formulas` | Triggers anti-avalanche lazy backfill and lists unlocked formulas (`track_id`, `due_only`, `status`, `q`) — zero AI |
| | `PATCH …/{formula_id}` | Toggles pin state on an unlocked formula (`404` if locked) |
| | `GET …/{formula_id}/recall` | Returns one answer-stripped tap-only recall prompt (`stage=auto\|cloze\|parsons\|trap\|transfer\|discriminate`; `404` if locked) |
| | `POST …/{formula_id}/recall/submit` | Cycle-safe idempotent grading (`client_attempt_id` + `recall_cycle`), updating `formula_recall_state`, mastery, and `misconception_ledger` (`409` on stale cycle/prompt) |
| `saved_widgets.py` | `GET /api/saved-widgets` | Lightweight Saved Widget summaries (`lesson_id`, `track_id`, `source_kind`, `limit`, `offset`) — zero AI |
| | `POST /api/saved-widgets` | Saves a Lesson Widget or owned Breakdown snapshot (`201` created / `200` deduped; `409 limit_reached` at 200), recomputing outputs server-side via `core/scene/snapshot.py` |
| | `GET / PATCH / DELETE …/{saved_widget_id}` | Reads full `widget_spec`, updates title/note/positions (recomputing outputs), or removes a Saved Widget (strictly user-scoped) |
| | `POST …/{saved_widget_id}/copy` | Duplicates a Saved Widget with `state_fingerprint = NULL` so tweaked variants never collide with Lesson Room dedupe |
| `mastery.py` | `GET /api/mastery` | Triggers lazy formula backfill and returns enriched `IdeaToRefresh` entries (`action_kind`, `formula_id`, answer-stripped `step_question`, active misconceptions) for Worth Another Look |
| `assessment.py` | `POST /api/assessment/create` | Goes back to the short test under way, or starts one |
| | `GET /api/assessment/{id}`, `…/save`, `…/submit`, `…/result` | Questions, saved answers, submission, and result (zero AI, non-demoting `solid`) |
| `curriculum.py` | `GET /api/curriculum` | The lesson list: what is open, what is done, where to carry on |
| | `PUT /api/curriculum/preferences` | The "open every lesson" switch |
| `labs.py` | `GET /api/labs/briefs`, `GET /api/labs/{lab}`, `PUT …/decision`, `POST …/ask` | Practice lab decisions, companies, and tutor talk (Breakdowns disabled in Labs) |
| `history.py` | `GET /api/course/history` | Results from the earlier course, read only |
| `entitlements.py` | `/api/entitlements/…` | Purchases. Switched off until `DIVERSIFIED_BILLING_ENABLED=1` |
| `retired.py` | Addresses only older pages used | 410 with "This page has been updated. Refresh it to carry on." |
| `dev.py` | `/api/dev/retrieval/…` | Try a search and see why it answered so |
| `dev_traces.py` | `GET /api/dev/calls`, `GET /api/dev/sessions/{lesson}/trace` | Model calls and searches with `summary` (`dev_telemetry.py`) including isolated `breakdown` metrics and 4 breakdown SLA gates (`dev_telemetry_gates.py`), plus per-lesson trace |
| `app.py` | `GET /health` | "I have the course and my database answers" |

A locked lesson is a 403 saying what to finish first. A failed model is a 502 with the id of its log row. A failed search is a 503. A malformed call (such as client-supplied `widget_spec` on `SaveWidgetRequest`) is a 422.

## Starting up

`app.py` builds the app: it picks the database, loads the course, runs migrations/seeding if needed, wires `FormulaRepository` and `SavedWidgetRepository`, and mounts every router. It contacts no search and no AI provider. `services.py` chooses both and refuses to run production on stand-ins. `lazy_state.py` builds slow clients when first needed. `telemetry.py` turns on Logfire when there is a token.

## Which file to edit

| To change | Edit |
| --- | --- |
| What an address answers | Its file above, and the package behind it. Then run `scripts/generate_ts_types.py`. |
| Who may ask | `identity.py` |
| What an old page is told | `retired.py` |
| Which search or model is used | `services.py`, `agent/routing.py` |
| Telemetry aggregations or breakdown SLA gates on `/dev/traces` | `dev_telemetry.py`, `dev_telemetry_gates.py` |

When an address goes away, add it to `retired.py` for a while. Somebody has the page open.

## Rules that must stay true

- **No thinking in here.** Sums, rules, SQL and prompts belong to the packages behind it.
- **Zero-AI boundaries.** `assessment.py`, `formula_vault.py`, and `saved_widgets.py` never import `agent`, `retrieval`, or `labs` (`tests/test_boundaries.py` checks).
- **Nobody sees anybody else's work.** Cross-user reads, breakdown saves, edits, or deletes look exactly like something that doesn't exist (404). `tests/test_security_p0_regressions.py` and `tests/test_saved_widgets.py` check.
- **The browser's types are never behind.** `web/src/generated/api.ts` and `web/src/generated/saved-widgets.ts` are generated from these models with zero empty interfaces.
