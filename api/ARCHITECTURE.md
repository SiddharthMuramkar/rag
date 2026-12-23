# `api/`: the addresses

Everything the website asks the backend for comes through here. Each file is thin: it checks who is asking, calls the package that knows the answer, and says it in JSON.

The browser never calls these addresses itself. It calls `/api/bff/…` on the website, which adds a signed learner id and passes the call on (`web/src/app/api/bff/[...path]/route.ts`).

## Who may ask

- **Learners:** every address needs a learner id signed by the website (`identity.py`). Only `GET /health` is open to anyone.
- **Maintainers:** everything under `/api/dev` answers 404 to anybody who isn't on the `RAGBOT_MAINTAINER_IDS` list.
- **Your own machine:** with `RAGBOT_OFFLINE=1` a call without a signature is fine. On a deployment it never is, even with that switch on.

## Addresses

| File | Address | What it does |
| --- | --- | --- |
| `classroom.py` | `GET /api/classroom/{lesson}` | A lesson as this learner left it: step, answers, picture, conversation, next lesson |
| | `PUT …/progress` | Saves all that. Safe to repeat, late or from two tabs |
| | `POST …/ask` | Streams one reply from the tutor |
| | `POST …/finish` | Finishes the lesson, which opens the next one |
| `assessment.py` | `POST /api/assessment/create` | Goes back to the short test under way, or starts one |
| | `GET /api/assessment/{id}`, `…/save`, `…/submit`, `…/result` | The questions, one saved answer, handing it in, the result |
| `curriculum.py` | `GET /api/curriculum` | The lesson list: what is open, what is done, where to carry on |
| | `PUT /api/curriculum/preferences` | The "open every lesson" switch |
| `mastery.py` | `GET /api/mastery` | The ideas due for another look |
| `labs.py` | `GET /api/labs/briefs` | Every decision this learner saved in the practice labs, oldest first |
| | `GET /api/labs/{lab}` | What they decided in one lab, about which companies, and the talk they had |
| | `PUT …/decision` | Saves a decision, which finishes the lab |
| | `POST …/ask` | Streams one reply from the tutor, with the same events as a lesson |
| `history.py` | `GET /api/course/history` | Results from the course before this one, read only |
| `entitlements.py` | `/api/entitlements/…` | Purchases. Switched off until `DIVERSIFIED_BILLING_ENABLED=1` |
| `retired.py` | Addresses only the older pages used | 410 with "This page has been updated. Refresh it to carry on." |
| `dev.py` | `/api/dev/retrieval/…` | Try a search and see why it answered so |
| `dev_traces.py` | `GET /api/dev/calls`, `GET /api/dev/sessions/{lesson}/trace` | Recent model calls and searches with their limits (`dev_telemetry.py`), and everything one learner did in one lesson |
| `app.py` | `GET /health` | "I have the course and my database answers" |

A locked lesson is a 403 that says what to finish first. A failed model is a 502 with the id of its log row. A failed search is a 503. A malformed call is a 422.

## Starting up

`app.py` builds the app: it picks the database, loads the course, brings the database up to date if one query says it isn't, and adds the addresses. It contacts no search and no AI provider. `services.py` chooses both and refuses to run production on stand-ins. `lazy_state.py` builds what is slow to build when the first visitor needs it. `telemetry.py` turns on Logfire when there is a token.

## Which file to edit

| To change | Edit |
| --- | --- |
| What an address answers | Its file above, and the package behind it. Then run `scripts/generate_ts_types.py`. |
| Who may ask | `identity.py` |
| What an old page is told | `retired.py` |
| Which search or model is used | `services.py`, `agent/routing.py` |
| The limits on `/dev/traces` | `dev_telemetry.py` |

When an address goes away, add it to `retired.py` for a while. Somebody has the page open.

## Rules that must stay true

- **No thinking in here.** Sums, rules, SQL and prompts belong to the packages behind it.
- **The short test stands alone.** `assessment.py` never imports `agent` or `retrieval`. `tests/test_boundaries.py` checks.
- **Nobody sees anybody else's work.** It looks exactly like something that doesn't exist. `tests/test_security_p0_regressions.py` checks.
- **The browser's types are never behind.** `web/src/generated/api.ts` comes from these models.
