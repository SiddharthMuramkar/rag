# ragbot

A retrieval-augmented finance tutor over a Damodaran-style course corpus (slides, lecture transcripts and slide images). It has two modes:

- **Lesson Flow** takes a learner through 13 courses and 52 structured lessons. Each concept step pairs a grounded tutor explanation with a live A2UI widget. Then comes a graded mastery test.
- **Open Q&A** answers free questions with citations.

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

# 2. Web app on :3000
pnpm --dir web install
pnpm --dir web dev
```

Open http://localhost:3000, pick a course track, and open a lesson.

Course progress is saved in the browser by default. You can also export and import it as JSON from the syllabus drawer. To keep it on the server too, set `RAGBOT_STATE_DB=/path/to/progress.sqlite`. The web app then hydrates from `GET /api/course/progress` and saves changes back in the background.

## Live mode

Unset `RAGBOT_OFFLINE` and put the keys in `.env` at the repo root (git-ignored; existing shell variables win):

| Variable | Required | Purpose |
| --- | --- | --- |
| `LITHOSAI_API_KEY` | live | Tutor, widget, assessment and judge models (`OpenAIChatModel` on `OpenAICompatibleProvider('lithosai')`) |
| `PINECONE_API_KEY` | live | Hybrid vector search and reranker (`PineconeRetriever`) |
| `RAGBOT_OFFLINE` | no | `1` selects offline mode |
| `RAGBOT_STATE_DB` | no | SQLite file for server-side course progress |
| `LOGFIRE_TOKEN` | no | Traces to Logfire (`LOGFIRE_API_KEY` also works) |
| `RAGBOT_API_URL` | no | Where the web BFF finds the backend. Default `http://127.0.0.1:8000` |
| `RAGBOT_ANSWER_MODEL` | no | Overrides the answer model |

Live mode needs a Pinecone index built from the corpus. The slide PNGs in `assets/` are served from disk and are not committed.

```bash
uv run ragbot ingest --dry-run      # counts and token estimate, no network
uv run ragbot ingest                # embeds and upserts to Pinecone
uv run ragbot serve
```

`GET /health` reports the mode and which keys are present, as booleans. Key values are never returned or logged.

## Course architecture

- **Catalog:** `ragbot/course/catalog.py` is the single source of truth: 3 tracks, 13 courses, and 52 lessons of 3–4 concept steps each, plus a mastery test. Each step has an objective, a retrieval query, a target widget, a guided experiment and a key takeaway. Step ids are `{lesson}--s{n}` and the exam is `{lesson}--exam`. `web/src/lib/curriculum/curriculum.ts` mirrors it, and `tests/test_contract_sync.py` fails on any drift.
- **Lesson state machine:** `ragbot/course/state.py` drives each lesson: start, explore, advance, unlock the exam, grade, then review a weak concept and retake. The browser sends its state with every request (`session_state`), so the server can stay stateless unless `RAGBOT_STATE_DB` is set.
- **Agents:** `ragbot/ai/agents.py` defines four Pydantic AI agents: tutor, A2UI widget composer, assessment generator and grounding judge. `ragbot/ai/provider.py` picks their models: `FunctionModel` offline, LithosAI live.
- **Widget-to-tutor loop:** inside a lesson, a widget's "Share with Tutor" button sends `report_widget_interaction` to `POST /api/a2ui/action`. That becomes a `widget_interaction` tutor turn, which explains what the learner's change showed.
- **Mastery test:** questions come from the lesson's key takeaways, worked numeric problems and the course's post-class question bank. The answer key stays on the server. The pass mark is 75%, and a miss sends the learner to the weak concept.
- **Web studio:** `RagWorkspace.tsx` holds both modes. It shows `LessonFlowRail`, the tutor thread, and the widget stage with the `LessonAssessmentCard` and `LessonMasteryBanner` stage. `web/src/lib/course/` holds the course API client and session hook, and `useCourseProgress.ts` the saved progress.

## Verification

```bash
./scripts/verify.sh                 # everything below, locked and resource-capped (run this before a commit)

uv run pytest -q -m "not live"      # Python tests; LithosAI, Pinecone and Logfire are faked or blocked
pnpm --dir web typecheck && pnpm --dir web lint && pnpm --dir web test && pnpm --dir web build

# Browser E2E (offline): starts the offline backend on :8000 and `next start` on :3000 itself
pnpm --dir web exec playwright install chromium     # once
pnpm --dir web build && pnpm --dir web test:e2e
```

Tests marked `live` call real APIs and are deselected by default. Run them only with keys set and on purpose. `tests/test_live_mode_dry.py` checks the live wiring (models, provider, Pinecone retriever, app) with placeholder keys and the network blocked.

## Layout

| Path | What it is |
| --- | --- |
| `ragbot/server.py` | FastAPI app: chat SSE bridge, course routes, A2UI action handler, assets |
| `ragbot/course/` | Catalog, lesson state machine, post-class question loader, progress storage, course orchestrator |
| `ragbot/ai/` | Pydantic AI agents, provider factory, offline models, output schemas |
| `ragbot/retrieval/` | `Retriever` protocol, `LocalCorpusRetriever` (offline), `PineconeRetriever` (live) |
| `catalog/damodaran_catalog.json` | Custom A2UI v1.0 catalog: the basic components plus 14 course widgets |
| `web/src/app/api/rag/[...path]/route.ts` | BFF proxy. Forwards only content-type, accept and last-event-id. Streams SSE and PNG |
| `web/src/components/studio/` | Lesson Flow rail, mastery banner, widget stage, syllabus drawer, progress export |
| `web/src/components/widgets/` | The 14 course widgets (pure SVG charts) and the grounded Markdown renderer |
| `web/src/lib/a2ui/` | Zod schemas, A2UI processor and catalog, SSE parser, chat hook, action bridge |
| `web/e2e/` | Playwright offline E2E suite |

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
| `POST /api/course/turn/stream` | A tutor turn (start, ask, widget interaction, advance, remediate) as SSE, with a `lesson_state` frame |
| `POST /api/course/assessment/generate` | A fresh mastery test and its `LessonAssessmentCard` surface (no answer key) |
| `POST /api/course/assessment/grade` | The graded attempt, the updated learner state and the next lesson |
| `GET`/`POST /api/course/progress` | Server-side progress, when `RAGBOT_STATE_DB` is set |

Refusals (the course material does not contain the answer) suppress images and widgets. The answer text is still shown.
