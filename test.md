# Diversified Studio 2.0 — Triple-Verification QA Playbook (Grok Build)

> **Target Branch:** `ui-ux-tweaks` · **Local URL:** `http://localhost:3000` · **API Spend:** `$0.00` (zero live API keys required)  
> **Goal:** Execute **3 complete sequential verification passes** across every interactive element, visual token, responsive viewport, keyboard flow, reduced-motion rule, and hydration boundary before merging `ui-ux-tweaks` -> `main`.

---

## 1. Execution Rules & Zero-Cost Startup

### 1.1 Non-Negotiable Rules for Grok Build
1. **Run all 3 passes in order (`PASS 1` -> `PASS 2` -> `PASS 3`).** Never skip or mark a pass green by assumption.
2. **Exercise EVERY control in Section 2.** Click, drag, slide, toggle, select, and keyboard-activate every single button, link, tab, slider, accordion trigger, SVG node, split handle, and select option.
3. **Log exact evidence.** Record `PASS` / `FAIL` + DOM assertion or screenshot path for every checklist group and complete the **12-Attribute Rubric Final Scorecard** (Section 6).
4. **Zero-tolerance merge gates:**
   - **0** uncaught `pageerror` exceptions or React hydration mismatches (`Hydration failed`, `did not match`, `Text content does not match`).
   - **0** horizontal overflow (`document.documentElement.scrollWidth <= window.innerWidth`) across all 4 viewports × 2 themes × 5 routes.
   - **0** WCAG AA contrast failures (`>= 4.5:1` normal text, `>= 3.0:1` large text / UI chrome).
   - **0** Anti-Ditto brand leaks (`Ghostty`, `Finder`, `Safari`, `Rex`) in `document.body.innerText`.
   - **0** M4–M8 conflict files modified in `git diff --name-only origin/main...HEAD`.

### 1.2 Local Startup (Zero API Spend / Backend Offline OK)

```bash
git checkout ui-ux-tweaks
pnpm --dir web dev --port 3000
```

> **Expected Offline Behavior (Normal when FastAPI is stopped):**  
> - On `/`: `CurriculumBoard` gracefully falls back from `/api/rag/api/corpus/facets` and displays `13 courses · 48 units · Grounded Damodaran corpus`.  
> - On `/learn*`: `FilterStrip` renders `role="alert"` (`Could not load modules: ...`) while all course switching, syllabus progress, split-pane resizing, filters, theme toggles, and composer input remain 100% interactive.  
> - Submitting a prompt in `Composer` with FastAPI stopped displays a clean turn error with Retry — never an unhandled crash. Clicking **New Session** resets cleanly to `StarterGallery`.

### 1.3 Automated Static & Build Verification Suite

Run once before Pass 1 (use `lockf -k /tmp/heavy.lock` on macOS to serialize heavy jobs):

```bash
lockf -k /tmp/heavy.lock sh -c 'pnpm --dir web typecheck && pnpm --dir web lint && pnpm --dir web exec vitest run --maxWorkers=2 && pnpm --dir web build'
```

- [ ] `pnpm --dir web typecheck` — 0 TypeScript errors
- [ ] `pnpm --dir web lint` — 0 ESLint errors
- [ ] `pnpm --dir web exec vitest run --maxWorkers=2` — 100% tests pass
- [ ] `pnpm --dir web build` — Next.js 16 production build succeeds (`cacheComponents: true` intact)

### 1.4 M4–M8 Conflict Safety Gate

Run before merge:

```bash
git diff --name-only origin/main...HEAD
```

**HARD FAIL if ANY of these forbidden M4–M8 / locked paths appear in the diff:**
- `ragbot/**` (all Python backend code)
- `catalog/damodaran_catalog.json`
- `tests/**`
- `web/src/app/globals.css` (owned by M6; all Rex Fusion styles belong strictly in `web/src/app/rex-fusion.css`)
- `web/src/lib/a2ui/**` (owned by M4/M5)
- `web/src/lib/course/**` (owned by M7)
- `web/src/lib/curriculum/**` (owned by M7)
- `web/src/lib/finance/**` (owned by M5)
- `web/src/components/widgets/**` (owned by M5/M6)
- `web/src/components/studio/WidgetStagePane.tsx`, `web/src/components/studio/SyllabusDrawer.tsx`, `web/src/components/studio/WidgetInteractionBar.tsx`, `web/src/components/studio/LessonFlowRail.tsx`, `web/src/components/studio/LessonMasteryBanner.tsx`, `web/src/components/studio/ProgressExportControls.tsx`
- `web/src/components/workspace/RagWorkspace.tsx`, `web/src/app/learn/LearnStudioClient.tsx`, `web/src/components/landing/CurriculumBoard.tsx`
- `web/package.json`, `web/pnpm-lock.yaml`, `web/playwright.config.ts`, `web/e2e/**`, `.github/workflows/ci.yml`, `vercel.json`

---

## 2. Complete Interactive Element Inventory

### Routes Under Test (All 5 Mandatory)
1. `/` — Landing Page (Floating Header + 7 Rex Panes + Footer)
2. `/learn` — All 13 Courses Lesson Studio
3. `/learn/valuation-online` — `VAL-301` Valuation (Online) Studio
4. `/learn/corporate-finance-online` — `CF-201` Corporate Finance (Online) Studio
5. `/learn/does-not-exist` — Graceful 404 Unknown Course Slug Fallback

### Inventory by Component (Exact DOM Selectors & Accessible Labels)

