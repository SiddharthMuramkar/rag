# How Diversified is built

A website (Next.js) with the lessons inside it, and a small backend (FastAPI) that remembers what each learner did and answers their questions.

The lessons are files. They ship with the website, so opening one, playing with its picture and answering its question need no server of ours. The backend can be slow, or gone, and the lesson still works.

```mermaid
flowchart LR
    Lessons["content/lessons/*.json"] -->|"checked and copied by\nscripts/publish_lessons.py"| Page
    Page["The website\nweb/"] -->|"signed learner id"| BFF["web/src/app/api/bff"]
    BFF --> API["api/"]
    API --> Classroom["classroom/\nprogress, answers, the tutor"]
    API --> Test["assessment/\nthe short test"]
    API --> Rest["core/ and mastery/\nthe lesson list, what is due again"]
    API --> Labs["labs/\npractice on real companies"]
    Labs --> Classroom
    Classroom --> Search["retrieval/\nPinecone, or the local index"]
    Classroom --> Models["agent/\nLithosAI, with fallbacks"]
    Classroom --> DB["persistence/\nNeon Postgres, or SQLite"]
    Test --> DB
    Labs --> DB
    Rest --> DB
```

## Two visits

**Opening a lesson.** The page is already built, words and picture included. In the background it asks `GET /api/classroom/{lesson}` for what this learner did last time and puts it in place. Nothing waits for that call.

**Asking the tutor.** The page posts the question. `classroom/` gathers what the learner is looking at, `retrieval/` finds what the professor said about it, `agent/` gets a reply from a model, and the words arrive as they are written. If any of that fails, the learner gets the simpler explanation that was written with the lesson.

## The packages

Each has its own `ARCHITECTURE.md` with its rules and a table of which file to edit.

| Package | What it does |
| --- | --- |
| [core/](core/ARCHITECTURE.md) | What the course is and in which order it is learned. Its shapes are in [core/domain/](core/domain/ARCHITECTURE.md), its sums in [core/finance/](core/finance/ARCHITECTURE.md), and the formulas behind the pictures in `core/scene/`. |
| [classroom/](classroom/ARCHITECTURE.md) | A lesson's backend: progress, answers, finishing, and the tutor |
| [assessment/](assessment/ARCHITECTURE.md) | The short test at the end of a lesson |
| [mastery/](mastery/ARCHITECTURE.md) | Which ideas a learner has probably started to forget |
| [labs/](labs/ARCHITECTURE.md) | The practice labs: eight companies' filed figures, and a call to make about them |
| [agent/](agent/ARCHITECTURE.md) | Talking to AI models: which one, with what limits, and what happens when it fails |
| [retrieval/](retrieval/ARCHITECTURE.md) | Search over the professor's lectures and slides |
| [persistence/](persistence/ARCHITECTURE.md) | The database and its migrations |
| [api/](api/ARCHITECTURE.md) | The backend's addresses |
| [web/](web/ARCHITECTURE.md) | The website |

## Other places to look

| File | What it is for |
| --- | --- |
| [SPEC.md](SPEC.md) | What the product should be. If this page and the spec disagree, the spec wins. |
| [CHANGE-RECIPES.md](CHANGE-RECIPES.md) | The most common changes, step by step |
| [docs/writing-lessons.md](docs/writing-lessons.md) | How to change, add and review a lesson |
| [GLOSSARY.md](GLOSSARY.md) | The words we use for things |
| [docs/adr/](docs/adr/) | Why the big choices were made |

`eval/` holds the questions search is judged on: `retrieval_eval.json`, `beginner_questions.json` and `beginner_unseen.json`, which nobody may tune against. It also holds [the exam the tutor takes before each release](eval/tutor_exam/ARCHITECTURE.md): 63 conversations, the rules, the judge and the result page.

`/dev/traces` shows maintainers how fast the tutor is, how often it falls back, and everything one learner did in one lesson (`api/dev_traces.py`).

## Rules that must stay true

`tests/test_boundaries.py` checks these on every run:

- `core/domain/` uses only Python and Pydantic. `core/finance/` uses only Python.
- Every sum runs in Python, or in TypeScript that a test compares with the same sum in Python or in the professor's own spreadsheet. Never in a prompt.
- AI libraries stay in `agent/adapters/` and `retrieval/adapters/`. Pinecone stays in one file.
- The short test never imports `agent/`, `retrieval/` or `labs/`.
- `labs/` asks the tutor through `classroom/`, never a model or search itself, and its companies' figures never go into search.
- No file of core code is longer than 300 lines.
- No streaks, badges, points, leaderboards or countdowns.
- The website's types are generated from the backend's, and never behind.

## What older versions left

There were two lesson pages before this one. Their code is gone. What people did in them is not: every row is still in the database, and finished lessons and passed tests still count. [persistence/ARCHITECTURE.md](persistence/ARCHITECTURE.md) says which tables that is. A page of theirs that is still open somewhere gets a short "This page has been updated. Refresh it to carry on." from `api/retired.py`.
