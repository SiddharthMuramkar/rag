# `web/` — Next.js 16 App Router Frontend & WorkOS BFF (§0.3, §13.2)

`web/` is the learner- and maintainer-facing Next.js 16 (React 19, TypeScript, Tailwind CSS 4) frontend for Diversified. It owns WorkOS authentication, a signed Backend-for-Frontend (BFF) proxy to FastAPI, all App Router pages, generated TypeScript/Zod contracts, deterministic client-side finance preview math, and the interactive widget host.

## What Goes In
- **Browser HTTP requests** for pages and API routes, gated first by `web/src/proxy.ts` using WorkOS AuthKit session cookies (`@workos-inc/authkit-nextjs`) configured in `web/src/lib/auth/config.ts` and `web/src/lib/auth/session.ts`:
  - **Live WorkOS mode**: validates the session cookie (resolving Vercel preview callback URIs for `ragbot-*.vercel.app` hosts via `resolvePreviewRedirectUri`). Unauthenticated calls to `/api/bff/*` or `/api/rag/api/course/history` return `401`; unauthenticated visits to `/learn*`, `/progress*`, `/test*`, or `/history` redirect to `/login?returnTo=...` (sanitized by `sanitizeReturnTo` to block open redirects and auth loops). Maintainer routes (`/dev*`) require `session.user.id` in `RAGBOT_MAINTAINER_IDS`, returning `404` otherwise. If WorkOS env vars are missing, APIs return `503`, `/dev*` returns `404`, and protected pages redirect to `/login?error=auth_unconfigured`.
  - **Local offline mode**: `RAGBOT_OFFLINE=1` (hard-blocked when `VERCEL_ENV` is `production` or `preview`) bypasses WorkOS so local development and automated tests run without external auth. Adding `RAGBOT_OFFLINE_MOCK_USER=1` exposes `/api/auth/offline-mock` for signed-in UI testing. The `diversified_offline_mock` cookie tracks the mock sign-in. `1` means signed in. `0`, set by Sign out, means signed out: protected pages then redirect to `/login`, and visiting `/login` signs the mock learner back in.
- **Signed BFF proxy calls** (`web/src/app/api/bff/[...path]/route.ts`):
  - Maps `/api/bff/<path>?<query>` to `${RAGBOT_API_URL || http://127.0.0.1:8000}/<path>?<query>` for `GET`, `POST`, `PUT`, `PATCH`, and `DELETE`, rejecting `.` or `..` path traversal (`400`).
  - Browser `Cookie` and `Authorization` headers never leave Next.js; only `content-type`, `accept`, and `last-event-id` are forwarded.
  - Learner identity is always set server-side by the BFF: `x-learner-id` is set to the authenticated WorkOS `user.id` and signed via `x-learner-sig` (hex HMAC-SHA256 using `RAGBOT_BFF_HMAC_SECRET`; returns `503` if unset in live mode). Offline mode sends an unsigned `x-learner-id`: the offline mock learner's own id (`offline-mock-learner`) while it is signed in, otherwise the backend's anonymous `offline-learner` (`resolveOfflineLearnerId` in `src/lib/auth/config.ts`). The two ids must differ, because the backend refuses `offline-learner` where sign-in is required, such as History.
  - Relays `text/event-stream` unbuffered (`x-accel-buffering: no`, `cache-control: no-cache, no-transform`), caches `image/png` (`public, max-age=86400`), marks JSON/other responses `private, no-store`, and returns `502` with a plain error message if FastAPI is unreachable.
