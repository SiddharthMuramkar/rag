# ragbot

A retrieval-augmented finance tutor over a Damodaran-style course corpus (slides, lecture transcripts and slide images). It has two modes:

- **Lesson Flow** takes a beginner through 7 courses and 45 lessons, in order. A lesson opens by itself with a streamed welcome. Each concept step pairs a grounded tutor explanation with a live A2UI widget, and "I don't understand" swaps in a simpler visual. A graded mastery test ends the lesson, and passing it opens the next one.
- **Open Q&A** answers free questions with citations.

| # | Code | Course | Lessons |
| --- | --- | --- | --- |
| 1 | ACC-101 | Accounting | 6 |
| 2 | STAT-102 | Statistics | 6 |
| 3 | FIN-103 | Foundations of Finance | 6 |
| 4 | CF-201 | Corporate Finance | 8 |
| 5 | VAL-301 | Valuation | 8 |
| 6 | INV-401 | Investment Philosophies | 6 |
| 7 | CLC-501 | The Corporate Life Cycle | 5 |

```
browser ──> Next.js BFF (/api/rag/*) ──> FastAPI (ragbot serve) ──> Pydantic AI agents + retriever
                                                                     offline: deterministic models + local BM25
                                                                     live:    LithosAI + Pinecone
```

## Requirements

