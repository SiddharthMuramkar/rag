# `web/`: the website

Every page people see, their sign-in, and the only way through to the backend. It's built with Next.js 16, React 19, TypeScript and Tailwind CSS 4.

## How a page reaches someone

1. **`web/src/proxy.ts` looks at the address first.** `/learn`, `/progress`, `/test`, `/value` and `/history` need someone signed in, and send everyone else to `/login`, which brings them back afterwards. A page in `/dev` needs a maintainer. `web/src/app/dev/closed.test.tsx` proves it for every page in that folder, new ones included.
2. **Lessons are already built.** A lesson's words, pictures and questions are part of the page, so opening one never waits for our backend. The home page and the lesson list work the same way.
3. **The browser asks our own server for everything else,** under `/api/bff/`. `web/src/app/api/bff/[...path]/route.ts` passes it on to the backend. It never passes on cookies or a browser's word for who someone is. It adds the learner's id itself, and signs it. A streamed reply goes through as it arrives. If the backend can't be reached, the answer is a plain sentence.

Sign-in is WorkOS (`web/src/lib/auth/`). On your own computer, `RAGBOT_OFFLINE=1` skips it, and `RAGBOT_OFFLINE_MOCK_USER=1` signs in a pretend learner so the signed-in pages can be tried. Neither works on Vercel. When sign-in isn't set up at all, the public pages still work, protected pages say so, and `/dev` doesn't exist.

## Pages

**For everyone.** They share `SiteHeader` and `SiteFooter` in `web/src/components/landing/`.

| Address | Where it comes from |
| --- | --- |
| `/` | `web/src/app/(public-home)/page.tsx`, `LandingPage.tsx`, `hero/HeroStoryShowcase.tsx` (`TryStep.tsx`), `ProductManifesto.tsx`, `GoldenLoopStrip.tsx`, `ClosingCtaBand.tsx`. A visitor tries step 1 of real lessons inside the hero showcase, then sees what a lesson holds, the seven courses by the question each answers, where the material comes from, and how to begin. |
| `/curriculum` | `web/src/app/curriculum/page.tsx`, `CurriculumExplorer.tsx`: all seven courses and 163 lessons in order, filterable by course or keyword, each opening to its three step titles |
| `/how-it-works` | `web/src/app/how-it-works/page.tsx`, `ClinicPaymentDemo.tsx`: an interactive walkthrough following the neighbourhood clinic from one unpaid invoice to valuing the business |
| `/login` | `web/src/app/login/page.tsx`, `web/src/components/auth/`. `/sign-in`, `/sign-up`, `/auth/callback` and `/api/auth/google` do the work behind it. |
| `/privacy`, `/terms` | `LegalPage.tsx`, words in `web/src/copy/legal.ts`. Every sentence is a promise about what the code does, so change the two together. `web/src/copy/landing.test.ts` fails when the browser keeps something the privacy page doesn't name. |
| no such page, or one that broke | `web/src/app/not-found.tsx`, `error.tsx` and `global-error.tsx`, words in `web/src/copy/lost.ts`. `error.tsx` offers another try, then the lessons if the page breaks again straight away. `global-error.tsx` stands in when the root layout itself broke, so it brings its own styles. |
| `/robots.txt`, `/sitemap.xml`, `/opengraph-image` | Files of the same name in `web/src/app/`. Shared-link images are drawn directly in `web/src/app/(public-home)/opengraph-image.tsx` and `web/src/app/curriculum/opengraph-image.tsx` using `next/og` and `web/src/app/fonts/inter-tight-latin-680.ttf`. |

**For someone signed in.** `/learn`, `/progress`, `/history`, `/value`, `/value/full` share `LearnerHeader` (`web/src/components/chrome/`): the name, Lessons, Progress and the account menu. `/value` is linked from the bottom of the lesson list, `/value/full` from `/value`, and `/history` from `/progress` for someone who has results there. A lesson and a short test have a header of their own, with the same account menu.

