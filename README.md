# Diversified

Finance for people who have never studied it, built on Prof. Aswath Damodaran's seven courses. His syllabus, his order and his reasoning, in lessons that take about eight minutes on a phone.

- **163 lessons.** Each is three steps, and each step has one plain-English idea, one calm interactive **Widget** to play with, an optional earned **Formula Card**, and one question — backed by grounded non-video citations from Prof. Damodaran's lectures, slides, and financial statement exhibits (Zero-YouTube).
- **A tutor beside every step.** It sees the Widget, any active Breakdown, the question, and the answer picked, answers in plain words, and can build a constrained interactive **Breakdown** widget on demand ("Break this down") or when a learner gets stuck twice.
- **A short test at the end of each lesson.** Nobody has to take it. Across the 13-lesson v4 pilot, at least 60% of questions use audited real-company scenarios. The result explains every question, leads back to the step that teaches it, and never demotes earned `solid` mastery.
- **Practice on real companies.** After two lessons in course 1, a learner can pick one of eight real companies, look at its filed figures, and make a decision. No lesson waits for it.
- **Notebook** (`/notebook`): one quiet, single-column workspace with **Saved Widgets** (recomputed deterministically server-side), **Formula Vault** (zero-typing active spaced recall), and **Worth Another Look** (inline active recall plus finished goals and practice decisions).
- **Value a business yourself** at `/value`: a clinic, or your own business, in four plain steps. `/value/full` is the advanced version, which follows the professor's ten-year spreadsheet.

| # | Course | Lessons |
| --- | --- | ---: |
| 1 | Accounting | 12 |
| 2 | Statistics | 14 |
| 3 | Foundations of Finance | 12 |
| 4 | Corporate Finance | 37 |
| 5 | Valuation | 25 |
| 6 | Investment Philosophies | 42 |
| 7 | The Corporate Life Cycle | 21 |
| | **Total** | **163** |

[SPEC.md](SPEC.md) says what it should be. [ARCHITECTURE.md](ARCHITECTURE.md) says how it is built. [CHANGE-RECIPES.md](CHANGE-RECIPES.md) says how to change it.

## Run it on your own machine