- **Typed & Zod-validated backend JSON** (`web/src/generated/`):
  - Generated directly from Python Pydantic v2 models by `scripts/generate_ts_types.py` (drift-checked in `tests/test_boundaries.py`):
    - `web/src/generated/domain.ts` — domain models (`MasteryLevel`, `Item`, `WidgetMount`, `WidgetEvent`, `TutorTurn`, etc.).
    - `web/src/generated/api.ts` — FastAPI request/response payloads consumed directly by feature components calling `/api/bff/api/...`.
    - `web/src/generated/widgets.ts` — per-widget props/event types plus runtime Zod validators (`WIDGET_PROPS_SCHEMAS`, `validateWidgetProps`, `isRegisteredWidgetName`) executed on every mount by `web/src/components/widgets/WidgetRenderer.tsx`.
    - `web/src/generated/widgetRegistry.ts` — client component lookup map (`WIDGET_COMPONENTS`) pointing into `web/widgets/`.
    - `web/src/generated/courseOutline.ts` — course class/lesson outline and totals (`COURSE_OUTLINE`, `COURSE_TOTALS`) generated from `core.loader.load_curriculum`.
  - Legacy history responses are also parsed with a local Zod schema in `web/src/app/history/HistoryView.tsx`.

## What Comes Out: Route Map
Every page renders exactly one `web/src/components/chrome/AppHeader.tsx`:
- `public` variant: logo and "Sign in", or the account menu when someone is signed in.
- `app` variant: Lessons and Progress tabs plus the account menu.
- `web/src/components/chrome/AccountMenu.tsx` holds Appearance, History, "Unlock all lessons" (`useUnlockAllPreference.ts` sends `PUT /api/bff/api/curriculum/preferences`) and Sign out. It never shows the learner's name or email.

The root layout `web/src/app/layout.tsx` loads fonts, KaTeX CSS, `web/src/app/globals.css`, `web/src/app/rex-fusion.css`, the pre-paint theme script `web/src/components/theme/themeScript.ts` and `web/src/components/auth/AuthProvider.tsx`.