| Address | Where it comes from | What it does |
| --- | --- | --- |
| `/learn` (`?course=<course>`) | `web/src/components/lessons/`, `web/src/components/studio/` | The lesson list (`LessonsPage.tsx` -> `CourseJourneyView.tsx`, `CourseJourneyList.tsx`, `UnlockAllToggle.tsx`). Carry on with one tap, find a lesson by any word in its titles, or open one of the seven courses. What this device remembers shows first, and the page stays usable when the backend is slow or down. |
| `/learn/[sessionId]` (`?step=1..3`) | `web/src/components/player/`, `web/src/components/lesson/`, `web/src/components/studio/` | A lesson. See below. |
| `/learn/lab/[labId]`, `/learn/lab/[labId]/[company]` | `web/src/components/labs/` | A practice lab. The first page says what they'll find out and suggests a company. The second has three steps that work like a lesson's, and then a decision. Both are built beforehand (`web/src/generated/labs/`). `GET /api/bff/api/labs/{id}` brings back what was decided, `PUT .../decision` saves it, and `POST .../ask` reaches the tutor. |
| `/value` (`?step=2..4`, `?own=1..4`) | `web/src/components/value/` | Value a business in four steps, with a clinic that is filled in or a business of their own. Each step has one question, one picture and the numbers behind it. The step is in the address, so Back goes back a step. Their own numbers never leave the browser. |
| `/value/full` | `web/src/components/workbook/` | The advanced version: the professor's ten-year spreadsheet with every setting, next to real companies in the same industry. Kept in the browser too, and saved as a spreadsheet file. |
| `/test/[assessmentId]` | `web/src/components/shorttest/` | The short test of a lesson: one question per screen, then every question explained, each with a link back to its step |
| `/progress` | `web/src/components/progress/` | `ProgressPage.tsx` -> `ProgressDashboard.tsx` (`ClassProgress.tsx`, `WhatYouKnow.tsx`, `DecisionBriefTimeline.tsx`, `RefreshList.tsx`). What the learner can do now, in words, newest first. Beside it, what they decided in the practice labs and a few lessons worth another look. No scores, percentages or dates. |
| `/history` | `web/src/components/progress/HistoryPage.tsx` | "From the earlier course": what someone did before the course was rewritten, read-only. Only linked for someone who has something there (`earlier.ts`). |
| `/dev/lesson`, `/dev/pictures`, `/dev/retrieval`, `/dev/traces` | `web/src/components/dev/` | For maintainers: a lesson before it's published, every picture, search with its scores, and every call to a model. `RAGBOT_MAINTAINER_IDS` says who may see them. Everyone else gets a 404, from `proxy.ts` and again from `web/src/app/dev/layout.tsx`. |

**Old addresses** lead to the page that took over (`web/next.config.ts`).

| Address | Leads to | Why |
| --- | --- | --- |
| `/lessons` | `/curriculum` | Not permanent |
| `/widgets` | `/how-it-works` | Replaced by the interactive walkthrough |
| `/map` and everything under it | `/progress` | The progress page says what someone can do |
| `/learn/beta` | `/value` | Its first address |
| `/learn/<course>`, such as `/learn/accounting` | `/learn?course=<course>` | The list opens at that course |

`/api/health` answers `ok` when the website and the backend can reach each other.

## A lesson page

```
LessonPlayer.tsx      the page: header with the three steps, picture on one side, words on the other
├─ Room.tsx           two-pane desktop split (ResizableSplitPane + VisualPane in lesson/) and phone stack
├─ RoomHeader.tsx     single-row glass header: back, course/lesson breadcrumb (lazy SyllabusDrawer), step bars + lazy StepPopover, account/theme menu
├─ SceneView          (scene/) the picture, the line under it, and its one or two controls
│  or Clip.tsx        the professor, at the moment he explains this idea
├─ Words.tsx          the explanation, with finance words you can tap for their meaning
├─ Question.tsx       three choices, each with its own reply. A wrong pick leaves the rest open.
├─ Thread.tsx         what they asked the tutor about this step, and what it said
├─ AskBar.tsx         ask, get it simpler, or carry on. Carrying on is never blocked.
├─ WrapUp.tsx         what they can now do, the short test, the next lesson, and one question from earlier
├─ useOtherStep.ts    a step of another lesson, for that question or for a picture the tutor brings in
├─ NotOpenYet.tsx     for a link to a lesson that comes later
└─ useClassroom.ts    everything the page remembers, and its only talk with the backend
```

`useClassroom.ts` keeps the step, the answers and the picture's positions on the device, and saves them to `/api/bff/api/classroom/{lesson}` in the background. Nothing on the page waits for that. Only a question to the tutor needs the backend, and if that fails, the lesson's own simpler explanation appears instead.

The page has to open fast on a phone, so it may need at most 200 KB of JavaScript before it works, React and Next included (`web/e2e/lesson.spec.ts` checks). Two habits keep it there. Links come from `lib/links.ts`, which knows no lessons. And whatever is only needed after a tap (the course list, other lessons, the word list) is fetched then, with `import()`.

