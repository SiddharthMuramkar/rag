# ragbot

A finance course built around Aswath Damodaran’s teaching materials.

- **Lessons** take a beginner through seven courses and 47 lessons. Predict what happens, try a visual, ask for help, and apply the idea to a new case. A graded test ends each lesson.
- **Open Q&A** answers free questions with citations.
- **Valuation workbench** walks through a clinic's cash flow, risk, and value range, with a guide to the original Excel workbook. Open it from the journey or at `/learn/beta`.

| # | Code | Course | Lessons |
| --- | --- | --- | --- |
| 1 | ACC-101 | Accounting | 8 |
| 2 | STAT-102 | Statistics | 6 |
| 3 | FIN-103 | Foundations of Finance | 6 |
| 4 | CF-201 | Corporate Finance | 8 |
| 5 | VAL-301 | Valuation | 8 |
| 6 | INV-401 | Investment Philosophies | 6 |
| 7 | CLC-501 | The Corporate Life Cycle | 5 |

```
browser ──> Next.js BFF (/api/rag/*) ──> FastAPI (ragbot serve) ──> Pydantic AI agents + retriever
                                                                     offline: deterministic models + local BM25
                                                                     live:    LithosAI or Vercel AI Gateway + Pinecone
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

To try the valuation workbench locally, start the web app with `RAGBOT_OFFLINE=1 RAGBOT_OFFLINE_MOCK_USER=1 pnpm --dir web dev`, then open `/learn/beta`. This uses the offline test learner.

Course progress is saved in the browser by default. You can also export and import it as JSON from the syllabus drawer. To keep it on the server too, set `RAGBOT_STATE_DB=/path/to/progress.sqlite`. The web app then loads the learner's journey from `GET /api/course/journey` and saves changes back in the background, so mastery and the Unlock All preference survive a reload and follow the learner to another browser.

## Live mode

Unset `RAGBOT_OFFLINE` and put the keys in `.env` at the repo root (git-ignored; existing shell variables win):

| Variable | Required | Purpose |
| --- | --- | --- |
| `LITHOSAI_API_KEY` | LithosAI | Authenticates model requests to LithosAI |
| `AI_GATEWAY_API_KEY` | Vercel AI Gateway | Authenticates model requests to Vercel AI Gateway |
| `RAGBOT_PROVIDER` | no | Chooses `lithosai`, `vercel`, or `auto`. In auto mode, the Gateway takes precedence when configured |
| `PINECONE_API_KEY` | live | Hybrid vector search and reranker (`PineconeRetriever`) |
| `RAGBOT_OFFLINE` | no | `1` selects offline mode |
| `RAGBOT_STATE_DB` | no | SQLite file for server-side course progress |
| `DATABASE_URL` | no | Postgres for server-side course progress (`PostgresStateStore`, psycopg 3). Live only, and it wins over `RAGBOT_STATE_DB` |
| `RAGBOT_BFF_HMAC_SECRET` | no | Shared by the web BFF and the backend. The BFF signs the learner id it forwards, and the live backend then answers 401 to an unsigned or forged one |
| `WORKOS_CLIENT_ID`, `WORKOS_COOKIE_PASSWORD`, `NEXT_PUBLIC_WORKOS_REDIRECT_URI` | live (web) | WorkOS sign-in, which the web app requires unless it runs with `RAGBOT_OFFLINE=1`. They go in `web/.env.local` (see `web/.env.example`). The signed-in user's id is the learner id; offline it is `offline-learner` |
| `LOGFIRE_TOKEN` | no | Traces to Logfire (`LOGFIRE_API_KEY` also works) |
| `RAGBOT_API_URL` | no | Where the web BFF finds the backend. Default `http://127.0.0.1:8000` |
| `RAGBOT_TUTOR_MODEL` | no | Overrides the tutor model for the selected provider |

Live mode needs a Pinecone index built from the corpus. The slide PNGs in `assets/` are served from disk and are not committed.

```bash
uv run ragbot ingest --dry-run      # counts and token estimate, no network
uv run ragbot ingest                # embeds and upserts to Pinecone
uv run ragbot serve
```

`GET /health` reports the mode, provider, model, and whether each credential is present.

## Course architecture

- **Catalog:** `ragbot/course/catalog.py` defines the lessons, steps, retrieval queries, and visual types. `ragbot/course/guided_cases.py` contains the authored practice cases. `web/src/lib/curriculum/curriculum.ts` mirrors the course outline.
- **Journey and unlock order:** `ragbot/course/state.py` opens lessons in order, Course 1 to 7 and Lesson 1 to N: a lesson opens when the one before it is passed at 75% or more. `unlock_all_mode` opens everything. The server computes the journey (`course_journey`); the web app shows it and holds no copy of the rule. A locked lesson's welcome is refused with HTTP 409 and the reason.
- **Lesson state machine:** the same module drives each lesson: welcome, explore, advance, unlock the exam, grade, then review a weak concept and retake. The browser sends its state with every request (`session_state`), so the server can stay stateless unless a progress store is set.
- **Progress store:** `ragbot/course/storage.py` has one `ProgressStore` protocol and two backends, one row per learner: SQLite (`RAGBOT_STATE_DB`) and Postgres (`DATABASE_URL`, live only). Lesson turns and preferences save to it; the browser posts the graded state back through `POST /api/course/progress`.
- **Tutor:** `ragbot/ai/agents.py` runs the selected model with the lesson context and retrieved excerpts. `ragbot/ai/capabilities.py` handles grounding and selects a teaching approach for help. Use `RAGBOT_PROVIDER` and `RAGBOT_TUTOR_MODEL` to select a live provider and tutor model.
- **Visuals:** lesson turns build approved visual components with the same data the tutor sees. The course service sends the components as A2UI messages. The browser catalog renders the matching React components and calculates previews locally.
- **Widget-to-tutor loop:** inside a lesson, a widget's "Share with Tutor" button sends `report_widget_interaction` to `POST /api/a2ui/action`. That becomes a `widget_interaction` tutor turn, which explains what the learner's change showed.
- **Mastery test:** questions come from the lesson's key takeaways, worked numeric problems and the course's post-class question bank. The answer key stays on the server. The pass mark is 75%, and a miss sends the learner to the weak concept. A pass is celebrated in a dialog that names what it unlocked.
- **Web studio:** `/learn` is the journey map. `RagWorkspace.tsx` renders lessons. `web/src/lib/course/useCourseSession.ts` reads turn events and sends lesson actions. See [How to change it yourself](SPEC.md#8-how-to-change-it-yourself) for the relevant entry points.

Replay the clinic lesson against the real API in-process with a synthetic learner and zero keys:

```bash
uv run python scripts/replay_lesson_turn.py
```

The replay prints the query, returned source IDs, validated tutor reply, and props for the prediction and statement visuals.

## Verification

```bash
pnpm --dir web exec playwright install chromium     # once
./scripts/verify.sh                                 # locked offline checks, production build and Chromium
```

The Chromium suite in `web/e2e/` starts an offline backend with a temporary SQLite store and two web servers for signed-out and mock signed-in learners:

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
