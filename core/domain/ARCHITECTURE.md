# `core/domain/`: the shapes

Every thing the backend passes around, stores or sends has its shape here, as a strict Pydantic model: an unknown field is an error, not a surprise later. `scripts/generate_ts_types.py` turns the ones the browser needs into TypeScript.

## Files

| File | What it describes |
| --- | --- |
| `ids.py` | How names look: `session.…`, `concept.…`, `item.…`, `lab.…` and the rest |
| `curriculum.py` | The outline: `Track`, `Module` and `Session` |
| `steps.py` | A lesson: three `LessonStep`s, each with a picture, a question and a clip, then extras and a test |
| `scene.py`, `scene_cards.py`, `scene_controls.py` | The sixteen kinds of lesson picture, and what a learner can move in one |
| `concepts.py` | An idea, a link between two ideas, and what a lesson is for |
| `mastery.py` | The four levels, how an answer or a test moves someone between them, when an idea is due again, and a mix-up (`MisconceptionEntry`) that is open, looked at or settled |
| `assessment.py` | A short test: the questions as they were frozen, what was answered, and how each question and idea went |
| `labs.py` | What is saved about the practice labs: the company looked at last, a decision, and the talk with the tutor |
| `retrieval.py` | A passage, a search, a result, and one log row for each search and each model call |
| `entitlements.py` | Purchases and who may open what, worked out from payment events in any order |
| `__init__.py` | Offers all of the above from one place |

Some names are older than today's lessons and stay, because rows in people's databases use them: `beat.…` for the name of a step, the evidence kinds `lesson_ack`, `beat_check` and `widget_event`, and `BeatId`.

## Which file to edit

| To change | Edit |
| --- | --- |
| What a lesson file may contain | `steps.py`, and the `scene` files for pictures |
| What a picture can be | The `scene` files, then `core/scene/` and `web/src/components/scene/` |
| When an idea is due for another look | `EXPANDING_DECAY_WINDOWS_DAYS` in `mastery.py` |
| What is logged about a model call or a search | `retrieval.py`, and a new migration for the column |

After any change, run `uv run python scripts/generate_ts_types.py` and `uv run pytest tests/test_domain.py`.

## Rules that must stay true

- **Only Python and Pydantic.** `tests/test_boundaries.py` checks.
- **Every model refuses unknown fields.**
- **No streaks, badges, points or countdowns,** not even as a field. The same test looks for the words.
- **TypeScript is never behind.** The same test compares the generated files.
