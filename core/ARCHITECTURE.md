# `core/`: the course itself

What the course is made of, in which order it is learned, and the sums behind it. Everything else in the backend builds on this package, and this package builds on nothing: no web framework, no database, no search, no AI.

## Where the course is written down

| File | What it holds |
| --- | --- |
| `content/lessons/*.json` | The 163 lessons: three steps each, a few extras and a short test |
| `content/sessions/track_*.json` | The outline: which lessons each course has, their order, their one-line summary and what each is for |
| `content/curriculum/tracks.json` | The seven courses |
| `content/concepts/track_*.json` | The 76 ideas, and the 148 links that say which idea needs which |
| `content/lesson_words.json` | What each finance word means, for tapping it in a lesson |

`content/lessons/` is the only place with words a learner reads in a lesson. The outline never repeats them.

## Files

| File | What it does |
| --- | --- |
| `loader.py` | Reads all of the above into one `CurriculumCatalog` and checks that every name in it points at something real. Anything wrong stops the app from starting. |
| `lessons.py` | Reads the lesson files. One bad file costs one lesson, not the course: it is left out and reported. A lesson has a short test when its file has one. |
| `progression.py` | Which lessons are open, which are done, and which comes next. Finishing a lesson opens the next one. A practice lab opens with the lesson it follows, and never holds one back. "Open every lesson" skips all of that. |
| `reading.py` | The name of each step, and whether someone has read a lesson to its end in this version or an older one. |
| `dag.py` | The ideas and their links. Building it proves there are no circles and that nothing points back to a later course. |
| `lab_milestones.py` | The 17 practice labs: the lesson each one follows, its title, and whether it is built yet. |
| `lazy_exports.py` | Lets a package offer its public names without loading every file behind them. |
| `scene/` | The formulas behind every lesson picture: `expr.py` (the language), `functions.py` (its maths), `text.py` (how numbers are written), `state.py` (what a picture shows with its controls at one place). `web/src/lib/scene/` does the same sums in the browser, and a test compares the two. |
| `lesson_checks/` | Decides whether lessons are fit to publish. `scripts/publish_lessons.py` and `tests/test_lessons.py` use it. |
| `domain/` | The shapes everything is passed around in. See [domain/ARCHITECTURE.md](domain/ARCHITECTURE.md). |
| `finance/` | The sums for real money. See [finance/ARCHITECTURE.md](finance/ARCHITECTURE.md). |

Inside `lesson_checks/`:

- One lesson: `lesson.py` (steps, extras, test, clips), `question.py`, `picture.py`, `wording.py` (length, reading grade, refused words).
- All lessons: `course.py` (repeats, missing lessons) and `glossary.py` (which step explains which word).
- Underneath: `play.py` moves every control to every stop, `parts.py` finds the formulas and words in a picture, `facts.py` reads what lessons are compared with, `says.py` prints the line under each picture for proofreading.

## Which file to edit

| To change | Edit |
| --- | --- |
| A lesson's words, picture or questions | `content/lessons/<name>.json`, then `scripts/publish_lessons.py`. [docs/writing-lessons.md](../docs/writing-lessons.md) says how. |
| A rule lessons must follow, or what it says when one doesn't | `lesson_checks/`, then `tests/test_lessons.py` |
| The order of lessons, or a summary | `content/sessions/track_*.json` |
| An idea or a link between ideas | `content/concepts/track_*.json`, then `tests/test_dag.py` |
| When a lesson or a lab opens | `progression.py`, then `tests/test_progression.py` |
| The shape of anything sent to the browser | `domain/`, then `scripts/generate_ts_types.py` |
| A finance sum | `finance/`, then the tests named in [finance/ARCHITECTURE.md](finance/ARCHITECTURE.md) |

## Rules that must stay true

`tests/test_boundaries.py` checks these.

- **Nothing outside comes in.** No FastAPI, database, search or AI library anywhere in `core/`.
- **`domain/` uses only Python and Pydantic. `finance/` uses only Python.**
- **The lesson checks stay off the server.** They also read `transcripts/INDEX.csv` (how long each lecture is) and `web/src/components/scene/icons.tsx` (which icons exist), and a server has neither. Nothing a server runs may import them.
