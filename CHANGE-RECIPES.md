# Change recipes

Step by step, the changes people make most often. Every command here runs on your own computer with the scripted tutor, so none of them needs a key or costs anything.

[ARCHITECTURE.md](ARCHITECTURE.md) says which folder does what. Each folder's own `ARCHITECTURE.md` goes deeper.

---

## 1. Change a lesson

A lesson's words, widgets, earned formulas, questions and short test live in one file. [docs/writing-lessons.md](docs/writing-lessons.md) says what belongs in it, with a complete example, and how to review one.

1. **`content/lessons/<name>.json`**: the lesson.
2. **`content/lesson_words.json`**: only when a finance word is new or its meaning changes. It holds the one line a learner sees when they tap the word.
3. Publish it with the command below. It checks the lesson, then writes the website's copies under `web/`. Save those with the lesson, and never edit them by hand.
4. If you changed a picture, look at it, and let the picture test look at it in every position of its controls. Give it the start of the lesson's name. It needs the built site (`pnpm --dir web build`), but not a new build for every change to a lesson.

```bash
uv run python scripts/publish_lessons.py
pnpm --dir web test:pictures 4_18
```

To change a rule that every lesson must follow, edit `core/lesson_checks/`.

---

## 2. Add a lesson

1. **`content/sessions/track_<n>_*.json`**: the course's own list. Add the lesson's id to `session_ids`, and an entry with its `session` (the professor's title, the `name` learners see, summary, place in the course) and its `objectives` (what it teaches, and which ideas).
2. **`content/concepts/`**: only if it teaches a new idea. See recipe 6.
3. **`content/lessons/<name>.json`**: the lesson, under the same name. Then publish it as in recipe 1.
4. **`tests/test_course_outline.py`** and **`tests/test_migrations.py`**: they count the lessons, so raise the numbers.

```bash
uv run python scripts/publish_lessons.py
RAGBOT_OFFLINE=1 uv run pytest tests/test_dag.py tests/test_course_outline.py tests/test_lessons.py tests/test_publish_lessons.py tests/test_migrations.py -q
```

---

## 3. Change how the tutor talks

[classroom/ARCHITECTURE.md](classroom/ARCHITECTURE.md) follows one question from the page to the reply, and says which file does what.

1. **`classroom/prompts/tutor_v4.md`** (and **`classroom/prompts/breakdown_v1.md`** for Breakdown widgets): its voice, and what it refuses.
2. **`classroom/context.py`**: only if it needs to know something more about the page. Whatever is the same for every question in a lesson stays first, so the provider can keep it ready.
3. **`classroom/routing.py`**: when the tutor that thinks first takes over, and how long a reply may be.
4. **`classroom/wording.py`** and **`classroom/repair.py`**: what is fixed in a reply before the learner sees it.
5. **`classroom/offline.py`**: the scripted tutor. Keep it close to the real one, because the tests talk to it.

```bash
RAGBOT_OFFLINE=1 uv run pytest tests/test_classroom_ask.py tests/test_classroom_tutor.py tests/test_classroom_fuzz.py -q
```

These tests can't tell you whether the tutor teaches well. Read some real replies too, before the change goes live.

---

## 4. Change the model behind the tutor

The app asks for a model by the job it does: `tutor` answers most questions, and `tutor_deep` thinks first. `agent/routing.py` reads which model does which job.

1. **Settings**: for a provider the app already knows (`lithos`, `moonshotai`, `openai`, `vercel_gateway`), set `TUTOR_MODEL` and `TUTOR_DEEP_MODEL` to `<provider>:<model>`. `FALLBACK_MODEL` answers when the first one fails. No code changes.
2. **`agent/routing.py`**: only to change what happens without any setting, or to add a provider.
3. **`agent/adapters/provider_factory.py`**: only for a new provider. Nothing outside `agent/adapters/` may import a provider's library. Add its name to `test_provider_sdks_only_in_adapters` in `tests/test_boundaries.py`, which checks that.

```bash
RAGBOT_OFFLINE=1 uv run pytest tests/test_inference_stack.py tests/test_classroom_ask.py tests/test_boundaries.py -q
```

Every call to a model is written down with its time, its tokens and its cost. Look at them on `/dev/traces`.

---

## 5. Change how a short test is graded or explained

To change a question or a reply, edit the lesson's file (recipe 1) and stop there. A pick is right when it matches the right answer, so no model takes part: `assessment/` can't import `agent/` or `retrieval/`.

1. **`assessment/lesson_questions.py`**: how a lesson's questions become a test. That is their ids, their shuffled order and the idea each one is about. An open test is kept as it was when it began, so a change here only reaches tests started afterwards.
2. **`assessment/lesson_result.py`**: grading, what is remembered, the pass mark (`PASS_THRESHOLD_FRACTION`) and what the result says about each question. Every write stays inside `finalize_submitted_attempt` in `persistence/assessment_repo.py`, so a result is saved whole or not at all.
3. **`assessment/views.py`**: only if the page needs something new. If the learner may see it before handing the test in, also name it in `strip_item_answer_key`. Then run `uv run python scripts/generate_ts_types.py`.
4. **`web/src/components/shorttest/`** and **`web/src/copy/shortTest.ts`**: the page, and every word on it.

```bash
RAGBOT_OFFLINE=1 uv run pytest tests/test_short_test.py tests/test_short_test_result.py tests/test_short_test_changes.py tests/test_boundaries.py -q
```

---

## 6. Add an idea

An idea is something a learner can understand or not yet, such as "the balance sheet". The course's map of ideas says which ones come first. It must never go in a circle, and the app won't start if it does.

1. **`content/concepts/track_<n>_*.json`**: add the idea to `concepts`. Add a line to `edges` for each idea it builds on and each idea that builds on it, with the reason. A link to another course goes in the file of the idea that comes later.
2. **`content/concept_lexicon.json`**: the phrases that give the idea away in a lecture. Search uses them to find the passages about it. To correct one passage by hand, use `manual_add` or `manual_remove` in `content/concept_tags.json`.
3. **`content/sessions/track_<n>_*.json`**: name the idea in the `objectives` of the lesson that teaches it.
4. **`tests/test_dag.py`**: it counts the ideas and their links, so raise the numbers.

```bash
RAGBOT_OFFLINE=1 uv run python -m retrieval.cli ingest
RAGBOT_OFFLINE=1 uv run pytest tests/test_dag.py tests/test_domain.py tests/test_retrieval.py -q
```

---

## 7. Change where the lectures are kept for search

Everything that searches goes through `retrieval/ports.py`, so nothing outside `retrieval/` changes.

1. **`retrieval/adapters/<name>.py`**: a new file that does what `VectorStorePort` asks. Follow `memory_store.py` and `pinecone_store.py`. A search that names ideas must only return passages about those ideas.
2. **`retrieval/adapters/factory.py`**: a branch in `build_adapters()` that imports your file when `DIVERSIFIED_VECTOR_STORE=<name>`. `RAGBOT_OFFLINE=1` must still choose `memory`.
3. **`tests/test_boundaries.py`**: a check like `test_pinecone_only_in_pinecone_adapter`, so the new library stays in its one file.
4. **`tests/test_retrieval.py`**: the same checks the other stores pass.

```bash
RAGBOT_OFFLINE=1 uv run pytest tests/test_retrieval.py tests/test_boundaries.py -q
RAGBOT_OFFLINE=1 uv run python -m retrieval.cli eval
RAGBOT_OFFLINE=1 uv run python -m retrieval.cli eval-beginner
```

To score the new store itself, add `--store <name>` right after `retrieval.cli`, first with `ingest` and then with `eval`. That uses your keys and can cost money.