| Route | Who | Files | What it does |
| --- | --- | --- | --- |
| `/` | public | `web/src/app/page.tsx`, `web/src/components/landing/` (`LandingPage.tsx`, `Hero.tsx` + `hero/HeroShowcase.tsx`, `WhoFor.tsx`, `CourseSection.tsx`, `Comparison.tsx`, `HowItWorks.tsx`, `Outcomes.tsx`, `WhyFinance.tsx`, `Faq.tsx`, `ClosingCta.tsx`, `SiteFooter.tsx`) | Public landing page. The proxy sends signed-in visitors (`GET`/`HEAD`) to `/learn` with a 307. Calls to action go to `/login?returnTo=%2Flearn`. |
| `/login`, `/sign-in`, `/sign-up`, `/auth/callback` | public | `web/src/app/login/page.tsx`, `web/src/components/auth/SignInCard.tsx`, `web/src/components/auth/LoginCardActions.tsx`, `web/src/app/sign-in/route.ts`, `web/src/app/sign-up/route.ts`, `web/src/app/auth/callback/route.ts`, `web/src/app/api/auth/google/route.ts` | WorkOS sign-in (Google OAuth through `/api/auth/google`). Sign out is the Server Action in `web/src/app/auth/actions.ts`. |
| `/privacy`, `/terms` | public | `web/src/app/privacy/page.tsx`, `web/src/app/terms/page.tsx`, `web/src/components/landing/LegalPage.tsx` | Legal pages. |
| `/learn` | signed in | `web/src/app/learn/page.tsx`, `web/src/components/lessons/` (`LessonsHome.tsx`, `ResumeCard.tsx`, `ClassSection.tsx`, `LessonRow.tsx`, `LessonsSkeleton.tsx`, `lessonsModel.ts`) | Lessons home. Loads `GET /api/bff/api/curriculum` and shows one resume card ("Continue where you left off" / "Start your first lesson" / "You've finished every lesson"). Below it, seven class disclosures list lessons as Done, Up next or Locked. Locked rows give the reason in plain words. |
| `/learn/[sessionId]?beat=` | signed in | `web/src/app/learn/[sessionId]/page.tsx`, `web/src/components/lesson/` (see the two-pane lesson component map below) | One lesson: the conversation on the left and the picture on the right. `?beat=` jumps to a step (used by "Review this step" links). A locked lesson (403 `session_locked`) shows `LockedLesson`. |
| `/test/[assessmentId]` | signed in | `web/src/app/test/[assessmentId]/page.tsx`, `web/src/components/assessment/` (`AssessmentSurface.tsx`, `TestInProgress.tsx`, `QuestionCard.tsx`, `QuestionNav.tsx`, `AssessmentItemInput.tsx`, `answers/`, `AssessmentResultView.tsx`, `reviewLinks.ts`, `useAssessmentAttempt.ts`) | Untimed short test. Answer keys are stripped while it is in progress. It calls `GET /api/bff/api/assessment/{id}` and `POST .../save`, `.../discard`, `.../submit`, and then `GET .../result`, which says passed or "Not yet". Every review link goes to `/learn/{sessionId}?beat={beatId}`. See the isolation rule below. |
| `/progress` | signed in | `web/src/app/progress/page.tsx`, `web/src/components/progress/` (`ProgressDashboard.tsx`, `ClassProgress.tsx`, `RefreshList.tsx`, `WhatYouKnow.tsx`, `useProgressData.ts`, `progressModel.ts`) | Read only. Loads `GET /api/bff/api/curriculum` and `GET /api/bff/api/mastery` and shows one bar per class, "Worth a quick refresh" and "What you know". No dates, scores or IDs. |
| `/history` | signed in | `web/src/app/history/page.tsx`, `web/src/app/history/HistoryView.tsx`, `web/src/app/history/HistoryLists.tsx` | Lesson and test history from earlier versions (`GET /api/bff/api/course/history`, parsed with a local Zod schema). Reached from the account menu. |
| `/map` | retired | `web/src/proxy.ts`, `web/src/app/map/page.tsx` | 308 to `/progress` (the proxy redirects first; the page calls `permanentRedirect` as a backstop). |
| `/dev/widgets`, `/dev/retrieval`, `/dev/items`, `/dev/traces` | maintainers | `web/src/app/dev/`, `web/src/components/dev/` (`WidgetsGallery.tsx`, `RetrievalPlayground.tsx`, `ItemPoolReviewer.tsx`, `SessionTraceViewer.tsx`) | Inspection tools: the widget gallery with the `widget_events` log, the retrieval playground with `retrieval_calls`, item pool review and generation, and session traces with `model_calls`. Live mode requires `RAGBOT_MAINTAINER_IDS`; otherwise these pages return 404. No learner page links here; `scripts/check_guardrails.py` enforces that. |
| `/api/bff/*` | signed in | `web/src/app/api/bff/[...path]/route.ts` | Signed BFF proxy to FastAPI (see above). |
| `/api/health` | any | `web/src/app/api/health/route.ts` | Probes `${RAGBOT_API_URL}/health` with a 20 s timeout (`cache: "no-store"`). Returns `200 {"status":"ok"}` or `503 {"status":"unavailable"}`. |
| `/api/auth/magic-auth/send`, `/verify` | public | `web/src/app/api/auth/magic-auth/send/route.ts`, `web/src/app/api/auth/magic-auth/verify/route.ts` | WorkOS Magic Auth endpoints. No learner page calls them at the moment. |

Bookmarks from v1 (`web/next.config.ts`, temporary redirects):
- `/curriculum` and `/learn/<old course slug>` go to `/learn`.
- `/how-it-works` goes to `/#how-it-works`.
- A rewrite sends `/api/rag/api/course/history` to `/api/bff/api/course/history`.

## Two-Pane Lesson Component Map (`/learn/[sessionId]`)
`web/src/app/learn/[sessionId]/page.tsx` reads the route params and renders `LessonShell`. Every file below lives in `web/src/components/lesson/`.

