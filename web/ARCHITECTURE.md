# `web/` — Next.js 16 App Router Frontend & WorkOS BFF (§0.3, §13.2)

`web/` is the learner- and maintainer-facing Next.js 16 (React 19, TypeScript, Tailwind CSS 4) frontend for Diversified. It owns WorkOS authentication, a signed Backend-for-Frontend (BFF) proxy to FastAPI, the Liquid Glass public storefront and authenticated learner surfaces, generated TypeScript/Zod contracts, deterministic client-side finance math, the Valuation Workbench, and the interactive teaching widget host.

## What Goes In
- **Browser HTTP requests** for pages and API routes, gated first by `web/src/proxy.ts` using WorkOS AuthKit session cookies (`@workos-inc/authkit-nextjs`) configured in `web/src/lib/auth/config.ts` and `web/src/lib/auth/session.ts`:
  - **Live WorkOS mode**: validates the session cookie (resolving Vercel preview callback URIs for `ragbot-*.vercel.app` hosts via `resolvePreviewRedirectUri`). Unauthenticated calls to `/api/bff/*` or `/api/rag/api/course/history` return `401`; unauthenticated visits to `/learn*`, `/progress*`, `/test*`, or `/history` redirect to `/login?returnTo=...` (sanitized by `sanitizeReturnTo` to block open redirects and auth loops). Public pages (`/`, `/curriculum`, `/how-it-works`, `/privacy`, `/terms`) remain reachable both signed out and signed in; signed-in visits to `/login` (without `?error=`) redirect to `sanitizeReturnTo(returnTo)`. Maintainer routes (`/dev*`) require `session.user.id` in `RAGBOT_MAINTAINER_IDS`, returning `404` otherwise. If WorkOS env vars are missing, APIs return `503`, `/dev*` returns `404`, and protected pages redirect to `/login?error=auth_unconfigured`.
  - **Local offline mode**: `RAGBOT_OFFLINE=1` (hard-blocked when `VERCEL_ENV` is `production` or `preview`) bypasses WorkOS so local development and automated tests run without external auth. Adding `RAGBOT_OFFLINE_MOCK_USER=1` enables `/api/auth/offline-mock` (served directly by `web/src/proxy.ts`) for signed-in UI testing. The `diversified_offline_mock` cookie tracks mock sign-in (`1` = signed in; `0`, set by Sign out, = signed out so protected pages redirect to `/login`, and visiting `/login` signs the mock learner back in).
- **Signed BFF proxy calls** (`web/src/app/api/bff/[...path]/route.ts`):
  - Maps `/api/bff/<path>?<query>` to `${RAGBOT_API_URL || http://127.0.0.1:8000}/<path>?<query>` for `GET`, `POST`, `PUT`, `PATCH`, and `DELETE`, rejecting `.` or `..` path traversal (`400`).
  - Browser `Cookie` and `Authorization` headers never leave Next.js; only `content-type`, `accept`, and `last-event-id` are forwarded.
  - Learner identity is always set server-side by the BFF: `x-learner-id` is set to the authenticated WorkOS `user.id` and signed via `x-learner-sig` (hex HMAC-SHA256 using `RAGBOT_BFF_HMAC_SECRET`; returns `503` if unset in live mode). Offline mode sends an unsigned `x-learner-id`: the offline mock learner's own id (`offline-mock-learner`) while signed in, otherwise the backend's anonymous `offline-learner` (`resolveOfflineLearnerId` in `web/src/lib/auth/config.ts`). The two ids must differ because the backend refuses `offline-learner` where sign-in is required (such as `/history`).
  - Relays `text/event-stream` unbuffered (`x-accel-buffering: no`, `cache-control: no-cache, no-transform`), caches `image/png` (`public, max-age=86400`), marks JSON/other responses `private, no-store`, and returns `502` with a plain error message if FastAPI is unreachable.
