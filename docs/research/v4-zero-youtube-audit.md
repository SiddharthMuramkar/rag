# Diversified v4 Research Audit: YouTube Clip Touchpoints, Lecture Extras, and Non-Video Tutor Citation Metadata

- **Ticket:** `SiddharthMuramkar/rag#112` (Parent map: `#111`, Unblocks grilling: `#115`)
- **Base commit audited:** `4be81d1` (`origin/main`, PR #110)
- **Method:** Programmatic inspection of all 163 **Lesson** JSON files (`content/lessons/*.json`), full offline corpus pipeline execution via `retrieval.pipeline.runner.preview_chunks()` (`7,248` chunks), and primary-source code/schema/test inspection across backend, frontend, evals, scripts, migrations, and specs.

---

## Executive Summary

1. **YouTube clips and "Also in this lecture" (`more`) are 100% populated across all 163 Lessons, yet zero runtime database tables store clip state.**
   - All `163/163` **Lessons** (`489/489` **Steps**) carry a non-null `step.clip` (`video_id`, `start`, `end`, `title`) and `163/163` carry `lesson.more` (`635` `LessonExtra` items, `635/635` with `clip`). By contrast, `step.sources` is empty (`[]`) on `489/489` **Steps**.
   - Removing `clip` and `more` from `web/src/generated/lessons/*.json` shrinks the published **Lesson** payload by **349.8 KB (-17.8%)** (`1,916.7 KB → 1,575.1 KB`) and retires `content/lectures/passage_times.json` (`307.3 KB`, `4,160` entries).
   - **Zero Postgres/SQLite schema migration is needed for `clip`:** `classroom_turns.answer_json` (`migrations/010_classroom.sql`, `classroom/asking.py:113-142`) stores only `answer` + `sources`; `ClassroomTurn.clip` is computed dynamically at read time via `classroom/clips.py:clip_for()`.
2. **Non-obvious breaking traps discovered during code inspection:**
   - **Pydantic `extra="forbid"` trap:** `StepLesson`, `LessonStep`, `StepClip`, `LessonExtra`, `ClassroomTurn`, and `SourceRef` all enforce `ConfigDict(extra="forbid")` (`core/domain/scene_controls.py:16`, `classroom/models.py:27`, `core/domain/retrieval.py:18`). Deleting `clip`/`more` from Pydantic models before stripping the 163 JSON files fails validation on all 163 **Lessons**.
   - **Local search index coupling:** `retrieval/local/profiles.py:38` indexes `extra.title for extra in lesson.more` into `05_local.idx` (`803 / 27,361` = **2.93%** of unique lesson-profile stems come solely from `lesson.more` titles).
   - **Boundary test trap:** `tests/test_boundaries.py:270` hardcodes `"clips"` in the tuple of `classroom/*.py` files opened for AST import checks; deleting `classroom/clips.py` without updating that list crashes `test_boundaries.py` with `FileNotFoundError`.
   - **Real-World Lab publish trap:** `scripts/publish_labs.py:45` calls `check_step(..., has_clip=False)`; removing the `has_clip` parameter without updating `publish_labs.py` breaks Stage 1 of `./scripts/verify.sh`.
   - **Non-Lesson clip UI surfaces:** YouTube clip playback also lives on the **public home page** (`HeroStoryShowcase.tsx:475-479` → `TryStep.tsx:50-61`), inside **Real-World Labs** (`PracticePage.tsx:9,134-143`, `Deciding.tsx:16,137,206`), and in the **Privacy Policy** (`web/src/copy/legal.ts:61-62,78`).
3. **Non-video RAG citations already have a UI drawer (`SourcesSheet`), but suffer from 4 critical metadata defects today:**
   - **YouTube URL leak in `locator` + Pinecone re-embed trap:** `5,318 / 7,248` chunks (**73.4%** — `4,160/4,160` `lecture` + `1,158/1,205` webcast `lab_guide`) bake `· https://youtu.be/<id>?t=<sec>` into `Chunk.locator`, which `SourcesSheet.tsx:260` renders verbatim in the DOM AND `classroom_turns.answer_json` has already persisted for legacy turns. Worse, `retrieval/pipeline/enrich.py:42` embeds `Locator: {segment.locator}` into `Chunk.text_for_embedding`, which `IndexSync.fingerprint()` (`retrieval/pipeline/sync.py:72`) hashes — **editing `segment.py` directly triggers a ~1.5–2M token Pinecone re-embed** (`SPEC.md §9` explicitly warns of the 10M monthly quota).
   - **Raw internal file paths leak in `locator`:** `1,840/1,840` `slide` chunks expose `prepared/text/.../*.md · Slide N`, `47/1,205` PDF `lab_guide` chunks expose `prepared/text/.../*.md · Page N`, and `43/43` `sheet` chunks expose `real_statements.json` / `damodaran_2026.json`.
   - **Rich metadata dropped before `SourceRef`:** `Chunk` has no `title` field (slide headings exist only inside `text_for_embedding`); `Passage.text` (420-char cleaned excerpt) is discarded when saving `SourceRef`; and `classroom/passages.py:63-70` reduces all `slide` titles to `"The professor's slides, slide N"` and all `1,205` `lab_guide` + `43` `sheet` titles to `"The professor's notes"`.
   - **Pilot Lesson `4_13` (WACC) slide text corruption:** While Class 1's 12 **Lessons** are strictly clean (`0/142` empty slide pages, `0` unpunctuated transcripts, `0` ASR hits), Lesson `4_13`'s slide markdown (`prepared/text/04-Corporate-Finance-Online/slides/session13.md`) passes the `>=60 alnum` check (`0/13` empty pages) yet contains severe PDF-OCR artifacts (`CalculaJon`, `OperaJng`, `6\uf036`, `¨\uf0a8`, `<br>`) and word-per-line `# ` headings that truncate extracted `Title:` values to single words (`'Weights'`, `'OperaJng'`, `'6\uf036'`). Classes 2–7 also have `541 / 2,255` (**24.0%**) empty slide pages and `90 / 151` (**59.6%**) unpunctuated transcripts.

---

## Part 1 — Complete YouTube Clip & "Also in This Lecture" Inventory

### 1.1 Programmatic Audit of All 163 Lesson Files (`content/lessons/*.json`)

Schema names differ slightly from conversational names:
- Step clip field: `steps[*].clip` (`StepClip`: `video_id`, `start`, `end`, `title` — **not** `start_s`/`end_s`).
- "Also in this lecture" field: top-level `more` (`list[LessonExtra]`: `title`, `text`, `clip` — **not** `extras` or `also_in_lecture`). `"Also in this lecture"` is the UI label in `web/src/copy/player.ts:47`.
- Every `content/lessons/*.json` file has an exact 1:1 minified mirror in `web/src/generated/lessons/*.json` (163 files each), generated by `scripts/publish_lessons.py` via `scripts/lesson_files.py:42-48` (which strips `test` to `[]` and deletes `steps[*].notes`, while preserving `steps[*].clip`, `steps[*].sources`, and `more`).

#### Aggregate Statistics (All 163 Lessons, 489 Steps)

| Dimension | Measured Result | Notes / Edge Cases |
| --- | --- | --- |
| Lesson files (`content/lessons/*.json`) | **163** (`3,387.2 KB` total) | Exact match with `web/src/generated/lessons/*.json` (163 files, `1,916.7 KB` total) |
| Top-level keys (presence rate) | `session_id`: 163/163, `steps`: 163/163, `more`: 163/163, `test`: 163/163 | Zero extra or missing top-level keys |
| Step keys (presence rate) | `step`, `title`, `concept_ids`, `opening`, `simpler`, `scene`, `question`, `goal`, `notes`, `clip`, `sources`: **489/489 each** | `clip` is `StepClip \| None = None` in Pydantic, yet non-null on **100% (489/489)** |
| `steps[*].clip` shape & non-empty rate | **489/489 (100%)** non-null; keys `{video_id, start, end, title}` on all 489 | Duration: min **35s**, median **74s**, max **170s** (`0` outside `[35, 170]` gate) |
| `steps[*].sources` non-empty rate | **0/489 (0%)** non-empty (`[]` on every Step) | Schema supports `list[SourceRef]` (`max_length=3`), completely unused in authored files |
| `more` ("Also in this lecture") presence | **163/163 (100%)** non-empty | Distribution per Lesson: **2 items:** 1 Lesson (`1_00_preview`); **3 items:** 15 Lessons; **4 items:** 147 Lessons |
| `more[*]` (`LessonExtra`) total & shape | **635** total items; keys `{title, text, clip}` on **635/635 (100%)** | `text` word count: min **39**, median **54**, max **66** words |
| `more[*].clip` non-empty rate & duration | **635/635 (100%)** non-null; keys `{video_id, start, end, title}` on all 635 | Duration: min **25s**, median **59s**, max **235s** (`85` under 35s, `10` over 170s; all within `[25, 240]` gate) |
| Unique YouTube `video_id`s | **163** total (`161` in `steps`, `163` in `more`) | 2 preview/setup videos (`Jbp3-AU9v_g` in `1_00_preview`, `6oaw9U973s8` in `4_00_class_overview`) appear only in `more`, while those Lessons' steps point at Session 1 |
| YouTube URLs outside `clip` fields | **0 / 163** Lessons | Zero `youtube.com`/`youtu.be` strings in `opening`, `simpler`, `question`, `test`, `more[*].text`, or `notes` |
| `steps[*].notes` mentioning `clip` | **10 / 489** Steps | Editorial provenance notes (`1_00` s1–2, `1_01` s1–3, `4_00` s2, `4_08` s1, `4_10` s3, `4_34` s3, `6_11` s1); never shipped to browser, but injected into Tutor `<page>` prompt (`classroom/context.py:210-211`) |
| `steps[*].notes` cross-referencing `more` ("see the extra(s)") | **38 / 489** Steps (incl. `4_13` Step 2) | Injected into Tutor `<page>` prompt (`classroom/context.py:210-211`); should be cleaned if `more` is dropped so Tutor never sees stale `"see the extras"` pointers |

#### Per-Class Breakdown (`content/lessons/*.json`)

| Class | Lessons | Steps | Step `clip` | Step `sources` | Lessons w/ `more` | `more` Items | `more` `clip` | Unique `video_id`s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **1. Accounting** | 12 | 36 | 36 (100%) | 0 (0%) | 12 (100%) | 42 | 42 (100%) | 12 |
| **2. Statistics** | 14 | 42 | 42 (100%) | 0 (0%) | 14 (100%) | 54 | 54 (100%) | 14 |
| **3. Foundations of Finance** | 12 | 36 | 36 (100%) | 0 (0%) | 12 (100%) | 47 | 47 (100%) | 12 |
| **4. Corporate Finance** | 37 | 111 | 111 (100%) | 0 (0%) | 37 (100%) | 143 | 143 (100%) | 37 |
| **5. Valuation** | 25 | 75 | 75 (100%) | 0 (0%) | 25 (100%) | 99 | 99 (100%) | 25 |
| **6. Investment Philosophies** | 42 | 126 | 126 (100%) | 0 (0%) | 42 (100%) | 167 | 167 (100%) | 42 |
| **7. The Corporate Life Cycle** | 21 | 63 | 63 (100%) | 0 (0%) | 21 (100%) | 83 | 83 (100%) | 21 |
| **Total** | **163** | **489** | **489 (100%)** | **0 (0%)** | **163 (100%)** | **635** | **635 (100%)** | **163** |

#### Edge Cases in Lesson Clips
- **7 Lessons reference 2 distinct `video_id`s** across their `steps` and `more` items (cross-referencing adjacent sessions):
  1. `1_00_preview`: Steps 1–3 use `7rW7lpQZpqY` (Session 1); `more[0..1]` use `Jbp3-AU9v_g` (Accounting 101 Preview).
  2. `1_06a_financial_ratios_illustrations`: Step 1 uses `ZXXF-rSaE9E` (Session 6); Steps 2–3 + `more` use `pL2wIDWXN68` (Session 6A).
  3. `2_02a_sampling_applications`: Step 3 uses `zVAgoo9mg74` (Session 2); Steps 1–2 + `more` use `fEEcFFGxh7k` (Session 2A).
  4. `4_00_class_overview`: Steps 1–3 + `more[0..1]` use `Tdu0QPfoYZQ` (Session 1); `more[2]` uses `6oaw9U973s8` (Class Setup).
  5. `4_33_valuation_loose_ends`: Step 3 uses `PKWOBNqgvPg` (Session 34); Steps 1–2 + `more` use `QUr3qHHiDus` (Session 33).
  6. `4_36_closing_thoughts`: `more[2]` uses `Tdu0QPfoYZQ` (Session 1); Steps 1–3 + other `more` use `7mCsz0Eqg6c` (Session 36).
  7. `6_35_case_for_passive`: Step 3 uses `90kl7abCjps` (Session 37); Steps 1–2 + `more` use `Ldu9iEgPFBA` (Session 35).
- **Content inside `more` ("Also in this lecture"):** Each of the 635 items is a 39–66 word plain-English summary of a secondary point from the lecture (e.g., in `4_13` WACC: market value of Disney's debt, capitalizing operating leases into debt, Bookscape's undiversified owner cost of capital, and Baidu's low-debt materiality rule). Those underlying concepts already exist in the indexed lecture transcripts and slide decks (`7,248` chunks), though not as 50-word beginner digests.

---

### 1.2 Exhaustive Codebase Touchpoint Inventory

Every touchpoint is classified as either:
- **HARD (Breaks CI / Schema / Build / Tests):** Will fail `./scripts/verify.sh`, Pydantic validation, `mypy`, `tsc`, pytest, Vitest, or Playwright immediately if `clip`/`more` are deleted without updating this file.
- **SOFT (Runtime UI / Prompt / Docs / Copy):** Renders clip UI, instructs the Tutor about clips, or documents clips without causing an automatic build crash once callers stop passing `clip`/`more`.

#### A. Domain Schema (`core/domain/`)

| File & Lines | Classification | Exact Dependency |
| --- | --- | --- |
| `core/domain/scene_controls.py:15-16` | **HARD** | `_Model` sets `model_config = ConfigDict(extra="forbid")`, inherited by all models in `core/domain/steps.py`. Deleting `clip`/`more` from `LessonStep`/`StepLesson` while JSON files still contain them breaks `StepLesson.model_validate` on all 163 Lessons. |
| `core/domain/steps.py:39-46` | **HARD** | `class StepClip(_Model)` (`video_id` 11-char regex, `start >= 0`, `end > 0`, `title`). |
| `core/domain/steps.py:60` | **HARD** | `LessonStep.clip: StepClip \| None = None`. (Note: line `61` is `sources: list[SourceRef] = Field(default_factory=list, max_length=3)` — reusable for non-video Step citations if desired.) |
| `core/domain/steps.py:64-70` | **HARD** | `class LessonExtra(_Model)` (`title`, `text`, `clip: StepClip \| None = None`). |
| `core/domain/steps.py:85` | **HARD** | `StepLesson.more: list[LessonExtra] = Field(default_factory=list, max_length=5)`. |
| `core/domain/retrieval.py:15-24` | **SOFT** | `SourceRef` (`extra="forbid"`): `chunk_id`, `source_id`, `source_kind`, `locator`, `title`. No explicit `video_id` field, but `locator` carries `https://youtu.be/...` strings (see Part 2). |
| `core/domain/ARCHITECTURE.md:11` | **SOFT** | Describes `steps.py` as carrying a clip and extras. |
| `core/ARCHITECTURE.md:9,35` | **SOFT** | Describes `content/lessons/*.json` and `lesson.py` as carrying extras and clips. |

#### B. Lesson Content Checks (`core/lesson_checks/`)

| File & Lines | Classification | Exact Dependency |
| --- | --- | --- |
| `core/lesson_checks/lesson.py:12,38-39` | **HARD** | Imports `StepClip`; defines `EXTRA_WORDS = (20, 66)`, `STEP_CLIP_SECONDS = (35, 170)`, `EXTRA_CLIP_SECONDS = (25, 240)`. |
| `core/lesson_checks/lesson.py:87` | **HARD** | Calls `_check_extras(lesson, report, facts)`. |
| `core/lesson_checks/lesson.py:105,123-126` | **HARD** | `check_step(..., *, has_clip: bool = True)`: emits **hard error** `"no clip: every step needs the minute where he explains it"` when `step.clip is None and has_clip`. Blocks `scripts/publish_lessons.py --check` and `tests/test_lessons.py`. |
| `core/lesson_checks/lesson.py:168-179` | **HARD** | `_check_clip()`: validates duration bounds, `video_id` in `facts.lectures` (`transcripts/INDEX.csv`), `clip.end <= lecture.seconds + 2`, and `clip.title == lecture.title`. |
| `core/lesson_checks/lesson.py:182-198` | **HARD** | `_check_extras()`: warns if `not 2 <= len(lesson.more) <= 4` or `extra.clip is None`; errors on `extra.text` word count or `_check_clip(extra.clip)`. |
| `core/lesson_checks/lesson.py:214-216` | **HARD** | `_check_test()`: loops `lesson.more` to warn if a Short Test question overlaps an extra (`> 0.34`). |
| `core/lesson_checks/facts.py:14,22-37,48-60` | **HARD** | Loads `transcripts/INDEX.csv` into `CourseFacts.lectures: Mapping[str, Lecture]` solely for `_check_clip`. (`core/lesson_checks/glossary.py` does **not** touch `clip` or `more`; verified at `glossary.py:48-63`.) |

#### C. Classroom Backend, Tutor Orchestration & Persistence (`classroom/`, `api/`, `persistence/`, `labs/`)

| File & Lines | Classification | Exact Dependency |
| --- | --- | --- |
| `classroom/clips.py:1-37` | **HARD** | Entire module (`37` LOC): reads `content/lectures/passage_times.json` (`PASSAGE_TIMES`, `SHORTEST_SECONDS = 25`), exports `passage_times()` and `clip_for(sources) -> StepClip \| None`. |
| `classroom/asking.py:14,142` | **HARD** | Imports `clip_for`; `as_turn()` attaches `clip=clip_for(turn.sources)` to every `ClassroomTurn` returned by both **Lessons** and **Real-World Labs** (`labs/service.py:11,126,157`). |
| `classroom/models.py:12,73` | **HARD** | Imports `StepClip`; `ClassroomTurn.clip: StepClip \| None = Field(default=None, ...)` (exported to `web/src/generated/classroom.ts:41` and carried in SSE `FinalFrame` + `GET /api/classroom/{lesson}` + `GET /api/labs/{lab_id}`). |
| `classroom/context.py:210-213` | **SOFT** | Line 210–211 injects `step.notes` into `<page>` (38 Steps mention `"see the extras"`, 10 mention `"Clip:"`); lines 212–213 append `"There is a short clip of the professor explaining this under the picture."` whenever `step.clip` is truthy. |
| `classroom/prompts/tutor_v4.md:40` | **SOFT** | No clip/YouTube reference! Only instructs: `Say "the professor says" only when a passage backs it up. Put the ids of passages you used in cited_chunk_ids.` |
| `classroom/passages.py:16,63-82` | **SOFT** | Copies raw `chunk.locator` (containing `https://youtu.be/...`) straight onto `SourceRef.locator` (`line 79`). |
| `persistence/` & `migrations/010_classroom.sql` | **CLEAN (for `clip`) / LEGACY DATA NOTE (for `locator`)** | `classroom_turns.answer_json` stores `{"answer": ..., "sources": [...]}` — **never `clip`** (`classroom/asking.py:118-121`). Deleting `ClassroomTurn.clip` breaks zero historical rows in Neon Postgres. **However**, historical `sources[*].locator` strings stored in Neon already contain `https://youtu.be/...` URLs and must be sanitized on read/render. |
| `api/` (`api/classroom.py`, `api/labs.py`, `api/dev.py`) | **SOFT** | `api/classroom.py` and `api/labs.py` serialize `ClassroomTurn` directly from `classroom/models.py` (no direct clip references). `api/dev.py` returns raw `Hit` (`Chunk.locator`) to maintainer `/dev/retrieval`. |
| `content/lectures/passage_times.json` | **HARD (while `clips.py` exists)** | `314,673 bytes` (`307.3 KB`), `4,160` entries mapping every `lecture` `chunk_id` to `[video_id, start_s, end_s]`. Not excluded by `vercel.json`, so shipped in backend bundle. |

#### D. Retrieval Pipeline & Local Index (`retrieval/`, `prepare_transcripts.py`)

| File & Lines | Classification | Exact Dependency |
| --- | --- | --- |
| `retrieval/local/profiles.py:38` | **HARD** | `_add_lesson()` reads `*(extra.title for extra in lesson.more)` when building `data/pipeline/05_local.idx`. Deleting `StepLesson.more` breaks `retrieval.cli ingest` (`./scripts/verify.sh` Stage 2) and production local index builds (`803 / 27,361` = `2.93%` unique stems). |
| `retrieval/pipeline/acquire.py:143` | **SOFT** | Extracts `video_id=meta.get("video_id")` from transcript YAML frontmatter onto `AcquiredDocument.video_id`. |
| `retrieval/pipeline/models.py:41` | **SOFT** | `AcquiredDocument.video_id: str \| None = None`. |
| `retrieval/pipeline/segment.py:98,111` | **SOFT (with Pinecone cost trap)** | Appends ` · https://youtu.be/{doc.video_id}?t={start_sec}` to `RawSegment.locator` for all `4,160` `lecture` and `1,158` webcast `lab_guide` chunks. Changing this alters `text_for_embedding` (`enrich.py:42`) and busts Pinecone fingerprints (`sync.py:72`). |
| `prepare_transcripts.py:2,79,136-233` | **SOFT** | Offline legacy transcript preparation script reading `video_id` from `transcripts/INDEX.csv` (not imported by app runtime or `verify.sh`). |

#### E. Web Application (`web/src/`)

> **Important distinction:** `web/src/components/player/` is the **entire Lesson engine** (`14` runtime files, `~120 KB`), NOT a YouTube-only folder. Only `Clip.tsx` (`127` LOC) is dedicated to YouTube; the other files (`LessonPlayer.tsx`, `Room.tsx`, `WrapUp.tsx`, `Thread.tsx`, `useRoomPage.ts`, `player.css`, etc.) are core **Lesson** & **Real-World Lab** components that must be cleaned surgically, not deleted as a directory. Also note `tests/test_boundaries.py:172` references `"components/player/"` as a banned token for `assessment/` isolation.

| File & Lines | Classification | Exact Dependency |
| --- | --- | --- |
| `web/src/components/player/Clip.tsx:1-127` | **HARD (delete file)** | Renders `ClipButton` (`data-testid="clip-button"`) and `ClipFrame` (`data-testid="clip-frame"`): `https://www.youtube-nocookie.com/embed/{video_id}?start=...&end=...&autoplay=1&rel=0&playsinline=1` iframe + `https://www.youtube.com/watch?v={video_id}&t={start}s` external link. |
| `web/src/components/player/LessonPlayer.tsx:15,96,108,159-161,170-178` | **HARD** | Imports `ClipButton`, `ClipFrame`; passes `clip`/`forgetClip`/`openClip`/`closeClip` to `Room`, `WrapUp`, `Thread`; renders `{step.clip ? <ClipButton ... /> : null}` on line 176. (Already passes `sources={citedSources}` to `Room` on line 164!) |
| `web/src/components/player/WrapUp.tsx:13,18,74-96,103,107,208` | **HARD** | Imports `LessonExtra`, `StepClip`, `ClipButton`; renders `AlsoInThisLecture` accordion over `lesson.more` (`data-course-content`, `<details name="also">`) with `ClipButton` per extra; takes `onClip` prop. |
| `web/src/components/player/Thread.tsx:8,13,42-51,67-69,105-113,145-152,185` | **HARD** | Imports `StepClip`, `ClipButton`; deduplicates `turn.clip` against `step.clip` (`inside()`); renders `ClipButton` on `turn.clip`, falling back to `<small>{PLAYER.fromLecture}: {lecture.title}</small>` (lines 109-113) when no clip is shown. |
| `web/src/components/player/useRoomPage.ts:7,21,38,40-49,65-66` | **HARD** | Holds `clip` state (`StepClip \| null`), `opener` focus restoration ref, `openClip`, `closeClip`, `forgetClip`. |
| `web/src/components/player/Room.tsx:39,67` | **HARD** | Reads `page.clip` to emit `data-clip={clip !== null}` on `.pl-room`. |
| `web/src/components/player/player.css:133,143,188` | **SOFT** | Line 133: `.pl-room[data-step="4"]:not([data-clip="true"]) .pl-picture { display: none !important; }` (hides visual pane on phone WrapUp unless a clip is playing — simplifies to `.pl-room[data-step="4"] .pl-picture`!); lines 143 & 188 comments note `scroll-margin-block` sizing for `ClipButton`. |
| `web/src/components/lesson/TutorMessage.tsx:7,25,45,76` | **HARD** | Re-exports `Thread`'s `TutorMessage` with `own?: StepClip \| null` and `onClip` pass-through. |
| `web/src/components/lesson/VisualPane.tsx:3,131` | **SOFT** | Comments mention clips; lines 30-56 duplicate `normalizeStageSources` passing raw `source.locator` (which leaks `https://youtu.be/...`) to `SourcesSheet`. |
| `web/src/components/studio/SourcesSheet.tsx:3,28-34,260-266` | **SOFT (YouTube leak)** | Uses `lucide-react` `Video` icon for `source_kind: "lecture"` (lines 3, 33); renders `source.locator` verbatim (lines 260–266), exposing `https://youtu.be/...` URLs and `prepared/text/.../*.md` paths in the DOM. |
| `web/src/components/landing/TryStep.tsx:4,8,13,19,24-35,48-62` | **HARD** | Imports `ClipButton`, `ClipFrame`, `StepClip`; renders live YouTube embed toggle inside homepage hero Chapter 4 ("Practice Check"). |
| `web/src/components/landing/hero/HeroStoryShowcase.tsx:40,43,451,479` | **HARD** | Passes `clip={content.practice.step.clip}` into `<TryStep>`; `SCENE_FRAME_CLASS` styles `[&_.pl-video]`. |
| `web/src/components/landing/hero/heroStoryData.ts:196,296,407` | **HARD** | Three fallback `LessonStep` literals hardcode `clip: null` (breaks TS if `LessonStep.clip` is removed). |
| `web/src/components/labs/PracticePage.tsx:9,32,42,130,132,139,143` | **HARD** | Imports `ClipFrame`, wires `page.clip` / `page.openClip` / `page.closeClip` / `page.forgetClip` so Lab Tutor replies with `turn.clip` could play YouTube clips! |
| `web/src/components/labs/Deciding.tsx:16,137,169,206,210,261` | **HARD** | Imports `StepClip`, threads `onClip` through `Deciding` → `OwnWords` → `Thread`. |
| `web/src/copy/player.ts:17-19,47-48` | **HARD** | `PLAYER.clip` (`"Hear Prof. Damodaran explain this"`), `PLAYER.clipBack` (`"Back to the picture"`), `PLAYER.clipElsewhere` (`"Open on YouTube"`), `PLAYER.more` (`"Also in this lecture"`), `PLAYER.moreNote` (`"Only if you're curious. The test won't ask about these."`). |
| `web/src/copy/legal.ts:60-63,78` | **SOFT (Legal accuracy)** | Privacy page has an entire `"Video clips"` section promising YouTube lazy-loading and lists `["YouTube", "Playing clips, once you tap play"]` as a subprocessor! Must be removed once zero YouTube requests are made. |
| `web/src/components/landing/ProductManifesto.tsx:22-54,315-406` | **SOFT (Keep/Review)** | Marketing comparison column `"YouTube + Notes"` vs Diversified (`"Not 200 hours of passive videos"`). **Not** a video embed or clip touchpoint — aligns with Zero-YouTube positioning, though copy can be kept as-is. |
| `web/src/generated/lesson-steps.ts:233-245,473,489` | **HARD (Auto-generated)** | `StepClip`, `LessonExtra`, `LessonStep.clip`, `StepLesson.more`. Regenerated by `scripts/generate_ts_types.py`. |
| `web/src/generated/classroom.ts:5,41` | **HARD (Auto-generated)** | Imports `StepClip`; `ClassroomTurn.clip: StepClip \| null`. Regenerated by `scripts/generate_ts_types.py`. |
| `web/src/generated/lessons/*.json` (163 files) | **HARD (Auto-generated)** | Minified copies of `content/lessons/*.json` carrying `clip` and `more`. Regenerated by `scripts/publish_lessons.py`. |
| `web/next.config.ts` & `web/src/proxy.ts` | **CLEAN** | Verified: zero CSP `frame-src` / `youtube-nocookie.com` rules exist in `next.config.ts` or `proxy.ts` (`proxy.ts:194` only has an obsolete comment about `/api/bff/api/assets/*.png`). |

#### F. Build Scripts, CI Guardrails & Verification (`scripts/`)

| File & Lines | Classification | Exact Dependency |
| --- | --- | --- |
| `scripts/generate_ts_types.py:467` | **HARD** | Hardcodes `'import type { SourceRef } from "./domain";\nimport type { StepClip, StepNumber } from "./lesson-steps";'` inside `render_classroom_ts()`. Removing `StepClip` causes `tsc` unused/missing import failure unless line 467 is updated. Checked by `scripts/check_guardrails.py:182` and `tests/test_boundaries.py:280`. |
| `scripts/lesson_files.py:21-24,82-83` | **HARD** | `_render_list()` / `_list_entry()` writes `extras = " / ".join(extra.title for extra in lesson.more)` and `Also: {extras}` into `docs/lessons.md`. Breaks if `StepLesson.more` is removed. |
| `scripts/publish_labs.py:45` | **HARD** | Calls `check_step(step, ..., facts, has_clip=False)`. Breaks Stage 1 of `./scripts/verify.sh` (`publish_labs.py --check`) if `has_clip` is removed from `check_step`. |
| `scripts/publish_lessons.py` | **HARD (via `lesson_checks`)** | Runs `check_file()` on all 163 Lessons and diffs generated files (`verify.sh:42`). |
| `scripts/check_guardrails.py` | **CLEAN (indirect)** | Enforces TS type sync (Guardrail 7); has no direct YouTube/clip rules. (Opportunity in v4: add a static guardrail forbidding `youtube.com` / `youtube-nocookie.com` / `youtu.be` in learner-facing `web/src`!) |

#### G. Tests & Tutor Exam (`tests/`, `web/src/**/*.test.*`, `web/e2e/`, `eval/tutor_exam/`)

| File & Lines | Classification | Exact Dependency |
| --- | --- | --- |
| `tests/test_boundaries.py:270` | **HARD** | Hardcodes `"clips"` in `tutor = ("tutor", "context", ..., "clips", "library", "models")`. Deleting `classroom/clips.py` throws `FileNotFoundError`. |
| `tests/test_lessons.py:81,107-108` | **HARD** | `LATE_CLIP`, `"clip past the end"`, `"unknown video"` parametrized error tests in `MISTAKES`; plus `test_a_published_lesson_follows_every_rule` (163 Lessons) and `test_the_website_has_the_latest_version_of_every_lesson`. |
| `tests/_lesson_helpers.py:16-19,42,47` | **HARD** | `example_step()` parses the JSON block directly out of `docs/writing-lessons.md`! `a_lesson()` builds `extra` with `example["clip"]` and sets `"more": [extra, extra]`. Updating `StepLesson` without updating `docs/writing-lessons.md` breaks `_lesson_helpers.py` and `test_lessons.py` + `test_publish_lessons.py`! |
| `tests/test_classroom_ask.py:18,42,381-402` | **HARD** | `test_a_reply_offers_the_moment_the_professor_says_it` and `test_every_spoken_passage_has_its_place_in_a_lecture` directly test `classroom.clips.passage_times` and `turn["clip"]`. |
| `tests/_classroom_helpers.py:153` | **SOFT** | Fake retrieval hit uses `locator="Session 2: The Income Statement · ~01:00-01:40 · https://youtu.be/Q8wKr1QDSwg?t=60"`. |
| `tests/test_retrieval.py:170,191,195` | **HARD (if `segment.py` changes)** | Asserts `docs[0].video_id == "abc123xyz"` and `"youtu.be/abc123xyz?t=" in segs[0].locator`. |
| `web/e2e/lesson-on-a-phone.spec.ts:23-46` | **HARD** | Dedicated Playwright test `"shows a clip opened from the last page, and YouTube hears nothing before that"` clicking `PLAYER.more` → `PLAYER.clip` → iframe → `PLAYER.clipBack`. |
| `web/e2e/public-pages.spec.ts:51` | **SOFT** | Assertion label says `"our own server, YouTube, or anyone else"` (logic stays valid and even stronger!). |
| `web/src/app/(public-home)/page.test.tsx:202,226-239` | **HARD** | Asserts `practiceStep.clip!`, clicks `PLAYER.clip`, asserts `iframe[src]` contains `video_id?start=&end=`, clicks `PLAYER.clipBack`. (Line 272 asserts `"YouTube + Notes"` comparison text in `ProductManifesto`.) |
| `web/src/components/lesson/VisualPane.test.tsx:3,7,35-40,204-251` | **HARD** | Dedicated `describe("ClipButton and ClipFrame")` suite testing `youtube-nocookie.com/embed` and `youtube.com/watch`. |
| `web/src/components/player/LessonPlayer.test.tsx:191,200-202,322` | **HARD** | Mock SSE `final` frames include `clip: { ... }` (L191) and `clip: null` (L322); L200-202 clicks clip button in Tutor reply and asserts iframe `src`. |
| `web/src/components/player/LessonPlayer.asking.test.tsx:23` | **HARD** | Helper `turn()` constructs `ClassroomTurn` with `clip: null`. |
| `web/src/components/player/WrapUp.test.tsx:26,29,36,86-99,132` | **HARD** | Passes `onClip` prop; dedicated test `"renders Also in this lecture items in a Liquid Glass accordion and opens clips"`. |
| `web/src/components/labs/PracticePage.test.tsx:120,166` | **HARD** | Mock `ClassroomTurn` fixtures include `clip: null`. |
| `web/src/components/studio/SourcesSheet.test.tsx:39` | **HARD** | `makeTurn()` fixture includes `clip: null`. |
| `eval/tutor_exam/` (`rules.py:128-133`, `exam.py:132`, `replies.py:59`, `report.py:149-150`, `canned/bad.toml:166-168`) | **SOFT (Already clip-free!)** | Verified across all 30 files: **`eval/tutor_exam/` has ZERO references to `clip`, `StepClip`, `video_id`, or YouTube.** It already evaluates professor attribution strictly via `heard.turn.sources` (`quotes_with_a_source` rule in `rules.py:128-133` checks `QUOTES_THE_PROFESSOR` against `reply.sources` titles). |

#### H. Authoritative Specs & Documentation

| File & Lines | Notes |
| --- | --- |
| `SPEC.md` lines `19, 21, 46, 97, 148, 176, 326, 394, 419, 465, 475` | 11 explicit mentions of Step clips, `"Hear Prof. Damodaran explain this"`, YouTube fallback links, `"Also in this lecture"`, and 35–170s clip gate. |
| `docs/writing-lessons.md` lines `37, 39, 45, 59, 67, 127, 162, 164, 171, 288` | **HARD-COUPLED TO TESTS:** `tests/_lesson_helpers.py:16-19` parses the JSON example block (line 127 has `"clip": ...`) directly out of `docs/writing-lessons.md`! |
| `docs/lessons.md` | Auto-generated by `scripts/publish_lessons.py`; prints `Also: ...` for all 163 Lessons. |
| `docs/release.md:43` | Release checklist item `4. Play one clip.` |
| `CHANGE-RECIPES.md:11`, `PROGRESS.md:5`, `web/ARCHITECTURE.md:60` | Describe clips/extras in lesson anatomy and `Clip.tsx` in the component diagram. |
| `docs/adr/0001..0004` | Verified: **zero** references to YouTube, `StepClip`, or `"Also in this lecture"` in ADRs 0001–0004. |

---

## Part 2 — Non-Video Lecture & Slide Citation Metadata Inventory

### 2.1 End-to-End Retrieval & Citation Pipeline Lineage

The corpus ingestion pipeline (`retrieval/pipeline/runner.py`) processes **365 source files** (`163` transcripts, `161` slide decks, `39` lab guides [`28` webcasts + `11` PDFs], `2` structured JSON datasets) into **7,248 chunks** across **76 DAG concepts** and **7 Classes**:

```
Raw files (transcripts/, prepared/text/, content/datasets/)
  └─▶ Stage 1 Acquire (retrieval/pipeline/acquire.py)  ──▶ AcquiredDocument (has title, source_path, duration_seconds, video_id, session_ids, pedagogical_rung)
        └─▶ Stage 2 Segment (retrieval/pipeline/segment.py) ──▶ RawSegment (extracts slide # & heading into title; builds locator with https://youtu.be/... for lectures/webcasts)
              └─▶ Stage 3 Enrich (retrieval/pipeline/enrich.py) ──▶ Chunk (DROPS title field! Bakes Concepts/Title/Locator into text_for_embedding)
                    ├─▶ Pinecone (retrieval/adapters/pinecone_codec.py) ──▶ 11 metadata fields + chunk_json + embed_fingerprint = sha256(models + text_for_embedding)
                    └─▶ Local Index (retrieval/local/builder.py)        ──▶ data/pipeline/05_local.idx (compressed Chunk JSON + BM25 postings + filter bitmasks; ships in Vercel backend)
                          └─▶ Classroom Search (classroom/passages.py)  ──▶ Query(source_kinds=["lecture","slide"], k=3) ──▶ Passage(source=SourceRef, text=420c cleaned)
                                └─▶ SavedTurn (classroom/asking.py:111) ──▶ SAVES ONLY SourceRef list; DROPS Passage.text!
                                      └─▶ Frontend UI:
                                            ├─▶ Thread.tsx:109-113      ──▶ Shows ONLY first source's title when turn.clip is null
                                            └─▶ VisualPane + SourcesSheet.tsx ──▶ Shows source_kind badge, title, and RAW locator (leaks youtu.be & prepared/text/...md!)
```

### 2.2 Complete Metadata Field Audit (Stored vs. Returned vs. Displayed)

| Metadata Field | Present in `RawSegment`? | Present in `Chunk` (Pinecone + `05_local.idx`)? | Filterable in Pinecone (`chunk_to_metadata`)? | Present in `Passage` (`passages.py`)? | Present in `SourceRef` (`core/domain/retrieval.py`)? | Shown in `SourcesSheet` UI? | Non-Video Cleanliness / Issues |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `chunk_id` | Yes | Yes | Vector `id` | Yes (via `source`) | Yes | Stripped before DOM | Clean internal ID (e.g., `chunk.t1_slide_session1.p05`). |
| `source_id` | Yes | Yes | Yes | Yes (via `source`) | Yes | Stripped before DOM | Clean internal ID (e.g., `src.t1.slide.session1`). |
| `source_kind` | Yes | Yes | Yes | Yes (via `source`) | Yes | Yes (badge pill) | 4 active kinds in corpus (`lecture`, `slide`, `lab_guide`, `sheet`; `0` `post`). `SourcesSheet.tsx:33` still uses a `Video` icon for `"lecture"`. |
| `track_id` (Class) | Yes | Yes | Yes | **Dropped** | **Missing** | No | Available on `Chunk` (`100%` populated), lost at `_as_passage()`. |
| `module_id` | Yes | Yes | Yes | **Dropped** | **Missing** | No | Available on `Chunk` (`100%` populated), lost at `_as_passage()`. |
| `session_id` / `session_ids` (Lesson) | Yes | Yes (`100%` non-null) | Yes (`$in`) | **Dropped** | **Missing** | No | `100%` of `7,248` chunks have `session_id`; `955` `lab_guide` + `43` `sheet` chunks have multi-Lesson `session_ids`. Lost at `_as_passage()`. |
| `concept_ids` | `default_concept_ids` | Yes (`>=1`, 100%) | Yes (`$in`) | **Dropped** | **Missing** | No | Available on `Chunk`, not needed on learner citation card. |
| `difficulty` (`1..5`) | Computed in Stage 3 | Yes (`100%`) | Yes (`$lte`) | **Dropped** | **Missing** | No | Internal retrieval bound. |
| `pedagogical_rung` | Yes | Yes (`100%`) | Yes | **Dropped** | **Missing** | No | Values: `intuition` (`637`), `mechanics` (`4,876`), `exhibit` (`1,735`). |
| **Slide/Document `title`** | Yes (`segment.title`) | **DROPPED as field** (embedded as `Title: ...` line in `text_for_embedding`) | No (inside `chunk_json` `embed_prefix`) | Reconstructed via `_readable_title(chunk)` | Yes (`SourceRef.title`) | Yes | **Severely degraded:** `_readable_title()` ignores `Title:` in `text_for_embedding`; turns all `1,840` slides into `"The professor's slides, slide N"` and all `1,205` `lab_guide` + `43` `sheet` into `"The professor's notes"`. |
| **`locator`** | Yes | Yes (`100%`) | Yes | Yes (via `source`) | Yes (`SourceRef.locator`) | **Yes (VERBATIM!)** | **Coupled to YouTube & repo paths:** see table below. |
| **Clean text excerpt (`text`)** | Yes | Yes (`100%`) | Inside `chunk_json` | Yes (`Passage.text`, 420-char + `$thousands→$M`) | **Missing (dropped in `asking.py:111`)** | **No** | Clean on Class 1; noisy/OCR-corrupt on many Classes 2–7 slides and unpunctuated transcripts (see §2.4). |
| **Timestamp window (`MM:SS-MM:SS`)** | Built in `segment.py:90-97` | Inside `locator` string (`4,160/4,160` lectures) | Inside `locator` | Inside `source.locator` | Inside `source.locator` | Shown alongside raw `youtu.be` URL | Also stored in `passage_times.json` (`4,160/4,160` exact match), but no structured field on `Chunk` or `SourceRef`. |
| **Slide / Page number** | Built in `segment.py:49` | Inside `locator` string (`1,840/1,840` slides) | Inside `locator` | Regex-extracted into `title` (`passages.py:68`) | Inside `title` & `locator` | Shown twice (`title` + raw path `locator`) | `100%` of `1,840` slide chunks have `Slide N` or `Slides N-M` in `locator`. |

#### Exact `Chunk.locator` Formats Across All 7,248 Chunks

| `source_kind` | Chunk Count | Exact `locator` Format Produced by `segment.py` | Contains YouTube URL? | Leaks Internal File Path? |
| --- | ---: | --- | --- | --- |
| `lecture` | **4,160** | `Session 1: The Financial Statements - An Overview · ~00:00-00:34 · https://youtu.be/7rW7lpQZpqY?t=0` | **Yes — 4,160 / 4,160 (100%)** | No |
| `slide` | **1,840** | `prepared/text/01-Accounting-101/slides/session1.md · Slide 2` | No (`0 / 1,840`) | **Yes — 1,840 / 1,840 (100%)** |
| `lab_guide` (webcast) | **1,158** | `In Practice Webcast #7a:: Estimating the Cost of Capital ... · ~00:00-00:43 · https://youtu.be/ZN3WKTFCQPI?t=0` | **Yes — 1,158 / 1,158 (100%)** | No |
| `lab_guide` (PDF) | **47** | `prepared/text/04-Corporate-Finance-Online/slides/Disneyraw.md · Page 1` | No (`0 / 47`) | **Yes — 47 / 47 (100%)** |
| `sheet` | **43** | `real_statements.json · KO!income_statement` or `damodaran_2026.json · country_risk!United States` | No (`0 / 43`) | **Yes — 43 / 43 (100%)** |
| `post` | **0** | *(Unused in current corpus)* | — | — |
| **Total** | **7,248** | — | **5,318 / 7,248 (73.4%)** | **1,930 / 7,248 (26.6%)** |

> **Bonus check — YouTube strings inside `chunk.text`:** Only **3 / 7,248** chunks mention YouTube in `chunk.text` itself:
> 1. `chunk.t6_lec_34_market_timing_does_it_work.s14` & `.s15`: Damodaran discussing social-media market timers on YouTube/TikTok/Instagram (benign spoken prose).
> 2. `chunk.t7_slide_clcclassintro.p13` (`prepared/text/07-Corporate-Life-Cycle/slides/CLCclassintro.md · Slide 13`): contains a literal playlist URL `YouTube Playlist: <u>https://www.youtube.com/playlist?list=PLUkh9m2BorqlpbJBd26UEawPHk0k9y04</u>`.

---

### 2.3 Coverage Across All 7 Classes (Ratchet Baseline & Measured Cleanliness)

Measured directly from `preview_chunks()` + `acquire_corpus()` + `retrieval/pipeline/corpus_coverage_baseline.json`:

| Class | Ratchet Mode | Total Chunks | `lecture` | `slide` | `lab_guide` | `sheet` | Slide Pages (Empty %) | Transcripts (Unpunct. %) | Slide Chunks w/ PUA / `J`-Ligature / HTML / Fallback Title |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | --- | --- |
| **1. Accounting** | `strict` | **626** | 291 | 131 | 175 | 29 | 142 (`0` / **0.0%**) | 12 (`0` / **0.0%**) | PUA: **0**, `J`-lig: **0**, HTML: 17, fallback title: **0** |
| **2. Statistics** | `pending` | **523** | 381 | 142 | 0 | 0 | 189 (`45` / **23.8%**) | 14 (`13` / **92.9%**) | PUA: 0, `J`-lig: 1, HTML: 44, fallback title: 0 |
| **3. Foundations** | `pending` | **363** | 230 | 119 | 0 | 14 | 148 (`27` / **18.2%**) | 12 (`11` / **91.7%**) | PUA: 0, `J`-lig: 0, HTML: 41, fallback title: 0 (`1` ASR hit) |
| **4. Corp. Finance** | `pending` | **2,010** | 874 | 455 | 681 | 0 | 508 (`52` / **10.2%**) | 37 (`23` / **62.2%**) | **PUA: 252 (55.4%)**, `J`-lig: 12, HTML: 202, fallback title: 0 |
| **5. Valuation** | `pending` | **1,115** | 493 | 273 | 349 | 0 | 295 (`22` / **7.5%**) | 25 (`22` / **88.0%**) | **PUA: 187 (68.5%)**, `J`-lig: 0, HTML: 67, fallback title: 0 |
| **6. Inv. Phil.** | `pending` | **1,600** | 1,128 | 472 | 0 | 0 | 663 (`191` / **28.8%**) | 42 (`0` / **0.0%**) | PUA: 2, `J`-lig: 0, HTML: 101, **fallback title: 312 (66.1%)** |
| **7. Life Cycle** | `pending` | **1,011** | 763 | 248 | 0 | 0 | 452 (`204` / **45.1%**) | 21 (`21` / **100.0%**) | PUA: 0, `J`-lig: 0, HTML: 98, fallback title: 42 (16.9%) |
| **All 7 Classes** | — | **7,248** | **4,160** | **1,840** | **1,205** | **43** | **2,397 (`541` / 22.6%)** | **163 (`90` / 55.2%)** | **PUA: 441, `J`-lig: 13, HTML: 570, fallback title: 354** |

- **Sessions with zero slides (`2 / 163`):** `session.1_00_preview` and `session.4_00_class_overview` have `slide_path: null` in `content/curriculum/corpus_sources.json` and `0` slide chunks (`lecture` chunks only). Every other **Lesson** (`161 / 163`) has both `lecture` and `slide` chunks.
- **Sessions with zero transcripts (`0 / 163`):** All `163 / 163` **Lessons** have unique, non-empty transcripts (enforced by `verify_corpus_coverage` in `retrieval/pipeline/coverage.py:139-151`).

---

### 2.4 Deep Dive on Pilot Slice: Class 1 (12 Lessons) + Lesson `4_13` (WACC)

#### Class 1 — Accounting (12 Lessons): Strict-Clean Coverage

| Session ID | `lecture` | `slide` | `sheet` | `lab_guide` | Slide Pages (Empty) | Transcript Quality (`p/100w`, max run-on, ASR) | First → Last Extracted Slide Heading (`Title:`) |
| --- | ---: | ---: | ---: | ---: | --- | --- | --- |
| `1_00_preview` | 3 | **0** | 0 | 0 | *(no deck)* | `4.82`, 42w, `0` | *(lecture only)* |
| `1_01_financial_statements_overview` | 19 | 10 | 24 | 112 | 11p (`0` empty) | `5.07`, 70w, `0` | `The Accountant’s Role` → `The Bottom Line` |
| `1_02_income_statements` | 25 | 12 | 8 | 0 | 13p (`0` empty) | `6.56`, 39w, `0` | `Measuring Income: Accrual versus Cash Accounting` → `Pro-forma Accounting...` |
| `1_02a_income_statements_illustrations` | 28 | 12 | 8 | 87 | 13p (`0` empty) | `6.27`, 60w, `0` | `Income Statement: A Life Cycle Perspective` → `Bottom Line` |
| `1_03_balance_sheets` | 22 | 12 | 8 | 0 | 13p (`0` empty) | `5.51`, 50w, `0` | `The Balance Sheet: Dueling Views` → `More on shareholders’ equity` |
| `1_03a_balance_sheets_illustrations` | 28 | 14 | 9 | 59 | 15p (`0` empty) | `6.34`, 47w, `0` | `Balance Sheet: A Life Cycle Perspective` → `Bottom Line` |
| `1_04_cashflow_statements` | 22 | 10 | 8 | 0 | 11p (`0` empty) | `5.09`, 52w, `0` | `The End Game with Cash Flows` → `Potential Dividends (Free CF to Equity)` |
| `1_04a_cashflow_statements_illustrations` | 26 | 10 | 9 | 0 | 11p (`0` empty) | `5.02`, 61w, `0` | `Cash Flows: A Life Cycle Perspective` → `Bottom Line` |
| `1_05_accounting_inconsistencies` | 27 | 14 | 5 | 80 | 15p (`0` empty) | `5.26`, 58w, `0` | `The Accountant’s Role` → `The Bottom Line: Trust, but verify…` |
| `1_05a_accounting_inconsistencies_illustrations` | 34 | 11 | 7 | 124 | 12p (`0` empty) | `6.81`, 56w, `0` | `1. Tax Rates` → `Bottom Line` |
| `1_06_financial_ratios` | 30 | 14 | 1 | 28 | 15p (`0` empty) | `5.63`, 51w, `0` | `From Absolutes to Ratios` → `5. Measuring Liquidity/ Credit Risk` |
| `1_06a_financial_ratios_illustrations` | 27 | 12 | 21 | 31 | 13p (`0` empty) | `5.53`, 52w, `0` | `Financial Ratios: A Life Cycle Perspective` → `Final Thoughts` |

- **Class 1 strengths:** Every transcript is cleanly punctuated (`>=5.0` sentence marks / 100 words, max run-on `<=70` words, `0` ASR blocklist hits). Every slide deck (`11/11` decks, `131` chunks across `142` pages) has `0` empty pages, `0` PUA characters, `0` `ti→J` ligature corruptions, and clean single-line `# ` slide headings (`131/131`). All 8 Damodaran slide companies (`KO`, `NFLX`, `PTON`, `TM`, `TOT`, `HSBC`, `RDY`, `JWN`) + 5 adjustment exhibits (`Amgen R&D`, `Nordstrom leases`, `Peloton SBC`, `Netflix content obligations`, `Global tax comparison`) exist as `29` verified `sheet` chunks with multi-Lesson `session_ids` binding.
- **Class 1 minor cleanup needed if showing raw slide excerpts:** `17 / 131` slide chunks contain `<u>...</u>` tags or Markdown tables, and `34 / 131` contain PDF bullet glyphs (`¨`, `q`, `¤`) + multi-spaces. Easy to strip deterministically in a text-excerpt sanitizer.

#### Lesson `4_13` (`session.4_13_hurdle_rates_weights_and_wacc`) — WACC Pilot: Hidden OCR & Heading Defect

| Source Kind | Chunks | File / Source | Measured Quality |
| --- | ---: | --- | --- |
| `lecture` | **19** | `transcripts/05_corporate_finance_online/14_hurdle-rates-x.md` (`779s`) | **Clean:** `6.57` punct/100w, max run-on `55` words, `0` ASR hits. Clean prose suitable for excerpt display. |
| `slide` | **13** | `prepared/text/04-Corporate-Finance-Online/slides/session13.md` (`13p`, `0` empty) | **OCR-CORRUPT:** Word-per-line headings (`# Weights\n  for\n  Cost\n  of\n  Capital\n  CalculaJon`), ligature `ti → J` (`CalculaJon`, `OperaJng`, `ApplicaJon`, `EsJmaJng`), PUA bullets (`¨\uf0a8`, `6\uf036`, `¤\uf0a4`), soft hyphen (`bomom-\xad‐up`), HTML `<br>`, bang-spaces (`Cost!of!<br>equity`). |
| `lab_guide` | **79** | `transcripts/15_lab_guides/19_in-practice-cost-of-capital.md` (webcast) | **Raw unpunctuated ASR:** inline `[00:03]` timestamps + ASR errors (`"not libraries"`, `"death"` for debt, `"three Lankan rupees"`, `"eighteen spends"`). Excluded from routine Lesson prefetch (`passages.py:16`). |
| `sheet` | **0** | *(None bound to `4_13`)* | `damodaran_2026.json` binds to `3_11`, `4_05`, `4_06`, `4_07` — not `4_13`. |

**Why `4_13` slide titles broke in `segment.py`:** Because `prepared/text/04-Corporate-Finance-Online/slides/session13.md:45-51` puts one word per line after `# `, `segment.py:45-48` grabs only line 1 after `# `, producing `Title='Weights'` (Slides 1, 2, 3, 13), `Title='Disney:'` (Slide 4), `Title='OperaJng'` (Slide 5), `Title='6\uf036 ApplicaJon'` (Slide 6), `Title='6\uf036'` (Slide 10), `Title='Back'` (Slide 12). **Do not expose raw `4_13` slide `Title:` or raw `chunk.text` to Learners without backfilling `session13.md` first (or restricting raw slide excerpts to strict-clean decks).**

---

### 2.5 Summary of Gaps in Non-Video Grounded Citations

1. **YouTube URL coupling in `locator` & persisted Neon turns:** `5,318/7,248` chunks include `https://youtu.be/...` in `Chunk.locator`, which leaks directly into `SourcesSheet.tsx:260` AND already sits inside historical `classroom_turns.answer_json` rows in Neon Postgres.
2. **Internal repo paths exposed in `locator`:** `1,930/7,248` chunks expose `prepared/text/.../*.md`, `real_statements.json`, or `damodaran_2026.json` in `SourceRef.locator` → rendered verbatim to Learners in `SourcesSheet.tsx:260`.
3. **No text excerpt on `SourceRef`:** `Passage.text` (`classroom/passages.py:82`, 420-char shortened + `$thousands→$M`) is shown to the LLM and then **dropped** before saving `SavedTurn` (`classroom/asking.py:111`). A Learner opening `SourcesSheet` sees only a title and a raw locator string — **not what Prof. Damodaran actually said or showed**.
4. **No structured `slide_title` / `session_title` / `class_title` / `slide_number` on `Chunk` or `SourceRef`:** `classroom/passages.py:63-70` discards slide headings (`"The professor's slides, slide 5"`), drops session numbers on lectures, and collapses all `lab_guide` and `sheet` titles to `"The professor's notes"`.
5. **Verified `sheet` exhibits excluded from Lesson Tutor search:** `classroom/passages.py:16` hardcodes `SPOKEN_OR_SHOWN = ["lecture", "slide"]`, so the 8 verified Accounting companies + 5 adjustments exhibits (`real_statements.json`) and Damodaran's Jan 2026 dataset (`damodaran_2026.json`) are never retrieved or cited by the Lesson Tutor.
6. **Zero slide image/PDF assets served:** There is no static slide image route (only a stale comment in `web/src/proxy.ts:194`); citations are strictly text + metadata.
7. **Zero authored Step-level citations:** `LessonStep.sources` (`core/domain/steps.py:61`) is `[]` on `489/489` Steps, while `step.notes` holds informal prose provenance (`159` slide mentions, `44` minute/timestamp mentions, `27` filing/dataset mentions) that is stripped from web bundles (`scripts/lesson_files.py:47`).
8. **Classes 2–7 corpus cleanliness debt:** `541` empty slide pages (`24.0%`), `441` PUA-corrupted slide chunks (concentrated in Classes 4 & 5), `354` missing slide headings (Classes 6 & 7), and `90` unpunctuated transcripts (`59.6%`) mean raw `chunk.text` excerpts cannot safely be rendered verbatim across all 7 Classes until cleaned (Class 1 is ready today; `4_13` WACC lecture is ready today, `4_13` WACC slides need one-file OCR cleanup).

---

## Part 3 — Migration & Cutover Analysis (for Grilling Ticket #115)

### 3.1 Cutover Options: 163 Lesson JSON Files & `Step` Schema

| Dimension | Option A: Hard Deletion + One-Shot Strip Script (Recommended) | Option B: Two-Phase Deprecate & Ignore (`extra="ignore"` / keep optional fields) |
| --- | --- | --- |
| **Schema changes** | Delete `StepClip`, `LessonExtra`, `LessonStep.clip`, `StepLesson.more` from `core/domain/steps.py`; keep `ConfigDict(extra="forbid")` intact. | Keep `clip: StepClip \| None = None` & `more: list[LessonExtra] = []` (or relax `extra="forbid"`), stop rendering in UI, strip JSONs in a later PR. |
| **163 JSON files** | One deterministic Python migration script strips `steps[*].clip` and `more` across all 163 `content/lessons/*.json` files in one commit, then runs `scripts/publish_lessons.py` to regenerate all 163 `web/src/generated/lessons/*.json` + `docs/lessons.md`. | 163 `content/lessons/*.json` stay untouched initially; either `scripts/lesson_files.py:_web_copy()` strips `clip`/`more` from web output or dead bytes (`349.8 KB`) remain in web bundles. |
| **Zero-YouTube guarantee** | **Total & compile-time enforced:** impossible for any UI, script, or future author to reference `StepClip`, `LessonExtra`, or `video_id` (`mypy` + `tsc` + `extra="forbid"` guarantee zero regressions). | Partial: dead YouTube IDs and 635 `more` items linger in `content/lessons/*.json`, TS types, and `lesson_checks`, inviting drift or accidental re-use. |
| **DB / legacy compatibility** | **Zero risk:** Postgres `classroom_turns` never stores `StepLesson` or `clip`; `lessonMemory.ts` stores only `step`, `answers`, `positions` (no clip/more state). Git history preserves all stripped clips/extras permanently if ever referenced for authoring. | Same DB safety, zero extra protection. |
| **Pilot-first vs. global scope** | Works cleanly even with a Class 1 + `4_13` pilot: Zero-YouTube is a **global architectural rule** (`#111` Destination #1), and stripping all 163 JSON files deterministically takes <1 second with zero authoring effort. | Creates an awkward split where 150 Lessons carry unused clips/extras that no UI renders. |
| **Rollback cost** | Single `git revert` (all stripped data is deterministic JSON in git). | Trivial while phase 1 lasts, but pays double review/test churn across two PRs. |

**Recommendation for #115:** **Option A (Hard Deletion + One-Shot Strip Script)** for `StepClip`, `LessonExtra`, `LessonStep.clip`, `StepLesson.more`, `ClassroomTurn.clip`, `classroom/clips.py`, `content/lectures/passage_times.json`, and `web/src/components/player/Clip.tsx`. Because `classroom_turns` never persisted `clip` and `extra="forbid"` is a core repo invariant (`tests/test_domain.py:72`), a single clean atomic cutover avoids carrying dead YouTube types across v4 while saving `349.8 KB` of web lesson bundles + `307.3 KB` of backend bundle immediately.

---

### 3.2 Cutover Options: `SourceRef`, `locator`, and Pinecone Zero-Reembed Strategy

Because `IndexSync.fingerprint()` (`retrieval/pipeline/sync.py:72`) hashes `Chunk.text_for_embedding`, and `enrich.py:42` includes `Locator: {segment.locator}` inside `text_for_embedding`:

| Strategy | Pinecone Token Cost | Fixes Legacy Neon `classroom_turns`? | Fixes `SourcesSheet` YouTube & File-Path Leaks? | Trade-off |
| --- | --- | --- | --- | --- |
| **1. Display + `passages.py` Sanitization (No immediate `segment.py` change)** | **0 tokens** | **Yes** (if `SourcesSheet` + `as_turn` also sanitize legacy `SourceRef.locator` strings) | **Yes** — `classroom/passages.py:_as_passage()` emits clean non-video `title` + `locator` (and optional `excerpt`); `SourcesSheet.tsx` strips any legacy `youtu.be` / `prepared/text/` pattern on render. | Raw `Chunk.locator` in Pinecone / `05_local.idx` / `/dev/retrieval` still retains `youtu.be` until the next planned re-index. |
| **2. Clean `segment.py` `locator` while freezing `text_for_embedding` (relabel-only sync)** | **0 tokens** (`IndexSync` `relabel` path!) | **No** (still requires read/render sanitization for historical Neon rows) | **Yes** — updates `Chunk.locator` metadata in place via `IndexSync` `relabel` (`sync.py:92-95`) **only if** `text_for_embedding` stays identical. | Decouples `Chunk.locator` from `text_for_embedding` (minor complexity in `enrich.py`), still needs `SourcesSheet` sanitization for old DB rows. |
| **3. Clean `segment.py` `locator` AND rebuild `text_for_embedding` + full Pinecone re-embed** | **~1.5–2.0M tokens** (`--yes` required; risks monthly quota) | **No** (still requires read/render sanitization for historical Neon rows) | **Yes** | High quota cost for zero retrieval-quality benefit (`youtu.be` URLs add noise to embeddings, not value, so best batched with Classes 2–7 slide/transcript backfill rather than burned standalone). |

**Recommendation for #115:** Choose **Strategy 1 immediately** (zero embedding spend, instant clean citations for both new and historical Neon turns), optionally paired with **Strategy 2** (relabel-only Pinecone metadata update) when `Chunk` / `SourceRef` schemas evolve — deferring any full Pinecone re-embed (Strategy 3) until the Classes 2–7 corpus backfill runs.

---

### 3.3 Exact Component Deletion vs. Refactoring Map

| Surface | Action | Exact Scope |
| --- | --- | --- |
| `classroom/clips.py` | **Delete** | Remove file (`37` LOC); remove import/call in `classroom/asking.py:14,142`; remove `"clips"` from `tests/test_boundaries.py:270`. |
| `content/lectures/passage_times.json` | **Delete** | Remove `307.3 KB` lookup file (`4,160` entries). |
| `web/src/components/player/Clip.tsx` | **Delete** | Remove YouTube iframe + `ClipButton` + `ClipFrame` (`127` LOC). |
| `web/src/components/player/` (rest) | **Refactor (Keep!)** | Strip `clip`/`openClip`/`closeClip`/`forgetClip`/`onClip`/`AlsoInThisLecture`/`data-clip` from `LessonPlayer.tsx`, `WrapUp.tsx`, `Thread.tsx`, `Room.tsx`, `useRoomPage.ts`, `player.css`. Keep the entire **Lesson** player engine intact. |
| `web/src/components/landing/` | **Refactor** | Remove `clip`, `ClipButton`, `ClipFrame`, `playing` state from `TryStep.tsx`; drop `clip={...}` in `HeroStoryShowcase.tsx:479`; drop `clip: null` in `heroStoryData.ts:196,296,407`. Keep `ProductManifesto.tsx`'s `"YouTube + Notes"` comparison column. |
| `web/src/components/labs/` | **Refactor** | Remove `ClipFrame` & `onClip` plumbing from `PracticePage.tsx` and `Deciding.tsx`. |
| `web/src/components/lesson/` & `studio/` | **Refactor** | Remove `own`/`onClip` from `TutorMessage.tsx`; replace `Video` icon (`SourcesSheet.tsx:33`) with non-video icon (`BookOpen`/`Quote`/`Presentation`); sanitize `locator` and optionally display clean excerpt in `SourcesSheet.tsx` & `VisualPane.tsx`. |
| `web/src/copy/` | **Refactor** | Delete `PLAYER.clip`, `clipBack`, `clipElsewhere`, `more`, `moreNote` in `player.ts`; remove `"Video clips"` section and YouTube subprocessor row in `legal.ts:60-63,78`. |
| `core/domain/steps.py` & `classroom/models.py` | **Refactor** | Remove `StepClip`, `LessonExtra`, `LessonStep.clip`, `StepLesson.more`, `ClassroomTurn.clip`; update `scripts/generate_ts_types.py:467` and regenerate `web/src/generated/*.ts`. |
| `core/lesson_checks/` | **Refactor** | Remove `_check_clip`, `_check_extras`, `has_clip` param, `STEP_CLIP_SECONDS`, `EXTRA_CLIP_SECONDS`, `EXTRA_WORDS`, `lesson.more` overlap check in `lesson.py`; remove `LECTURES_FILE`/`Lecture`/`CourseFacts.lectures` in `facts.py` (if no longer needed); update `scripts/publish_labs.py:45`. |
| `retrieval/local/profiles.py` | **Refactor + Eval** | Remove `*(extra.title for extra in lesson.more)` on line 38; rebuild `05_local.idx` and verify `uv run python -m retrieval.cli eval` still clears the `>=90%` / `87%` local bar (`SPEC.md §9`). |
| `classroom/context.py` | **Refactor** | Remove lines 212–213 (`"There is a short clip..."`); optionally clean the 48 `step.notes` lines referencing `"Clip:"` or `"see the extra(s)"`. |
| `scripts/lesson_files.py` | **Refactor** | Remove `extras` / `Also:` line from `_list_entry()` (lines 82–83) and header note (line 23). |
| `scripts/check_guardrails.py` | **Enhance (Optional)** | Add Guardrail 10 forbidding `youtube-nocookie.com`, `youtube.com/embed`, `youtube.com/watch`, and `youtu.be` in learner-facing `web/src/`. |

---

### 3.4 Complete Test, Eval & Spec Update Checklist

| Suite | File | Required Update |
| --- | --- | --- |
| **Pytest — Boundaries** | `tests/test_boundaries.py:270` | Remove `"clips"` from `tutor` module tuple. |
| **Pytest — Lessons** | `tests/test_lessons.py:81,107-108` | Remove `LATE_CLIP`, `"clip past the end"`, `"unknown video"`; add test verifying `clip`/`more` are rejected (`extra="forbid"`). |
| **Pytest — Helpers** | `tests/_lesson_helpers.py:42,47` + `docs/writing-lessons.md:127` | Remove `"clip"` from `docs/writing-lessons.md` JSON example; remove `extra` & `"more"` from `a_lesson()`. |
| **Pytest — Classroom** | `tests/test_classroom_ask.py:18,42,381-402` | Remove `passage_times` / `turn["clip"]` tests; replace with non-video `SourceRef` grounding test (verifying zero `youtu.be` URLs and clean title/locator/excerpt). |
| **Pytest — Helpers** | `tests/_classroom_helpers.py:153` | Update fake lecture `locator` fixture (and keep a separate legacy-URL sanitization unit test). |
| **Pytest — Retrieval** | `tests/test_retrieval.py:195` | Update only if `segment.py:98` changes; keep passing if Strategy 1 is chosen. |
| **Pytest — Local Eval** | `uv run python -m retrieval.cli eval` | Re-run after removing `lesson.more` titles from `retrieval/local/profiles.py:38` (`2.93%` unique stems). |
| **Vitest — Player** | `web/src/components/player/LessonPlayer.test.tsx:191,200-202,322` | Remove `clip` from mock `ClassroomTurn`s and clip-playback assertion; add assertion verifying zero `youtube` iframes/links and non-video `SourcesSheet` citation. |
| **Vitest — Player** | `web/src/components/player/LessonPlayer.asking.test.tsx:23` | Remove `clip: null` from mock `ClassroomTurn`. |
| **Vitest — WrapUp** | `web/src/components/player/WrapUp.test.tsx:26-36,86-99,132` | Remove `onClip` prop and `"Also in this lecture"` accordion test. |
| **Vitest — VisualPane** | `web/src/components/lesson/VisualPane.test.tsx:3,7,35-40,204-251` | Remove `describe("ClipButton and ClipFrame")`; add test asserting `SourcesSheet` never renders `youtu.be` or `prepared/text/` paths. |
| **Vitest — SourcesSheet** | `web/src/components/studio/SourcesSheet.test.tsx:39` | Remove `clip: null` from `makeTurn()`; test legacy `youtu.be` locator sanitization and non-video icon. |
| **Vitest — Labs** | `web/src/components/labs/PracticePage.test.tsx:120,166` | Remove `clip: null` from mock `ClassroomTurn`s. |
| **Vitest — Landing** | `web/src/app/(public-home)/page.test.tsx:202,226-239` | Remove clip-toggle assertions in Chapter 4 (`TryStep`); keep `"YouTube + Notes"` comparison assertion if `ProductManifesto` stays. |
| **Playwright E2E** | `web/e2e/lesson-on-a-phone.spec.ts:23-46` | Replace clip-from-WrapUp test with zero-YouTube assertion (WrapUp shows no `PLAYER.more` region, zero `youtube` requests/iframes anywhere on Step or WrapUp). |
| **Playwright E2E** | `web/e2e/public-pages.spec.ts:51` | Keep zero-outbound-request assertion; update comment wording if desired. |
| **Tutor Exam** | `eval/tutor_exam/` | No breakage on clip removal (`0` clip deps). New v4 exam rule opportunity: fail any Tutor reply that outputs a YouTube URL or tells the Learner to `"watch the clip"` / `"click play"`. |
| **Specs & Docs** | `SPEC.md`, `docs/writing-lessons.md`, `docs/release.md`, `docs/lessons.md`, `CHANGE-RECIPES.md`, `PROGRESS.md`, `*/ARCHITECTURE.md` | Remove all clip & `"Also in this lecture"` rules/mentions and document grounded non-video citations. |

---

### 3.5 Sharpest Open Decisions & Trade-Offs for `#115`

1. **What replaces professor authority inside a Step (before asking the Tutor)?**
   - Today `LessonStep.sources` is `[]` on `489/489` Steps, while `step.notes` holds informal source provenance (`159` slide mentions, `44` timestamps, `27` filings) hidden from Learners.
   - *Decision:* Keep Steps ultra-minimal (zero source chrome on the Step itself; professor authority appears only when the **Tutor** cites Damodaran via `SourcesSheet` / quiet inline label), **OR** populate `LessonStep.sources` on the pilot slice (Class 1 + `4_13`) so `VisualPane`'s `Sources (N)` pill is available on demand without cluttering the prose.
2. **What should `SourcesSheet` display for a grounded Tutor citation?**
   - Today `SourcesSheet` renders only `source_kind` pill + `title` + raw `locator` (no excerpt!).
   - Adding a clean `excerpt: str | None = None` field to `SourceRef` (populated from `Passage.text`, `<= 420` chars, already computed in `classroom/passages.py:82`!) gives Learners verifiable grounded quotes from Prof. Damodaran's lectures/slides — **but** requires gating or sanitizing raw slide/transcript text on Classes 2–7 (and backfilling `4_13`'s `session13.md` PDF-OCR artifacts) so garbled ligatures (`CalculaJon`, `6\uf036`) never reach the UI.
   - Note: Adding an optional `excerpt: str | None = None` (default `None`) to `SourceRef` is **100% backward-compatible** with existing `classroom_turns.answer_json` rows in Neon Postgres (`extra="forbid"` permits missing optional fields with defaults!).
3. **Should human-readable lecture timestamps (`~04:15`) survive in citations, or be dropped entirely?**
   - Keeping `Lecture · Session 13: Financing Weights & Cost of Capital` (without `~07:11-08:21` or `youtu.be`) avoids making Learners look for a video player that no longer exists, while slide numbers (`Slide 7 · Current Cost of Capital: Disney`) and filing exhibits (`Coca-Cola FY2019 10-K · Income Statement`) remain concrete non-video locators.
4. **Should Lesson Tutor search widen from `["lecture", "slide"]` to include verified `sheet` exhibits?**
   - `classroom/passages.py:16` currently restricts Lesson search to `["lecture", "slide"]`, excluding all `43` verified `sheet` chunks (the 8 Damodaran Class 1 slide companies + 5 adjustments exhibits + Jan 2026 dataset). Letting the Tutor cite `sheet` exhibits (with clean titles extracted from `Title:` instead of `"The professor's notes"`) unlocks exact primary-filing grounding for Class 1 and WACC without touching Pinecone.
5. **What happens to the 635 `"Also in this lecture"` (`more`) items?**
   - Dropping `more` removes `349.8 KB` of generated bundle and simplifies WrapUp, `core/lesson_checks`, and `docs/lessons.md`, with only two minor side effects: `retrieval/local/profiles.py:38` loses `2.93%` of unique lesson-profile stems (must verify against `retrieval.cli eval`), and `38` `step.notes` strings should have stale `"(see the extras)"` pointers cleaned so the Tutor never alludes to a removed UI section. All underlying concepts remain searchable by the Tutor in the `7,248`-chunk RAG corpus.
