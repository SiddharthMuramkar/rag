# `assessment/`: the short test

Every lesson ends with a short test that nobody has to take. The questions are written with the lesson, in the lesson's own file. This package turns them into a test, keeps the answers, works out the result and explains every question.

No model is called to make, take or grade one.

## What a test is

A lesson file in `content/lessons/` holds a `test`: a few questions, each with three or four answers and one reply per answer. `lesson_questions.py` turns each question into a multiple-choice item:

| In the item | Comes from |
| --- | --- |
| `item_id` | `item.<lesson>_t1`, `_t2` and so on, in the order they were written |
| `explanation` | The reply to the right answer |
| Each wrong answer's `misconception` | The reply to that answer |
| `concept_ids` | The first idea of the step that teaches it |
| `step` | The step to go back to |
| `his_own` | True when the question is adapted from the professor's own test. The page says so. |
| `scenario` | Optional `RealScenarioRef` tracing the audited real company and fiscal period behind the question (`>= 60%` of pilot short-test items). |

A test is all of those questions and no others. They are shuffled once, answers too, and then frozen, so the order never changes under somebody halfway through. Taking it again gives the same questions in a different order. Answers are named by where they end up on screen (`opt_1`, `opt_2`), so a name says nothing about which is right.

**A lesson has a test when its file has one.** `core/lessons.with_own_test` works out `has_test` while the lessons are loaded. There is no other list to keep in step.

## From start to result

| Call | What happens | Where |
| --- | --- | --- |
| `POST /api/assessment/create` | Goes back to the test already under way, or starts a new one. The lesson has to be read to the end first, unless every lesson is open. | `runtime.py`, `eligibility.py` |
| `GET /api/assessment/{id}` | The questions, without anything that gives an answer away, and what has been picked so far. | `views.py` |
| `POST …/save` | Keeps one answer. Every save is kept, and the last one counts. | `runtime.py` |
| `POST …/submit` | Grades it, remembers what it showed, and returns the result. | `lesson_result.py` |
| `GET …/result` | The same result again, at any time. | `lesson_result.py` |

The HTTP side is `api/assessment.py`. Storage is `persistence/assessment_repo.py`.

## Rules that must stay true

- **Nothing gives an answer away before the test is handed in.** `strip_item_answer_key` lists what may be sent. Anything else stays on the server.
- **Two thirds is enough,** so 4 of 5. It decides the wording of the result and what counts as known. It never opens or closes a lesson.
- **Only a good result makes an idea "solid", and earned "solid" is never demoted.** An idea needs the whole test to go well and two thirds of its own questions right. Missing a question on an already-`solid` idea keeps `level = "solid"`, drops `confidence` to `0.35`, resets `review_stage = 0`, sets `decay_due_at = now + 3d`, and logs an `active` misconception so the unified scheduler surfaces it in **Worth Another Look**. A blank shows nothing either way and is never held against anyone.
- **Handing it in twice is harmless.** The second time returns the first result.
- **Two tabs can't spoil each other.** A lesson never has two open tests. An answer that arrives while the test is being graded sends the grading round again.
- **Everything about a result is saved together or not at all.** `finalize_submitted_attempt` seals the test and writes what was learned in one transaction.
- **Nobody can see anyone else's test.** It looks exactly like one that doesn't exist (404).
- **An old test never breaks a page.** Tests from before the lessons were rewritten had other kinds of questions. They stay in the database, and still count as passed or not on the lesson list. Opening one is a 410 with the lesson it belongs to, and the page offers a new one.
- **It stands alone.** Nothing here imports `agent/`, `retrieval/` or `labs/`, and neither does `api/assessment.py`. `tests/test_boundaries.py` checks.

## Which file to edit

| To change | Edit |
| --- | --- |
| A question, an answer or a reply | The lesson's file in `content/lessons/` |
| How questions become a test, or how they are shuffled | `lesson_questions.py` |
| What counts as doing well | `PASS_THRESHOLD_FRACTION` in `lesson_result.py` |
| What a result says about each question, or what is remembered | `lesson_result.py` |
| When a test may be started | `eligibility.py` |
| The lesson or lab a result leads to | `whats_next.py` |
| What the page receives | `views.py`, then run `scripts/generate_ts_types.py` |
| The words and the look | `web/src/copy/shortTest.ts` and `web/src/components/shorttest/` |