- **Typed & Zod-validated backend JSON** (`web/src/generated/`):
  - Generated directly from Python Pydantic v2 models by `scripts/generate_ts_types.py` (drift-checked in `tests/test_boundaries.py` and Guardrail #7):
    - `web/src/generated/domain.ts` — domain models (`MasteryLevel`, `Item`, `WidgetMount`, `WidgetEvent`, `TutorTurn`, etc.).
    - `web/src/generated/api.ts` — FastAPI request/response payloads consumed directly by feature components calling `/api/bff/api/...` through `web/src/lib/bff.ts`.
    - `web/src/generated/widgets.ts` — per-widget props/event types plus runtime Zod validators (`WIDGET_PROPS_SCHEMAS`, `validateWidgetProps`, `isRegisteredWidgetName`) executed on every mount by `web/src/components/widgets/WidgetRenderer.tsx`.
    - `web/src/generated/widgetRegistry.ts` — client component lookup map (`WIDGET_COMPONENTS`) pointing into `web/widgets/`.
    - `web/src/generated/courseOutline.ts` — course class/lesson outline and totals (`COURSE_OUTLINE`, `COURSE_TOTALS`: 7 tracks, 163 lessons, 136 short tests) generated from `core.loader.load_curriculum`.
  - Legacy v1 history responses are also parsed with a local Zod schema in `web/src/app/history/HistoryView.tsx`.

## What Comes Out: Route Map & Navigation Chrome
The root layout `web/src/app/layout.tsx` loads Inter, Instrument Sans, and JetBrains Mono fonts, KaTeX CSS, `web/src/app/globals.css`, `web/src/app/rex-fusion.css`, the pre-paint theme script `web/src/components/theme/themeScript.ts`, and `web/src/components/auth/AuthProvider.tsx`.

Navigation chrome follows the surface role:
- **Public pages** (`/`, `/curriculum`, `/how-it-works`, `/privacy`, `/terms`): render `SiteHeader` (54 px `.rex-glass-nav` with brand mark, Curriculum / How It Works links, History link when signed in, `AuthNavControl variant="header"`, Start Learning CTA, `ThemeToggle`, and accessible mobile sheet) and `SiteFooter` (`web/src/components/landing/`).
- **Sign-in page** (`/login`): renders a minimal 54 px `.lg-glass-bar` with `DiversifiedLogo` and `ThemeToggle` above `SignInCard` + `LoginCardActions`.
- **Authenticated learner surfaces** (`/learn`, `/learn/[sessionId]`, `/learn/beta`, `/test/[assessmentId]`, `/progress`, `/history`): render a 52 px `.lg-glass-bar` top bar with `AuthNavControl variant="studio"` (avatar/account popover holding light/dark theme toggle, navigation links, optional Unlock All / extra actions, and Sign out; never shows raw email/name outside the signed-in popover or exposes dev routes). On `/learn/[sessionId]`, `StudioHeader` adds the `← Lessons` button, clickable course/lesson breadcrumb pill opening `SyllabusDrawer`, `StepPopover`, and a 2 px hairline progress bar.
- `web/src/components/chrome/` (`useUnlockAllPreference.ts`, `preferencesEvent.ts`, `AppHeader.tsx`, `AccountMenu.tsx`) coordinates live `unlock_all` preference updates (`PUT /api/bff/api/curriculum/preferences`) across surfaces and supplies the fallback header for missing-lesson errors in `web/src/app/learn/[sessionId]/page.tsx`.

### Public Routes
| Route | Files | What it does |
| --- | --- | --- |
| `/` | `web/src/app/(public-home)/page.tsx`, `web/src/app/(public-home)/opengraph-image.tsx`, `web/src/components/landing/` (`LandingPage.tsx`, `hero/HeroStoryShowcase.tsx`, `ProductManifesto.tsx`, `GoldenLoopStrip.tsx`, `CurriculumExplorer.tsx`, `ClosingCtaBand.tsx`, `SiteHeader.tsx`, `SiteFooter.tsx`) | Public storefront with `Course` JSON-LD, interactive multi-chapter hero story, manifesto/comparison, learning loop, embedded curriculum explorer, and closing CTA. Accessible both signed out and signed in. |
| `/curriculum` | `web/src/app/curriculum/page.tsx`, `web/src/app/curriculum/opengraph-image.tsx`, `web/src/components/landing/CurriculumExplorer.tsx` | Full searchable, filterable 7-course / 3-track curriculum explorer (163 lessons, 136 short tests, 681 exam questions) with live progress overlay when signed in, stats rail, and progression guide. |
| `/how-it-works` | `web/src/app/how-it-works/page.tsx`, `web/src/components/landing/` (`PageHeroBand.tsx`, `ClinicPaymentDemo.tsx`, `ClosingCtaBand.tsx`) | Plain-English walkthrough of the learning loop, interactive clinic payment statement demo (powered by `lib/finance/calculators.ts`), tutor-help preview, and link to `/learn/beta`. |
| `/login`, `/sign-in`, `/sign-up`, `/auth/callback` | `web/src/app/login/page.tsx`, `web/src/components/auth/` (`SignInCard.tsx`, `LoginCardActions.tsx`), `web/src/app/sign-in/route.ts`, `web/src/app/sign-up/route.ts`, `web/src/app/auth/callback/route.ts`, `web/src/app/api/auth/google/route.ts` | WorkOS AuthKit sign-in (Google OAuth via `/api/auth/google`). Signed-in visits to `/login` (without `?error=`) redirect to `returnTo`. Sign out is the Server Action in `web/src/app/auth/actions.ts`. |
| `/privacy`, `/terms` | `web/src/app/privacy/page.tsx`, `web/src/app/terms/page.tsx` | Legal pages rendered with `SiteHeader`, `SiteFooter`, and structured copy from `web/src/copy/landing.ts`. |
| `/robots.txt`, `/sitemap.xml` | `web/src/app/robots.ts`, `web/src/app/sitemap.ts` | Crawler directives (disallowing `/learn`, `/test`, `/progress`, `/history`, `/dev`, `/api`, `/login`) and public sitemap (`/`, `/curriculum`, `/how-it-works`, `/privacy`, `/terms`). |

### Redirects & Rewrites
| Source | Destination | Status / Location | Purpose |
| --- | --- | --- | --- |
| `/lessons` | `/curriculum` | 307 (`permanent: false` in `web/next.config.ts`) | Redirects legacy lessons index bookmark to the public curriculum explorer. |
| `/widgets` | `/how-it-works` | 308 (`permanent: true` in `web/next.config.ts`) | Redirects retired widgets marketing route to `/how-it-works`. |
| `/learn/:course` | `/learn?course=:course` | 307 (`permanent: false` in `web/next.config.ts`) | Matches the 7 legacy course slugs (`accounting`, `statistics`, `foundations-of-finance`, `corporate-finance`, `valuation`, `investment-philosophies`, `corporate-life-cycle`) so `/learn` expands and scrolls to that course. |
| `/map`, `/map/*` | `/progress` | 308 (`web/src/proxy.ts` + `permanentRedirect` backstop in `web/src/app/map/page.tsx`) | Redirects retired concept map path to `/progress`. |
| `/api/rag/api/course/history` | `/api/bff/api/course/history` | Rewrite (`web/next.config.ts`) | Compatibility rewrite for legacy history calls; still gated by `web/src/proxy.ts`. |

### Authenticated Learner, Maintainer & API Routes
| Route | Who | Files | What it does |
| --- | --- | --- | --- |
| `/learn` (`?course=<slug>`) | signed in | `web/src/app/learn/page.tsx`, `web/src/app/learn/JourneyLoadingSkeleton.tsx`, `web/src/components/studio/` (`CourseJourneyView.tsx`, `CourseJourneyList.tsx`, `UnlockAllToggle.tsx`) | 7-course journey map grouped into 3 tracks. Loads `GET /api/bff/api/curriculum`, shows a progress ring and hero resume CTA, All / In progress / Completed filters, expandable course rows with locked reasons, and the Unlock All switch (`PUT /api/bff/api/curriculum/preferences`). |
| `/learn/[sessionId]?beat=` | signed in | `web/src/app/learn/[sessionId]/page.tsx`, `web/src/app/learn/[sessionId]/layout.tsx` (`noindex`), `web/src/app/learn/StudioLoadingSkeleton.tsx`, `web/src/components/lesson/`, `web/src/components/studio/` (`StudioHeader.tsx`, `SyllabusDrawer.tsx`, `SourcesSheet.tsx`) | Two-pane guided lesson: conversation on the left, interactive visual stage on the right. `?beat=` deep-links to a step (used by "Review this step" links). Locked lessons (`403 session_locked`) render `LockedLesson`. |
| `/learn/beta` | signed in | `web/src/app/learn/beta/page.tsx`, `web/src/components/valuator/` (`ValuatorWorkspace.tsx`, `GuidedValuator.tsx`, `ValuationTutorHelp.tsx`, `WorkbookGuide.tsx`, `InputsPanel.tsx`, `ValuationHeroCard.tsx`, `ValueBridgeChart.tsx`, `ProjectionChart.tsx`, `DiagnosticsPanel.tsx`, `SensitivityHeatmap.tsx`, `ProjectionTable.tsx`) | Valuation Workbench (gated by `proxy.ts` under `/learn/*` and by client auth state in `ValuatorWorkspace`). Switches between a 4-step Guided walkthrough (with pure-local `ValuationTutorHelp` drawer) and a Full Damodaran 10-year 2-stage FCFF workbook model with starter presets, per-user `localStorage` draft persistence, and CSV export. |
| `/test/[assessmentId]` | signed in | `web/src/app/test/[assessmentId]/page.tsx`, `web/src/app/test/[assessmentId]/layout.tsx` (`noindex`), `web/src/components/assessment/` | Untimed, strictly isolated short test (§4.2). Strips answer keys while in progress; calls `GET /api/bff/api/assessment/{id}`, `POST .../save`, `.../discard`, `.../submit`, and `GET .../result` (passed / "Not yet"). Every review link targets `/learn/{sessionId}?beat={beatId}`. |
| `/progress` | signed in | `web/src/app/progress/page.tsx`, `web/src/components/progress/` (`ProgressDashboard.tsx`, `ClassProgress.tsx`, `RefreshList.tsx`, `WhatYouKnow.tsx`, `useProgressData.ts`, `progressModel.ts`) | Read-only mastery view (`noindex`). Loads `GET /api/bff/api/curriculum` and `GET /api/bff/api/mastery` (refreshing on focus and BFCache restore) to show per-class bars, "Worth a quick refresh", and "What you know". No dates, scores, or raw IDs. |
| `/history` | signed in | `web/src/app/history/page.tsx`, `web/src/app/history/HistoryView.tsx`, `web/src/app/history/HistoryLists.tsx` | Read-only lesson and test history from earlier versions (`noindex`, `GET /api/bff/api/course/history`, validated with a local Zod schema). |
| `/dev/widgets`, `/dev/retrieval`, `/dev/items`, `/dev/traces` | maintainers | `web/src/app/dev/` (`layout.tsx` `noindex`, 4 pages), `web/src/components/dev/` (`WidgetsGallery.tsx`, `RetrievalPlayground.tsx`, `ItemPoolReviewer.tsx`, `SessionTraceViewer.tsx`) | Maintainer inspection tools: all 15 widgets + `widget_events` log, retrieval playground + `retrieval_calls`, item pool review/generation, and session traces + `model_calls`. Live mode requires `RAGBOT_MAINTAINER_IDS` (`404` otherwise). Never linked from learner code (Guardrail #8). |
| `/api/bff/*` | signed in | `web/src/app/api/bff/[...path]/route.ts` | Signed BFF proxy to FastAPI (see What Goes In). |
| `/api/health` | any | `web/src/app/api/health/route.ts` | Probes `${RAGBOT_API_URL}/health` with a 20 s timeout (`cache: "no-store"`). Returns `200 {"status":"ok"}` or `503 {"status":"unavailable"}`. |
| `/api/auth/magic-auth/send`, `/verify`, `/api/auth/offline-mock` | public / offline | `web/src/app/api/auth/magic-auth/{send,verify}/route.ts`, `web/src/proxy.ts` | WorkOS Magic Auth endpoints (not currently invoked by learner UI) and the offline-only mock session endpoint. |

## Two-Pane Lesson Component Map (`/learn/[sessionId]`)
`web/src/app/learn/[sessionId]/page.tsx` reads route params and renders `LessonShell`. Most files live in `web/src/components/lesson/`; shared workspace chrome (`StudioHeader`, `SyllabusDrawer`, `SourcesSheet`) lives in `web/src/components/studio/`.

```
LessonShell.tsx               viewport-locked two-pane shell (StudioLoadingSkeleton while booting)
├─ StudioHeader.tsx           (studio/) 52px .lg-glass-bar: ← Lessons, clickable syllabus breadcrumb,
│                             StepPopover, AuthNavControl (variant="studio"), 2px hairline progress bar
├─ useLessonSession.ts        state + BFF calls: POST /api/lesson/{id}/start, /turn, /complete;
│                             widget saves; "Take the test" -> POST /api/assessment/create -> /test/{id}
├─ LockedLesson.tsx           403 session_locked: plain prerequisite message + "Go to that lesson"
├─ ResizableSplitPane.tsx     draggable split on lg+ (localStorage "diversified-split-ratio", 25–75),
│                             desktop maximize mode ("split" | "left" | "right"), and mobile
│                             Lesson / Visual segmented tabs below lg
│  ├─ ChatPane.tsx            left: lesson summary, collapsible "Earlier in this lesson" history,
│  │  │                       active step turns, inline CheckCard, ErrorBanner, ReadinessCard
│  │  ├─ TutorMessage.tsx     editorial step header, Messages-style learner bubble, MarkdownAnswer
│  │  │                       tutor paragraphs (GFM + KaTeX), clickable concept chips -> ConceptSheet
│  │  ├─ CheckCard.tsx        "Check your understanding" (answers posted as answer_check)
│  │  └─ ReadinessCard.tsx    "Take the test" / "Finish lesson", then "Next lesson: …"
│  └─ VisualPane.tsx          right: desktop Maximize/Restore orb, prerequisite refresher banner
│                             (active_remediation), WidgetRenderer + hydrateMount.ts, sticky
│                             bottom-right "Sources (N)" pill opening SourcesSheet
├─ LessonActions.tsx          floating glass footer: contextual follow-up prompt chips,
│                             StillConfusedButton ("I don't understand"), primary CTA
│                             (Continue / Take short test / Finish lesson), and Composer.tsx
├─ StepPopover.tsx            "Step n of m" pill and jumpable list of visited steps
├─ SyllabusDrawer.tsx         (studio/) left floating .lg-glass-sheet across all 7 courses + active steps
├─ SourcesSheet.tsx           (studio/) right floating .lg-glass-sheet of deduplicated cited course sources
└─ ConceptSheet.tsx           side sheet with plain-English concept definition (GET /api/curriculum/concepts/{id})
```

Helpers in `web/src/components/lesson/`: `hydrateMount.ts` (merges persisted `widget_states` into widget props), `lessonOutline.ts` (course-order lookups over `web/src/generated/courseOutline.ts`), `lessonErrors.ts` (maps BFF errors to plain copy), and `lessonFixtures.ts` (test fixtures).

## Component Directories (`web/src/components/`)
| Directory | Responsibility & Key Files |
| --- | --- |
| `landing/` | Public storefront and marketing pages: `LandingPage.tsx`, `SiteHeader.tsx`, `SiteFooter.tsx`, `PageHeroBand.tsx`, `ProductManifesto.tsx`, `GoldenLoopStrip.tsx`, `CurriculumExplorer.tsx`, `ClinicPaymentDemo.tsx`, `ClosingCtaBand.tsx`, plus `hero/` (`HeroStoryShowcase.tsx`, `heroStoryData.ts`, `useHeroAutoScroll.ts`). |
| `studio/` | Authenticated learner journey and workspace chrome: `CourseJourneyView.tsx`, `CourseJourneyList.tsx`, `UnlockAllToggle.tsx`, `StudioHeader.tsx`, `SyllabusDrawer.tsx`, `SourcesSheet.tsx`. |
| `lesson/` | Two-pane lesson workspace: `LessonShell.tsx`, `useLessonSession.ts`, `ResizableSplitPane.tsx`, `ChatPane.tsx`, `TutorMessage.tsx`, `CheckCard.tsx`, `ReadinessCard.tsx`, `VisualPane.tsx`, `LessonActions.tsx`, `Composer.tsx`, `StepPopover.tsx`, `ConceptSheet.tsx`, `LockedLesson.tsx`, `hydrateMount.ts`, `lessonOutline.ts`, `lessonErrors.ts`, `lessonFixtures.ts`. |
| `assessment/` | Isolated untimed short test (§4.2): `AssessmentSurface.tsx`, `TestInProgress.tsx`, `QuestionCard.tsx`, `QuestionNav.tsx`, `AssessmentItemInput.tsx`, `answers/` (`ChoiceInput.tsx`, `NumericInput.tsx`, `ClassificationInput.tsx`, `InterpretationInput.tsx`, `ModelTaskInput.tsx`, `shared.tsx`), `AssessmentResultView.tsx`, `reviewLinks.ts`, `useAssessmentAttempt.ts`, `isolation.test.ts`, `testFixtures.ts`. |
| `valuator/` | Valuation Workbench (`/learn/beta`): `ValuatorWorkspace.tsx`, `GuidedValuator.tsx`, `ValuationTutorHelp.tsx` (pure-local help sheet), `WorkbookGuide.tsx`, `InputsPanel.tsx`, `NumberField.tsx`, `ValuationHeroCard.tsx`, `ValueBridgeChart.tsx`, `ProjectionChart.tsx`, `DiagnosticsPanel.tsx`, `SensitivityHeatmap.tsx`, `ProjectionTable.tsx`, `formatters.ts`. |
| `progress/` | Read-only `/progress` surface: `ProgressDashboard.tsx`, `ClassProgress.tsx`, `RefreshList.tsx`, `WhatYouKnow.tsx`, `useProgressData.ts`, `progressModel.ts`, `progressFixtures.ts`. |
| `widgets/` | Interactive widget host and markdown renderer: `WidgetRenderer.tsx` (Zod props validation + registry mount + event posting), `WidgetFrame.tsx`, `WidgetErrorCard.tsx`, `WidgetSlider.tsx`, `Abbrev.tsx` (plain-English abbreviation tooltips), `MarkdownAnswer.tsx` (GFM + KaTeX + `normalizeDamodaranMarkdown` + safe link/asset filtering). |
| `auth/` | Client auth context and sign-in UI: `AuthProvider.tsx`, `authContext.ts` (`useDiversifiedAuth`), `AuthNavControl.tsx` (`header` & `studio` variants), `SignInCard.tsx`, `LoginCardActions.tsx`. |
| `brand/` | Brand marks and reusable button/pill primitives in `BrandMark.tsx` (`DiversifiedBarsIcon`, `DiversifiedAppMark`, `DiversifiedLogo`, `StudioDeviceIcon`, `ClosingBrandMark`, `VisionPill`, `StudioPillLink`, `SwissLinkButton`, `swissButtonClass`). |
| `theme/` | SSR-safe light/dark theme engine: `themeScript.ts` (inline pre-paint `<head>` script, key `ragbot-theme`), `theme.ts` (`useTheme` via `useSyncExternalStore`, cross-tab storage & OS media sync), `ThemeToggle.tsx` (Liquid Glass circular orb). |
| `workspace/` | Shared workspace UI primitives: `ErrorBanner.tsx` (plain-English retryable error surface used across lessons, journey, tests, progress, and history). |
| `dev/` | Maintainer-only inspection surfaces: `WidgetsGallery.tsx`, `RetrievalPlayground.tsx`, `ItemPoolReviewer.tsx`, `SessionTraceViewer.tsx`. |
| `chrome/` & `lessons/` | Cross-surface preference sync and shared curriculum helpers: `chrome/useUnlockAllPreference.ts`, `chrome/preferencesEvent.ts` (`dispatchPreferencesChanged`, `onPreferencesChanged`), `chrome/AppHeader.tsx` (used as missing-lesson fallback), `chrome/AccountMenu.tsx`, `chrome/themeChoice.ts`, `chrome/menuFocus.ts`, and `lessons/lessonsModel.ts` (`currentStep`, shared with `CourseJourneyList.tsx`). |

## Domain & Utility Libraries (`web/src/lib/`)
- **`lib/curriculum/courseCatalog.ts`**: Pure adapter combining generated `COURSE_OUTLINE` / `COURSE_TOTALS` (7 courses, 163 lessons, 136 short tests, 681 exam questions) with PR #57's 3-track grouping (`foundations`, `corporate-finance`, `valuation-investing`), slugs, levels, prerequisite metadata, outcomes, interactive tool labels, and canonical route helpers (`lessonHref`, `testHref`, `courseJourneyHref`, `courseByTrackId`, `courseBySlug`, `trackGroupOf`).
- **`lib/finance/*`**: Pure deterministic client-side finance modules powering the Valuation Workbench (`/learn/beta`) and public interactive demos (`/how-it-works`):
  - `calculators.ts` — pure formulas for statements (`computeStatementScenario`), WACC, CAPM/Hamada beta, DCF terminal value, NPV/IRR, debt tradeoff, TVM, bonds, FCFF reinvestment, and cash flow timelines.
  - `damodaranData.ts` — static January 2026 Damodaran benchmarks from `fcffsimpleginzu.xlsx` (country risk premiums & tax rates, global/US industry averages and quartiles, synthetic rating spreads, `MATURE_MARKET_ERP`).
  - `fcffValuator.ts` — 10-year 2-stage FCFF valuation engine (`evaluateFcffModel`), guided WACC builder, dilution-adjusted Black-Scholes employee option valuation, 6-step diagnostics, 2D sensitivity heatmaps, starter presets (`ALMARAI_BASELINE_INPUTS`, `VALUATOR_PRESETS`), and CSV export (`buildValuationCsv`).
  - `guidedValuation.ts` — 4-step guided clinic / own-business valuation engine and workbook guide metadata.
  - `format.ts` — deterministic `en-US` `formatNumber` avoiding SSR/client locale drift.
- **`lib/valuationMath.ts` & `lib/financeMath.ts`**: Deterministic client preview math mirroring Python `core/finance/` (authoritative source for tutor math and grading) used by `web/widgets/*`:
  - `valuationMath.ts` mirrors `core/finance/sensitivity.py`, `dcf.py`, `wacc.py`, and `multiples.py` (verified by `valuationMath.test.ts` and `valuationMath.terminal.test.ts`):
    - `computeFcffModel`: projects 1–10 (default 5) years of FCFF, discounts explicit cash flows at WACC, computes Gordon terminal value, bridges operating value to equity value (`operating_value + excess_cash - debt`), calculates value per share and terminal value share, and classifies price gap (`undervalued`, `fairly_valued`, `overvalued` at ±5%).
    - **Terminal reinvestment check**: computes `reinvRatio = roicT > 1e-6 ? terminal_growth_pct / terminal_roic_pct : 0` (matching `stable_reinvestment_ratio` in `core/finance/dcf.py`) without clipping. Negative `terminal_growth_pct` yields negative reinvestment (capital released, raising terminal FCFF above after-tax EBIT); `terminal_growth_pct > terminal_roic_pct` drives `terminal_reinvestment_rate_pct > 100%` and negative terminal FCFF/terminal value (flagged as unsustainable reinvestment in `web/widgets/ValuationModel.tsx`). When `wacc_pct <= terminal_growth_pct`, `computeFcffModel` returns `valuation_status: "invalid_terminal_growth"` with `null` terminal, operating, equity, and per-share outputs rather than dividing by zero.
    - `computeFcffTornado`: symmetrically shocks six valuation drivers (`wacc_pct`, `target_operating_margin_pct`, `revenue_growth_yr1_5_pct`, `terminal_growth_pct`, `sales_to_capital_ratio`, `tax_rate_pct`), clamping inputs in `clampDriver` to preserve negative terminal growth down to `-2%` and enforce `wacc > g`, then sorts bars by `swing_dollars` descending.
    - Also exports `computeCashFlowWaterfall`, `computeCostOfEquity`, and `computeImpliedMultiples`.
  - `financeMath.ts` mirrors `core/finance/tvm_bonds.py` and `core/finance/wacc.py` (`discountCashFlows`, `computeTvmSnapshot`, `priceBond`, `computeBondSnapshot`, `computeWaccSnapshot`, currency/percent formatters), verified by `financeMath.test.ts`.
- **`lib/markdown.ts` & `lib/safeHref.ts`**:
  - `markdown.ts` (`normalizeDamodaranMarkdown`) prepares tutor and course markdown for `MarkdownAnswer.tsx` (`react-markdown` + `remark-gfm` + `remark-math` + `rehype-katex`): strips `<u>` tags without enabling `rehype-raw`, and escapes currency `$` tokens so `remark-math` never mistakes `$100 ... $200` prose for inline math while preserving LaTeX formulas and fenced/inline code blocks.
  - `safeHref.ts` filters URLs to safe relative/http(s)/mailto protocols; `MarkdownAnswer.tsx` additionally restricts rendered `<img>` sources to `/api/bff/api/assets/`.
- **`lib/bff.ts`**, **`lib/auth/*`** (`config.ts`, `session.ts`, `googleOAuth.ts`, `magicAuthErrors.ts`), **`lib/cn.ts`**: Typed browser BFF fetch helpers (`bffGet`, `bffPost`, `bffPut`, `BffError` with learner-safe error messages), auth session/config utilities, and Tailwind class merging.

## Interactive Teaching Widgets (`web/widgets/*` — 15 Widgets)
All 15 interactive teaching visuals live in `web/widgets/` (aliased as `@widgets/*`), mirrored 1:1 from Python Pydantic contracts in `widgets/registry.py` via `scripts/generate_ts_types.py`. Every mount passes through `web/src/components/widgets/WidgetRenderer.tsx`, which validates props at runtime with Zod (`validateWidgetProps`), wraps the widget in `WidgetFrame` (or `WidgetErrorCard` on invalid payload), and posts learner interactions to `/api/bff/api/widgets/events` during lessons (never during isolated tests). See `web/widgets/ARCHITECTURE.md` for widget authoring conventions.

| # | Widget (`web/widgets/`) | Domain Focus |
| --- | --- | --- |
| 1 | `StatementExplorer.tsx` | Income Statement, Balance Sheet, and Cash Flow statement linkages |
| 2 | `StatementSorter.tsx` | Interactive line-item classification across financial statements |
| 3 | `AccrualVsCash.tsx` | Accrual profit vs. cash-flow timing comparison |
| 4 | `TimeValueLine.tsx` | Time value of money cash-flow timeline and PV/FV compounding |
| 5 | `BondBuilder.tsx` | Bond pricing, coupon/yield sensitivity, and duration |
| 6 | `RiskFreePicker.tsx` | Sovereign currency risk-free rate derivation (default spread adjustment) |
| 7 | `CountryRiskMap.tsx` | Country equity risk premium (CRP) and mature-market ERP comparison |
| 8 | `CostOfEquityBuilder.tsx` | CAPM & bottom-up Hamada levered beta cost-of-equity builder |
| 9 | `WaccAssembler.tsx` | Market-value capital structure weights and WACC assembly |
| 10 | `CashFlowWaterfall.tsx` | EBIT → after-tax operating income → FCFF / FCFE waterfall bridge |
| 11 | `ValuationModel.tsx` | Interactive multi-year FCFF intrinsic valuation and price-gap bridge |
| 12 | `SensitivityTornado.tsx` | Six-driver valuation sensitivity tornado chart (`computeFcffTornado`) |
| 13 | `MultiplesComparator.tsx` | Relative valuation multiples comparison and fundamental drivers |
| 14 | `RatioDrilldown.tsx` | Profitability, leverage, and return-on-capital ratio decomposition |
| 15 | `ConceptMap.tsx` | Prerequisite concept relationships and mastery visualization |

## Learner Copy Module (`web/src/copy/`)
All learner-visible chrome strings live in `web/src/copy/`. Components import them instead of inlining copy:
- Page copy: `landing.ts` (landing, sign-in, privacy, terms), `lessons.ts` (`/learn`), `lesson.ts` (two-pane lesson), `assessment.ts` (short test and result), `progress.ts` (`/progress` and `/history`).
- Shared copy: `strings.ts` (shared navigation/chrome/errors) and `labels.ts` (plain labels for mastery levels, lesson status, and test outcomes typed against generated backend enums).
- Plain words only: learners see "lesson" (not session), "step" (not beat), "picture" or the tool's own name (not widget), "short test" (not assessment), and "class"/"course". Course-authored text renders inside `[data-course-content]`.
- **Enforcement**:
  - `bannedJargon.json` is the single banned-word list with two tiers: `system` (never shown anywhere, course text included) and `chrome` (never shown in app UI copy).
  - `jargon.ts` (`findJargon`, `CHROME_TIERS`, `COURSE_CONTENT_TIERS`) compiles the list for Vitest, Playwright, and Node; `web/src/test/assertNoJargon.ts` is the DOM assertion used in component/page tests.
  - `agent/plain_language.py` mirrors the `system` tier for the tutor's output guard, and `tests/test_plain_copy.py` keeps both in sync.
  - **Guardrail #9 (`check_no_studio_copy` in `scripts/check_guardrails.py`)**: fails on learner-visible whole-word capitalized `"Studio"` in string literals or JSX text anywhere under `web/src` outside `app/dev/`, `components/dev/`, tests, and `generated/`. Code identifiers (`StudioHeader`, `StudioPillLink`, `StudioDeviceIcon`) and module import paths (`@/components/studio/...`) are exempt.

## Strict `/test/[assessmentId]` Isolation Rule (§4.2 & <=300-Line Ceiling)
Short tests measure independent mastery without tutor hints, concept lookup, retrieval access, or countdown timers:
- **Automated UI boundary & size gates**:
  - `tests/test_boundaries.py::test_assessment_ui_surface_is_strictly_isolated` scans every non-test `.ts`/`.tsx` file under `web/src/app/test/` and `web/src/components/assessment/` and fails on any reference to lesson UI (`components/lesson/`, `LessonShell`, `useLessonSession`, `ChatPane`, `TutorMessage`, `Composer`, `VisualPane`, `ResizableSplitPane`, `StepPopover`, `ConceptSheet`), lesson/retrieval endpoints (`/api/lesson`, `/api/dev/retrieval`), or timers (`countdown`, `timer_seconds`, `setInterval`).
  - `web/src/components/assessment/isolation.test.ts` additionally asserts that no file under `web/src/app/test/` or `web/src/components/assessment/` (excluding `*.test.*` and `testFixtures.ts`) imports `lesson`/`lessons`/`chat`/`tutor`/`retrieval`/`agent`/`curriculum`/`mastery`/`progress`, contains clocks (`setInterval`, `countdown`, `timeLeft`, `secondsLeft`, `Timer`), or **exceeds 300 lines**.
- **Isolated `model_task` widgets**: `web/src/components/assessment/answers/ModelTaskInput.tsx` mounts `WidgetRenderer` **without** `sessionId` or `beatId`. It captures learner inputs only via `onLocalEvent` and saves drafts to `/api/bff/api/assessment/{assessment_id}/save`. No widget events reach `/api/bff/api/widgets/events` or the tutor.
- **Backend counterpart**: `api/assessment.py` and `assessment/` never import `agent` or `retrieval`, strip answer keys and rubrics while `status == "in_progress"`, and grade `model_task` submissions deterministically via `core/finance/`.

## Browser E2E Harness (`web/e2e/`, `web/playwright.config.ts`)
The suite runs offline Playwright (Chromium) against one production build and never builds on its own (`web/playwright.config.ts` throws when `web/.next/BUILD_ID` or `data/pipeline/05_index.jsonl` is missing).

What starts:
- `backend` (`:18000`): `uv run python -m uvicorn app:app` from repo root with `RAGBOT_OFFLINE=1` and a throwaway SQLite file in a temp dir reading `data/pipeline/05_index.jsonl`.
- `web` (`:13000`): `next start` in offline mode, browsing signed out.
- `web-signed-in` (`:13001`): `next start` with `RAGBOT_OFFLINE_MOCK_USER=1`, signed in as the offline mock learner.
- Every provider and auth key is blanked, so no run reaches a model, Pinecone, WorkOS, or Logfire.
- Override ports with `PLAYWRIGHT_BACKEND_PORT`, `PLAYWRIGHT_WEB_PORT`, and `PLAYWRIGHT_SIGNED_IN_PORT`; set `PLAYWRIGHT_DATABASE_PATH` for the SQLite file; set `PLAYWRIGHT_REUSE_SERVERS=1` to reuse running servers.

Files:
- `fixtures.ts`: always import `test`/`expect` from here (never directly from `@playwright/test`) so every page gets strict console, React hydration/key warning, and failed-request diagnostics. Exports `URLS`, `VIEWPORTS`, `signedInPage`, `signedInDiagnostics`, `resetLearner`, `firstLessonIds`, `lessonPath`, and lesson/test flow helpers.
- `support/`: `env.ts` (ports/URLs/temp DB), `diagnostics.ts` (console/network checks + `assertNoHorizontalOverflow`), `learnerDb.ts` (resets learner rows between tests), `content.ts` (reads ordered lesson IDs from `content/`), `answers.ts`, `lessonFlow.ts`, `testFlow.ts`.
- `helpers/`: `chrome.ts`, `layout.ts` (theme, header, two-pane layout probes), `lesson.ts`.
- Specs live in `web/e2e/*.spec.ts` (covering smoke, landing, public storefront & catalog, golden learner journey, two-pane lesson, test & results, responsive layout, zero-jargon/quiet chrome, and accessibility suites).

Run locally (once: `uv sync`, `pnpm --dir web install`, `pnpm --dir web exec playwright install chromium`):

```bash
uv run python -m retrieval.cli ingest   # writes data/pipeline/05_index.jsonl
pnpm --dir web build                    # writes web/.next/BUILD_ID
pnpm --dir web test:e2e                 # add -- --grep "<title>" or a spec path to narrow
```

- `./scripts/verify.sh` runs the suite as stage 5/5, after the build in stage 3 (`SKIP_E2E=1` skips it with an explicit SKIPPED line).
- CI runs it in the `playwright-e2e` job of `.github/workflows/ci.yml` as `"Browser E2E (Playwright, shard N/2)"` with `retries: 1`, `forbidOnly`, HTML + JUnit reporters (`web/test-results/e2e-junit.xml`), and artifact uploads on failure.

## Which File To Edit To Change Behavior X
| To change… | Edit… |
| --- | --- |
| Redirects (`/lessons`, `/widgets`, `/learn/:course`), rewrites, or Next.js build flags | `web/next.config.ts` |
| Route protection, `/map` → `/progress`, maintainer gating (`RAGBOT_MAINTAINER_IDS`), or offline auth bypass | `web/src/proxy.ts` and `web/src/lib/auth/config.ts` |
| BFF header allowlist, HMAC `x-learner-sig` signing, SSE relay, or upstream URL | `web/src/app/api/bff/[...path]/route.ts` |
| Health check probe timeout or response shape | `web/src/app/api/health/route.ts` |
| Sign-in UI, auth popover, or Google OAuth | `web/src/app/login/page.tsx`, `web/src/components/auth/`, `web/src/app/api/auth/google/route.ts`, `web/src/lib/auth/` |
| Public storefront (`/`, `/curriculum`, `/how-it-works`, `/privacy`, `/terms`), header, or footer | `web/src/app/(public-home)/`, `web/src/app/curriculum/`, `web/src/app/how-it-works/`, `web/src/app/{privacy,terms}/`, `web/src/components/landing/` |
| Course catalog grouping, slugs, track metadata, or route URL helpers | `web/src/lib/curriculum/courseCatalog.ts` |
| 7-course journey home, resume hero, course filters, or Unlock All toggle (`/learn`) | `web/src/app/learn/page.tsx`, `web/src/components/studio/` (`CourseJourneyView.tsx`, `CourseJourneyList.tsx`, `UnlockAllToggle.tsx`), `web/src/components/chrome/preferencesEvent.ts` |
| Two-pane lesson: top bar, syllabus drawer, sources sheet, conversation, visual stage, split, steps, concept sheet, or composer (`/learn/[sessionId]`) | `web/src/app/learn/[sessionId]/page.tsx`, `web/src/components/lesson/`, `web/src/components/studio/` (`StudioHeader.tsx`, `SyllabusDrawer.tsx`, `SourcesSheet.tsx`) |
| Valuation Workbench guided walkthrough or Damodaran FCFF workbook (`/learn/beta`) | `web/src/app/learn/beta/page.tsx`, `web/src/components/valuator/`, `web/src/lib/finance/` |
| Short test questions, draft saving, or result view (`/test/[assessmentId]`) | `web/src/app/test/[assessmentId]/page.tsx` and `web/src/components/assessment/` (keep every source file ≤300 lines and strictly isolated) |
| Class bars, refresh list, or "What you know" (`/progress`) | `web/src/app/progress/page.tsx` and `web/src/components/progress/` |
| Legacy v1 lesson/test history view (`/history`) | `web/src/app/history/page.tsx`, `web/src/app/history/HistoryView.tsx`, `web/src/app/history/HistoryLists.tsx` |
| Maintainer tools (`/dev/widgets`, `/dev/retrieval`, `/dev/items`, `/dev/traces`) | `web/src/app/dev/` and `web/src/components/dev/` |
| Interactive widgets (15), Zod host validation, `<Abbrev />`, or Markdown/KaTeX rendering | `web/widgets/ARCHITECTURE.md`, `web/widgets/`, `web/src/components/widgets/`, `web/src/lib/markdown.ts`, `web/src/lib/safeHref.ts` |
| Client-side valuation, tornado, TVM, bond, or WACC math | `web/src/lib/valuationMath.ts`, `web/src/lib/financeMath.ts` (keep synchronized with `core/finance/`), or `web/src/lib/finance/` |
| Any learner-visible sentence, label, or banned jargon word | `web/src/copy/` (page file, `strings.ts`, `labels.ts`, `bannedJargon.json`) |
| Generated domain/API/widget/outline TypeScript types and Zod schemas | Edit Python Pydantic/curriculum source, then run `uv run python scripts/generate_ts_types.py` (never hand-edit `web/src/generated/`) |
| Browser E2E servers, fixtures, helpers, or specs | `web/playwright.config.ts`, `web/e2e/` (`fixtures.ts`, `support/`, `helpers/`, `*.spec.ts`) |
| Root shell, typography, light/dark theme tokens, Liquid Glass styles, or brand marks | `web/src/app/layout.tsx`, `web/src/app/globals.css`, `web/src/app/rex-fusion.css`, `web/src/components/theme/`, `web/src/components/brand/BrandMark.tsx` |

## Hard Rules
- **Next.js 16 `cacheComponents: true` (Guardrail #5)**: `web/next.config.ts` enables `cacheComponents: true` and `partialPrefetching: true`. Never export `runtime` or `dynamic` from any App Router page or route handler.
- **Generated contracts are read-only (Guardrail #7)**: Never hand-edit files in `web/src/generated/`; regenerate with `uv run python scripts/generate_ts_types.py`.
- **Keep `/test/[assessmentId]` isolated and ≤300 lines per file (§4.2)**: Never import lesson, tutor chat, concept sheet, curriculum, mastery, progress, retrieval, or timer primitives into `web/src/app/test/` or `web/src/components/assessment/`, and keep every non-test source file there at 300 lines or fewer.
- **Signed BFF boundary**: Browser cookies and `Authorization` headers never cross into FastAPI; learner identity flows only through the BFF's server-set `x-learner-id` and HMAC-SHA256 `x-learner-sig`.
- **No learner links to `/dev`, no learner-visible `"Studio"` copy (Guardrails #8 & #9)**: `scripts/check_guardrails.py` fails on `href="/dev…"` or `"/dev/…"` anywhere in `web/src` outside `app/dev/`, `components/dev/`, and `web/src/proxy.ts`, and `check_no_studio_copy` fails on capitalized whole-word `"Studio"` in string literals or JSX text outside dev pages, tests, and generated files.
- **Plain copy (`bannedJargon.json`)**: Learner strings come from `web/src/copy/` and must pass `assertNoJargon`.
- **Accessibility & dependency guardrails (Guardrails #4 & #6)**: Preserve `@media (prefers-reduced-motion: reduce)` and `@media (prefers-reduced-transparency: reduce)` in `web/src/app/globals.css`, keep `zod` pinned to `3.x`, and do not introduce banned web dependencies.
- **No gamification or timers (§1.4)**: Do not introduce streaks, badges, XP, leaderboards, or countdown timers.
- **Path aliases (`web/tsconfig.json`)**: Import app code via `@/*` (`web/src/*`) and widget renderers via `@widgets/*` (`web/widgets/*`).
