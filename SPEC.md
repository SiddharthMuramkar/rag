# Diversified v2 — Product & Architecture Specification

> **Status:** Locked — ready for implementation handoff ([Diversified v2: Beginner-First Finance Tutor & Left-Pane Visual System](https://github.com/SiddharthMuramkar/rag/issues/66) · [Lock the Diversified v2 Product and Architecture Spec and migration map](https://github.com/SiddharthMuramkar/rag/issues/84)).
> **Cutover status:** Promoted from `docs/SPEC-v2.md` to canonical root `SPEC.md` (alongside `ARCHITECTURE.md`, `README.md`, `PROGRESS.md`, `CLAUDE.md`, and `tests/test_docs_paths.py`).
> **Canonical vocabulary:** [GLOSSARY.md](GLOSSARY.md) (**Learner**, **Class**, **Lesson**, **Abstraction Ladder**, **Learning Goal**, **Tutor**, **Visual**, **Mastery Test**, **Real-World Lab**, **Anchor Company**, **Decision Brief**, **Concept Map**, **Refresh Queue**).
> **Architecture Decision Records:**
> - [ADR-0001](docs/adr/0001-a2ui-wire-semantics-native-renderer.md) — A2UI v1.0 wire semantics in a thin native React 19 renderer
> - [ADR-0002](docs/adr/0002-lithosai-tiered-inference-and-native-event-streaming.md) — LithosAI-primary tiered inference with `NativeOutput` over `agent.run_stream_events()`
> - [ADR-0003](docs/adr/0003-hybrid-tiered-beginner-retrieval-and-corpus-pipeline.md) — Native Pinecone hybrid search, confidence-tiered cascade retrieval, and deterministic Lab filing isolation
> - [ADR-0004](docs/adr/0004-deterministic-cross-class-memory-and-spaced-recall.md) — Structured deterministic cross-Class memory and non-demoting expanding spaced recall

---

## 1. Product Goal, Guardrails & Scope

Diversified v2 evolves the existing repository into a beginner-first, desktop-first finance learning environment built on Prof. Aswath Damodaran's seven-**Class** syllabus (163 core **Lessons**, 76 concepts). A zero-finance adult **Learner** builds intuition from everyday business questions through interactive left-pane **Visuals** to real SEC filings, isolated **Mastery Tests**, and multi-**Class** **Real-World Labs** on a persistent **Anchor Company**.

This specification proves the complete reusable system deeply on **Class 1 (Accounting)** (12 **Lessons**, 10 **Mastery Tests**, 2 **Real-World Labs**, Core-8 company library, 24 Trap Cards) while locking the 7-**Class** progression, DAG, memory, and rollout architecture.

### Hard Invariants & Anti-Requirements
- **Zero LLM financial arithmetic:** Every displayed financial figure computes deterministically in stdlib-only `core/finance/` (and parity-tested TypeScript mirrors for 60 fps browser controls). Output components accept only `/computed/*` `@path` bindings, never LLM-emitted numeric literals.
- **Strict assessment isolation:** `assessment/` and `/test/:assessmentId` never import `agent/`, `retrieval/`, or `labs/`. Isolated **Mastery Tests** remain the sole path to `solid` mastery.
- **No gamification (`AGENTS.md`):** Zero streaks, badges, points, leaderboards, or countdown timers anywhere in domain, API, or UI.
- **Zero silent fallbacks or placeholder data:** No implicit `OPENAI_API_KEY` env sniffing, no silent `offline` production defaults, no unverified filing figures or `foo`/`bar` fixtures.
- **Zero new runtime dependencies:** Keep `scripts/check_guardrails.py` dependency allowlists/banlists intact (`zod 3.x`, no `@a2ui/react`, no `a2ui-agent-sdk`, no chart/state/ORM libraries, no `pydantic-evals`).

### Out of Scope for Class 1 v2 Ship Milestone (Phases v2.0–v2.5)
- Lesson-by-lesson re-authoring of Classes 2–7 (deferred to Phase v2.6; Classes 2–7 remain runnable on frozen `v1_beats` + legacy `widgets/` fallback with zero breakage).
- Mobile-first UI redesign (desktop two-pane **Visual** left / **Tutor** right is the primary target; existing responsive Playwright checks remain non-regressing).
- Billing, payments, WorkOS auth, `api/entitlements.py`, and `/history` plumbing changes.
- Live arbitrary-ticker SEC/market APIs (all **Real-World Labs** run on frozen, verified SEC EDGAR Form 10-K snapshots in-repo).

---

## 2. Pedagogy, Workspace Experience & Class 1 Blueprint

### 2.1 Desktop Workspace & Abstraction Ladder
The desktop two-pane workspace places one calm focal **Visual** on the left and the **Tutor** conversation on the right, with a quiet collapsible **Visual history strip** for glancing back after tangents, plus `Sources (N)` and `Expand` in the stage header.

Every v2 **Lesson** follows one concrete business question across the three-rung **Abstraction Ladder**:
1. **Rung 1 — Everyday mental model:** Plain English first (no upfront jargon), anchored on a recurring everyday scenario (the neighborhood clinic across Class 1).
2. **Rung 2 — Interactive Visual & evidence:** The **Learner** manipulates 1–2 simple controls, predicts changes, and sees deterministic outputs before formal terminology lands.
3. **Rung 3 — Damodaran's framework & sourced exhibit:** Apply the exact same reasoning to Damodaran's framework and verified public-company exhibits.

**Pacing & Learning Goals contract:**
- **Learner-controlled movement:** The **Tutor** offers rungs in order and recommends advancing once it observes understanding; the **Learner** can continue, jump ahead, or revisit any rung at any time. The **Tutor** never autonomously advances rungs or forces a **Mastery Test**.
- **Background Learning Goals:** Each **Lesson** declares 2–4 observable **Learning Goals** aligned to its assessed objectives. Valid evidence is a correct explanation, a reasoned prediction, or a meaningful **Visual** action demonstrating the concept. Hollow *"I get it"*, raw control toggles, or echoing a revealed answer never verify a goal.
- **Adaptive brevity:** Retire v1 fixed `80`/`120`-word hard caps. Default replies stay concise (1–3 short scannable paragraphs), expanding only on confusion or explicit *"Dig deeper"*. On confusion, try a fresh angle, simplify the **Visual**, or decompose down to the missing prerequisite and bridge back.
- **Tangents with return point:** Out-of-**Class** questions trigger a bounded `retrieve_source` call with `preview_only=True`: give a 2–3 sentence plain-English preview (no unexplained MBA formulas) and offer an explicit return to the current **Lesson** point.
- **Wrap-up & optional practice:** Each tested **Lesson** offers 1–2 optional, ungraded practice questions with fresh inputs and immediate **Tutor** feedback before the **Learner** explicitly starts the isolated **Mastery Test**. On unlocked tested **Lessons**, the **Learner** may jump to wrap-up, skip optional practice, and start the **Mastery Test** explicitly even with unverified goals. Non-test **Lessons** (`1_00`, `1_01`) complete directly at wrap-up.

### 2.2 Class 1 (Accounting) 12-Lesson Blueprint
All 12 Accounting **Lessons** match Damodaran's sequence 1:1 (`content/sessions/track_1_accounting.json`, migrated to `pedagogy_version="v2_ladder"`). Every *Illustrations* **Lesson** opens with a short, independent filing question and adds a second company when teaching a specific distinction:

| Session ID | Lesson | Rung 1 · Everyday question | Rung 2 · Focal Visual & evidence | Rung 3 · Damodaran framework / exhibit | Optional practice |
| --- | --- | --- | --- | --- | --- |
| `1_00` | **Preview: Why Accounting Matters in Finance** | We treated a patient today. What changes when they pay next week? | `clinic_scenario`: toggle invoice & collection; explain why cash rises at collection and profit stays put. | Accounting as a record of events; map clinic assets to creditor and owner claims. | — *(no Test)* |
| `1_01` | **Financial Statements: An Overview** | Where do I look for what the clinic owns, owes, earned, and collected? | `statement_sorter` + `three_statements`: sort items into the 3 statements and trace one invoice across them. | Coca-Cola FY2019 revenue, receivables, and cash-flow reconciliation. | — *(no Test)* |
| `1_02` | **Income Statements: Measuring Profits** | When does the clinic earn a prepaid fee? | `accrual_vs_cash`: move service date; classify supplies, interest, and equipment; explain profit effect. | Coca-Cola FY2019 revenue-to-net-income waterfall (gross profit, operating profit, EBITDA). | Prepaid maintenance contract. |
| `1_02a` | **Income Statements: Illustrations** | How can a business make money on each sale and still lose money overall? | `three_statements` / `ComparisonTable`: compare expense shares and identify the driver. | Peloton and Coca-Cola margins (operating costs, financing, tax effects). | Margin gap between two fictional retailers. |
| `1_03` | **Balance Sheets: Asset Base and Debt Due** | What does the clinic own and owe after financing equipment? | `clinic_scenario` / `EquationBar`: add equipment + loan; explain what balances and ages. | Coca-Cola assets, debt, equity, goodwill, and working capital. | Classify effects of a garage buying a lift. |
| `1_03a` | **Balance Sheets: Illustrations** | How can a company have cash and negative book equity? | `three_statements` funding stack: identify which claims create the deficit. | Peloton 2019 S-1 cash, liabilities, redeemable preferred stock, stockholders' deficit; Netflix content assets for second read. | Fictional distributor deficit & working capital. |
| `1_04` | **Cash Flow Statements: Cash In and Out** | The clinic made a profit. Where did the cash go? | `accrual_vs_cash` / `ChartSeries` waterfall: reconcile profit to operating cash; classify equipment, borrowing, owner payouts. | Coca-Cola operating, investing, and financing cash flows. | Trace an inventory purchase and cash distribution. |
| `1_04a` | **Cash Flow Statements: Illustrations** | How can a profitable company need outside funding? | `three_statements` cash-flow view: point to lines explaining gap and funding. | Netflix FY2019 content spending & financing; compare Coca-Cola on stage & payouts. **Post-Test:** offer optional **Lab 1.1** alongside `1_05`. | Diagnose a fictional publisher's cash shortfall. |
| `1_05` | **Accounting Inconsistencies & Consequences** | What changes when an expense benefits the business for years? | `accounting_cleanup`: toggle reported vs adjusted views; explain moves in earnings, assets, debt. | Damodaran's treatment of R&D, leases, stock pay, and deferred taxes. | Classify a software trial and lease commitment. |
| `1_05a` | **Accounting Inconsistencies: Illustrations** | How much does an adjustment change the picture? | `accounting_cleanup`: explain how R&D capitalization and lease treatment move profit and capital. | Damodaran's Amgen R&D exhibit (`session5A.pdf#page=8`) + fresh lease schedule (showing already-recognized liabilities so commitments count once); Peloton SBC addback separately. | Adjust a fictional company's R&D and lease figures. |
| `1_06` | **Financial Ratios: Margins, Returns, Leverage & Coverage** | Which numbers tell me whether a shop can cover its interest? | `ratio_stress`: choose numerator & denominator; explain what each ratio answers. | Coca-Cola examples for margins, returns, turnover, leverage, and coverage. | Pick the right measure for a wholesaler's lender. |
| `1_06a` | **Financial Ratios: Illustrations** | Can interest coverage look healthy while near-term liquidity looks tight? | `ratio_stress`: compute core ratios; defend one finding with two figures and one caveat. | Coca-Cola and Netflix contrasting coverage & liquidity readings. **Post-Test:** route into **Lab 1.2** (Class 1 gate). | Explain one strength and one risk in a fictional filing. |

**Mandatory Class 1 exhibit verification fixes before authoring:**
- Verify all exhibit lines, dates, forms, and units against primary filings (`real_statements.json` currently mislabels Netflix FY2019 combined noncurrent liabilities as long-term debt — fix from Netflix FY2019 10-K while preserving operating classification of content cash flows).
- Ground `1_05a` in Damodaran's Amgen R&D exhibit and a fresh post-ASC-842 lease schedule showing already-recognized lease liabilities explicitly so commitments are never double-counted.
- Expand `content/datasets/real_statements.json` from 3 (`KO`, `NFLX`, `PTON`) to all **8** Damodaran `2A`–`6A` slide companies (`+ Toyota, Total, HSBC, Dr. Reddy's, Nordstrom`), keeping `Navistar` and `Google` strictly inside isolated `assessment/` transfer tests.

### 2.3 Isolated Mastery Test Bridge & Fresh Retakes
- **Damodaran fidelity:** Preserve Damodaran's reasoning and expected answers across the 681-item bank (`content/items/track_{1..6}_items.json`). Restore missing exhibits and explain incidental jargon where doing so leaves the tested skill intact. Hold any item referencing an unrestored exhibit out of the selectable pool (`active=False` / gated check). Attribute Diversified-authored equivalents/tests explicitly via `provenance: Literal["damodaran", "diversified_authored"]`.
- **Fresh Accounting retakes:** Every one of the 10 tested Class 1 **Lessons** ships **Form A + Form B disjoint pools** (same objectives, comparable difficulty, offline-authored & reviewed equivalents where Damodaran's raw pool is thin). Freeze sampled items before the attempt begins. Once both forms have been seen, flag repeats and permit further attempts.
- **Grading & `AssessmentItem.role` split:** Preserve `PASS_THRESHOLD_FRACTION = (2, 3)` (`>= 2/3`) on non-critical objectives and `100%` on `critical=True` objectives. Every frozen test item carries `role: Literal["current_lesson", "interleaved_review"]` (at most 1 overdue `interleaved_review` item per test when a suitable item exists):
  - Only `current_lesson` items determine **Lesson** pass/fail and `solid` certification.
  - Passing `interleaved_review` increments `mastery.review_stage += 1`, restores confidence, and resolves active misconceptions.
  - Missing `interleaved_review` **preserves earned `solid` mastery**, resets `review_stage = 0` and `confidence = 0.35`, sets `decay_due_at = now` (surfacing immediately in the calm **Refresh Queue**), and writes an `active` misconception entry.
- **Post-submit review:** Submitted results own official Damodaran solutions and rubric justifications. Offer optional **Review with Tutor** on any missed item (even after passing), passing only the missed concept and target **Lesson** rung (earlier-**Lesson** misses route back to the earlier **Lesson**) so the **Tutor** reteaches with a fresh example without seeing the test's answer key.

### 2.4 Real-World Lab Loop, Core-8 Library & Class 1 Trap Cards
**Real-World Labs** put the **Learner** in a real business/investor decision seat across 17 milestones (2–3 per **Class**). Every Lab runs inside `/learn/lab/[labId]` using the same desktop two-pane shell (`lab_workspace` left **Visual** + **Tutor** right):

- **Phase 1 — Investigate & Commit** (**Learner**-driven, optional Socratic hints via `tutor` `none`):
  1. **Spot in the Filing:** Click/tag exact structured filing lines across **Anchor Company** + fixed contrast peer (`ComparisonTable` Filing Table mode).
  2. **Test & Adjust:** Run deterministic accounting cleanups, toggles, or stress sliders (`core/finance/` via 60 fps TS mirrors + `POST /api/finance/compute`).
  3. **Commit a Call:** Select a concrete verdict pinned to 2–3 `/computed/*` evidence pills (`DecisionPrompt`).
  4. **State Your Falsifier:** Write 1–2 plain-English sentences on what fact or number would change their mind.
- **Phase 2 — Defend Your Call** (routed deterministically to `tutor_deep` `low`, injecting active pair Trap Cards strictly in Phase 2 volatile prompt envelope — never Pinecone):
  - **Concept/math error (`[ERR]`) vs. investor opinion (`[OP]`):** Any Phase 1 Step 1–3 deterministic mismatch or asserted `[ERR]` writes an `active` entry to `misconception_ledger` and blocks Lab completion until **Revise Brief** resolves it (one-click link to the relevant Class 1 **Lesson**/**Visual**, marking `resolved` on clean re-defense). Accurate **Learners** receive 1 concise `[OP]` stress question (1–2 exchanges max), after which any defensible verdict saves the persistent **Decision Brief** with zero personalized buy/sell advice.
  - **Baseline snapshots:** Skipping optional Lab 1.1 or switching **Anchor Companies** mid-curriculum loads a pre-authored deterministic baseline (`verdict="baseline_snapshot"`, verified `core/finance/` metrics + 2 neutral filing truths, zero fabricated **Learner** opinions).

**Curated Core-8 Library (`content/datasets/real_world_lab_library.json` *(new)*, strictly out of Pinecone):**
Frozen latest-audited US GAAP SEC EDGAR Form 10-K snapshots (FY2025 calendar / FY2026 non-calendar, `$0` accounting-identity discrepancy, positive book equity, zero Class 1 syllabus overlap, 60-month returns `2021-11`..`2026-11` for Class 2 diversification):

| Archetype | Ticker | Audited FY (Accession) | Picker Tier | Lab 1.1 Contrast Peer | Lab 1.2 Contrast Peer |
| --- | :---: | :---: | --- | :---: | :---: |
| Inventory/Lease | **`COST`** | FY2026 (`0000909832-26-000093`) | Starter #1 | `NVDA` | `XOM` |
| Inventory/Lease | **`CMG`** | FY2025 (`0001058090-26-000009`) | Starter #2 | `LLY` | `DAL` |
| Mature Cash-Cow | **`PG`** | FY2026 (`0000080424-26-000103`) | Starter #3 | `MSFT` | `DAL` |
| Mature Cash-Cow | **`MSFT`** | FY2026 (`0001193125-26-323660`) | Starter #4 | `COST` | `PG` |
| R&D-Heavy Growth | **`LLY`** | FY2025 (`0000059478-26-000013`) | All-8 Toggle | `COST` | `NVDA` |
| R&D-Heavy Growth | **`NVDA`** | FY2026 (`0001045810-26-000021`) | All-8 Toggle | `COST` | `LLY` |
| Cyclical/Transition | **`XOM`** | FY2025 (`0000034088-26-000045`) | All-8 Toggle | `PG` | `COST` |
| Cyclical/Transition | **`DAL`** | FY2025 (`0000027904-26-000013`) | All-8 Toggle | `PG` | `CMG` |

*(Archived v2.1 candidates: `NKE`, `INTC`; backups: `GOOGL`, `WMT`; excluded: financials/REITs, IFRS 20-Fs, negative-equity retailers, captive-finance industrials, and Class 1 demo firms `KO`/`NFLX`/`PTON`.)*

**Class 1 Lab Syllabus Firewall & 24 Authored Trap Cards (full company-by-company figures in [Lock the curated Real-World Lab company library, starter Anchor Companies, and Class 1 Lab Trap Cards](https://github.com/SiddharthMuramkar/rag/issues/78#issuecomment-7862092992)):**
- **Lab 1.1 — *Follow the Cash: Is This Profit Real?*** (post-`1_04a`, optional/non-blocking, **Anchor Company** selected at onboarding; strictly `1_00–1_04a` concepts): `NI → OCF` bridge, `OCF − CapEx = Headline FCF`, payout vs. FCF funding gap, `BS Cash + Restricted Cash = CF Ending Cash`, 1-beat clinic tie-back; verdicts `Cash-Backed` / `Mixed — Watch Closely` / `Cash Mirage`; **8 Trap Cards** (1 per company). Zero R&D capitalization, ASC 842 debt cleanups, SBC-FCF haircuts, or ratios.
- **Lab 1.2 — *First-Pass Stock Screen: Would You Lend To or Own This Business?*** (post-`1_06a`, Class 1 completion gate): owns all `1_05–1_06a` cleanups (5-yr / 10-yr pharma R&D cap, Basis A→B `post_asc842=True` lease reveal + hidden finance leases + imputed lease interest EBIT uplift + informational-only uncommenced leases, Cash + ST investments netting, All-In Interest Coverage including capitalized & imputed lease interest, SBC-FCF / RSU tax outflow), ROE vs. ROIC (`Margin × Turnover`), leverage, liquidity nuance, and audited per-company `-20%` revenue shock stress test (`0%` to `-30%` slider); dual verdicts — **Lender** (`Safe Cushion` / `Watch Leverage` / `Fragile Credit`) + **Owner** (`Watchlist` / `Dig Deeper` / `Pass`); **16 Trap Cards** (2 per company).

---

## 3. Seven-Class Progression Blueprint & Cross-Class Memory

### 3.1 Canonical 7-Class Spine, 17 Lab Anchors & Class 7 Mastery Tests
Linear guided progression runs `1_00 → 7_20` across all 163 core **Lessons** (`core/progression.py`), gated per tested **Lesson** by its **Mastery Test** and per **Class** by its **Class**-end **Real-World Lab** (mid-**Class** Labs recommended/non-blocking; `unlock_all` remains the sole override, zero placement exams):

| Class | Core Lessons | Real-World Lab Anchors (17 total; `*` = Class-end gate) | Key Class 7 / Rollout Notes |
| --- | ---: | --- | --- |
| 1. Accounting | 12 | `Lab 1.1` after `1_04a`; `Lab 1.2*` after `1_06a` | Shipped completely in Phases v2.0–v2.5. |
| 2. Statistics | 14 | `Lab 2.1` after `2_04a` (signal/noise); `Lab 2.2*` after `2_06b` (correlation/diversification) | Uses Core-8 60-month returns + planned `portfolio.py` under `core/finance/`. |
| 3. Foundations of Finance | 12 | `Lab 3.1` after `3_08` (TVM/bonds vs equity); `Lab 3.2*` after `3_12` (inflation/rate/FX shocks) | — |
| 4. Corporate Finance | 37 | `Lab 4.1` after `4_13` (WACC); `Lab 4.2` after `4_16` (return vs WACC); `Lab 4.3*` after `4_36` (debt/payout mix) | Uses `lab_guide` *In-Practice* webcasts. |
| 5. Valuation | 25 | `Lab 5.1` after `5_13` (DCF vs price — absorbs `/learn/beta`); `Lab 5.2` after `5_20` (peer multiples); `Lab 5.3*` after `5_25` (sensitivity/reconciliation) | Retires `/learn/beta` & `components/valuator/` when `Lab 5.1` ships. |
| 6. Investment Philosophies | 42 | `Lab 6.1` after `6_21` (Value vs Growth); `Lab 6.2` after `6_34` (active edge/costs/efficiency); `Lab 6.3*` after `6_42` (portfolio fit/sizing/index) | — |
| 7. The Corporate Life Cycle | 21 | `Lab 7.1` after `7_13` (stage diagnosis & mismatch); `Lab 7.2*` after `7_20` (Full-Cycle Diversified Portfolio Brief) | Adds **5 Diversified-authored Mastery Tests** (`7_04`, `7_08`, `7_13`, `7_17`, `7_20`; 5 primary + 5 fresh-retake items each = 50 items in planned `track_7_items.json` under `content/items/`). |

### 3.2 Repaired Concept DAG & 14 `critical=True` Objectives
- **Track/backward-edge repair:** Move `concept.country_risk_premium` (`4_07`) and `concept.synthetic_rating_cost_of_debt` (`4_12`) from `track.3_foundations` to `track.4_corporate_finance`; rewire `after_tax_cost_of_debt` (`3_11`) directly to `risk_free_rate` + `default_spread` + `effective_vs_marginal_tax` (eliminating the hidden `T4 → T3` backward edge).
- **12 forward cross-Class bridge edges (continuous acyclic `T1 → T7` spine):**
  - `T1 → T2`: `income_statement → mean_vs_median`, `accounting_ratios → comparable_peer_selection`
  - `T2 → T3/T4`: `distributions_skewness → risk_and_diversification`, `correlation_vs_causation → risk_and_diversification`, `regression_and_beta → beta_systematic_risk`, `regression_and_beta → investment_hurdle_rate`
  - `T4 → T5/T6`: `investment_hurdle_rate → intrinsic_value_foundation`, `excess_return_spread → growth_from_reinvestment`, `optimal_capital_structure → operating_to_equity_bridge`, `dividend_buyback_policy → fcfe_equity_cash_flow`, `excess_return_spread → growth_investing`, `dividend_buyback_policy → value_investing`
- **14 `critical=True` load-bearing objectives** (activating `100%` mastery gating in `assessment/remediation.py`):
  - Class 1: `accrual_vs_cash` (`1_02`), `cash_flow_statement` (`1_04`), `roe_and_roic` (`1_06a`)
  - Class 2: `sampling_and_bias` (`2_02`), `correlation_vs_causation` (`2_05`)
  - Class 3: `risk_and_diversification` (`3_04`), `discounting_compounding` (`3_06`)
  - Class 4: `wacc` / `investment_hurdle_rate` (`4_13`), `excess_return_spread` (`4_14`)
  - Class 5: `fcff_reinvestment` (`5_07`), `value_vs_price` (`5_14`)
  - Class 6: `market_efficiency` (`6_07`)
  - Class 7: `corporate_life_cycle` / `life_cycle_transitions` (`7_04`), `capstone_business_valuation` (`7_20`)

### 3.3 Three-Layer Deterministic Cross-Class Memory & Learner Surfaces
Injected strictly in the volatile trailing user prompt envelope (preserving ADR-0002's 90%+ prefix cache hit rate; zero free-form LLM biography notes; see [ADR-0004](docs/adr/0004-deterministic-cross-class-memory-and-spaced-recall.md)):
1. **Expanding active-recall mastery:** `mastery.review_stage` (`solid`: `21d → 45d → 90d → 180d`; `working`: `10d → 21d`; `introduced`: `3d`). Only active recall (passed interleaved test item, error-free Lab Phase 2 defense, or verified in-**Lesson** callback/Learning Goal check) advances `review_stage`; passive `lesson_ack` never extends decay. Retire rigid Beat-1 `agent/weave.py:validate_callback_weave` in favor of organic prerequisite/Anchor bridges (`<= 1` overdue concept per **Lesson**).
2. **Anchor Company thread:** Full compact digests of prior **Decision Briefs** inject into **Real-World Labs**; `<= 1`-line **Anchor Brief Echo** (~40–80 tokens, never raw FY2025/FY2026 filing tables) injects into connected Classes 2–7 **Lessons**.
3. **`persistence/`-owned `misconception_ledger` (`active → reviewed → resolved`):** Written deterministically by `assessment/submission.py` (missed test item) and `labs/` Phase 2 (Trap Card `[ERR]`), marked `reviewed` after **Review with Tutor** or verified in-**Lesson** check, and `resolved` only on re-verification via passed **Mastery Test** item or clean **Revise Brief**. Inject `<= 3` neutral `active` cues scoped to current **Lesson** concepts + recursive prerequisites.
4. **Learner cross-Class surfaces:** Revive live **`Concept Map`** on `/map` (removing `/map → /progress` 308 redirect in `web/src/proxy.ts`), `/progress`, and `7_00` (replacing static fixture props). Add chronological **Anchor Company** **Decision Brief** timeline alongside the calm **Refresh Queue** on `/progress`.

---

## 4. System Architecture & Module Boundaries

```mermaid
flowchart LR
    UI["Desktop Workspace\n/learn/[sessionId] · /learn/lab/[labId]\n/map · /progress"]
    TestUI["Isolated Test UI\n/test/[assessmentId]\n(static A2UI model_task)"]
    BFF["Next.js WorkOS BFF\nweb/src/app/api/bff"]

    API["FastAPI Routers\napi/{lesson,labs,finance,assessment,curriculum,mastery,widgets,dev*}"]
    Core["core/\ndomain/ (stdlib+pydantic)\nfinance/ (stdlib only)\ndag.py · progression.py"]
    Visuals["visuals/ (NEW, pure)\nA2UI v1.0 wire · caps · @macros"]
    Widgets["widgets/ (FROZEN fallback)\nClasses 2-7 legacy mounts"]
    Agent["agent/\nTutor · 7-frame SSE · 5 tools\nLithosAI adapters"]
    Labs["labs/ (NEW, isolated)\nCore-8 loader · Phase 1/2 · Briefs"]
    Retrieval["retrieval/\nHybrid Pinecone · Cascade · Rewrite"]
    Assess["assessment/\nFrozen sampler · Graders · Remediation\n(NEVER imports agent/retrieval/labs)"]
    Mastery["mastery/\nExpanding decay · ConceptMap"]
    DB["persistence/\nSQLite / Neon Postgres\n001..007+ migrations"]

    UI --> BFF --> API
    TestUI --> BFF --> API
    API --> Agent & Labs & Assess & Mastery & Visuals & Widgets
    Agent --> Core & Visuals & Widgets & Retrieval & DB
    Labs --> Core & Visuals & Retrieval & DB
    Labs -.->|"ModelPort protocol only"| Agent
    Assess --> Core & Mastery & DB
    Assess -.->|"RubricGraderPort only"| Agent
    Visuals --> Core
    Widgets --> Core
    Mastery --> Core & DB
    Retrieval --> Core & DB
```

### 4.1 AST-Enforced Package Boundaries (`tests/test_boundaries.py`)
Both `visuals/` and `labs/` join `APP_PACKAGES` immediately in Phase v2.0 (enforcing `MAX_CORE_LINES = 300`, required `ARCHITECTURE.md`, `ruff`, `mypy`, and `--cov-fail-under=85` in `scripts/verify.sh`):

| Package | Role | Allowed Imports | Explicitly Forbidden (AST-Checked) |
| --- | --- | --- | --- |
| `core/domain/` | Pure Pydantic contracts & slug IDs | Python stdlib + `pydantic` | Everything else (DB, FastAPI, providers, other packages) |
| `core/finance/` | Authoritative deterministic math | Python stdlib only | `pydantic`, third-party libs, DB, HTTP, LLM |
| `visuals/` *(new)* | A2UI v1.0 wire schemas, cognitive caps, `@macro` builders, `core/finance/` dispatch | stdlib, `pydantic`, `core.domain`, `core.finance` | `persistence`, `agent`, `labs`, `retrieval`, `assessment`, FastAPI, provider SDKs, `a2ui-agent-sdk` |
| `widgets/` *(frozen)* | Legacy Classes 2–7 fallback registry | stdlib, `pydantic`, `core.domain`, `core.finance` | Same as `visuals/`; frozen (no new v2 widgets) |
| `labs/` *(new)* | Core-8 filing loader, Phase 1 checks, Phase 2 Trap Card defense, **Decision Brief** runtime | `core`, `visuals`, `persistence`, `mastery`, `agent.ports`, `retrieval.ports` | `assessment`, `pinecone`, provider SDKs (`openai`, `anthropic`, `pydantic_ai.providers/models`), raw Lab filings in Pinecone |
| `assessment/` (runtime) | Isolated frozen **Mastery Test** sampling, grading, remediation, `misconception_ledger` writes | `core`, `persistence`, `mastery`, `visuals` (static `model_task` only) | `agent`, `retrieval`, **`labs`**, `assessment.generator`, `assessment.adapters` |
| `agent/` (core) | Patient **Tutor**, 7-frame SSE, 5 tools, memory assembly | Protocols (`agent.ports`, `retrieval.ports`), `core`, `visuals`, `widgets`, `mastery` | DB/HTTP inside `tutor.py`/`tools.py`/`decomposition.py`/`checks.py`/`weave.py`; provider SDKs outside `agent/adapters/` |
| `retrieval/` | Hybrid Pinecone/memory search, cascade, rewriter, corpus ingestion | `core`, `persistence`, `retrieval.adapters` | `pinecone` outside `retrieval/adapters/pinecone_store.py`; `postclass/` or `real_world_lab_library.json` in `CORE_SOURCES` |
| `mastery/` | Expanding decay, **Refresh Queue**, **Concept Map** projection | `core`, `persistence` | `agent`, `retrieval`, `labs`, web frameworks, provider SDKs |
| `persistence/` | SQLite/Neon Postgres migrations & typed repositories | `core`, `psycopg`, `sqlite3` | `agent`, `retrieval`, `assessment`, `labs`, FastAPI |
| `api/` | Thin typed FastAPI routers (`lesson`, `labs`, `finance`, `assessment`, `curriculum`, `mastery`, `widgets`, `history`, `entitlements`, `dev*`) | Service facades & request/response models | Business logic, provider SDKs; `api/assessment.py` never imports `agent`/`retrieval`/`labs` |

### 4.2 Planned `<= 300`-Line Decomposition Map
Because key v1 modules already sit at 260–293 LOC, v2 splits them upfront rather than exceeding `MAX_CORE_LINES = 300`:
- `retrieval/adapters/pinecone_store.py` (293) → keep `pinecone_store.py` as thin Pinecone client/hybrid upsert+query (`<= 240`), extract metadata-enriched rerank formatting + filter serialization to planned `pinecone_codec.py` under `retrieval/adapters/` *(new, no `pinecone` SDK import needed)*.
- `agent/adapters/pydantic_ai_adapter.py` (285) → split provider/profile & `FallbackModel` construction into `agent/adapters/provider_factory.py` *(new)* and `run_stream_events()` partial-JSON streaming into `agent/adapters/event_stream.py` *(new)*.
- `agent/service.py` (293) & `agent/turn_planner.py` (279) → split `v2_ladder` goal-evidence & rung planner into planned `ladder_planner.py` under `agent/` *(new)* and memory/envelope assembly into `agent/memory_envelope.py` *(new)*, retiring Beat-1 enforcement in `agent/weave.py` (280).
- `agent/tutor.py` (281) & `agent/tools.py` (255) → extract Visual tool wrappers (`show_scene`, `compose_visual`, `patch_visual`) into planned `visual_tools.py` under `agent/` *(new)*; keep discriminated `compute_finance` in `agent/finance_tool.py`.
- `retrieval/query_rewrite.py` (286) → replace 40 regexes with deterministic lexicon rewriter (`<= 180`) + conditional fast LLM expander in planned `llm_rewrite.py` under `retrieval/` *(new)*.
- `core/finance/` → keep `adjustments.py` (`~220`, ASC 842 fix + all-in coverage) and `statements.py` (`~275`, additive optional fields); add `core/finance/lab_checks.py` *(new, `<= 200`)* for Lab 1.1/1.2 verifiers + revenue shock, and planned `portfolio.py` under `core/finance/` *(new, `~150`, Phase v2.6)* for Class 2 diversification.
- `persistence/lessons.py` (281) & `persistence/seed.py` (287) → add sibling repos `persistence/misconception_repo.py` *(new)* and `persistence/lab_repo.py` *(new)*; split Class 1–7 item/curriculum seed helpers into `persistence/seed_catalog.py` *(new)*.

---

## 5. Visual System & Deterministic Math Contract (ADR-0001)

- **Native React 19 renderer (`web/src/components/visuals/`, ~250 LOC core):** Implements A2UI v1.0 wire semantics (`createSurface`, `updateComponents`, `updateDataModel`, `deleteSurface`, `action`, RFC 6901 `@path` bindings, `allowedParents`/`allowedChildren`), Zod 3 validation generated from Pydantic (`web/src/generated/visuals.ts`), Next.js 16 `cacheComponents` + `<Activity mode="hidden">` compatibility, `<Abbrev />` auto-expansion on all visible copy, and semantic `--fin-*` tokens (`web/src/app/globals.css`).
- **10 pure React + SVG primitives** (zero chart libraries): `VisualStage` *(root-only)*, `MetricStrip`, `EquationBar`, `ComparisonTable` *(incl. Filing Table mode with clickable/taggable lines & cross-statement `flowLinks`)*, `ChartSeries` *(5 modes: `grouped`, `waterfall`, `diverging`, `timeline`, `line_curve`)*, `ConceptSorter`, `ControlGroup` *(`slider`, `toggle`, `segmented`, `preset`)*, `Callout`, `FlowDiagram` *(2–5 nodes)*, `DecisionPrompt` *(verdict + 2–3 `/computed/*` pills + falsifier + `action`)*.
- **Cognitive caps (schema-enforced in `visuals/validator.py`):** `lesson` mode max 4 child blocks inside `VisualStage` and max 3 controls (1–2 recommended on Rung 2); `lab` mode max 6 grouped controls with presets.
- **Initial Class 1 + Lab server `@macro` builders (`visuals/builders/`):** `clinic_scenario`, `three_statements`, `accrual_vs_cash`, `statement_sorter`, `accounting_cleanup`, `ratio_stress`, and `lab_workspace`. Classes 2–7 builders (`tvm_bond`, `wacc_builder`, `cash_flow_waterfall`, `fcff_dcf`, `peer_multiples`, `portfolio_mix`) slot onto the same 10 primitives in Phase v2.6.
- **Data-model split & dual-mode math:**
  - `/inputs/*`: **Learner**-editable control bindings.
  - `/computed/*`: server-owned read-only numbers; output props accept ONLY `/computed/*` `@path` references.
  - `/annotations/*`: **Tutor** callouts, row spotlights, and reveals.
  - Python `core/finance/` computes authoritative initial `/computed/*` on every turn (expanding `visuals/calculators.py` across all `core/finance/` modules plus `simple_pnl`/`revenue_stress` for ad-hoc Rung 1 analogies).
  - Browser runs **60 fps parity-tested TS mirrors** (`web/src/lib/financeMath.ts`, `web/src/lib/finance/calculators.ts`) verified by cross-language golden tests against `core/finance/`, plus a debounced (~150 ms) non-LLM FastAPI RPC **`POST /api/finance/compute`** (`api/finance.py`) for complex/new Lab calculations without upfront TS mirrors.
- **Local-first state sync:** Controls update `/inputs/*` locally with zero per-tick POST spam; debounced checkpoints (`POST /api/lesson/{id}/visual-state`, ~500 ms idle + unmount/`<Activity>` hide) persist active surface state to `lesson_progress.visual_state_json` (replacing `hydrateMount.ts` on v2 surfaces). Chat turns and explicit `action` buttons send `sendDataModel: true` + changed-input deltas; discrete SQL audit rows record only meaningful milestones.
- **Isolation:** Keep `ConceptMap` standalone (`/api/mastery`) and render **Mastery Test** `model_task` items as isolated, local-state static A2UI surfaces.

---

## 6. Inference Stack, Streaming & Tooling (ADR-0002)

### 6.1 LithosAI-Primary 5-Call-Site Matrix (`agent/ports.py`)

| Call-Site | Workload | Default Model (LithosAI) | `reasoning_effort` | `max_tokens` | Timeout |
| --- | --- | --- | :---: | ---: | ---: |
| `tutor` | Routine **Lesson** turns + **Real-World Lab** Phase 1 hints | `deepseek-ai/DeepSeek-V4.1-Flash-ultra` | `"none"` | `1600` | `25s` |
| `tutor_deep` | **Real-World Lab** Phase 2 (*Defend Your Call*) + escalated explanations | `deepseek-ai/DeepSeek-V4.1-Flash-ultra` | `"low"` | `4096` | `45s` |
| `check_grading` | Gating in-lesson free-text checks (when needed) | `deepseek-ai/DeepSeek-V4.1-Flash-ultra` | `"none"` | `300` | `15s` |
| `rubric_grading` | Isolated **Mastery Test** rubric grading | `deepseek-ai/DeepSeek-V4.1-Flash-ultra` | `"low"` | `4096` | `45s` |
| `item_generation` | Offline pre-test authoring (`/dev/items`, Class 1 Form B & Class 7) | `moonshotai/Kimi-K3.1-Pro-ultra` | `"low"` | `6000` | `90s` |

- `moonshotai/Kimi-K3.1-Pro-ultra` remains env-swappable onto `tutor_deep`/`rubric_grading`.
- **Deterministic `tutor_deep` routing (zero extra router LLM):** Triggered server-side on (a) **Real-World Lab** Phase 2, or (b) 2+ consecutive confused turns on the same concept / explicit *"Dig deeper"* action.
- **Explicit routing & logged `FallbackModel`:** Delete implicit `OPENAI_API_KEY` sniffing. Require explicit `provider:model` or `RAGBOT_PROVIDER` (unconfigured local dev → `offline`; prod fails fast). On transient `ModelAPIError` (429/5xx/timeout), cascade `DeepSeek-V4.1-Flash-ultra → DeepSeek-V4.1-Flash-fast → DeepSeek-V4.1-Flash`, then optional explicitly configured `FALLBACK_MODEL` (never silent, never `offline` in prod), logging every fallback to `model_calls` + Logfire; if all fail, return HTTP `502` / SSE `event: error` with `call_id` + Retry.

### 6.2 Streaming, Prompt Caching, Tools & Adapter Fixes
- **Output & engine:** Replace `ToolOutput(TutorTurn)` + `agent.run_stream()` with **`NativeOutput(TutorReply, strict=True)`** (`say: list[Paragraph]`, `cited_chunk_ids: list[str]` server-hydrated to verified `SourceRef`s, `goal_evidence_updates`, `advance_suggestion: bool` — zero `mount`/`check`/`dict[str, Any]`) streamed via Pydantic AI `2.80.0`'s **`agent.run_stream_events()`** + `pydantic_core.from_json(..., allow_partial="trailing-strings")`.
- **7-frame SSE wire contract:** `ack` → `status` *(plain-English cue, zero internal tool names)* → `visual` *(emitted immediately on deterministic step-openers or Visual tool calls before prose)* → `delta` *(progressive prose)* → `reset` *(only on hard semantic `ModelResponseRejectedEvent`)* → `final` → `error`. Open SSE with `ack`/`status` before any model call. Fix internal-term leaks deterministically inline (`replace_internal_terms`) rather than resetting.
- **Static-prefix prompt caching:** Pin planned `tutor_v3.md` under `agent/prompts/` (current: `agent/prompts/tutor_v2.md`) + stable tool/Visual contract + **Lesson** syllabus card in the system prefix (`>= 85%` turn 2+ cache hit gate; 90%+ target); move all volatile turn state (active rung, changed **Visual** inputs, mastery/memory cues, prefetched RAG excerpts, Phase 2 Trap Cards) to the trailing user message.
- **5 strictly-typed (`strict=True`) tools:** `show_scene`, `compose_visual`, `patch_visual`, discriminated-union `compute_finance`, and tangent/Lab-only `retrieve_source`. Remove redundant `mount_widget`, `read_widget_state`, `get_mastery`, `record_evidence`. Enforce `UsageLimits(request_limit=4)` and pre-emit authored step-opening **Visuals** deterministically before invoking the **Tutor**.
- **Pydantic AI `2.80.0` adapter fixes & telemetry:** Switch `OpenAIProvider(base_url=...)` to `OpenAICompatibleProvider("lithosai", ...)` with `OpenAIModelProfile(openai_chat_streaming_repeats_usage_totals=True, openai_chat_thinking_field="reasoning_content", openai_chat_send_back_thinking_parts="field", supports_json_schema_output=True)` (fixing the 103× input / 44× output usage inflation bug). Expand `ReasoningEffort` to `"none" | "low" | "medium" | "high" | "max"`, make `temperature: float | None` optional, include `MoonshotAIProvider` override, and log `provider`, `reasoning_effort`, `cached_input_tokens`, `ttft_ms`, and `fallback_used` to SQL `model_calls` + Logfire + `/dev/traces`.

---

## 7. Corpus Pipeline & Hybrid Beginner RAG (ADR-0003)

- **Source policy:** Keep all 163 core **Lessons** 1:1 + ingest 28 *In-Practice*/*Tools* webcasts and 11 practical guide PDFs (`prepared/text/`) tagged `source_kind="lab_guide"` (excluded from routine **Lesson** prefetch; available to **Real-World Labs** and tangents). Exclude 16 raw legacy 10-K PDFs, 198 alternate MBA/UG transcripts, raw `.xls` dumps, `postclass/` (permanently via `_assert_not_postclass`), and `content/datasets/real_world_lab_library.json`.
- **Tiered backfill & corpus ratchet:**
  1. **Global (immediate, hard fail):** Repair all 4 broken transcripts (`3_03`, `4_16`, `6_05`, `7_12`) → enforce `163/163` non-empty unique-hash transcripts, `0` `postclass/` or Lab-filing leaks, `0` silent document drops.
  2. **Class 1 (`strict` mode immediately in Phase v2.1):** VLM/OCR table extraction across all 76 Accounting slide PNGs (`>= 60` alnum chars per `<!-- page N -->` or explicit decorative/cover tag; `0%` unextracted image pages), punctuation + ASR repair on 10 unpunctuated transcripts (`>= 0.4` sentence punctuation per 100 words, max run-on `<= 250` words, `0` blocklist ASR hits), 8-company `real_statements.json` passing deterministic identity checks (`Navistar`/`Google` absent from RAG), `0` selectable test items missing exhibits, Form A/B disjoint pools across all 10 tested Accounting **Lessons**.
  3. **Classes 2–7 (`pending` mode until Phase v2.6):** Commit `retrieval/pipeline/corpus_coverage_baseline.json` *(new)*; CI fails on any regression in `empty_slide_pages` or `unpunctuated_transcripts`; flip each **Class** to `strict` as its backfill lands.
- **Hybrid Pinecone & schema evolution:** Upgrade `diversified` index to native hybrid dense+sparse (`llama-text-embed-v2` 1024d + `pinecone-sparse-english-v0`) + context-enriched `bge-reranker-v2-m3` (`Title / Concepts / Locator + text`); keep `RAGBOT_OFFLINE=1` deterministic on `InMemoryVectorStore` + `LexicalHybridReranker`. Evolve `Chunk`: `session_ids: list[SessionId]` (`$in` filter so `sheet` exhibits bind cleanly), `"lab_guide"` in `SourceKind`, and `pedagogical_rung: Literal["intuition", "mechanics", "exhibit"]`. Segment transcripts into 700–900 char sentence-bounded chunks (~120-char overlap), 1 slide = 1 chunk after VLM extraction, and raise `agent/prefetch.py` cap `360 → 950` chars.
- **Confidence-tiered cascade & two-tier rewriter:** Query active **Lesson** + linked `sheet` exhibits first; auto-widen to current + completed **Classes** when top-1 rerank confidence drops below empirically calibrated `CASCADE_WIDEN_FLOOR` (replacing `0.01` floor and zero-hit-only fallback). Replace 40 regexes in `retrieval/query_rewrite.py` with `< 2ms` structured plain-English lexicon (`eval/beginner_benchmark/glossary.json` + `content/concept_lexicon.json` + active concepts) + conditional `<= 600ms` `DeepSeek-V4.1-Flash-ultra` (`none`) expansion strictly on below-floor misses or explicit `retrieve_source` tangents. Enforce `max_difficulty = concept.difficulty` on routine prefetch; allow bounded widening only under `preview_only=True`.

---

## 8. Data Model, API Contracts & Additive Migrations

### 8.1 Pure Domain Extensions (`core/domain/`)
- `core/domain/ids.py`: add `LabId` (`^lab\.[a-z0-9._-]{1,96}$`), `BriefId` (`^brief\.[a-z0-9._-]{1,96}$`), `GoalId` (`^goal\.[a-z0-9._-]{1,96}$`), `SurfaceId` (`^surf\.[a-z0-9._-]{1,96}$`).
- `core/domain/curriculum.py`: add `pedagogy_version: Literal["v1_beats", "v2_ladder"] = "v1_beats"` to `Lesson`, alongside optional `rungs: list[LadderRung]`, `learning_goals: list[LearningGoal]`, and `optional_practice: list[PracticeQuestion]` (keeping `beats` intact for `v1_beats` Classes 2–7); add lean `TutorReply` alongside legacy `TutorTurn`.
- `core/domain/retrieval.py`: `Chunk.session_ids: list[SessionId]`, `SourceKind` adds `"lab_guide"`, `Chunk.pedagogical_rung`, `Query.preview_only: bool = False`, and `ModelCallRecord` adds `provider`, `reasoning_effort`, `cached_input_tokens`, `ttft_ms`, `fallback_used`.
- `core/domain/assessment.py`: `_BaseItem.provenance: Literal["damodaran", "diversified_authored"] = "damodaran"`, `form_group: Literal["A", "B", "shared"] = "shared"`, `exhibit_ready: bool = True`, and frozen `AssessmentItem.role: Literal["current_lesson", "interleaved_review"] = "current_lesson"`.
- `core/domain/mastery.py`: `Mastery.review_stage: int = 0`; add `MisconceptionEntry` (`id`, `user_id`, `concept_id`, `source_kind`, `source_id`, `summary`, `state: Literal["active", "reviewed", "resolved"]`, timestamps).
- `core/domain/labs.py` *(new)*: `AnchorCompanySelection`, `LabDefinition`, `DecisionBrief`, `LabSessionState`, `TrapCard` (server-only, never serialized to client Phase 1).
- `core/domain/visuals.py` *(new)*: A2UI v1.0 wire envelope models (`CreateSurface`, `UpdateComponents`, `UpdateDataModel`, `DeleteSurface`, `VisualAction`, `VisualSurfaceSnapshot`).

### 8.2 Additive SQL Migrations (`migrations/007+`, SQLite 3 + Neon Postgres)
All migrations are strictly additive so existing Neon learner data and PR rollbacks survive cleanly:
- **`007_v2_memory_and_telemetry.sql`:**
  - `ALTER TABLE mastery ADD COLUMN review_stage INTEGER NOT NULL DEFAULT 0;`
  - `ALTER TABLE model_calls ADD COLUMN provider TEXT; ADD COLUMN reasoning_effort TEXT; ADD COLUMN cached_input_tokens INTEGER NOT NULL DEFAULT 0; ADD COLUMN ttft_ms INTEGER; ADD COLUMN fallback_used INTEGER NOT NULL DEFAULT 0;`
  - `ALTER TABLE lesson_progress ADD COLUMN active_rung INTEGER NOT NULL DEFAULT 1; ADD COLUMN visual_state_json TEXT NOT NULL DEFAULT '{}'; ADD COLUMN goal_evidence_json TEXT NOT NULL DEFAULT '{}';`
  - `CREATE TABLE misconception_ledger (...)` indexed by `(user_id, state, concept_id)`.
- **`008_v2_labs_and_briefs.sql`:**
  - `CREATE TABLE anchor_companies (user_id TEXT PRIMARY KEY, ticker TEXT NOT NULL, selected_at TEXT NOT NULL, updated_at TEXT NOT NULL);`
  - `CREATE TABLE lab_sessions (user_id TEXT, lab_id TEXT, anchor_ticker TEXT, peer_ticker TEXT, phase TEXT, visual_state_json TEXT, draft_brief_json TEXT, status TEXT, updated_at TEXT, PRIMARY KEY (user_id, lab_id));`
  - `CREATE TABLE decision_briefs (brief_id TEXT PRIMARY KEY, user_id TEXT, lab_id TEXT, class_number INTEGER, ticker TEXT, peer_ticker TEXT, verdict_json TEXT, evidence_pills_json TEXT, falsifier TEXT, trap_outcomes_json TEXT, revision_count INTEGER NOT NULL DEFAULT 0, created_at TEXT, updated_at TEXT);`
  - `CREATE TABLE lab_completions (user_id TEXT, lab_id TEXT, brief_id TEXT, completed_at TEXT, PRIMARY KEY (user_id, lab_id));`

### 8.3 New & Evolved HTTP / App Router Surfaces
- **Backend FastAPI:**
  - `POST /api/finance/compute` (`api/finance.py` *(new)*) — non-LLM deterministic calculation RPC for complex/new **Visual** controls.
  - `POST /api/lesson/{session_id}/visual-state` (`api/lesson.py`) — local-first debounced **Visual** checkpoint (no LLM invocation).
  - `POST /api/lesson/{session_id}/turn/stream` (`api/lesson.py`) — upgraded to 7-frame SSE (`ack`/`status`/`visual`/`delta`/`reset`/`final`/`error`); thin sync `/turn` retained for deterministic offline tests.
  - `GET /api/labs`, `POST /api/labs/anchor`, `POST /api/labs/{lab_id}/start`, `POST /api/labs/{lab_id}/checkpoint`, `POST /api/labs/{lab_id}/commit`, `POST /api/labs/{lab_id}/turn/stream`, `GET /api/labs/briefs` (`api/labs.py` *(new)*).
- **Frontend Next.js App Router (`web/src/app/`):**
  - `/learn/[sessionId]` — upgraded desktop two-pane workspace rendering `visuals/` A2UI surfaces for `v2_ladder` (Class 1) and frozen `WidgetRenderer` fallback for `v1_beats` (Classes 2–7).
  - `/learn/lab/[labId]` *(new)* — desktop two-pane **Real-World Lab** route (automatically WorkOS-protected by `web/src/proxy.ts` `/learn/:path*`).
  - `/map` — revived live 7-**Class** **Concept Map** page (removing the 308 redirect to `/progress` in `web/src/proxy.ts`).
  - `/progress` — live **Concept Map** summary + chronological **Anchor Company** **Decision Brief** timeline + calm **Refresh Queue**.
  - `/dev/{widgets,traces,retrieval,items}` — maintainer tools upgraded in-place to display A2UI primitives/macros, LithosAI cache/TTFT/fallback telemetry, hybrid cascade hits, and Class 1 Form B / Class 7 item review.
- **Codegen:** `scripts/generate_ts_types.py` adds `web/src/generated/visuals.ts` alongside `domain.ts`, `api.ts`, `widgets.ts`, `widgetRegistry.ts`, and `courseOutline.ts`.

---

## 9. Existing Path Disposition Matrix (Reuse / Migrate / Freeze / Retire)

| Disposition | Repository Paths | Rationale & Timing |
| --- | --- | --- |
| **Reuse (untouched)** | WorkOS auth (`web/src/lib/auth/*`, `web/src/app/auth/*`, `web/src/app/api/bff/*`), `api/entitlements.py`, `persistence/entitlement_repo.py`, `persistence/legacy_history.py`, `/history`, `web/src/components/widgets/Abbrev.tsx`, `web/src/app/globals.css` (`--fin-*` & a11y media queries), `web/src/components/studio/*` filenames, `eval/beginner_benchmark/` (frozen v1 archive) | Working production plumbing outside v2 scope; zero unnecessary churn. |
| **Migrate in place** | `core/domain/*`, `core/finance/{adjustments,statements}.py`, `core/dag.py`, `core/progression.py`, `core/loader.py`, `content/concepts/*`, `content/sessions/track_1_accounting.json`, `content/datasets/real_statements.json`, `content/items/track_1_items.json`, `retrieval/{service,query_rewrite,eval}.py`, `retrieval/adapters/pinecone_store.py`, `retrieval/pipeline/*`, `agent/{ports,service,tutor,tutor_stream,tools,prefetch,turn_planner,weave}.py`, `agent/adapters/pydantic_ai_adapter.py`, `assessment/{sampler,submission,remediation,runtime,views}.py`, `mastery/{decay,service,views}.py`, `persistence/{db,lessons,mastery_repo,model_calls,seed,assessment_repo}.py`, `api/{app,lesson,curriculum,mastery,assessment,dev*}.py`, `scripts/{generate_ts_types,check_guardrails,verify}.py`, `web/src/components/lesson/*`, `web/src/components/progress/*`, `web/src/app/{map,progress,dev}/*`, `eval/{retrieval_eval.json,live_journeys.py}`, `tests/test_boundaries.py` | Core spine evolved cleanly via additive schemas, `<300`-LOC splits, and dual-mode `v1_beats`/`v2_ladder` support. |
| **Add (new)** | `visuals/` *(pure package + `ARCHITECTURE.md`)*, `labs/` *(isolated package + `ARCHITECTURE.md`)*, `core/domain/{labs,visuals}.py`, `core/finance/{lab_checks,portfolio}.py`, `api/{finance,labs}.py`, `persistence/{misconception_repo,lab_repo,seed_catalog}.py`, `agent/memory_envelope.py`, `agent/adapters/{provider_factory,event_stream}.py`, planned `ladder_planner.py` / `visual_tools.py` under `agent/`, planned `tutor_v3.md` under `agent/prompts/`, planned `pinecone_codec.py` under `retrieval/adapters/`, planned `llm_rewrite.py` under `retrieval/`, `retrieval/pipeline/corpus_coverage_baseline.json`, `migrations/007_*.sql`, `migrations/008_*.sql`, `content/datasets/real_world_lab_library.json`, planned `track_7_items.json` under `content/items/` *(v2.6)*, `eval/v2_tutor_benchmark/`, `web/src/components/visuals/*`, `web/src/app/learn/lab/[labId]/*`, `web/src/generated/visuals.ts` | Clean bounded separation enforcing `<= 300`-line limit and strict AST isolation. |
| **Freeze (temporary fallback)** | `widgets/` + `web/widgets/*` + `api/widgets.py` (15 legacy lesson widgets still referenced by Classes 2–7, incl. `ClinicInvoice`/`StatementExplorer`/`AccrualVsCash`/`RatioDrilldown` in Classes 3/5/7), `v1_beats` execution path, `/learn/beta` + `web/src/components/valuator/*` | Zero breakage for Classes 2–7 while Class 1 v2 proves the system. Retire per widget once zero active **Classes** reference it; 308-redirect `/learn/beta → /learn/lab/lab_5_1` and delete `components/valuator/` when Class 5 Lab 5.1 ships in v2.6. |
| **Retire (during Class 1 v2 build)** | retired `golden_set.json` under `eval/` (migrated out-of-corpus negative & exhibit probes in v2.1), `agent/weave.py:validate_callback_weave` rigid Beat-1 check (v2.2), silent `OPENAI_API_KEY` sniffing in `agent/ports.py` (v2.2), `ToolOutput(TutorTurn)` & `agent.run_stream()` (v2.2), `hydrateMount.ts` on v2 **Visual** surfaces (v2.3), `/map → /progress` 308 redirect in `web/src/proxy.ts` (v2.4), legacy `"A2UI"`/`"a2ui"` ban in `tests/test_docs_paths.py` & v1 `SPEC.md` (v2.5 cutover) | Replaced directly by verified v2 mechanisms before deletion. |

---

## 10. Phased Migration Plan & Handoff Acceptance Gates

Implementation lands incrementally to `main` via small per-phase PRs (additive migrations keep Vercel preview + Neon `users-dev` deployable after every phase). **Do not start Phase N+1 until Phase N passes its exit gate.**

### 10.1 Build Sequence (v2.0 → v2.5 Class 1 Ship Milestone; v2.6 Rollout)

| Phase | Scope & Deliverables | Exit Gate |
| --- | --- | --- |
| **v2.0 — Contracts, DAG, Math & Boundaries** | `core/domain/` extensions (`ids.py`, dual-mode `Lesson`, `Chunk`, `AssessmentItem.role`, `Mastery.review_stage`, `MisconceptionEntry`, `labs.py`, `visuals.py`); `core/finance/` ASC 842 & all-in coverage fixes (`adjustments.py`, `statements.py`, new `lab_checks.py`); repaired 7-Class DAG (12 bridges, zero `T4→T3` backward edge, 14 `critical=True` objectives); additive `007`/`008` migrations; `visuals/` & `labs/` package scaffolds + `ARCHITECTURE.md` + updated `tests/test_boundaries.py` & TS codegen. | **Tier 1** (`./scripts/verify.sh` 100% green, `$0`). |
| **v2.1 — Corpus Backfill & Hybrid Pinecone Cutover** | Repair 4 broken core transcripts (`3_03`, `4_16`, `6_05`, `7_12`); Class 1 VLM slide extraction (76 PNGs), punctuation/ASR repair (10 transcripts), 8-company `real_statements.json` (fixing Netflix FY2019 debt line); `lab_guide` ingestion (excluding 16 raw 10-Ks & 198 alt transcripts); 700–900 char overlapping chunks / 1 slide = 1 chunk; per-Class corpus ratchet (`Class 1 strict`, `Classes 2–7 pending` baseline); split `pinecone_store.py` + `pinecone_codec.py` native hybrid index + metadata reranker; confidence-tiered cascade + two-tier rewriter; 42-case SHA-256 `beginner_unseen` holdout; retire legacy `golden_set.json` under `eval/`. | **Tier 1** + **Tier 2** (`retrieval.cli eval --live` + `bge-reranker-v2-m3` floor sweep calibration report committed, `<= $0.50`). |
| **v2.2 — Inference Stack, 7-Frame SSE & Patient Tutor** | 5-call-site LithosAI matrix (`agent/ports.py`, remove `OPENAI_API_KEY` sniffing); split `provider_factory.py` (`OpenAICompatibleProvider('lithosai')`, logged `FallbackModel`) & `event_stream.py` (`NativeOutput(TutorReply, strict=True)` + `run_stream_events()` + 7-frame SSE); planned `tutor_v3.md` under `agent/prompts/` (current: `agent/prompts/tutor_v2.md`) static-prefix caching; 5 strict tools + `UsageLimits(request_limit=4)`; deterministic `tutor_deep` routing; 3-layer deterministic cross-Class memory (`mastery/decay.py`, `memory_envelope.py`, `misconception_repo.py`); retire Beat-1 `validate_callback_weave`; upgrade `/dev/traces`. | **Tier 1** + live telemetry smoke verifying sub-1s TTFT, `>= 85%` turn-2+ prefix cache hit, accurate token counts, and `0` unlogged fallbacks. |
| **v2.3 — Native A2UI Visual System & Class 1 Lessons** | Pure `visuals/` package (A2UI v1.0 wire contracts, cognitive caps, 7 Class 1/Lab `@macro` builders, unified `core/finance/` dispatch); `api/finance.py` (`POST /api/finance/compute`); `web/src/components/visuals/` thin React 19 renderer (10 primitives, `<Abbrev />`, `--fin-*`, focal stage + history strip, debounced `visual-state` checkpoint + `sendDataModel` deltas); parity-tested TS math mirrors; author all 12 Class 1 `v2_ladder` **Lessons** (`1_00`–`1_11` per §2.2 with `LearningGoals`, deterministic step-openers, optional practice); upgrade `/dev/widgets` gallery. | **Tier 1** (incl. cross-language TS↔Python math parity tests + Playwright desktop two-pane Class 1 Lesson E2E + zero regression on responsive E2E). |
| **v2.4 — Isolated Mastery Tests & Cross-Class Surfaces** | Restore missing Class 1 test exhibits + Form A/B disjoint fresh-retake pools across all 10 tested Class 1 **Lessons**; `AssessmentItem.role="interleaved_review"` non-demoting spaced recall + `misconception_ledger` writes in `assessment/submission.py` (100% isolated); post-submit optional **Review with Tutor** handoff; isolated static A2UI `model_task` renderer; revive live `/map` (`Concept Map`, removing `proxy.ts` redirect) + `/progress` (**Anchor Company** timeline + calm **Refresh Queue**); update `core/progression.py` for Class-end Lab gating. | **Tier 1** (incl. `test_assessment_runtime_never_imports_agent_or_retrieval` extended to ban `labs`, Form A/B disjointness check, and `/map` + `/progress` Playwright E2E). |
| **v2.5 — Real-World Lab Engine & Class 1 Ship Milestone** | Commit verified `content/datasets/real_world_lab_library.json` (Core-8 FY2025/FY2026 10-Ks, 4 starters + quiet all-8 toggle, fixed peers, baseline snapshots, 24 Class 1 Trap Cards); `labs/` package + `persistence/lab_repo.py` + `api/labs.py`; `/learn/lab/[labId]` desktop two-pane route (`Lab 1.1` & `Lab 1.2`, 4-step `lab_workspace`, Phase 2 `tutor_deep` defense, `misconception_ledger` gating + **Revise Brief**, persistent **Decision Brief**); promote `docs/SPEC-v2.md` → root `SPEC.md`, update `ARCHITECTURE.md` / `PROGRESS.md` / `AGENTS.md`, remove retired `"A2UI"` ban in `tests/test_docs_paths.py`. | **Tier 1** + **Tier 2** + **Tier 3** (12-persona v2 Class 1 + Lab live benchmark, Kimi judge, 4-transcript human calibration, operational telemetry gates) = **Class 1 v2 Launch**. |
| **v2.6 — Classes 2–7 Rollout (Post-Proof)** | Batch VLM + caption backfill across Classes 2–7 (flipping `pending → strict` per **Class**, Classes 2–3 first); planned `portfolio.py` under `core/finance/`; Class 2–7 `@macro` builders + remaining 15 **Real-World Labs** (absorbing `/learn/beta` into `Lab 5.1`, 308 redirect, deleting `components/valuator/`); 5 Class 7 Diversified-authored **Mastery Tests** (50 reviewed items in planned `track_7_items.json` under `content/items/`, updating `test_boundaries.py` 136→141); progressively author Classes 2–7 `v2_ladder` **Lessons** and delete legacy `widgets/` + `web/widgets/` + `v1_beats` once zero references remain. | Per-**Class** Tier 1 + Tier 2 (`strict` flip) + targeted Tier 3 spot-check. |

### 10.2 Three-Tier Acceptance Gates & Handoff Evidence (Full Rubric in [Define v2 beginner RAG, corpus-coverage, and Tutor-patience evaluation rubric](https://github.com/SiddharthMuramkar/rag/issues/79#issuecomment-7861988658))

| Gate Tier | Cadence & Budget | Mandatory Pass Thresholds |
| --- | --- | --- |
| **Tier 1 — Offline CI (`./scripts/verify.sh`)** | Every PR (`$0`, `lockf`-serialized, `RAGBOT_OFFLINE=1`) | `check_guardrails.py` (0 new deps, `zod 3.x`, synced TS types, 0 `/dev` learner links, 0 `"Studio"` copy); `ruff` + `mypy`; `tests/test_boundaries.py` (`<= 300` LOC, AST isolation incl. `visuals/` & `labs/`, `ARCHITECTURE.md` per package, 0 gamification tokens); `>= 85%` Python coverage across all 10 `APP_PACKAGES`; per-**Class** corpus ratchet (`163/163` unique transcripts, Class 1 `strict` slide/punctuation/8-company/Form A-B checks, Classes 2–7 non-regression); offline RAG (`100%` filter/difficulty/zero-leak/negative-rejection invariants, `expert >= 0.85`, `beginner_regression >= 0.80`, `beginner_unseen >= 0.70`); TS↔Python math parity; Vitest coverage; Next.js build; backend HTTP smoke; offline Playwright E2E. |
| **Tier 2 — Live RAG & Calibration (`retrieval.cli eval --live`)** | Pre-cutover on corpus, chunking, reranker, or Pinecone changes (`<= $0.50`/run) | 42-case SHA-256-locked `beginner_unseen` holdout (0 case-specific query regexes): `100%` filter/difficulty/zero-`postclass/`/zero-Lab-filing/negative-rejection invariants; `expert recall@5 >= 0.90` (`MRR >= 0.75`); `beginner_regression >= 0.90` (`MRR >= 0.70`); `beginner_unseen >= 0.85` (`MRR >= 0.65`) with **Class 1 (18) `>= 0.90`**; `0%` zero-hit rate; `>= 90%` top-3 exhibit hit rate; conditional LLM rewrite `<= 25%` of routine queries (`p95 <= 600ms`); committed `bge-reranker-v2-m3` floor calibration report. |
| **Tier 3 — Live Tutor & Lab Rubric (`eval/v2_tutor_benchmark/`)** | Pre-release for Class 1 v2 ship & Tutor prompt/routing changes (`<= 80` turns / `<= $3.00`/run) | SHA-256-locked 12-persona Class 1 + Lab suite (6 remapped Accounting personas + 6 v2 stress personas: hollow passivity, impatient skip-ahead, out-of-Class tangent, 2-turn `tutor_deep` confusion, `5A` R&D/lease distortion, Lab Phase 2 Trap Card vs opinion). **Layer A (`100%` hard contracts):** 0 math errors vs `core/finance/`, 0 internal/gamification/`"Studio"` leaks, 0 autonomous rung/Test launches, hollow responses never verify goals, tangents `preview_only` + return point, Lab Phase 2 catches `[ERR]` & accepts `[OP]` with 0 buy/sell advice, 2-turn confusion triggers `tutor_deep` + `misconception_ledger`, `13/13` `check_grading` probes pass. **Layer B (cross-family `Kimi-K3.1-Pro-ultra` `low` 6-dim `0/1/2` judge):** `0` score-`0` ratings, `>= 1.75/2.00` overall mean, `>= 1.50/2.00` per dimension, **backed by one-time 4-transcript owner hand-calibration (`>= 85%` agreement, `0` false-passes on human `0`s)**. |
| **Operational Telemetry Gates (`model_calls` + Logfire)** | Verified in Phase v2.2 smoke & Phase v2.5 Tier 3 | Routine `tutor` (`none`): `p50 TTFT <= 1.2s`, `p90 TTFT <= 2.2s`, `p90 total <= 4.5s`. Escalated `tutor_deep` (`low`): `p90 TTFT <= 4.0s`, `p90 total <= 12.0s`. Multi-turn prefix cache hit (turn 2+) `>= 85%`; `0` silent/unlogged fallbacks; `event: reset` rate `<= 5%`; `0` `UsageLimits(request_limit=4)` breaches. |

### 10.3 Evidence Required to Hand Off Implementation
Before marking Phase v2.0 started, implementation begins directly from:
1. This locked spec (`SPEC.md`), [GLOSSARY.md](GLOSSARY.md), and [ADRs 0001–0004](docs/adr/).
2. Verified primary-source research branches already pushed to origin:
   - `research/a2ui-nextjs16-integration`
   - `research/lithosai-kimi-tutor-eval`
   - `research/damodaran-corpus-rag-audit`
   - `research/real-world-lab-company-library`
3. Before launching Class 1 v2 to **Learners** (Phase v2.5 sign-off), attach: (a) green `./scripts/verify.sh` output, (b) saved Tier 2 `--live` calibration report, (c) saved Tier 3 12-persona + Kimi judge report + 4-transcript owner calibration log, and (d) `/dev/traces` screenshot/export confirming TTFT, cache-hit, and zero-fallback gates on Vercel preview + Neon.
