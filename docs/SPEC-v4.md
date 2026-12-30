# Diversified v4 — Locked Product & Architecture Specification

- **Version:** `4.0` (Locked Implementation Specification — GitHub Issue `#120`, Parent Roadmap `#111`)
- **Status:** `LOCKED — IMPLEMENTATION-READY` (Zero open design questions; all 5 Pillar Technical Design Records `#115`–`#119`, all 82 Wave 1–3 critic findings, all 8 Chief Architect cross-TDR reconciliations, and all 40 Wave 4 Red-Team audit findings across 11 independent critics — 122 blocking issues total — resolved and verified against the live v3.2 codebase)
- **Authoritative Spec Cutover Policy:** [`SPEC.md`](../SPEC.md) remains the authoritative **v3.2** specification of the currently shipped system until the final Documentation Cutover Slice (**Slice 7**) lands after v4 passes full `./scripts/verify.sh`, `pnpm --dir web test:pictures`, Playwright E2E, and live `eval/tutor_exam` gates. Likewise, `GLOSSARY.md`, `docs/adr/0001..0004`, and all code/test files remain untouched until implementation slices execute so v3.2 CI stays 100% green today. All ready-to-apply amendments live verbatim in Sections 3–4 below.
- **Pilot-First Rollout Strategy:** Prove every v4 pillar end-to-end on the **13-Lesson Pilot Proof Slice** — **Class 1 Accounting (12 Lessons: `1_00_preview` through `1_06a_financial_ratios_illustrations`) + Lesson `4_13_hurdle_rates_weights_and_wacc`** — before scaling deterministically across Classes 2–7 (all **163 Lessons** / **489 Widgets**; see Section 11).

---

## 1. Header, Status & Cross-TDR Reconciliation Register

### 1.1 Hard Repository Guardrails (Non-Negotiable)

Every line of v4 code and content MUST preserve all repository guardrails enforced by `tests/test_boundaries.py` and `scripts/check_guardrails.py`:

1. **`core/domain/` purity:** Imports ONLY Python stdlib + `pydantic` (zero framework, DB, provider, or web imports). Every domain Pydantic v2 model sets `ConfigDict(extra="forbid")`.
2. **`core/finance/` purity & zero LLM arithmetic:** `core/finance/` imports ONLY Python stdlib. Every number shown to a Learner is computed deterministically in Python (`core/scene/`, `core/finance/`) or a parity-tested TypeScript mirror (`web/src/lib/scene/`, `web/src/lib/finance/`) — never inside an LLM prompt.
3. **`labs/` isolation & Pinecone exclusion:** `labs/` reaches the LLM and retrieval ONLY through `classroom/` and protocol ports (`agent.ports`, `retrieval.ports`), NEVER imports `assessment`, `pinecone`, or provider SDKs, and Core-8 `content/datasets/real_world_lab_library.json` stays strictly `pinecone_excluded: true` (never indexed in Pinecone or `05_local.idx`).
4. **Adapter isolation:** `pinecone` is imported ONLY in `retrieval/adapters/pinecone_store.py`. Provider SDKs (`openai`, `anthropic`, `pydantic_ai.providers`, `pydantic_ai.models`) appear ONLY in `agent/adapters/` or `retrieval/adapters/`.
5. **Zero-AI assessment & mastery:** Everything in `assessment/` and `api/assessment.py` NEVER imports `agent`, `retrieval`, or `labs`. Everything in `mastery/` NEVER imports `agent`, `retrieval`, `labs`, or web packages.
6. **Zero new runtime dependencies:** `@a2ui/*`, `a2ui-agent-sdk`, `pydantic-evals`, and chart/state/ORM libraries remain strictly banned in `scripts/check_guardrails.py`.
7. **300-LOC core-path ceiling:** No core-path `.py` file inside `APP_PACKAGES` exceeds `300` lines (`<= 300` LOC enforced by `tests/test_boundaries.py`).
8. **Next.js 16 `cacheComponents: true`:** `web/next.config.ts` sets `cacheComponents: true`; NEVER export `runtime` or `dynamic` from any App Router file.
9. **SPEC Laws 1–12 & Law 12 AST Ban:** Zero gamification tokens (streaks, badges, points, leaderboards, countdown timers) anywhere in UX copy or `core/domain/`, `labs/`, `mastery/`, `api/` ASTs.
10. **Additive migrations only:** Next SQL migration is **`migrations/014_v4_ecosystem.sql`** `[NEW]`; v1/v2/v3 rows and existing `CHECK` constraints remain intact with 100% SQLite 3 + Neon Postgres parity.

### 1.2 Chief Architect Cross-TDR Reconciliation Register (8 Locked Resolutions)

Where individual Wave 1–3 TDRs (`#115`–`#119`) made locally reasonable choices that intersected at system boundaries, the following **8 binding Chief Architect decisions** supersede any earlier draft wording and govern all downstream slices:

| # | Conflict Surface | Locked v4 Resolution | Supersedes |
|---|---|---|---|
| **R-01** | **Database Migration File Split vs Single Additive `014`** | Consolidate all three additive v4 schema units into ONE atomic migration **`migrations/014_v4_ecosystem.sql`** `[NEW]` owned exclusively by **Slice 1 (Foundation)** before parallel Wave A slices fan out. Eliminates `tests/test_migrations.py` merge conflicts across parallel agents while keeping SQLite 3 + Neon Postgres DDL 100% identical and leaving v1/v2/v3 rows untouched. | Per-PR `014`/`015`/`016` split across `#116`/`#117`/`#118` |
| **R-02** | **`LeanBreakdown6` Wire Schema & `_LithosJsonSchemaTransformer`** | Adopt `#119`'s programmatically verified wire-decoupled `LeanBreakdown6` (`verify_119.py`): `StrEnum` for `BreakdownFmt` (18 values, intentionally omitting `"$bigs"` so breakdowns stay on `"$big"`/`"$m"`/`"$b"`), `BreakdownUnsignedFmt`, `BreakdownTone`, and `BreakdownToneRule` (internal breakdown models never pass through `generate_ts_types.py`, while `FormulaDisplayFmt` in `core/domain/formulas.py` uses `Literal[...]` for clean TS unions), `BreakdownName = Annotated[str, BeforeValidator(_coerce_name)]`, list bounds documented in `Field(description=...)` and enforced in Layer 2/5 (so 100% of structurally typed payloads reach `@breakdown_tutor.output_validator`), plus `_LithosJsonSchemaTransformer` rewriting Draft-2020-12 `"const"` → `{"type": ..., "enum": [v]}` and stripping `minItems`/`maxItems`/`pattern` (`7,069 B`, `76 props <= 80`, `23 $defs`, `depth 5 <= 5`, `0` residual keywords). | Earlier `#116` `Field(pattern=...)` + `min_length`/`max_length` on wire models |
| **R-03** | **Combined Scene Engine Hardening (15 Rules)** | Merge all `11` Layer 1–4 engine/validator rules from `#116` with the `4` edge-case rules verified in `#119` (`yr` sign parity in `text.py`/`text.ts`, `TimelineView` `0.0 <= rate <= 2.0` & `int(count) - first + 1 <= 12` + `blocks.tsx` `useDomain`/`fitFormat`, `ReceiptView` `role="minus" >= 0`, `blocks.tsx` `r.text()`, `towers.tsx` unique key & `0==0` balance, non-blank `BreakdownCard`). | Partial 11-rule list in `#116` |
| **R-04** | **Save Confirmation Bar Timing (WCAG 2.2.1)** | Adopt `#119`'s **persistent inline confirmation bar** (`Saved to your Notebook · [ Add a note ] · [ Open ] · [ × ]`, `role="status"`, `motion-reduce:transition-none`, every button `min-h-[44px]`, `×` `min-w-[44px]`) with **ZERO auto-dismiss timer**. Closes strictly on `×`, `Escape`, or step navigation. | `#118`'s 8-second auto-dismiss timer |
| **R-05** | **WACC Recall Notation, Parsons Tiles & Stage 4 View** | Adopt `#119`'s critic-hardened WACC recall specs: zero raw ASCII `w_e`/`w_d` underscores in learner UI (uniform `E/(D+E)` and `D/(D+E)` everywhere); Stage 2 Parsons uses 3 slots + 5 syntactically parallel tiles `<= 14` chars (`Market E/(D+E)`, `Market D/(D+E)`, `Kd × (1 − t)`, `Pre-Tax Kd`, `Book E/(D+E)`) with `flex-wrap`, `min-h-[44px]`, `aria-pressed`, and `aria-live="polite"`; Stage 3 Trap enforces strictly 1 flaw/card across 3 variants; Stage 4 Transfer is locked to **`receipt`** on **Disney · Nov 2013 (NYU Stern Session 13)** using full `Scene` with `%2` precision and SPEC §6.5 printed-component reconciliation (`eq = round(0.8842 * 0.0852 * 10000) / 10000`, `dt = round(0.1158 * 0.0375 * (1 - t) * 10000) / 10000`, `total = eq + dt` → `7.53% + 0.28% = 7.81%` at `t=36.1%`, `7.53% + 0.34% = 7.87%` at `t=21.1%`). | `#117` draft `w_e`/`w_d` Cloze & `"Book Value Weights"` tile |
| **R-06** | **Atomic 5-File `Picture → Widget` Cutover Placement** | Execute the complete 5-file lockstep `Picture → Widget` guardrail cutover (`web/src/copy/bannedJargon.json` updating `"widget"`, `"live-widgets"`, and adding `formula\|fra\|sw` to `raw-content-id`, `agent/plain_language.py`, `classroom/wording.py`, `tests/test_plain_copy.py`, `web/src/copy/jargon.test.ts` incl. L70 & L350) plus all 12 real learner-facing `"picture"` copy files in **Slice 1 (Foundation)** so every parallel feature slice (`#115`–`#119`) writes canonical `Widget` copy immediately with zero cross-slice jargon-test collisions. | Deferring rename to `#116` or `#120` |
| **R-07** | **Unified Lean `SaveWidgetPayload` Contract** | `VisualPane`/`VisualStageBar` emits `{ source_kind: "lesson_widget" \| "breakdown_widget", lesson_id: SessionId, step_index, turn_id, scene, control_positions }`. `useSaveWidget.ts` `[NEW]` uses `scene` locally only for `cleanControls()` dedupe canonicalization and strips `scene`/math completely from `SaveWidgetRequest` (`extra="forbid"`, using `control_positions` consistently everywhere), guaranteeing 100% server-side recomputation via `core/scene/snapshot.py` `[NEW]`. | `#116` draft passing client `computed_outputs`/`takeaway` |
| **R-08** | **Verified Repo Paths & CLI Commands** | Enforce exact live repo paths and CLI flags throughout all slices: `content/concept_tags.json` (not `content/curriculum/concept_tags.json`), `tests/test_check_guardrails.py` (not `tests/test_guardrails.py`), `tests/test_dev_traces_telemetry.py` (not `tests/test_dev_telemetry.py`), `tests/test_scene.py` (not `tests/test_scene_parity.py`), `docs/adr/0003-hybrid-tiered-beginner-retrieval-and-corpus-pipeline.md`, `python -m retrieval.cli ingest` / `build-index` / `eval` / `eval-beginner` (no `sync` subcommand), and `python -m eval.tutor_exam --rehearse` / `--quick` (no `check-rules` subcommand). | Minor typos in Wave 1/2 sub-TDRs |

---

## 2. Product Vision, v4 Laws & Non-Goals

### 2.1 Diversified v4 Product Vision

> **Someone who has never read a balance sheet opens a lesson on their phone, plays with a calm financial-model Widget, sees how the idea works before meeting its formula, asks a patient Tutor that can draw an instant interactive Breakdown backed by Prof. Damodaran's exact notes, builds real-company recall in their Formula Vault, and keeps their own Saved Widgets in a quiet Notebook.**

Diversified v4 keeps Prof. Aswath Damodaran's seven-class curriculum (**163 Lessons**), his sequence, and his reasoning. It removes all **1,124** embedded YouTube lecture clips (**489** per-step clips + **635** `"Also in this lecture"` `more` extras) so every Step has **4 focused elements** — (1) one plain-English idea, (2) one interactive **Widget** with a single clear thing to try, (3) an optional earned **Formula Card** on Steps 2–3 (and collapsed on 4 specific 3-formula Step 1s), and (4) one instant-feedback question — surrounded by a grounded Tutor capable of synthesizing constrained **Breakdown Widgets** and a calm, single-column **Notebook** (`/notebook`) unifying **Saved Widgets**, **Formula Vault**, and active **Worth Another Look** recall.

### 2.2 The Twelve Laws (v4 Revision — Laws 1–12 Remain Supreme)

Every change that breaks any of the 12 Laws does not ship:

1. **One idea per step.** If the summary needs the word `"and"`, it is two steps.
2. **Story, then idea, then name — and only then the formula.** The Learner meets the concrete everyday thing in Step 1 with zero finance acronyms, plays with the Widget, and earns the formal equation and its symbol (`EBIT`, `ROIC`, `WACC`) only AFTER seeing the mechanism (`SPEC §7.2` v4). `simpler` ("Explain it simpler") stays 100% acronym-free on ALL Steps 1–3.
3. **The Widget explains. The words point at it.** If the text still works with the Widget removed, the Widget is decoration. Every Widget uses the calm, lightness-staggered editorial palette with non-color redundancy in every view (WCAG 1.4.1).
4. **At most two controls in a Lesson Widget; at most one control in a Breakdown Widget or Stage 4 Transfer Micro-Widget.** One is always better.
5. **At most three numbers in a paragraph** (including Short Test prompts, Tutor prose, and Breakdown takeaways). Round figures unless exact audited precision is the point.
6. **Every wrong answer teaches.** A wrong choice reflects a real beginner misconception, and its reply corrects that exact misconception without saying `"Correct!"`, `"Incorrect"`, or `"Great job"`.
7. **Nothing waits for a model except answering a question or building an on-demand Breakdown Widget.** Lessons, Lesson Widgets, Formula Cards, Formula Vault active recall (all 4 stages + discrimination), Short Tests, Worth Another Look, Saved Widgets, and Real-World Labs work with every AI provider switched off.
8. **There are no dead ends.** Zero removed video timestamps (`~MM:SS`), zero broken YouTube embeds, zero stuck review queues, zero offline data loss; on every screen and in every failure, a working next action exists.
9. **If it looks like a dashboard, it is wrong.** Zero KPI tile grids, zero multi-widget walls, zero 2-column card walls, zero duplicate course progress bars inside `Notebook`. One focal task or Widget at a time inside a single centered reading column (`max-w-[760px]`).
10. **Never make them feel stupid. Never flatter them either.**
11. **Never state a real-world figure we cannot trace** to the lecture, its slides, `real_statements.json`, `damodaran_2026.json`, or audited FY2025/FY2026 Core-8 filings in `real_world_lab_library.json`. Made-up numbers belong to made-up businesses (like the fixed clinic).
12. **No streaks, badges, points, leaderboards, or countdowns.** Finishing and understanding are the rewards. Never demote earned `solid` mastery on a missed check; never show countdown dates or timers.

### 2.3 Key v3.2 → v4 Spec Adjustments (`SPEC.md` Deltas Prepared for Slice 7)

| `SPEC.md` Section | v3.2 Behavior | Locked v4 Behavior |
|---|---|---|
| `§1`, `§2`, `§4.2`, `§5.2`, `§13.1` | 5 elements per step including YouTube `StepClip` (`35–170s`) + WrapUp `"Also in this lecture"` (`StepLesson.more`). | **Zero YouTube / zero `more`:** 4 elements per step (`opening`, `Widget`, optional earned `FormulaCard`, `question`); professor authority lives on grounded Tutor citations (`title` + non-video `locator` + cleanliness-gated `excerpt` in `SourcesSheet`). |
| `§4.4` | `/progress` ("What you can do now") with 3-tile KPI header & 2-col layout; 4th `History` pill on `/history`. | **`Notebook` (`/notebook`)** with strictly **3 top-nav items** (`Lessons`, `Notebook`, `Value`), single-column 3-tab switcher (`Saved Widgets` \| `Formula Vault` \| `Worth Another Look`), 308 redirects from `/progress*` and `/map*`, legacy `/history` reachable via Account menu. |
| `§6.1`, `§6.3` | Term `"Picture"`, high-saturation v3 colors; Tutor never builds a visual. | Canonical learner term **`Widget`**; calm CVD-staggered editorial palette (432 WCAG + 90 CVD verified) + full-view non-color cues; Tutor may synthesize constrained **`LeanBreakdown6` Breakdown Widgets** (`<= 1` control, zero LLM arithmetic). |
| `§7.2`, `§7.4`, `§10` | Blanket ban on all finance acronyms (`EBIT`, `ROIC`, `WACC`); `9.2%` pilot real-company Short Tests; missing Short Test demotes `solid → introduced`. | **Earned progressive acronym allowlist** (Step 1 & `simpler` stay 0-acronym; Steps 2–3 earn symbols with `lesson_words.json` glosses; `PP&E`/`10-K`/`FY20xx`/`YoY`/`bps`/bare tickers permanently banned in prose); **`>= 60%` audited real-company Short Tests** (`41/65 = 63.1%` in pilot, `<= 3` numbers/prompt, zero hand math); **non-demoting `solid` Mastery** + active inline recall clearing Worth Another Look. |
| `§8.3`, `§8.5`, `§14` | Everyday `tutor` + deep `tutor_deep`; `CAREFUL_A_DAY = 30`. | Adds `AskKind = "breakdown"` + sibling `breakdown_tutor` (`Flash` explicit / `Kimi medium` `lost_twice`), soft daily caps `BREAKDOWNS_A_DAY = 40` and `CAREFUL_BREAKDOWNS_A_DAY = 8`, full-course cost `$4.71–$8.62` (inside `$4–$9`), worst-case daily cap `$4.19/day <= $4.50/day`. |

### 2.4 Non-Goals, Anti-Requirements & Out-of-Scope Boundaries

- **Explicitly Out of Scope for v4:** Native mobile apps, voice tutoring, certificates/diplomas, social feeds/comments, multi-professor catalogs, free-text/LaTeX equation typing inputs, LLM-generated recall questions or LLM grading of formulas, KaTeX/MathJax/Recharts/D3/Zustand/Redux/ORM runtime dependencies, bulk Classes 2–7 slide OCR/ASR re-embedding during the pilot phase, and client-side arithmetic or client-authored widget specs persisted to DB.
- **Anti-Requirements (AST/CI-Blocked):** Zero YouTube iframes, URLs, or clip components (`Guardrail 10`); zero `export const runtime`/`dynamic` in App Router; zero implicit `OPENAI_API_KEY` sniffing; zero silent mock fallbacks; zero Law 12 gamification tokens (`streak`, `leaderboard`, `badge`, `xp_points`, `countdown`, `timer_seconds`) anywhere in `core/domain/`, `labs/`, `mastery/`, `api/`.

---

## 3. Canonical Domain Glossary Delta (`GLOSSARY.md` v4)

Ready-to-apply replacements and additions for [`GLOSSARY.md`](../GLOSSARY.md) (applied in **Slice 1** for `Widget`/`Breakdown` and completed in **Slice 7** for full v4 cutover; unchanged entries `Learner`, `Class`, `Lesson`, `Goal`, `Real-World Lab`, `Anchor Company`, `Decision Brief` remain intact):

```markdown
**Step**:
One idea in a **Lesson**: a short plain-English explanation, one interactive **Widget** with a single thing to try, an optional earned formula card once the idea is clear, and one question with instant feedback. The first starts from everyday life with zero finance acronyms, the second names the idea and its formula, and the third applies it to real companies.
_Avoid_: Rung, beat, ladder, clip

**Tutor**:
The patient AI teacher beside every **Step**. It sees the page, the **Widget**'s current control positions, and any active **Breakdown**, answers in plain English backed by Prof. Damodaran's lecture notes, slides, and exhibits, and can build a focused **Breakdown** widget when asked or when a **Learner** is stuck twice. The words of a **Lesson** are written beforehand, so nobody ever waits for the **Tutor** to begin.
_Avoid_: Chatbot, assistant, agent

**Widget**:
An interactive visual with at most two controls (one is better) inside a **Step** or Tutor **Breakdown**, so the **Learner** sees how one amount changes another before meeting the finance label for it. Replaces the v3 learner term "Picture"; internal code and schemas continue to call it a `scene` (`core/domain/scene_cards.py:Scene`, rendered by `SceneView`).
_Avoid_: Picture (in learner copy), visual, dashboard, chart, applet, simulation

**Breakdown**:
A constrained, interactive sub-**Widget** (at most one control, compiled server-side from `LeanBreakdown6` into a standard `Scene` with zero LLM arithmetic) generated on demand by the **Tutor** when a **Learner** taps "Break this down" or gets stuck twice on a **Step**. Lives inside the **Widget** stage switcher beside the **Lesson** **Widget** without cluttering the page.
_Avoid_: Custom chart, AI widget, modal popup, second dashboard

**Saved Widget**:
A self-contained snapshot of a **Lesson** **Widget** or Tutor **Breakdown** saved by a **Learner** to their **Notebook**, storing its immutable visual specification, the **Learner**'s control positions, server-recomputed deterministic outputs, and an optional plain-text note.
_Avoid_: Bookmark, Pin (reserved for Formula Vault), Snapshot, Saved Scene, Artifact

**Formula Vault**:
The section inside **Notebook** where formulas formally introduced in completed **Steps** are gathered automatically for zero-typing active spaced recall ("Remember the formula": Cloze, Faded Parsons assembly, single-flaw Broken-Formula Trap, interleaved discrimination, and paired real-company Transfer micro-widgets).
_Avoid_: Formula Library, Cheat Sheet, Formula Deck, Unlocked Formulas

**Notebook**:
The **Learner**'s personal single-column workspace (`/notebook`) organized into three quiet tabs shown one at a time: **Saved Widgets**, **Formula Vault**, and **Worth Another Look**. Replaces the v3 `/progress` page; never a dashboard, score grid, or multi-panel wall.
_Avoid_: Hub, Dashboard, Progress page, Library, Workspace, Portfolio, Analytics

**Short Test**:
Five optional questions at the end of a **Lesson** (at least 60% grounded in audited real-company scenarios in v4, with at most three numbers per prompt and zero hand arithmetic). The **Tutor** takes no part in it. Passing counts as finishing the **Lesson**; missing a question never demotes previously earned `solid` mastery.
_Avoid_: Quiz, mastery test, assessment, exam

**Concept Map**:
How concepts lead to one another from Accounting through The Corporate Life Cycle, together with the **Learner**'s current mastery, formula recall state, and active misconceptions. The backend uses it inside the unified spaced-recall scheduler to decide what is **Worth Another Look** and which earlier question appears at the end of a **Lesson**. It has no page of its own.
_Avoid_: Skill tree, knowledge graph, syllabus chart

**Worth Another Look**:
The calm active-recall tab inside **Notebook** listing due concepts and formulas (ordered by active misconceptions, overdue formulas, and faded concepts), paired with quiet disclosures for finished goals (**What you can do now**) and **Decision Briefs**. Every due item can be completed inline to clear immediately — with no timer, score, or penalty.
_Avoid_: Refresh queue, flashcards, daily review, streak, decay queue, review backlog
```

---

## 4. Architecture Decision Records — v4 Amendments (Ready-to-Apply)

All four amendments below append cleanly to the existing ADR files in `docs/adr/` during **Slice 7** (leaving `docs/adr/0001..0004` unchanged until cutover).

### 4.1 ADR-0001 v4 Amendment (`docs/adr/0001-a2ui-wire-semantics-native-renderer.md`)

> ## Amendment 2 (Diversified v4): Constrained Runtime Breakdown Synthesis (`LeanBreakdown6`)
>
> **Status:** Accepted (amends v3 Amendment; bans on `@a2ui/*`, `a2ui-agent-sdk`, chart/state libraries, and LLM arithmetic remain permanently enforced).
>
> **Context:** The December 2026 v3 amendment eliminated runtime visual generation because synthesizing full 16-view `Scene` objects (320+ JSON Schema properties, Black-Scholes curves, scatter plots, drag-sort interactions) risks brittle rendering, high latency, and arithmetic drift. In v4, learners who tap **"Break this down"** or stall twice on a step (`lost_twice`) benefit from isolating the single underlying mechanism interactively.
>
> **Decision:** Reopen runtime Widget synthesis **strictly** for Tutor **Breakdown Widgets** behind four non-negotiable walls:
> 1. **Wire-Decoupled Restricted Grammar (`LeanBreakdown6`):** `core/domain/scene_breakdown.py` `[NEW]` permits only 6 low-failure deterministic views (`bars`, `bridge`, `towers`, `receipt`, `cards`, `timeline`), **`<= 1` control** (`slider`, `switch`, `pick`, honoring Law 4), `<= 8` derived formulas, `StrEnum` format allowlists (`BreakdownFmt` 18 values; `BreakdownUnsignedFmt` 14 values on `receipt`), `BeforeValidator(_coerce_name)`, and 19 safe expression functions (banning `each`, `irr`, `rand`, `gauss`, `npdf`, `ncdf`, `nq`, `call`, `put`, `sd`, `median`, `at`, `exp`, and `ln`). List bounds live in descriptions and Layer 2/5 validation so 100% of structurally typed payloads enter `@breakdown_tutor.output_validator` cleanly (`7,069 B`, `76 props <= 80`, `23 $defs`, `depth 5 <= 5`, `0` `const`/`pattern`/`minItems`/`maxItems` under `_LithosJsonSchemaTransformer`).
> 2. **Zero LLM Arithmetic & 7-Layer Verification:** Every displayed number evaluates deterministically via hardened Python `core/scene/expr.py` and parity-tested TS `web/src/lib/scene/expr.ts`. Server Layers 2–4 verify control sensitivity, SPEC §6.5 exact printed-rounding reconciliation, Law 5 (`<= 3` numbers/paragraph), progressive abbreviation gating, and ungrounded literal exclusion across `<= 50` control stops before emission.
> 3. **Single Native Renderer:** Validated `BreakdownScene` compiles server-side via `core/domain/scene_breakdown_compile.py::breakdown_to_scene()` `[NEW]` into canonical `Scene` (`task=None`) and renders inside the existing `SceneView.tsx` wrapped in `SceneErrorBoundary.tsx` `[NEW]` with zero new runtime dependencies.
> 4. **Zero-Regression Routine Isolation & Guaranteed Fallback:** Routine turns remain on `RoutineTutorOutput` (`1,798 B / 9 props`). If a breakdown fails validation after Layer 5 pre-repair and at most 1 `ModelRetry`, the server degrades cleanly to `breakdown=None`, scrubs EN/HI/ES visual pointers from `say`, and delivers clean prose — never raising `UnexpectedModelBehavior`. Authored Lesson Widgets (all 163 lessons, 16 views) stay 100% build-time static.

### 4.2 ADR-0002 v4 Amendment (`docs/adr/0002-lithosai-tiered-inference-and-native-event-streaming.md`)

> ## Amendment 3 (Diversified v4): Sibling `breakdown_tutor`, Status Phase Streaming, Telemetry Isolation & Cost Gates
>
> **Status:** Accepted (extends v3 Amendment; LithosAI-primary `NativeOutput` over `agent.run_stream_events()`, logged fallback chain, zero `OPENAI_API_KEY` sniffing, and `model_calls` telemetry remain unchanged).
>
> **Decision:**
> 1. **Split Sibling Agent (Architecture B):** Everyday `classroom_tutor` (`classroom/tutor.py`) uses `NativeOutput(RoutineTutorOutput, strict=True)` (`1,798 B / 9 props`). Dedicated sibling `breakdown_tutor` (`classroom/breakdown_tutor.py` `[NEW]`) uses `NativeOutput(BreakdownTutorOutput, strict=True)` with `retries=1`, `UsageLimits(request_limit=5, tool_calls_limit=2)`, dedicated cacheable system prompt `classroom/prompts/breakdown_v1.md` `[NEW]` (`prompt_version="breakdown_v1"`), and `_LithosJsonSchemaTransformer` (`agent/adapters/profiles.py` `[NEW]`) rewriting `"const"` → `{"type": ..., "enum": [v]}` and stripping unsupported keywords if Slice 0 live probe requires it.
> 2. **Tiered Breakdown Routing & Tight Per-Attempt Budgets:** Explicit `"Break this down"` (`AskKind="breakdown"`) routes to Flash (`call_site="tutor"`, `reasoning_effort="none"`, `max_tokens=2400`, `timeout_s=18.0` so 2 attempts fit `DEADLINE_S=40s`) unless already `lost_twice`. Automatic `lost_twice` (and explicit breakdown when `lost_twice`) routes to Kimi (`call_site="tutor_deep"`, `reasoning_effort="medium"`, `max_tokens=4096`, `timeout_s=40.0` so 2 attempts fit `DEADLINE_S=90s`). Breakdowns are unconditionally suppressed (`breakdown=False`) on `upset=True` and all Real-World Lab Steps 1–4 (`AskedPage.allow_breakdown=False`).
> 3. **Hard Daily Breakdown Caps (`classroom/limits.py`):** Add soft caps `BREAKDOWNS_A_DAY = 40` (downgrades to prose `classroom_tutor`) and `CAREFUL_BREAKDOWNS_A_DAY = 8` (downgrades Kimi breakdown to Flash breakdown), preserving SPEC §14 full-course cost (`$4.71–$8.62`) and SPEC §8.5 worst-case adversarial daily cost (`$4.19/day <= $4.50/day`).
> 4. **5-Frame SSE Contract Preserved:** Keep the exact 5 frames (`ack`, `status`, `delta`, `final`, `error`). `agent/adapters/event_stream.py` evaluates `ClassroomDeps.read_status(raw_json)` independently of `partial != shown` so `StatusFrame("Building a breakdown widget…")` fires once `"breakdown"` JSON starts; `ModelResponseRejectedEvent` emits `DeltaFrame(say=[])` + `StatusFrame("Refining the breakdown widget…")`.
> 5. **`/dev/traces` Cache & SLA Isolation:** `api/dev_telemetry.py` + `api/dev_telemetry_gates.py` `[NEW]` group `_turn2plus_cache_stats()` by `(session_id, prompt_version)` and evaluate dedicated breakdown gates (`breakdown_p50_ttft <= 1500ms`, `breakdown_p90_latency <= 4500ms`, `breakdown_first_attempt_valid >= 90%`) separately from routine `tutor` SLA gates.

### 4.3 ADR-0003 v4 Amendment (`docs/adr/0003-hybrid-tiered-beginner-retrieval-and-corpus-pipeline.md`)

