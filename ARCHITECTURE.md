# How Diversified is built

A website (Next.js) with the lessons inside it, and a small backend (FastAPI) that remembers what each learner did, powers their **Notebook** (Saved Widgets, Formula Vault, and Worth Another Look), and answers their questions.

The lessons are files. They ship with the website, so opening one, playing with its **Widget**, reading its earned **Formula Card**, and answering its question need no server of ours. The backend can be slow, or gone, and the lesson still works.

```mermaid
flowchart LR
    Lessons["content/lessons/*.json"] -->|"checked and copied by\nscripts/publish_lessons.py"| Page
    Formulas["content/formulas/class_1_pilot.json"] -->|"server-only decks"| Mastery
    Page["The website\nweb/"] -->|"signed learner id"| BFF["web/src/app/api/bff"]
    BFF --> API["api/"]
    API --> Classroom["classroom/\nprogress, answers, tutor, breakdown_tutor"]
    API --> Test["assessment/\nthe short test"]
    API --> Mastery["core/ and mastery/\nFormula Vault, unified scheduler, Saved Widgets"]
    API --> Labs["labs/\npractice on real companies"]
    Labs --> Classroom
    Classroom --> Search["retrieval/\nPinecone hybrid, or local index"]
    Classroom --> Models["agent/\nLithosAI, profiles & fallbacks"]
    Classroom --> DB["persistence/\nNeon Postgres, or SQLite"]
    Test --> DB
    Labs --> DB
    Mastery --> DB
```

## Two visits

**Opening a lesson.** The page is already built, words, Widget, and Formula Card included. In the background it asks `GET /api/classroom/{lesson}` for what this learner did last time (including any saved Breakdowns on that step) and puts it in place. Nothing waits for that call.

**Asking the tutor.** The page posts the question. `classroom/` gathers what the learner is looking at (including `<active_breakdown>` if viewing a Breakdown), `retrieval/` finds what the professor said across lectures, slides, and `sheet` exhibits, `agent/` runs `classroom_tutor` or sibling `breakdown_tutor` (`LeanBreakdown6`, 7-layer validation & repair with zero LLM arithmetic), `classroom/citations.py` sanitizes non-video citations and excerpts, and words stream as they arrive. If any of that fails, the learner gets clean prose fallback or the simpler explanation written with the lesson.

**Using the Notebook (`/notebook`).** One single-column hub unifies three tabs: **Saved Widgets** (deterministic server-side recomputation in `core/scene/snapshot.py` + `persistence/saved_widgets_repo.py`), **Formula Vault** (`core/formulas.py` + `mastery/formula_vault.py` + `mastery/formula_recall.py`, zero AI), and **Worth Another Look** (`mastery/scheduler.py` + `mastery/refresh.py`, inline recall clearing due items and active misconceptions).

## The packages

Each has its own `ARCHITECTURE.md` with its rules and a table of which file to edit.

| Package | What it does |
| --- | --- |
| [core/](core/ARCHITECTURE.md) | What the course is and in which order it is learned, server-only recall decks (`core/formulas.py`), audited Core-8/Damodaran company snapshots (`core/company_data.py`), shapes in [core/domain/](core/domain/ARCHITECTURE.md), real-money sums in [core/finance/](core/finance/ARCHITECTURE.md), and Widget expressions, validation, and snapshots in `core/scene/`. |
| [classroom/](classroom/ARCHITECTURE.md) | A lesson's backend: progress, answers, finishing, non-video citations (`classroom/citations.py`), routine tutor, and sibling `breakdown_tutor` (`classroom/breakdown_tutor.py`, `classroom/breakdown_repair.py`) |
| [assessment/](assessment/ARCHITECTURE.md) | The short test at the end of a lesson (zero AI, non-demoting `solid` mastery) |
| [mastery/](mastery/ARCHITECTURE.md) | Unified non-demoting spaced-recall scheduler (`mastery/scheduler.py`), Formula Vault active recall (`mastery/formula_vault.py`, `mastery/formula_recall.py`), and Worth Another Look (`mastery/refresh.py`) |
| [labs/](labs/ARCHITECTURE.md) | The practice labs: eight companies' filed figures (strictly excluded from Pinecone), and a call to make about them |
| [agent/](agent/ARCHITECTURE.md) | Talking to AI models: which one, LithosAI strict-schema profiles (`agent/adapters/profiles.py`), limits, streaming status hooks, and fallbacks |
| [retrieval/](retrieval/ARCHITECTURE.md) | Hybrid search over the professor's lectures, slides, and `sheet` exhibits, with local fallback |
| [persistence/](persistence/ARCHITECTURE.md) | The database and its additive migrations (`migrations/014_v4_ecosystem.sql`), including `FormulaRepository` and `SavedWidgetRepository` |
| [api/](api/ARCHITECTURE.md) | The backend's addresses, including `/api/vault/formulas`, `/api/saved-widgets`, and isolated breakdown telemetry gates (`api/dev_telemetry_gates.py`) |
| [web/](web/ARCHITECTURE.md) | The website: clip-free Lesson Room with `VisualStageBar` and `FormulaCard`, calm CVD-staggered editorial design tokens (`web/src/components/scene/scene.css`), and the single-column `/notebook` hub |

