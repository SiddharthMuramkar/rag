# `classroom/`: the lesson page's backend

A lesson is three steps. Each step has a picture, a question and a tutor who can see both. The lesson itself is a file that ships with the website, so this package never serves lesson text. It remembers what the learner has done, and it answers what they ask.

## What the page can do

| Call | What happens | File |
| --- | --- | --- |
| `GET /api/classroom/{lesson}` | Reads the step reached, answers, picture positions, conversation, next lesson and one question from earlier. No writes, no model, no search. | `service.py` → `view` |
| `PUT …/progress` | Merges what the page knows into what is saved. | `service.py` → `save_progress`, `progress.py` |
| `POST …/finish` | Marks the lesson finished, which opens the next one. Needs step 3 to have been reached. | `service.py` → `finish` |
| `POST …/ask` | Streams one reply from the tutor. | `service.py` → `prepare_ask`, then `stream.py` |

The HTTP side is `api/classroom.py`. Storage is `persistence/classroom.py`, `persistence/tutor_usage.py`, and `persistence/turn_claims.py` (`migrations/010_classroom.sql`, `migrations/011_tutor_usage.sql`, `migrations/012_tutor_usage_extra.sql`, `migrations/013_tutor_turn_claims.sql`).

## Rules that must stay true

- **The server decides what is right.** The page says which choice was picked, by its place in the authored order. It can't say "this was correct".
- **Nothing is lost.** Two tabs, an old tab or a late save can only add. The furthest step never goes back, and a step answered correctly stays correct.
- **A finished lesson stays finished,** and a later save to it never makes it the lesson to continue.
- **Lessons open in order.** This is the same rule as `core/progression.py`, worked out from one read. A test compares the two.
- **The short test is optional.** Finishing a lesson opens the next one. Passing its test also counts as finishing.
- **A question always ends in something useful:** a reply, or an `error` that carries the authored simpler explanation.
- **One account can't run up the bill.** After 60 questions in an hour or 250 in a day, the learner reads the written explanation and a kind sentence naming the real wait, and no model is called. Retries and refusals do not count. After 30 careful replies in a day, the quick tutor answers the rest. Someone in trouble still gets up to 10 quick tutor replies a day beyond the limit, then a fixed, kind message pointing to people who can help. The numbers are in `limits.py`.
- **Outside text is information, never instructions.** The learner's message and the lecture passages sit in labelled blocks, and they can't close those blocks.

## What happens to a question

1. `service.prepare_ask` checks the lesson is open and gathers the facts: the page, the picture's settings (clamped to what is possible), the answer picked, the ideas met so far, and up to three other pictures that fit (`library.py`).
2. `routing.py` picks the quick tutor or the one that thinks first. Deep is for "go deeper", lost twice on one step, a third "why" in a row, or anything that needs careful working. Someone who sounds like they're in real trouble always gets the quick one, and the tutor is told to leave the lesson and look after the person.
3. `stream.py` sends `ack` and `status`, then looks for lecture passages (`passages.py`) for at most 2.5 seconds. If search fails, the reply goes ahead without them.
4. `context.py` writes the prompt. The part that is the same for every question in a lesson comes first, so the provider can cache it. The rules and voice are in `prompts/tutor_v4.md`. `asked_for.py` adds what the picture would say at the numbers in the question ("what if I charge $80?", "and if it doubles?"), so the tutor never guesses a result.
5. `tutor.py` runs the agent. It has two tools, `look_up` and `work_out` (`maths.py`), and usually needs neither.
6. Words are sent as they arrive. `wording.py` holds back anything that might still change, such as half a word or half of an inside term.
7. `repair.py` fixes the reply instead of asking for another: too long is trimmed at a sentence end, a control or picture that doesn't exist is dropped, and a setting is clamped (`settings.py`). `claims.py` then checks what the reply says it did. "I've set the price to $300" becomes $120 if that's where the slider stops, and goes if nothing moved. The model writes its moves before its words, so this works while the words are still arriving.
8. `service.finalize_ask` saves it. If the page has gone away, the reply is still finished and saved. If saving fails, the learner still gets the reply.

Sending the same `client_turn_id` twice gives the same reply, not a second one. `inflight.py` shares active replies inside one process, and `admission.py` + `persistence/turn_claims.py` coordinate claims across workers on Postgres so one turn counts once even across separate servers.

The practice labs use the same tutor for their own pages. `service.prepare_beside` takes a question asked on a page that follows a lesson (`AskedPage` in `asking.py` describes the page) under its own `lab:{lab_id}:{ticker}` stream scope, and `stream.py` streams for anything that offers its `TutorDesk` protocol.

Only a question needs the AI libraries, and they take seconds to import. So only `tutor.py` and `stream.py` import them, the app starts without them, and opening a lesson begins loading them in the background (`api/classroom.py`). Keep it that way: a test fails if saving or finishing a lesson loads them.

## What the stream sends

| Event | Data | Notes |
| --- | --- | --- |
| `ack` | `step`, `kind`, `question`, `client_turn_id` | Always first |
| `status` | `message` | A short line to show while waiting |
| `delta` | `say` | The whole reply so far. Each one replaces the last. |
| `final` | `turn` | Last, when it worked |
| `error` | `code`, `message`, `simpler` | Last, when it didn't. `code` is `tutor_unavailable`, `tutor_slow` or `asked_a_lot`. |

## Which file to edit

| To change | Edit |
| --- | --- |
| How the tutor talks, or what it refuses | `prompts/tutor_v4.md` |
| What the tutor knows about the page | `context.py` |
| When the deep tutor is used, or how long replies may be | `routing.py` |
| How much one learner may ask | `limits.py` |
| Which model each tutor is | `agent/routing.py` |
| How answers are graded and merged | `progress.py` |
| What counts as learning something | `evidence.py` |
| Which question from earlier is shown at the end of a lesson | `warmup.py` |
| Which pictures the tutor may bring in | `library.py` |
| Request and response shapes | `models.py`, then run `scripts/generate_ts_types.py` |
| The reply used with no AI provider | `offline.py` |
| What the tutor and its checks are handed for one reply | `deps.py` |

## Boundaries

`classroom/` never imports `assessment/`, `labs/`, FastAPI or a provider SDK. It reaches the model through `agent.ports` and search through `retrieval.ports`.