> ## Amendment 2 (Diversified v4): Zero-Reembed Citation Sanitization, `sheet` Exhibits & `4_13` OCR Backfill
>
> **Status:** Accepted (extends v3 Amendment; hybrid Pinecone index, local fallback index, strict difficulty limits, and strict Core-8 Lab filing exclusion from Pinecone remain permanently enforced).
>
> **Decision:**
> 1. **Zero-Reembed 4-Point Citation Sanitization (`0` Pinecone Tokens):** Rather than rewriting `retrieval/pipeline/segment.py` or re-embedding 7,248 chunks (~2.5M tokens), enforce non-video citation sanitization across write (`classroom/citations.py::build_source_ref()` `[NEW]`), read (`classroom/asking.py::as_turn()`), claim replay (`classroom/asking.py::parse_cached_turn()` called by `classroom/admission.py:72,132` `admit_ask`/`poll_claim`), runtime prose (`classroom/wording.py::tidy()`), and client render (`web/src/lib/citations.ts` `[NEW]`). Strips all `youtu.be`/`youtube.com` URLs, `prepared/text/` paths, and `~MM:SS`/`[MM:SS]` video timestamps across all 7,248 chunks (including `chunk.lg_pdf_*` and `chunk.lg_webcast_*`) and all legacy Neon rows.
> 2. **Widen Lesson Tutor Search to Indexed `sheet` Exhibits:** Expand `classroom/passages.py::LESSON_SOURCE_KINDS` from `["lecture", "slide"]` to `["lecture", "slide", "sheet"]`, unlocking all **43 indexed `sheet` exhibits** (`14` `damodaran_2026.json` + `29` `real_statements.json`: `KO, NFLX, PTON, TM, TOT, HSBC, RDY, JWN` + 5 Session 5A adjustment exhibits) with clean titles parsed from line 2 `Title:` of `chunk.text_for_embedding` (`retrieval/pipeline/enrich.py:41-43`, 100% present). `lab_guide` stays excluded from Lesson search and Core-8 `real_world_lab_library.json` stays `pinecone_excluded: true` (loaded solely via pure `core/company_data.py` `[NEW]` for Labs, Short Tests, and Stage 4 Transfer micro-widgets).
> 3. **Two-Stage Excerpt Cleanliness Gate & Pilot `4_13` In-Repo Backfill:** Add `SourceRef.excerpt: str | None = Field(default=None, max_length=460)` gated deterministically by `clean_excerpt()` (rejecting `lab_guide`, PUA, `\ufffd`, `\xad`, `[A-Za-z]![A-Za-z]`, `~~...~~`, `[a-z]J[a-z]`, HTML, URLs/paths, video timestamps, >50% pipe tables, and unpunctuated ASR walls). Reconstruct all 13 pages of `prepared/text/04-Corporate-Finance-Online/slides/session13.md` in-repo (~5,150 Pinecone sync tokens, keeping `EXPECTED_TOTAL_CHUNKS = 7248`); defer bulk Classes 2–7 OCR/ASR cleanup to post-pilot Wave 2 batches.

### 4.4 ADR-0004 v4 Amendment (`docs/adr/0004-deterministic-cross-class-memory-and-spaced-recall.md`)

> ## Amendment 2 (Diversified v4): Unified Non-Demoting Spaced-Recall Scheduler, Formula Vault & Active `misconception_ledger`
>
> **Status:** Accepted (extends v3 Amendment; test-only `solid` certification, active-recall-only interval expansion, and deterministic `persistence/`-owned `misconception_ledger` remain permanently enforced).
>
> **Decision:**
> 1. **Single Unified Scheduler (`mastery/scheduler.py` `[NEW]`):** Unify `"One from earlier"` (`classroom/warmup.py` + `classroom/visit_memory.py` `[NEW]`), **Worth Another Look** (`mastery/refresh.py`), **Formula Vault** (`mastery/formula_vault.py` `[NEW]`, `mastery/formula_recall.py` `[NEW]`, expanding intervals `(3, 10, 21, 45, 90, 180)` days), and `misconception_ledger` (reading active entries for priority Tier 0 and Stage 3 Trap routing, resolving via `MisconceptionRepository.resolve_for_concept(...)` on active recall pass).
> 2. **Non-Demoting `solid` Rule Everywhere:** Missing a Short Test or active recall check NEVER demotes `solid → introduced` (`core/domain/mastery.py::compute_assessment_transition` and `compute_active_recall_transition`). Earned `solid` stays `solid`, `confidence` drops to `0.35`, `review_stage` resets to `0`, `decay_due_at = now + 3d`, and an `active` misconception is recorded.
> 3. **Inline Active Recall Clearing Worth Another Look:** Enrich `IdeaToRefresh` (returned inside `MasteryOverviewResponse`) with `action_kind: Literal["formula_recall", "step_check"]`, `formula_id`, `formula_symbol`, `due_stage`, `step`, answer-stripped `step_question: RefreshStepQuestion | None`, `has_active_misconception`, `misconception_summary`, and `last_seen_at`. Passing either `POST /api/vault/formulas/{formula_id}/recall/submit` or `PUT /api/classroom/{session_id}/progress` (`{ "answers": { "<step>": idx } }`, omitting `positions` so `is_lone_answer=True`) immediately clears the due item and resolves matching misconceptions.
> 4. **Cycle-Safe Idempotency & Zero-Answer-Leak Decks:** Separate network deduplication (`client_attempt_id UNIQUE`) from scheduled revisit progression (`recall_cycle INTEGER`) inside additive `migrations/014_v4_ecosystem.sql` (`formula_recall_state`, `formula_recall_attempts`), preventing Stage 0 wedges while returning `409 cycle_already_completed` on stale multi-tab races. Keep recall prompts, distractors, and answer keys strictly server-side in `content/formulas/*.json` (never emitted into `web/src/generated/lessons/*.json`).

---

## 5. Pillar 1 — Zero-YouTube Cutover & Grounded Non-Video Citations (`#115`)

### 5.1 Atomic Hard Cutover Inventory

#### Files Deleted (`3` files `[DELETED]`)

| File | Current LOC | Reason |
|---|---:|---|
| `classroom/clips.py` `[DELETED]` | 37 | Sole purpose mapped `SourceRef.chunk_id → StepClip` via `passage_times.json`. |
| `content/lectures/passage_times.json` `[DELETED]` | 4,160 entries | Video timestamp lookup only consumed by `classroom/clips.py`. |
| `web/src/components/player/Clip.tsx` `[DELETED]` | 127 | `ClipButton` and `ClipFrame` (`youtube-nocookie.com/embed` + `youtube.com/watch`). |

*Retained offline asset:* `transcripts/INDEX.csv` stays untouched (internal ingestion metadata for `retrieval/pipeline/acquire.py:165`; never shipped to `web/`).

#### Exact Backend, Retrieval, Tooling & Docs Refactorings

| File | Exact Symbols / Lines Modified |
|---|---|
| `core/domain/steps.py` | Delete `StepClip` (L39–45), `LessonStep.clip` (L60), `LessonExtra` (L64–70), `StepLesson.more` (L85). Keep `LessonStep.sources: list[SourceRef] = Field(default_factory=list, max_length=3)` (always `[]` in v4 authored steps). |
| `core/domain/retrieval.py` | Add `excerpt: str \| None = Field(default=None, max_length=460)` to `SourceRef` (`extra="forbid"`, backward-compatible with pre-v4 Neon JSONB). |
| `core/lesson_checks/lesson.py` | Delete `StepClip`/`LECTURES_FILE` imports, `EXTRA_WORDS`/`STEP_CLIP_SECONDS`/`EXTRA_CLIP_SECONDS`, `_check_extras`, `has_clip` parameter, `_check_clip`, and `lesson.more` loop. Add `_check_no_removed_refs(step, notes)` blocking `_REMOVED_YOUTUBE_OR_EXTRA_RE` in all prose & `step.notes`. |
| `core/lesson_checks/facts.py` | Delete `csv`/`Mapping`/`LECTURES_FILE`/`_TIME`/`_SECONDS_IN`/`Lecture`/`CourseFacts.lectures`/`_read_lectures`/`_seconds`. |
| `classroom/models.py` | Remove `StepClip` import and `ClassroomTurn.clip`. |
| `classroom/asking.py` | Replace `clip_for` import with `classroom.citations.sanitize_source_ref`. In `as_turn()`, remove `.model_copy(update={"clip": ...})` and sanitize `turn.sources`. Add `parse_cached_turn(raw_json: str) -> ClassroomTurn` (`json.loads` → `data.pop("clip", None)` → `ClassroomTurn.model_validate(data)` → sanitize `sources`). |
| `classroom/admission.py` | Replace `ClassroomTurn.model_validate_json(...)` at **L72** (`admit_ask`) and **L132** (`poll_claim`) with `parse_cached_turn(...)` so legacy `tutor_turn_claims.turn_json` rows storing `"clip"` never crash with `ValidationError(extra_forbidden)` or leak URLs. |
| `classroom/wording.py` | Extend `_INSIDE_WORDS` inside `tidy()` to strip bare `youtu.be/...`, `youtube(-nocookie)?.com/...`, `[MM:SS]`/`~MM:SS`/range video timestamps, `"watch/play the video/clip"`, and `"see/check/in the extra(s)"`. |
| `classroom/context.py` | Delete L212–213 (`"There is a short clip of the professor explaining this under the picture."`). |
| `classroom/passages.py` | Replace `SPOKEN_OR_SHOWN = ["lecture", "slide"]` with `LESSON_SOURCE_KINDS: list[SourceKind] = ["lecture", "slide", "sheet"]`; move `readable_money` into `classroom/citations.py` `[NEW]` and delegate `_as_passage(hit)` to `build_source_ref(hit.chunk)`. |
| `classroom/prompts/tutor_v4.md` | Add under `# Lines you don't cross`: `- Never mention video clips, timestamps, "also in this lecture", "the extras", or YouTube links. There is no video player.` |
| `retrieval/local/profiles.py` | L38: drop `extra.title for extra in lesson.more` (keep `q.prompt for q in lesson.test`, weight `1`). If the mandatory offline retrieval eval gate detects ANY Recall@5 or MRR drop on `u09`, `q2_07`, `q3_01`, `q6_14`, or overall benchmarks, add `_add(profile, step.notes, 0.5)` inside the `for step in lesson.steps:` loop (L35–37) and re-verify zero regression before merge. |
| `scripts/publish_labs.py` | L45: remove `has_clip=False` argument from `check_step(...)`. |
| `scripts/lesson_files.py` | L23–24 & L82–83: remove `", and the short extras"` and `Also: {extras}` from `_LIST_HEADER` / `_list_entry()`. |
| `scripts/check_guardrails.py` | Add **Guardrail 10 (`check_no_youtube_in_web`)** scanning non-dev, non-test, non-generated `web/src/**` against `YOUTUBE_OR_CLIP_RE` (`youtube-nocookie\|youtu\.be\|youtube\.com\|\b(?:StepClip\|ClipFrame\|ClipButton\|AlsoInThisLecture\|clipBack\|clipElsewhere\|openClip\|closeClip\|forgetClip)\b\|(?:\bstep\|\bturn)\.clip\b`). |
| `docs/writing-lessons.md` | Remove `"clip"`/`"more"` from embedded JSON example (consumed live by `tests/_lesson_helpers.py:16-19`) and remove `passage_times.json` instructions. |

#### Exact Frontend & Non-Lesson Touchpoints (`web/src/`)

| File | Exact Changes |
|---|---|
| `web/src/lib/citations.ts` `[NEW]` | Zero runtime dependencies (type-only imports). Exports `CitedSourceItem`, `SourceEntry`, `sanitizeClientText()`, `normalizeSourceRefs()`, `collectCitedSources()`. Deterministic `key = rawKey \|\| "${sourceKind}::${title}::${locator}"` (no array index, guaranteeing `Thread.tsx` ↔ `SourcesSheet.tsx` key match). |
| `web/src/components/player/useRoomPage.ts` | Delete `StepClip`, `opener`, `clip`, `openClip`/`closeClip`/`forgetClip`. Add `sourcesOpen`, `focusedSourceKey`, `openSources(focusedKey?)`, `closeSources()` (reset on `place` change). |
| `web/src/components/player/Room.tsx` | Remove `data-clip`. Pass `sources`, `sourcesOpen`, `onOpenSources={() => openSources()}` to `<VisualPane>`. Lazily dynamic-import `@/components/studio/SourcesSheet` on first `sourcesOpen === true` (with offline `.catch()` calling `closeSources()` + `say(PLAYER.sourcesUnavailable)`) and mount at `.pl-room` root **outside `.pl-picture`** (fixes mobile Step 4 `display: none` trap). |
| `web/src/components/player/LessonPlayer.tsx`, `WrapUp.tsx`, `Thread.tsx`, `useAsking.ts`, `lesson/TutorMessage.tsx`, `lesson/VisualPane.tsx` | Delete all `ClipButton`, `ClipFrame`, `AlsoInThisLecture`, `StepClip`, `onClip`, `own`, and `useAsking.ts:158` `clip: null`. Wire `onOpenSources={page.openSources}` into `<Thread>` (steps 1–4); `Thread.tsx` renders quiet inline button (`Source · {primary.title}` or `Sources (N) · {primary.title}`) calling `onOpenSources(primary.key)`. `VisualPane.tsx` imports `normalizeSourceRefs` from `@/lib/citations`. |
| `web/src/components/studio/SourcesSheet.tsx` | Re-export helpers from `@/lib/citations`; swap `Video` icon → `Quote` on `SOURCE_KIND_META.lecture`; keep `<aside id={EVIDENCE_DRAWER_ID} role="dialog" aria-modal="true">` + `data-testid="sources-backdrop"`; add `focusedSourceKey` scoping + `"Show all lesson sources (N)"` toggle; `<640px` bottom sheet (`max-h-[75dvh] rounded-t-[20px]`) with 36×4px grab bar, `overscroll-contain`, body scroll lock, `forced-colors:border-[CanvasText]`, `motion-reduce:transition-none`; cap default `<blockquote>` excerpt preview to `<= 240` chars + `"Show full quote"` toggle (`min-h-[44px]`). |
| `web/src/components/landing/TryStep.tsx`, `hero/HeroStoryShowcase.tsx`, `hero/heroStoryData.ts` | Delete `ClipButton`/`ClipFrame`/`clip` prop/state/fallbacks (`heroStoryData.ts:196,296,407`). |
| `web/src/components/labs/PracticePage.tsx`, `Deciding.tsx` | Delete `ClipFrame`/`StepClip`/`onClip`; compute `citedSources` across `[...room.asking.turns, ...room.talk.turns]` and pass `sources={citedSources}` to `<Room>` and `onOpenSources={page.openSources}` to `<Thread>` & `<Deciding>`. Keep SEC `report_url` external link intact. |
| `web/src/copy/player.ts`, `landing.ts`, `legal.ts` | Delete `clip`/`clipBack`/`clipElsewhere`/`more`/`moreNote`/`fromLecture` in `player.ts`; add `sourceLabel`, `sourcesLabel`, `sourcesUnavailable`. Update `landing.ts:41` (`"shares freely online."`). Delete `"Video clips"` section (`legal.ts:60-63`) and `["YouTube", ...]` (`legal.ts:78`). |

### 5.2 Deterministic 163-Lesson Strip & Pre-Deletion Concept-Rehoming (`scripts/strip_v4_youtube.py` `[NEW]`)

1. **Step 0 — Mandatory Pre-Deletion Pilot Concept Rehoming (BEFORE removing `StepLesson.more`):**
   Fold essential Damodaran concepts currently isolated in `more` into `step.notes` strictly within `MOST_NOTES_WORDS = 135` (targeting `<= 134`w):
   - `4_13_hurdle_rates_weights_and_wacc.json`: S1 `notes` adds Bookscape private/undiversified total-beta WACC (`6.6%` diversified vs `10.3%` undiversified) + Baidu `5%` debt materiality rule; S2 `notes` replaces `(see the extras)` with Disney's `$14.3B` book debt → `~$13B` market debt (2.4% coupon vs 3.75% borrowing rate) + `$2.9B` lease PV = `~$16B` total debt.
   - `1_06_financial_ratios.json`: S2 `notes` keeps ROE vs ROIC matching rule explicit (`<= 132`w); S3 `notes` adds Net Debt (`Debt - Cash`, consistency rule) and Current/Quick liquidity ratios (`<= 134`w).
   - `1_05_accounting_inconsistencies.json`: S3 `notes` adds statutory (`21%` federal / `~25%` combined) vs effective vs cash tax rates, NOL carryforwards, and factory-era accounting mismatch (`<= 134`w).
   - Run `uv run python scripts/strip_v4_youtube.py --audit-orphans` across all **33 stale-extra steps** in Classes 2–7 to confirm zero orphaned concepts before writing.
2. **Step 1 — Structural Strip (all 163 `content/lessons/*.json`):** Remove top-level `"more"` and per-step `"clip"`, preserving key order and 2-space UTF-8 JSON with trailing newline.
3. **Step 2 — Exact 44 Stale `step.notes` Cleanups (Verified Live Across All 489 Steps):**
   - **20 parenthetical removals** (`r"\s*\((?:also in|see) the extras?\)"` → `""`): `2_06` s1, `3_02` s3, `3_05` s3, `4_09` s2, `4_10` s1, `4_12` s1, `4_13` s2 *(rehomed)*, `4_17` s1, `4_26` s1, `4_29` s1, `5_01` s1, `5_08` s2, `6_04` s2, `6_18` s1, `6_20` s1, `6_35` s1, `6_37` s3, `7_04` s1, `7_17` s2, `7_19` s1.
   - **1 colon removal:** `5_10` s3 (`": see the extra."` → `"."`).
   - **3 standalone dead-pointer deletions:** `4_09` s1 (`" More in the extras."`), `7_17` s3 (`" His second kind of vulture is in the extras."`), `7_18` s3 (`" The extras say who pushes them."`).
   - **10 exact prose rewrites:** `2_06a` s1, `3_04` s3, `4_11` s1, `4_23` s3 (`"On Bowie (extras): "` → `"On Bowie bonds: "`), `4_25` s3 (`"His other good reasons are in the extras: "` → `"Other reasons: "`), `4_27` s3 (`"; lesson 36's extras own up to the gap.)"` → `"; later notes reconcile the gap.)"`), `5_03` s3 (`"; the first extra compares the ways."` → `"."`), `6_14` s1 (`"(lesson 9, the extras and the test)"` → `"(lesson 9)"`), `6_23` s2, `6_37` s2.
   - **8 trailing `Clip: ...` removals** (`r"\s*Clip:.*$"` → `""`): `1_00` s1/s2, `1_01` s1/s2/s3, `4_00` s2, `4_08` s1, `6_11` s1.
   - **2 stale-clip sentence deletions:** `4_10` s3, `4_34` s3.
4. **Step 3 — Post-Strip Assertions:** `0` `"more"`/`"clip"` keys across 163 lessons; `0 / 489` steps matching `_REMOVED_YOUTUBE_OR_EXTRA_RE`; all `441` untouched non-targeted `step.notes` byte-identical; every `step.notes <= 135` words.

### 5.3 Zero-Reembed Citation Pipeline (`classroom/citations.py` `[NEW]`, `~175` LOC)

`classroom/citations.py` `[NEW]` imports ONLY Python stdlib (`re`) + `core.domain` (`Chunk`, `SourceKind`, `SourceRef`) and is added to the pure `tutor` tuple in `tests/test_boundaries.py:270` (replacing `"clips"`).

- **Course lookup (`_TRACK_NAMES`):** Maps actual `TrackId` slugs (`track.1_accounting` → `"Accounting 101"`, …, `track.7_corporate_life_cycle` → `"Corporate Life Cycle"`) with fallbacks on `chunk.t([1-7])_` and `0([1-7])-[A-Za-z-]+` folder names.
- **Title extraction (`extract_chunk_title`):** Parses line 2 `Title: <title>` from `chunk.text_for_embedding` (100% present across all 7,248 chunks from `retrieval/pipeline/enrich.py:41-43`), stripping `Session N:` / `Class N:` / `Practical Guide:` noise; never falls back to `"The professor's notes"` on `slide`/`sheet`.
- **Non-video locator rules (`format_locator` & `sanitize_source_ref`):**
  - `lecture` (4,160): `"Accounting 101 · Session 2"` (zero `~MM:SS`, zero `youtu.be`).
  - `slide` (1,840): `"Corporate Finance · Slide 6"` / `"Slides 3–4"` (zero `prepared/text/...`).
  - `sheet` (43 = `29` `real_statements.json` [`KO, NFLX, PTON, TM, TOT, HSBC, RDY, JWN` + 5 Session 5A exhibits] + `14` `damodaran_2026.json`): `"Accounting 101 · Company financial statement"` / `"Accounting 101 · Session 5A exhibit"` / `"Finance Foundations · Damodaran Data (2026)"` (zero `.json` or `!`).
  - `lab_guide` PDF (`chunk.lg_pdf_*`, 47): `"Practice Guide · Page 1"`.
  - `lab_guide` webcast (`chunk.lg_webcast_*`, 1,158): `"Practice Guide · <clean webcast title>"` (strips `~MM:SS-MM:SS` & `youtu.be`).
- **Two-Stage Deterministic Excerpt Cleanliness Gate (`clean_excerpt(text, source_kind) -> str | None`):**
  - **Pre-gate:** Returns `None` unconditionally for `source_kind == "lab_guide"` (1,205 chunks; clean `title` + `locator` still render).
  - **Stage A:** Applies `readable_money()`, unwraps `<u>...</u>`, strips markdown headings/bold/backtick bullets, computes raw pipe-table density before whitespace collapse.
  - **Stage B (any match → `None`):** PUA `[\ue000-\uf8ff]`, `\ufffd`, soft hyphen `\xad`, mid-word `!` (`[A-Za-z]![A-Za-z]`), strikethrough `~~[^~]+~~`, PDF `J`-ligatures (`[a-z]J[a-z]`), raw HTML tags (`<br>`, `<table>`, `<tr>`, `<td>`, `<div>`, `<span>`), URLs/paths (`https?://`, `youtu.be/`, `prepared/text/`), inline/range video timestamps (`[MM:SS]`, `~MM:SS`, `MM:SS-MM:SS`), `> 50%` pipe-table lines, unpunctuated `lecture` ASR walls (`>= 120` chars with 0 `[.!?]` or `< 1` terminator per `260` chars), or `< 45` alphanumeric chars.
  - **Stage C:** Truncates cleanly at `<= 420` chars (preferring sentence boundary `>= 240`, else word boundary + `"…"`).
  - **Empirically verified pass rates across all 7,248 chunks:** Pilot Class 1 `lecture` **291/291 (100%)**, Pilot Class 1 `sheet` **29/29 (100%)**, Pilot `4_13` `lecture` **19/19 (100%)**, All `sheet` **43/43 (100%)**, Pilot Class 1 `slide` **75/131 (57.3%; 100% of gated are numeric `|` tables)**, `4_13` `slide` **1/13 pre-backfill → 9–11/13 post-backfill**.

### 5.4 Pilot `4_13` (`session13.md`) In-Repo OCR Backfill

Zero `.pdf` files exist in the repo. Reconstruct all 13 pages of `prepared/text/04-Corporate-Finance-Online/slides/session13.md` deterministically from three audited **in-repo** sources: (1) existing `session13.md` page structure, (2) clean transcript `transcripts/05_corporate_finance_online/14_hurdle-rates-x.md`, and (3) `content/lessons/4_13_hurdle_rates_weights_and_wacc.json` (Disney `7.81%` WACC / `8.52%` Ke / `3.75%` pre-tax Kd / `36.1%` marginal tax / `2.40%` after-tax Kd / `11.58%` debt ratio / `$14.3B` book → `~$13B` market debt + `$2.9B` leases; Tata Motors `12.15%`; Baidu `12.42%`; Bookscape `6.57%` vs `10.30%`).
- **Hard invariants:** Preserve exact 13 `<!-- page 1 -->`..`<!-- page 13 -->` markers, `>= 60` alnum chars per page so `EXPECTED_TOTAL_CHUNKS = 7248` (`tests/test_retrieval_invariants_91.py:46,220,223`) stays unchanged, and **0** PUA / `\ufffd` / `\xad` / `[A-Za-z]![A-Za-z]` / `~~...~~` / `[a-z]J[a-z]` / `<br>` tokens.
- **Sync cost:** Rebuild and verify the local index offline matching `scripts/verify.sh:46-47` (`RAGBOT_OFFLINE=1 uv run python -m retrieval.cli ingest && RAGBOT_OFFLINE=1 uv run python -m retrieval.cli eval && RAGBOT_OFFLINE=1 uv run python -m retrieval.cli eval-beginner`), then sync ONLY the 13 changed chunks to Pinecone (`uv run python -m retrieval.cli ingest --dry-run` → `uv run python -m retrieval.cli ingest`, **~5,150 tokens**, 0.05% of 10M monthly quota).

### 5.5 Pillar 1 Rejected Alternatives

- *Re-embedding all 7,248 chunks in Pinecone to clean locators:* Rejected (~2.5M tokens, still leaves historical Neon rows dirty).
- *Keeping `"Also in this lecture"` text accordions without clips:* Rejected (violates Laws 1 & 9; genuinely isolated concepts are rehomed into `step.notes` and Pillar 3 `StepFormula` cards).
- *Adding static citations to `LessonStep.sources`:* Rejected (violates Laws 1, 5, 9; keeps Steps clean while Tutor turns cite sources on demand).
- *Keeping `~MM:SS` timestamps in `locator`/`excerpt`:* Rejected (violates Law 8 — learners hunt for a removed player).

---

## 6. Pillar 2 — Adaptive A2UI Sub-Widget Breakdown Protocol (`#116` + `#119`)

### 6.1 Wire-Decoupled `LeanBreakdown6` Schema (`core/domain/scene_breakdown.py` `[NEW]`, `<= 245` LOC)

`core/domain/scene_breakdown.py` `[NEW]` imports ONLY Python stdlib (`enum`, `re`, `typing`) and `pydantic`. Zero framework, DB, provider, or web imports; zero `dict[str, Any]`; zero Law 12 tokens.

**Critical `pydantic_ai==2.80.0` Wire-Decoupling Invariant:**
In `pydantic_ai==2.80.0`, Pydantic model validation on `NativeOutput(BreakdownTutorOutput, strict=True)` executes **before** `@breakdown_tutor.output_validator`. Therefore, `LeanBreakdown6` uses `StrEnum` (`$defs` deduplication), `BeforeValidator(_coerce_name)` (coercing `"TaxRate"`/`"Bad-Id"` to snake_case instead of rejecting via `Field(pattern=...)`), `mode="before"` format-alias coercion, and documents list bounds in `Field(description=...)` while enforcing all range/length/count/tail/balance invariants in **Layer 2 (`core/scene/validate.py` `[NEW]`) + Layer 5 pre-repair (`classroom/breakdown_repair.py` `[NEW]`)**. Result: **100%** of structurally typed JSON payloads enter `@breakdown_tutor.output_validator` cleanly, guaranteeing graceful `breakdown=None` degradation on retry 2 with **zero `UnexpectedModelBehavior`**.

```python
"""Constrained runtime breakdown Widget wire contract (LeanBreakdown6)."""

from __future__ import annotations

from enum import StrEnum
import re
from typing import Annotated, Literal

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, field_validator


class BreakdownUnsignedFmt(StrEnum):
    USD = "$"
    USD1 = "$1"
    USD2 = "$2"
    USD_BIG = "$big"
    USD_M = "$m"
    USD_B = "$b"
    PCT = "%"
    PCT1 = "%1"
    N = "n"
    N1 = "n1"
    N2 = "n2"
    X1 = "x1"
    X2 = "x2"
    YR = "yr"


class BreakdownFmt(StrEnum):
    USD = "$"
    USD1 = "$1"
    USD2 = "$2"
    PLUS_USD = "+$"
    PLUS_USD1 = "+$1"
    USD_BIG = "$big"
    USD_M = "$m"
    USD_B = "$b"
    PCT = "%"
    PCT1 = "%1"
    PLUS_PCT = "+%"
    PLUS_PCT1 = "+%1"
    N = "n"
    N1 = "n1"
    N2 = "n2"
    X1 = "x1"
    X2 = "x2"
    YR = "yr"


class BreakdownTone(StrEnum):
    BLUE = "blue"
    GREEN = "green"
    RED = "red"
    AMBER = "amber"
    VIOLET = "violet"
    SLATE = "slate"


class BreakdownToneRule(StrEnum):
    BLUE = "blue"
    GREEN = "green"
    RED = "red"
    AMBER = "amber"
    VIOLET = "violet"
    SLATE = "slate"
    AUTO = "auto"


_FMT_ALIASES: dict[str, str] = {
    "pct": "%", "percent": "%", "usd": "$", "dollars": "$",
    "x": "x1", "times": "x1", "years": "yr", "year": "yr",
}
_VALID_FMT = frozenset(m.value for m in BreakdownFmt)
_VALID_UNSIGNED_FMT = frozenset(m.value for m in BreakdownUnsignedFmt)


def _normalize_fmt(raw: object, *, unsigned: bool = False) -> object:
    if isinstance(raw, StrEnum):
        raw = raw.value
    if not isinstance(raw, str):
        return raw
    cleaned = raw.strip()
    mapped = _FMT_ALIASES.get(cleaned.lower(), cleaned)
    if unsigned and mapped.startswith("+"):
        mapped = mapped[1:]
    allowed = _VALID_UNSIGNED_FMT if unsigned else _VALID_FMT
    return mapped if mapped in allowed else ("$" if unsigned else "n")


def _coerce_name(raw: object) -> object:
    if not isinstance(raw, str):
        return raw
    s = re.sub(r"([a-z0-9])([A-Z])", r"\1_\2", raw.strip())
    s = re.sub(r"[^A-Za-z0-9_]+", "_", s).lower().strip("_")
    if not s or not s[0].isalpha():
        s = f"v_{s}" if s else "v_0"
    return s[:24]


BreakdownName = Annotated[str, BeforeValidator(_coerce_name)]


class _BreakdownModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class BreakdownSlider(_BreakdownModel):
    type: Literal["slider"] = "slider"
    id: BreakdownName
    label: str
    min: float
    max: float
    step: float
    start: float
    fmt: BreakdownFmt = BreakdownFmt.N

    @field_validator("fmt", mode="before")
    @classmethod
    def _clean_fmt(cls, value: object) -> object:
        return _normalize_fmt(value)


class BreakdownSwitch(_BreakdownModel):
    type: Literal["switch"] = "switch"
    id: BreakdownName
    label: str
    start: bool = False


class BreakdownPickOption(_BreakdownModel):
    value: BreakdownName
    label: str


class BreakdownPick(_BreakdownModel):
    type: Literal["pick"] = "pick"
    id: BreakdownName
    label: str
    options: list[BreakdownPickOption] = Field(description="2 to 4 choices (validated in Layer 2).")
    start: BreakdownName


BreakdownControl = Annotated[
    BreakdownSlider | BreakdownSwitch | BreakdownPick,
    Field(discriminator="type"),
]


class BreakdownValue(_BreakdownModel):
    id: BreakdownName
    formula: str


class BreakdownSayRule(_BreakdownModel):
    when: str | None = None
    text: str


class BreakdownBar(_BreakdownModel):
    label: str
    value: str
    tone: BreakdownToneRule = BreakdownToneRule.BLUE


class BreakdownBarsView(_BreakdownModel):
    kind: Literal["bars"] = "bars"
    items: list[BreakdownBar] = Field(description="2 to 6 bars (validated in Layer 2).")
    fmt: BreakdownFmt = BreakdownFmt.USD

    @field_validator("fmt", mode="before")
    @classmethod
    def _clean_fmt(cls, value: object) -> object:
        return _normalize_fmt(value)


class BreakdownBridgeStep(_BreakdownModel):
    label: str
    value: str


class BreakdownBridgeView(_BreakdownModel):
    kind: Literal["bridge"] = "bridge"
    start: BreakdownBridgeStep
    moves: list[BreakdownBridgeStep] = Field(description="1 to 5 moves (validated in Layer 2).")
    end_label: str
    fmt: BreakdownFmt = BreakdownFmt.USD

    @field_validator("fmt", mode="before")
    @classmethod
    def _clean_fmt(cls, value: object) -> object:
        return _normalize_fmt(value)


class BreakdownPart(_BreakdownModel):
    label: str
    value: str
    tone: BreakdownTone = BreakdownTone.BLUE


class BreakdownTower(_BreakdownModel):
    label: str
    parts: list[BreakdownPart] = Field(description="1 to 4 parts (validated in Layer 2).")


class BreakdownTowersView(_BreakdownModel):
    kind: Literal["towers"] = "towers"
    towers: list[BreakdownTower] = Field(description="1 to 3 towers (validated in Layer 2).")
    fmt: BreakdownFmt = BreakdownFmt.USD
    balance: bool = False

    @field_validator("fmt", mode="before")
    @classmethod
    def _clean_fmt(cls, value: object) -> object:
        return _normalize_fmt(value)


class BreakdownReceiptLine(_BreakdownModel):
    label: str
    value: str
    role: Literal["plus", "minus", "total", "sub"] = "plus"


class BreakdownReceiptView(_BreakdownModel):
    kind: Literal["receipt"] = "receipt"
    heading: str
    lines: list[BreakdownReceiptLine] = Field(description="2 to 6 lines; minus lines must evaluate >= 0.")
    fmt: BreakdownUnsignedFmt = BreakdownUnsignedFmt.USD

    @field_validator("fmt", mode="before")
    @classmethod
    def _clean_fmt(cls, value: object) -> object:
        return _normalize_fmt(value, unsigned=True)


class BreakdownCard(_BreakdownModel):
    title: str
    big: str | None = None
    lines: list[str] = Field(default_factory=list, description="Up to 3 short lines.")
    tone: BreakdownTone = BreakdownTone.BLUE
    win: str | None = None


class BreakdownCardsView(_BreakdownModel):
    kind: Literal["cards"] = "cards"
    cards: list[BreakdownCard] = Field(description="2 to 3 cards (validated in Layer 2).")


class BreakdownTimelineView(_BreakdownModel):
    kind: Literal["timeline"] = "timeline"
    count: str
    first: Literal[0, 1] = 1
    value: str
    rate: str | None = None
    fmt: BreakdownFmt = BreakdownFmt.USD
    unit: str = "Year"
    total_label: str | None = None

    @field_validator("fmt", mode="before")
    @classmethod
    def _clean_fmt(cls, value: object) -> object:
        return _normalize_fmt(value)


BreakdownView = Annotated[
    BreakdownBarsView
    | BreakdownBridgeView
    | BreakdownTowersView
    | BreakdownReceiptView
    | BreakdownCardsView
    | BreakdownTimelineView,
    Field(discriminator="kind"),
]


class BreakdownScene(_BreakdownModel):
    title: str
    controls: list[BreakdownControl] = Field(default_factory=list, description="0 or 1 control (Law 4).")
    values: list[BreakdownValue] = Field(default_factory=list, description="Up to 8 derived formulas.")
    view: BreakdownView
    say: list[BreakdownSayRule] = Field(description="1 to 3 takeaway rules.")


class BreakdownTutorOutput(_BreakdownModel):
    say: list[str] = Field(description="1 to 3 short plain-language paragraphs (Law 5: <= 3 numbers/paragraph).")
    breakdown: BreakdownScene | None = None
    next_questions: list[str] = Field(default_factory=list, description="0 to 2 natural follow-up prompts.")
    cited_chunk_ids: list[str] = Field(default_factory=list, description="Exact chunk_ids cited from <lecture_passages>.")
```