## Other places to look

| File | What it is for |
| --- | --- |
| [SPEC.md](SPEC.md) | Authoritative v4.0 product specification. If this page and the spec disagree, the spec wins. |
| [CHANGE-RECIPES.md](CHANGE-RECIPES.md) | The most common changes, step by step |
| [docs/writing-lessons.md](docs/writing-lessons.md) | How to change, add and review a lesson |
| [GLOSSARY.md](GLOSSARY.md) | The words we use for things |
| [docs/adr/](docs/adr/) | Why the big choices were made (including v4 amendments) |

`eval/` holds the questions search is judged on: `eval/retrieval_eval.json`, `eval/beginner_questions.json` and `eval/beginner_unseen.json`, which nobody may tune against. It also holds [the exam the tutor takes before each release](eval/tutor_exam/ARCHITECTURE.md): 67 conversations (17 quick), rules (including zero-YouTube and breakdown checks), the judge, and the result page.

`/dev/traces` shows maintainers how fast the tutor and `breakdown_tutor` are, separate cache and breakdown SLA gates (`api/dev_traces.py`, `api/dev_telemetry.py`, `api/dev_telemetry_gates.py`), fallback rates, and everything one learner did in one lesson.

## Rules that must stay true

`tests/test_boundaries.py` and `scripts/check_guardrails.py` check these on every run:

- `core/domain/` uses only Python and Pydantic (`extra="forbid"`). `core/finance/` uses only Python.
- Every sum runs in Python (`core/scene/`, `core/finance/`), or in parity-tested TypeScript (`web/src/lib/scene/`, `web/src/lib/finance/`). Never in an LLM prompt.
- `core/company_data.py`, `core/formulas.py`, `core/scene/snapshot.py`, `core/scene/validate.py`, and `core/scene/validate_math.py` stay pure; Core-8 filings stay strictly out of `retrieval/` and Pinecone.
- AI libraries stay in `agent/adapters/` and `retrieval/adapters/`. Pinecone stays in `retrieval/adapters/pinecone_store.py`.
- `assessment/`, `api/assessment.py`, `mastery/`, `api/formula_vault.py`, and `api/saved_widgets.py` never import `agent/`, `retrieval/`, or `labs/`.
- `labs/` asks the tutor through `classroom/` (with Breakdowns disabled), never a model or search itself.
- Zero YouTube embeds, clip components, or video timestamps anywhere in `web/src/` (Guardrail 10).
- No core-path Python file is longer than 300 lines.
- No streaks, badges, points, leaderboards, or countdowns.
- The website's types (`web/src/generated/`) are generated from the backend's, with zero empty interfaces, and never behind.

## What older versions left

There were older lesson pages and a v3 progress dashboard before v4. Their UI code is gone (`/progress*` and `/map*` permanently redirect 308 to `/notebook?tab=review` and `/notebook`). What people did in them is not: every row stays in the database, finished lessons and passed tests still count, completed pilot lessons lazily backfill the Formula Vault, and pre-v4 clip fields on cached turns are stripped cleanly on read. [persistence/ARCHITECTURE.md](persistence/ARCHITECTURE.md) lists the legacy tables. An old page still open gets a short "This page has been updated. Refresh it to carry on." from `api/retired.py`.
