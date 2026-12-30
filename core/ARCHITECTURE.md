# `core/`: the course itself

What the course is made of, in which order it is learned, server-only recall decks, audited company snapshots, and the sums behind every Widget. Everything else in the backend builds on this package, and this package builds on nothing: no web framework, no database, no search, no AI.

## Where the course is written down

| File | What it holds |
| --- | --- |
| `content/lessons/*.json` | The 163 lessons: three steps each (zero clips or extras), optional `StepFormula` / `formula_refs`, and a short test (real-company `RealScenarioRef` scenarios on the 13-lesson pilot) |
| `content/formulas/class_1_pilot.json` | Server-only Formula Vault recall decks (Cloze, Parsons, single-flaw Trap, Stage 4 Transfer micro-widgets, Discrimination); never shipped to browser bundles |
| `content/sessions/track_*.json` | The outline: which lessons each course has, their order, their one-line summary and what each is for |
| `content/curriculum/tracks.json` | The seven courses |
| `content/concepts/track_*.json` | The 76 ideas, and the 148 links that say which idea needs which |
| `content/lesson_words.json` | What each finance word and earned abbreviation means, for tapping it in a lesson |
| `content/datasets/` | Audited `real_statements.json`, `damodaran_2026.json`, and `real_world_lab_library.json` (Core-8 filings, `pinecone_excluded: true`) |

`content/lessons/` is the only place with words a learner reads in a lesson. The outline never repeats them.

## Files

| File | What it does |
| --- | --- |
| `loader.py` | Reads the outline and concepts into one `CurriculumCatalog` and checks that every name points at something real. Anything wrong stops the app from starting. |
| `lessons.py` | Reads the lesson files. One bad file costs one lesson, not the course: it is left out and reported. A lesson has a short test when its file has one. |
| `company_data.py` | Pure cached read-only loader for Core-8 10-K snapshots (asserting `pinecone_excluded is True`), Damodaran statements, and market benchmarks. Never imported by `retrieval/`. |
| `formulas.py` | Pure cached loader and validator for server-only Formula Vault recall catalogs under `content/formulas/`. |
| `progression.py` | Which lessons are open, which are done, and which comes next. Finishing a lesson opens the next one. A practice lab opens with the lesson it follows, and never holds one back. "Open every lesson" skips all of that. |
| `reading.py` | The name of each step, and whether someone has read a lesson to its end in this version or an older one. |
| `dag.py` | The ideas and their links. Building it proves there are no circles and that nothing points back to a later course. |
| `lab_milestones.py` | The 17 practice labs: the lesson each one follows, its title, and whether it is built yet. |
| `lazy_exports.py` | Lets a package offer its public names without loading every file behind them. |
| `scene/` | The Widget engine: `expr.py` (parser/evaluator with `MAX_PARSE_DEPTH = 32` and `MAX_EACH_TOTAL_OPS = 8000`), `functions.py` (math guards), `text.py` (signed `yr` and formatted values), `state.py` (control clamping & evaluation), `validate.py` & `validate_math.py` (Breakdown Layers 2–4 structural, control-sweep, rounding, Law 5, and progressive-abbreviation validation), and `snapshot.py` (deterministic server-side Saved Widget recomputation and fingerprinting across all 16 view kinds). `web/src/lib/scene/` mirrors the evaluator in TypeScript, parity-tested by `tests/test_scene.py`. |
| `lesson_checks/` | Decides whether lessons are fit to publish. `scripts/publish_lessons.py` and `tests/test_lessons.py` use it. |
| `domain/` | The shapes everything is passed around in. See [domain/ARCHITECTURE.md](domain/ARCHITECTURE.md). |
| `finance/` | The sums for real money. See [finance/ARCHITECTURE.md](finance/ARCHITECTURE.md). |

Inside `lesson_checks/`:

- One lesson: `lesson.py` (steps, Zero-YouTube `_REMOVED_YOUTUBE_OR_EXTRA_RE`, short test), `question.py`, `picture.py`, `wording.py` (length, reading grade, refused words, `PERMANENTLY_BANNED_ABBREVIATIONS`), `formulas.py` (surface-specific progressive acronym allowlist, `StepFormula` bindings/sync/catalog checks, `PILOT_V4_LESSONS`), `real_scenarios.py` (`>= 60%` real-company pilot Short Test floor & 7-name `BANNED_LEGACY_COMPANIES` banlist).
- All lessons: `course.py` (repeats, missing lessons, global `FormulaId` uniqueness & DAG ordering) and `glossary.py` (which step explains which word).
- Underneath: `play.py` moves every control to every stop, `parts.py` finds the formulas and words in a scene, `facts.py` reads the course outline, concepts, scene icons, and cumulative prior abbreviations, `says.py` prints the takeaway line at every stop, `strict_json.py` parses JSON strictly.

## Which file to edit

| To change | Edit |
| --- | --- |
| A lesson's words, Widget, earned formula, or questions | `content/lessons/<name>.json`, then `scripts/publish_lessons.py`. [docs/writing-lessons.md](../docs/writing-lessons.md) says how. |
| A Formula Vault recall deck | `content/formulas/class_1_pilot.json` and `formulas.py`, then `tests/test_lessons.py` and `tests/test_formula_vault_api.py` |
| A rule lessons must follow | `lesson_checks/`, then `tests/test_lessons.py` |
| Breakdown validation or Saved Widget snapshot math | `scene/validate.py`, `scene/validate_math.py`, or `scene/snapshot.py`, then `tests/test_scene.py` / `tests/test_saved_widgets.py` |
| The order of lessons, or a summary | `content/sessions/track_*.json` |
| An idea or a link between ideas | `content/concepts/track_*.json`, then `tests/test_dag.py` |
| When a lesson or a lab opens | `progression.py`, then `tests/test_progression.py` |
| The shape of anything sent to the browser | `domain/`, then `scripts/generate_ts_types.py` |
| A finance sum | `finance/`, then the tests named in [finance/ARCHITECTURE.md](finance/ARCHITECTURE.md) |

## Rules that must stay true

`tests/test_boundaries.py` checks these.

- **Nothing outside comes in.** No FastAPI, database, search, labs, or AI library anywhere in `core/`.
- **`domain/` uses only Python and Pydantic. `finance/` uses only Python.**
- **Pure runtime helpers stay pure and out of Pinecone.** `company_data.py`, `formulas.py`, `scene/snapshot.py`, `scene/validate.py`, and `scene/validate_math.py` never import `labs`, `agent`, `retrieval`, `persistence`, `fastapi`, `pinecone`, or `core.lesson_checks`; `retrieval/` never imports `core.company_data` or reads `real_world_lab_library.json`.
- **The lesson checks stay off the server.** They read `web/src/components/scene/icons.tsx` (which icons exist), which a server runtime doesn't ship. Nothing a server runs may import `core.lesson_checks`.