| Area | Element / Control | Exact Selector / Accessible Name |
| --- | --- | --- |
| **Root Layout** | Skip link | `a.skip-link[href="#main-content"]` (`"Skip to content"`) |
| **`SiteHeader`** (`/`) | Sticky glass bar | `header.rex-glass-nav[data-scrolled="false"\|"true"]` (`54px`) |
| | Logo home link | `a[href="/"][aria-label="Diversified home"]` (compact horizontal lockup w/ vertical `DiversifiedBarsIcon`) |
| | Desktop nav links (4) | `nav[aria-label="Primary"]` -> `#curriculum` (`"Curriculum"`), `#how-it-works` (`"How it works"`), `#widgets` (`"Widgets"`), `/learn` (`"Studio"`) |
| | Desktop CTA pill | `a[href="/learn"]` (`"Start learning"`, `hidden md:inline-flex`) |
| | Theme switch | `button[aria-label="Dark mode"][aria-pressed]` (`36px × 36px`, `localStorage["ragbot-theme"]`) |
| | Mobile menu button (`< 768px`) | `button[aria-controls="mobile-nav-sheet"][aria-expanded]` (`"Open navigation menu"` / `"Close navigation menu"`, `40px × 40px`) |
| | Mobile nav sheet | `#mobile-nav-sheet[role="dialog"][aria-modal="true"][aria-label="Mobile navigation"]` -> vertical `DiversifiedLogo`, `button[aria-label="Dismiss menu"]`, `nav[aria-label="Mobile sections"]` (4 links), Quick-launch cards (`/learn/valuation-online` `"Valuation Online"`, `/learn/corporate-finance-online` `"Corporate Finance"`), `StudioPillLink` (`a.rex-cta-primary[href="/learn"]` `"Start learning"`) |
| **Hero Pitch Pane** (`/` 1A) | Vertical brand lockup | `section[aria-label="Diversified overview"]` -> `span[data-orientation="vertical"]` + `svg[data-brand-mark="vertical-app-mark"][data-orientation="vertical"]` |
| | Top `VisionPill` | `a.rex-vision-pill[href="#curriculum"]` (`"13 Damodaran Courses · 48 Units"`) |
| | Primary expanding CTA | `a.rex-cta-primary[href="/learn"]` (`"Start learning"`, vertical `DiversifiedBarsIcon`) |
| | Secondary CTA | `a.rex-cta-secondary[href="#curriculum"]` (`"Browse 13 courses"`) |
| | Capability rail (6 links) | `nav[aria-label="Core studio capabilities"]`: `#how-it-works` (`"RAG Tutor"`), `#widgets` (`"WACC & DCF"`), `#widgets` (`"Sensitivity"`), `#toolkit` (`"Slide Deck"`), `#toolkit` (`"Quiz Engine"`), `/learn/corporate-life-cycle` (`"Life Cycle"`) |
| **`HeroStudioPreview`** (`/` 1B) | Session tabs (3) | `div[role="tablist"][aria-label="Preview lessons"]`: `#preview-tab-wacc` (`VAL-301 WACC Calculator`), `#preview-tab-lifecycle` (`CF-202 Corporate Life Cycle`), `#preview-tab-quiz` (`CF-201 Post-Class Quiz`) |
| | Titlebar Studio link | `a[href="/learn/<slug>"]` (`"Open in Studio"`) |
| | Bottom follow-up link | `a[href="/learn/<slug>?prompt=..."]` (`"Ask a follow-up in VAL-301"` / `"CF-202"` / `"CF-201"` + `"Try live"`) |
| | Center split handle (`>= 1024px`) | `div[role="separator"][aria-orientation="vertical"][aria-label="Resize preview panes"]` (`min=32, max=68, default=48`) |
| | WACC sliders (4) + Reset | `input[aria-label="Cost of Equity"]` (`5..15, step 0.2, 9.2`), `input[aria-label="Pre-tax Cost of Debt"]` (`2..10, step 0.2, 5.4`), `input[aria-label="Debt Weight"]` (`0..70, step 5, 25`), `input[aria-label="Marginal Tax Rate"]` (`0..40, step 1, 25`), `button` `"Reset"`, KPI `[data-testid="preview-wacc-value"]` |
| | Life Cycle stages (5) | `div[role="group"][aria-label="Life cycle stages"]`: `"01 Start-Up"`, `"02 Young Growth"`, `"03 High Growth"`, `"04 Mature Stable"`, `"05 Decline"` + SVG trajectory arc |
| | Quiz options (3) + Reset | 3 option buttons (`a`, `b`, `c`) with `aria-disabled` once graded + `div[role="status"]` + `button` `"Try again"` |
| | Bottom-right link | `a[href="/learn/<slug>"]` (`"Launch full lesson →"`) |
| | Frosted Studio Dock (4) | `div[role="toolbar"][aria-label="Quick studio preview dock"]`: `button[aria-label="Switch preview to WACC Calculator"]`, `button[aria-label="Switch preview to Corporate Life Cycle"]`, `button[aria-label="Switch preview to Post-Class Quiz"]`, `a[aria-label="Launch <tab> in full Studio"]` |
| **`PrimitivesShowcase`** (`#how-it-works`) | 5 spring accordion triggers | `#primitive-trigger-hybrid` (`01 Hybrid retrieval`), `#primitive-trigger-rerank` (`02 Neural reranking`), `#primitive-trigger-grounding` (`03 Strict grounding`), `#primitive-trigger-widgets` (`04 A2UI widget composer`), `#primitive-trigger-chain` (`05 End-to-end chain`) |
| | Stage mode buttons (2) | `div[role="group"][aria-label="Pipeline visualization view"]`: `"Stage detail"`, `"Workflow chain"` |
| | Stage 01 queries (3) | `div[role="group"][aria-label="Sample finance retrieval queries"]`: `"WACC weights"`, `"Country risk"`, `"FCFF vs FCFE"` |
| | Stage 02 dropped toggle | `button[aria-controls="rerank-dropped-panel"][aria-pressed]` (`"Show dropped candidates"`) |
| | Stage 03 grounding controls | `div[role="group"][aria-label="Grounding mode comparison"]` (`"On-syllabus query"`, `"Off-syllabus query"`); inline chips `button[aria-label="Inspect citation [1]: VAL-301 Session 04 Slide 18"]`, `button[aria-label="Inspect citation [2]: CF-201 Session 05 Slide 24"]`; 2 clickable slide cards |
| | Stage 04 presets (3) | `div[role="group"][aria-label="Valuation scenario presets"]`: `"Base Case"`, `"High Leverage"`, `"Low Tax"` |
| | Stage 05 / DAG (6+6) | `svg[role="img"][aria-label="Finance RAG workflow chain diagram"]` 6 clickable `<g>` nodes + `div[role="group"][aria-label="Inspect pipeline nodes"]` 6 buttons (`Student Query`, `Dense Vector`, `BM25 Lexical`, `Neural Rerank`, `Grounded Tutor`, `A2UI Widgets`) + `aria-live="polite"` telemetry card |
| **`ArchitecturePairRow`** (`#widgets`) | Widget family tabs (4) | `div[role="tablist"][aria-label="A2UI widget families"]`: `"Calculators"`, `"Matrices"`, `"Formulas"`, `"Quizzes"` |
| | Calculators presets (3) | `div[role="group"][aria-label="Beta and leverage profile presets"]`: `"Mature 0.85β"`, `"Market 1.00β"`, `"Growth 1.35β"` |
| | Matrices cells (9) | `table[aria-label="Enterprise Value sensitivity by WACC and terminal growth"]` — 3×3 buttons (`7.5/8.5/9.5%` × `2.0/2.5/3.0%`) |
| | Formulas variables (3) | `div[role="group"][aria-label="Inspect formula variables"]`: `"FCFF₁"`, `"WACC"`, `"g"` |
| | Quizzes options (2) + Reset | `"Yes — convert lease commitments to debt"`, `"No — keep leases off-balance-sheet"`, `"Reset"` |
| | Left coda link | `a[href="/learn/valuation-online"]` (`"Open Valuation Studio →"`) |
| | Right stack toggle & links | `button[aria-pressed]` (`"Expand layers"` / `"Stack layers"`), `.rex-stack-stage[data-expanded]`, `a.rex-vision-pill[href="/learn/valuation-online"]` (`"A2UI v1.0"`), `a[href="#curriculum"]` (`"Explore all 13 courses →"`) |
| **Toolkit Pane** (`#toolkit`) | `VisionPill` link | `a.rex-vision-pill[href="/learn"]` (`"Complete Studio Toolkit"`) + 8 static cards + `StudioDeviceIcon` |
| **`CurriculumBoard`** (`#curriculum`) | Track tabs (3) | `div[role="tablist"][aria-label="Curriculum tracks"]`: `"Foundations 3"`, `"Corporate Finance 5"`, `"Valuation & Investing 5"` |
| | Course cards (13 links) | `a[href="/learn/<slug>"]` (`"Launch lesson"` / `"Continue course"`) across all 13 courses |
| **Closing Obsidian Pane** (`/` 6) | `VisionPill` + CTAs | `a.rex-vision-pill[href="/learn"]` (`"Ready in your browser · No setup"`), `a.rex-cta-secondary[href="#curriculum"]` (`"Explore 13 courses"`), `a.rex-cta-primary-mirror[href="/learn"]` (`"Enter Lesson Studio"`), `ClosingBrandMark` (`[data-brand-mark="closing-app-mark"]`) |
| **Footer** (`/`) | Brand + 15 nav links | Vertical `DiversifiedLogo`, `nav[aria-label="Footer"]`: Foundations (3), Corporate Finance (4), Valuation (4), Studio (4) |
| **`StudioHeader`** (`/learn*`) | Studio top chrome | `a[aria-label="Back to Diversified home"]`, `button[aria-label="Course syllabus"]`, `select#studio-course-switcher[aria-label="Active course"]` (14 options: All 13 + 13 slugs), Active Unit pill (`>= 1280px`: `button[aria-label="Mark unit complete"\|"incomplete"]` + `"Next"`), Split presets (`>= 1024px`: `"40/60"`, `"50/50"`, `"60/40"`), `button[aria-label="Filters"]`, `button[aria-label="New Session"]`, `ThemeToggle` |
| **`FilterStrip`** (`/learn*`) | Filter controls | `input#module-search`, `div[role="group"][aria-label="Source kind"]` (`All`, `Slide`, `Transcript`, `Image`), `"Clear filters"`, `div[role="group"][aria-label="Modules"]` (`"All modules"`) |
| **`SyllabusDrawer`** (`/learn*`) | Left syllabus drawer | `aside[aria-label="Course syllabus"]`: `button[aria-label="Close syllabus"]`, `"Course Units"` / `"All 13 Courses"` toggle, unit completion checkboxes (`aria-pressed`), unit `"Start lesson"` buttons, 13 course buttons |
| **`ResizableSplitPane`** (`/learn*`) | Split & pane controls | Mobile (`< 1024px`): `div[role="tablist"][aria-label="Workspace panes"]` (`"RAG Tutor"`, `"Widgets & Sources"`). Desktop (`>= 1024px`): `div[role="separator"][aria-label="Resize tutor and widget panes"]` (`min=25, max=75, default=48`), `button[aria-label="Maximize tutor pane"]` / `"Restore split view"`, `button[aria-label="Maximize widget pane"]` / `"Restore split view"`. Right header: `div[role="tablist"][aria-label="Stage view"]` (`"Widgets"`, `button[aria-label="Evidence drawer"]` `"Sources"`). |
| **`StarterGallery` & `WidgetStageBody`** | Empty-state triggers | Sequential course unit cards (5 on `valuation-online`, 5 on `corporate-finance-online`), 6 cross-course starter prompt cards, 3 Right-Pane quick widget triggers (`WACC & DCF Calculator`, `Corporate Life Cycle Map`, `Post-Class Quiz Card`), `button[aria-label="Back to widgets"]` |
| **`Composer`** (`/learn*`) | Prompt dock | `form[aria-label="Ask a question"]`: scope pill (`Scope: ...`), `textarea#question-input` (`maxlength=2000`), `button[type="submit"]` (`"Send"`) |
| **404 Fallback** (`/learn/does-not-exist`) | Unknown course view | `DiversifiedLogo`, `<h1>` (`Course “does-not-exist” was not found.`), `a[href="/learn"]` (`"Open All Courses Studio"`), `a[href="/#curriculum"]` (`"Browse Curriculum"`) |

