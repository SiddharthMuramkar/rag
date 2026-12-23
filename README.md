# Diversified

Finance for people who have never studied it, built on Prof. Aswath Damodaran's seven courses. His syllabus, his order and his reasoning, in lessons that take about eight minutes on a phone.

- **163 lessons.** Each is three steps, and each step has one idea, one picture to play with, one question, and the minute of the lecture where the professor explains it.
- **A tutor beside every step.** It sees the picture, the question and the answer that was picked, and it answers anything in plain words.
- **A short test at the end of each lesson.** Nobody has to take it. The result explains every question and leads back to the step that teaches it.
- **Practice on real companies.** After two of the lessons in course 1, a learner can pick one of eight real companies, look at its filed figures and make a decision. No lesson waits for it.
- **Progress** in words: what someone can do now, what they decided in practice, and what is worth another look.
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

You need Python 3.12 or later with [uv](https://docs.astral.sh/uv/), and Node.js 20.9 or later with pnpm 12. No keys and no network: a stand-in tutor answers, and search runs on a local index.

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

That runs the guardrails and the lesson checks, lint and types for both sides, the search questions, every test, a full build, the backend over HTTP (`scripts/smoke_backend.py`), and the site in a real browser (`web/e2e/`). `SKIP_E2E=1` leaves the browser out.

### The tutor's exam, before each release

Sixty conversations, typed the way learners type, go through the real lesson code to the live tutor. Rules check every reply, a model from another family marks it, and one page says whether the tutor passed.

```bash
uv run python -m eval.tutor_exam --rehearse   # tests the exam itself, for nothing
uv run python -m eval.tutor_exam --quick      # 12 of the 60, for a few cents
uv run python -m eval.tutor_exam              # all 60, for about $2. It stops at $3.
```

It needs `LITHOSAI_API_KEY`, in the environment or in `.env`. How it works, and how to add a question: [eval/tutor_exam/ARCHITECTURE.md](eval/tutor_exam/ARCHITECTURE.md).

## Where things are

| Folder | What is in it |
| --- | --- |
| `content/lessons/` | The lessons, one file each. [docs/writing-lessons.md](docs/writing-lessons.md) says how to change one. |
| `content/` | The course outline, the ideas and how they connect, the word list, and the datasets |
| `core/` | What the course is, in which order it is learned, and the sums |
| `classroom/` | A lesson's backend: progress, answers, finishing, and the tutor |
| `assessment/` | The short test |
| `mastery/` | Which ideas are due for another look |
| `labs/`, `content/labs/` | The practice labs, and their words |
| `agent/` | Talking to AI models |
| `retrieval/` | Search over the lectures and slides |
| `persistence/`, `migrations/` | The database |
| `api/` | The backend's addresses |
| `eval/` | The questions search is judged on, and the exam the tutor takes |
| `web/` | The website |
| `scripts/` | Publishing lessons and labs, generating types, and the checks |
| `transcripts/`, `prepared/` | The professor's lectures and slides as text |

Each of the packages has an `ARCHITECTURE.md` that says what it does and which file to edit.