```
LessonShell.tsx          AppHeader (variant "lesson": back to /learn, lesson title, StepPopover pill)
├─ useLessonSession.ts    state + BFF calls: POST /api/lesson/{id}/start, /turn, /complete; widget saves;
│                         "Take the test" -> POST /api/assessment/create -> /test/{id}
├─ LockedLesson.tsx       403 session_locked: "This lesson opens after you finish …" + "Go to that lesson"
├─ ResizableSplitPane.tsx draggable split (lg+, ratio in localStorage "diversified-split-ratio", 25–75);
│                         below lg the panes stack and the footer stays pinned
│  ├─ ChatPane.tsx        left: lesson summary, conversation, check, errors, end-of-lesson card
│  │  ├─ TutorMessage.tsx learner's words + tutor paragraphs; term chips open ConceptSheet
│  │  ├─ CheckCard.tsx    "Check your understanding" (answers go back as answer_check)
│  │  └─ ReadinessCard.tsx "Take the test" / "Finish lesson", then "Next lesson: …"
│  └─ VisualPane.tsx      right: the picture(s) via WidgetRenderer, saved positions restored by hydrateMount.ts
├─ LessonActions.tsx      footer: "I don't get this", "Continue", and Composer.tsx (Enter sends, Shift+Enter newline)
├─ StepPopover.tsx        "Step n of m" pill and the list of steps (visited steps can be revisited)
└─ ConceptSheet.tsx       side sheet with a plain definition (GET /api/curriculum/concepts/{id}), focus trapped
```

Helpers in the same folder:
- `lessonOutline.ts`: lookups in course order over `web/src/generated/courseOutline.ts`.
- `lessonErrors.ts`: turns BFF errors into plain copy.
- `lessonFixtures.ts`: fixtures for the tests.

## Learner Copy Module (`web/src/copy/`)
All learner-visible strings live in `web/src/copy/`. Components import them and never inline sentences.

Page copy, one file per area:
- `landing.ts`: landing, sign-in, privacy and terms.
- `lessons.ts`: `/learn`.
- `lesson.ts`: the two-pane lesson.
- `assessment.ts`: the short test and its result.
- `progress.ts`: `/progress` and `/history`.

Shared files:
- `strings.ts` holds the chrome copy every page shares.
- `labels.ts` holds the plain labels for mastery levels, lesson status and test outcomes, typed against the generated backend enums.

Plain words only:
- Learners read "lesson" (not session), "step" (not beat), "picture" (not widget), "short test" (not assessment) and "class".
- Course-written text (class and lesson titles, lesson paragraphs) never lives here. It comes from the API or `web/src/generated/courseOutline.ts`, and it renders inside `[data-course-content]`.

How the jargon list is enforced:
- `bannedJargon.json` is the single banned-word list. It has two tiers:
  - `system`: never shown anywhere, course text included.
  - `chrome`: never shown in app copy.
- `jargon.ts` (`findJargon`, `CHROME_TIERS`, `COURSE_CONTENT_TIERS`) compiles the list for Vitest, Playwright and Node.
- `web/src/test/assertNoJargon.ts` is the DOM guard used by component tests.
- `agent/plain_language.py` copies the `system` tier for the tutor's output guard, and `tests/test_plain_copy.py` keeps the two in step.
- `scripts/check_guardrails.py` fails on a learner-visible "Studio" (string literals and JSX text) anywhere in `web/src` outside the dev pages, tests and generated files.

## Strict `/test/[assessmentId]` Isolation Rule (§4.2)
Tests measure independent mastery without tutor hints, concept lookup, retrieval access, or countdown timers:
- **Automated UI boundary gate**: `test_assessment_ui_surface_is_strictly_isolated` in `tests/test_boundaries.py` scans every non-test `.ts`/`.tsx` file under `web/src/app/test/` and `web/src/components/assessment/`. It fails if any file references:
  - the lesson UI: `components/lesson/`, `LessonShell`, `useLessonSession`, `ChatPane`, `TutorMessage`, `Composer`, `VisualPane`, `ResizableSplitPane`, `StepPopover`, `ConceptSheet`;
  - lesson or retrieval endpoints: `/api/lesson`, `/api/dev/retrieval`;
  - timers: `countdown`, `timer_seconds`, `setInterval`.
