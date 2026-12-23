# `mastery/`: what fades, and when

The course has 76 ideas. For each one a learner has met, the database holds how well they know it and when they last used it. This package works out which ones they have probably started to forget. The progress page turns that list into "worth another look".

Nothing here writes. Reading a page is not remembering, so looking at the list never changes it.

## The four levels

| Level | How someone gets there | First look again after |
| --- | --- | --- |
| `unseen` | They haven't met it | Never |
| `introduced` | They read about it, or missed it in a test | 3 days |
| `working` | They answered a question about it in a lesson | 10 days, then 21 |
| `solid` | They did well in a lesson's short test, and nowhere else | 21 days, then 45, 90 and 180 |

Each time they use the idea again, the next look moves further away. Only using it counts. Reading about it again does not.

The levels are written by `persistence/mastery_repo.py`, which keeps every change with its reason in `mastery_evidence`. The days are in `core/domain/mastery.py` (`EXPANDING_DECAY_WINDOWS_DAYS`).

## Files

| File | What it does |
| --- | --- |
| `decay.py` | The day an idea is due (`refresh_date`), and how sure we still are that they know it (`confidence_left`). It fades after that day, but never below its level's floor. Pure sums, no database. |
| `refresh.py` | The list for the progress page (`ideas_to_refresh`): what is due, most faded first, with the lesson that taught it. An idea the course no longer has is left out, and its row stays. |

The HTTP side is `api/mastery.py`: `GET /api/mastery`, and nothing else.

## Which file to edit

| To change | Edit |
| --- | --- |
| When an idea is due | `EXPANDING_DECAY_WINDOWS_DAYS` in `core/domain/mastery.py` |
| How fast it fades after that | `HALF_LIFE_DAYS` and `FLOOR_CONFIDENCE` in `decay.py` |
| What a lesson counts as knowing | `classroom/evidence.py` |
| What a short test counts as knowing | `assessment/lesson_result.py` |
| How a level is stored | `persistence/mastery_repo.py` |
| How the progress page says it | `web/src/copy/progress.ts` and `web/src/components/progress/` |

## Rules that must stay true

- **Only a short test makes an idea `solid`.** A lesson stops at `working`.
- **Fading changes nothing that is stored.** A `solid` idea stays `solid`. It just comes up for another look.
- **No scores, streaks or awards,** here or on any page that uses this.
- **It stands alone.** Nothing here imports `agent/`, `retrieval/`, FastAPI or a provider library. `tests/test_boundaries.py` checks.