---

## 3. PASS 1 — Exhaustive Functional & Interaction Verification (Every Button & Control)

### 1.1 `SiteHeader` & Mobile Sheet (Route `/`)
- [ ] **Scroll state:** At `scrollY = 0`, `header.rex-glass-nav` has `data-scrolled="false"`. Scroll down `> 16px` -> flips to `data-scrolled="true"` with subtle bottom hairline shadow.
- [ ] **Logo link:** Click `a[aria-label="Diversified home"]` -> stays/navigates cleanly to `/`.
- [ ] **Desktop nav links (`1440×900`):** Click `"Curriculum"` (`#curriculum`), `"How it works"` (`#how-it-works`), `"Widgets"` (`#widgets`) -> smooth scroll lands cleanly below the `54px` sticky header (`scroll-mt-[72px]`). Click `"Studio"` (`/learn`) -> navigates to Lesson Studio, then navigate back to `/`.
- [ ] **Desktop CTA pill:** Click `"Start learning"` (`a[href="/learn"]`) in header -> navigates to `/learn`, return to `/`.
- [ ] **`ThemeToggle`:** Click `button[aria-label="Dark mode"]` -> `aria-pressed` flips `false` -> `true`, `html` gains class `dark` and `data-theme="dark"`, `localStorage.getItem("ragbot-theme") === "dark"`. Click again -> returns to light (`aria-pressed="false"`, `html.dark` removed, `data-theme` removed, `localStorage` `"light"`).
- [ ] **Mobile menu (`390×844`):** Verify desktop nav links & desktop `"Start learning"` pill are hidden and `40px × 40px` menu button (`aria-label="Open navigation menu"`) is visible.
- [ ] **Open `#mobile-nav-sheet`:** Click menu button -> `aria-expanded="true"`, `aria-label="Close navigation menu"`, `#mobile-nav-sheet[role="dialog"][aria-modal="true"]` mounts, `document.body.style.overflow === "hidden"`.
- [ ] **Verify every link inside `#mobile-nav-sheet`:**
  - Click `"Curriculum"` -> closes sheet, restores body scroll, jumps to `#curriculum`. Re-open.
  - Click `"How it works"` -> closes sheet, jumps to `#how-it-works`. Re-open.
  - Click `"Widgets"` -> closes sheet, jumps to `#widgets`. Re-open.
  - Verify `"Studio"` (`/learn`), Quick-launch `"Valuation Online"` (`/learn/valuation-online`), Quick-launch `"Corporate Finance"` (`/learn/corporate-finance-online`), and bottom `StudioPillLink` (`"Start learning"` -> `/learn`) all navigate accurately and close the sheet.
- [ ] **Dismiss mechanisms:** Re-open sheet -> click `button[aria-label="Dismiss menu"]` -> closes & returns focus to menu trigger. Re-open -> press `Escape` -> closes & returns focus to menu trigger. Re-open -> resize viewport from `390px` to `820px` (`>= 768px`) -> auto-closes sheet.

### 1.2 Hero Editorial Pitch Pane (Route `/`)
- [ ] **`VisionPill`:** Click `a.rex-vision-pill[href="#curriculum"]` (`"13 Damodaran Courses · 48 Units"`) -> scrolls to `#curriculum`.
- [ ] **Expanding Primary CTA:** Hover `a.rex-cta-primary[href="/learn"]` (`"Start learning"`) at `1440×900` -> pill background expands `+14px` right, circular arrow disc scales `0.5 -> 1` and reveals inverted arrow, label shifts right, sibling `a.rex-cta-secondary` (`"Browse 13 courses"`) translates `+14px` right. Click navigates to `/learn`.
- [ ] **Secondary CTA:** Click `a.rex-cta-secondary[href="#curriculum"]` (`"Browse 13 courses"`) -> scrolls to `#curriculum`.
- [ ] **Capability Rail (all 6 pills):** Click every link in `nav[aria-label="Core studio capabilities"]`:
  - `"RAG Tutor"` -> `#how-it-works`
  - `"WACC & DCF"` -> `#widgets`
  - `"Sensitivity"` -> `#widgets`
  - `"Slide Deck"` -> `#toolkit`
  - `"Quiz Engine"` -> `#toolkit`
  - `"Life Cycle"` -> navigates to `/learn/corporate-life-cycle` (return to `/`)

### 1.3 `HeroStudioPreview` Glass Window & Frosted Dock (Route `/`)
- [ ] **Default WACC state (`#preview-tab-wacc` selected):**
  - `[data-testid="preview-wacc-value"]` displays **`7.91%`**.
  - Implied Firm Value displays **`$2,217M`**.
  - Capital structure bar displays **`Equity E/V (75%)`** and **`Debt D/V (25%)`**.
  - Footer note displays **`After-tax Kd = 4.05%.`**.
  - Titlebar `Open in Studio` link `href === "/learn/valuation-online"`; bottom follow-up reads `"Ask a follow-up in VAL-301"` with `?prompt=`; bottom-right `"Launch full lesson →"` `href === "/learn/valuation-online"`.
- [ ] **All 4 WACC sliders live math + `WACC ≤ g` edge case:**
  - Drag/set `Cost of Equity` (`9.2` -> `12.0`) -> WACC rises to `10.01%`, Implied EV drops to `$1,597M`.
  - Drag/set `Pre-tax Cost of Debt` (`5.4` -> `8.0`) -> After-tax Kd becomes `6.00%`, WACC updates live.
  - Drag/set `Debt Weight` (`25` -> `50`) -> Capital structure bar animates to `Equity E/V (50%)` / `Debt D/V (50%)`.
  - Drag/set `Marginal Tax Rate` (`25` -> `40`) -> After-tax Kd drops, WACC drops, Implied EV rises.
  - **`WACC ≤ g` guard test:** Set `Cost of Equity = 5.0`, `Pre-tax Cost of Debt = 2.0`, `Debt Weight = 70`, `Marginal Tax Rate = 40` -> `[data-testid="preview-wacc-value"]` displays **`2.34%`** and Implied Firm Value cleanly displays **`WACC ≤ g`** (zero `NaN`/`Infinity`!).
  - Click **`Reset`** -> restores `Ke=9.2%`, `Kd=5.4%`, `D/V=25%`, `Tax=25%`, WACC **`7.91%`**, Implied EV **`$2,217M`**.
- [ ] **Corporate Life Cycle tab (`#preview-tab-lifecycle`):**
  - Click `#preview-tab-lifecycle` -> `aria-selected="true"`, `#preview-panel-lifecycle` active, titlebar `Open in Studio` `href === "/learn/corporate-life-cycle"`, left pane updates to `CF-202` prompt/bullets.
  - Default active stage is `04 Mature Stable` (`aria-pressed="true"`), trajectory readout `04 / 05 · Mature Stable`.
  - Click ALL 5 stage buttons in `role="group"[aria-label="Life cycle stages"]` (`Start-Up`, `Young Growth`, `High Growth`, `Mature Stable`, `Decline`) -> verify `aria-pressed` moves, trajectory counter updates `01 / 05` .. `05 / 05`, active violet SVG glow node moves along curve, and all 3 lever cards (`Financing Mix`, `Dividend & Reinvestment`, `Dominant Valuation Lever`) update accurately.
- [ ] **Post-Class Quiz tab (`#preview-tab-quiz`):**
  - Click `#preview-tab-quiz` -> `aria-selected="true"`, `Open in Studio` `href === "/learn/corporate-finance-online"`, `"Try again"` button NOT yet rendered.
  - Click wrong option `a` (`"Book value of equity..."`) -> option `a` turns coral `#ff6369`, option `b` highlights emerald `#3dd68c`, all 3 options set `aria-disabled="true"`, `div[role="status"]` shows **`Not quite. `** + rationale, `"Try again"` button appears. Clicking `c` while graded is ignored.
  - Click **`Try again`** -> resets selection, removes status banner and `"Try again"`, unlocks all 3 options (`aria-disabled="false"`).
  - Click correct option `b` (`"Market value of equity..."`) -> option `b` highlights emerald, `div[role="status"]` shows **`Correct. `** + rationale.
  - Click **`Try again`**, then click wrong option `c` (`"Equal 50/50 weights..."`) -> verifies wrong-state grading on option `c`, then click **`Try again`** to leave clean.
