# `web/`: the website

Every page people see, their sign-in, and the only way through to the backend. It's built with Next.js 16, React 19, TypeScript and Tailwind CSS 4.

## How a page reaches someone

1. **`web/src/proxy.ts` looks at the address first.** `/learn`, `/notebook`, `/progress` (which redirects to `/notebook?tab=review`), `/test`, `/value` and `/history` need someone signed in, and send everyone else to `/login`, which brings them back afterwards. A page in `/dev` needs a maintainer. `web/src/app/dev/closed.test.tsx` proves it for every page in that folder, new ones included.
2. **Lessons are already built.** A lesson's words, Widgets, Formula Cards and questions are part of the page, so opening one never waits for our backend. The home page and the lesson list work the same way.
3. **The browser asks our own server for everything else,** under `/api/bff/`. `web/src/app/api/bff/[...path]/route.ts` forwards `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, and SSE streams to the backend. It never passes on cookies or a browser's word for who someone is; it adds and signs the learner's id itself.

Sign-in is WorkOS (`web/src/lib/auth/`). On your own computer, `RAGBOT_OFFLINE=1` skips it, and `RAGBOT_OFFLINE_MOCK_USER=1` signs in a pretend learner so signed-in pages can be tried. Neither works on Vercel.

## Pages

**For everyone.** They share `SiteHeader` and `SiteFooter` in `web/src/components/landing/`.

| Address | Where it comes from |
| --- | --- |
| `/` | `web/src/app/(public-home)/page.tsx`, `LandingPage.tsx`, `hero/HeroStoryShowcase.tsx` (`TryStep.tsx`), `ProductManifesto.tsx`, `GoldenLoopStrip.tsx`, `ClosingCtaBand.tsx`. A visitor tries step 1 of real lessons inside the hero showcase, then sees what a lesson holds, the seven courses by the question each answers, where the material comes from, and how to begin. |
| `/curriculum` | `web/src/app/curriculum/page.tsx`, `CurriculumExplorer.tsx`: all seven courses and 163 lessons in order, filterable by course or keyword, each opening to its three step titles |
| `/how-it-works` | `web/src/app/how-it-works/page.tsx`, `ClinicPaymentDemo.tsx`: an interactive walkthrough following the neighbourhood clinic from one unpaid invoice to valuing the business |
| `/login` | `web/src/app/login/page.tsx`, `web/src/components/auth/`. `/sign-in`, `/sign-up`, `/auth/callback` and `/api/auth/google` do the work behind it. |
| `/privacy`, `/terms` | `LegalPage.tsx`, words in `web/src/copy/legal.ts`. Every sentence is a promise about what the code does, so change the two together. `web/src/copy/landing.test.ts` fails when the browser keeps something the privacy page doesn't name. |
| no such page, or one that broke | `web/src/app/not-found.tsx`, `error.tsx` and `global-error.tsx`, words in `web/src/copy/lost.ts`. `global-error.tsx` brings its own styles if the root layout breaks. |
| `/robots.txt`, `/sitemap.xml`, `/opengraph-image` | Files of the same name in `web/src/app/`. Shared-link images use `next/og` and `web/src/app/fonts/inter-tight-latin-680.ttf`. |

**For someone signed in.** `/learn`, `/notebook`, `/history`, `/value`, `/value/full` share `LearnerHeader` (`web/src/components/chrome/`): the logo, strictly **3 top-nav items** (**Lessons**, **Notebook**, **Value**), and the Account menu (which holds `/history` when applicable). A lesson and a short test have their own compact header with the same account menu.

| Address | Where it comes from | What it does |
| --- | --- | --- |
| `/learn` (`?course=<course>`) | `web/src/components/lessons/`, `web/src/components/studio/` | The lesson list (`LessonsPage.tsx` → `CourseJourneyView.tsx`, `CourseJourneyList.tsx`, `UnlockAllToggle.tsx`). Carry on with one tap, find a lesson by any title, or open one of the seven courses. |
| `/learn/[sessionId]` (`?step=1..3`) | `web/src/components/player/`, `web/src/components/lesson/`, `web/src/components/studio/` | A clip-free v4 lesson room with Lesson Widget, Breakdown switcher, earned `FormulaCard`, progressive Save, and grounded `SourcesSheet`. See below. |
| `/notebook` (`?tab=widgets\|formulas\|review&open=<id>&section=done`) | `web/src/app/notebook/page.tsx`, `web/src/components/notebook/`, `web/src/components/vault/`, `web/src/components/progress/` | Single-column `max-w-[760px]` learner hub with 3 quiet tabs shown one at a time: **Saved Widgets** (list + focused single-Widget detail), **Formula Vault** (4-stage tap-only recall + discrimination), and **Worth Another Look** (inline active recall + collapsible **What you can do now** and **Your practice calls**). Zero KPI grids or progress bars. |
| `/learn/lab/[labId]`, `/learn/lab/[labId]/[company]` | `web/src/components/labs/` | A practice lab on one of eight real companies (`web/src/generated/labs/`). `GET /api/bff/api/labs/{id}`, `PUT …/decision`, and `POST …/ask` (Breakdowns disabled in Labs; grounded sources open in `SourcesSheet`). |
| `/value` (`?step=2..4`, `?own=1..4`) | `web/src/components/value/` | Value a business in four plain steps with the clinic or a business of their own. Numbers never leave the browser. |
| `/value/full` | `web/src/components/workbook/` | Advanced ten-year spreadsheet model beside industry benchmarks, kept in the browser and exportable as a spreadsheet. |
| `/test/[assessmentId]` | `web/src/components/shorttest/` | The short test of a lesson: one question per screen, zero AI, then every question explained with links back to its step. |
| `/history` | `web/src/components/progress/HistoryPage.tsx`, `web/src/app/history/HistoryView.tsx` | "From the earlier course": read-only archive reachable via the Account menu (links back to `/notebook?tab=review`). |
| `/dev/lesson`, `/dev/pictures`, `/dev/retrieval`, `/dev/traces` | `web/src/components/dev/` | Maintainer tools: lesson preview, every Widget, retrieval playground, and `/dev/traces` (including isolated Breakdown telemetry & SLA gates). Gated by `RAGBOT_MAINTAINER_IDS`. |

**Old addresses** redirect via `web/next.config.ts` (before `proxy.ts`):

| Address | Leads to | Status |
| --- | --- | --- |
| `/progress` and `/progress/:path*` | `/notebook?tab=review` | `308` permanent |
| `/map` and `/map/:path*` | `/notebook` | `308` permanent (single hop) |
| `/widgets` | `/how-it-works` | `308` permanent |
| `/learn/beta` | `/value` | `308` permanent |
| `/lessons` | `/curriculum` | `307` temporary |
| `/learn/<course>` | `/learn?course=<course>` | `307` temporary |

`/api/health` answers `ok` when the website and backend reach each other.

## A lesson page

```
LessonPlayer.tsx      the page: header with three steps, Widget stage on left, words on right
├─ Room.tsx           two-pane desktop split (ResizableSplitPane + VisualPane), phone stack, data-breakdown Step 4 reveal, lazy SourcesSheet at .pl-room root
├─ RoomHeader.tsx     single-row glass header: back, breadcrumb (lazy SyllabusDrawer), step bars (lazy StepPopover), account/theme menu
├─ VisualStageBar.tsx (lesson/) Lesson Widget | Breakdown switcher, history stepper, progressive Save & Sources (zero chrome when no breakdowns)
├─ SceneErrorBoundary (scene/) isolates unexpected client render errors cleanly
│  └─ SceneView       (scene/) the Lesson Widget or Tutor Breakdown, takeaway, optional task, and control(s)
├─ Words.tsx          the explanation, with finance words & earned abbreviations tappable for 1-line glosses
├─ FormulaCard.tsx    optional earned 2-line formula card (<= 110px, live sync pill muting to "Lesson widget:" on Breakdowns)
├─ Question.tsx       three choices, each with its own teaching reply. Wrong picks leave the rest open.
├─ Thread.tsx         tutor conversation, quiet inline source links, and "Open breakdown" jump pills
├─ AskBar.tsx         ask, Simpler, Break this down, Example (>= 640px), and Continue (never blocked)
├─ WrapUp.tsx         what they can now do, short test, next lesson, and OneFromEarlier.tsx
├─ useSaveWidget.ts   canonical local dedupe + SaveWidgetRequest + WCAG 2.2.1 persistent inline confirmation bar (zero timer)
├─ useOtherStep.ts    a step of another lesson, for warm-up or a cross-lesson Widget
├─ NotOpenYet.tsx     for a link to a lesson that comes later
└─ useClassroom.ts    local memory + background BFF sync + active Breakdown context forwarding
```

`useClassroom.ts` keeps the step, answers, and Widget positions on the device and syncs to `/api/bff/api/classroom/{lesson}` in the background. Nothing waits for that.

**Initial bundle budget (`MOST_SCRIPT_KB = 200` in `web/e2e/lesson.spec.ts`):** Every module statically imported on `/learn/[sessionId]` (`RoomHeader.tsx`, `SceneView.tsx`, `VisualPane.tsx`, `VisualStageBar.tsx`, `SceneErrorBoundary.tsx`, `FormulaCard.tsx`, `useSaveWidget.ts`, `AskBar.tsx`, `Thread.tsx`) avoids `lucide-react` and `@/lib/cn` (`tailwind-merge`). `SourcesSheet.tsx`, `SyllabusDrawer.tsx`, `StepPopover.tsx`, and all `scene/views/*.tsx` stay dynamically imported.

## Folders in `web/src/components/`

| Folder | What's in it |
| --- | --- |
| `player/` | Lesson Room core: `LessonPlayer.tsx`, `Room.tsx`, `RoomHeader.tsx`, `FormulaCard.tsx`, `Words.tsx`, `Question.tsx`, `Thread.tsx`, `AskBar.tsx`, `WrapUp.tsx`, `OneFromEarlier.tsx`, `GuestPicture.tsx`, `NotOpenYet.tsx`, `useClassroom.ts`, `useAsking.ts`, `useRoomPage.ts`, `useSaveWidget.ts`, `useOtherStep.ts`, `player.css` |
| `lesson/` | Split stage and overlays: `ResizableSplitPane.tsx`, `VisualPane.tsx`, `VisualStageBar.tsx`, `StepPopover.tsx`, `ConceptSheet.tsx`, `TutorMessage.tsx` |
| `notebook/` | Single-column `/notebook` hub: `NotebookPage.tsx`, `NotebookTabs.tsx`, `SavedWidgetsTab.tsx`, `SavedWidgetRow.tsx`, `SavedWidgetDetail.tsx` (1 live `<SceneView bare={true} />` + `sessionStorage` draft persistence across 401), `FormulaVaultTab.tsx`, `WorthAnotherLookTab.tsx` |
| `vault/` | Formula Vault zero-typing recall UI: `FormulaVaultView.tsx`, `FormulaRecallCard.tsx` (Cloze, keyboard+tap Faded Parsons, single-flaw Trap, Stage 4 Transfer micro-widget, Discrimination) |
| `studio/` | Course journey list and lazy drawers/sheets: `CourseJourneyView.tsx`, `CourseJourneyList.tsx`, `UnlockAllToggle.tsx`, `SyllabusDrawer.tsx`, `SourcesSheet.tsx` (`<aside role="dialog" aria-modal="true">`, `< 640px` bottom sheet with `overscroll-contain`), `StudioHeader.tsx` |
| `scene/` | Widget renderer (`SceneView.tsx`, `SceneErrorBoundary.tsx`, `Controls.tsx`, `icons.tsx`), calm CVD-staggered editorial tokens in `scene.css` (OKLab-only `color-mix`), 16 views in `views/` with full WCAG 1.4.1 non-color cues (`views.css`, `kit.tsx`, `measure.ts`, `place.ts`, `domain.ts`), and live-CSS `palette.contrast.test.ts` (432 WCAG + 90 CVD checks) |
| `lessons/` | Lesson list data, `useProgress.ts`, `LessonLink.tsx`, `CarryOn.tsx` |
| `shorttest/` | Isolated zero-AI short test: `useShortTest.ts`, `kept.ts`, `start.ts`, `afterwards.ts` |
| `progress/` | Shared Worth Another Look and history sub-components: `RefreshList.tsx` (single-column inline recall), `WhatYouKnow.tsx`, `DecisionBriefTimeline.tsx`, `abilities.ts`, `progressModel.ts`, `useProgressData.ts`, `HistoryPage.tsx`, `earlier.ts` |
| `landing/` | Public pages (`LandingPage.tsx`, `hero/HeroStoryShowcase.tsx`, `CurriculumExplorer.tsx`, `ClinicPaymentDemo.tsx`, `LegalPage.tsx`) and `SiteHeader.tsx` / `SiteFooter.tsx` |
| `labs/` | Practice labs: `ChooseCompany.tsx`, `PracticePage.tsx`, `Deciding.tsx`, `usePractice.ts` |
| `value/`, `workbook/` | Guided valuation (`/value`) and full ten-year spreadsheet (`/value/full`) |
| `auth/`, `chrome/` | WorkOS sign-in, `LearnerHeader.tsx` (strictly 3 top-nav items), `AccountMenu.tsx`, `useUnlockAllPreference.ts` |
| `look/`, `theme/`, `brand/`, `dev/` | Layered tokens (`look.css`), pre-paint `color-scheme` theme sync (`themeScript.ts`, `theme.ts`), logo, and maintainer tools |

## Files in `web/src/lib/`

| File | What it does |
| --- | --- |
| `links.ts` | Address builders for every route (including `/notebook`) with no lesson data imports |
| `citations.ts` | Zero-runtime-dep client citation normalizer (`sanitizeClientText`, `normalizeSourceRefs`, `collectCitedSources`) shared by `VisualPane`, `Thread`, and `SourcesSheet` |
| `lessons.ts`, `words.ts` | Dynamic lesson loading and tappable word/abbreviation matching |
| `scene/` | TypeScript Widget formula engine mirroring `core/scene/` (`MAX_PARSE_DEPTH = 32`, `MAX_EACH_TOTAL_OPS = 8000`, signed `yr`, 15-rule `parity.test.ts`) |
| `finance/` | Pure valuation and Class 1 math (`basics.ts` mirroring `core/finance/basics.py`, `guidedValuation.ts`, `fcffValuator.ts`, `startingCompanies.ts`, `damodaranData.ts`, `parity.test.ts`) |
| `bff.ts` | BFF client (`bffGet`, `bffPost`, `bffPut`, `bffPatch`, `bffDelete` with `retryOnLost = false` on DELETE) |
| `progress.ts`, `keptProgress.ts`, `lessonMemory.ts`, `practiceMemory.ts` | Local learner memory and sync (cleared on sign-out) |
| `finishLesson.ts`, `findLessons.ts`, `curriculum/` | Lesson finish, title search, course catalog, practice labs metadata |
| `patience.ts`, `signIn.ts`, `spokenText.ts`, `translated.ts`, `useDraft.ts`, `useOffline.ts`, `useUnhurried.ts`, `cn.ts`, `glassAdapters.ts`, `auth/` | Resilience, screen-reader cleanup, browser-translation safety, draft persistence, and WorkOS helpers |

## Written by scripts, never by hand

Everything in `web/src/generated/`. A check fails when it doesn't match its source.

| File | From | Made by |
| --- | --- | --- |
| `lessons/`, `lesson-outline.json`, `lesson-words.json` | `content/lessons/`, `content/lesson_words.json` (strips `notes`, `test`, and keeps recall decks server-only) | `scripts/publish_lessons.py` |
| `labs/` | Practice lab definitions and Core-8 figures | `scripts/publish_labs.py` |
| `domain.ts`, `api.ts`, `classroom.ts`, `lesson-steps.ts`, `labs.ts`, `saved-widgets.ts`, `courseOutline.ts` | Backend Pydantic models (with nested `$defs` and zero empty interfaces) and course outline | `scripts/generate_ts_types.py` |

## Words

Every word the app itself says lives in `web/src/copy/`: `landing.ts`, `legal.ts`, `courses.ts`, `lessons.ts`, `player.ts`, `notebook.ts`, `labs.ts`, `shortTest.ts`, `progress.ts`, `history.ts`, `value.ts`, `workbook.ts`, `lost.ts`, and `web/src/copy/glass/`.

- Canonical learner vocabulary uses **widget**, **lesson**, **step**, **breakdown**, **formula vault**, **notebook**, **short test**, and **course**. `bannedJargon.json` bans internal terms (`scene`, `a2ui`, `sub-widget`, raw `formula.*`/`fra.*`/`sw.*` IDs, etc.), enforced by `web/src/copy/jargon.test.ts`, `agent/plain_language.py`, and E2E tests.
- Guardrail 10 (`scripts/check_guardrails.py`) enforces zero YouTube/embed URLs or clip symbols across `web/src/`.
- Text authored inside a lesson sits inside `data-course-content`.

## The short test stands alone

`tests/test_boundaries.py` and `isolation.test.ts` verify `web/src/app/test/` and `web/src/components/shorttest/` never touch lesson room, tutor, labs, search, or clocks. Answers stay stripped of keys until submission (`web/e2e/test-and-results.spec.ts`).

## Browser tests and picture sweep

- **Playwright E2E (`web/e2e/`):** Runs offline against the built site (`pnpm --dir web test:e2e`), covering `golden-learner-journey`, `lesson` (incl. `MOST_SCRIPT_KB = 200`), `breakdown`, `notebook` (308 redirects, Saved Widgets CRUD/copy, WACC 4-stage recall, unified Worth Another Look), `test-and-results`, `practice-labs`, `value`, `when-things-go-wrong`, `responsive-and-layout` (`320px`/`390px`/`1280px`), `a11y-*`, and `zero-jargon-and-quiet-chrome`. Always import `test`/`expect` from `web/e2e/fixtures.ts`.
- **Picture sweep (`pnpm --dir web test:pictures`):** Wired into `./scripts/verify.sh` Stage 3b. Sweeps all 489 Lesson Widgets across Light and Dark on phone and desktop, verifying text contrast (`window.look.faint`), graphical contrast (`window.look.graphics(at) >= 3.0`), overlap, and truncation (`web/pictures/in-page/colors.mjs`, `web/pictures/gallery.mjs`).

## Which file to edit

| To change | Edit |
| --- | --- |
| A lesson's words, Widget, earned formula, or questions | `content/lessons/<name>.json`, then run `uv run python scripts/publish_lessons.py` |
| The lesson room | `web/src/components/player/`, `web/src/components/lesson/`, `web/src/components/studio/`, `web/src/copy/player.ts` |
| The Notebook hub or Formula Vault UI | `web/src/components/notebook/`, `web/src/components/vault/`, `web/src/components/progress/RefreshList.tsx`, `web/src/copy/notebook.ts` |
| How a Widget view is drawn or styled | `web/src/components/scene/views/`, `web/src/components/scene/scene.css`, `web/src/components/scene/palette.contrast.test.ts`, then `pnpm --dir web test:pictures` |
| The lesson list | `web/src/components/lessons/`, `web/src/components/studio/`, `web/src/copy/lessons.ts` |
| The short test | `web/src/components/shorttest/`, `web/src/copy/shortTest.ts` |
| Legacy course history | `web/src/components/progress/HistoryPage.tsx`, `web/src/app/history/HistoryView.tsx`, `web/src/copy/history.ts` |
| Practice labs | `web/src/components/labs/`, `web/src/copy/labs.ts`, and `labs/ARCHITECTURE.md` |
| Valuation tools | `web/src/components/value/`, `web/src/components/workbook/`, `web/src/lib/finance/` |
| Redirects or build config | `web/next.config.ts` |
| Route protection | `web/src/proxy.ts` |
| BFF forwarding | `web/src/app/api/bff/[...path]/route.ts`, `web/src/lib/bff.ts` |
| Colors, dark mode, pre-paint `color-scheme` | `web/src/app/globals.css`, `web/src/components/scene/scene.css`, `web/src/components/theme/themeScript.ts`, `web/src/components/theme/theme.ts` |

## Rules that must stay true

- **Never export `runtime` or `dynamic` from a page or route.** `cacheComponents: true` is set in `web/next.config.ts`, and Next.js 16 refuses both.
- **Never edit `web/src/generated/`.** Change the source and run the script.
- **Zero YouTube/clip code or URLs** anywhere in `web/src/` (Guardrail 10).
- **Keep `/learn/[sessionId]` under `200 KB` compressed JS** (zero `lucide-react` / `@/lib/cn` in Lesson Room static modules).
- **A person's identity comes from our server, never from their browser.**
- **No link to `/dev` from a learner page.** `scripts/check_guardrails.py` checks it.
- **No streaks, badges, points, leaderboards, or timers anywhere** (WCAG 2.2.1 persistent confirmation bars).
- **Respect `prefers-reduced-motion`, `prefers-reduced-transparency`, `prefers-contrast`, and `forced-colors`.**
- **No new packages for charts, state, or `@a2ui/*`.** `scripts/check_guardrails.py` enforces the allowlist.