- **Isolated `model_task` widgets**: `web/src/components/assessment/answers/ModelTaskInput.tsx` mounts `WidgetRenderer` **without** `sessionId` or `beatId`. It captures learner inputs only through `onLocalEvent` and saves drafts to `/api/bff/api/assessment/{assessment_id}/save`. No widget events reach `/api/bff/api/widgets/events` or the tutor.
- **Backend counterpart**: `api/assessment.py` and `assessment/` never import `agent` or `retrieval`. They strip answer keys and rubrics while `status == "in_progress"`, and grade `model_task` submissions deterministically via `core/finance/`.

## Browser E2E Harness (`web/e2e/`, `web/playwright.config.ts`)
The suite runs offline Playwright (Chromium) against one production build. It never builds on its own: `web/playwright.config.ts` throws when `web/.next/BUILD_ID` is missing.

What starts:
- backend, `:18000`: `uv run python -m uvicorn app:app` from the repo root with `RAGBOT_OFFLINE=1` and a throwaway SQLite file in a temp dir. It reads the retrieval index `data/pipeline/05_index.jsonl`.
- web, `:13000`: `next start` in offline mode, browsing signed out.
- web-signed-in, `:13001`: `next start` with `RAGBOT_OFFLINE_MOCK_USER=1`, signed in as the offline mock learner.
- Every provider and auth key is blanked, so no run reaches a model, Pinecone, WorkOS or Logfire.
- Override the ports with `PLAYWRIGHT_BACKEND_PORT`, `PLAYWRIGHT_WEB_PORT` and `PLAYWRIGHT_SIGNED_IN_PORT`.
- Set `PLAYWRIGHT_DATABASE_PATH` to pick the SQLite file.
- `PLAYWRIGHT_REUSE_SERVERS=1` reuses servers that are already running.

Files:
- `fixtures.ts`: import `test`/`expect` from here, never from `@playwright/test`. It provides:
  - `URLS` and `VIEWPORTS`;
  - `signedInPage` and `signedInDiagnostics`;
  - `resetLearner`;
  - `firstLessonIds` and `lessonPath`.
  Every page gets strict diagnostics: console errors, React hydration/key warnings and failed requests fail the test.
- `support/env.ts`: ports, URLs and the temp database.
- `support/diagnostics.ts`: console and network checks, plus `assertNoHorizontalOverflow`.
- `support/learnerDb.ts`: wipes learner rows between tests.
- `support/content.ts`: reads lesson ids from `content/`, in course order.
- `helpers/layout.ts`: theme, header and two-pane layout probes.
- Specs are `web/e2e/*.spec.ts`.

Run it locally (once: `uv sync`, `pnpm --dir web install`, `pnpm --dir web exec playwright install chromium`):

```bash
uv run python -m retrieval.cli ingest   # writes data/pipeline/05_index.jsonl
pnpm --dir web build                    # writes web/.next/BUILD_ID
pnpm --dir web test:e2e                 # add -- --grep "<title>" or a spec path to narrow
```

- `./scripts/verify.sh` runs the suite as stage 5/5, after the build in stage 3. Set `SKIP_E2E=1` to skip it; the script prints a clear SKIPPED line.
- CI runs it in the `playwright-e2e` job of `.github/workflows/ci.yml`, as "Browser E2E (Playwright, shard N/2)".
  - CI turns on `retries: 1`, `forbidOnly`, and the HTML and JUnit reporters (`web/test-results/e2e-junit.xml`).
  - On failure CI uploads `web/playwright-report/` and `web/test-results/` (traces, screenshots, videos).