- [ ] **Interactive vertical split handle (`1440×900`):**
  - Locate `div[role="separator"][aria-label="Resize preview panes"]` (`aria-valuenow="48"`).
  - Pointer drag right -> `aria-valuenow` increases up to `68`, titlebar pill reads `Split 68% · 32%`, floating HUD pill appears during drag.
  - Pointer drag left -> `aria-valuenow` clamps at `32`, titlebar pill reads `Split 32% · 68%`.
  - Double-click handle -> resets immediately to `48` (`Split 48% · 52%`).
  - Keyboard on focused handle: `ArrowRight` (`52`), `ArrowLeft` (`48`), `End` (`68`), `Home` (`32`), `Enter` (`48`), `ArrowRight` (`52`), `Space` (`48`).
- [ ] **Frosted Studio Dock (`div[role="toolbar"][aria-label="Quick studio preview dock"]`):**
  - Click `"WACC Engine"` -> activates `wacc` tab (`aria-pressed="true"`, glowing sky dot underneath).
  - Click `"Life Cycle"` -> activates `lifecycle` tab (`aria-pressed="true"`, glowing violet dot).
  - Click `"Quiz Drill"` -> activates `quiz` tab (`aria-pressed="true"`, glowing coral dot).
  - Verify 4th dock item (`Studio` link) dynamically updates `aria-label="Launch Post-Class Quiz in full Studio"` and `href="/learn/corporate-finance-online"`; click navigates cleanly.
- [ ] **Preview studio links:** Verify `"Open in Studio"`, `"Ask a follow-up in ..."`, and `"Launch full lesson →"` navigate to `/learn/<slug>` (and `?prompt=` pre-populates `Composer` textarea on `/learn/<slug>`!).

### 1.4 `PrimitivesShowcase` Accordion, Stages 01–04 & Interactive SVG DAG (`#how-it-works`)
- [ ] **Single-open spring accordion (5 triggers):**
  - Default open: `#primitive-trigger-hybrid` (`aria-expanded="true"`, `#primitive-panel-hybrid[data-open="true"]`); all other 4 have `aria-expanded="false"`, `aria-hidden="true"`.
  - Click each trigger `02` -> `03` -> `04` -> `05` -> `01`: verify ONLY one panel is open at a time, chevron rotates `-90deg -> 0deg`, stage pill badge updates (`01 Hybrid retrieval`, `02 Neural reranking`, `03 Strict grounding`, `04 A2UI widget composer`, `05 End-to-end chain`).
- [ ] **Stage 01 (`01 Hybrid retrieval`):**
  - Click all 3 buttons in `role="group"[aria-label="Sample finance retrieval queries"]`:
    - `"WACC weights"` -> `RRF k=60 · 38ms`, top hit `VAL-301 Session 04 · Slide 18` (`Dense 0.94`, `BM25 14.8`).
    - `"Country risk"` -> `RRF k=60 · 41ms`, top hit `VAL-301 Session 03 · Slide 14` (`Dense 0.95`, `BM25 15.4`).
    - `"FCFF vs FCFE"` -> `RRF k=60 · 35ms`, top hit `VAL-301 Session 07 · Slide 06` (`Dense 0.96`, `BM25 16.1`).
- [ ] **Stage 02 (`02 Neural reranking`):**
  - Verify 3 kept candidates (`0.98`, `0.95`, `0.91`) and dropped candidate (`ACC-101`, `0.62 filtered`) shown by default (`aria-pressed="true"` on `"Show dropped candidates"`).
  - Click `"Show dropped candidates"` -> `aria-pressed="false"`, `#rerank-dropped-panel` collapses (`data-open="false"`, `aria-hidden="true"`). Click again -> expands cleanly.
- [ ] **Stage 03 (`03 Strict grounding`):**
  - Default `"On-syllabus query"` (`aria-pressed="true"`), citation `[1]` active (`VAL-301 Session 04 · Slide 18` card highlighted emerald).
  - Click inline chip `"[2]"` (`aria-label="Inspect citation [2]: CF-201 Session 05 Slide 24"`) -> chip `[2]` & card `[2]` both flip `aria-pressed="true"`; chip `[1]` & card `[1]` flip `false`.
  - Click source card `[1]` -> syncs inline chip `[1]` back to active.
  - Click `"Off-syllabus query"` -> renders red-bordered **`Honest Refusal · Out of Corpus`** card for `"What will AAPL stock close at tomorrow?"` (`Peak score: 0.14`, `Gate: τ ≥ 0.80`, `Chunks cited: 0`, `0 hallucinated claims`).
  - Click `"On-syllabus query"` -> restores cited response & cards.
- [ ] **Stage 04 (`04 A2UI widget composer`):**
  - Default `"Base Case"`: `Rating A+`, WACC **`8.36%`** (`Baseline`), Implied EV **`$2.24B`** (`Baseline`), JSON `debtWeight: 0.25`, `taxRate: 0.25`.
  - Click `"High Leverage"`: `Rating BBB`, WACC **`8.02%`** (`-34 bps` emerald), Implied EV **`$2.39B`** (`+$153M` emerald), JSON `debtWeight: 0.45`, `costOfEquity: 10.9`, `costOfDebt: 6.0`.
  - Click `"Low Tax"`: `Rating A+`, WACC **`8.54%`** (`+18 bps` coral), Implied EV **`$2.17B`** (`-$71M` coral), JSON `taxRate: 0.12`, `Kd(1−t) 4.75%`.
- [ ] **Mode switcher (`Stage detail` / `Workflow chain`) & Stage 05 Interactive SVG DAG:**
  - Click `"Workflow chain"` from any stage (or click accordion `05 End-to-end chain`) -> SVG DAG `svg[aria-label="Finance RAG workflow chain diagram"]` mounts with 6 nodes and animated dashed paths.
  - Click ALL 6 `<g>` nodes directly on the SVG canvas (`Student Query`, `Dense Vector`, `BM25 Lexical`, `Neural Rerank`, `Grounded Tutor`, `A2UI Widgets`) -> verify outer glow halo moves to clicked node, connected edges thicken, matching pill button flips `aria-pressed="true"`, and telemetry card updates `stageTag`, `latency`, `Input contract`, `Output contract`, and `Sample payload`.
  - Click ALL 6 accessible node buttons in `role="group"[aria-label="Inspect pipeline nodes"]` -> verify identical sync back to the SVG highlight.
  - Click `"Stage detail"` while on `05 End-to-end chain` -> restores previous detail accordion stage (`lastDetailId`) cleanly!

### 1.5 `ArchitecturePairRow` 2-Up Subgrid Explorer & 3-Layer Stack (`#widgets`)
- [ ] **Tab 1 — `Calculators` (default):**
  - Verify `Market 1.00β` active: `Ke 9.20%`, `WACC 8.17%`, `Implied EV $2,116M`, `D/V 20% · Rf 4.2%`, `Shield −1.03%`.
  - Click `Mature 0.85β` -> `Ke 8.45%`, `WACC 7.09%` (or `7.08%`), `Implied EV $2,617M`, `D/V 30%`, bar widths animate.
  - Click `Growth 1.35β` -> `Ke 10.95%`, `WACC 10.32%`, `Implied EV $1,535M`, `D/V 10%`.
- [ ] **Tab 2 — `Matrices`:**
  - Click `"Matrices"` tab -> 3×3 table mounts; default base cell `WACC 8.5%, g 2.5%` selected (`$2,000M (Base Case)`).
  - Click ALL 9 cells (especially top-right `7.5% / 3.0%` -> **`$2,667M (+33.4% vs base)`** and bottom-left `9.5% / 2.0%` -> **`$1,600M (-20.0% vs base)`**) -> verify `aria-pressed="true"` moves cleanly and `aria-live="polite"` summary updates accurately.
- [ ] **Tab 3 — `Formulas`:**
  - Click `"Formulas"` tab -> equation `EV = FCFF₁ / (WACC − g)` mounts with `FCFF₁` highlighted.
  - Click `"WACC"` -> highlights `WACC` token in equation, updates detail to `WACC · Weighted Average Cost of Capital`.
  - Click `"g"` -> highlights `g` token in equation, updates detail to `g · Stable Perpetual Growth Rate`.
  - Click `"FCFF₁"` -> returns highlight & detail to `FCFF₁`.