## Folders in `web/src/components/`

| Folder | What's in it |
| --- | --- |
| `player/` | The lesson page, as above |
| `lesson/` | Desktop split and overlays shared by lessons: `ResizableSplitPane.tsx`, `VisualPane.tsx`, `StepPopover.tsx`, `ConceptSheet.tsx`, `TutorMessage.tsx` |
| `studio/` | Course journey list and lazy drawers/sheets: `CourseJourneyView.tsx`, `CourseJourneyList.tsx`, `UnlockAllToggle.tsx`, `SyllabusDrawer.tsx`, `SourcesSheet.tsx`, `StudioHeader.tsx` |
| `scene/` | Every lesson picture. `SceneView.tsx` (title, drawing, the line underneath, the thing to try, and how tall it is on a phone), `Controls.tsx`, `icons.tsx`, `scene.css` (colors, light and dark). The 16 kinds are in `views/`, with their styles in `views.css`. They share `kit.tsx` (labels, pills, gliding numbers), `measure.ts` (how much room words take), `place.ts` (where a label hides nothing) and `domain.ts` (scales that hold still while a control moves). |
| `lessons/` | The lesson list data and fallback rows. `useProgress.ts` shows what the device remembers, then the backend's answer. `LessonLink.tsx` fetches a lesson early and says "Opening…" from the tap until it's on screen. |
| `shorttest/` | The short test. `useShortTest.ts` has all its state and saving, `kept.ts` the answers kept on the device until they're saved, `start.ts` opens a test, and `afterwards.ts` says where a result leads. |
| `progress/` | The progress page: `ProgressPage.tsx`, `ProgressDashboard.tsx`, `ClassProgress.tsx`, `WhatYouKnow.tsx`, `DecisionBriefTimeline.tsx`, `RefreshList.tsx`, `abilities.ts` (which goals to show and which lessons are worth another look), `HistoryPage.tsx` and `earlier.ts` (what came before the rewrite) |
| `landing/` | The public pages (`LandingPage.tsx`, `hero/HeroStoryShowcase.tsx`, `CurriculumExplorer.tsx`, `ClinicPaymentDemo.tsx`, `LegalPage.tsx`) and their shared header and footer (`SiteHeader.tsx`, `SiteFooter.tsx`) |
| `labs/` | The practice labs: `ChooseCompany.tsx`, `PracticePage.tsx`, `Deciding.tsx` (the last page), `usePractice.ts` (what the device keeps, saving the decision, the talk with the tutor). Everything else on the page comes from `player/` and `scene/`. |
| `value/` | Value a business yourself (`/value`): `ValuePage.tsx`, `questions.ts` (what each step asks and where the answer goes), `Numbers.tsx`, `pictures.ts` (the four pictures, as lesson scenes), `sums.ts` and `SumsTable.tsx` (every step of the sums), `useBusiness.ts`, `usePlace.ts`. `asking.ts`, `Ask.tsx`, `Lines.tsx` and `NumberIn.tsx` ask any list of questions about any set of numbers, and `/value/full` uses them too. |
| `workbook/` | The full version (`/value/full`): `WorkbookPage.tsx`, `settings.ts` (every setting as data), `pictures.ts`, `Compared.tsx`, `TwoAtOnce.tsx`, `Folded.tsx`, `saved.ts` (the spreadsheet file), `useCompany.ts` |
| `auth/` | The sign-in card, the account menu (`AuthNavControl.tsx`), and who is signed in (`AuthProvider.tsx`) |
| `chrome/` | `LearnerHeader.tsx`, `AccountMenu.tsx`, `AppHeader.tsx`, and the "Open every lesson" preference (`useUnlockAllPreference.ts`) |
| `look/` | `look.css`: layered base styles and `--pl-*` aliases mapped onto the Liquid Glass tokens in `web/src/app/globals.css` |
| `theme/`, `brand/` | Light and dark, and the logo |
| `dev/` | The pages for maintainers |

## Files in `web/src/lib/`