## Deterministic Client Finance Math (`valuationMath.ts` & `financeMath.ts`)
Interactive finance widgets compute instant previews locally while keeping exact numerical parity with Python `core/finance/` (which remains the authoritative source for tutor math and grading):
- `web/src/lib/valuationMath.ts` mirrors `core/finance/sensitivity.py` (plus `core/finance/dcf.py`, `core/finance/wacc.py`, and `core/finance/multiples.py`), verified by `web/src/lib/valuationMath.test.ts` and `web/src/lib/valuationMath.terminal.test.ts`:
  - `computeFcffModel`: projects 1–10 (default 5) years of FCFF, discounts explicit cash flows at WACC, computes Gordon terminal value, bridges operating value to equity value (`operating_value + excess_cash - debt`), calculates value per share and terminal value share, and classifies price gap (`undervalued`, `fairly_valued`, `overvalued` at ±5%).
  - **Terminal reinvestment check**: computes `reinvRatio = roicT > 1e-6 ? terminal_growth_pct / terminal_roic_pct : 0` (matching `stable_reinvestment_ratio` in `core/finance/dcf.py`) without clipping. Negative `terminal_growth_pct` yields negative reinvestment (capital released, raising terminal FCFF above after-tax EBIT); `terminal_growth_pct > terminal_roic_pct` drives `terminal_reinvestment_rate_pct > 100%` and negative terminal FCFF/terminal value (flagged as unsustainable reinvestment in `web/widgets/ValuationModel.tsx`). When `wacc_pct <= terminal_growth_pct`, `computeFcffModel` returns `valuation_status: "invalid_terminal_growth"` with `null` terminal, operating, equity, and per-share outputs rather than dividing by zero.
  - `computeFcffTornado`: symmetrically shocks six valuation drivers (`wacc_pct`, `target_operating_margin_pct`, `revenue_growth_yr1_5_pct`, `terminal_growth_pct`, `sales_to_capital_ratio`, `tax_rate_pct`), clamping inputs in `clampDriver` to preserve negative terminal growth down to `-2%` and enforce `wacc > g`, then sorts bars by `swing_dollars` descending.
  - Also exports `computeCashFlowWaterfall`, `computeCostOfEquity`, and `computeImpliedMultiples`.
- `web/src/lib/financeMath.ts` mirrors `core/finance/tvm_bonds.py` and `core/finance/wacc.py` (`discountCashFlows`, `computeTvmSnapshot`, `priceBond`, `computeBondSnapshot`, `computeWaccSnapshot`, currency/percent formatters), verified by `web/src/lib/financeMath.test.ts`.