- [ ] **Tab 4 — `Quizzes`:**
  - Click `"Quizzes"` tab -> `"Reset"` hidden initially, prompt `"Select an answer for instant Damodaran grading."`.
  - Click `"No — keep leases off-balance-sheet"` -> crimson highlight + `X` icon + `"Not quite — off-balance-sheet leases..."` + `"Reset"` appears.
  - Click `"Yes — convert lease commitments to debt"` -> emerald highlight + `Check` icon + `"Correct — operating leases are contractual debt commitments..."`.
  - Click `"Reset"` -> clears choice, hides `"Reset"`, restores default prompt.
- [ ] **Right Pane — 3-Layer Stack & Editorial Links:**
  - Click `"Expand layers"` -> `aria-pressed="true"`, button label flips to **`"Stack layers"`**, `.rex-stack-stage` sets `data-expanded="true"`, Layer 2 translates `-6%`, Layer 3 translates `-18%`, shadow softens.
  - Click `"Stack layers"` -> collapses (`data-expanded="false"`).
  - Hover `.rex-stack-stage` with mouse (when collapsed) -> layers smoothly float apart on hover.
  - Verify links: `"Open Valuation Studio →"` (`/learn/valuation-online`), `VisionPill` `"A2UI v1.0"` (`/learn/valuation-online`), `"Explore all 13 courses →"` (`#curriculum`).

### 1.6 Toolkit Pane (`#toolkit`), `CurriculumBoard` (`#curriculum`), Closing Pane & Footer (Route `/`)
- [ ] **Toolkit Pane (`#toolkit`):** Click `VisionPill` `"Complete Studio Toolkit"` -> navigates to `/learn` (return to `/`). Confirm all 8 cards render (`6 live engines` copy present).
- [ ] **`CurriculumBoard` (`#curriculum`):**
  - Default tab `"Foundations 3"` selected -> 3 cards (`ACC-101`, `STAT-102`, `FIN-103`).
  - Click `"Corporate Finance 5"` -> 5 cards (`CF-201`, `CF-202`, `CF-301`, `CF-204`, `CF-305`).
  - Click `"Valuation & Investing 5"` -> 5 cards (`VAL-301`, `INV-302`, `VAL-401`, `VAL-304`, `SEM-405`).
  - Verify every card's `"Launch lesson"` link points to its exact `/learn/<slug>` route (test navigating to `/learn/valuation-online` and `/learn/corporate-finance-online`).
- [ ] **Closing Obsidian Pane:**
  - Hover `a.rex-cta-primary-mirror[href="/learn"]` (`"Enter Lesson Studio"`) at `1440×900` -> expands **LEFT** (`-14px`), label shifts left, sibling `"Explore 13 courses"` shifts `-14px` left.
  - Verify `VisionPill` `"Ready in your browser · No setup"` (`/learn`), `"Explore 13 courses"` (`#curriculum`), `"Enter Lesson Studio"` (`/learn`).
- [ ] **Footer (`nav[aria-label="Footer"]` — ALL 15 Links):**
  - Verify `href` and navigation for all 15 footer links:
    - Foundations (3): `/learn/accounting`, `/learn/statistics`, `/learn/foundations-of-finance`
    - Corporate Finance (4): `/learn/corporate-finance-online`, `/learn/corporate-life-cycle`, `/learn/corporate-finance-mba-2025`, `/learn/corporate-finance-exec-2016`
    - Valuation (4): `/learn/valuation-online`, `/learn/investment-philosophies`, `/learn/valuation-mba-2025`, `/learn/standalone-videos`
    - Studio (4): `/learn`, `#curriculum`, `#widgets`, `#how-it-works`

### 1.7 Lesson Studio Routes (`/learn`, `/learn/valuation-online`, `/learn/corporate-finance-online`)
- [ ] **`StudioHeader` Back Home & Course Switcher:**
  - Visit `/learn` -> `select#studio-course-switcher` value is `""` (`"All 13 courses"`), `Composer` scope pill reads `"Scope: All 13 courses"`.
  - Open `select#studio-course-switcher` -> verify 3 `<optgroup>`s + all 13 courses (`ACC-101`..`SEM-405`).
  - Select `"VAL-301 — Valuation Online"` -> URL navigates to `/learn/valuation-online`, left pane header displays `VAL-301` badge, `StarterGallery` shows `Sequential Lesson Units (5)`, `Composer` scope pill updates to `"Scope: Valuation (Online)"`, `Filters` button badge shows **`1`**.
  - Select `"CF-201 — Corp Fin Online"` -> URL navigates to `/learn/corporate-finance-online`, `CF-201` badge + 5 sequential units render.
  - Select `"All 13 courses"` -> URL returns to `/learn`.
  - Click `a[aria-label="Back to Diversified home"]` -> returns to `/`, then go back to `/learn/valuation-online`.
- [ ] **`SyllabusDrawer` & Active Unit Progress Pill (`1440×900`):**
  - Click `button[aria-label="Course syllabus"]` -> `aria-expanded="true"`, `aside[aria-label="Course syllabus"]` opens on `"Course Units"` view showing `VAL-301` (`0/5 done`) and `Overall Progress: 0 / 48 units (0%)`.
  - Click unit 1 checkbox `button[aria-label="Mark WACC & Discounted Cash Flow Foundations complete"]` -> `aria-pressed="true"`, progress updates to `1/5 done` and `1 / 48 units (2%)`, `localStorage["diversified-progress-v1"]` saves `"val-online-01-wacc-dcf"`.
  - Switch drawer tab to `"All 13 Courses"` -> all 13 courses listed under 3 tracks (`VAL-301` shows `1/5`). Click `"Valuation (Online)"` -> switches back to `"Course Units"`.
  - Close drawer via `button[aria-label="Close syllabus"]`; re-open and close via `Escape`.
  - Click Unit `01` (`"WACC & Discounted Cash Flow Foundations"`) in `StarterGallery` -> `activeUnit` activates! At `>= 1280px`, `StudioHeader` displays the center Active Unit pill (`01/05` + `"WACC & Discounted Cash Flow Foundations"` + completion toggle button + `"Next"` button).
  - Click completion toggle inside `StudioHeader` (`aria-label="Mark unit incomplete"` -> flips to `"Mark unit complete"` and back).
  - Click `"Next"` button in `StudioHeader` -> advances `activeUnit` to `02/05` (`"Terminal Value & Sensitivity Analysis"`) and marks Unit `01` complete!
  - Click `button[aria-label="New Session"]` -> clears turns, clears `activeUnit` pill, restores `StarterGallery`.
- [ ] **Split Presets & `ResizableSplitPane` (`1440×900`):**
  - Click `"40/60"` -> `aria-pressed="true"`, `[data-split-ratio="40"]`, `localStorage["diversified-split-ratio"] === "40"`.
  - Click `"50/50"` -> `aria-pressed="true"`, `[data-split-ratio="50"]`.
  - Click `"60/40"` -> `aria-pressed="true"`, `[data-split-ratio="60"]`.
  - Pointer drag `div[role="separator"][aria-label="Resize tutor and widget panes"]` left & right -> clamps strictly to `[25, 75]`, shows dark frosted HUD `{ratio}% · {100-ratio}%` during drag, updates `localStorage["diversified-split-ratio"]`.
  - Double-click separator -> resets to `50` (`50/50`).
  - Click `button[aria-label="Maximize tutor pane"]` -> `[data-pane-maximize="left"]`, right pane & separator hide, button relabels `"Restore split view"`. Click `"Restore split view"` -> returns to split.
  - Click `button[aria-label="Maximize widget pane"]` -> `[data-pane-maximize="right"]`, left pane & separator hide, button relabels `"Restore split view"`. Click `"Restore split view"` -> returns to split.
  - Click `"60/40"` while maximized -> restores split mode AND applies `60/40`.
- [ ] **Right Pane Stage Tabs (`WidgetStageHeader`) & Mobile Pane Tabs (`390×844`):**
  - On desktop: click `button[aria-label="Evidence drawer"]` (`"Sources"`) -> `#evidence-drawer` becomes visible (`hidden=false`), click `"Back to widgets"` (`aria-label="Back to widgets"`) or `"Widgets"` tab -> returns to `Widgets` panel.
  - On mobile (`390×844`): verify `div[role="tablist"][aria-label="Workspace panes"]` shows `"RAG Tutor"` (selected) and `"Widgets & Sources"`. Click `"Widgets & Sources"` -> switches pane cleanly, click `"RAG Tutor"` -> returns cleanly.
