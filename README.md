# ragbot

A retrieval-augmented study assistant over a finance course corpus (Damodaran-style slides, lecture transcripts, and slide images). The Python pipeline answers grounded questions with citations. A Next.js workspace renders each answer with A2UI v1.0 widgets: source cards, slide viewers, lecture videos, live valuation calculators, and quizzes.

```
browser ──> Next.js BFF (/api/rag/*) ──> FastAPI SSE bridge (ragbot serve) ──> ragbot pipeline
                                                                              (Pinecone + LithosAI)
```

## Requirements

- Python 3.12+ with [uv](https://docs.astral.sh/uv/)
- Node.js 20+ with pnpm
- A Pinecone index built from the prepared corpus (see [Build the index](#build-the-index))
- A LithosAI API key

## Environment

Put these in `.env` at the repo root (git-ignored). Existing shell variables win over `.env`.

| Variable | Required | Purpose |
| --- | --- | --- |
| `PINECONE_API_KEY` | yes | Vector index and reranker |
| `LITHOSAI_API_KEY` | yes | Answer, composition and image-description models |
| `LOGFIRE_TOKEN` | no | Traces to Logfire (`LOGFIRE_API_KEY` also works) |
| `RAGBOT_API_URL` | no | Where the web BFF finds the backend. Default `http://127.0.0.1:8000` |
| `RAGBOT_ANSWER_MODEL` | no | Overrides the answer model |

The backend reports which keys are present on `GET /health`, as booleans. Key values are never returned or logged.

## Run locally

Two processes. Start the backend first.

```bash
# 1. Backend on :8000
uv run ragbot serve                 # --host 127.0.0.1 --port 8000 --reload

# 2. Web app on :3000
pnpm --dir web install
pnpm --dir web dev
```

Open http://localhost:3000.

If the backend is down, the workspace shows a start-up hint. If the index is missing, it shows an "index not ready" banner.

## Build the index

The corpus lives in `prepared/` and `assets/` at the repo root. Neither is committed. The slide PNGs in `assets/` are served from disk.

```bash
uv run ragbot ingest --dry-run      # counts and token estimate, no network
uv run ragbot ingest                # embeds and upserts to Pinecone
```

## Verification

```bash
uv run pytest -q -m "not live"      # unit tests; Pinecone and LithosAI are mocked
pnpm --dir web typecheck
pnpm --dir web test
pnpm --dir web lint
pnpm --dir web build
```

Tests marked `live` call real APIs and are deselected by default. Run them only with keys set and on purpose.

## Layout

| Path | What it is |
| --- | --- |
| `ragbot/` | Pipeline, ingest, `server.py` (FastAPI SSE bridge), `a2ui_composer.py` (widget generation and validation) |
| `catalog/damodaran_catalog.json` | Custom A2UI v1.0 catalog: 18 basic components plus 10 course widgets |
| `web/src/app/api/rag/[...path]/route.ts` | BFF proxy. Forwards only content-type, accept and last-event-id. Streams SSE and PNG |
| `web/src/lib/a2ui/` | Zod schemas, A2UI processor and catalog, SSE parser, chat hook, action bridge |
| `web/src/components/widgets/` | The 10 course widgets and the grounded Markdown renderer |
| `web/src/components/workspace/` | Scope bar, filters, starter prompts, phase stepper, evidence drawer |
| `web/src/lib/finance/calculators.ts` | Client-side valuation math (WACC, CAPM, DCF terminal value, NPV/IRR, debt trade-off) |

## HTTP surface

All under `/api`. Envelope keys are snake_case. A2UI payloads are camelCase, as the protocol requires.

| Method and path | Returns |
| --- | --- |
| `GET /health` | Status, index name, models, key presence (booleans) |
| `GET /api/corpus/facets` | Module and source-kind counts |
| `GET /api/assets/{path}` | A slide PNG. Traversal outside `assets/` is rejected |
| `POST /api/chat/stream` | `text/event-stream`: phase, answer, sources, A2UI surfaces, done. Errors come as `error` then `done` |
| `POST /api/a2ui/action` | Handles a widget action (for example "ask a follow-up", "apply module filter") |

Refusals (the course material does not contain the answer) suppress images and widgets. The answer text is still shown.