| File | What it does |
| --- | --- |
| `links.ts` | The address of every page, and nothing else, so anything can use it |
| `lessons.ts`, `words.ts` | Load a lesson when it's needed, and find the words in it that can be tapped |
| `scene/` | Works out what a picture shows, exactly as `core/scene/` does in Python. `parity.test.ts` compares the two. |
| `progress.ts`, `keptProgress.ts`, `lessonMemory.ts` | What a learner has done and where they go next, and the same kept on the device. Signing out clears it. |
| `finishLesson.ts`, `findLessons.ts` | Tell the backend a lesson is finished. Search the lesson titles. |
| `curriculum/courseCatalog.ts` | The seven courses and all their lessons, for the pages that list them |
| `curriculum/practiceLabs.ts` | Which practice labs are open, the lesson each follows and the companies in them, read from `web/src/generated/labs/index.json` |
| `practiceMemory.ts` | How far someone is in each practice on this device, and a decision the backend hasn't got yet |
| `finance/` | The sums behind `/value` and `/value/full`: `guidedValuation.ts` (the four steps), `fcffValuator.ts` (the ten-year model, which matches the professor's spreadsheet to several decimals), `startingCompanies.ts`, `damodaranData.ts` (his January 2026 figures). They hold numbers only. The words are in `web/src/copy/`. `parity.test.ts` compares the sums that Python does too. |
| `bff.ts` | Calls the backend. Every failure comes back as a sentence a learner can read. |
| `patience.ts` | Times out slow or stalled requests to the backend so a dropped phone network never hangs forever. |
| `signIn.ts` | Tracks whether the backend still knows the learner, so a single sign-in notice appears under the header once. |
| `spokenText.ts` | Strips bold markers from lesson text before handing it to a screen reader. |
| `translated.ts` | Keeps pages working when a browser translator rewrites text nodes behind React's back. |
| `useDraft.ts` | Keeps what someone is typing to the tutor in `sessionStorage` across reloads and sign-in trips. |
| `useOffline.ts` | Catches link taps while offline and shows an inline notice instead of the browser's error page. |
| `useUnhurried.ts` | Ignores an accidental double tap right after a press or a step change. |
| `cn.ts`, `glassAdapters.ts` | Tailwind class merging (outside the lesson initial bundle) and view-model adapters for the Liquid Glass surfaces. |
| `auth/` | WorkOS settings, sessions, and which address someone may return to |

## Written by scripts, never by hand

Everything in `web/src/generated/`. A check fails when it doesn't match its source.

| File | From | Made by |
| --- | --- | --- |
| `lessons/`, `lesson-outline.json`, `lesson-words.json` | `content/lessons/`, `content/lesson_words.json`, without the tutor's notes or the short test | `scripts/publish_lessons.py` |
| `labs/` | The practice labs, ready to show | `scripts/publish_labs.py` |
| `domain.ts`, `api.ts`, `classroom.ts`, `lesson-steps.ts`, `courseOutline.ts` | The backend's own data classes, and the course list | `scripts/generate_ts_types.py` |

Types only. Nothing in them runs in the browser.

## Words

Every word the app itself says lives in `web/src/copy/`, so it can be read and checked in one place: `landing.ts` (home, every lesson, sign-in), `legal.ts` (privacy and terms), `courses.ts` (the question each course answers), `lessons.ts` (`/learn`), `player.ts` (a lesson), `labs.ts`, `shortTest.ts`, `progress.ts`, `history.ts`, `value.ts`, `workbook.ts` (`/value/full`), `lost.ts` (no such page, or one that broke), and `web/src/copy/glass/` (copy for the Liquid Glass surfaces). `strings.ts` has what every page shares.

- Learners read "lesson", "step", "picture", "short test" and "course". `bannedJargon.json` lists the words they must never see, some only in our own text and some anywhere. `web/src/copy/jargon.test.ts` and the browser tests check it, and `agent/plain_language.py` keeps the same list out of the tutor's replies.
- Text that comes from a lesson sits inside `data-course-content`, so the checks know the professor's words from ours.

## The short test stands alone

A short test shows what somebody knows on their own. So nothing on the page may help or hurry them, and nothing may give an answer away.

- `tests/test_boundaries.py` reads every file under `web/src/app/test/` and `web/src/components/shorttest/`, and fails on lesson or tutor parts, on search, and on clocks. `isolation.test.ts` beside them does the same for imports.
- The server sends no replies, and nothing that says which answer is right, until the test is handed in. `web/e2e/test-and-results.spec.ts` checks everything the browser receives.
- An answer is kept on the device the moment it's tapped, sent at once, and sent again until the server has it. A test isn't handed in before every answer has arrived.

## Browser tests

`web/e2e/` clicks through the built site in Chromium. `web/playwright.config.ts` starts a backend, a signed-out website and a signed-in one, all on this computer with every key left blank. It never builds the site itself.

```bash
uv run python -m retrieval.cli ingest   # search, for the tutor
pnpm --dir web build                    # the site
pnpm --dir web test:e2e                 # add a file, or -- --grep "<title>", to run less
```

- Take `test` and `expect` from `fixtures.ts`, never from Playwright itself. Then every page is also checked for errors in the console and failed requests.
- `golden-learner-journey` is the whole way of a new learner. `lesson`, `test-and-results`, `lessons-and-progress`, `practice-and-progress` and `public-pages` cover one part each, and so do `value`, `practice-labs`, `when-things-go-wrong` and `dev-retrieval-playground`. `a11y-keyboard`, `a11y-lesson`, `responsive-and-layout` and `zero-jargon-and-quiet-chrome` look at every page in one way.
- `support/` has what tests do on a page (`lessonFlow.ts`, `testFlow.ts`) and puts a learner back to the start (`learnerDb.ts`). Tests read the expected words from the lesson files, because lessons get edited.
- `./scripts/verify.sh` runs them last. `SKIP_E2E=1` leaves them out.

## The picture test

`pnpm --dir web test:pictures` looks at every picture of every lesson and practice the way a learner could see it, and says in plain sentences where words touch, are cut off, have a line through them or are too faint to read. It starts the built site itself. Add names, such as `4_18 7_`, to look at some of them, or `--quick` for fewer screens and positions (about 5 minutes instead of 15 on a computer with two cores).

`web/pictures/plan.mjs` says what it looks at and which faults we accept, each with the reason. The measuring is in `web/pictures/in-page/`, and `web/e2e/pictures.spec.ts` spoils pictures on purpose to prove that it sees the main kinds of fault. It takes too long for `verify.sh`, so GitHub runs the quick one when a pull request changes a lesson, a practice lab or the way pictures are drawn (`.github/workflows/pictures.yml`).

## Which file to edit

| To change | Edit |
| --- | --- |
| A lesson's words, picture or questions | `content/lessons/<name>.json`, then run `uv run python scripts/publish_lessons.py` (see `docs/writing-lessons.md`) |
| The lesson page | `web/src/components/player/`, `web/src/components/lesson/`, `web/src/components/studio/`, and `web/src/copy/player.ts` |
| How a kind of picture is drawn | `web/src/components/scene/views/`. Words are measured with `measure.ts` before anything is drawn and placed with `place.ts`; sizes are always true to scale. Then run the picture test, and look at `/dev/pictures` on a phone and a laptop, in light and in dark |
| The lesson list | `web/src/components/lessons/`, `web/src/components/studio/`, and `web/src/copy/lessons.ts` |
| The short test | `web/src/components/shorttest/` and `web/src/copy/shortTest.ts` |
| The progress page | `web/src/components/progress/` and `web/src/copy/progress.ts` |
| What someone did in the earlier course | `web/src/components/progress/HistoryPage.tsx`, `web/src/copy/history.ts` |
| The practice labs | The pages: `web/src/components/labs/` and `web/src/copy/labs.ts`. Their words, pictures and figures: `labs/ARCHITECTURE.md` |
| Valuing a business, in four steps or in full | `web/src/components/value/`, `web/src/components/workbook/`, `web/src/copy/value.ts`, `web/src/copy/workbook.ts`, and `web/src/lib/finance/` for the sums |
| What privacy and terms say | `web/src/copy/legal.ts`, together with the code it describes |
| The home page and other public pages | `web/src/components/landing/` and `web/src/copy/landing.ts` |
| Where an old address leads, or a build setting | `web/next.config.ts` |
| Which pages need someone signed in | `web/src/proxy.ts` |
| What is passed on to the backend | `web/src/app/api/bff/[...path]/route.ts` |
| Colors, type, light and dark | `web/src/app/globals.css` (Liquid Glass tokens and primitives), `web/src/app/rex-fusion.css` (public landing surface styles), and `web/src/components/look/look.css` (layered learner aliases) |

## Rules that must stay true

- **Never export `runtime` or `dynamic` from a page or route.** `cacheComponents` is on in `web/next.config.ts`, and Next.js 16 refuses both.
- **Never edit `web/src/generated/`.** Change the source and run the script.
- **A person's identity comes from our server, never from their browser.**
- **No link to `/dev` from a page a learner sees.** `scripts/check_guardrails.py` checks it.
- **No streaks, badges, points or clocks anywhere.**
- **Respect people who asked for less motion or less see-through glass** (`prefers-reduced-motion`, `prefers-reduced-transparency`).
- **No new packages for charts or shared state.** `scripts/check_guardrails.py` lists what may be used.