- [ ] **`Filters` Toggle & `FilterStrip`:**
  - Click `button[aria-label="Filters"]` -> `aria-expanded="false"`, `section[aria-label="Filters"]` unmounts. Click again -> remounts.
  - Type `"valuation"` in `input#module-search` -> value updates cleanly.
  - Click Source kind pills: `"Slide"` -> `aria-pressed="true"`, `Filters` badge increments (`1` -> `2` on `/learn/valuation-online`), `Composer` scope updates to `"Scope: Valuation (Online) · slides only"`. Click `"Transcript"`, `"Image"`, `"All"`.
  - Click `"Clear filters"` -> clears both module & sourceKind filters, badge disappears, `Composer` scope reads `"Scope: All 13 courses"`.
- [ ] **`Composer` (`form[aria-label="Ask a question"]`):**
  - Empty or whitespace-only (`"   "`) -> `button[type="submit"]` (`"Send"`) is `disabled`.
  - Type `"Test line 1"` -> `"Send"` enables.
  - Press `Shift+Enter` + type `"Test line 2"` -> textarea contains newline (`"Test line 1\nTest line 2"`), form does NOT submit.
  - Press `Enter` (no Shift) -> submits turn and clears textarea back to `""` (`Send` disables again).
  - Type `"Click submit test"` and click `"Send"` button -> submits turn and clears textarea.
  - Click `button[aria-label="New Session"]` -> resets thread cleanly back to `StarterGallery`.
- [ ] **Studio `ThemeToggle`:** Toggle Dark/Light inside `StudioHeader` -> both panes, header, composer, syllabus drawer, and filter strip swap cleanly.

### 1.8 Unknown Course Fallback Route (`/learn/does-not-exist`)
- [ ] Navigate to `/learn/does-not-exist` -> renders centered `#main-content` fallback with `<DiversifiedLogo />` (vertical bars inside icon), `"404 · Unknown course slug"`, `<h1>` **`Course “does-not-exist” was not found.`**.
- [ ] Click `"Open All Courses Studio"` (`a[href="/learn"]`) -> navigates to `/learn`.
- [ ] Return to `/learn/does-not-exist`, click `"Browse Curriculum"` (`a[href="/#curriculum"]`) -> navigates to `/#curriculum`.

---

## 4. PASS 2 — Visual Craft, Rex Palette, Vertical Logo & 4-Viewport Matrix

### 2.1 Rex Token & Computed CSS Verification Table

Inspect computed styles via DevTools / `getComputedStyle(...)`:

| Surface / Scope | Selector | Expected Computed Values | Pass? |
| --- | --- | --- | --- |
| **Light `:root`** | `html:not(.dark)` | `--color-ink: #181d16`, `--color-paper: #f5f5f4`, `--color-muted: #585f55`, `--color-rule: #181d161f`, `--paper: #ffffff`, `--pane-radius: 14px`, `--pane-gap: 6px`, `--pane-inset: 65px` (`>= 56rem`) / `1.5rem` (`< 56rem`) | [ ] |
| **Dark `html.dark`** | `html.dark` / `html[data-theme="dark"]` | `--color-ink: #ececea`, `--color-paper: #10120f`, `--color-muted: #8f968b`, `--color-rule: #ececea24`, `--paper: #10120f` | [ ] |
| **Dark-Scoped Pipeline** | `section#how-it-works.scoped-dark` | Always dark in Light & Dark modes: `background-color: rgb(16, 18, 15)` (`#10120f`), `--pane: #191b18`, `--color-ink: #ececea`, `box-shadow: none` | [ ] |
| **Dark-Scoped Toolkit** | `section#toolkit.scoped-capsules` | Always dark in Light & Dark modes: `background-color: rgb(25, 27, 23)` (`#191b17`), `--pane: #222520`, `--color-ink: #ececea` | [ ] |
| **Dark-Scoped Closing** | `section.scoped-obsidian` | Always obsidian in Light & Dark modes: `background-color: rgb(7, 7, 8)` (`#070708`), `--pane: #111310`, `--color-ink: #ececea` | [ ] |
| **Obsidian Glass Window** | `.rex-glass-window` | `background-color: rgb(13, 17, 23)` (`#0d1117`), `border-radius: 14px`, `backdrop-filter` includes `blur(40px)`, 5-layer elevation shadow, `::after` 1.5px diagonal white sheen rim | [ ] |
| **Pane Architecture** | `.rex-pane` & `.rex-pane-stack` | `.rex-pane` `border-radius: 14px`, `overflow: clip`; `.rex-pane-stack` `gap: 6px`, `padding: 6px` | [ ] |
| **2-Up CSS Subgrid** | `.rex-pair-row > .rex-pane` (`>= 896px`) | `display: grid`, `grid-template-rows: subgrid`, `grid-row: span 2`; bottom editorial headings (`10 interactive A2UI...` and `Three-layer grounded...`) align horizontally! Collapses to 1-col below `896px`. | [ ] |
| **Typography** | `h1`, `body`, `font-mono` | Display: `Inter Tight`, UI: `Inter`, Data/Badges: `JetBrains Mono` with `tabular-nums` on live metrics | [ ] |

### 2.2 Vertical Logo Verification Checklist
- [ ] **All marks carry `data-orientation="vertical"`:** `DiversifiedBarsIcon`, `DiversifiedAppMark` (`data-brand-mark="vertical-app-mark"`), `StudioDeviceIcon`, and `ClosingBrandMark` (`data-brand-mark="closing-app-mark"`).
- [ ] **Strictly vertical side-by-side columns (NEVER horizontal stacked bars):**
  - Left column: sky-cobalt `#8ab0ff`
  - Middle column: violet `#b080f6` with `.diversified-bar-mid-v` resting at `scaleY(0.72)` (`transform-origin: center bottom`) and rising smoothly to `scaleY(1)` on parent hover/focus
  - Right column: vertical linear gradient `#ff8b5d` (coral) -> `#e070b4` (rose)
- [ ] **Stacked vertical lockup (`<DiversifiedLogo orientation="vertical" compact />`)** verified in:
  1. Hero Pitch Pane top-left (`44px` `DiversifiedAppMark` above `"Diversified"`)
  2. Mobile Navigation Sheet (`#mobile-nav-sheet`) top-left
  3. Footer Brand Column
- [ ] **Closing Brand Mark:** Desktop (`>= 1024px`) renders sculptural `ClosingBrandMark` (`116px` `DiversifiedAppMark` inside `144px` glass plinth + iridescent halo); `< 1024px` renders `52px` `DiversifiedAppMark`.
- [ ] **Compact header lockup (`<DiversifiedLogo compact />`):** `54px` `SiteHeader` and `54px` `StudioHeader` render vertical 3-bar icon (`16px`) beside `"Diversified"`; `/learn/does-not-exist` renders `18px` vertical 3-bar icon beside `"Diversified"`.
- [ ] **Zero SVG ID collisions:** Every `<linearGradient>`, `<radialGradient>`, `<clipPath>` ID across the entire DOM is globally unique (`useId()`).

### 2.3 4-Viewport × 2-Theme Responsive Matrix

Test **every route** (`/`, `/learn`, `/learn/valuation-online`, `/learn/corporate-finance-online`, `/learn/does-not-exist`) across all 8 cells below. Assert `document.documentElement.scrollWidth <= window.innerWidth` (**0px horizontal overflow**) in every single cell!

| Viewport | Breakpoint Role | Light Mode (`html:not(.dark)`) | Dark Mode (`html.dark`) | Key Responsive Checks |
| --- | --- | --- | --- | --- |
| **`1440×900`** | Desktop Wide (`>= xl 1280px`) | [ ] 0px overflow · All 5 routes | [ ] 0px overflow · All 5 routes | 12-col Hero, subgrid pair row, 4×2 Toolkit, `ClosingBrandMark` visible, Studio Active Unit pill + Split presets visible |
| **`1190×791`** | Laptop (`>= 1101px`, `< xl`) | [ ] 0px overflow · All 5 routes | [ ] 0px overflow · All 5 routes | 12-col Hero, 3-col Curriculum grid, desktop Split handle + presets visible, zero wrapping collision in `SiteHeader` / `StudioHeader` |
| **`820×1180`** | Tablet Portrait (`>= md`, `< 56rem` / `< lg`) | [ ] 0px overflow · All 5 routes | [ ] 0px overflow · All 5 routes | Desktop `SiteHeader` visible (mobile sheet closed), `--pane-inset: 1.5rem`, `.rex-pair-row` stacks cleanly 1-col, 2×4 Toolkit, Studio shows mobile segmented `"RAG Tutor"` / `"Widgets & Sources"` tabs |
| **`390×844`** | Mobile iPhone (`< md 768px`) | [ ] 0px overflow · All 5 routes | [ ] 0px overflow · All 5 routes | `40px` mobile menu trigger visible, Hero headline scales cleanly without clipping, Curriculum uses horizontal snap strip inside container (zero page overflow), DAG SVG scrolls horizontally inside its own bordered box (zero page overflow), Studio header stays compact, `Composer` textarea uses `16px` font (no iOS zoom) |