## Which File To Edit To Change Behavior X
| To change… | Edit… |
| --- | --- |
| Legacy bookmark redirects, rewrites, or Next.js build flags | `web/next.config.ts` |
| Route protection, maintainer gating (`RAGBOT_MAINTAINER_IDS`), or offline auth bypass | `web/src/proxy.ts` and `web/src/lib/auth/config.ts` |
| BFF header allowlist, HMAC `x-learner-sig` signing, SSE relay, or upstream URL | `web/src/app/api/bff/[...path]/route.ts` |
| Health check probe timeout or response shape | `web/src/app/api/health/route.ts` |
| Sign-in UI or Google OAuth | `web/src/app/login/page.tsx`, `web/src/components/auth/` (`SignInCard.tsx`, `LoginCardActions.tsx`), `web/src/app/api/auth/google/route.ts`, `web/src/lib/auth/` |
| Header, account menu, Appearance, or the "Unlock all lessons" toggle | `web/src/components/chrome/` (`AppHeader.tsx`, `AccountMenu.tsx`, `useUnlockAllPreference.ts`) |
| Any learner-visible sentence or label | `web/src/copy/` (page file or `strings.ts` / `labels.ts`); banned words in `web/src/copy/bannedJargon.json` |
| Public landing page (`/`) | `web/src/app/page.tsx` and `web/src/components/landing/` |
| Lessons home, resume card, class lists, or locked rows (`/learn`) | `web/src/app/learn/page.tsx` and `web/src/components/lessons/` |
| Two-pane lesson: conversation, picture pane, split, steps, concept sheet, composer, or saved picture state (`/learn/[sessionId]`) | `web/src/app/learn/[sessionId]/page.tsx` and `web/src/components/lesson/` (see the component map above) |
| Short test questions, draft saving, or the result view (`/test/[assessmentId]`) | `web/src/app/test/[assessmentId]/page.tsx` and `web/src/components/assessment/` (`AssessmentSurface.tsx`, `TestInProgress.tsx`, `AssessmentItemInput.tsx`, `answers/`, `AssessmentResultView.tsx`, `useAssessmentAttempt.ts`) |
| Class bars, refresh list, or "What you know" (`/progress`) | `web/src/app/progress/page.tsx` and `web/src/components/progress/` |
| Legacy v1 lesson/test history view (`/history`) | `web/src/app/history/page.tsx`, `web/src/app/history/HistoryView.tsx`, `web/src/app/history/HistoryLists.tsx` |
| Maintainer tools (`/dev/widgets`, `/dev/retrieval`, `/dev/items`, `/dev/traces`) | `web/src/app/dev/` and `web/src/components/dev/` (`WidgetsGallery.tsx`, `RetrievalPlayground.tsx`, `ItemPoolReviewer.tsx`, `SessionTraceViewer.tsx`) |
| Interactive widgets, host validation, or `<Abbrev />` tooltips | See `web/widgets/ARCHITECTURE.md`, `web/widgets/`, and `web/src/components/widgets/` |
| Client-side valuation, tornado, TVM, bond, or WACC math | `web/src/lib/valuationMath.ts` or `web/src/lib/financeMath.ts` (keep synchronized with `core/finance/`) |
| Generated domain/API/widget TypeScript types and Zod schemas | Edit the Python Pydantic source, then run `uv run python scripts/generate_ts_types.py` (never edit `web/src/generated/` by hand) |
| Browser e2e servers, fixtures, or specs | `web/playwright.config.ts`, `web/e2e/` (`fixtures.ts`, `support/`, `helpers/`, `*.spec.ts`) |
| Root shell, typography, light/dark theme tokens, or brand mark | `web/src/app/layout.tsx`, `web/src/app/globals.css`, `web/src/app/rex-fusion.css`, `web/src/components/theme/`, `web/src/components/brand/BrandMark.tsx` |

## Hard Rules
- **Next.js 16 `cacheComponents: true`**: `web/next.config.ts` enables `cacheComponents: true` and `partialPrefetching: true`. Never export `runtime` or `dynamic` from any App Router page or route handler.
- **Generated contracts are read-only**: Never hand-edit files in `web/src/generated/`; regenerate with `uv run python scripts/generate_ts_types.py`.
- **Keep `/test/[assessmentId]` isolated (§4.2)**: Never import lesson, tutor chat, concept sheet, retrieval, or timer primitives into `web/src/app/test/` or `web/src/components/assessment/`.
- **No learner links to `/dev`, no "Studio"**: `scripts/check_guardrails.py` fails on `href="/dev…"` or a `"/dev/…"` string anywhere in `web/src` outside `app/dev/` and `components/dev/` (only `web/src/proxy.ts` is allowlisted, because it gates those paths), and on the retired name "Studio" in learner copy.
- **Plain copy**: Learner strings come from `web/src/copy/` and must pass `assertNoJargon`.
- **No gamification or timers (§1.4)**: Do not introduce streaks, badges, XP, leaderboards, or countdown timers.
- **Path aliases (`web/tsconfig.json`)**: Import app code via `@/*` (`web/src/*`) and widget renderers via `@widgets/*` (`web/widgets/*`).