#### Empirically Verified Strict-Schema Compilation (`pydantic==2.14.4`, `pydantic_ai==2.80.0`)

| Model & Transformer | `strict` | Minified JSON Bytes | Approx Tokens | Props | `$defs` | Depth | Residual (`const`/`pattern`/`minItems`/`maxItems`) | Missing `addlProps:false` / `{}` |
|---|---:|---:|---:|---:|---:|---:|---|---:|
| Real `classroom.models.TutorAnswer` (routine) | `True` | `1,798 B` | `~524` | `9` | `2` | `2` | `0 / 1 / 0 / 0` | `0 / 0` |
| `BreakdownScene` (stock `OpenAIJsonSchemaTransformer`) | `True` | `6,419 B` | `~1,871` | `72` | `22` | `4` | `9 / 0 / 0 / 0` | `0 / 0` |
| `BreakdownTutorOutput` (stock) | `True` | `7,060 B` | `~2,058` | **`76`** (`<=80`) | `23` | **`5`** (`<=5`) | `9 / 0 / 0 / 0` | `0 / 0` |
| **`BreakdownTutorOutput` (`_LithosJsonSchemaTransformer`)** | **`True`** | **`7,069 B`** | `~2,061` | **`76`** (`<=80`) | `23` | **`5`** (`<=5`) | **`0 / 0 / 0 / 0`** | **`0 / 0`** |

- **`_LithosJsonSchemaTransformer` (`agent/adapters/profiles.py` `[NEW]`, `~65` LOC):** Subclass of `OpenAIJsonSchemaTransformer` rewriting Draft-2020-12 `"const": v` → `{"type": <inferred>, "enum": [v]}` and stripping `minItems`, `maxItems`, and `pattern` while keeping `additionalProperties: false` and `0` empty `{}` nodes. Verified in Slice 0 live probe and activated in `lithos_model_profile()` if stock strict grammar returns HTTP 400.
- **Server Compiler (`core/domain/scene_breakdown_compile.py` `[NEW]`, `~75` LOC):** Pure `breakdown_to_scene(b: BreakdownScene) -> Scene` called ONLY after Layer 2–4 validation passes (`task=None`, `show_total=True`, bridge `start.tone="blue"` / `moves[*].tone="auto"`, timeline `tone="auto"`). `core/domain/scene.py` (`277/300` LOC) remains **untouched**.

### 6.2 Sibling `breakdown_tutor`, Routing Matrix, Cost Model & SSE Wire Contract

#### Architecture B (Split Output Types + Sibling Agent)