### 2.4 Anti-Ditto Brand Purity Check
- [ ] Run across all 5 routes: `/\b(Ghostty|Finder|Safari|Rex)\b/i.test(document.body.innerText)` MUST return **`false`** (0 hits). Every visible string belongs 100% to Diversified / Prof. Aswath Damodaran's finance curriculum.

---

## 5. PASS 3 — Accessibility, WCAG AA Contrast, Reduced Motion, Keyboard-Only & Hydration Audit

### 3.1 Keyboard-Only Traversal (No Mouse Allowed)
- [ ] **Skip link:** Press `Tab` once on `/` and `/learn` -> `"Skip to content"` appears fixed top-left; press `Enter` -> focus moves to `#main-content`.
- [ ] **`SiteHeader`:** `Tab` through Logo -> 4 nav links -> `"Start learning"` -> `ThemeToggle` (`Space` toggles Dark/Light cleanly). At `390×844`: focus mobile menu button -> `Enter` opens `#mobile-nav-sheet` -> focus enters dialog automatically -> `Tab` from last element wraps to first; `Shift+Tab` from first wraps to last; `Escape` closes & restores focus to menu button.
- [ ] **Hero CTAs:** Focus `a.rex-cta-primary` via `Tab` -> high-contrast `2px solid var(--color-ink)` outer ring (`::after`) wraps expanded pill cleanly.
- [ ] **`HeroStudioPreview`:**
  - Tab to active lesson tab -> `ArrowRight` / `ArrowLeft` / `Home` / `End` switches tabs and moves focus with roving `tabIndex`.
  - Tab through all 4 WACC sliders -> `ArrowRight` / `ArrowLeft` increments/decrements values and updates `aria-valuetext`.
  - Tab to center `role="separator"` -> `ArrowLeft` (`-4`), `ArrowRight` (`+4`), `Home` (`32`), `End` (`68`), `Enter` (`48`), `Space` (`48`).
  - Tab into Frosted Studio Dock (`role="toolbar"`) -> `ArrowRight` / `ArrowLeft` / `Home` / `End` moves focus across all 4 items; `Enter` activates.
- [ ] **`PrimitivesShowcase`:**
  - Tab to `#primitive-trigger-hybrid` -> `ArrowDown` / `ArrowUp` / `Home` / `End` moves focus across all 5 accordion headers; `Enter`/`Space` expands focused trigger.
  - Tab to `"Stage detail"` / `"Workflow chain"` -> toggle via `Space`. In `Workflow chain`, tab across all 6 buttons in `Inspect pipeline nodes` -> `Enter` inspects every node.
- [ ] **`ArchitecturePairRow`:**
  - Tab to `Calculators` tab -> `ArrowRight` / `ArrowLeft` / `Home` / `End` cycles `Calculators` -> `Matrices` -> `Formulas` -> `Quizzes`.
  - Operate presets, 3×3 matrix cells, formula variable buttons, quiz options + Reset, and `"Expand layers"` entirely via `Tab` + `Enter`/`Space`.
- [ ] **`CurriculumBoard`:** Tab across 3 track tabs (`Foundations`, `Corporate Finance`, `Valuation & Investing`) and course card `"Launch lesson"` links.
- [ ] **Lesson Studio (`/learn/valuation-online`):**
  - Tab through `StudioHeader`: Home -> Syllabus (`Enter` opens drawer; `Escape` closes) -> Active course `<select>` (`ArrowDown` changes course) -> Split presets (`40/60`, `50/50`, `60/40`) -> Filters -> New Session -> ThemeToggle.
  - Tab to `ResizableSplitPane` separator (`1440×900`): `ArrowLeft` (`-2`), `ArrowRight` (`+2`), `Shift+ArrowLeft` (`-10`), `Shift+ArrowRight` (`+10`), `Home` (`25`), `End` (`75`), `Enter`/`Space` (`50`).
  - At `390×844`: Tab to mobile `"RAG Tutor"` tab -> `ArrowRight`/`ArrowLeft`/`Home`/`End` switches between `"RAG Tutor"` and `"Widgets & Sources"`.
  - Tab to `Composer` `#question-input`: type text -> `Shift+Enter` inserts newline -> `Enter` submits.

### 3.2 `prefers-reduced-motion: reduce` Emulation Audit
Enable reduced motion (`page.emulateMedia({ reducedMotion: 'reduce' })` or Chrome DevTools Rendering -> `prefers-reduced-motion: reduce`):
- [ ] `.rex-stagger-in` elements: `animationName === "none"`, `opacity === "1"`, `filter === "none"`, `transform === "none"`.
- [ ] `.rex-chain-edge-flow` (DAG paths) and `.animate-caret`: `animationName === "none"`.
- [ ] `.rex-cta-primary` & `.rex-cta-primary-mirror` hover/focus: **zero 2px shrink glitch** — `clip-path` stays locked at resting pill bounds (`inset(0 14px 0 0 round 999px)` / `inset(0 0 0 14px round 999px)`), `.rex-cta-label` `transform === "none"`, sibling `.rex-cta-secondary` `transform === "none"`.
- [ ] Frosted Studio Dock items on hover: stay flat (`transform === "none"` — `motion-reduce:hover:translate-y-0`).
- [ ] `.diversified-bar-mid-v` & `.rex-stack-stage` hover transforms disabled (`transitionProperty === "none"` / `transitionDuration <= 0.001s`).

### 3.3 WCAG AA Contrast Verification
Verify contrast ratios (`>= 4.5:1` body/small text, `>= 3.0:1` large display / UI icons):
- [ ] Light mode muted ink (`#585f55`) on pane (`#f0f0ef`) and white (`#ffffff`) -> `>= 5.8:1`
- [ ] Dark mode muted ink (`#8f968b`) on pane (`#191b18`) and paper (`#10120f`) -> `>= 5.7:1`
- [ ] `.rex-glass-window` secondary text (`#a6b0bc`) on `#10151d` / `#161b22` -> `>= 7.5:1`
- [ ] `.scoped-dark` (`#10120f`), `.scoped-capsules` (`#191b17`), `.scoped-obsidian` (`#070708`): muted copy (`#a7aea4`, `#a4adb8`, `#b4bbb0`) -> `>= 6.5:1`
- [ ] Active/disabled `Composer` Send button, focus rings (`2px solid var(--color-ink)` / `#8ab0ff`), and quiz grading banners (emerald/crimson) legible in BOTH Light and Dark themes.

### 3.4 Zero Console Errors, Zero Hydration Warnings & Persistence Audit
- [ ] **Clean console across all 5 routes in BOTH Light & Dark modes:**
  - `0` uncaught `pageerror` exceptions.
  - `0` React hydration warnings (`Hydration failed`, `did not match`, `Expected server HTML`).
  - `0` unexpected `console.error` calls (ignore only expected offline `/api/rag/api/corpus/facets` fetch error when FastAPI is stopped).
- [ ] **Theme hard-reload persistence:** Switch to Dark mode -> hard reload (`location.reload()`) on `/` and `/learn/valuation-online` -> `THEME_INIT_SCRIPT` applies `html.dark` + `data-theme="dark"` pre-paint with **zero white flash** and `ThemeToggle` renders `aria-pressed="true"`.
- [ ] **Split-ratio hard-reload persistence:** On `/learn/valuation-online` (`1440×900`), click `"60/40"` -> hard reload -> `[data-split-ratio="60"]` and `"60/40"` `aria-pressed="true"` persist immediately.
- [ ] **Course progress cross-route persistence:** Mark 1 unit of `VAL-301` complete in `SyllabusDrawer` -> hard reload -> progress stays `1/5`. Navigate to `/` -> switch `CurriculumBoard` to `"Valuation & Investing 5"` -> `VAL-301` card shows `1 / 5 done`, filled progress bar, and button text flipped from `"Launch lesson"` to **`"Continue course"`**!

### 3.5 Paste-and-Run Browser Diagnostic Script (DevTools / Playwright `page.evaluate`)

Run this snippet on every route × viewport × theme combination (and once with `prefers-reduced-motion: reduce`):

