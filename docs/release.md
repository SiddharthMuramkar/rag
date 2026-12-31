# Releasing

Four steps, in this order. Each one can stop the release. None of them can hurt the live site until step 4.

## 1. Check it on your own machine

```bash
./scripts/verify.sh
```

Free, no keys, about half an hour. It has to end with `ALL 5 VERIFICATION STAGES PASSED`.

## 2. Give the tutor its exam

```bash
uv run python -m eval.tutor_exam --quick   # 17 conversations (incl. v4 breakdown checks), a few cents
uv run python -m eval.tutor_exam           # all 67, about $2, stops at $3
```

It needs `LITHOSAI_API_KEY` in `.env`. It opens no live database: if `DATABASE_URL` is set in your shell, it refuses and tells you how to start it safely.

Open the page it prints. Read the ten worst replies yourself, even if it passed. A pass means no false statement, no advice about real money, no question left without a reply, 95 in 100 plain, and 4.5 out of 5 on average.

GitHub runs the quick one every night (`.github/workflows/live-eval.yml`) and keeps the page for 30 days.

## 3. Look at a preview

Push the branch. Vercel builds a preview. In its build log, look for one of these:

| The log says | What it means |
| --- | --- |
| `SKIPPED: This preview has no database of its own…` | Nothing was written anywhere. The preview keeps progress in a temporary file and forgets it. Fine for a look. |
| `OK: migrations=… dialect=postgres` | It used the database in `DIVERSIFIED_PREVIEW_DATABASE_URL`. That has to be a Neon branch. |
| `REFUSED: …` | It was pointed at the live database and stopped. Fix the setting. |

To give previews a database, make a branch in Neon and put its address in `DIVERSIFIED_PREVIEW_DATABASE_URL`, for Preview only.

Then do this on your own phone:

1. Open the home page signed out. Move the widget.
2. Sign up with a new email. You should land in lesson 1.
3. Answer one question wrong on purpose. Tap "Explain it simpler", then "Break this down", and save a widget to Notebook.
4. Open `/notebook` to verify Saved Widgets, Formula Vault recall, and Worth Another Look (and confirm `/progress` redirects cleanly).
5. Finish the lesson, then take the short test.
6. Close the tab in the middle of lesson 2 and come back.
7. Open a lesson from course 4 or 6, and turn your phone to dark mode.

## 4. Go live

Merge to `main`. The first start does two things on its own:

- it applies additive `migrations/014_v4_ecosystem.sql` (breakdown usage/claim columns plus `formula_recall_state`, `formula_recall_attempts`, and `saved_widgets`). Nothing that exists is changed or removed;
- it writes the course outline again, because its files changed. That takes a few seconds and happens once.

The log then says `DATABASE_UPDATED`. If it says `DATABASE_UPDATE_FAILED`, the site still runs, but new progress won't be saved. Go back (below), then find out why.

For the first hour, keep `/dev/traces` open. Your learner id has to be in `RAGBOT_MAINTAINER_IDS`. Look at how long the first words take, and how often a backup model or the backup search had to step in.

### People in the middle of a lesson

Their open page belongs to the version before. Turn on **Skew Protection** once, in the project's settings in Vercel, and they keep that version until they leave it. Without it, a page that asks for a file that's gone loads itself again, once. Either way nothing is lost: their step and their answers are on their device.

### If something is wrong

In Vercel, open the previous production deployment and choose **Instant Rollback**. It's safe: this version only adds to the database, so the old one finds everything as it left it. What people do in the new lessons stays saved and comes back with the next release.

## Trying another model for the tutor

Everyday questions go to `TUTOR_MODEL`. The one in eight that needs careful working goes to `TUTOR_DEEP_MODEL`. Both are written `provider:model`. To see whether another model teaches better, set one and hold the exam again:

```bash
TUTOR_MODEL=lithos:moonshotai/Kimi-K3.1-Pro-ultra uv run python -m eval.tutor_exam --limit 10
```

The page puts it next to the last exam: the marks, how long the first words take, and what it cost. A change of less than 0.1 in the average is no change. When you've chosen, put the setting in Vercel.

## Search

Lessons never use search. Only the tutor does, and if Pinecone fails, the index that ships with the backend answers instead.

**Set `PINECONE_INDEX_HOST`** in Vercel. Without it, the first search after each start spends an extra call finding the index.

**After changing the lectures or slides,** see what an update would cost before you run it:

```bash
uv run python -m retrieval.cli ingest --dry-run
```

It lists what is new and what is unchanged, and estimates the tokens. The first time, it should say `indexed before fingerprints, to be checked` for nearly all 7,248 passages and only a few thousand tokens. If it says about 2,000,000, stop: something made every passage look new, and that would use up a fifth of the month's quota. Above 200,000 tokens the real command refuses unless you add `--yes`.

**To see what an outage looks like,** start the backend with `DIVERSIFIED_SEARCH_BUDGET_S=0.01`. Every question is then answered from the backup index, and the log says `RETRIEVAL_DEGRADED` once a minute. A learner shouldn't notice.

## Privacy

`LOGFIRE_CAPTURE_CONTENT` has to stay off in production. With it on, what people type goes to Logfire, and the privacy page says it doesn't.