- Python 3.12+ with [uv](https://docs.astral.sh/uv/)
- Node.js 20.9+ (CI uses Node 24) with pnpm 12

## Offline dev mode (no keys, no network)

Offline mode runs the whole product on deterministic local models and a BM25 index over the committed `prepared/` corpus. It needs no API keys and calls nothing outside the machine. Tests, CI and the E2E suite all run this way.

```bash
# 1. Backend on :8000
RAGBOT_OFFLINE=1 uv run ragbot serve          # --host 127.0.0.1 --port 8000 --reload

# 2. Web app on :3000 (RAGBOT_OFFLINE=1 here too: the web app then asks for no sign-in)
pnpm --dir web install
RAGBOT_OFFLINE=1 pnpm --dir web dev
```

Open http://localhost:3000/learn. The journey map lists the 7 courses in order, and a new learner finds only Course 1 Lesson 1 open. Opening it starts the lesson: no "Start" click is needed. The **Unlock All / Jump Ahead** switch opens every lesson at once, and switching it off returns to the sequential order. `/learn?mode=qa` is Open Q&A across all courses.

Course progress is saved in the browser by default. You can also export and import it as JSON from the syllabus drawer. To keep it on the server too, set `RAGBOT_STATE_DB=/path/to/progress.sqlite`. The web app then loads the learner's journey from `GET /api/course/journey` and saves changes back in the background, so mastery and the Unlock All preference survive a reload and follow the learner to another browser.

## Live mode

Unset `RAGBOT_OFFLINE` and put the keys in `.env` at the repo root (git-ignored; existing shell variables win):

| Variable | Required | Purpose |
| --- | --- | --- |
| `LITHOSAI_API_KEY` | live | Tutor, widget, assessment and judge models (`OpenAIChatModel` on `OpenAICompatibleProvider('lithosai')`) |
| `PINECONE_API_KEY` | live | Hybrid vector search and reranker (`PineconeRetriever`) |
| `RAGBOT_OFFLINE` | no | `1` selects offline mode |
| `RAGBOT_STATE_DB` | no | SQLite file for server-side course progress |
| `DATABASE_URL` | no | Postgres for server-side course progress (`PostgresStateStore`, psycopg 3). Live only, and it wins over `RAGBOT_STATE_DB` |
| `RAGBOT_BFF_HMAC_SECRET` | no | Shared by the web BFF and the backend. The BFF signs the learner id it forwards, and the live backend then answers 401 to an unsigned or forged one |
| `WORKOS_CLIENT_ID`, `WORKOS_COOKIE_PASSWORD`, `NEXT_PUBLIC_WORKOS_REDIRECT_URI` | live (web) | WorkOS sign-in, which the web app requires unless it runs with `RAGBOT_OFFLINE=1`. They go in `web/.env.local` (see `web/.env.example`). The signed-in user's id is the learner id; offline it is `offline-learner` |
| `LOGFIRE_TOKEN` | no | Traces to Logfire (`LOGFIRE_API_KEY` also works) |
| `RAGBOT_API_URL` | no | Where the web BFF finds the backend. Default `http://127.0.0.1:8000` |
| `RAGBOT_ANSWER_MODEL` | no | Overrides the answer model. Default `deepseek-ai/DeepSeek-V4.1-Flash` |

Live mode needs a Pinecone index built from the corpus. The slide PNGs in `assets/` are served from disk and are not committed.

```bash
uv run ragbot ingest --dry-run      # counts and token estimate, no network
uv run ragbot ingest                # embeds and upserts to Pinecone
uv run ragbot serve
```

`GET /health` reports the mode and which keys are present, as booleans. Key values are never returned or logged.

## Course architecture

- **Catalog:** `ragbot/course/catalog.py` is the single source of truth: 7 courses, 45 lessons and 169 concept steps (3–4 per lesson), plus a mastery test per lesson. Each step has an objective, a retrieval query, a target widget, a guided experiment and a key takeaway. Step ids are `{lesson}--s{n}` and the exam is `{lesson}--exam`. `web/src/lib/curriculum/curriculum.ts` mirrors it, and `tests/test_contract_sync.py` fails on any drift.
- **Journey and unlock order:** `ragbot/course/state.py` opens lessons in order, Course 1 to 7 and Lesson 1 to N: a lesson opens when the one before it is passed at 75% or more. `unlock_all_mode` opens everything. The server computes the journey (`course_journey`); the web app shows it and holds no copy of the rule. A locked lesson's welcome is refused with HTTP 409 and the reason.
- **Lesson state machine:** the same module drives each lesson: welcome, explore, advance, unlock the exam, grade, then review a weak concept and retake. The browser sends its state with every request (`session_state`), so the server can stay stateless unless a progress store is set.
- **Progress store:** `ragbot/course/storage.py` has one `ProgressStore` protocol and two backends, one row per learner: SQLite (`RAGBOT_STATE_DB`) and Postgres (`DATABASE_URL`, live only). Lesson turns and preferences save to it; the browser posts the graded state back through `POST /api/course/progress`.
- **Agents and capabilities:** `ragbot/ai/agents.py` defines four Pydantic AI agents: tutor, A2UI widget composer, assessment generator and grounding judge. `ragbot/ai/capabilities.py` adds three `AbstractCapability[TutorDeps]` classes: `GroundingGuardrailCapability`, `PedagogyHooksCapability` and `AdaptiveConfusionCapability`. `ragbot/ai/provider.py` picks the models: `FunctionModel` offline, LithosAI live.
- **Adaptive tutor:** a turn streams its answer as `answer_delta` frames before the final `answer`. When the learner is confused (the "I don't understand" button, a confused message, repeated questions, or a missed test concept), the tutor explains more simply and the composer swaps the step's widget for a simpler one. An `adaptive_widget` frame says which and why, and the studio shows it under an "Adapted Visual Breakdown" pill.
- **Widget-to-tutor loop:** inside a lesson, a widget's "Share with Tutor" button sends `report_widget_interaction` to `POST /api/a2ui/action`. That becomes a `widget_interaction` tutor turn, which explains what the learner's change showed.
- **Mastery test:** questions come from the lesson's key takeaways, worked numeric problems and the course's post-class question bank. The answer key stays on the server. The pass mark is 75%, and a miss sends the learner to the weak concept. A pass is celebrated in a dialog that names what it unlocked.
- **Web studio:** `/learn` is the journey map (`CourseJourneyView`). `RagWorkspace.tsx` holds both studio modes: `LessonFlowRail`, the tutor thread, and the widget stage with the `LessonAssessmentCard` and `LessonMasteryBanner`. `web/src/lib/course/` holds the course API client and session hook, and `useCourseProgress.ts` the saved progress and the journey.

## Verification

```bash
./scripts/verify.sh                 # everything below, locked and resource-capped (run this before a commit)

uv run pytest -q -m "not live"      # Python tests; LithosAI, Pinecone and Logfire are faked or blocked
pnpm --dir web typecheck && pnpm --dir web lint && pnpm --dir web test && pnpm --dir web build

# Browser E2E (offline): starts the offline backend on :8000 (with a temp SQLite progress store) and
# `next start` on :3000 itself
pnpm --dir web exec playwright install chromium     # once
pnpm --dir web build && pnpm --dir web test:e2e
```

The E2E suite (`web/e2e/course-flow.spec.ts`) is one beginner's journey in Chromium, against the offline backend:

1. `/learn` shows the 7 courses, ACC-101 to CLC-501, with only Course 1 Lesson 1 open.
2. Course 1 Lesson 1 welcomes itself with a streamed greeting and a clickable concept map.
3. "I don't understand" makes the tutor adapt: a simpler visual appears under the Adapted Visual Breakdown pill.
4. Every concept, then a failed Mastery Test, its remediation and a passed retake: Lesson 1 is mastered and Lesson 2 opens.
5. A reload and a brand-new browser find the same, from the backend's SQLite store.
6. Unlock All opens Course 7 at once, and the store keeps the preference.
7. With every lesson open, a later lesson's slider updates its outputs live and reaches the tutor.

A last test covers progress export and import, and Open Q&A with sources. The suite resets its learner before it starts, so it can be rerun against the same store (`PLAYWRIGHT_STATE_DB=/path/to/file` keeps the file; by default it is made in a temp directory and removed).

Tests marked `live` call real APIs and are deselected by default. Run them only with keys set and on purpose. `tests/test_live_mode_dry.py` checks the live wiring with placeholder keys and the network blocked: `deepseek-ai/DeepSeek-V4.1-Flash` on the LithosAI provider for every agent role, the Pinecone retriever, the `PostgresStateStore` chosen by `DATABASE_URL`, and the app's journey and preferences routes on it (through a fake driver).

## Layout

| Path | What it is |
| --- | --- |
| `ragbot/server.py` | FastAPI app: chat SSE bridge, course routes, A2UI action handler, assets |
| `ragbot/course/` | Catalog, lesson state machine, post-class question loader, progress storage, course orchestrator |
| `ragbot/ai/` | Pydantic AI agents, the three tutor capabilities, provider factory, offline models, output schemas |
| `ragbot/retrieval/` | `Retriever` protocol, `LocalCorpusRetriever` (offline), `PineconeRetriever` (live) |
| `catalog/damodaran_catalog.json` | Custom A2UI v1.0 catalog: the basic components plus 17 course widgets |
| `web/src/app/api/rag/[...path]/route.ts` | BFF proxy. Forwards only content-type, accept and last-event-id, and sets the learner id itself. Streams SSE and PNG |
| `web/src/components/studio/` | Journey map, Unlock All switch, completion dialog, Lesson Flow rail, lesson stage, mastery banner, syllabus drawer, progress export |
| `web/src/components/widgets/` | The 17 course widgets (pure SVG charts) and the grounded Markdown renderer |
| `web/src/lib/a2ui/` | Zod schemas, A2UI processor and catalog, SSE parser, chat hook, action bridge |
| `web/e2e/` | Playwright offline E2E suite: the beginner journey, end to end |

## HTTP surface

All under `/api` (except `/health`). Envelope keys are snake_case. A2UI payloads are camelCase, as the protocol requires.

| Method and path | Returns |
| --- | --- |
| `GET /health` | Status, mode, index name, models, key presence (booleans) |
| `GET /api/corpus/facets` | Module and source-kind counts |
| `GET /api/assets/{path}` | A slide PNG. Traversal outside `assets/` is rejected |
| `POST /api/chat/stream` | Open Q&A, as `text/event-stream`: phase, answer, sources, A2UI surfaces, done. Errors come as `error` then `done` |
| `POST /api/a2ui/action` | A widget action. Course actions come back as the course request to make (`course_action`) |
| `GET /api/course/catalog` | Tracks, courses, lessons and step previews |
| `GET /api/course/lessons/{id}` | A lesson's blueprint and its corpus and post-class coverage |
| `POST /api/course/lessons/{id}/turn` | A tutor turn as SSE: `welcome_lesson`, `start_step`, `user_message`, `widget_interaction`, `still_confused`, `advance_step` or `remediate`. Frames: phases, `answer_delta` (the answer as it is written), `lesson_state` (with the journey), `answer`, sources, A2UI surfaces, and `adaptive_widget` when the tutor swaps the widget. A locked lesson's welcome is a 409 |
| `POST /api/course/turn/stream` | The same turn with the lesson in the body |
| `POST /api/course/assessment/generate` | A fresh mastery test and its `LessonAssessmentCard` surface (no answer key) |
| `POST /api/course/assessment/grade` | The graded attempt, the updated learner state and the next lesson |
| `GET /api/course/journey` | The learner's journey: every course and lesson with its lock state and reason, what is mastered, the recommended lesson, and the stored state |
| `POST /api/course/preferences` | Sets `unlock_all_mode` and returns the new journey |
| `GET`/`POST /api/course/progress` | Server-side progress, when a progress store is set (`persisted` says whether one is) |

Refusals (the course material does not contain the answer) suppress images and widgets. The answer text is still shown.
