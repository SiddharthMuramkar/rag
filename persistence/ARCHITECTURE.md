# `persistence/`: the database

Everything that has to be there tomorrow: where each learner is, what they answered, what they know, what they decided in practice, and a row for every model call and search. SQLite on your own machine, Neon Postgres in production, the same code for both.

## Rules that must stay true

- **A learner never loses anything.** Two older versions of the lessons wrote rows that no page needs any more. They stay, and what they say still counts: a finished lesson stays finished, a passed test stays passed. `tests/test_old_learners.py` starts from a database like that and checks.
- **Never edit or delete a migration that has shipped.** Add the next numbered file. A migration only adds: it never drops a table, a column or a row.
- **SQL works in both databases.** `Database` turns `?` into `%s` for Postgres. A test reads the statements of a whole lesson as Postgres.
- **What belongs together is saved together.** A test's result and what it showed go in with one transaction.
- **A preview never opens the production database,** whatever its settings say (`target.py`).

## Files

| File | What it does |
| --- | --- |
| `db.py` | One small adapter over SQLite and Postgres: transactions, and a lock so servers starting together set things up one at a time |
| `target.py` | Which database this process may use |
| `startup.py` | One query when the app starts says whether anything has to be brought up to date. Usually nothing has. |
| `migrator.py` | Runs the numbered files in `migrations/`, once each |
| `cli.py` | The same work before a deployment instead of during a visit: `python -m persistence.cli seed` |
| `seed.py`, `seed_catalog.py` | Put the course outline in: courses, ideas, links, lessons and their steps. Safe to repeat. |
| `classroom.py` | A lesson as the learner left it, and the talk with the tutor. It also keeps `lesson_progress` in step, which every other page goes by. |
| `tutor_usage.py` | How many questions someone asked the tutor in each hour, and nothing about what they asked. `classroom/limits.py` says how many is too many. |
| `turn_claims.py` | Shared cross-worker single-flight claims (`tutor_turn_claims`) so identical `client_turn_id` turns count once across servers, recover stale claims, and release on failure. |
| `lessons.py` | Where someone is in each lesson, and whether they have read it to the end, in this version or an older one |
| `learner_lock.py` | Makes one learner's saves to one lesson wait for each other, so two tabs can't undo each other |
| `progression.py` | Which lessons are finished, and the "open every lesson" switch. The first finishing time is kept, and a passed test is never turned back into a read lesson. |
| `assessment_repo.py`, `assessment_rows.py` | Short tests: the frozen questions, every saved answer, the result. A test in a form nobody can open any more raises `UnreadableTestError` with its lesson, so the page can offer a new one. |
| `mastery_repo.py` | How well someone knows each idea, and every reason why |
| `misconception_repo.py` | Mix-ups: open, looked at, settled |
| `lab_repo.py` | The practice labs' four tables: the company looked at last (`anchor_companies`), the talk with the tutor (`lab_sessions`), decisions (`decision_briefs`) and finished labs (`lab_completions`). `load` reads everything one lab needs over one connection. |
| `legacy_history.py` | Results from the course before this one, read only, for `/history` |
| `entitlement_repo.py` | Purchases and payment events. Switched off for now. |
| `model_calls.py` | One row per model call. `retrieval/call_log.py` does the same for searches. |
| `session_trace.py` | What one learner did in one lesson, for the people who look after the site. It lists older conversations and picture moves too. |

## Tables that nothing writes any more

The rows are people's history, so the tables stay. `session_trace.py` and `/history` are the only readers.

| Table | What wrote it |
| --- | --- |
| `lesson_turns` | Conversations in the two older lesson pages |
| `widget_events` | Every move of a control in an older picture |
| `remediation_paths` | Detours back to an earlier idea |
| `item_pool` | The older question pool. Nobody reads it. |
| `learner_state`, `test_attempts` | The course before this one. They exist only in the production database, and no migration makes them. |

`lesson_progress` is still in use, but `widget_states_json` and `goal_evidence_json` belong to the older pages, and so does most of `visual_state_json`. A new lesson leaves what is in them, and adds only that the end was reached.

Two columns of `sessions`, `callbacks_json` and `is_capstone`, come from an older course outline. Nothing writes or reads them.

## Which file to edit

| To change | Edit |
| --- | --- |
| A table or a column | A new file in `migrations/` |
| What a lesson saves or reads | `classroom.py` |
| What counts as finished | `progression.py`, `lessons.py` |
| When and how an idea changes level | `core/domain/mastery.py`; `mastery_repo.py` only stores it |
| How a short test is stored | `assessment_repo.py` |
| What a practice lab stores | `lab_repo.py` |
| What the course outline puts in the database | `seed.py`, `seed_catalog.py` |