You need Python 3.12 or later with [uv](https://docs.astral.sh/uv/), and Node.js 20.9 or later with pnpm 12. No keys and no network: a stand-in tutor answers (including Breakdown widgets), Formula Vault and Saved Widgets run locally, and search runs on a local index.

```bash
# Once: build the local search index
RAGBOT_OFFLINE=1 uv run python -m retrieval.cli ingest

# The backend, on port 8000
RAGBOT_OFFLINE=1 uv run uvicorn app:app --host 127.0.0.1 --port 8000 --reload

# The website, on port 3000
pnpm --dir web install
RAGBOT_OFFLINE=1 RAGBOT_OFFLINE_MOCK_USER=1 pnpm --dir web dev
```

Open `http://localhost:3000`. `RAGBOT_OFFLINE_MOCK_USER=1` signs a pretend learner in. Leave it out to see the site as a visitor.

## Run it for real

Unset `RAGBOT_OFFLINE`, put the settings below in `.env`, and the website's in its own env file (see `web/.env.example`). Nothing is guessed: a missing setting is an error, not a quiet switch to something else.

| Setting | Needed for | What it does |
| --- | --- | --- |
| `RAGBOT_PROVIDER` | The tutor | `lithosai`, `vercel_gateway`, `moonshotai` or `openai` |
| `LITHOSAI_API_KEY` | The tutor | The usual provider |
| `VERCEL_AI_GATEWAY_API_KEY` or `AI_GATEWAY_API_KEY`, `MOONSHOTAI_API_KEY`, `OPENAI_API_KEY` | Another provider | Its key |
| `TUTOR_MODEL`, `TUTOR_DEEP_MODEL` | No | Another model for quick or careful answers, as `provider:model`. Each also has `_REASONING_EFFORT`, `_MAX_TOKENS` and `_TIMEOUT_S`. |
| `FALLBACK_MODEL` | No | The last model to try, as `provider:model` |
| `DIVERSIFIED_ENABLE_BREAKDOWNS` | No | Defaults to `1`. Set `0` to route all breakdown turns to prose immediately without a deploy. |
| `DATABASE_URL` | Saving anything | Neon Postgres. Without it, a file on your machine. |
| `DIVERSIFIED_PREVIEW_DATABASE_URL` | Previews | A Neon branch for preview deployments. Without it a preview uses a temporary file. It never opens `DATABASE_URL`. |
| `PINECONE_API_KEY`, `PINECONE_INDEX_NAME`, `PINECONE_INDEX_HOST` | Hosted search | Pinecone. The host saves one call on the first search. |
| `DIVERSIFIED_VECTOR_STORE`, `DIVERSIFIED_EMBEDDINGS`, `DIVERSIFIED_RERANKER` | Hosted search | `pinecone` for each. Without them, search runs on the local index. |
| `DIVERSIFIED_SEARCH_BUDGET_S`, `DIVERSIFIED_SEARCH_COOLDOWN_S` | No | How long a hosted search may take before the local index answers (1.2), and how long to leave a failed one alone (60) |
| `RAGBOT_BFF_HMAC_SECRET` | Signing in | The secret the website signs learner ids with. The same on both sides. |
| `WORKOS_CLIENT_ID`, `WORKOS_COOKIE_PASSWORD`, `WORKOS_API_KEY`, `NEXT_PUBLIC_WORKOS_REDIRECT_URI` | Signing in | WorkOS, for the website |
| `RAGBOT_API_URL` | The website | Where the backend is. `http://127.0.0.1:8000` without it. |
| `RAGBOT_MAINTAINER_IDS` | No | Who may open `/dev`, by learner id, separated by commas |
| `LOGFIRE_TOKEN` | No | Sends traces to Logfire |

```bash
# See what an ingest would change and how many tokens it would cost, then run it
uv run python -m retrieval.cli ingest --dry-run
uv run python -m retrieval.cli ingest        # --yes above 200,000 tokens
uv run uvicorn app:app --host 127.0.0.1 --port 8000
```

## Check it

```bash
pnpm --dir web exec playwright install chromium   # once
./scripts/verify.sh                               # everything below, offline, for nothing
```

That runs the guardrails (including Guardrail 10 Zero-YouTube) and lesson/lab checks, lint and types for both sides, search eval (`eval` and `eval-beginner`), every unit test (including 432 WCAG + 90 CVD live-CSS contrast checks), a full Next.js build, the 489-Widget picture sweep (`pnpm --dir web test:pictures`), backend HTTP smoke (`scripts/smoke_backend.py`), and Playwright E2E (`web/e2e/`). `SKIP_E2E=1` skips Stage 5 E2E.

### The tutor's exam, before each release

Sixty-seven conversations (17 in `--quick`), typed the way learners type, go through the real lesson code to the live tutor (including Breakdown widgets, distress handling, and multilingual turns). Rules check every reply, a model from another family marks it, and one page says whether the tutor passed.

```bash
uv run python -m eval.tutor_exam --rehearse   # tests the exam itself, for nothing
uv run python -m eval.tutor_exam --quick      # 17 of the 67, for a few cents
uv run python -m eval.tutor_exam              # all 67, for about $2. It stops at $3.
```

It needs `LITHOSAI_API_KEY`, in the environment or in `.env`. How it works, and how to add a question: [eval/tutor_exam/ARCHITECTURE.md](eval/tutor_exam/ARCHITECTURE.md).

## Where things are

| Folder | What is in it |
| --- | --- |
| `content/lessons/` | The lessons, one file each. [docs/writing-lessons.md](docs/writing-lessons.md) says how to change one. |
| `content/formulas/` | Server-only Formula Vault recall decks (`content/formulas/class_1_pilot.json`) |
| `content/` | The course outline, concepts and DAG edges, word list (`content/lesson_words.json`), and datasets |
| `core/` | What the course is, in which order it is learned, formulas, company snapshots, Widget engine/validators/snapshots, and finance sums |
| `classroom/` | A lesson's backend: progress, answers, finishing, non-video citations, routine tutor, and `breakdown_tutor` |
| `assessment/` | The short test (zero AI) |
| `mastery/` | Unified spaced-recall scheduler, Formula Vault active recall, and Worth Another Look (zero AI) |
| `labs/`, `content/labs/` | The practice labs, and their words |
| `agent/` | Talking to AI models, LithosAI strict-schema profiles, and fallbacks |
| `retrieval/` | Hybrid search over lectures, slides, and `sheet` exhibits |
| `persistence/`, `migrations/` | The database and additive migrations (through `migrations/014_v4_ecosystem.sql`) |
| `api/` | The backend's addresses (including `/api/vault/formulas`, `/api/saved-widgets`, and `/dev/traces`) |
| `eval/` | Search benchmarks and the tutor's exam |
| `web/` | The website (Lesson Room, Notebook, Formula Vault, Value, Practice Labs) |
| `scripts/` | Publishing lessons and labs, generating types, guardrails, and verification |
| `transcripts/`, `prepared/` | The professor's lectures and slides as text |

Each of the packages has an `ARCHITECTURE.md` that says what it does and which file to edit.