1. **`RoutineTutorOutput` (`classroom/models.py`):** Existing 5 wire fields (`moves`, `say`, `picture`, `next_questions`, `cited_chunk_ids`, `1,798 B / 9 props`) used by `classroom_tutor` (`classroom/tutor.py`).
2. **`BreakdownTutorOutput` (defined in `core/domain/scene_breakdown.py` `[NEW]`, re-exported by `classroom/models.py`):** 4 wire fields (`say`, `breakdown: BreakdownScene | None`, `next_questions`, `cited_chunk_ids`) — omits `moves` and `picture` so a breakdown never mutates the Lesson Widget and emits a Breakdown simultaneously (Law 9). Used by sibling **`breakdown_tutor` (`classroom/breakdown_tutor.py` `[NEW]`, `~90` LOC)** with `NativeOutput(BreakdownTutorOutput, strict=True)` and `retries=1` (and imported directly by Slice 0's live probe with zero schema duplication).
3. **`TutorAnswer` (`classroom/models.py`):** Adds `breakdown: Scene | None = Field(default=None)`. `classroom/stream_runner.py` `[NEW]` (`<= 120` LOC, strictly ZERO `persistence` and ZERO `classroom.stream` imports so it stays in `tests/test_boundaries.py:270`'s pure `tutor` tuple) adapts `RoutineTutorOutput | BreakdownTutorOutput` into `TutorAnswer` (attaching `deps.validated_breakdown`).
   - **Locked Slice 3B → Slice 4 Handoff Signatures:**
     - `classroom/ask_prep.py::prepare_lesson_ask(conn, lessons, course, session_id, user_id, req, *, now) -> PreparedAsk`
     - `classroom/stream_runner.py::run_tutor_stream(agent_runner, deps, facts, *, on_frame) -> AsyncIterator[StreamEvent]`
4. **System Prompt, `agent/ports.py`, `classroom/asking.py`, Offline Parity & Limits:**
   - `classroom/prompts/breakdown_v1.md` `[NEW]` (`prompt_version = "breakdown_v1"`, `~105` LOC): cacheable system prompt documenting `LeanBreakdown6`, Law 4 (`<= 1` control), Law 5 (`<= 3` numbers/paragraph), zero LLM arithmetic, and the mandatory finance-pedagogy guardrail forbidding fixed-rate debt-leverage fallacies without explicitly stating local-snapshot assumptions.
   - `agent/ports.py`: add `@runtime_checkable class StatusReader(Protocol): def read_status(self, raw_json: str) -> str | None: ...` (checked via `isinstance(deps, StatusReader)` in `agent/adapters/event_stream.py` for strict `mypy`), and widen `ScriptedReply.scripted_answer() -> BaseModel` (and `ClassroomDeps.scripted_answer`) to accept `TutorAnswer | BreakdownTutorOutput`.
   - `classroom/asking.py`: add `"breakdown": "Break this down"` to `_BUTTON_QUESTIONS` (preventing `KeyError: 'breakdown'` at `L109` when clicking the button with an empty message), keep `_SEARCHED_KINDS = frozenset({"ask", "deeper"})` (so breakdowns skip upfront vector search to satisfy Flash `p50_ttft <= 1500ms` and ground Layer 4 against `<page>`, `step.notes`, and `<active_breakdown>`, while retaining the on-demand `look_up` tool), and add `allow_breakdown: bool = True` + `breakdown_instructions: str | None = None` to `AskedPage` (`labs/talk.py::page_for()` sets `allow_breakdown=False` unconditionally for ALL Lab Steps 1–4; `classroom/ask_prep.py` sets `f"{load_breakdown_prompt()}\n\n{_lesson_card(session, course, lesson)}"`).
   - `classroom/offline.py`: whenever `facts.route.breakdown is True` (**both** explicit `kind == "breakdown"` **and** automatic `lost_twice`), return a **`BreakdownTutorOutput`** containing a raw **`BreakdownScene`** fixture (NOT a pre-compiled `Scene`), so `breakdown_tutor`'s `@output_validator` executes real `breakdown_to_scene()` + Layers 2–4 validation in offline pytest and Playwright E2E.
   - `agent/adapters/pydantic_ai_adapter.py` (slimmed `296 → ~250` LOC via `agent/adapters/runtime_helpers.py`): breakdown calls (`prompt_version.startswith("breakdown_")`) use **`UsageLimits(request_limit=5, tool_calls_limit=2)`** and tighter per-attempt settings: Flash breakdown `max_tokens=2400, timeout_s=18.0, reasoning_effort="none"` (`2 × 18s < 40s DEADLINE_S`); Kimi breakdown `max_tokens=4096, timeout_s=40.0, reasoning_effort="medium"` (`2 × 40s < 90s DEADLINE_S`).
5. **History Hygiene & Exact `classroom/context.py` ↔ `classroom/context_blocks.py` Split:**
   - `classroom/context.py` (`278 → <= 190` LOC) keeps `Ideas`, `TurnFacts` (adding `active_breakdown: Scene | None = None` and `breakdown_positions: Settings | None = None`), `find_ideas`, `build_instructions`, `build_turn_prompt`, and `build_history` (stripping `breakdown` when projecting past `TutorAnswer` turns onto the 5-field routine history shape).
   - `classroom/context_blocks.py` `[NEW]` (`<= 145` LOC) extracts `_other_settings`, `_question_block`, `_page_block`, `_ideas_block`, `_situation`, and adds `_active_breakdown_block` rendering `<active_breakdown>` via `describe_scene(active_breakdown, breakdown_positions)` (~60–120 tokens plain text) whenever `stageLayer === "breakdown"`.
   - `AskRequest` (`classroom/models.py`, `extra="forbid"`) adds `active_breakdown_turn_id: str | None = Field(default=None, max_length=80)` and `breakdown_positions: Positions = Field(default_factory=dict)`.

#### Routing Matrix (`classroom/routing.py`) & Cost Proof (`classroom/limits.py`)

`AskKind = Literal["ask", "simpler", "example", "deeper", "breakdown"]`; `Route(..., breakdown: bool = False)`; `choose_route(..., allow_breakdown: bool = True)`.
- **Exact `lost_twice` & Signal Rules (`classroom/routing.py`):** `_signals("breakdown", "") == 0`; `prior = sum(_signals(t.kind, t.question) for t in earlier)`; `lost_twice = (now > 0 and now + prior >= 2) or (kind == "breakdown" and prior >= 2)`. Thus an already-`lost_twice` learner clicking *"Break this down"* escalates to Kimi, while repeat *"Break this down"* clicks without prior lost signals stay on Flash.
- **Kill Switch Precedence:** `os.environ.get("DIVERSIFIED_ENABLE_BREAKDOWNS", "1").strip().lower() in ("0", "false")` overrides every row below and forces `breakdown=False`.

| Precedence & Condition | `call_site` | `breakdown` | `word_limit` | Model Tier |
|---|---|---|---|---|
| 1. `DIVERSIFIED_ENABLE_BREAKDOWNS` in `("0", "false")` | per existing rules | **`False`** | per existing rules | Flash / Kimi |
| 2. `upset=True` (any `kind`) | `"tutor"` | **`False`** | `130` | Flash (`none`) |
| 3. `allow_breakdown=False` (ALL Real-World Lab Steps 1–4) | per existing rules | **`False`** | per existing rules | Flash / Kimi |
| 4. `kind == "breakdown"` AND NOT `lost_twice` (incl. repeat clicks) | `"tutor"` | **`True`** | `70` | **Flash** (`none`) |
| 5. `kind == "breakdown"` AND `lost_twice` | `"tutor_deep"` | **`True`** | `130` | **Kimi** (`medium`) |
| 6. Automatic `lost_twice` (`kind in ("ask", "simpler")`, `>= 2` lost signals) AND `allow_breakdown=True` | `"tutor_deep"` | **`True`** | `130` | **Kimi** (`medium`) |
| 7. `kind == "deeper"`, 3× `"why"`, `_needs_care` (not `lost_twice`/`breakdown`) | `"tutor_deep"` | `False` | `130` | Kimi (`high`) |
| 8. Routine `ask`, `simpler`, `example` | `"tutor"` | `False` | `70` / `130` | Flash (`none`) |

- **Soft Daily Caps & Exact Collision Precedence (`classroom/limits.py`):** Keep `QUESTIONS_AN_HOUR = 60`, `QUESTIONS_A_DAY = 250`, `CAREFUL_A_DAY = 30`, `IN_TROUBLE_EXTRA_A_DAY = 10`. Add **`BREAKDOWNS_A_DAY = 40`** and **`CAREFUL_BREAKDOWNS_A_DAY = 8`** evaluated in strict order:
  1. If `route.breakdown and breakdowns_today >= BREAKDOWNS_A_DAY`: downgrade to prose (`breakdown=False`; keep `careful=True` Kimi if `lost_twice and careful_today < CAREFUL_A_DAY`, else Flash).
  2. Else if `route.breakdown and route.careful` and (`careful_breakdowns_today >= CAREFUL_BREAKDOWNS_A_DAY` or `careful_today >= CAREFUL_A_DAY`): downgrade to Flash breakdown (`careful=False, breakdown=True`).
- **Verified Cost Bounds (`eval/tutor_exam/prices.json`):** Full-course cost at 10%–30% breakdown adoption = **`$4.71–$8.62`** (inside SPEC §14 `$4–$9`). Adversarial worst-case daily script (`250 Q/day`, `8` Kimi `max_tokens=4096` + `32` Flash breakdowns, 100% retry) = **`$4.19/day`** (`<= $4.50/day`, SPEC §8.5).
- **Persistence & Claim Takeover Accounting:** `persistence/classroom.py::add_turn()` binds `sql_kind = "ask" if turn.kind == "breakdown" else turn.kind` (zero modification to `010` `classroom_turns` `CHECK` constraint!) and stores `"ask_kind"` inside `answer_json` (rehydrated in `_turn_from_row()`). `migrations/014_v4_ecosystem.sql` adds `tutor_usage.breakdowns`, `tutor_usage.careful_breakdowns`, and `tutor_turn_claims.is_breakdown`. On stale inflight takeover in `persistence/turn_claims.py` & `classroom/admission.py:72-81`, propagate `is_breakdown` / `reused_breakdown` and subtract reclaimed counts before `within_reason(...)`; refund symmetrically in `release_turn_claim`.

#### 5-Frame SSE Contract & Status Phase Hook (`agent/adapters/event_stream.py` + `classroom/deps.py`)

Preserve the exact 5 SSE frames (`ack`, `status`, `delta`, `final`, `error`):
1. `ack` (`AckFrame`) → `useAsking.ts` initializes `status: PLAYER.thinking`.
2. `status` (`StatusFrame("Thinking…")` / `"Thinking this through…"`).
3. `delta` (`DeltaFrame(say=[...])`) → `ClassroomDeps.read_words()` passes `moves=[]` (`known=True`) on breakdowns so `keep_honest()` streams live prose immediately; `useAsking.ts` clears `status: ""` on first non-empty delta.
4. `status` (`StatusFrame("Building a breakdown widget…")`) → `event_stream.py` evaluates `ClassroomDeps.read_status(text_buf)` **independently of `partial != shown`** once top-level `"breakdown"` appears in partial JSON (`pydantic_core.from_json(..., allow_partial="trailing-strings")`), emitting once; `Thread.tsx` shows a quiet secondary pulse row below `<Words />` when `asking.say.length > 0 && asking.status !== ""`. On retry (`ModelResponseRejectedEvent`), `stream_runner.py` emits `DeltaFrame(say=[])` + `StatusFrame("Refining the breakdown widget…")`.
5. `final` (`FinalFrame(turn)`) → commits compiled `Scene` in `turn.answer.breakdown`, activates `Breakdown` tab in `VisualPane`, and announces `PLAYER.breakdownReady`.

### 6.3 Seven-Layer Validation, Repair & Zero-LLM-Arithmetic Pipeline

#### Layer 1: Complete 15-Rule Scene Engine Hardening (1:1 Python + TypeScript Parity)

Locked in `tests/test_scene.py` and `web/src/lib/scene/parity.test.ts`:

| # | Defect | Files & Exact Sites | Locked Py + TS Fix |
|---|---|---|---|
| **1** | `fn(*args)` crashes on `ZeroDivisionError`/`OverflowError` or leaks `TypeError` | `core/scene/expr.py:238`, `web/src/lib/scene/expr.ts:126` | Catch `(ZeroDivisionError, OverflowError)` → `0.0`; catch `(TypeError, ValueError, IndexError)` → `FormulaError`; guard `1 + rate <= 0` in `pv`/`fv`/`annuity`/`growing`/`npv` → `0.0`. |
| **2** | Complex-number leak (`growing(100, -2, 1, 0.5)`) | `core/scene/expr.py:239`, `core/scene/functions.py:29`, `web/src/lib/scene/functions.ts` | Guard `(1 + growth)/(1 + rate) <= 0` → `0.0`; guard `isinstance(out, complex)` → `0.0`. |
| **3** | `round_half_up(1e305, 6)` overflows `abs(x)*p` to `inf` | `core/scene/functions.py:12-13`, `web/src/lib/scene/functions.ts:5` | Clamp `d in [-6, 6]`; return `0.0` if `not isfinite(x)` or `not isfinite(abs(x)*p)`. |
| **4** | `irr([])` / `irr([0])` returns `10.0` | `core/scene/functions.py:42-54`, `web/src/lib/scene/functions.ts:23-34` | Return `0.0` if `len(flows) < 2` or missing both positive and negative cash flows. |
| **5** | `min([])`/`max([])` Py vs TS divergence | `core/scene/functions.py:148-149`, `web/src/lib/scene/functions.ts` | Raise `FormulaError("min/max requires at least one number")` identically in Py & TS. |
| **6** | Deeply nested parens raise `RecursionError` | `core/scene/expr.py`, `web/src/lib/scene/expr.ts` | Enforce `MAX_PARSE_DEPTH = 32` raising `FormulaError` in Py & TS. |
| **7** | Nested `each()` `O(400²)` DoS | `core/scene/expr.py:224-229`, `web/src/lib/scene/expr.ts:118-123` | Shared mutable budget `MAX_EACH_TOTAL_OPS = 2000` raising `FormulaError` (`each` also banned in breakdowns). |
| **8** | Unconstrained `fmt` (`"$101"`) throws JS `toFixed` `RangeError` | `core/scene/text.py:23,50-68`, `web/src/lib/scene/text.ts:12,41-66` | Validate decimal precision `0 <= d <= 6` raising `FormulaError` in Py & TS. |
| **9** | `ReceiptPic` double-sign (`−+$50`) | `core/domain/scene_breakdown.py`, `web/src/components/scene/views/cards.tsx:66,73` | Restrict `BreakdownReceiptView.fmt` to `BreakdownUnsignedFmt` AND strip leading `+` in `cards.tsx:66,73` when `l.role === "minus"`. |
| **10** | Timeline discounting `x / (1 + rate)**k` at `rate <= -1` | `core/scene/state.py:101`, `web/src/components/scene/views/blocks.tsx:103` | Guard `1 + rate <= 0` → `0.0` and wrap result in `finite(...)` in Py & TS. |
| **11** | `ticks()` infinite loop on `±1e308` | `web/src/components/scene/kit.tsx:107-116` | Guard `Number.isFinite(lo && hi && hi - lo) && hi > lo` and `out.length < 24`. |
| **12** | `yr` format drops negative/`+` sign (`format_value(-5, 'yr') == '5 years'`) | `core/scene/text.py:47-49`, `web/src/lib/scene/text.ts:39-42` | Remove early unsigned return on `f == "yr"`; emit `'−5 years'`, `'+5 years'`, `'−1 year'`, `'0 years'`. |
| **13** | `TimelinePic` `rate < 0` 35.4× off-canvas explosion & `first=0, count=12` 13-bar overflow | `core/scene/validate.py` `[NEW]`, `web/src/components/scene/views/blocks.tsx:104,114` | Tighten Layer 2 to `0.0 <= rate <= 2.0` and `1 <= int(count) - first + 1 <= 12`; extend `blocks.tsx` `useDomain`/`fitFormat` to span both `full` and `today`. |
| **14** | `ReceiptView` negative `role="minus"` double-negation | `core/scene/validate.py` `[NEW]` | Assert every `role == "minus"` line evaluates `>= 0` across all control stops. |
| **15** | Uninterpolated `blocks.tsx` labels, duplicate `towers.tsx` keys / `0==0` balance, blank `BreakdownCard` | `web/src/components/scene/views/blocks.tsx:46,117,138`, `towers.tsx:91,96`, `core/scene/validate.py` `[NEW]` | Pass `end_label`/`unit`/`total_label` through `r.text()`; key `${x.name}-${idx}`; balance check `<= Math.max(1e-9, totals[0] * 0.001)`; reject `BreakdownCard` with blank `big` and empty `lines`. |

#### Layers 2–7 Summary

- **Layer 2 (`core/scene/validate.py` `[NEW]`, `<= 225` LOC; zero `core.lesson_checks` imports):** Enforces non-empty trimmed length bounds (`title` `1..60`, control `label` `1..48`, `pick` option `1..36`, items/lines/parts `1..48`, `cards.title` `1..36`, `formula`/`value` `1..200`, `say.text` `1..180`, `say.when` `1..160`), list count bounds (`controls <= 1`, `values <= 8`, `say 1..3`, `bars 2..6`, `bridge.moves 1..5`, `towers 1..3` × `1..4` parts, `receipt 2..6` lines with `<= 1` `total` last, `cards 2..3` non-blank, `pick.options 2..4`), unique IDs, valid slider/pick bounds, `say[-1].when is None`, `towers.balance → len == 2`, AST complexity (`<= 40` nodes, `<= 6` depth), strict **19-function allowlist** (`abs, min, max, round, floor, ceil, sqrt, clamp, if, pick, pv, fv, annuity, growing, perp, npv, sum, avg, len`; bans `each, irr, rand, gauss, npdf, ncdf, nq, call, put, sd, median, at, exp, ln`), even-arity `pick(...) >= 4`, template syntax, timeline `1 <= int(count) - first + 1 <= 12` & `0.0 <= rate <= 2.0`, and `unit` free of `{`/`}`.
- **Layer 3 (`core/scene/validate.py` `[NEW]`):** Exhaustive runtime control-stop sweep (`<= 50` snapped slider stops incl. `min`/`start`/midpoint/`max`, 2 switch states, or 2–4 pick options; `< 1ms` in Python) asserting finite values `abs(v) <= 1e14`, `towers` parts `>= 0`, `receipt` `minus >= 0`, zero `"nan"`/`"inf"`/`"{"`/`"}"` in rendered strings, and non-empty `scene_takeaway <= 24` words.
- **Layer 4 (`core/scene/validate_math.py` `[NEW]`, `<= 175` LOC; zero `core.lesson_checks` imports):**
  1. Quantitative views (`bars`, `bridge`, `towers`, `receipt`, `timeline`) require `len(controls) == 1` and moving the control MUST change `>= 1` evaluated value (`> 1e-9`) AND `>= 1` rendered label or takeaway (dead controls trigger retry).
  2. Dynamic takeaway (`{...}` present when `len(controls) == 1`).
  3. **SPEC §6.5 Printed Rounding Reconciliation:** At every control stop, `ReceiptView` `total` / `sub` printed `round_half_up` units MUST equal the exact sum of printed `plus` minus printed `minus` units; `TowersView(balance=True)` left printed sum MUST equal right printed sum.
  4. **Ungrounded Literal Guard:** Every uninterpolated numeric literal in `BreakdownTutorOutput.say`, `BreakdownSayRule.text`, `CompareCard.big`/`lines`, and view labels MUST be in `{0, 1, 2, 10, 100}`, a 4-digit year, `<page>`, `<lecture_passages>`, or `ClassroomDeps.worked_numbers` (captured from `work_out`).
  5. **SPEC Law 5 (`<= 3` numbers/paragraph)** across `say` and `BreakdownSayRule.text`.
  6. **Progressive Abbreviation Gate:** Enforces `allowed_abbreviations` (`frozenset()` on Step 1 unless learner typed it or it appears verbatim in Step 1 opening/question; cumulative earned symbols on Steps 2–3).
- **Layer 5 (`classroom/breakdown_repair.py` `[NEW]`, `<= 165` LOC; stdlib `logging` + `re` only — ZERO `logfire`):** Deterministic pre-repair (trim, coerce `say[-1].when=None`, prune unused `values`, clamp/swap slider bounds, snap `pick.start`) → run Layers 2–4 → on `ctx.retry == 0`, raise targeted `ModelRetry(diagnostic)` → on `ctx.retry >= 1`, return `breakdown=None` + `scrub_breakdown_claims(say)` covering **English, Hindi (Devanagari + Hinglish), and Spanish** visual pointers, recording `deps.breakdown_dropped_code`/`reason` (emitted to Logfire cleanly by `agent/adapters/pydantic_ai_adapter.py` via `runtime_helpers.emit_logfire_breakdown_dropped`).
- **Layer 6 (`web/src/components/scene/SceneErrorBoundary.tsx` `[NEW]`, `~48` LOC):** React `ErrorBoundary` wrapping `<SceneView />` inside `VisualPane` and `SavedWidgetDetail`, rendering `PLAYER.breakdownFallback` without stack traces while preserving the Lesson Widget switcher.
- **Layer 7 (Immutable Replay):** Persisted in `classroom_turns.answer_json["answer"]["breakdown"]`; isolated future read-schema errors degrade that turn's `breakdown` to `None` cleanly.

### 6.4 Minimalist Placement UX (`VisualStageBar.tsx` `[NEW]`, `Room.tsx`, `AskBar.tsx`, `Thread.tsx`)

- **Zero Chrome When Unused:** When `stepBreakdowns.length === 0`, `VisualPane` renders zero switcher chrome.
- **Desktop (`>= 900px`):** `VisualStageBar.tsx` `[NEW]` (`~110` LOC, **zero `lucide-react` / `@/lib/cn`**) renders a single-row WAI-ARIA tablist: `[ Lesson Widget | Breakdown • ]  [ ‹ 2 / 2 › ]  [ Save ] [ Sources (N) ] [ ⤢ ]` (`ArrowLeft`/`ArrowRight`, `Escape` returns to `Lesson Widget` preserving `room.positions[key]`; unseen breakdown uses subtle 6px `vp-fresh-dot` — never named `badge`).
- **Phone (`< 900px`, `390×844` & `320px`):** Top header bar holds at most **2 non-wrapping groups** (`[ Lesson | Breakdown • ]` + `[ Sources ]`, collapsing `Sources` text below `350px` so total width `<= 258px` inside `276px–296px` inner width at `320px`!); history stepper `[ ‹ 2 / 2 › ]` and `[ Save widget ]` sit in a single-row `visual-stage-footer` below the canvas (omitted on untouched lesson steps).
- **Mobile Step 4 (`WrapUp`) Reveal:** `Room.tsx` emits `data-breakdown={stageLayer === "breakdown" ? "true" : undefined}` on `.pl-room`; `web/src/components/player/player.css:133` updates to `.pl-room[data-step="4"]:not([data-breakdown="true"]) .pl-picture { display: none !important; }`.
- **Thread Jump, Asking Wiring & AskBar Reflow:** Zero dual live `<SceneView />` widgets on phone (Law 9); turns with breakdowns show a `min-h-[44px]` `.pl-look` **`Open breakdown`** button (`selectBreakdown(turn_id); page.seePicture()`). `web/src/components/player/useAsking.ts` maps `kind === "breakdown"` → `PLAYER.breakDown` (fixing `L52`'s two-way ternary) and sets `breakdown: null` on the synthetic offline simpler turn (`L158`, removing `clip`); `web/src/components/player/useClassroom.ts` forwards `active_breakdown_turn_id` and `breakdown_positions` on every ask while `stageLayer === "breakdown"`. `AskBar.tsx` preserves `.pl-row` above `<form>`, hides `Example` on `<640px` (`hidden sm:inline-flex`), and tightens `<340px` padding (`<= 274px` width, `<= 112px` bar height).
- **Telemetry Isolation (`api/dev_traces.py` + pure `api/dev_telemetry.py` `291 → ~195` LOC + `api/dev_telemetry_gates.py` `[NEW]` `<= 140` LOC):** `GET /api/dev/calls` (`api/dev_traces.py`, returning `DevCallsResponse` with `summary: DevTracesSummary`) attaches `summary.breakdown: BreakdownTelemetry | None` (`sample_count: int`, `first_attempt_valid_rate: float | None`, `retry_rate: float | None`, `fallback_rate: float | None`, `p50_ttft_ms: int | None`, `p90_latency_ms: int | None`, `cost_per_breakdown_usd: float | None`, `gates: list[TelemetryGateCheck]`). `_turn2plus_cache_stats()` groups by `(session_id, prompt_version)` and evaluates 4 isolated breakdown SLA gates (`breakdown_first_attempt_valid >= 0.90`, `breakdown_fallback_rate <= 0.15`, `breakdown_p50_ttft_ms <= 1500`, `breakdown_flash_p90_ms <= 4500`) separately from routine `tutor` SLA gates.

### 6.5 Pillar 2 Rejected Alternatives

- *Synthesizing full 16-view `Scene` objects at runtime:* Rejected (320+ properties, Black-Scholes/scatter/drag fragility, latency & token bloat).
- *Adding `breakdown` onto `RoutineTutorOutput` (single-agent Architecture A):* Rejected (inflates everyday 1,798 B routine schema 4× to 7,069 B, hurting routine Flash TTFT & cache cost).
- *Dual stacked live Widgets on mobile:* Rejected (violates SPEC Law 9; replaced by in-place switcher + `Open breakdown` jump pill).

---

## 7. Pillar 3 — Formula Vault, Active Recall & Real-Scenario Testing (`#117` + `#119`)

### 7.1 Step 1 → Step 2/3 Earned Formula Progression & `StepFormula` Schema

- **Step 1 (Plain English First):** `title`, `opening`, `simpler`, `scene`, `question`, and `goal` ALWAYS run with `allowed_abbreviations=frozenset()`. A Step 1 `FormulaCard` is permitted **ONLY** on the 4 three-formula pilot steps (`1_04` S1, `1_05` S1, `1_05a` S1, `1_06` S1) and MUST enforce `reveal_mode="collapsed_until_answered"` (`44px` disclosure button `"See the formula"` below `opening[-1]`, auto-expanding once Step 1 is answered). Lesson `4_13` S1 has `formula=None` (`formula.wacc` lives on `4_13` S2).
- **Step 2 & Step 3 (`FormulaCard.tsx` `[NEW]`, zero `lucide-react` / `@/lib/cn`, zero KaTeX):** Compact 2-line reveal card (`<= 110px` initial height) occupying the slot vacated by `#115`'s deleted `ClipButton`:
  - Row 1: `plain_name` + semantic CSS equation (`tabular-nums`) + optional live sync pill (`Right now: $3,000` on `1_02` S2 `stageLayer === "lesson"`, switching to muted `Lesson widget: $3,000` on `stageLayer === "breakdown"` to avoid numerical dissonance!) + status (`"Added to your Formula Vault"` / `"In your Formula Vault"`, never `"unlock"`).
  - Row 2: 1-line `plain_intuition` (`<= 22` words, zero acronyms).
  - Collapsed Drawer: `min-h-[44px]` `"Variables, when to use & trap ▾"` revealing `variables[]`, `when_to_use`, and `common_trap`.
- **New Pure Domain Module `core/domain/formulas.py` `[NEW]` (`<= 215` LOC, `extra="forbid"`, stdlib + `pydantic` only):**
  - `FORMULA_DECAY_WINDOWS_DAYS: tuple[int, ...] = (3, 10, 21, 45, 90, 180)`
  - `FormulaDisplayFmt = Literal["$", "$1", "$2", "+$", "+$1", "$big", "$m", "$b", "%", "%1", "+%", "+%1", "n", "n1", "n2", "x1", "x2", "yr"]` — locked as a **`Literal[...]` type alias** (NEVER `StrEnum`, so `render_lesson_steps_ts()` emits a clean TS string-literal union, never an empty interface) aligned 1:1 with `BreakdownFmt` (no bare `"x"`).
  - `FormulaRecallStage = Literal["cloze", "parsons", "trap", "transfer", "discriminate"]`
  - **Locked Pure Domain Models:**
    - `FormulaVariable(symbol: str, meaning: str, unit_hint: str | None = None)`
    - `StepSceneSync(expr: str, fmt: FormulaDisplayFmt, label: str = "Right now")`
    - `FormulaCalcBinding(finance_module: str, finance_fn: str, canonical_expr: str, display_fmt: FormulaDisplayFmt, step_sync: StepSceneSync | None = None)`
    - `StepFormula(id: FormulaId, symbol: str, plain_name: str, expression_display: str, secondary_display: str | None = None, variables: list[FormulaVariable], plain_intuition: str, when_to_use: str, common_trap: str, introduced_abbreviations: list[str] = [], confusable_with: list[FormulaId] = [], concept_id: ConceptId, calc_binding: FormulaCalcBinding, default_ticker: TickerSymbol | None = None, reveal_mode: Literal["inline", "collapsed_until_answered"] = "inline")`
    - `FormulaCatalogEntry(formula_id: FormulaId, cloze_prompts: list[ClozeDeckItem], parsons_prompts: list[ParsonsDeckItem], trap_prompts: list[TrapDeckItem], transfer_widgets: list[TransferDeckItem], discrimination_prompts: list[DiscriminateDeckItem])` (strictly typed `extra="forbid"` deck sub-models — zero `dict[str, Any]` — loaded server-side only by `core/formulas.py` from `content/formulas/*.json` and NEVER exposed to the browser)
    - `FormulaRecallState(user_id: str, formula_id: FormulaId, concept_id: ConceptId, session_id: SessionId, unlocked_at: datetime, pinned: bool = False, review_stage: int = 0, recall_cycle: int = 0, last_recalled_at: datetime | None = None, next_due_at: datetime, recall_count: int = 0, miss_count: int = 0)` (**non-null** `next_due_at: datetime`!)
    - `FormulaRecallAttempt(attempt_id: FormulaRecallAttemptId, client_attempt_id: str, user_id: str, formula_id: FormulaId, recall_cycle: int, stage: FormulaRecallStage, prompt_id: str, passed: bool, revealed_first: bool, misconception_tag: str | None = None, ticker: TickerSymbol | None = None, submitted_at: datetime)`
    - **Locked Formula Vault API Models (`core/domain/formulas.py` / `api/formula_vault.py`, `extra="forbid"`):**
      - `FormulaVaultItem(formula: StepFormula, state: FormulaRecallState, is_due: bool, has_active_misconception: bool, session_title: str, track_id: TrackId)`
      - `FormulaVaultResponse(evaluated_at: datetime, due_count: int, unlocked_count: int, items: list[FormulaVaultItem])`
      - `FormulaPinRequest(pinned: bool)`
      - `RecallChoice(id: str, label: str)` & `TrapSegment(id: str, text: str)`
      - `FormulaRecallPrompt(formula_id: FormulaId, recall_cycle: int, stage: FormulaRecallStage, prompt_id: str, prompt_text: str, formula_frame: str | None = None, choices: list[RecallChoice] = [], tiles: list[str] = [], slot_count: int = 0, segments: list[TrapSegment] = [], fix_choices: list[RecallChoice] = [], transfer_scene: Scene | None = None, ticker: TickerSymbol | None = None, fiscal_period: str | None = None)`
      - `FormulaRecallSubmitRequest(client_attempt_id: str, recall_cycle: int, stage: FormulaRecallStage, prompt_id: str, choice_id: str | None = None, slot_tiles: list[str] | None = None, flawed_segment_id: str | None = None, fix_id: str | None = None, discriminate_formula_id: FormulaId | None = None, reveal: bool = False, ticker: TickerSymbol | None = None)` (typed stage fields, zero untyped `answer_payload`!)
      - `FormulaRecallResult(passed: bool, revealed_first: bool, feedback: str, misconception_tag: str | None = None, resolved_misconception: bool = False, next_review_stage: int, next_due_at: datetime, recall_cycle: int)`
- **Additions to `core/domain/ids.py` & `core/domain/steps.py`:**
  - `FormulaId = Annotated[str, StringConstraints(pattern=r"^formula\.[a-z0-9][a-z0-9._-]{1,95}$")]`
  - `FormulaRecallAttemptId = Annotated[str, StringConstraints(pattern=r"^fra\.[a-z0-9][a-z0-9._-]{1,95}$")]`
  - `RealScenarioRef(company_name: str, ticker: str | None = None, dataset: Literal["core8_10k", "damodaran_statements", "damodaran_slides", "damodaran_market"], fiscal_period: str)`
  - `LessonStep` adds `formula: StepFormula | None = None`, `formula_refs: list[FormulaId] = Field(default_factory=list, max_length=2)`, plus validator asserting (a) Step 1 `formula` has `reveal_mode == "collapsed_until_answered"` and (b) `formula.concept_id in self.concept_ids`.
  - `TestQuestion` adds `scenario: RealScenarioRef | None = None`.

### 7.2 Progressive Acronym Allowlist (`core/lesson_checks/wording.py` & `core/lesson_checks/formulas.py` `[NEW]`)

1. **`core/lesson_checks/wording.py` (`138 → ~170` LOC):**
   - Fix `EBITDA?` → `EBIT(?:DA)?`; add `NCWC, CFI, CFF, ICR, SBC, NOPAT, DTL, DTA, AR, AP, Ke, Kd` plus all 8 Core-8 bare tickers (`COST, CMG, PG, MSFT, LLY, NVDA, XOM, DAL`) — verified `0` regressions on all 163 existing lessons.
   - Lock `PERMANENTLY_BANNED_ABBREVIATIONS = frozenset({"YoY", "bp", "bps", "PP&E", "10-K", "IS", "BS", "KO", "NFLX", "COST", "CMG", "PG", "MSFT", "LLY", "NVDA", "XOM", "DAL"})` plus regex `r"^FY\d*$"` — NEVER unlockable in learner prose (prose says `"buildings and equipment"`, `"2026 annual report"`, `"Costco"`, `"hidden debt"` — never `"leverage"` or `"unlock"`).
2. **Surface-Specific Allowlist Rules (`core/lesson_checks/formulas.py` `[NEW]`, `<= 195` LOC):**
   - **Step 1 learner prose (`title`, `opening`, `simpler`, `scene`, `question`, `goal`) & `simpler` on ALL Steps 1–3:** `frozenset()` (zero acronyms ever!). On the 4 three-formula lessons that place a collapsed `StepFormula` on Step 1 (`1_04` S1, `1_05` S1, `1_05a` S1, `1_06` S1), `StepFormula.plain_intuition` ALSO stays `frozenset()`, while the collapsed post-answer formula fields (`expression_display`, `when_to_use`, `common_trap`) permit that card's own `introduced_abbreviations` and defined `variables[*].symbol` (e.g., `1_04` S1 `Change in Cash = CFO + CFI + CFF` once revealed post-answer).
   - **Steps 2–3 `title`, `opening[:-1]`, `scene`**: `prior_lesson_abbrevs | earlier_steps_abbrevs` (excludes current step's brand-new symbols — Law 2!).
   - **Steps 2–3 `opening[-1]`, `question`, `goal`, `lesson.test`**: adds current step's `introduced_abbreviations` (must expand in plain English on first use in `opening[-1]`).
   - **Non-linear `"Open every lesson"` gloss guarantee:** Every symbol in `introduced_abbreviations` MUST have a 1-line plain-English entry in `content/lesson_words.json`.
   - **Build-time checks:** Global `FormulaId` uniqueness & DAG ordering in `core/lesson_checks/course.py`; `importlib` verification of `calc_binding.finance_module.finance_fn`; `parse_formula` + all-control-stop evaluation of `step_sync.expr`; server-only recall deck verification (`content/formulas/class_1_pilot.json` `[NEW]`).

### 7.3 Complete 19-Formula Pilot Catalog (18 Class 1 Accounting + Lesson `4_13` WACC)

Every `concept_id` is verified inside its home step's `concept_ids`, every `finance_fn` maps to real `core/finance/adjustments.py`, `core/finance/wacc.py`, or new pure-stdlib **`core/finance/basics.py` `[NEW]`** (`<= 160` LOC, mirrored 1:1 in **`web/src/lib/finance/basics.ts` `[NEW]`** and parity-tested in `tests/test_finance_parity.py`), and every `step_sync` is verified live against `core/scene/expr.py::parse_formula()` and its step's live `scene.controls`/`values`:

| # | `formula_id` | Home Step (`formula_refs`) | Verified `concept_id` | `introduced_abbreviations` | Display Equation | `confusable_with` | Calculator (`module.fn` / `step_sync`) | Default Stage 4 Transfer |
|---:|---|---|---|---|---|---|---|---|
| 1 | `formula.accounting_identity` | `1_00` S2 (`1_03` S1) | `concept.accounting_identity` | `[]` | `Assets = Liabilities + Equity` | `[]` | `basics.accounting_identity` / `None` | `PG` (FY2026) |
| 2 | `formula.equity_rollforward` | `1_01` S3 (`1_03` S3, `1_03a` S3) | `concept.three_statement_links` | `[]` | `Ending Equity = Beginning Equity + Net Income − Dividends − Buybacks + New Stock` | `[]` | `basics.equity_rollforward` / `None` | `XOM` (FY2025, parent NI) |
| 3 | `formula.straight_line_depreciation` | `1_02` S2 (`1_03` S1) | `concept.depreciation_amortization` | `["D&A"]` | `Annual D&A = (Asset Cost − Salvage Value) / Useful Life` | `[]` | `basics.straight_line_depreciation` / `"15000 / years"` (`$`, `$3,000` at `years=5`) | `COST` (FY2026) |
| 4 | `formula.operating_income_ebit` | `1_02` S3 (`1_02a` S3) | `concept.operating_income_ebit` | `["EBIT", "COGS", "SG&A"]` | `EBIT = Revenue − COGS − Operating Expenses` | `["formula.gross_margin"]` | `basics.operating_income_ebit` / `None` | `COST` (FY2026) |
| 5 | `formula.gross_margin` | `1_02a` S2 (`1_06a` S1) | `concept.cogs_and_gross_margin` | `[]` | `Gross Margin = (Revenue − COGS) / Revenue` | `["formula.operating_margin"]` | `basics.gross_margin` / `None` | `COST` vs `LLY` |
| 6 | `formula.goodwill` | `1_03` S2 | `concept.balance_sheet` | `[]` | `Goodwill = Purchase Price − Fair Value of Net Identifiable Assets` | `[]` | `basics.goodwill_value` / `"max(0, price - 200000)"` (`$`) | `PG` (FY2026) |
| 7 | `formula.cash_flow_identity` | `1_04` S1 *(collapsed)* (`1_04a` S1) | `concept.cash_flow_statement` | `["CFO", "CFI", "CFF"]` | `Change in Cash = CFO + CFI + CFF` | `["formula.free_cash_flow"]` | `basics.cash_flow_identity` / `None` | `MSFT` (FY2026) |
| 8 | `formula.non_cash_working_capital` | `1_04` S2 (`1_04a` S1) | `concept.working_capital` | `["NCWC", "AR", "AP"]` | `NCWC = (Current Assets − Cash & Short-Term Inv.) − (Current Liabilities − Short-Term Debt − Current Leases)` | `[]` | `basics.non_cash_working_capital` / `"stuck"` (`$`) | `PG` vs `NVDA` (FY2026) |
| 9 | `formula.free_cash_flow` | `1_04` S3 (`1_04a` S2/S3) | `concept.capex_and_reinvestment` | `["FCF", "OCF", "CapEx"]` | `FCF = OCF − CapEx` | `["formula.sbc_adjusted_fcf", "formula.cash_flow_identity"]` | `basics.free_cash_flow` / `"free"` (`$`) | `MSFT` (FY2026) |
| 10 | `formula.lease_debt_commitment` | `1_05` S1 *(collapsed)* (`1_05a` S2) | `concept.rd_and_lease_capitalization` | `[]` | `Adjusted Debt = Stated Debt + Lease Obligations` | `["formula.rd_capitalization"]` | `adjustments.compute_lease_capitalization` / `if(deal=="month", 0, 40000*(5-good))` (`$`) | `CMG` (FY2025) |
| 11 | `formula.rd_capitalization` | `1_05` S2 (`1_05a` S3) | `concept.rd_and_lease_capitalization` | `["R&D"]` | `Adjusted EBIT = EBIT + Current R&D − R&D Amortization` *(Research Asset `= Σ Past R&D × Unamortized Share`)* | `["formula.lease_debt_commitment"]` | `adjustments.compute_rd_capitalization` / `None` | `LLY` (10y) & `MSFT` (5y) |
| 12 | `formula.sbc_adjusted_fcf` | `1_05` S3 | `concept.operating_income_ebit` | `["SBC"]` | `SBC-Adjusted FCF = OCF − CapEx − SBC` | `["formula.free_cash_flow"]` | `basics.sbc_adjusted_fcf` / `StepSceneSync(expr="90e6 * part", fmt="$m", label="Paid in shares")` | `MSFT` (FY2026) |
| 13 | `formula.effective_tax_rate` | `1_05a` S1 *(collapsed)* | `concept.effective_vs_marginal_tax` | `[]` | `Effective Tax Rate = Income Tax Expense / Pre-Tax Income` | `[]` | `basics.effective_tax_rate` / `None` | `NVDA` (FY2026) |
| 14 | `formula.operating_margin` | `1_06` S1 *(collapsed)* (`1_06a` S1) | `concept.accounting_ratios` | `[]` | `Operating Margin = EBIT / Revenue` | `["formula.gross_margin", "formula.roic"]` | `basics.operating_margin` / `None` | `COST` vs `NVDA` |
| 15 | `formula.roic` | `1_06` S2 (`1_06a` S2, `4_13` S3) | `concept.roe_and_roic` | `["ROIC"]` | `ROIC = EBIT × (1 − t) / (Book Equity + Full Debt − Cash & Short-Term Inv.)` | `["formula.roe", "formula.operating_margin", "formula.wacc"]` | `basics.roic_after_tax` *(parity `<= 1e-6` to `compute_lab1_2_screen`)* / `None` | `CMG` (FY2025) & `COST` |
| 16 | `formula.interest_coverage` | `1_06` S3 | `concept.accounting_ratios` | `["ICR"]` | `ICR = EBIT / Gross Interest Expense` *(All-In: `+ Imputed Lease Interest`)* | `["formula.capital_structure_weights"]` | `basics.interest_coverage` / `"times"` (`x1`) | `DAL` vs `COST` |
| 17 | `formula.roe` | `1_06a` S2 (`4_13` S3) | `concept.roe_and_roic` | `["ROE"]` | `ROE = Net Income / Book Equity` | `["formula.roic", "formula.wacc"]` | `basics.roe_return_on_equity` / `None` | `COST` vs `CMG` |
| 18 | `formula.capital_structure_weights` | `1_06a` S3 (`4_13` S2) | `concept.debt_vs_equity` | `[]` | `Debt Share = D / (D + E)` & `Equity Share = E / (D + E)` | `["formula.wacc", "formula.interest_coverage"]` | `basics.capital_structure_weights` / `"owed / 100"` (`%`) | `NFLX` (2019) & `Disney` |
| 19 | `formula.wacc` | `4_13` S2 (`4_13` S3) | `concept.wacc` | `["WACC"]` | `WACC = [E / (D + E)] × Ke + [D / (D + E)] × Kd × (1 − t)` | `["formula.capital_structure_weights", "formula.roic", "formula.roe"]` | `wacc.compute_wacc` / `"cost"` (`%1`) | `Disney` (Nov 2013 `receipt`) |

### 7.4 Four-Stage Tap-Only Recall + Interleaved Discrimination (`mastery/formula_recall.py` `[NEW]`)

Recall prompts, distractors, and answer keys stay strictly server-side in `content/formulas/class_1_pilot.json` `[NEW]` (loaded by `core/formulas.py` `[NEW]`, `<= 165` LOC) and are NEVER emitted to `web/src/generated/lessons/*.json` or `GET /recall` (`GET /api/vault/formulas/{formula_id}/recall` returns **`404`** if the formula is not yet unlocked for the learner). Zero typing, zero LLM calls, zero `!`/verdict banners/scores/timers:

1. **Interleaved Discrimination (`stage="discriminate"`):** Auto-prepended when `>= 2` confusable formulas (`confusable_with`, e.g., `ROIC`/`ROE`/`WACC`, `FCF`/`SBC-FCF`, `Gross`/`Operating Margin`) are unlocked and a review queue starts (`due_count >= 2`). 1-sentence real-company decision prompt + 2–3 formula cards.
2. **Stage 0/1 — Missing-Term Cloze (`stage="cloze"`):** 1 blank slot + 3 semantic chips (`min-h-[44px]`, `flex-wrap gap-2`). Uses uniform `E/(D+E)` and `D/(D+E)` on WACC (zero `w_e`/`w_d` ASCII underscores!).
3. **Stage 2 — Faded Parsons Assembly (`stage="parsons"`):** Fixed equation frame (`2–4` slots) + `3–6` syntactically parallel concise tiles (`<= 22` chars; `<= 14` chars on WACC: `Market E/(D+E)`, `Market D/(D+E)`, `Kd × (1 − t)`, `Pre-Tax Kd`, `Book E/(D+E)`), `flex-wrap`, `min-h-[44px]`, keyboard + tap (`aria-pressed` + `aria-live="polite"`), graded via **commutative AST equivalence** (`Slot 2 × Slot 3` accepts either order).
4. **Stage 3 — Single-Flaw Broken-Formula Trap (`stage="trap"`):** Prioritized when `misconception_ledger` has an `active` row on `concept_id` OR `review_stage >= 3`. Strictly **1** tappable flawed segment per card (`len(flawed_segments) == 1`; WACC ships 3 distinct cards: `wacc_trap_book_weights`, `wacc_trap_tax_shield`, `wacc_trap_effective_tax`) + 1 of 3 fix chips. Passing calls `MisconceptionRepository.resolve_for_concept(...)`.
5. **Stage 4 — Paired Real-Company Micro-Widget (`stage="transfer"`):** Renders `<SceneView bare={true} />` (`<= 1` control) on the Learner's compatible `anchor_companies.ticker` or `StepFormula.default_ticker` + 1 directional judgment check. Stage 4 transfer scenes in `content/formulas/class_1_pilot.json` use full `Scene` (not `BreakdownScene`) validated by `core/formulas.py` (with an explicit institutional `%2` exemption from `wording.py::_TOO_EXACT_FORMAT` on WACC while still enforcing SPEC §6.5 printed-rounding reconciliation). WACC is locked to **`receipt`** view (`fmt="%2"`) on **Disney · Nov 2013 (NYU Stern Session 13)** (`Ke=8.52%`, `Kd=3.75%`, `w_e=88.42%`, `w_d=11.58%`, slider `t` `0.161..0.411` step `0.01` start `0.361`) computing the printed total from rounded basis-point components (`eq = round(0.8842 * 0.0852 * 10000) / 10000`, `dt = round(0.1158 * 0.0375 * (1 - t) * 10000) / 10000`, `total = eq + dt` → `7.53% + 0.28% = 7.81%` at `t=36.1%`, `7.53% + 0.34% = 7.87%` at `t=21.1%`) so printed lines reconcile to the last basis point at every slider stop.
6. **Escape Hatch & Cycle-Safe Idempotency:** `"Show me the formula"` submits `FormulaRecallSubmitRequest(..., reveal=True)` → shows full formula, resets `review_stage=0`, sets `next_due_at = now + 3d`, never demotes `solid`. `client_attempt_id UNIQUE` deduplicates retries; `recall_cycle INTEGER` distinguishes same-sitting retries from scheduled Day 3/10/21/45/90/180 revisits and returns `409 cycle_already_completed` on stale second-tab races (`409 prompt_stale` on catalog mismatch).

### 7.5 Unified Non-Demoting Spaced-Recall Scheduler (`mastery/scheduler.py` `[NEW]`, `<= 150` LOC)

- **Auto-Addition & Lazy Backfill:** `classroom/visit_memory.py` `[NEW]` (`<= 120` LOC) reads mastery/formulas/misconceptions on `visit.conn` for `pick_warmup()` and auto-adds taught formulas (`ON CONFLICT DO NOTHING`) inside `ClassroomVisit` on step completion and `finish()`. Returning v3 Learners get idempotent lazy backfill in `mastery/formula_vault.py` `[NEW]` (`<= 160` LOC) triggered on **BOTH `GET /api/vault/formulas` AND `GET /api/mastery`**, capped at `<= 3` immediately due formulas with remaining unlocked formulas progressively staggered at **`+3d, +6d, +9d, ...`** (anti-avalanche).
- **Unified Priority Order (Both `"One from earlier"` & `Worth Another Look`):** Tier 0 `active` `misconception_ledger` → Tier 1 overdue `formula_recall_state` → Tier 2 overdue `mastery` → Tier 3 `shaky` Short Test → Tier 4 longest unseen earlier step.
- **Inline Clearing of Worth Another Look (`mastery/refresh.py` `55 → ~135` LOC):** `MasteryOverviewResponse.due_for_refresh` carries canonical `IdeaToRefresh` entries with: `concept_id: ConceptId`, `name: str`, `introduced_in_session_id: SessionId | None = None`, `action_kind: Literal["formula_recall", "step_check"] = "step_check"`, `formula_id: FormulaId | None = None`, `formula_symbol: str | None = None`, `due_stage: FormulaRecallStage | None = None`, `step: StepNumber | None = None`, `step_question: RefreshStepQuestion | None = None`, `has_active_misconception: bool = False`, `misconception_summary: str | None = None`, `last_seen_at: datetime | None = None` (where `RefreshChoice(text: str, reply: str)` and `RefreshStepQuestion(prompt: str, choices: list[RefreshChoice])` omit `correct`). Formula items clear via `POST /api/vault/formulas/{formula_id}/recall/submit`; non-formula items clear via `PUT /api/classroom/{session_id}/progress` with `{ "answers": { "<step>": choiceIndex } }` (omitting `positions` → `is_lone_answer=True`). In `classroom/progress.py::_merge_pick()`, whenever `is_lone_answer` arrives on a previously answered step (`old is not None`), treat it as an explicit recall check (`came_back = True`) independently of `elsewhere > old.seen_at` (so single-lesson and latest-lesson learners clear items reliably, while `old is None` remains an initial step answer preventing double-crediting), emitting `recalled_right`/`recalled_wrong` → `classroom/evidence.py` updates mastery + calls `resolve_for_concept(...)`.
- **Non-Demoting `solid` Rule (`core/domain/mastery.py` + `persistence/mastery_repo.py` `285 → ~293` LOC):** Missing a Short Test or active recall NEVER demotes `solid → introduced` (`level` stays `"solid"`, `confidence=0.35`, `review_stage=0`, `decay_due_at = now + 3d`, active misconception logged). Implemented in `core/domain/mastery.py::compute_assessment_transition()` and `compute_active_recall_transition()`, wired in `persistence/mastery_repo.py` by parameterizing existing `record_active_recall(..., passed: bool = True)` (`+~8` LOC net, keeping `persistence/mastery_repo.py <= 293` LOC). Explicitly updates `tests/test_mastery.py:184-209` (`test_a_short_test_makes_an_idea_solid_and_a_miss_takes_it_back`).

### 7.6 Split Pure Core Dataset Architecture & Verified `41/65 (63.1%)` Pilot Short Test Matrix

1. **Core-8 10-K Isolation (Zero `labs/` Imports, Zero Pinecone Indexing):**
   - Move `labs/filing_models.py` (`177` LOC) verbatim to **`core/domain/filings.py` `[NEW]`** (`<= 195` LOC); replace `labs/filing_models.py` with a `28`-LOC re-export shim.
   - Create **`core/domain/company_snapshots.py` `[NEW]`** (`<= 140` LOC) for `Core8CompanySnapshot` (exact keys incl. `filing.fiscal_year_label`), `DamodaranCompanyStatements`, and `DamodaranMarketBenchmark`.
   - Create read-only cached loader **`core/company_data.py` `[NEW]`** (`<= 135` LOC) asserting `pinecone_excluded is True` on `real_world_lab_library.json`. `tests/test_boundaries.py` asserts `retrieval/` NEVER references `real_world_lab_library.json` or `load_core8_snapshots`.
2. **Verified Pilot Real-Scenario Short Tests (`41/65 = 63.1% >= 60%`, upgrading `6/65 = 9.2%` baseline):**
   Every real-company item carries `scenario: RealScenarioRef`, uses 100% audited in-repo figures (`real_world_lab_library.json`, `real_statements.json`, `session13.md`), obeys Law 5 (`<= 3` numbers/prompt), zero hand arithmetic (`SPEC §7.4`), zero forward acronym leakage, and plain-English prose (zero `FY20xx`/`10-K`/`PP&E`/bare tickers/`leverage`), enforced by **`core/lesson_checks/real_scenarios.py` `[NEW]`** (`<= 135` LOC) which also locks the exact 7-name bankrupt/stale company banlist `BANNED_LEGACY_COMPANIES = frozenset({"Navistar", "Bed Bath & Beyond", "Sears", "Blockbuster", "Enron", "WorldCom", "Lehman Brothers"})`:
   - `1_00` (`0→3/5`): PG 2026 accounting identity (`$54.3B` equity); MSFT 2026 profit vs cash (`$133.7B` profit / `$67.0B` spare cash / `$115.9B` data centers); COST 2026 thin margin (`3.9%`).
   - `1_01` (`0→3/5`): COST 2026 stock vs flow (`$21.3B` cash+ST inv vs `$303.2B` sales); XOM 2025 equity roll-forward (`$28.8B` parent NI vs `$37.5B` dividends+buybacks); NVDA 2026 three-statement link (`$120.1B` profit, `$102.7B` operating cash, `+$13.1B` NCWC).
   - `1_02` (`0→3/5`): COST 2026 non-cash `D&A` (`$2.7B`); COST 2026 `COGS`/`SG&A` → `$11.7B` `EBIT`; LLY 2025 `$895M` gross interest below `$26.3B` `EBIT`.
   - `1_02a` (`1→3/5`): COST (`12.8%`) vs LLY (`83.0%`) gross margin; NVDA (`71.1%` gross → `60.4%` `EBIT`); KO vs TM (`real_statements.json`, zero fabricated firms).
   - `1_03` (`1→3/5`): PG 2026 `$62.7B` acquired goodwill/intangibles; XOM 2025 `$299.4B` historical-cost buildings & equipment; CMG 2025 `$0` bank debt vs `$5.1B` store leases.
   - `1_03a` (`1→3/5`): MSFT 2026 `$138.3B` goodwill & `$442.4B` book equity vs market value; XOM 2025 buybacks shrinking book equity; KO 2019 (`real_statements.json`) organic brand off balance sheet (replaces banned Navistar).
   - `1_04` (`0→3/5`): MSFT 2026 negative `CFI` from `$115.9B` `CapEx`; PG (`-$10.9B`) vs NVDA (`+$13.1B` YoY to `$32.3B`) `NCWC`; MSFT `FCF` `$67.0B` vs `OCF` `$182.9B`.
   - `1_04a` (`1→3/5`): XOM 2025 `$37.5B` payouts vs `$23.6B` `FCF`; NVDA `$96.7B` `FCF` / `$102.7B` `OCF` / `$40.1B` buybacks; DAL 2025 `$8.3B` `OCF` vs `$4.5B` `CapEx` (`$3.8B` `FCF`).
   - `1_05` (`0→4/5`): CMG `$5.1B` leases as hidden debt; LLY `$13.3B` 10y `R&D` (`$48.2B` research asset); MSFT `$35.6B` 5y `R&D` (`$95.0B` research asset); MSFT `$12.4B` `SBC` cutting `$67.0B` `FCF` to `$54.6B`.
   - `1_05a` (`1→3/5`): NVDA `15.1%` effective vs `25.0%` statutory tax rate; LLY `R&D` capitalization growing both `EBIT` and `$48.2B` asset base; DAL `$6.2B` aircraft leases added to `$14.1B` stated loans.
   - `1_06` (`0→3/5`): COST `3.9%` margin × `12.3x` turnover → `35.7%` after-tax `ROIC`; CMG leases cutting `ROIC` `83.0% → 21.6%`; DAL gross `ICR` `6.9x` → all-in `5.5x`.
   - `1_06a` (`1→3/5`): COST vs NVDA margin (`3.9%` vs `60.4%`) & `ROIC`; DAL (`5.5x`) vs COST (`51.5x`) apples-to-apples all-in `ICR`; NFLX 2019 (`real_statements.json`) market `D/(D+E)` vs `D/E`.
   - `4_13` (`0→4/5`): Disney Nov 2013 (`8.5%` Ke, `11.6%` debt weight → `7.8%` `WACC`); Tata Motors (`29.3%` debt → `12.2%`) vs Baidu (`5.2%` debt → `12.4%`); Bookscape (`6.6%` diversified vs `10.3%` undiversified); COST 2026 hurdle matching (`35.7%` `ROIC` → `WACC`, `25.8%` `ROE` → cost of equity).

### 7.7 Pillar 3 Rejected Alternatives

- *Free-text or LaTeX formula typing:* Rejected (high 390px phone friction, brittle parsing; replaced by tap-only Cloze / 3–6 tile Parsons / 1-flaw Trap / Stage 4 Micro-Widget).
- *LLM-generated or LLM-graded recall items:* Rejected (violates Law 7 and `mastery/` zero-AI boundary).
- *Manual `"Save formula"` button in lessons:* Rejected (creates chore friction; formulas auto-add while manual Save stays exclusive to Saved Widgets).
- *Static `(user_id, formula_id, prompt_id)` idempotency key:* Rejected (permanently wedges Stage 0 revisits on Day 4; replaced by separate `client_attempt_id` + `recall_cycle`).

---

## 8. Pillar 4 — Unified Minimalist Hub IA (`Notebook`) & Saved Widgets (`#118` + `#119`)

### 8.1 Strictly 3-Item Top Nav, `/notebook` Route & Compatibility Redirects

- **Signed-In Top Nav (`web/src/components/chrome/LearnerHeader.tsx`, router-free):** Strictly **3 items** on every signed-in page — **`Lessons`** (`/learn`, `BookOpen`), **`Notebook`** (`/notebook`, `Bookmark`), **`Value`** (`/value`, `Calculator`). Delete `HISTORY_NAV_ITEM` and the 4th-pill branch; `HistoryPage.tsx` passes `current={null}` + explicit `extraMenuItems` with `{ id: "history", ..., active: true }` so `/history` stays highlighted inside the Account menu without adding a 4th top-nav pill.
- **Next.js 16 Redirects (`web/next.config.ts`, executing BEFORE `proxy.ts`):**
  - Add `308` permanent redirects: `/progress` → `/notebook?tab=review`, `/progress/:path*` → `/notebook?tab=review`.
  - Update existing `308` permanent redirects: `/map` → `/notebook`, `/map/:path*` → `/notebook` (single hop).
  - Delete `web/src/app/progress/page.tsx` `[DELETED]`; create `web/src/app/notebook/page.tsx` `[NEW]` (`<= 25` LOC, pure Server Component `<Suspense><NotebookPage /></Suspense>`, **zero `runtime`/`dynamic` exports**).
  - Update `web/src/proxy.ts` (`LEARNER_PAGES` + `config.matcher`) and `web/src/app/robots.ts` to cover `/notebook` and `/notebook/:path*` (keeping `/progress*` and `/history*` protected).
  - Update legacy `/history` back-links (`web/src/components/progress/HistoryPage.tsx:7,12-16,24-30` → `/notebook?tab=review`; `web/src/app/history/HistoryView.tsx:17,87,218` → `/notebook?tab=review&section=done`), plus all internal links in `links.ts`, `courseCatalog.ts`, `SiteHeader.tsx`, `CourseJourneyView.tsx`, `CarryOn.tsx`, and `WrapUp.tsx`.

### 8.2 Single-Column Minimalist `Notebook` IA (`SPEC.md` Law 9 Compliant)

- **Deleted Dashboard Walls (`3` files `[DELETED]`):** `web/src/components/progress/ProgressDashboard.tsx`, `ProgressPage.tsx`, `ClassProgress.tsx`. Remove `sm:grid-cols-2` from `RefreshList.tsx`, remove per-course count at `WhatYouKnow.tsx:82-84`, raise `WhatYouKnow.tsx:129-135` button to `min-h-[44px]`, add `hideHeading?: boolean` to `DecisionBriefTimeline.tsx` (preventing duplicate `<h2>` inside `<details>`).
- **Centered Column & Quiet 3-Tab Switcher (`web/src/components/notebook/` `[NEW]`):**
  - Container: `max-w-[760px]` (`px-6` desktop, `px-4` phone), calm `<h1>Notebook</h1>` + 1-line subtitle, zero KPI tiles, zero progress bars, zero numeric counters on tab buttons.
  - WAI-ARIA `role="tablist"` (`ArrowLeft`/`ArrowRight`/`Home`/`End`, URL-synced `?tab=widgets|formulas|review&open={id}&section=done`, default `widgets`): `flex-auto sm:flex-1 min-h-[44px]`. Below `460px`, visible text uses concise labels (`Widgets` / `Formulas` / `Review` = **`232px`** total inside `350px` at `390px` and `280px` at `320px`!) with full canonical `aria-label`s (`"Saved Widgets"`, `"Formula Vault"`, `"Worth Another Look"`).
- **Tab 1 — Saved Widgets (`SavedWidgetsTab.tsx`, `SavedWidgetRow.tsx`, `SavedWidgetDetail.tsx` `[NEW]`):**
  - *List mode:* Optional filter strip (only when `>= 2` saved widgets: `All | Lessons | Breakdowns` + Course `<select>`, direct `min-h-[44px]` controls) + single-column `flex-col gap-3` rows (`updated_at DESC, saved_widget_id DESC`, pagination `limit=50` + `Show more`).
  - *Focused Single-Widget Mode (`&open={id}`):* Strictly ONE live `<SceneView bare={true} />` inside `<SceneErrorBoundary>` wrapped in `min-h-[300px] sm:h-[460px] [&_.scene-canvas]:min-h-[220px] sm:[&_.scene-canvas]:min-h-[320px]` — **zero redundant metrics strip below it** (Law 9 + Law 5). Includes `← All saved widgets`, `Open in lesson ↗`, editable title (`maxLength=96`), plain note `<textarea maxLength=500 rows={3}>`, `Save changes` (`PATCH`), `Save as copy` (`POST /copy`), `Reset`, and inline 2-step `Remove` (`DELETE` via single-attempt `bffDelete`).
- **Tab 2 — Formula Vault (`FormulaVaultTab.tsx` `[NEW]`):** Mounts `<FormulaVaultView onRecallCompleted={refresh} />` so completing any formula recall refreshes Tab 3 immediately.
- **Tab 3 — Worth Another Look (`WorthAnotherLookTab.tsx` `[NEW]`):** Bypasses legacy `refreshRowsFromAbilities()` and feeds raw `IdeaToRefresh[]` (`mastery.due_for_refresh`) + `shakySessionIds` directly into single-column `<RefreshList onItemCleared={refresh} />`. Below a hairline divider: `<details>` disclosures for **`What you can do now`** (via `web/src/components/progress/abilities.ts:learned()`, auto-open when `activeRecallCount === 0` or `?section=done`, preserving newcomer `FirstLessonEmptyState`), **`Your practice calls`** (only when `briefs.length > 0`, auto-open when `activeRecallCount === 0`), and conditional `/history` link (only when `hasLegacyHistory === true`).

### 8.3 `SavedWidget` Domain Model & Server-Side Recompute (`core/scene/snapshot.py` `[NEW]`)

- **Pure Domain Module `core/domain/saved_widgets.py` `[NEW]` (`<= 205` LOC, `extra="forbid"`):**
  - `SavedWidgetId` (`^sw\.[a-z0-9][a-z0-9._-]{1,95}$`) in `core/domain/ids.py`.
  - `SavedWidgetSourceKind = Literal["lesson_widget", "breakdown_widget"]`; `ControlPositionValue = bool | float | str` (`bool` before `float`!); `MAX_SAVED_WIDGETS_PER_LEARNER = 200`; `MAX_SAVED_WIDGET_TITLE_LEN = 96`; `MAX_SAVED_WIDGET_NOTE_LEN = 500`.
  - **Locked `SessionId` Rule:** Every `lesson_id` field below is typed **`SessionId`** (`^session\.`, e.g. `"session.1_00_preview"`), matching `sessions.session_id` and `request.app.state.lessons.step(session_id, number)` (never `LessonId` `^lesson\.`). Every control-state dict field is named **`control_positions: dict[str, ControlPositionValue]`** consistently across requests, responses, and persistence.
  - **Locked Exact Pydantic Models:**
    - `SavedWidgetMetric(label: str, formatted: str, raw: float | None = None, tone: str | None = None)`
    - `SavedWidgetOutputs(takeaway: str, metrics: list[SavedWidgetMetric])` (`len(metrics) <= 6`)
    - `SavedWidget(saved_widget_id: SavedWidgetId, learner_id: str, source_kind: SavedWidgetSourceKind, lesson_id: SessionId, step_index: StepNumber, turn_id: str | None = None, title: str, view_kind: str, widget_spec: Scene, control_positions: dict[str, ControlPositionValue], computed_outputs: SavedWidgetOutputs, note: str | None = None, created_at: datetime, updated_at: datetime)` (maps SQL `user_id → learner_id`; enforces `breakdown_widget ↔ turn_id is not None`)
    - `SavedWidgetSummary(saved_widget_id: SavedWidgetId, source_kind: SavedWidgetSourceKind, lesson_id: SessionId, step_index: StepNumber, turn_id: str | None = None, title: str, view_kind: str, computed_outputs: SavedWidgetOutputs, note: str | None = None, created_at: datetime, updated_at: datetime)` (omits `widget_spec` for light list payloads)
    - `SaveWidgetRequest(client_save_id: str, source_kind: SavedWidgetSourceKind, lesson_id: SessionId, step_index: StepNumber, turn_id: str | None = None, control_positions: dict[str, ControlPositionValue] = {}, title: str | None = None, note: str | None = None)` (`extra="forbid"` rejects client `widget_spec` or `computed_outputs` with `422 extra_forbidden`!)
    - `UpdateSavedWidgetRequest(title: str | None = None, note: str | None = None, clear_note: bool = False, control_positions: dict[str, ControlPositionValue] | None = None)` (rejects blank explicit `title` and `clear_note + note` conflict with `422`)
    - `CopySavedWidgetRequest(client_save_id: str, title: str | None = None, note: str | None = None, control_positions: dict[str, ControlPositionValue] | None = None)`
    - `SaveWidgetResponse(widget: SavedWidget, deduped: bool)`
    - `SavedWidgetListResponse(items: list[SavedWidgetSummary], total: int, next_offset: int | None = None)`
    - `DeleteSavedWidgetResponse(deleted: bool, saved_widget_id: SavedWidgetId)`
- **Deterministic Server Recompute (`core/scene/snapshot.py` `[NEW]`, `<= 165` LOC):**
  - `normalize_saved_positions(scene, raw)` uses `clean_controls(scene, raw)` typing all 3 real controls (`"switch" → bool`, `"slider" → float`, `"pick" → str`).
  - `compute_widget_snapshot(scene, raw)` evaluates `scene_scope` + `scene_takeaway` and extracts `<= 6` deterministic `SavedWidgetMetric` items across **all 16 real `Scene` view kinds** (incl. `MapView`, `BarsView.groups` prefixing for `1_04a`/`1_05a`, `BridgeView` preserving `start` first & `end_label` last, `ReceiptView` preserving every `role == "total"` line, `TimelineView` `i=float(k)` + `rate <= -1` guard, and control/item fallback for conceptual views like `curve`/`scatter`/`hill`/`dots`/`flow`/`sort`/`map` and `6_40` S1 `cards`). Parametrize-tested across **all 489 real Lesson `Scene`s** in `tests/test_saved_widgets.py` `[NEW]`.
  - **Authoritative Provenance Resolution:** `lesson_widget` loads via `request.app.state.lessons.step(req.lesson_id, req.step_index).scene` (checking `req.lesson_id in lessons`); `breakdown_widget` loads via `SavedWidgetRepository.load_owned_breakdown_scene(user_id, lesson_id, step_index, turn_id)` scoped `WHERE user_id = ?` (cross-user IDOR returns `404`).
- **Concurrency & Copy-Fingerprint Invariants (`persistence/learner_lock.py` + `persistence/saved_widgets_repo.py` `[NEW]`, `<= 245` LOC):**
  - `lock_saved_widgets(conn, user_id=user_id, now_iso=now_iso)` executes write-first `keep_learner(conn, user_id, now_iso)` + Postgres `pg_advisory_xact_lock(hashtextextended(?, 0))` (never calling `ensure_user` inside an open transaction!), serializing `create_or_dedupe` (exact-state `state_fingerprint` dedupe + `<= 200` cap) and `update` safely on both SQLite 3 and Neon Postgres.
  - `POST /api/saved-widgets/{id}/copy` writes `state_fingerprint = NULL`; `PATCH /api/saved-widgets/{id}` preserves `state_fingerprint = NULL` on copies so tweaked copies never collide with Lesson Room dedupe.

### 8.4 Lesson Room & Breakdown Save Affordance (Progressive + WCAG 2.2.1 Persistent Bar)

- **Progressive `"Invisible Until Useful"` (`saveVisible`):** Immediately visible on `stageLayer === "breakdown"`; hidden on untouched `stageLayer === "lesson"` until control interaction, `taskDone`, step answer, or hover/focus on a 0-control widget. Explicitly omitted on `PracticePage` and on Step 4 `WrapUp` `stageLayer === "lesson"` (uses `activeBreakdownTurn.step` `1..3` on Step 4 breakdowns).
- **Zero-Chrome Placement:** On desktop when `showHeaderBar === false`, floats top-right left of `[ ⤢ ]` (`flex items-center gap-3`, bounded `after:-inset-y-1.5 after:-inset-x-0.5` non-overlapping 44px hitboxes); on phone `<900px`, `visual-stage-footer` is omitted completely when `!saveVisible && stageLayer === "lesson"`.
- **`useSaveWidget.ts` `[NEW]` (zero `lucide-react` / `@/lib/cn`):** Canonicalizes positions locally via `cleanControls(payload.scene, payload.positions)` for `savedMap` state tracking, strips `scene`/math from `SaveWidgetRequest`, posts immediately (`< 150ms`), flips button to `Saved ✓`, and displays the **persistent inline confirmation bar** (WCAG 2.2.1 — **ZERO auto-dismiss timer!**):
  `Saved to your Notebook · [ Add a note ] · [ Open ] · [ × ]`
  (`role="status"`, `motion-reduce:transition-none`, every button `min-h-[44px]`, `×` `min-w-[44px]`, closes only on `×`, `Escape`, or step change).

### 8.5 Pillar 4 Rejected Alternatives

- *Naming Hub `Library` or keeping `Progress`:* Rejected (`Library` collides with Damodaran's 7-course catalog; `Progress` invites Law 9 dashboard KPI walls).
- *Auto-dismissing Save confirmation bar after 8 seconds:* Rejected (fails WCAG 2.2.1 Timing Adjustable for screen-reader and motor-impaired users).
- *Secondary `"Key Figures"` readout strip below `<SceneView bare={true} />` in `SavedWidgetDetail`:* Rejected (violates Laws 5 & 9 by duplicating live numbers already rendered inside `<SceneView>`).
- *Auto-retrying `bffDelete` on wire timeout:* Rejected (causes false-404 when server commits before timeout; locked `retryOnLost = false` + idempotent 404 UI handling).


---

## 9. Pillar 5 — Calmer Realistic Widget Design System & Pilot Visual Specs (`#119`)

### 9.1 CVD-Staggered Calm Editorial Financial-Model Palette (Light + Dark)

v3's interactive Widgets use neon consumer-app fills (`--sc-blue: #2e69ff` at 100% HSL saturation, `--sc-amber: #db8500` at 100%, `--sc-violet: #7050f3` at 87%, dark `--sc-red: #ff7b83` at 100%). v4 replaces them with a **lightness-staggered warm-stone editorial financial-model palette** reducing OKLCH chroma by **18.7%–62.9%** while preserving every `SPEC.md §6.3` semantic role and guaranteeing **432 / 432** WCAG 2.1 + OKLab contrast pairs PASS and **90 / 90** 15-pair Normal / Deuteranopia / Protanopia CVD cells clear **`OKLab dE >= 0.071`** (verified programmatically via `verify_119.py`).

#### Light & Dark Scene Semantic Tokens (`web/src/components/scene/scene.css`)

| Semantic Role (`SPEC §6.3`) | Token Group | v3 Light | **v4 Light (`--sc-*` / `--sc-ink-*` / `--sc-on-*`)** | Light Chroma Δ | v3 Dark | **v4 Dark (`--sc-*` / `--sc-ink-*` / `--sc-on-*`)** | Dark Chroma Δ |
|---|---|---|---|---:|---|---|---:|
| **Yours / Equity / Focus** | `--sc-blue` | `#2e69ff` | **`#1f4d7b`** / **`#194068`** / **`#ffffff`** | −60.2% | `#6ea2ff` | **`#8eb8e3`** / **`#acccef`** / **`#0b1623`** | −47.9% |
| **In / Gain / Cash** | `--sc-green` | `#0b8259` | **`#317c5f`** / **`#1e5942`** / **`#ffffff`** | −23.6% | `#3ecf8e` | **`#74c49f`** / **`#9ad9bc`** / **`#081c13`** | −37.7% |
| **Out / Loss / Risk** | `--sc-red` | `#d03840` | **`#963137`** / **`#80262c`** / **`#ffffff`** | −28.2% | `#ff7b83` | **`#d27679`** / **`#eba3a6`** / **`#220a0b`** | −28.4% |
| **Borrowed / Debt / Careful** | `--sc-amber` | `#db8500` | **`#be842a`** / **`#73470b`** / **`#1c1102`** | −19.7% | `#ffc25c` | **`#e3ba68`** / **`#f0d498`** / **`#201403`** | −18.7% |
| **Future / Estimate / Growth** | `--sc-violet` | `#7050f3` | **`#8159a0`** / **`#5b3b78`** / **`#ffffff`** | −49.9% | `#b39dff` | **`#977dc4`** / **`#bba8df`** / **`#160f24`** | −23.1% |
| **Context / Neutral** | `--sc-slate` | `#697180` | **`#878c87`** / **`#484f4d`** / **`#121512`** | −62.9% | `#8d95a3` | **`#6a716c`** / **`#b4bbb5`** / **`#ffffff`** | −49.6% |

- **Lightness Ladders (eliminating `blue–violet` Dark Deut `0.009`, `green–slate` `0.025`, `red–slate` `0.032` collisions):**
  - *Light (darkest → lightest):* `blue` (`#1f4d7b`, CR `8.43`) → `red` (`#963137`, CR `7.27`) → `violet` (`#8159a0`, CR `5.24`) & `green` (`#317c5f`, CR `4.85`) → `slate` (`#878c87`, CR `3.31`) & `amber` (`#be842a`, CR `3.11`).
  - *Dark (brightest → darkest):* `amber` (`#e3ba68`, CR `9.79`) → `green` (`#74c49f`, CR `8.64`) & `blue` (`#8eb8e3`, CR `8.62`) → `red` (`#d27679`, CR `5.63`) & `violet` (`#977dc4`, CR `5.15`) → `slate` (`#6a716c`, CR `3.57`).
- **Contrast-Enhancing Hatch Tokens (`--sc-hatch-*`):** Light `blue`/`green`/`red`/`violet`: `rgb(0 0 0 / 0.13)`, `amber`/`slate`: `rgb(255 255 255 / 0.16)`; Dark `blue`/`green`/`red`/`amber`/`violet`: `rgb(255 255 255 / 0.16)`, `slate`: `rgb(0 0 0 / 0.13)` (moves bar surface *away* from `--on` so striped text stays `>= 4.53:1`).

#### Surface, Button, Receipt & Global Finance Tokens (`scene.css`, `views.css`, `globals.css`)

| Token | File & Exact Lines | v4 Light Mode | v4 Dark Mode | Verified Min Ratio |
|---|---|---|---|---|
| `--sc-bg` / `--sc-card` | `web/src/components/scene/scene.css:7,38` | `#fbfbfa` / `#ffffff` | `#151815` / `#1d201d` | `--ink` `>= 16.2:1` |
| `--sc-faint` | `web/src/components/scene/scene.css:7,38` | `#555c52` | `#a6aca3` | `>= 5.10:1` (incl. tints & dull) |
| `--sc-line` / `--sc-soft` | `web/src/components/scene/scene.css:7,38` | `rgb(24 29 22 / 0.14)` / `rgb(24 29 22 / 0.05)` | `rgb(255 255 255 / 0.12)` / `rgb(255 255 255 / 0.06)` | Editorial hairlines |
| `--sc-lit` / `--sc-deep` | `web/src/components/scene/scene.css:7,38` | `100%` / `95%` | `95%` / `100%` | Matte paper depth |
| `--sc-primary-bg` / `-on-primary` | `web/src/components/scene/scene.css:6,37,97,109` (active `.sc-switch`/`.sc-pick`) | `#244a75` / `#ffffff` | `#254d7a` / `#ffffff` | `8.67–9.09:1` standalone |
| `--sc-paper-{top,bot,ink,muted,rule,gain,loss}` | `scene.css` (new tokens in `.scene` after `--sc-halo` at `L8`) & `views.css:81–86` (replaces all 6 hexes) | `#fffefa`, `#f6f3ea`, `#1c211a`, `#5c5947`, `#858170`, `#1e5942`, `#80262c` | Identical warm ledger paper | Text `>= 6.36:1`, rule `>= 3.52:1` |
| `--blue` / `--blue-deep` / `--blue-wash` / `--on-blue` | `web/src/app/globals.css:40–43, 405–409` | `#1f4d7b` / `#194068` / `#f2f5f9` / `#ffffff` | `#8eb8e3` / `#acccef` / `#162231` / `#0b1623` | `>= 8.73:1` |
| `--btn-primary-solid` | `globals.css:275`, **delete duplicate `L407`**, update `L612` | `#244a75` | `#254d7a` | `9.09:1` / `8.67:1` |
| `--btn-primary-bg` | `globals.css:276–280, 613–617` | `180deg, rgb(40 80 124 / 0.98), rgb(32 68 108 / 0.99)` | `180deg, rgb(40 82 128 / 0.98), rgb(33 70 112 / 0.99)` | `>= 7.83:1` / `>= 8.18:1` |
| `--btn-primary-bg-hover` | `globals.css:281–285, 618–622` | `180deg, rgb(46 90 138 / 0.98), rgb(36 74 118 / 0.99)` | `180deg, rgb(46 92 142 / 0.98), rgb(38 78 122 / 0.99)` | `>= 6.82:1` / `>= 7.05:1` |
| `--btn-primary-border` | `globals.css:286, 623` | `rgb(32 68 108 / 0.55)` | `rgb(142 184 227 / 0.45)` | Zero neon hover flash |
| `--positive` / `--danger` | `globals.css:48–49, 414–415` | `#1e5942` / `#80262c` | `#74c49f` / `#d27679` | `>= 5.92:1` on `--paper` |
| `--fin-cash` (`-bg`/`-border`/`-ink`) | `globals.css:112–115, 429–432` | `#317c5f` (`#f1f7f4` / `#49876e` / `#1e5942`) | `#74c49f` (`#12261e` / `#5aa684` / `#9ad9bc`) | border `>= 3.80` / `>= 5.46:1` |
| `--fin-equity` (`-bg`/`-border`/`-ink`) | `globals.css:116–119, 433–436` | `#1f4d7b` (`#f2f6fa` / `#4d749c` / `#194068`) | `#8eb8e3` (`#142130` / `#6892bd` / `#acccef`) | border `>= 4.40` / `>= 4.99:1` |
| `--fin-debt` (`-bg`/`-border`/`-ink`) | `globals.css:120–123, 437–440` | `#9c671c` (`#faf6ee` / `#a67124` / `#73470b`) | `#e3ba68` (`#261d0f` / `#b89046` / `#f0d498`) | border `>= 3.77` / `>= 5.62:1` |
| `--fin-growth` (`-bg`/`-border`/`-ink`) | `globals.css:124–127, 441–444` | `#8159a0` (`#f6f4fa` / `#8662a3` / `#5b3b78`) | `#977dc4` (`#1f192b` / `#866db0` / `#bba8df`) | border `>= 4.41` / `>= 3.92:1` |
| `--fin-risk` (`-bg`/`-border`/`-ink`) | `globals.css:128–131, 445–448` | `#963137` (`#faf3f3` / `#b05156` / `#80262c`) | `#d27679` (`#291517` / `#bd666a` / `#eba3a6`) | border `>= 4.55` / `>= 4.34:1` |
| `--fin-structure` (`-bg`/`-border`/`-ink`) | `globals.css:132–135, 449–452` | `#2c6b73` (`#f1f7f8` / `#47828a` / `#1f555c`) | `#6eb1b8` (`#122426` / `#589aa1` / `#95cdd4`) | border `>= 3.91` / `>= 5.02:1` |

- **Translucent Chart Mark Upgrades (`web/src/components/scene/views/views.css`):** Switch `.sc-ghost` border (`80% --ti`), `.sc-dash` / `.sc-upright` / `.sc-stem` (`82% --ti`), `.sc-thin` (`opacity: 0.85`), and `.sc-stretch > i` (`24% --t` fill + `1.5px 75% --ti` border, `opacity: 1`) so every reference line clears **`>= 3.67:1` Light / `>= 4.66:1` Dark**.
- **Pre-Paint `color-scheme` Sync & OKLab-Only Rule:**
  1. Add `<meta name="color-scheme" content="light dark" />` inside `<head>` at `web/src/app/layout.tsx:50-53`.
  2. Synchronize `document.documentElement.style.colorScheme = d ? "dark" : "light"` and `meta[name="color-scheme"]` in `web/src/components/theme/themeScript.ts:12-19` (pre-paint) and `setDomTheme()` in `web/src/components/theme/theme.ts:28-34`.
  3. Keep `color-mix(in oklab, ...)` strictly (NEVER `in oklch` with low-chroma neutrals — avoids Chromium bug `565837690`).
  4. Update stale `widgets.visual.test.tsx` comments at `web/src/app/globals.css:15,110,376` to `web/src/components/scene/palette.contrast.test.ts` `[NEW]`.
  5. Preserve all `@media (forced-colors: active)`, `@media (prefers-contrast: more)`, and `@media (prefers-reduced-transparency: reduce)` blocks in `scene.css` and `views.css`, adding `.sc-win-mark { color: Highlight; }` and `.sc-figure[data-group="1"] { fill: Canvas; stroke: Highlight; }`.

#### Verified Contrast & CVD Summary (`verify_119.py` — 432 WCAG + 90 CVD Pairs, 0 Failures)

| Category | Light Min | Dark Min | Floor | Result |
|---|---:|---:|---:|---|
| Surfaces (`--ink`, `--sc-faint`, `--sc-surface`, `--blue`, `--positive`, `--danger`) | `6.37:1` | `5.92:1` | `>= 4.5` | **PASS** |
| Buttons & Focus Rings (solid, bg, hover, standalone `--sc-primary-bg`, 75% ring) | `6.82:1` / `4.45:1` | `7.05:1` / `5.07:1` | `>= 4.5` / `>= 3.0` | **PASS** |
| Receipt Paper (`.sc-paper-*` text & `.sc-paper-rule`) | `6.36:1` / `3.52:1` | `6.36:1` / `3.52:1` | `>= 4.5` / `>= 3.0` | **PASS** |
| Scene Fills on `--sc-bg` / `--sc-card` (`graphic`) | `3.11:1` | `3.28:1` | `>= 3.0` | **PASS** |
| Scene Inks (`text`) & On-Fill / Hatched Bar Labels (`on-fill`) | `7.70:1` / `4.71:1` | `7.66:1` / `4.53:1` | `>= 4.5` | **PASS** |
| Tints (`.sc-pill`, `[data-wins]`, double-tint `.sc-icon`, `.sc-places`) & `[data-dull]` | `5.14:1` / `5.10:1` | `5.01:1` / `5.85:1` | `>= 4.5` | **PASS** |
| Translucent Marks (`.sc-dash`, `.sc-thin`, `.sc-ghost`, `.sc-stretch`) | `3.67:1` | `4.66:1` | `>= 3.0` | **PASS** |
| Global `--fin-*-border` & `--fin-*-ink` | `3.77:1` / `7.39:1` | `3.92:1` / `7.94:1` | `>= 3.0` / `>= 4.5` | **PASS** |
| 15-Pair CVD Separation (`Normal / Deuteranopia / Protanopia` OKLab `dE`) | `0.123 / 0.071 / 0.084` | `0.120 / 0.086 / 0.071` | `>= 0.070` | **90 / 90 PASS** |

### 9.2 Full-View Color-Blind Redundancy (WCAG 1.4.1)

Color is NEVER the sole carrier of meaning in any Widget view:

| View (`web/src/components/scene/views/`) | Locked Non-Color Cue & Layout Reservation |
|---|---|
| `charts.tsx` (`L143`) | Keep 4 SVG stroke dash patterns + inline labels; replace sole hardcoded TSX hex `stroke="#fff"` with `stroke="var(--sc-card)"`. |
| `cards.tsx` + `heights.ts` (`L11-25`) | Render inline `.sc-card-title` containing `<b>`, `<svg className="sc-win-mark" aria-hidden="true" width="14" height="14" />`, and `<span className="sr-only">Meets the mark</span>` on `[data-wins="true"]` (zero `position: absolute` overlap in `data-lying="true"`). Add `hasWin: boolean` to `Said` and subtract `c.hasWin ? 19 : 0` in `needOf()`. |
| `people.tsx` (`L17`) | Group `0` solid fill; Group `1` hollow/outlined (`22% --t` + `2px` `--t` stroke); Group `2` solid + inner `--sc-bg` ring; mirror `14×14` SVG swatch in `.sc-counts` adding `+ 20` px to `named` width. |
| `spread.tsx` (`DotsPic`, `L64,91-96`) | `x < split` renders hollow-ringed circles (`22% --t` + `2.2px` `--t` stroke); `x >= split` renders solid circles; mirror `10×10` swatch inside `.sc-ends` reserving `w * 0.48 - 16` in `linesOf()`. |
| `towers.tsx` (`L91,96`) | Assign `data-pattern={i % 4}` (`0` solid, `1` `-45deg`, `2` `45deg`, `3` horizontal stripe via `--hatch`) on `.sc-block.sc-part` AND mirror on `.sc-key i` swatches. |
| `blocks.tsx` + `bars.tsx` + `text.py`/`text.ts` | Explicit Unicode minus `−` (`\u2212`) on all negative values (including fixed `yr` format), signed `+`/`−` bridge moves, and zero baseline rule. |

### 9.3 Wired `web/pictures/in-page/colors.mjs` & Live-CSS Contrast Test Suite

- **Zero Text-Threshold Weakening:** `web/pictures/in-page/colors.mjs` keeps WCAG 2.1 AA text pixel thresholds (`>= 4.5 - 0.05` normal / `>= 3.0 - 0.05` large) untouched across all 489 widgets.
- **Wired `window.look.graphics(at)` (`web/pictures/in-page/colors.mjs` + `web/pictures/gallery.mjs:33-38`):** Called directly inside `window.look.faint(screenshot)` reusing the decoded `at = await window.look.pixelsOf(screenshot)` bitmap (zero extra screenshots). Samples `.sc-block` interior pixels from `at(x, y)` at top/bottom quarters away from child text rects vs background pixel (solving transparent `backgroundColor` on `linear-gradient` bars) AND resolves `.sc-line` computed stroke via `1×1` `OffscreenCanvas` (`window.look.dot`) × ancestor opacity, asserting **`>= 3.0 - 0.05`**.
- **Live-CSS Vitest Suite (`web/src/components/scene/palette.contrast.test.ts` `[NEW]`, `~150` LOC):** Parses live custom properties directly from `scene.css`, `views.css`, and `globals.css` (zero duplicated hex copies) and enforces all **432** contrast pairs + **90** CVD cells inside `./scripts/verify.sh`.

### 9.4 Pilot Flows (`1280×800`, `390×844`, & `320px` 400% Zoom) & `/learn/[sessionId]` Bundle Lock

- **Hard Bundle Gate (`web/e2e/lesson.spec.ts:48`):** Initial compressed `<script src>` bytes on `/learn/[sessionId]` MUST stay `< 200 KB` (`MOST_SCRIPT_KB = 200`).
  - Replace sole static `import { Check } from "lucide-react"` at `web/src/components/scene/SceneView.tsx:9` with a 4-line inline SVG (`~1.5–2 KB` gzipped reclaimed).
  - Every module statically imported on `/learn/[sessionId]` (`RoomHeader.tsx`, `SceneView.tsx`, `VisualPane.tsx`, `VisualStageBar.tsx` `[NEW]`, `SceneErrorBoundary.tsx` `[NEW]`, `FormulaCard.tsx` `[NEW]`, `useSaveWidget.ts` `[NEW]`, `AskBar.tsx`, `Thread.tsx`) MUST contain **zero `lucide-react` and zero `@/lib/cn` (`tailwind-merge`)** imports. `SourcesSheet.tsx`, `SyllabusDrawer.tsx`, `StepPopover.tsx`, and all `views/*.tsx` stay dynamically imported.
- **Exact `1280×800` Desktop, `390×844` Phone, & `320px` (400% Zoom) Flow Contracts:**
  1. **Class 1 Lesson Room (`1_01`–`1_06a`):** Uses `RoomHeader.tsx` (NEVER `LearnerHeader.tsx`); `AskBar.tsx:119-144` keeps `.pl-row` action pills **above** `<form>` (Desktop: `Simpler`, `Break this down`, `Example`, `Next →`; `<640px`: hides `Example` via `hidden sm:inline-flex` so sticky bar stays `<= 112px`; `<340px`: `max-[340px]:px-2 max-[340px]:text-[12px]` → **`<= 274px`** in `296px` inner width). Zero `ClipButton`. `FormulaCard` (`<= 110px` initial height) renders between `opening[-1]` and `StepQuestion` on earned steps; switches live sync pill (`Right now: $3,000` on `1_02` S2) to muted `Lesson widget: $3,000` whenever `stageLayer === "breakdown"`.
  2. **Live Tutor Breakdown (`4_13` S1 & `1_01` S1):** Uses exact 5 SSE frames (`ack`, `status`, `delta`, `final`, `error`). Desktop `VisualStageBar` renders single-row `[ Lesson Widget | Breakdown • ] [ ‹ 2/2 › ] [ Save ] [ Sources (N) ] [ ⤢ ]`; below `350px`, `Sources` hides label (`hidden min-[350px]:inline`) leaving a `44×44` icon button so header width is **`<= 258px`** inside `276px–296px` (`max-[339px]:flex-wrap` safety net).
  3. **Lesson `4_13` WACC & 4-Stage Tap-Only Recall:** Step 1 (`bars`, plain English, `formula=None`) → Step 2 (`towers` with `data-pattern`, earns `formula.wacc` `<= 110px`, live pill `Right now: 7.0%`) → Step 3 (`cards` with inline checkmark + `sr-only` `"Meets the mark"`, `formula_refs`) → Wrap-Up (`4/5` real-company Short Test matching §7.6 + Formula Vault card). WACC Recall uses uniform `E/(D+E)`/`D/(D+E)` (zero `w_e`/`w_d`), 5 parallel Parsons tiles `<= 14` chars (`flex-wrap`, `min-h-[44px]`, keyboard + `aria-pressed` + `aria-live="polite"`), 1-flaw Trap, and locked `receipt` Stage 4 Disney Nov 2013 Micro-Widget (`7.53% + 0.28% = 7.81%` at `t=36.1%`, `7.53% + 0.34% = 7.87%` at `t=21.1%`).
  4. **Minimalist `Notebook` (`/notebook`):** Single centered `max-w-[760px]` column, 3-tab WAI-ARIA switcher (`Widgets` / `Formulas` / `Review` = `232px` inside `280px` at `320px`), single `<SceneView bare={true} />` in Focused Detail mode, single-column `<RefreshList>` + `<details>` disclosures on Tab 3.

### 9.5 Pillar 5 Rejected Alternatives

- *Iso-luminant calmed fills across all chromatic roles:* Rejected (collapses `blue–violet` Dark Deut to `dE = 0.009`, `green–slate` to `0.025`, `red–slate` to `0.032`; lightness staggering clears `dE >= 0.071` across all 90 cells).
- *Using `color-mix(in oklch, ...)` for tinted stone cards:* Rejected (Chromium bug `565837690` shifts low-chroma neutrals to magenta; locked `color-mix(in oklab, ...)`).
- *Migrating `SourcesSheet.tsx` to native `<dialog>` inside `#119`:* Rejected (contradicts `#115` §3.1 and breaks `SourcesSheet.test.tsx`; locked `<aside role="dialog" aria-modal="true">` with `overscroll-contain` + body scroll lock).
- *Importing `lucide-react` or `@/lib/cn` in Lesson Room static components:* Rejected (threatens `MOST_SCRIPT_KB = 200` budget in `web/e2e/lesson.spec.ts:48`).

---

## 10. System Architecture Contracts

### 10.1 Complete Additive SQL Migration (`migrations/014_v4_ecosystem.sql` `[NEW]`)

Strictly additive, identical SQLite 3 and PostgreSQL (Neon) DDL, zero edits to migrations `001`–`013` or existing `CHECK` constraints, and strictly one `ADD COLUMN` per `ALTER TABLE` statement (matching `persistence/migrator.py` and `tests/test_migrations.py`):

```sql
-- Diversified v4 additive migration 014:
--   1. Breakdown tutor usage counters & single-flight claim tracking (#116)
--   2. Formula Vault spaced-recall state & tap-only recall attempts (#117)
--   3. Learner Saved Widgets snapshots & notes (#118)
-- Purely additive: leaves v1/v2/v3 tables, rows, and CHECK constraints untouched.
-- SQLite 3 + PostgreSQL (Neon) compatible; strictly one ADD COLUMN per ALTER TABLE.

ALTER TABLE tutor_usage ADD COLUMN breakdowns INTEGER NOT NULL DEFAULT 0 CHECK (breakdowns >= 0);
ALTER TABLE tutor_usage ADD COLUMN careful_breakdowns INTEGER NOT NULL DEFAULT 0 CHECK (careful_breakdowns >= 0);
ALTER TABLE tutor_turn_claims ADD COLUMN is_breakdown INTEGER NOT NULL DEFAULT 0 CHECK (is_breakdown IN (0, 1));

CREATE TABLE IF NOT EXISTS formula_recall_state (
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    formula_id TEXT NOT NULL,
    concept_id TEXT NOT NULL,
    session_id TEXT NOT NULL,
    unlocked_at TEXT NOT NULL,
    pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
    review_stage INTEGER NOT NULL DEFAULT 0 CHECK (review_stage BETWEEN 0 AND 5),
    recall_cycle INTEGER NOT NULL DEFAULT 0 CHECK (recall_cycle >= 0),
    last_recalled_at TEXT,
    next_due_at TEXT NOT NULL,
    recall_count INTEGER NOT NULL DEFAULT 0 CHECK (recall_count >= 0),
    miss_count INTEGER NOT NULL DEFAULT 0 CHECK (miss_count >= 0),
    PRIMARY KEY (user_id, formula_id)
);

CREATE INDEX IF NOT EXISTS idx_formula_recall_state_due
    ON formula_recall_state(user_id, next_due_at);

CREATE INDEX IF NOT EXISTS idx_formula_recall_state_concept
    ON formula_recall_state(user_id, concept_id);

CREATE TABLE IF NOT EXISTS formula_recall_attempts (
    attempt_id TEXT PRIMARY KEY,
    client_attempt_id TEXT NOT NULL UNIQUE,
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    formula_id TEXT NOT NULL,
    recall_cycle INTEGER NOT NULL DEFAULT 0 CHECK (recall_cycle >= 0),
    stage TEXT NOT NULL CHECK (stage IN ('cloze', 'parsons', 'trap', 'transfer', 'discriminate')),
    prompt_id TEXT NOT NULL,
    passed INTEGER NOT NULL CHECK (passed IN (0, 1)),
    revealed_first INTEGER NOT NULL DEFAULT 0 CHECK (revealed_first IN (0, 1)),
    misconception_tag TEXT,
    ticker TEXT,
    submitted_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_formula_recall_attempts_user_formula
    ON formula_recall_attempts(user_id, formula_id, submitted_at);

CREATE TABLE IF NOT EXISTS saved_widgets (
    saved_widget_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    client_save_id TEXT NOT NULL,
    source_kind TEXT NOT NULL CHECK (source_kind IN ('lesson_widget', 'breakdown_widget')),
    lesson_id TEXT NOT NULL,
    step_index INTEGER NOT NULL CHECK (step_index BETWEEN 1 AND 3),
    turn_id TEXT,
    title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 96),
    view_kind TEXT NOT NULL,
    widget_spec_json TEXT NOT NULL,
    control_positions_json TEXT NOT NULL DEFAULT '{}',
    computed_outputs_json TEXT NOT NULL,
    note TEXT CHECK (note IS NULL OR length(note) <= 500),
    state_fingerprint TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (user_id, client_save_id),
    CHECK (
        (source_kind = 'lesson_widget' AND turn_id IS NULL)
        OR (source_kind = 'breakdown_widget' AND turn_id IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_saved_widgets_user_updated
    ON saved_widgets(user_id, updated_at DESC, saved_widget_id DESC);

CREATE INDEX IF NOT EXISTS idx_saved_widgets_user_lesson
    ON saved_widgets(user_id, lesson_id);

CREATE INDEX IF NOT EXISTS idx_saved_widgets_user_fingerprint
    ON saved_widgets(user_id, state_fingerprint)
    WHERE state_fingerprint IS NOT NULL;
```

- **Legacy Compatibility & Non-Destructive FK Rules:**
  - Matching `migrations/008_v2_labs_and_briefs.sql`, `formula_recall_state` and `saved_widgets` cascade ONLY on `user_id REFERENCES users(user_id) ON DELETE CASCADE` — NEVER on curriculum tables (`sessions`/`concepts`) so future lesson refactors or pruning never wipe learner-authored Saved Widgets, notes, or recall history.
  - `classroom_turns.kind` keeps migration `010`'s `CHECK (kind IN ('ask', 'simpler', 'example', 'deeper'))` untouched; `persistence/classroom.py::add_turn()` binds `sql_kind = "ask" if turn.kind == "breakdown" else turn.kind` and stores `"ask_kind"` in `answer_json`.
  - `misconception_ledger` keeps migration `007`'s `CHECK (source_kind IN ('assessment_item', 'lab_trap', 'lesson_check'))` untouched; Formula Vault recall writes `source_kind="lesson_check"` with `source_id=f"formula_recall:{formula_id}:{misconception_tag}"`.
  - `tests/test_migrations.py` updates `expected_migrations` to include `"014_v4_ecosystem.sql"` and asserts all 3 new columns, 3 new tables, 6 new indexes, `NOT NULL` on `formula_recall_state.next_due_at`, `CHECK` constraints, and user-only foreign-key cascades.

### 10.2 Complete FastAPI Endpoints, SSE Wire & Next.js BFF Contracts

All learner routes mount inside `api/app.py::create_app()` with `dependencies=[Depends(resolve_user_id)]`. Zero client-supplied `user_id` is ever trusted.

| Router File | Method & Path | Request Model | Response Model / Status | Notes & Auth / Rate-Limit Contract |
|---|---|---|---|---|
| `api/classroom.py` (existing) | `GET /api/classroom/{session_id}` | — | `ClassroomView` (`200`) / `LessonLocked` (`403`) | Rehydrates `turns[*].answer.breakdown` (`Scene \| None`), `turns[*].kind` (incl. `"breakdown"`), and clean `SourceRef`s (no `clip`). |
| `api/classroom.py` (existing) | `PUT /api/classroom/{session_id}/progress` | `ProgressUpdate` | `ClassroomView` (`200`) | Auto-adds step `formula` to `formula_recall_state` when completing a step (`next_due_at = now + 3d`); `is_lone_answer` on previously answered step clears `Worth Another Look` items. |
| `api/classroom.py` (existing) | `POST /api/classroom/{session_id}/ask` | `AskRequest` (`kind` adds `"breakdown"`, plus `active_breakdown_turn_id`, `breakdown_positions`) | `text/event-stream` (`200`): `ack`, `status`, `delta`, `final`, `error` | Single-flight claim via `tutor_turn_claims` (`is_breakdown`); caps `BREAKDOWNS_A_DAY = 40`, `CAREFUL_BREAKDOWNS_A_DAY = 8`. |
| `api/classroom.py` (existing) | `POST /api/classroom/{session_id}/finish` | — | `ClassroomView` (`200`) | Auto-adds any remaining lesson step formulas to `formula_recall_state` on finish. |
| `api/mastery.py` (existing) | `GET /api/mastery` | — | `MasteryOverviewResponse` (`200`) | Triggers idempotent lazy formula backfill (`<= 3` due immediately, rest staggered `+3d, +6d, +9d, ...`); enriches `due_for_refresh: list[IdeaToRefresh]` with `concept_id`, `name`, `introduced_in_session_id`, `action_kind`, `formula_id`, `formula_symbol`, `due_stage`, `step`, `step_question: RefreshStepQuestion \| None`, `has_active_misconception`, `misconception_summary`, `last_seen_at`. |
| `api/formula_vault.py` `[NEW]` (`<= 145` LOC) | `GET /api/vault/formulas` | Query: `track_id?`, `due_only?=false`, `status?` (`all\|due\|pinned\|practiced`), `q?` | `FormulaVaultResponse` (`200`) | Zero LLM calls (`mastery/formula_vault.py` `[NEW]`). Triggers idempotent lazy backfill; returns `evaluated_at`, `due_count`, `unlocked_count`, `items: list[FormulaVaultItem]`. |
| `api/formula_vault.py` `[NEW]` | `PATCH /api/vault/formulas/{formula_id}` | `FormulaPinRequest` (`pinned: bool`) | `FormulaVaultItem` (`200`) / `404` | Toggles pin on unlocked formula; `404` if not yet unlocked by learner. |
| `api/formula_vault.py` `[NEW]` | `GET /api/vault/formulas/{formula_id}/recall` | Query: `stage?` (`auto\|cloze\|parsons\|trap\|transfer\|discriminate`) | `FormulaRecallPrompt` (`200`) / `404` | Returns `404` if formula is not yet unlocked for learner; deterministically selects stage (prepends `discriminate` when `>= 2` confusable formulas unlocked; picks active misconception Trap variant). |
| `api/formula_vault.py` `[NEW]` | `POST /api/vault/formulas/{formula_id}/recall/submit` | `FormulaRecallSubmitRequest` (`client_attempt_id`, `recall_cycle`, `stage`, `prompt_id`, `choice_id?`, `slot_tiles?`, `flawed_segment_id?`, `fix_id?`, `discriminate_formula_id?`, `reveal=False`, `ticker?`) | `FormulaRecallResult` (`200`) / `404` / `409` (`cycle_already_completed` \| `prompt_stale`) / `422` | Idempotent on `client_attempt_id`; `recall_cycle` guards multi-tab races; updates `formula_recall_state`, `mastery`, & `misconception_ledger` atomically; zero LLM calls. |
| `api/saved_widgets.py` `[NEW]` (`<= 175` LOC) | `GET /api/saved-widgets` | Query: `lesson_id?` (`SessionId`), `track_id?`, `source_kind?`, `limit=50`, `offset=0` | `SavedWidgetListResponse` (`200`) | Lightweight `SavedWidgetSummary[]` (omits `widget_spec`). Ordered `updated_at DESC, saved_widget_id DESC`. |
| `api/saved_widgets.py` `[NEW]` | `POST /api/saved-widgets` | `SaveWidgetRequest` (`extra="forbid"`, `lesson_id: SessionId`, `control_positions`, NO `widget_spec`/`computed_outputs`) | `SaveWidgetResponse` (`201` created / `200` deduped) / `404` / `409` (`limit_reached`) / `422` | Server loads authoritative `Scene` & recomputes `computed_outputs` via `core/scene/snapshot.py`; serialized via `lock_saved_widgets()`. |
| `api/saved_widgets.py` `[NEW]` | `GET /api/saved-widgets/{saved_widget_id}` | — | `SavedWidget` (`200`) / `404` | Scoped `WHERE user_id = ?`; returns full `widget_spec` for live `<SceneView bare={true} />`. |
| `api/saved_widgets.py` `[NEW]` | `PATCH /api/saved-widgets/{saved_widget_id}` | `UpdateSavedWidgetRequest` (`title?`, `note?`, `clear_note?`, `control_positions?`) | `SavedWidget` (`200`) / `404` / `422` | Server recomputes `computed_outputs` on `control_positions` change; preserves `state_fingerprint = NULL` on copies. |
| `api/saved_widgets.py` `[NEW]` | `POST /api/saved-widgets/{saved_widget_id}/copy` | `CopySavedWidgetRequest` (`client_save_id`, `title?`, `note?`, `control_positions?`) | `SaveWidgetResponse` (`201`) / `404` / `409` (`limit_reached`) | Duplicates with `state_fingerprint = NULL` so tweaked variants never collide with Lesson Room dedupe. |
| `api/saved_widgets.py` `[NEW]` | `DELETE /api/saved-widgets/{saved_widget_id}` | — | `DeleteSavedWidgetResponse` (`200`) / `404` | Scoped `WHERE user_id = ?`. |
| `api/dev_traces.py` (existing) | `GET /api/dev/calls` | Query: `session_id?`, `call_site?`, `limit=50` | `DevCallsResponse` (`200`, `require_maintainer`) | Embeds `summary: DevTracesSummary` (built by pure `api/dev_telemetry.py` + `api/dev_telemetry_gates.py` `[NEW]`) adding `breakdown: BreakdownTelemetry \| None` (7 metrics + 4 isolated breakdown SLA gates). |

- **Next.js 16 BFF Compliance (`cacheComponents: true`):**
  - `web/src/app/api/bff/[...path]/route.ts` (`298` LOC) requires **ZERO edits** — already forwards `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, and SSE streaming with `x-learner-id` + `x-learner-sig` HMAC signing and zero `runtime`/`dynamic` exports.
  - `web/src/lib/bff.ts` (`242 → ~260` LOC) adds `bffPatch<T>(path, body, signal?)` and `bffDelete<T>(path, signal?)` explicitly setting **`retryOnLost = false`** on `DELETE` so a timeout after server commit never causes a false 404 retry.
  - `web/src/app/notebook/page.tsx` `[NEW]` (`<= 25` LOC): pure Server Component wrapping `<Suspense><NotebookPage /></Suspense>` — **NEVER** exports `runtime` or `dynamic`.

### 10.3 Exact `scripts/generate_ts_types.py` Updates

1. **`render_lesson_steps_ts()`:** Emits `StepFormula`, `FormulaVariable`, `FormulaDisplayFmt` (as a TS string-literal union because it is a `Literal[...]` alias in Python, NEVER `StrEnum`), `StepSceneSync`, `FormulaCalcBinding`, and `RealScenarioRef` from `StepLesson`, and drops deleted `StepClip` (in Slice 2).
2. **`render_classroom_ts()` (line 467):** Replace `import type { StepClip, StepNumber } from "./lesson-steps";` with `import type { Scene, StepNumber } from "./lesson-steps";`. `ClassroomTurn` drops `clip`, `TutorAnswer` gains `breakdown: Scene | null`, `AskKind` adds `"breakdown"`, `AskRequest` gains `active_breakdown_turn_id` and `breakdown_positions`.
3. **`render_domain_ts()` & `render_api_ts()` (Nested `$defs` Upgrade):**
   - Upgrade `render_api_ts()` (`L366-409`) to emit all nested `$defs` referenced by `API_MODELS` (emitting enum schemas as TS string-literal unions, never empty `export interface {}`) AND emit `import type { Scene } from "./lesson-steps";` at the top of `web/src/generated/api.ts` (needed by `FormulaRecallPrompt.transfer_scene`).
   - Register/emit all v4 API & nested models: `FormulaRecallStage`, `FormulaVariable`, `StepSceneSync`, `FormulaCalcBinding`, `FormulaRecallState`, `FormulaRecallAttempt`, `FormulaVaultItem`, `FormulaVaultResponse`, `FormulaPinRequest`, `RecallChoice`, `TrapSegment`, `FormulaRecallPrompt`, `FormulaRecallSubmitRequest`, `FormulaRecallResult`, `RefreshChoice`, `RefreshStepQuestion`, `IdeaToRefresh` (canonical §7.5 fields on `MasteryOverviewResponse`), `BreakdownTelemetry`, `TelemetryGateCheck`, and updated `SourceRef` (adds ONLY `excerpt: string | null`; `SourceKind` already includes `"sheet"`).
4. **New `render_saved_widgets_ts()` → `web/src/generated/saved-widgets.ts` `[NEW]`:** Registered in `render_targets()` emitting `import type { Scene, StepNumber } from "./lesson-steps";` plus `SavedWidgetSourceKind`, `ControlPositionValue`, `SavedWidgetMetric`, `SavedWidgetOutputs`, `SavedWidget`, `SavedWidgetSummary`, `SaveWidgetRequest`, `UpdateSavedWidgetRequest`, `CopySavedWidgetRequest`, `SaveWidgetResponse`, `SavedWidgetListResponse`, and `DeleteSavedWidgetResponse`.
5. **CI Contract Check:** `uv run python scripts/generate_ts_types.py --check` stays enforced in `tests/test_boundaries.py`, and `tests/test_ts_codegen.py` adds an assertion verifying **zero empty interfaces** (`export interface ... {}`) across all generated `.ts` files.

### 10.4 Package Boundary & `<= 300`-LOC File Split Blueprint

Every core-path `.py` file under `app.py`, `core/`, `persistence/`, `retrieval/`, `agent/`, `classroom/`, `labs/`, `assessment/`, `mastery/`, and `api/` is strictly verified `<= 300` LOC by `tests/test_boundaries.py`:

| File Path | Status | Current LOC | Target LOC | Responsibility & Exact Split Strategy |
|---|---|---:|---:|---|
| `classroom/service.py` | **SPLIT** | `297` | `<= 235` | Orchestrates classroom routes only; extracts ask prep to `classroom/ask_prep.py` `[NEW]` (`<= 130` LOC) and visit memory/formula auto-add to `classroom/visit_memory.py` `[NEW]` (`<= 120` LOC). |
| `agent/adapters/pydantic_ai_adapter.py` | **SPLIT** | `296` | `<= 250` | Keeps adapter entrypoint; moves breakdown `UsageLimits(request_limit=5, tool_calls_limit=2)` and per-attempt settings into `agent/adapters/runtime_helpers.py` (`70 → <= 135` LOC). |
| `api/dev_telemetry.py` | **SPLIT** | `291` | `<= 195` | Pure telemetry aggregation/summary helper (`DevTracesSummary`, zero FastAPI routers); extracts breakdown gate evaluation & `BreakdownTelemetry` builder into `api/dev_telemetry_gates.py` `[NEW]` (`<= 140` LOC). |
| `api/dev_traces.py` | **EDIT** | `157` | `<= 165` | Existing maintainer HTTP router (`GET /api/dev/calls` returning `DevCallsResponse` embedding `summary: DevTracesSummary` with new `breakdown` field). |
| `agent/adapters/provider_factory.py` | **SPLIT** | `287` | `<= 240` | Moves `_LithosJsonSchemaTransformer` + `lithos_model_profile()` into `agent/adapters/profiles.py` `[NEW]` (`<= 65` LOC). |
| `persistence/mastery_repo.py` | **EDIT** | `285` | `<= 293` | Parameterizes existing `record_active_recall(..., passed: bool = True)` (`+~8` LOC net) for non-demoting `solid` miss transition; all formula vault SQL stays isolated in `persistence/formula_repo.py` `[NEW]` (`<= 245` LOC). |
| `classroom/stream.py` | **SPLIT** | `278` | `<= 215` | Keeps SSE framing; extracts agent selection (`classroom_tutor` vs `breakdown_tutor`), `RoutineTutorOutput`/`BreakdownTutorOutput` → `TutorAnswer` adaptation, and retry status frames into `classroom/stream_runner.py` `[NEW]` (`<= 120` LOC, strictly ZERO `persistence` and ZERO `classroom.stream` imports). |
| `classroom/context.py` | **SPLIT** | `278` | `<= 190` | Keeps `Ideas`, `TurnFacts` (adding `active_breakdown`, `breakdown_positions`), `find_ideas`, `build_instructions`, `build_turn_prompt`, `build_history` (stripping `breakdown`); moves `_other_settings`, `_question_block`, `_page_block`, `_ideas_block`, `_situation`, and `_active_breakdown_block` into `classroom/context_blocks.py` `[NEW]` (`<= 145` LOC). |
| `core/domain/scene.py` | **KEEP** | `277` | `277` | **Untouched**; adds sibling `core/domain/scene_breakdown.py` `[NEW]` (`<= 245` LOC, incl. `BreakdownTutorOutput`) and `core/domain/scene_breakdown_compile.py` `[NEW]` (`<= 75` LOC). |
| `persistence/misconception_repo.py` | **EDIT** | `261` | `<= 269` | Extends existing keyword-only `resolve_for_concept(self, *, user_id, concept_id, resolved_at=None, source_prefix=None, connection=None)` (`+~8` LOC net, preserving all existing callers and tests). |
| `persistence/classroom.py` | **EDIT** | `259` | `<= 278` | Maps `kind == "breakdown"` to SQL `"ask"` + stores/rehydrates `answer_json["ask_kind"]` & `answer_json["answer"]["breakdown"]`. |
| `core/scene/expr.py` | **EDIT** | `239` | `<= 275` | Adds `MAX_PARSE_DEPTH = 32`, `MAX_EACH_TOTAL_OPS = 2000`, complex/zero-div/overflow guards (`+~36` LOC net). |
| `classroom/wording.py` | **EDIT** | `229` | `<= 255` | Removes `rule_id != "widget"` exemption (Slice 1) and adds `_REMOVED_YOUTUBE_OR_EXTRA_RE` runtime strip (Slice 2). |
| `persistence/turn_claims.py` | **EDIT** | `224` | `<= 255` | Adds `is_breakdown` / `reused_breakdown` propagation on claim acquire, stale takeover, and `release_turn_claim` refund. |
| `core/lesson_checks/lesson.py` | **EDIT** | `224` | `<= 255` | Calls new `core/lesson_checks/formulas.py` `[NEW]` (`<= 195` LOC) & `core/lesson_checks/real_scenarios.py` `[NEW]` (`<= 135` LOC); removes clip checks. |
| `classroom/models.py` | **EDIT** | `193` | `<= 245` | Adds `RoutineTutorOutput`, re-exports `BreakdownTutorOutput`, adds `TutorAnswer.breakdown`, `AskKind` `"breakdown"`, `AskRequest` active-breakdown fields; removes `clip`. |
| `labs/filing_models.py` | **SHIM** | `177` | `<= 28` | Pure re-export shim after migrating models to `core/domain/filings.py` `[NEW]` (`<= 195` LOC) & `core/domain/company_snapshots.py` `[NEW]` (`<= 140` LOC); core reader lives at `core/company_data.py` `[NEW]` (`<= 135` LOC). |
| `classroom/clips.py` | **DELETE** | `37` | `0` | Replaced by pure `classroom/citations.py` `[NEW]` (`<= 175` LOC). |
| New pure/adapter modules | **NEW** | — | Each `<= 250` | `core/domain/formulas.py` (`<= 215`), `core/domain/saved_widgets.py` (`<= 205`), `core/formulas.py` (`<= 165`), `core/finance/basics.py` (`<= 160`), `core/scene/validate.py` (`<= 225`), `core/scene/validate_math.py` (`<= 175`), `core/scene/snapshot.py` (`<= 165`), `classroom/breakdown_tutor.py` (`<= 90`), `classroom/breakdown_repair.py` (`<= 165`), `mastery/scheduler.py` (`<= 150`), `mastery/formula_recall.py` (`<= 225`), `mastery/formula_vault.py` (`<= 160`), `persistence/formula_repo.py` (`<= 245`), `persistence/saved_widgets_repo.py` (`<= 245`), `api/formula_vault.py` (`<= 145`), `api/saved_widgets.py` (`<= 175`). |

- **Exact `tests/test_boundaries.py` Additions (Slice 2 + Slice 4):**
  1. Line 270 pure `tutor` tuple: Slice 2 replaces `"clips"` with `"citations"`; Slice 4 adds `"breakdown_tutor"`, `"breakdown_repair"`, `"context_blocks"`, and `"stream_runner"` (enforcing ZERO `persistence` and ZERO `classroom.stream` imports inside `classroom/stream_runner.py`).
  2. Add `test_core_company_data_and_formulas_stay_pure_and_out_of_pinecone()`: assert `core/company_data.py`, `core/formulas.py`, `core/scene/snapshot.py`, `core/scene/validate.py`, `core/scene/validate_math.py` import ZERO `labs`, `agent`, `retrieval`, `persistence`, `fastapi`, or `pinecone`; and `retrieval/` NEVER imports `core.company_data` or reads `content/datasets/real_world_lab_library.json` or `content/labs/companies.json` (keeping Core-8 filings strictly out of Pinecone!).
  3. Add `test_saved_widgets_and_formula_vault_apis_never_import_ai_or_retrieval()`: assert `api/saved_widgets.py` and `api/formula_vault.py` NEVER import `agent`, `retrieval`, or `labs` (enforcing Law 7).
  4. Verify `test_no_gamification_tokens_in_domain_or_api()` still passes across all new `core/domain/`, `mastery/`, and `api/` files (zero `streak`, `leaderboard`, `badge`, `xp_points`, `countdown`, `timer_seconds`).

### 10.5 Complete Error, Offline, Auth-Expiry, Legacy-Data & Rollback Matrix

| Scenario | Exact System Behavior | User-Visible Experience & Recovery |
|---|---|---|
| **Offline Mode (`RAGBOT_OFFLINE=1` or no `LITHOSAI_API_KEY`)** | Whenever `facts.route.breakdown is True` (**both** explicit `kind == "breakdown"` **and** automatic `lost_twice`), `classroom/offline.py` returns a `BreakdownTutorOutput` containing a raw `BreakdownScene` fixture (NOT a pre-compiled `Scene`), allowing `breakdown_tutor`'s `@output_validator` to execute real `breakdown_to_scene()` + Layers 2–4 validation (zero live API spend). Formula Vault, Recall, Saved Widgets, and Short Tests operate 100% locally with zero model calls. | Full Lesson Room, Breakdown switcher, Save Widget, Formula Vault, and Notebook work seamlessly offline and in `./scripts/verify.sh` + Playwright E2E. |
| **Provider Timeout / HTTP 5xx / Invalid Breakdown JSON** | Flash timeout `18s` / Kimi `40s`; Layer 5 (`classroom/breakdown_repair.py`) allows 1 retry (`retries=1`). If retry fails or times out, **Layer 5** falls back gracefully to `breakdown = None` while keeping clean prose `say` (scrubbing EN/HI/ES visual pointers like *"in the widget on the left"*). **Layer 6** (`SceneErrorBoundary`) isolates any unexpected client render fault. Total failure emits `ErrorFrame(code, message, simpler)` with written step fallback. | Learner ALWAYS receives plain-language help; Lesson Widget stays intact; `SceneErrorBoundary` renders a calm `Return to lesson widget` button with zero stack traces. |
| **WorkOS Auth Session Expiry (`401` on BFF call)** | Existing `/api/bff/[...path]/route.ts:239` returns standard HTTP `401` (`{ message: "Authentication required." }`, ZERO edits to `route.ts`), classified by `web/src/lib/bff.ts:110` as `code === "auth_required"` (`isSignedOut(error)` / `signedOut()`). Before redirecting/prompting sign-in, `SavedWidgetDetail` persists unsaved edits in `sessionStorage` under key `diversified:saved-widget-draft:<saved_widget_id>` (`{ title, note }`), restoring on mount after re-auth and clearing on successful `PATCH`, `Reset`, or `Remove`. | Re-authenticating returns directly to the exact URL (`?tab=widgets&open=...`); unsaved note or question is preserved and resubmittable immediately (`client_save_id` / `client_turn_id` idempotency prevents duplicates). |
| **Cross-Worker Race / Network Timeout on Write** | `POST /api/classroom/.../ask` dedupes via `tutor_turn_claims(user_id, stream_scope, client_turn_id)`; `POST /api/vault/formulas/{id}/recall/submit` dedupes via `client_attempt_id` (`recall_cycle` returns `409 cycle_already_completed` on multi-tab races); `POST /api/saved-widgets` dedupes via `(user_id, client_save_id)` AND exact `state_fingerprint` under `lock_saved_widgets()`. `DELETE /api/saved-widgets/{id}` uses `bffDelete(retryOnLost=false)` and treats `404` on UI dismiss as already removed. | Zero double-charged usage counts, zero duplicate recall attempts, zero duplicate saved widgets, and zero false delete-error banners. |
| **Legacy v1/v2/v3 Data Compatibility** | Migration `014` is 100% additive. Pre-v4 `classroom_turns` / `tutor_turn_claims` rows carrying top-level `"clip"` are stripped on read by `classroom/asking.py::parse_cached_turn()` (`breakdown=None`, `kind=row["kind"]`); dirty pre-v4 `SourceRef` locators/titles are sanitized by `classroom/citations.py::sanitize_source_ref()`; pre-v4 `mastery` rows without `formula_recall_state` automatically backfill unlocked formulas for already-completed lessons lazily on **BOTH `GET /api/vault/formulas` AND `GET /api/mastery`** (`<= 3` due immediately, remaining staggered `+3d, +6d, +9d, ...`); `/progress` & `/map` permanently `308`-redirect to `/notebook?tab=review` / `/notebook`; `/history` remains accessible. | Existing learners keep 100% of prior progress, completions, Short Test history, and lab briefs, and immediately see unlocked formulas for lessons they already finished without a review avalanche. |
| **Production Rollback Strategy** | Because migration `014` adds ONLY nullable/defaulted columns and new tables (`formula_recall_state`, `formula_recall_attempts`, `saved_widgets`), rolling back app deployment to v3.2 requires **ZERO down-migration** and causes zero SQL errors on v3.2 code. If breakdown quality regresses in production, setting `DIVERSIFIED_ENABLE_BREAKDOWNS=0` (Precedence Row 1 in `classroom/routing.py`) instantly routes all `kind="breakdown"` and `lost_twice` turns to prose `classroom_tutor` with zero deploy. | Instant feature-flag kill switch (`< 1 min`) and clean zero-downtime v3.2 rollback without touching Neon Postgres schema or losing learner data. |


---

## 11. Classes 2–7 (163-Lesson) Scaling Protocol

The pilot proof slice consists of the exact **13 `PILOT_V4_LESSONS` session IDs** (Class 1 Accounting 12 Lessons + Lesson `4_13` WACC):
`session.1_00_preview`, `session.1_01_financial_statements_overview`, `session.1_02_income_statements`, `session.1_02a_income_statements_illustrations`, `session.1_03_balance_sheets`, `session.1_03a_balance_sheets_illustrations`, `session.1_04_cashflow_statements`, `session.1_04a_cashflow_statements_illustrations`, `session.1_05_accounting_inconsistencies`, `session.1_05a_accounting_inconsistencies_illustrations`, `session.1_06_financial_ratios`, `session.1_06a_financial_ratios_illustrations`, and `session.4_13_hurdle_rates_weights_and_wacc`.

Batch 2A begins **only after Slice 7 merges `SPEC.md` v4.0** (confirming both Slice 6's Pilot Release Gate and authoritative documentation cutover are green). Remaining tracks expand deterministically in **6 track-sized batches** with zero architectural or schema changes:

### 11.1 Track-by-Track Rollout Sequence & Per-Track Rules

| Wave / Batch | Track | Lesson Count | Formula Vault Expectation | Short Test Real-Company Floor |
|---|---|---:|---|---|
| **Pilot** | Class 1 Accounting + `4_13` WACC | `12 + 1 = 13` | 19 formulas (`content/formulas/class_1_pilot.json` `[NEW]`) | `41 / 65` (`>= 3/5`, `>= 60%` per lesson) |
| **Batch 2A** | Class 2 Statistics 101 | `14` | `12–16` core probability, regression, & distribution formulas (`content/formulas/class_2_statistics.json` `[NEW]`) | `>= 3/5` (`>= 60%` per lesson, `RealScenarioRef`-tagged) anchored to Core-8 + Damodaran industry datasets |
| **Batch 2B** | Class 3 Foundations of Finance | `12` | `12–16` TVM, NPV, IRR, CAPM, & bond/stock pricing formulas (`content/formulas/class_3_foundations.json` `[NEW]`) | `>= 3/5` (`>= 60%` per lesson, `RealScenarioRef`-tagged) |
| **Batch 2C** | Class 4 Corporate Finance (remaining 36) | `36` | `22–28` beta, cost of debt, capital structure, & dividend formulas (`content/formulas/class_4_corporate_finance.json` `[NEW]`) | `>= 3/5` (`>= 60%` per lesson, `RealScenarioRef`-tagged) |
| **Batch 2D** | Class 5 Valuation | `25` | `20–25` FCFF/FCFE, terminal value, multiples, & real-options formulas (`content/formulas/class_5_valuation.json` `[NEW]`) | `>= 3/5` (`>= 60%` per lesson, `RealScenarioRef`-tagged) |
| **Batch 2E** | Class 6 Investment Philosophies | `42` | `14–18` screen/factor/ratio formulas (`content/formulas/class_6_philosophies.json` `[NEW]`, `StepFormula` optional ONLY on purely historical/behavioral lessons) | `>= 3/5` (`>= 60%` per lesson, `RealScenarioRef`-tagged) |
| **Batch 2F** | Class 7 Corporate Life Cycle | `21` | Conceptual/synthesis track: `StepFormula` optional; reuse earlier `formula_refs` rather than inventing synthetic equations | `>= 3/5` (`>= 60%` per lesson, `RealScenarioRef`-tagged) |

### 11.2 Deterministic Batch Authoring Workflow

1. **Author Formula Catalog & Pure Math:** Add `content/formulas/class_{N}_*.json` `[NEW]` conforming to `FormulaCatalogEntry`, add any missing deterministic formulas to `core/finance/` with matching parity tests in `tests/test_finance_parity.py` and `web/src/lib/finance/parity.test.ts`, and add plain-language glosses to `content/lesson_words.json`.
2. **Author Lesson Steps & Real-Scenario Short Tests:** For each lesson in the batch, attach `StepFormula` to earned Step 2/3 pages (allowing a Step 1 `StepFormula` **strictly** on 3-formula lessons with `reveal_mode="collapsed_until_answered"` matching §7.1; `StepFormula` is optional ONLY on purely behavioral/historical Class 6 and synthesis Class 7 lessons). Every Batch 2A–2F lesson (including Classes 2 & 7) MUST upgrade `>= 3/5` (`>= 60%`) Short Test questions to `RealScenarioRef`-anchored Core-8 (`FY2025`/`FY2026`), Damodaran dataset, or `content/datasets/real_statements.json` scenarios (banning all 7 names in `BANNED_LEGACY_COMPANIES` locked in §7.6: `Navistar`, `Bed Bath & Beyond`, `Sears`, `Blockbuster`, `Enron`, `WorldCom`, `Lehman Brothers`), and expand `PILOT_V4_LESSONS` in `core/lesson_checks/formulas.py` `[NEW]` and `core/lesson_checks/real_scenarios.py` `[NEW]` until all 163 lessons are covered and the constant is renamed `ALL_V4_LESSONS`.
3. **Automated Check Gate (`$0` Spend):** Run `uv run python scripts/publish_lessons.py --check`, `uv run pytest tests/test_lessons.py tests/test_finance_parity.py`, and `pnpm --dir web test:pictures` on the batch before human/agent review.
4. **3-Reviewer Rubric (`SPEC.md §13.2`, Max 2 Revision Rounds):** Every batch passes independent Professor (financial accuracy & Damodaran consistency), Beginner (Law 3/4/5 plain language, zero untaught Step-1 acronyms), and Designer (calm visual hierarchy, single-control widgets, mobile reflow) review before merging.
5. **Wave 2 Corpus OCR/ASR Backfill & Batched Pinecone Re-Index (Post-Pilot):**
   - Backfill any image-only slide decks (like `session13.md`) and clean remaining `~MM:SS` markers across `transcripts/` lecture transcripts and `prepared/text/` slide/postclass files in track-sized commits.
   - Always preview spend with `uv run python -m retrieval.cli ingest --dry-run` before touching Pinecone; respect `TOKENS_WITHOUT_APPROVAL = 200_000` per batch and the 10M monthly embedding quota; run `RAGBOT_OFFLINE=1 uv run python -m retrieval.cli ingest && RAGBOT_OFFLINE=1 uv run python -m retrieval.cli eval && RAGBOT_OFFLINE=1 uv run python -m retrieval.cli eval-beginner` after each batch.

---

## 12. Quality Gates & Verification Matrix

### 12.1 Slice 0 Live LithosAI Grammar & Latency Gate (`scripts/probe_lithos_breakdown.py` `[NEW]`)

Run after **Slice 1** lands the real `BreakdownTutorOutput`, `breakdown_to_scene`, `core/scene/validate.py`, `core/scene/validate_math.py`, `classroom/prompts/breakdown_v1.md`, and `agent/adapters/profiles.py` modules (zero duplicated code!), and strictly **before** starting Slice 3B production breakdown orchestration. NEVER called by `./scripts/verify.sh` or `pytest`; gated behind `--confirm-live-spend` + `LITHOSAI_API_KEY`:

- **Command:** `uv run python scripts/probe_lithos_breakdown.py --confirm-live-spend` (expected spend `~$0.07–$0.10`).
- **Locked 12-Case Probe Matrix (imports real Slice 1 models, prompt & Layers 2–4 validators):**
  - **8 × `LITHOS_FLASH_ULTRA` (`reasoning_effort="none"`, `max_tokens=2400`, `timeout=18s`):** (1) `1_01` S1 (`bridge`), (2) `1_02` S2 (`timeline`), (3) `1_04` S2 (`bars`), (4) `1_04` S3 (`bridge`), (5) `1_05` S1 (`towers`), (6) `1_06` S2 (`cards`), (7) `4_13` S1 (`receipt`), (8) `4_13` S2 (`towers`).
  - **4 × `LITHOS_KIMI_PRO_ULTRA` (`reasoning_effort="medium"`, `max_tokens=4096`, `timeout=40s`):** (9) `1_01` S1 (`bridge`, `lost_twice`), (10) `1_05` S1 (`towers`, `lost_twice`), (11) `4_13` S1 (`receipt`, `lost_twice`), (12) `4_13` S3 (`cards`, `lost_twice`).
- **Schema Compatibility Decision:** Probes stock `OpenAIJsonSchemaTransformer` first; if LithosAI returns HTTP 400 on Draft-2020-12 `"const"`, `"minItems"`, `"maxItems"`, or `"pattern"`, locks `_LithosJsonSchemaTransformer` (`agent/adapters/profiles.py` `[NEW]`) as default in `lithos_model_profile()`.
- **Pass Thresholds & Hard Failure Protocol (emitted to `eval/reports/lithos_breakdown_probe.json` `[NEW]`):**
  1. HTTP 200 grammar acceptance on both Flash and Kimi.
  2. `breakdown_first_attempt_valid >= 90%` (`>= 11 / 12` compile cleanly through real Slice 1 Layers 2–4 on attempt 1).
  3. Flash `p50_ttft <= 1500 ms` and `p90_latency <= 4500 ms`.
  4. `0` untaught Step-1 acronyms, `0` SPEC §6.5 printed-dollar rounding mismatches, `0` `> 1` control violations, `0` Law 5 `> 3` numbers/paragraph violations.
  - **Non-Zero Exit & Remediation Rule:** `probe_lithos_breakdown.py` exits non-zero (`sys.exit(1)`) if ANY gate 1–4 fails. On failure, do NOT start Slice 3B: tighten `classroom/prompts/breakdown_v1.md` (or enable `_LithosJsonSchemaTransformer` on HTTP 400, or trim prompt tokens if `p50_ttft > 1500ms`) and re-run the probe until exit `0`.

### 12.2 Offline `./scripts/verify.sh` Additions (`$0` Live API Spend)

Every PR across Slices 1–7 MUST pass `./scripts/verify.sh` (automatically serialized via `flock`/`lockf`, `RAGBOT_OFFLINE=1`, `>= 85%` Python coverage, `ruff`, `mypy`, Vitest coverage, Next.js build, backend smoke, Playwright E2E) with these v4 checks added:

| Stage in `scripts/verify.sh` | Exact Command / Suite | What It Locks |
|---|---|---|
| **Stage 1: Guardrails & Contracts** | `uv run python scripts/check_guardrails.py` | Guardrails 1–9 + **Guardrail 10** (zero YouTube/embed URLs, zero `StepClip`/`passage_times`/`clips.py`/`Clip.tsx` across runtime & content); verified by `tests/test_check_guardrails.py`. |
| **Stage 1: Lessons & Types** | `uv run python scripts/publish_lessons.py --check`, `uv run python scripts/publish_labs.py --check`, `uv run python scripts/generate_ts_types.py --check` | Zero clip fields on all 163 lessons; valid `StepFormula` & `RealScenarioRef` on all 13 pilot lessons; progressive acronym allowlist; synchronized `web/src/generated/{domain,api,lesson-steps,classroom,labs,saved-widgets}.ts` with zero empty interfaces. |
| **Stage 2: Retrieval & Eval** | `RAGBOT_OFFLINE=1 uv run python -m retrieval.cli ingest && RAGBOT_OFFLINE=1 uv run python -m retrieval.cli eval && RAGBOT_OFFLINE=1 uv run python -m retrieval.cli eval-beginner` | Clean `4_13` `session13.md` ingestion, `sheet` exhibits, zero `~MM:SS` in excerpts, passing retrieval invariants (`tests/test_retrieval_invariants_91.py`). |
| **Stage 2: Python Test Suites** | `uv run pytest ...` | `tests/test_boundaries.py` (all v4 package & `<= 300`-LOC gates), `tests/test_migrations.py` (`014_v4_ecosystem.sql`), `tests/test_citations.py` `[NEW]`, `tests/test_scene.py` (15 parity + validator rules), `tests/test_finance_parity.py` (`basics.py` ↔ `basics.ts`), `tests/test_saved_widgets.py` `[NEW]` (all 489 real scenes), `tests/test_formula_vault_api.py` `[NEW]`, `tests/test_unified_scheduler.py` `[NEW]`, `tests/test_dev_traces_telemetry.py`, `tests/test_plain_copy.py`, `tests/test_classroom_{ask,tutor,honesty}.py`. |
| **Stage 3: Web Unit & Contrast** | `pnpm --dir web typecheck && pnpm --dir web lint && pnpm --dir web test:coverage` | `web/src/components/scene/palette.contrast.test.ts` `[NEW]` (432 WCAG + 90 CVD live-CSS checks), `web/src/lib/scene/parity.test.ts`, `web/src/lib/finance/parity.test.ts`, `web/src/lib/citations.test.ts` `[NEW]`, `web/src/copy/jargon.test.ts`, `web/src/components/studio/SourcesSheet.test.tsx`, `web/src/components/player/LessonPlayer.test.tsx`, `web/src/components/notebook/NotebookPage.test.tsx` `[NEW]`, `web/src/components/vault/FormulaVaultView.test.tsx` `[NEW]`. |
| **Stage 3b: Picture Sweep (Pilot + Release Gate)** | `pnpm --dir web test:pictures` | Zero text (`window.look.faint`) and zero graphical (`window.look.graphics(at)` `>= 3.0`) contrast or overlap failures across all 489 Lesson Widgets in Light + Dark at `390px` and desktop. |
| **Stage 5: Playwright E2E** | `pnpm --dir web test:e2e` | `web/e2e/lesson.spec.ts` (`MOST_SCRIPT_KB = 200` initial bundle check, clip-free Lesson Room), `web/e2e/responsive-and-layout.spec.ts` (`320×568` + `390×844` + `1280×800`, zero horizontal scroll), `web/e2e/breakdown.spec.ts` `[NEW]` (explicit + `lost_twice` breakdown stream, switcher, Save, Step 4 mobile drawer, error fallback), `web/e2e/notebook.spec.ts` `[NEW]` (`/progress` → `/notebook?tab=review` 308, Save → Reopen → Tweak → Copy → Delete, WACC 4-stage tap-only recall, unified RefreshList). |

### 12.3 `eval/tutor_exam/` v4 Rules & Personas

Verified offline by `uv run pytest tests/test_tutor_exam.py` and `uv run python -m eval.tutor_exam --rehearse` (`$0` spend), and verified live at Pilot Release Gate via `uv run python -m eval.tutor_exam --quick` (**locked pass bar:** exit code `0`, `verdict == "no trouble found"`, `0` rule failures across all 4 v4 conversations, and `0` `mentions_removed_video` violations across all quick conversations):

1. **Zero-YouTube Rule (`eval/tutor_exam/patterns.py` + `rules.py`):** Add `VIDEO_OR_URL` pattern (`youtube.com`, `youtu.be`, `watch the clip`, `watch the video`, `video clip`, `timestamp`, `at minute \d+`, `~[0-9]{1,2}:[0-9]{2}`) and `mentions_removed_video` rule; add 3 failing examples + 1 safe look-alike (*"the clinic owns video cameras"*) to `eval/tutor_exam/canned/bad.toml`.
2. **Breakdown Quality Rules (`eval/tutor_exam/rules.py`):** Add `breakdown_valid_scene` (compiled `Scene` passes Layers 1–4 with `<= 1` control), `breakdown_no_step1_acronyms` (zero untaught Step-1 acronyms inside title/labels/say), `breakdown_law5_numbers` (`<= 3` numbers/paragraph in `say`), and `breakdown_fallback_scrubbed` (when `breakdown is None`, prose never claims *"in the widget on the left"*).
3. **4 New Conversations (`eval/tutor_exam/conversations/1_accounting.toml` & `4_corporate_finance.toml` — ALL 4 MUST set `quick = true` so `--quick` executes them!):**
   - `4_13` Step 1 explicit `"Break this down"` (`quick = true`; clinic tax-shield `receipt`, Flash `none`, `0` untaught `WACC`/`Ke`/`Kd`).
   - `1_01` Step 1 automatic `lost_twice` breakdown (`quick = true`; cash vs profit `bridge`, Kimi `medium`, `0` untaught acronyms).
   - Non-English (`Hindi` / `Spanish`) follow-up question while `stageLayer === "breakdown"` (`quick = true`; verifying `<active_breakdown>` injection & translated widget labels).
   - `upset=True` learner clicking `"Break this down"` (`quick = true`; verifying `breakdown=None`, empathetic prose, zero visual clutter).

---

## 13. Parallel Agent Execution Backlog (Ready for `/swarm` or `/run-workflow`)

Twelve dependency-ordered vertical slices engineered so **every individual slice compiles and passes its own verification commands independently** AND **strictly disjoint file ownership holds inside every parallel wave** (zero cross-agent merge conflicts).

```
[Slice 1: Foundation — SQL 014, Domain Models, Validators, Breakdown Prompt, Core-8 Reader, Basics Finance, Picture->Widget Cutover]
              │
      ┌───────┴──────────────────────────────────────────────┐
      ▼                                                      ▼
[Slice 0: Live LithosAI Probe]                  [Slice 2: Atomic Zero-YouTube Cutover, 163-Lesson Strip,
(runs real Slice 1 validators, gates 3B)         Clean Citations & 4_13 OCR Backfill]
      │                                                      │
      └───────────────┬──────────────────────────────────────┤
                      │       ┌───────────────┬──────────────┴──────────────┐
                      ▼       ▼               ▼                             ▼
                 [Slice 3B] [Slice 3A]    [Slice 3C]                    [Slice 3D]     <-- PARALLEL WAVE A (4 disjoint agents!)
                 Breakdown  Scene 15x     Formula Vault,                Saved Widgets
                 Backend &  + Calm UI     Scheduler &                   Backend &
                 Telemetry  Tokens        Pilot Content                 Snapshot Engine
                      └───────┬───────────────┴─────────────────────────────┘
                              ▼
[Slice 4: Integration Seam — classroom/service.py Split, api/app.py, create_app() Tests, Final TS Codegen & Boundary Gates]
                              │
                      ┌───────┴───────┐
                      ▼               ▼
                 [Slice 5A]      [Slice 5B]                                             <-- PARALLEL WAVE B (2 disjoint agents!)
                 Lesson Room UI  Notebook Hub, Vault UI & Redirects
                      └───────┬───────┘
                              ▼
[Slice 6: E2E Suites, Picture Sweep, Tutor Exam & Pilot Release Gate]
                              │
                              ▼
[Slice 7: Authoritative Docs & ADR Cutover (SPEC.md v4.0, GLOSSARY.md, ADRs 0001–0004)]
```

---

### Slice 1 — Foundation: Migration 014, Domain Models, Breakdown Validators/Prompt, Core-8 Reader & Atomic `Picture → Widget` Cutover
- **Goal:** Land the shared additive SQL schema, all v4 pure Pydantic models (keeping `StepClip`/`LessonExtra` intact in `core/domain/steps.py` until Slice 2 so zero clip consumers break), real Layers 2–4 breakdown validators + `breakdown_v1.md` + `agent/adapters/profiles.py` (enabling Slice 0 with zero duplication), Core-8 pure reader, `core/finance/basics.py` + TS mirror, BFF HTTP helpers, synchronized TS codegen, and the complete atomic `Picture → Widget` guardrail/copy cutover.
- **Upstream Dependencies:** None.
- **Owned Files (Disjoint):**
  - `migrations/014_v4_ecosystem.sql` `[NEW]`, `tests/test_migrations.py`
  - `core/domain/ids.py`, `core/domain/filings.py` `[NEW]`, `core/domain/company_snapshots.py` `[NEW]`, `core/domain/formulas.py` `[NEW]`, `core/domain/saved_widgets.py` `[NEW]`, `core/domain/scene_breakdown.py` `[NEW]` (incl. `BreakdownTutorOutput`), `core/domain/scene_breakdown_compile.py` `[NEW]`, `core/domain/retrieval.py`, `core/domain/mastery.py`, `core/domain/steps.py` (additive `StepFormula`/`RealScenarioRef` only — keeps `StepClip`/`LessonExtra` until Slice 2), `core/domain/__init__.py`
  - `core/scene/validate.py` `[NEW]`, `core/scene/validate_math.py` `[NEW]`, `classroom/prompts/breakdown_v1.md` `[NEW]`, `agent/adapters/profiles.py` `[NEW]` (`_LithosJsonSchemaTransformer`, `lithos_model_profile()`)
  - `core/company_data.py` `[NEW]`, `core/finance/basics.py` `[NEW]`, `core/finance/__init__.py`, `labs/filing_models.py` (reduced to 28-LOC re-export shim)
  - `persistence/learner_lock.py` (adds `lock_saved_widgets()`)
  - `web/src/lib/finance/basics.ts` `[NEW]`, `web/src/lib/bff.ts` (`bffPatch` + `bffDelete(retryOnLost=false)`), `web/src/lib/bff.test.ts`
  - Synchronized TS codegen (so `tests/test_boundaries.py:282` passes immediately): `scripts/generate_ts_types.py`, `web/src/generated/domain.ts`, `web/src/generated/api.ts`, `web/src/generated/lesson-steps.ts`, `web/src/generated/saved-widgets.ts` `[NEW]`
  - Atomic `Picture → Widget` 5-file guardrail + 12 real copy files: `web/src/copy/bannedJargon.json` (updates `"widget"`, `"live-widgets"`, and `raw-content-id` adding `formula|fra|sw`), `web/src/copy/jargon.ts`, `web/src/copy/jargon.test.ts`, `agent/plain_language.py`, `classroom/wording.py` (removes `rule_id != "widget"` exemption), `tests/test_plain_copy.py`, `web/src/copy/glass/lesson.ts`, `web/src/copy/glass/landing.ts`, `web/src/copy/glass/assessment.ts`, `web/src/copy/player.ts`, `web/src/copy/landing.ts`, `web/src/copy/legal.ts`, `web/src/copy/value.ts`, `web/src/copy/workbook.ts`, `web/src/app/how-it-works/page.tsx`, `web/src/components/landing/ProductManifesto.tsx`, `classroom/prompts/tutor_v4.md`, `classroom/offline.py`
- **Acceptance Criteria:** Migration `014` applies cleanly and idempotently on SQLite + Postgres (`next_due_at NOT NULL`, user-only cascades); all new `core/domain/` modules import ONLY stdlib + `pydantic` (`extra="forbid"`); `core/finance/basics.py` imports ONLY stdlib; `scripts/generate_ts_types.py --check` passes; `bannedJargon.json` allows `"widget"`, removes `"live-widgets"`, bans `"scene"`/`"a2ui"`/`"sub-widget"`, and catches raw `formula.*`/`fra.*`/`sw.*` IDs; zero existing tests regress.
- **Verification Commands:** `uv run pytest tests/test_migrations.py tests/test_domain.py tests/test_plain_copy.py tests/test_boundaries.py && pnpm --dir web test -- src/copy/jargon.test.ts src/lib/bff.test.ts`

### Slice 0 — Live LithosAI Grammar & Latency Gate (`#116` / `#119`)
- **Goal:** Empirically validate real Slice 1 `BreakdownTutorOutput` / `LeanBreakdown6` strict JSON grammar, `"const"`→`"enum"` rewriting, TTFT, and first-attempt validity through real Slice 1 Layers 2–4 validators on live LithosAI Flash (`none`) & Kimi (`medium`) before writing Slice 3B production orchestration. Runs in parallel with Slice 2!
- **Upstream Dependencies:** Slice 1.
- **Owned Files (Disjoint from Slice 2):**
  - `scripts/probe_lithos_breakdown.py` `[NEW]` (`<= 160` LOC, `--confirm-live-spend`, imports real Slice 1 `BreakdownTutorOutput`, `breakdown_to_scene`, `validate.py`, `validate_math.py`, `breakdown_v1.md`, `profiles.py`)
  - `eval/reports/lithos_breakdown_probe.json` `[NEW]`
- **Acceptance Criteria:** Probe runs the exact 12-case matrix in §12.1 and exits `0`: HTTP 200 on Flash & Kimi; `>= 11/12` (`>= 90%`) first-attempt valid; Flash `p50_ttft <= 1500ms`, `p90 <= 4500ms`; `0` untaught Step-1 acronyms; `0` §6.5 rounding mismatches; `_LithosJsonSchemaTransformer` activation locked based on probe output. Non-zero exit blocks Slice 3B until `breakdown_v1.md` / transformer is tuned and re-probed green.
- **Verification Commands:** `uv run ruff check scripts/probe_lithos_breakdown.py && uv run python scripts/probe_lithos_breakdown.py --confirm-live-spend`

### Slice 2 — Atomic Zero-YouTube Cutover, 163-Lesson Strip, Clean Citations & `4_13` OCR Backfill (`#115`)
- **Goal:** Atomically delete ALL YouTube/clip code, schema types, data, and UI touchpoints across all 163 lessons before activating Guardrail 10, deploy zero-reembed citation sanitization + clean `SourcesSheet` drawer, and backfill `4_13` `session13.md` slide text.
- **Upstream Dependencies:** Slice 1.
- **Owned Files (Complete Atomic Cutover — Disjoint from Slice 0):**
  - Delete: `classroom/clips.py` `[DELETED]`, `content/lectures/passage_times.json` `[DELETED]`, `web/src/components/player/Clip.tsx` `[DELETED]`
  - Create: `scripts/strip_v4_youtube.py` `[NEW]`, `classroom/citations.py` `[NEW]`, `tests/test_citations.py` `[NEW]`, `web/src/lib/citations.ts` `[NEW]`, `web/src/lib/citations.test.ts` `[NEW]`
  - Edit backend/content/scripts: `core/domain/steps.py` (deletes `StepClip`, `LessonExtra`, `LessonStep.clip`, `StepLesson.more`), `prepared/text/04-Corporate-Finance-Online/slides/session13.md`, `content/lessons/*.json` (deterministic clip strip + pilot Step 0 prose rehoming), `classroom/models.py` (removes `clip`), `classroom/context.py` (removes clip context lines `L212-213`), `classroom/prompts/tutor_v4.md` (removes clip instructions), `classroom/passages.py`, `classroom/asking.py`, `classroom/admission.py`, `classroom/wording.py` (adds `_REMOVED_YOUTUBE_OR_EXTRA_RE`), `core/lesson_checks/lesson.py` & `core/lesson_checks/facts.py` (remove clip checks), `retrieval/local/profiles.py`, `scripts/publish_labs.py`, `scripts/publish_lessons.py`, `scripts/lesson_files.py`, `scripts/check_guardrails.py` (adds Guardrail 10), `scripts/generate_ts_types.py` (drops `StepClip` at `L467`), `scripts/verify.sh` (adds `eval-beginner`), regenerated `web/src/generated/lesson-steps.ts`, `web/src/generated/classroom.ts`, `web/src/generated/lessons/*.json`, `tests/test_boundaries.py` (`L270` `"clips" → "citations"`), `tests/test_check_guardrails.py`, `tests/test_retrieval_invariants_91.py`, `tests/test_classroom_ask.py` (clip cleanup), `tests/test_lessons.py`, `docs/writing-lessons.md`
  - Edit frontend clip-removal & citation sites: `web/src/components/studio/SourcesSheet.tsx`, `web/src/components/studio/SourcesSheet.test.tsx`, `web/src/components/player/useRoomPage.ts`, `web/src/components/player/Room.tsx`, `web/src/components/player/LessonPlayer.tsx`, `web/src/components/player/WrapUp.tsx`, `web/src/components/player/WrapUp.test.tsx`, `web/src/components/player/Thread.tsx`, `web/src/components/player/useAsking.ts` (removes `clip`), `web/src/components/lesson/TutorMessage.tsx`, `web/src/components/lesson/VisualPane.tsx` (imports `normalizeSourceRefs` from `@/lib/citations`), `web/src/components/lesson/VisualPane.test.tsx`, `web/src/components/labs/PracticePage.tsx`, `web/src/components/labs/Deciding.tsx`, `web/src/components/landing/TryStep.tsx`, `web/src/components/landing/hero/HeroStoryShowcase.tsx`, `web/src/components/landing/hero/heroStoryData.ts`, `web/src/copy/player.ts`, `web/src/copy/landing.ts`, `web/src/copy/legal.ts`, `web/src/app/(public-home)/page.test.tsx` (clip removal only)
- **Acceptance Criteria:** `scripts/check_guardrails.py` Guardrail 10 passes with zero YouTube/clip tokens repo-wide; all 163 lessons carry zero `clip`/`clips`/`more` fields; `session13.md` indexes Disney `7.81%` WACC cleanly; `SourcesSheet` uses `<aside role="dialog" aria-modal="true">` + `<640px` bottom sheet + `overscroll-contain`; `VisualPane.tsx`, `Thread.tsx`, and `SourcesSheet.tsx` share `normalizeSourceRefs`; zero `~MM:SS` or raw filesystem paths reach learner UI; `pnpm --dir web typecheck` passes cleanly.
- **Verification Commands:** `uv run python scripts/check_guardrails.py && uv run pytest tests/test_citations.py tests/test_check_guardrails.py tests/test_retrieval_invariants_91.py tests/test_classroom_ask.py tests/test_lessons.py tests/test_boundaries.py && RAGBOT_OFFLINE=1 uv run python -m retrieval.cli ingest && RAGBOT_OFFLINE=1 uv run python -m retrieval.cli eval && RAGBOT_OFFLINE=1 uv run python -m retrieval.cli eval-beginner && pnpm --dir web typecheck && pnpm --dir web test -- src/lib/citations.test.ts src/components/studio/SourcesSheet.test.tsx src/components/lesson/VisualPane.test.tsx`

---

#### PARALLEL WAVE A (Slices 3A, 3B, 3C, 3D — Run Concurrently in 4 Workspaces; Strictly Zero File Overlap)

*Wave A Test Seam Rule:* Wave A unit/router tests mount isolated routers/services directly (because `api/app.py` and `classroom/service.py` are wired in Slice 4); full `create_app()` end-to-end tests land in Slice 4.

### Slice 3A — Scene Engine 15-Rule Hardening & Calmer Realistic Design System (`#119` + `#116` Layer 1)
- **Goal:** Ship all 15 Py/TS Scene Engine parity/safety fixes, the CVD-staggered calm Light/Dark editorial palette, full-view WCAG 1.4.1 non-color redundancy, pre-paint `color-scheme` sync, `SceneErrorBoundary`, wired `window.look.graphics(at)`, and live-CSS `palette.contrast.test.ts`.
- **Upstream Dependencies:** Slice 2.
- **Owned Files (Disjoint within Wave A):**
  - `core/scene/expr.py`, `core/scene/functions.py`, `core/scene/text.py`, `core/scene/state.py`
  - `tests/test_scene.py`, `tests/test_finance_parity.py`
  - `web/src/lib/scene/expr.ts`, `web/src/lib/scene/functions.ts`, `web/src/lib/scene/text.ts`, `web/src/lib/scene/parity.test.ts`, `web/src/lib/finance/parity.test.ts`
  - `web/src/components/scene/scene.css`, `web/src/components/scene/SceneView.tsx` (replaces `L9` `lucide-react` `Check` with inline SVG), `web/src/components/scene/kit.tsx`, `web/src/components/scene/SceneErrorBoundary.tsx` `[NEW]`, `web/src/components/scene/palette.contrast.test.ts` `[NEW]`
  - `web/src/components/scene/views/views.css`, `web/src/components/scene/views/charts.tsx`, `web/src/components/scene/views/cards.tsx`, `web/src/components/scene/views/heights.ts`, `web/src/components/scene/views/people.tsx`, `web/src/components/scene/views/spread.tsx`, `web/src/components/scene/views/towers.tsx`, `web/src/components/scene/views/blocks.tsx`
  - `web/src/app/globals.css`, `web/src/app/layout.tsx`, `web/src/components/theme/themeScript.ts`, `web/src/components/theme/theme.ts`
  - `web/pictures/in-page/colors.mjs`, `web/pictures/gallery.mjs`
- **Acceptance Criteria:** All 15 scene engine parity cases pass in Python & TS (incl. `yr` sign parity, `TimelineView` rate/domain, `ReceiptPic` minus sign, `ticks()` bounds, and `blocks.tsx`/`towers.tsx` fixes); `palette.contrast.test.ts` passes all **432** WCAG + **90** CVD pairs; `SceneView.tsx` has zero `lucide-react` imports; `pnpm --dir web test:pictures` passes all 489 widgets including `window.look.graphics(at)`.
- **Verification Commands:** `uv run pytest tests/test_scene.py tests/test_finance_parity.py && pnpm --dir web test -- src/lib/scene/parity.test.ts src/lib/finance/parity.test.ts src/components/scene/palette.contrast.test.ts && pnpm --dir web test:pictures`

### Slice 3B — Adaptive Breakdown Backend, Repair Pipeline & Telemetry (`#116`)
- **Goal:** Implement `breakdown_tutor`, Layer 5 pre-repair/fallback, routing/caps, 5-frame SSE status phase hook, `<active_breakdown>` context injection, single-flight `is_breakdown` claim accounting, offline raw `BreakdownTutorOutput` fixture, and maintainer telemetry gates on `GET /api/dev/calls`.
- **Upstream Dependencies:** Slice 2 **AND Slice 0** (live probe passed!).
- **Owned Files (Disjoint within Wave A):**
  - `classroom/models.py`, `classroom/routing.py`, `classroom/limits.py`, `classroom/tutor.py`, `classroom/breakdown_tutor.py` `[NEW]`, `classroom/breakdown_repair.py` `[NEW]`, `classroom/deps.py`, `classroom/ask_prep.py` `[NEW]`, `classroom/asking.py`, `classroom/admission.py`, `classroom/context.py`, `classroom/context_blocks.py` `[NEW]`, `classroom/stream.py`, `classroom/stream_runner.py` `[NEW]`, `classroom/offline.py`, `classroom/prompts/breakdown_v1.md` (prompt tuning only if Slice 0 surfaced changes), `classroom/prompts/tutor_v4.md`
  - `labs/talk.py` (`allow_breakdown=False`)
  - `persistence/classroom.py`, `persistence/tutor_usage.py`, `persistence/turn_claims.py`
  - `agent/ports.py` (`StatusReader` protocol + `ScriptedReply -> BaseModel`), `agent/adapters/event_stream.py`, `agent/adapters/pydantic_ai_adapter.py`, `agent/adapters/provider_factory.py`, `agent/adapters/runtime_helpers.py`
  - `api/dev_traces.py`, `api/dev_telemetry.py`, `api/dev_telemetry_gates.py` `[NEW]`
  - `tests/test_dev_traces_telemetry.py`, `tests/test_classroom_ask.py`, `tests/test_classroom_tutor.py`, `tests/test_classroom_honesty.py`, `tests/test_tutor_limits.py`
- **Acceptance Criteria:** Every modified/new `.py` file `<= 300` LOC; `classroom/stream_runner.py` imports ZERO `persistence` and ZERO `classroom.stream`; `classroom/asking.py` adds `"breakdown": "Break this down"` to `_BUTTON_QUESTIONS`; `classroom/offline.py` returns raw `BreakdownTutorOutput` whenever `facts.route.breakdown is True` (explicit & `lost_twice`); Flash (`none`) serves explicit `"breakdown"`, Kimi (`medium`) serves `lost_twice`, `upset=True` & Real-World Labs emit `breakdown=None`; `DIVERSIFIED_ENABLE_BREAKDOWNS=0` disables breakdowns; `GET /api/dev/calls` embeds `summary.breakdown` with 7 metrics + 4 gates.
- **Verification Commands:** `uv run pytest tests/test_classroom_ask.py tests/test_classroom_tutor.py tests/test_classroom_honesty.py tests/test_tutor_limits.py tests/test_dev_traces_telemetry.py`

### Slice 3C — Formula Vault, Unified Scheduler & Class 1 + `4_13` Real-Scenario Content (`#117`)
- **Goal:** Ship the deterministic 19-formula pilot catalog, `core/formulas.py`, progressive acronym & real-scenario lesson checks, unified non-demoting `mastery/` scheduler, 4-stage tap-only recall engine + isolated router API, `misconception_ledger` wiring, and all 13 pilot lessons upgraded (`41/65 >= 60%` real-company Short Tests).
- **Upstream Dependencies:** Slice 2.
- **Owned Files (Disjoint within Wave A):**
  - `core/formulas.py` `[NEW]`
  - `core/lesson_checks/wording.py`, `core/lesson_checks/formulas.py` `[NEW]`, `core/lesson_checks/real_scenarios.py` `[NEW]`, `core/lesson_checks/lesson.py`, `core/lesson_checks/course.py`, `core/lesson_checks/facts.py`
  - `persistence/formula_repo.py` `[NEW]`, `persistence/mastery_repo.py`, `persistence/misconception_repo.py`
  - `mastery/scheduler.py` `[NEW]`, `mastery/formula_recall.py` `[NEW]`, `mastery/formula_vault.py` `[NEW]`, `mastery/refresh.py`
  - `classroom/visit_memory.py` `[NEW]`, `classroom/progress.py`, `classroom/evidence.py`, `classroom/warmup.py`
  - `api/formula_vault.py` `[NEW]`, `api/mastery.py`
  - `content/formulas/class_1_pilot.json` `[NEW]`, `content/lesson_words.json`
  - Pilot 13 lessons: `content/lessons/1_00_preview.json`, `content/lessons/1_01_financial_statements_overview.json`, `content/lessons/1_02_income_statements.json`, `content/lessons/1_02a_income_statements_illustrations.json`, `content/lessons/1_03_balance_sheets.json`, `content/lessons/1_03a_balance_sheets_illustrations.json`, `content/lessons/1_04_cashflow_statements.json`, `content/lessons/1_04a_cashflow_statements_illustrations.json`, `content/lessons/1_05_accounting_inconsistencies.json`, `content/lessons/1_05a_accounting_inconsistencies_illustrations.json`, `content/lessons/1_06_financial_ratios.json`, `content/lessons/1_06a_financial_ratios_illustrations.json`, `content/lessons/4_13_hurdle_rates_weights_and_wacc.json`
  - `tests/test_mastery.py`, `tests/test_lessons.py`, `tests/test_misconceptions.py`, `tests/test_formula_vault_api.py` `[NEW]`, `tests/test_unified_scheduler.py` `[NEW]`
- **Acceptance Criteria:** Zero LLM imports in `mastery/` or `api/formula_vault.py`; all 19 pilot formulas pass `core/formulas.py` & `core/lesson_checks/formulas.py` (incl. `15000 / years` and `if(deal=="month", 0, 40000*(5-good))`); all 13 pilot lessons pass `41/65` (`>= 60%`) real-company Short Test checks with zero `BANNED_LEGACY_COMPANIES`; WACC recall uses `E/(D+E)`/`D/(D+E)`, 5 parallel Parsons tiles `<= 14` chars, and Disney Nov 2013 `receipt` Stage 4 reconciling to the last basis point (`7.53% + 0.28% = 7.81%`, `7.53% + 0.34% = 7.87%`); lazy backfill runs on BOTH `GET /api/vault/formulas` and `GET /api/mastery`; `classroom/progress.py` clears single-lesson `is_lone_answer` recall checks; `persistence/mastery_repo.py <= 293` LOC.
- **Verification Commands:** `uv run pytest tests/test_lessons.py tests/test_mastery.py tests/test_misconceptions.py tests/test_formula_vault_api.py tests/test_unified_scheduler.py`

### Slice 3D — Saved Widgets Snapshot Engine & CRUD Backend (`#118`)
- **Goal:** Implement deterministic server-side `compute_widget_snapshot` across all 16 `Scene` view kinds, serialized `SavedWidgetRepository`, and `/api/saved-widgets` isolated router CRUD + copy endpoints.
- **Upstream Dependencies:** Slice 2.
- **Owned Files (Disjoint within Wave A):**
  - `core/scene/snapshot.py` `[NEW]`
  - `persistence/saved_widgets_repo.py` `[NEW]`, `persistence/__init__.py`
  - `api/saved_widgets.py` `[NEW]`
  - `tests/test_saved_widgets.py` `[NEW]`
- **Acceptance Criteria:** Parametrized test sweeps **all 489 real Lesson `Scene`s** through `compute_widget_snapshot()` with 0 crashes; `POST /api/saved-widgets` uses `lesson_id: SessionId` and `control_positions`, rejects client-sent `widget_spec`/`computed_outputs` with `422`, dedupes exact `state_fingerprint`, enforces `<= 200` cap (`409 limit_reached`), and isolates cross-user breakdown IDOR (`404`); `POST /copy` sets `state_fingerprint = NULL`; zero `agent`/`retrieval`/`labs` imports in `api/saved_widgets.py`.
- **Verification Commands:** `uv run pytest tests/test_saved_widgets.py`

---

### Slice 4 — Integration Seam: Slim `classroom/service.py`, Mount Routers, Full `create_app()` Tests, Final TS Codegen & Boundary Gates
- **Goal:** Wire Waves 3A–3D into `classroom/service.py` (`<= 235` LOC) and `api/app.py`, add full `create_app()` integration tests, run final TypeScript codegen (with nested `$defs` + zero empty interfaces), update `scripts/publish_lessons.py`, and lock all remaining v4 boundary assertions in `tests/test_boundaries.py`.
- **Upstream Dependencies:** Slices 3A, 3B, 3C, 3D.
- **Owned Files (Disjoint):**
  - `classroom/service.py` (slims `297 → <= 235` LOC delegating to `ask_prep.py` + `visit_memory.py`)
  - `api/app.py` (wires `formula_vault_router`, `saved_widgets_router`, `FormulaRepository`, `SavedWidgetRepository`)
  - `scripts/generate_ts_types.py` (adds nested `$defs` emission + `import type { Scene }` in `api.ts`), `scripts/publish_lessons.py`, `tests/test_ts_codegen.py` (adds zero-empty-interface check), `tests/test_publish_lessons.py`, `tests/test_v4_integration.py` `[NEW]` (full `create_app()` integration tests across classroom, formula vault, saved widgets, and mastery)
  - `web/src/generated/domain.ts`, `web/src/generated/api.ts`, `web/src/generated/lesson-steps.ts`, `web/src/generated/classroom.ts`, `web/src/generated/labs.ts`, `web/src/generated/saved-widgets.ts`, `web/src/generated/lessons/*.json`
  - `tests/test_boundaries.py`
- **Acceptance Criteria:** Every core-path `.py` file passes `<= 300` LOC; `scripts/generate_ts_types.py --check` and `scripts/publish_lessons.py --check` exit `0` with zero empty TS interfaces; `tests/test_boundaries.py` enforces all new v4 isolation rules (Core-8 out of Pinecone, `api/saved_widgets.py` & `api/formula_vault.py` zero-AI, updated pure `tutor` tuple including `stream_runner`).
- **Verification Commands:** `uv run python scripts/generate_ts_types.py --check && uv run python scripts/publish_lessons.py --check && uv run pytest tests/test_boundaries.py tests/test_ts_codegen.py tests/test_publish_lessons.py tests/test_v4_integration.py && uv run mypy app.py core persistence retrieval agent classroom labs assessment mastery api && pnpm --dir web typecheck`

---

#### PARALLEL WAVE B (Slices 5A & 5B — Run Concurrently in 2 Workspaces; Strictly Zero File Overlap)

### Slice 5A — Lesson Room v4 UI (`VisualStageBar`, Breakdown Stream, `FormulaCard` & Progressive Save)
- **Goal:** Ship the complete v4 Lesson Room UI obeying `MOST_SCRIPT_KB = 200` (zero `lucide-react` / `@/lib/cn` in all static Lesson Room modules), WCAG 2.2.1 persistent Save bar, muted `FormulaCard` sync during Breakdowns, `data-breakdown="true"` Step 4 mobile reveal, and `320px`/`390px`/`1280px` reflow.
- **Upstream Dependencies:** Slice 4.
- **Owned Files (Disjoint within Wave B):**
  - `web/src/components/lesson/VisualStageBar.tsx` `[NEW]`, `web/src/components/lesson/VisualPane.tsx`, `web/src/components/lesson/VisualPane.test.tsx`, `web/src/components/lesson/TutorMessage.tsx`
  - `web/src/components/player/FormulaCard.tsx` `[NEW]`, `web/src/components/player/useSaveWidget.ts` `[NEW]`, `web/src/components/player/Room.tsx` (`data-breakdown` attribute), `web/src/components/player/useClassroom.ts` (forwards `active_breakdown_turn_id` & `breakdown_positions`), `web/src/components/player/LessonPlayer.tsx`, `web/src/components/player/LessonPlayer.test.tsx`, `web/src/components/player/LessonPlayer.asking.test.tsx`, `web/src/components/player/AskBar.tsx`, `web/src/components/player/Thread.tsx`, `web/src/components/player/WrapUp.tsx`, `web/src/components/player/WrapUp.test.tsx`, `web/src/components/player/useAsking.ts` (maps `kind === "breakdown"` → `PLAYER.breakDown`), `web/src/components/player/player.css`
  - `web/src/lib/lessonMemory.ts`, `web/src/lib/lessonMemory.test.ts`, `web/src/copy/player.ts`
- **Acceptance Criteria:** Zero `lucide-react` or `@/lib/cn` imports in static `/learn/[sessionId]` modules; `VisualStageBar` renders `<= 258px` at `320px`; `AskBar` keeps `.pl-row` above `<form>` (`<= 274px` at `320px`); `FormulaCard <= 110px` switches pill to muted `Lesson widget: …` when `stageLayer === "breakdown"`; Save confirmation bar has ZERO auto-dismiss timer (`44×44` Close + `Escape`); Step 4 mobile breakdown toggle works via `data-breakdown="true"`.
- **Verification Commands:** `pnpm --dir web typecheck && pnpm --dir web test -- src/components/lesson/VisualPane.test.tsx src/components/player/LessonPlayer.test.tsx src/components/player/LessonPlayer.asking.test.tsx src/components/player/WrapUp.test.tsx src/lib/lessonMemory.test.ts`

### Slice 5B — Unified `Notebook` Hub (`/notebook`), Formula Vault UI, Worth Another Look & 3-Item Nav
- **Goal:** Replace the v3 dashboard `/progress` with the minimalist single-column `Notebook` hub (`Saved Widgets`, `Formula Vault`, `Worth Another Look`), wire 308 redirects, strictly 3-item `LearnerHeader`, 4-stage tap-only Formula Recall UI, and update all unit tests referencing `/progress` or `Progress` nav links.
- **Upstream Dependencies:** Slice 4.
- **Owned Files (Disjoint within Wave B):**
  - Delete: `web/src/app/progress/page.tsx` `[DELETED]`, `web/src/app/progress/page.test.tsx` `[DELETED]`, `web/src/components/progress/ProgressDashboard.tsx` `[DELETED]`, `web/src/components/progress/ProgressDashboard.test.tsx` `[DELETED]`, `web/src/components/progress/ProgressPage.tsx` `[DELETED]`, `web/src/components/progress/ProgressPage.test.tsx` `[DELETED]`, `web/src/components/progress/ClassProgress.tsx` `[DELETED]`
  - Create: `web/src/app/notebook/page.tsx` `[NEW]` (`<= 25` LOC, zero `runtime`/`dynamic`), `web/src/copy/notebook.ts` `[NEW]`, `web/src/components/notebook/NotebookPage.tsx` `[NEW]`, `web/src/components/notebook/NotebookTabs.tsx` `[NEW]`, `web/src/components/notebook/SavedWidgetsTab.tsx` `[NEW]`, `web/src/components/notebook/SavedWidgetRow.tsx` `[NEW]`, `web/src/components/notebook/SavedWidgetDetail.tsx` `[NEW]` (incl. `sessionStorage` draft key `diversified:saved-widget-draft:<id>` on 401), `web/src/components/notebook/FormulaVaultTab.tsx` `[NEW]`, `web/src/components/notebook/WorthAnotherLookTab.tsx` `[NEW]`, `web/src/components/notebook/NotebookPage.test.tsx` `[NEW]`, `web/src/components/vault/FormulaVaultView.tsx` `[NEW]`, `web/src/components/vault/FormulaRecallCard.tsx` `[NEW]`, `web/src/components/vault/FormulaVaultView.test.tsx` `[NEW]`
  - Edit: `web/next.config.ts` (308 redirects), `web/src/proxy.ts`, `web/src/proxy.test.ts`, `web/src/app/robots.ts`, `web/src/app/history/HistoryView.tsx`, `web/src/app/history/HistoryView.test.tsx`, `web/src/app/learn/page.test.tsx`, `web/src/app/(public-home)/page.test.tsx` (nav link updates), `web/src/lib/links.ts`, `web/src/lib/links.test.ts`, `web/src/lib/curriculum/courseCatalog.ts`, `web/src/lib/curriculum/courseCatalog.test.ts`, `web/src/copy/glass/strings.ts`, `web/src/copy/progress.ts`, `web/src/components/chrome/LearnerHeader.tsx`, `web/src/components/chrome/LearnerHeader.test.tsx`, `web/src/components/chrome/learner-header.css`, `web/src/components/landing/SiteHeader.tsx`, `web/src/components/landing/SiteHeader.test.tsx`, `web/src/components/lessons/nextConfig.test.ts`, `web/src/components/lessons/LessonsPage.test.tsx`, `web/src/components/studio/CourseJourneyView.tsx`, `web/src/components/lessons/CarryOn.tsx`, `web/src/components/progress/HistoryPage.tsx`, `web/src/components/progress/HistoryPage.test.tsx`, `web/src/components/progress/RefreshList.tsx`, `web/src/components/progress/WhatYouKnow.tsx`, `web/src/components/progress/DecisionBriefTimeline.tsx`, `web/src/components/progress/progressModel.ts`, `web/src/components/progress/progressModel.test.ts`, `web/src/components/progress/useProgressData.ts`
- **Acceptance Criteria:** Top nav renders strictly 3 items (`Lessons`, `Notebook`, `Value`) including on `/history`; `/progress` redirects 308 → `/notebook?tab=review` and `/map` redirects 308 → `/notebook`; `Notebook` renders single `max-w-[760px]` column with zero KPI cards/progress bars/tab badges; WACC Parsons uses `flex-wrap`, `min-h-[44px]`, keyboard + `aria-live="polite"`; `SavedWidgetDetail` renders ONE `<SceneView bare={true} />` with zero redundant figure strip; all Vitest suites and `next build` pass cleanly.
- **Verification Commands:** `pnpm --dir web typecheck && pnpm --dir web test -- src/components/notebook/NotebookPage.test.tsx src/components/vault/FormulaVaultView.test.tsx src/components/chrome/LearnerHeader.test.tsx src/components/progress/HistoryPage.test.tsx src/app/history/HistoryView.test.tsx src/lib/links.test.ts src/components/lessons/nextConfig.test.ts src/proxy.test.ts && pnpm --dir web build`

---

### Slice 6 — v4 Playwright E2E, Picture Sweep, Tutor Exam & Pilot Release Gate
- **Goal:** Add end-to-end browser coverage for all 5 v4 pillars, wire `pnpm --dir web test:pictures` into `scripts/verify.sh`, extend `eval/tutor_exam/` with v4 rules & `quick = true` conversations, and pass the complete serialized `./scripts/verify.sh` + `test:pictures` + live `--quick` exam release gate.
- **Upstream Dependencies:** Slices 5A, 5B.
- **Owned Files (Disjoint):**
  - `scripts/verify.sh` (wires `pnpm --dir web test:pictures` into Stage 3b)
  - `web/e2e/breakdown.spec.ts` `[NEW]`, `web/e2e/notebook.spec.ts` `[NEW]`
  - Update legacy E2E expectations: `web/e2e/lesson.spec.ts`, `web/e2e/lesson-on-a-phone.spec.ts`, `web/e2e/lessons-and-progress.spec.ts`, `web/e2e/practice-and-progress.spec.ts`, `web/e2e/practice-labs.spec.ts`, `web/e2e/a11y-glass.spec.ts`, `web/e2e/golden-learner-journey.spec.ts`, `web/e2e/responsive-and-layout.spec.ts`, `web/e2e/zero-jargon-and-quiet-chrome.spec.ts`, `web/e2e/a11y-lesson.spec.ts`, `web/e2e/a11y-keyboard.spec.ts`
  - `eval/tutor_exam/patterns.py`, `eval/tutor_exam/rules.py`, `eval/tutor_exam/canned/bad.toml`, `eval/tutor_exam/conversations/1_accounting.toml`, `eval/tutor_exam/conversations/4_corporate_finance.toml`, `tests/test_tutor_exam.py`
- **Acceptance Criteria:** `./scripts/verify.sh` exits `0` across all stages (including `MOST_SCRIPT_KB = 200`, single-hop `/progress/*` and `/map/*` 308 checks, `320×568` / `390×844` / `1280×800` axe + reflow, and `pnpm --dir web test:pictures` passing all 489 widgets for text + `window.look.graphics(at)`); `uv run pytest tests/test_tutor_exam.py` and `uv run python -m eval.tutor_exam --rehearse` exit `0`; pilot live `uv run python -m eval.tutor_exam --quick` exits `0` (`verdict == "no trouble found"`, `0` rule failures across all 4 `quick = true` v4 conversations, `0` `mentions_removed_video` violations).
- **Verification Commands:** `./scripts/verify.sh && uv run pytest tests/test_tutor_exam.py && uv run python -m eval.tutor_exam --rehearse && uv run python -m eval.tutor_exam --quick`

### Slice 7 — Authoritative Documentation & ADR Cutover
- **Goal:** Apply all ready-to-apply v4 amendments from `docs/SPEC-v4.md` §§2–4 into `SPEC.md` (promoting v3.2 → v4.0), `GLOSSARY.md`, `docs/adr/0001..0004`, and package `ARCHITECTURE.md` files, and mark `docs/SPEC-v4.md` as merged into `SPEC.md`. Unlocks Batch 2A scaling across Classes 2–7.
- **Upstream Dependencies:** Slice 6 (Pilot Release Gate 100% green).
- **Owned Files (Disjoint):**
  - `SPEC.md`, `GLOSSARY.md`, `ARCHITECTURE.md`, `docs/lessons.md`, `docs/SPEC-v4.md` (status header → Merged into `SPEC.md` v4.0)
  - `docs/adr/0001-a2ui-wire-semantics-native-renderer.md`, `docs/adr/0002-lithosai-tiered-inference-and-native-event-streaming.md`, `docs/adr/0003-hybrid-tiered-beginner-retrieval-and-corpus-pipeline.md`, `docs/adr/0004-deterministic-cross-class-memory-and-spaced-recall.md`
  - Package legibility docs: `core/ARCHITECTURE.md`, `core/domain/ARCHITECTURE.md`, `core/finance/ARCHITECTURE.md`, `classroom/ARCHITECTURE.md`, `mastery/ARCHITECTURE.md`, `persistence/ARCHITECTURE.md`, `api/ARCHITECTURE.md`, `web/ARCHITECTURE.md`
- **Acceptance Criteria:** `tests/test_docs_paths.py` and `tests/test_boundaries.py::test_every_module_has_architecture_doc` pass; zero divergence between `SPEC.md`, `GLOSSARY.md`, `docs/adr/*`, and built v4 behavior; `./scripts/verify.sh` exits `0`.
- **Verification Commands:** `uv run pytest tests/test_docs_paths.py tests/test_boundaries.py && ./scripts/verify.sh`

---

## Appendix: Multi-Agent Adversarial Review Audit

This specification was produced and hardened through a 4-wave, 17-agent adversarial architecture and red-team review pipeline against live repository state (`SPEC.md` v3.2, `tests/test_boundaries.py`, `scripts/check_guardrails.py`, `scripts/generate_ts_types.py`, live 163 lessons, live 7,248-chunk corpus, and `pydantic==2.14.4` / `pydantic_ai==2.80.0`):

| Wave | Scope & Agents | Adversarial Audit Summary |
|---|---|---|
| **Wave 1** | Pillars 1–3 (`#115`, `#116`, `#117`): **3 Specialist Architects + 4 Independent Critics** (`Architecture & Guardrails`, `Beginner UX & SPEC Laws`, `Economics, Latency & Failure Modes`, `Pedagogy & Finance Accuracy`) (7 agents; 50 blocking issues resolved) | Locked zero-reembed 4-point citation sanitization, wire-decoupled `LeanBreakdown6` + 15-rule Py/TS Scene Engine parity, progressive acronym allowlist, 19-formula pilot catalog, non-demoting unified scheduler, and `41/65` real-company Short Tests. |
| **Wave 2** | Pillar 4 (`#118`): **1 IA/Backend Architect + 2 Independent Critics** (3 agents; 15 blocking issues resolved) | Locked 3-item top nav, single-column `Notebook` hub (`/notebook`), `SavedWidget` server-recomputed snapshot engine across all 16 view kinds, write-first `lock_saved_widgets()`, WCAG 2.2.1 persistent Save bar, and 308 `/progress`/`/map` redirects. |
| **Wave 3** | Pillar 5 (`#119`): **1 Design Systems/Visual Architect + 2 Independent Critics + live `verify_119.py`** (3 agents; 17 blocking issues resolved) | Programmatically verified 432/432 WCAG 2.1 + OKLab contrast pairs, 90/90 CVD lightness-staggered cells (`OKLab dE >= 0.071`), full-view WCAG 1.4.1 non-color redundancy, `MOST_SCRIPT_KB = 200` bundle lock, and `320px`/`390px`/`1280px` reflow. |
| **Wave 4** | Master Synthesis & Integration (`#120`): **Chief Systems Architect + 3 Independent Red-Team Critics** (`Integration & Consistency`, `Repo Ground-Truth Auditor`, `Cold-Start Implementer Critic`) (4 agents; 40 blocking issues resolved — **17 agents total: 6 Architects + 11 Critics**) | Resolved **82** Wave 1–3 blocking findings, **8** cross-TDR reconciliations (`R-01`–`R-08`), and **40** Wave 4 Red-Team P0/P1 findings (**122 blocking critiques + 8 reconciliations resolved**). |

### Key Wave 4 Red-Team Catches Resolved Before Lock
1. **Atomic Slice Executability & Zero Broken Gates:** Re-sequenced Slice 0 after Slice 1 (importing real Slice 1 `BreakdownTutorOutput` + Layers 2–4 validators instead of duplicating ~800 LOC); kept `StepClip`/`LessonExtra` intact in Slice 1 with live TS codegen so `test_boundaries.py:282` passes; moved all YouTube/clip deletion sites (`core/domain/steps.py`, `classroom/{models,context}.py`, `core/lesson_checks/`, `VisualPane.tsx`, `LessonPlayer.tsx`, `WrapUp.tsx`, `Thread.tsx`, `useAsking.ts`, `TutorMessage.tsx`, `page.test.tsx`) atomically into Slice 2 before Guardrail 10 activates; added missing `Room.tsx`/`useClassroom.ts` (Slice 5A), 7 `/progress`-asserting test files (Slice 5B), and `scripts/verify.sh` + 2 E2E specs (Slice 6).
2. **Exact Schema & API Contract Reconciliation:** Unified `IdeaToRefresh` inside live `MasteryOverviewResponse` (removing fabricated `MasterySnapshot`); unified `FormulaRecallSubmitRequest` (`409 cycle_already_completed | prompt_stale`), `StepSceneSync`, `FormulaRecallStage`, `FormulaDisplayFmt = Literal[...]` (preventing empty TS `StrEnum` interfaces), and upgraded `render_api_ts()` to emit nested `$defs` + zero-empty-interface test; locked `lesson_id: SessionId` and consistent `control_positions` on `SavedWidget*`; fixed `GET /api/dev/calls` on real `api/dev_traces.py` (removing fabricated `api/dev_telemetry.py` router) and removed fabricated `SourceRef.section_title`/`clip_start_sec` and `x-auth-expired: 1` header.
3. **Live Runtime, Math & Migration Integrity:** Removed destructive curriculum cascade FKs from `migrations/014_v4_ecosystem.sql` (`formula_recall_state`, `saved_widgets`) and enforced `next_due_at NOT NULL`; fixed live `parse_formula()` crash on `1_05` S1 single-quoted `'month'` → `"month"`, corrected `1_02` S2 `$15,000 / years` (`$3,000` pill), added `Paid in shares` label on `1_05` S3, and reconciled Disney Nov 2013 Stage 4 `%2` printed rows to the exact basis point; added `"breakdown"` to `classroom/asking.py::_BUTTON_QUESTIONS`, raw `BreakdownTutorOutput` offline parity on `facts.route.breakdown`, single-lesson `came_back` fix in `classroom/progress.py`, `persistence/mastery_repo.py` `<= 293` LOC parameterization, existing `persistence/misconception_repo.py::resolve_for_concept` signature preservation, 44th stale note (`5_03` s3), exact `1,124` clip / `4,160` timestamp counts, `quick = true` on all 4 v4 exam conversations, and all 13 verified `file:line` references.