```js
(() => {
  const vw = window.innerWidth;
  const sw = document.documentElement.scrollWidth;
  const overflowPx = Math.max(0, sw - vw);

  // 1. Find any element extending past viewport right edge
  const offenders = overflowPx > 0
    ? [...document.querySelectorAll("*")].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.right > vw + 1;
      }).slice(0, 10).map((el) => ({
        tag: el.tagName,
        cls: String(el.className).slice(0, 60),
        right: Math.round(el.getBoundingClientRect().right),
      }))
    : [];

  // 2. Heading hierarchy (landing "/" and 404 fallback require exactly 1 <h1>; studio workspace uses <h2> pane heads)
  const headings = [...document.querySelectorAll("h1,h2,h3,h4,h5,h6")]
    .filter((h) => h.getClientRects().length > 0)
    .map((h) => ({ level: Number(h.tagName[1]), text: h.textContent?.trim().slice(0, 50) }));
  const h1Count = headings.filter((h) => h.level === 1).length;
  const isStudioRoute = location.pathname.startsWith("/learn") && !(document.body.innerText || "").includes("was not found");
  const h1Ok = isStudioRoute ? h1Count <= 1 : h1Count === 1;

  // 3. Vertical brand mark geometry & unique SVG defs IDs
  const verticalSvgs = [...document.querySelectorAll('svg[data-orientation="vertical"]')];
  const barChecks = verticalSvgs.map((svg) => {
    const rects = [...svg.querySelectorAll("rect")].filter((r) => {
      const w = parseFloat(r.getAttribute("width") || "0");
      const h = parseFloat(r.getAttribute("height") || "0");
      return w > 0 && h > 0 && w <= 12 && h >= 8;
    });
    const allVertical = rects.length >= 3 && rects.every((r) => parseFloat(r.getAttribute("height")) > parseFloat(r.getAttribute("width")));
    const distinctX = new Set(rects.map((r) => r.getAttribute("x"))).size >= 3;
    return { mark: svg.dataset.brandMark || "bars-or-device", barCount: rects.length, allVertical, distinctX };
  });
  const defIds = [...document.querySelectorAll("svg defs [id]")].map((n) => n.id);
  const duplicateDefIds = defIds.filter((id, i) => defIds.indexOf(id) !== i);

  // 4. Unlabeled visible interactive elements
  const interactive = [...document.querySelectorAll('a[href],button,input,select,textarea,[role="tab"],[role="separator"]')];
  const unlabeled = interactive.filter((el) => {
    if (el.getClientRects().length === 0) return false;
    const label = el.getAttribute("aria-label") || el.getAttribute("title") || el.textContent?.trim() || "";
    const labelledBy = el.getAttribute("aria-labelledby");
    const forLabel = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent?.trim() : "";
    return !label && !labelledBy && !forLabel;
  }).map((el) => ({ tag: el.tagName, id: el.id, role: el.getAttribute("role"), cls: String(el.className).slice(0, 50) }));

  // 5. Anti-Ditto brand purity check
  const dittoMatches = (document.body.innerText || "").match(/\b(Ghostty|Finder|Safari|Rex)\b/gi) || [];

  // 6. Core Rex CSS tokens
  const cs = getComputedStyle(document.documentElement);
  const tokens = {
    theme: document.documentElement.classList.contains("dark") ? "dark" : "light",
    colorInk: cs.getPropertyValue("--color-ink").trim(),
    colorPaper: cs.getPropertyValue("--color-paper").trim(),
    colorMuted: cs.getPropertyValue("--color-muted").trim(),
    paneRadius: cs.getPropertyValue("--pane-radius").trim(),
    paneGap: cs.getPropertyValue("--pane-gap").trim(),
    paneInset: cs.getPropertyValue("--pane-inset").trim(),
  };

  // 7. Reduced-motion check
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const activeAnimations = reducedMotion
    ? [...document.querySelectorAll(".rex-stagger-in,.rex-chain-edge-flow,.animate-caret")]
        .filter((el) => getComputedStyle(el).animationName !== "none")
        .map((el) => el.className)
    : [];

  return {
    url: location.pathname,
    viewport: `${vw}x${window.innerHeight}`,
    overflowPx,
    offenders,
    h1Count,
    h1Ok,
    headingCount: headings.length,
    verticalSvgCount: verticalSvgs.length,
    barChecksFailed: barChecks.filter((b) => !b.allVertical || !b.distinctX),
    duplicateDefIds,
    unlabeledInteractiveCount: unlabeled.length,
    unlabeled,
    dittoMatches,
    tokens,
    reducedMotion,
    reducedMotionViolations: activeAnimations,
    ALL_CLEAR:
      overflowPx === 0 &&
      h1Ok &&
      barChecks.every((b) => b.allVertical && b.distinctX) &&
      duplicateDefIds.length === 0 &&
      unlabeled.length === 0 &&
      dittoMatches.length === 0 &&
      activeAnimations.length === 0,
  };
})();
```

**Required output on EVERY route × viewport × theme:** `ALL_CLEAR: true`.

---

## 6. 12-Attribute Rubric Final Scorecard

Fill in after completing **PASS 1**, **PASS 2**, and **PASS 3**. Target: **>= 9.0 / 10 average**, **0** P0/P1 defects, **ALL** gates green.

| # | Rubric Attribute | Pass 1 (Func) | Pass 2 (Visual) | Pass 3 (A11y/Sys) | Score (1–10) | Evidence / Notes |
| --- | --- | :---: | :---: | :---: | :---: | --- |
| 1 | **Organic Ink/Paper Palette & Scoped Dark Showcases** | ☐ | ☐ | ☐ | `/10` | |
| 2 | **Vertical Brand Identity & Rex Vision Palette (`#8ab0ff` / `#b080f6` / `#ff8b5d->#e070b4`)** | ☐ | ☐ | ☐ | `/10` | |
| 3 | **Architectural Pane Geometry (`14px` / `6px` / CSS `subgrid`)** | ☐ | ☐ | ☐ | `/10` | |
| 4 | **Hero Glass Studio Preview & Frosted Dock Interactivity** | ☐ | ☐ | ☐ | `/10` | |
| 5 | **Primitives Spring Accordion & Interactive SVG RAG DAG** | ☐ | ☐ | ☐ | `/10` | |
| 6 | **2-Up A2UI Widget Explorer & 3-Layer Hover-Lifting Stack** | ☐ | ☐ | ☐ | `/10` | |
| 7 | **Lesson Studio Chrome (`StudioHeader`, `ResizableSplitPane`, `Composer`, `SyllabusDrawer`)** | ☐ | ☐ | ☐ | `/10` | |
| 8 | **4-Viewport × 2-Theme Responsiveness (`0px` Overflow)** | ☐ | ☐ | ☐ | `/10` | |
| 9 | **WCAG AA Contrast & Typography Craft (Inter Tight / Inter / JetBrains Mono)** | ☐ | ☐ | ☐ | `/10` | |
| 10 | **Keyboard-Only Navigation, Focus Traps & ARIA Semantics** | ☐ | ☐ | ☐ | `/10` | |
| 11 | **Motion Polish & `prefers-reduced-motion: reduce` Compliance** | ☐ | ☐ | ☐ | `/10` | |
| 12 | **Hydration Cleanliness, Persistence, Anti-Ditto & M4–M8 Conflict Safety** | ☐ | ☐ | ☐ | `/10` | |

### Defects Found & Resolved Log

| ID | Severity (`P0`/`P1`/`P2`) | Route / Viewport | Control / Selector | Repro & Root Cause | Fix Verified (Pass 1/2/3)? |
| --- | --- | --- | --- | --- | --- |
| `—` | `—` | `—` | `—` | *None recorded yet* | ☐ |

### Final Merge Readiness Sign-Off

- [ ] **Automated Suite:** `typecheck`, `lint`, `vitest`, `next build` all green
- [ ] **M4–M8 Conflict Gate:** `git diff --name-only origin/main...HEAD` has 0 forbidden paths
- [ ] **PASS 1 Complete:** Every single button, link, slider, tab, accordion, SVG node, separator, select, and composer action verified
- [ ] **PASS 2 Complete:** All 4 viewports × 2 themes × 5 routes verified with `0px` overflow, exact Rex tokens, vertical logos, and 0 Anti-Ditto hits
- [ ] **PASS 3 Complete:** Keyboard-only traversal, `prefers-reduced-motion: reduce`, WCAG AA contrast, `localStorage` persistence, and 0 hydration/console errors verified
- [ ] **VERDICT:** `MERGE READY` / `BLOCKED` — Reviewer: `________________` · Timestamp: `________________`
