# Diversified v4 Research Audit: Deterministic Scene Engine, 16 View Primitives & LithosAI `strict=True` Sub-Widget Constraints

- **Issue:** [SiddharthMuramkar/rag#113](https://github.com/SiddharthMuramkar/rag/issues/113) (Parent Map: [#111](https://github.com/SiddharthMuramkar/rag/issues/111); Downstream: [#116](https://github.com/SiddharthMuramkar/rag/issues/116), [#119](https://github.com/SiddharthMuramkar/rag/issues/119))
- **Audit Baseline:** `origin/main` (Python `3.12.3`, `pydantic==2.14.4`, `pydantic-ai-slim==2.80.0`, Next.js `16.5.1`, React `19.3.1`, TypeScript `5.x`)
- **Scope:** Primary-source technical audit answering whether Diversified's existing deterministic scene engine (`core/scene/`, `web/src/lib/scene/`, 16 pure-React/SVG view kinds in `web/src/components/scene/views/`) and LithosAI structured streaming (`NativeOutput(..., strict=True)` on `DeepSeek-V4.1-Flash-ultra` and `Kimi-K3.1-Pro-ultra`) can safely support runtime **Tutor**-synthesized breakdown sub-**Widgets** with zero LLM arithmetic and zero banned dependencies.

---

## Executive Verdict

**Yes — with a tightly constrained, non-recursive 6-view sub-Widget contract, a hardened server-side runtime validator/repairer, and a breakdown-only schema path (not permanently bolted onto routine `tutor` turns).**

1. **Reuse `SceneView` + deterministic formula engine with zero banned deps:** All 16 view primitives in `web/src/components/scene/views/` are pure React 19 + CSS/SVG (`web/package.json:16-24`; banned deps enforced by `scripts/check_guardrails.py:61-84`). Because `SceneView.tsx` and lazy-loaded view chunks (`web/src/components/scene/views/index.tsx:10-37`) already ship on every **Lesson** page, rendering Tutor-synthesized sub-**Widgets** through `SceneView` adds **~0–2 KB** to the `200 KB` compressed JS budget (`web/e2e/lesson.spec.ts:48`).
2. **Do NOT expose all 16 views or full `Scene` to runtime synthesis:** Under `OpenAIJsonSchemaTransformer(strict=True)` (`pydantic_ai==2.80.0`), attaching full `Scene` to `TutorAnswer` balloons the wire JSON Schema from **1,798 B (441 tokens, 9 props, 2 `$defs`)** to **25,614 B (6,921 tokens, 223 unique props, 52 `$defs`)** — a **15.7×** schema blow-up that breaks legacy OpenAI-compatible 100-property ceilings and introduces crash-prone views (`curve`, `scatter`, `flow`, `sort`, `tree`, `hill`, `dots`, `map`). A **lean 6-view subset (`bars`, `bridge`, `towers`, `receipt`, `cards`, `timeline`)** drops the breakdown schema to **5,888 B (~1,716 tokens, 72 unique props, 18 `$defs`, depth 4)** (or **6,610 B / ~1,931 tokens / 83 props** if `gauge` is added as #7).
3. **Critical engine bugs uncovered by primary-source testing:** While `core/scene/expr.py` catches `/` and `^` division/overflow errors, `core/scene/expr.py:238` does **not** catch exceptions inside built-in `FUNCTIONS`. Empirically, `pv(100, -1, 1)`, `fv(100, -1, -1)`, `annuity(100, -1, 5)`, `growing(100, 0.05, -1, 5)`, and `npv(-1, [100, 100])` throw uncaught `ZeroDivisionError` in Python (while JS returns `0` — a Python↔TS parity break); `round(100, 400)` and `fv(100, 10, 500)` throw `OverflowError`; `irr([])` returns `10.0` (1000%); nested `each()` allows `O(400²)` browser freezes; `fmt="$101"` throws JS `RangeError`; and `SceneView.tsx` has **no React `ErrorBoundary`** or `try/catch` around `readScene()`/`sampleScene()`. Published **Lesson** **Widgets** only avoid these because build-time `core/lesson_checks/play.py` sweeps them first — runtime sub-**Widgets** require an equivalent hardened server-side runtime gate (and `tests/test_boundaries.py:88-98` forbids importing `core/lesson_checks/` at runtime).
4. **Routing & protocol architecture for #116:** Never add the breakdown schema to everyday `tutor` (`DeepSeek-V4.1-Flash-ultra`) turns, or every routine reply pays +1.7K–3.0K schema tokens and risks breaking the `<= 1,200 ms` p50 TTFT / `>= 85%` Turn-2+ prefix cache gates (`api/dev_telemetry.py:13-19`). Route breakdowns via a **dedicated breakdown schema/agent** (either single-pass `NativeOutput(BreakdownReply, strict=True)` on explicit `"Break this down"` / `lost_twice` triggers, or a strict `propose_breakdown` tool on `tutor_deep` accepting LithosAI's measured 2.3–6s `delta.tool_calls` buffering).
5. **LOC ceilings are tight:** `classroom/service.py` (297/300 LOC), `agent/adapters/pydantic_ai_adapter.py` (296/300 LOC), `classroom/stream.py` (278/300 LOC), `classroom/context.py` (278/300 LOC), and `core/domain/scene.py` (277/300 LOC) are near the `<= 300` LOC boundary (`tests/test_boundaries.py:18, 206-214`). All sub-**Widget** contracts, runtime checks, and orchestration must live in dedicated sibling modules.

---

## 1. Deterministic Scene / Widget Engine Audit

### 1.1 Architectural Context & ADR-0001 Lineage

- **ADR-0001** (`docs/adr/0001-a2ui-wire-semantics-native-renderer.md:1-14`) established two permanent constraints: (1) `@a2ui/react`, `@a2ui/web_core`, `@a2ui/markdown-it`, and `a2ui-agent-sdk` remain banned in `scripts/check_guardrails.py:42-84` (along with chart/state/ORM libraries like `recharts`, `d3`, `chart.js`, `zustand`, `framer-motion`), and (2) every learner-visible number must be computed deterministically in Python (`core/scene/`, `core/finance/`) or a parity-tested TS mirror (`web/src/lib/scene/`, `web/src/lib/finance/`), never inside an LLM prompt.
- **ADR-0001 Amendment (Dec 2026)** (`docs/adr/0001-a2ui-wire-semantics-native-renderer.md:16-21`) retired v2's `createSurface`/`updateComponents`/`@path` renderer in favor of static authored **Lesson** JSON files (`content/lessons/*.json` → `web/src/generated/lessons/*.json`) drawn by `web/src/components/scene/` and evaluated identically in Python (`core/scene/`). Under v3, the **Tutor** can only move controls on the current **Widget** (`PictureMove`) or summon an authored **Widget** from another **Lesson** (`PictureRef`, `classroom/models.py:30-56`).
- **v4 Goal (#116):** Reopen the Amendment so the **Tutor** can synthesize constrained breakdown sub-**Widgets** at runtime *using the existing v3 declarative `Scene` engine* — preserving A2UI wire semantics ("agent sends data, native React components draw it", `SPEC.md:201`) with zero banned packages.

### 1.2 Top-Level `Scene` Contract & Controls

Defined across `core/domain/scene_controls.py` (82 LOC), `core/domain/scene.py` (277 LOC), and `core/domain/scene_cards.py` (228 LOC); mirrored to TypeScript in `web/src/generated/lesson-steps.ts` by `scripts/generate_ts_types.py:290-308`.

| Field (`Scene`, `core/domain/scene_cards.py:194-228`) | Type & Constraint | Runtime/Schema Notes |
| --- | --- | --- |
| `title` | `Label` (`str`, 1–60 chars) | Plain string; `{formula}` interpolation NOT supported (`core/lesson_checks/parts.py:61-69`). |
| `controls` | `list[SceneControl]`, `max_length=2` | Discriminated union on `type`: `slider` (`min`, `max`, `step > 0`, `start`, `fmt="n"`, optional `stops: list[float]` 2–24 strictly increasing), `switch` (`start: bool = False`, evaluates to `1.0`/`0.0`), `pick` (`options: list[PickOption]` 2–6, `start: SceneName`). |
| `values` | `list[SceneValue]`, `max_length=16` | Ordered `{id: SceneName, formula: Formula}` evaluated sequentially (`core/scene/state.py:39-44`, `web/src/lib/scene/state.ts:44-46`). Names across `controls` + `values` must be unique (`scene_cards.py:206-208`). |
| `view` | `SceneView` (16-way union, `discriminator="kind"`) | Mapped in full in §1.3 below. |
| `say` | `list[SayRule]`, `min_length=1, max_length=6` | First rule with `when is None` or truthy `when` renders; **last rule MUST have `when=None`** (`scene_cards.py:211-212`). |
| `task` | `SceneTask \| None` | `{text: 1–96 chars, done: Formula}`. Requires `controls` non-empty (`scene_cards.py:209-210`). Not needed for Tutor breakdowns (`SceneView.tsx:44` already supports `bare?: boolean` to hide `task`). |

**Published Corpus Telemetry (163 Lessons / 489 Steps in `content/lessons/*.json`):**
- Controls per **Widget**: `0` controls = 31 (all `sort`), `1` control = 358 (73.2%), `2` controls = 100 (20.4%).
- Control types: `slider` = 397 (71.1%), `pick` = 110 (19.7%), `switch` = 51 (9.1%).
- `values` per **Widget**: range `0–8` (97.3% use `<= 4`; none use > 8 despite schema cap of 16).
- `say` rules per **Widget**: `1` (31), `2` (14), `3` (44), `4` (160), `5` (145), `6` (95).

### 1.3 Complete Audit of All 16 Pure-React/SVG View Primitives

All 16 views live in `web/src/components/scene/views/` and are code-split via `React.lazy()` in `views/index.tsx:10-37` (only `bars` and `sort` load eagerly). Every view receives `ViewProps<V> = { view, r: SceneReader, w, h, onSet }` (`kit.tsx:15-22`).

| # | `kind` (Corpus Count / Avg JSON) | Primary Files (Py Schema / TSX View) | Required & Optional Props (Pydantic Caps) | Special Scope Vars / Cross-Refs / Client Constraints | Failure Modes & Layout Complexity | Runtime Breakdown Tier |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `bars` (81 / 1,470 B) | `scene.py:33-46` / `views/bars.tsx` | `items: Bar[2..12]` (`label`, `value`, `tone`, `note?`), `fmt="$"`, `line: RefLine?`, `groups: BarGroup[0..4]` (`sum(count)==len(items)`) | `groups` sum validator (`scene.py:42-46`). Auto-flips vertical→horizontal (`mustLie`, `bars.tsx:20-29`) when column `< 66px` or words don't wrap in 3 lines. | Low risk. `RefLine` pill collision solver (`bars.tsx:113-146`) is solid; `groups` mismatch raises Pydantic error. | **Tier 1 (Core)** — strip `groups` & `line` or cap `items <= 5`. |
| 2 | `bridge` (26 / 1,288 B) | `scene.py:56-64` / `views/blocks.tsx:15-92` | `start: BridgeMove`, `moves: BridgeMove[1..7]` (`label`, `value`, `tone="auto"`), `end_label: Label`, `fmt="$"` | Running cumulative sum computed by renderer (`blocks.tsx:16`). Auto-flips vertical→horizontal when `slot < 82` (`blocks.tsx:36`). Zero move renders `t-slate`. | Very low risk. Self-contained waterfall; automatically computes final bar from `start + sum(moves)` so totals always reconcile! | **Tier 1 (Core)** — cap `moves <= 4`. |
| 3 | `towers` (74 / 1,449 B) | `scene.py:80-96` / `views/towers.tsx` | `towers: Tower[1..4]` (`label`, `parts: Part[1..5]` `{label, value, tone}`), `fmt="$"`, `show_total=True`, `balance=False` | `balance=True` requires `len(towers)==2` (`scene.py:92-96`); `=` glyph renders only when `abs(totals[0]-totals[1]) < totals[0]*0.001` (`towers.tsx:96`). Negative part values clamped via `Math.max(0, ...)` (`towers.tsx:33`). Thin blocks auto-spill to `.sc-key` below tower. | Very low risk. Ideal for WACC blend, balance sheet (`Assets = Debt + Equity`), and cost/margin composition. Note negative parts clamp to 0 silently. | **Tier 1 (Core)** — cap `towers <= 2`, `parts <= 4`. |
| 4 | `receipt` (9 / 1,511 B) | `scene_cards.py:130-137` / `views/cards.tsx:52-80` | `heading: Template`, `lines: ReceiptLine[2..9]` (`label`, `value`, `role: plus\|minus\|sub\|total`, `term: Label?`), `fmt="$"` | `layReceipt` (`heights.ts:43-63`) auto-scales font `18.5→13px` and shortens `$big`/`$m`/`$b` to `$bigs`/`$ms`/`$bs` if needed. `role="minus"` forces `−` prefix & red (`cards.tsx:66-73`). | Very low risk. **CSS note:** `.sc-paper` uses hardcoded light paper `#fffefa→#f6f3ea` & `#1c211a` text even in dark mode (`views.css:93`). Also note: totals are NOT auto-summed — server must verify `total` formula adds up (`SPEC.md:232`). | **Tier 1 (Core)** — cap `lines <= 6`, enforce single unit (`$`, `$m`, `$b`, `%1`). |
| 5 | `cards` (21 / 1,682 B) | `scene_cards.py:64-69` / `views/cards.tsx:24-50` | `cards: CompareCard[2..4]` (`title`, `big: Template?`, `lines: Template[0..4]`, `tone`, `icon: str?`, `win: Formula?`) | `win` nonzero highlights winner (`data-wins="true"`) and dims others (`cards.tsx:33-34`). Auto-switches 2-col vs 1-col horizontal rows (`cards.tsx:28-29`). Unknown `icon` renders `null` (`icons.tsx:18`). | Very low risk. Ideal for side-by-side scenario comparisons (e.g., Accrual vs Cash, Levered vs Unlevered, Market vs Book weights). | **Tier 1 (Core)** — cap `cards <= 3`, `lines <= 2`, drop `icon` in strict schema. |
| 6 | `timeline` (33 / 1,301 B) | `scene.py:139-151` / `views/blocks.tsx:94-159` | `count: Formula`, `first: 0\|1 = 1`, `value: Formula` (of `i`), `rate: Formula?`, `tone="auto"`, `fmt="$"`, `unit="Year"`, `total_label: Label?` | Evaluates `value` over loop variable `i` (`first..clamp(round(count), first, 60)`). When `rate` is set, draws `.sc-ghost` nominal bar + solid PV bar `x/(1+rate)^k` and sums PV into `total_label` (`blocks.tsx:101-102`). | Low risk if `count` bounded `<= 12` and `rate > -0.95`. Requires implicit variable `i` (well-known 1D index). Ideal for TVM, depreciation, bond/DCF cash flows. | **Tier 1 (Core)** — cap `count <= 12`, `rate > -0.5`. |
| 7 | `gauge` (14 / 1,405 B) | `scene_cards.py:107-118` / `views/paths.tsx:12-50` | `value`, `label`, `lo`, `hi`, `fmt="n"`, `zones: Zone[1..5]` (`lo`, `hi`, `label`, `tone`), `marks: GaugeMark[0..4]` | Pointer clamped to `[lo, hi]`. Active zone matched via `value >= z.lo && value <= z.hi` (`paths.tsx:17`). Zone & mark labels auto-stack rows (`rowsFor`). | Low–moderate risk. **Edge bug:** overlapping/gapped zones or `lo >= hi` produce misleading zone highlights; narrow phones clip long zone labels if `> 4` zones. | **Tier 2 (Optional)** — only if ratio/threshold breakdowns wanted (`zones <= 4`, drop `marks`). |
| 8 | `people` (40 / 1,271 B) | `scene.py:224-231` / `views/people.tsx` | `total: int[5..200]=100`, `groups: PeopleGroup[1..4]` (`label`, `count`, `tone`), `icon: person\|coin\|shop\|dot` | Renders `total` SVG icons colored sequentially by group counts; remainder in slate (`people.tsx:46-55`). | Low risk, narrow pedagogical niche (base-rate / frequency intuition). If `sum(groups.count) > total`, header numbers exceed grid icons. | **Tier 2 (Optional)** — narrow use; cap `total <= 100`, `groups <= 3`. |
| 9 | `curve` (84 / 1,690 B) | `scene.py:127-137` / `views/charts.tsx:58-152` | `x: Axis`, `y: Axis`, `lines: CurveLine[1..4]` (`y` of `x`), `dots: CurveDot[0..4]` (`line: 0..3`), `zones: Zone[0..5]`, `line: RefLine?`, `drag: SceneName?` | Implicit variable `x` sampled at 161 points (`SAMPLES=160`). `drag` must match a slider `id` (`scene_cards.py:224-226`). `dot.line` must be `< len(lines)` (`picture.py:47-50`). | **High risk:** 27 props / 5 `$defs` (+750 schema tokens alone!). Unchecked `dot.line >= len(lines)` **crashes React** (`charts.tsx:78`). Axis bounds (`x.lo/hi`, `y.lo/hi`) often mismatch LLM-synthesized curve range, clipping the entire curve off-plot! | **Tier 3 (Exclude)** |
| 10 | `scatter` (20 / 2,145 B) | `scene.py:181-190` / `views/charts.tsx:154-204` | `x: Axis`, `y: Axis`, `spots: Spot[0..24]`, `cloud: Cloud?` (`count 3..200`, `x`/`y` of `i`), `fit: FitLine?` | Implicit `i` for `cloud`; 21 props / 4 `$defs` (+578 tokens). Requires carefully calibrated `x`/`y` ranges & `rand(i)`/`gauss(i)` formulas. | **High risk:** Points outside `[xlo, xhi] × [ylo, yhi]` vanish (`charts.tsx:167`); high label collision risk; heavy schema footprint. | **Tier 3 (Exclude)** |
| 11 | `hill` (8 / 1,413 B) | `scene.py:201-209` / `views/spread.tsx:17-57` | `axis: Axis`, `hills: Hill[1..3]` (`mean`, `sd`, `label?`, `tone`), `shade: Zone?`, `marks: RefLine[0..4]` | Renders Gaussian PDF via `npdf((x-mean)/sd)/sd` (`spread.tsx:26`). 19 props / 4 `$defs` (+560 tokens). | **High risk:** Requires matching `axis.lo/hi` to `mean ± 3*sd`; `sd <= 0` collapses to `1e-9` spike; narrow niche (Class 2 statistics). | **Tier 3 (Exclude)** |
| 12 | `dots` (25 / 1,459 B) | `scene.py:212-223` / `views/spread.tsx:59-97` | `count: int[10..200]`, `value: Formula` (of `i`), `axis: Axis`, `split: Formula`, `low_label`, `high_label`, `low_tone`, `high_tone` | Implicit `i` (`1..count`) typically using `rand(i)`/`gauss(i)`. Iterative circle-packing loop (`spread.tsx:69-83`). | **High risk:** Requires authored stochastic formulas (`gauss(i)`/`nq(rand(i))`) calibrated to `axis.lo/hi` and `split`. LLMs routinely mis-specify distributions or invert axis bounds. | **Tier 3 (Exclude)** |
| 13 | `flow` (8 / 1,546 B) | `scene.py:259-266` / `views/flow.tsx` | `nodes: FlowNode[2..5]` (`id`, `label`, `icon`, `big?`, `tone`), `arrows: FlowArrow[1..7]` (`start`, `end`, `label`, `tone`, `on?`) | `icon` must be in 36-name allowlist (`icons.tsx:10-14`); `arrow.start`/`end` must exist in `nodes` (`picture.py:51-55`). Uses quadratic Bézier curves + 3-round label collision solver + CSS `offsetPath` animations (`sc-travel`). | **High risk:** Fragile spatial layout on phones (`SHOWN=60`, `flow.tsx:15`); invalid node IDs silently collapse to node 0 (`flow.tsx:50`); 36-icon enum adds schema bloat. | **Tier 3 (Exclude)** |
| 14 | `sort` (31 / 1,296 B) | `scene_cards.py:47-53` / `views/sort.tsx` | `buckets: SortBucket[2..4]` (`id`, `label`, `hint?`, `tone`), `cards: SortCard[3..8]` (`text`, `bucket`, `why`) | Stateful interactive mini-game (`placed`, `tried` React state). Uses 0 controls (`no_ctrl=31/31`) and 0 formulas (`max_val=0`). Bucket refs validated by `scene_cards.py:220-223`. | **Wrong UX fit:** A multi-card classification quiz, not a numeric/causal breakdown of a stuck **Widget**; tall mobile footprint (`>= 330px`, `sort.tsx:51`). | **Tier 3 (Exclude)** |
| 15 | `tree` (5 / 1,303 B) | `scene_cards.py:90-97` / `views/paths.tsx:52-97` | `root: Template`, `branches: Branch[2..3]` (`label`, `chance?`, `value?`, `twigs: Twig[0..3]`), `fmt="$"` | Renderer computes weighted averages automatically (`paths.tsx:60-61`). Fixed 2-level nesting (`Branch → Twig`). | **High risk:** Complex conditional semantics (`value` vs `twigs`, optional `chance` probabilities that LLMs fail to sum to 1.0); cramped 3-column layout (`branchW=86px`, `paths.tsx:63`) clips labels on phones. | **Tier 3 (Exclude)** |
| 16 | `map` (10 / 1,466 B) | `scene_cards.py:157-165` / `views/spread.tsx:99-148` | `x: MapAxis`, `y: MapAxis`, `corners: Label[0..4]`, `points: MapPoint[1..8]` (`x`, `y` in `[0, 1]`) | Coordinates are normalized `[0, 1]` clamped to `[0.03, 0.97]`/`[0.05, 0.95]` (`spread.tsx:103`). | **High risk:** Purely qualitative 2×2 positioning; zero numeric scale; high pill-overlap risk in 4 corners; rarely clarifies quantitative finance confusion. | **Tier 3 (Exclude)** |

### 1.4 Formula Engine, Parity, and Discovered Runtime Hazards

The formula language is implemented identically in `core/scene/expr.py` (239 LOC) + `core/scene/functions.py` (177 LOC) + `core/scene/text.py` (77 LOC) and mirrored in `web/src/lib/scene/expr.ts` (140 LOC) + `web/src/lib/scene/functions.ts` (127 LOC) + `web/src/lib/scene/text.ts` (88 LOC). Parity across all 489 published **Lesson** **Widgets** is proven by `web/src/lib/scene/parity.test.ts:55-69` (using fixtures generated by Python via `scripts/scene_values.py`), and `core/finance/` (`wacc.py`, `tvm_bonds.py`, `adjustments.py`) is parity-tested against `web/src/lib/finance/calculators.ts` via `tests/test_finance_parity.py`.

**Language Capabilities (`core/scene/expr.py`, `core/scene/functions.py`):**
- **Literals & Operators:** Numbers, `8%` (`0.08`), `"strings"`, identifiers, `[lists]`, `+ - * / ^` (right-associative unary `-` lower precedence than `^`, so `-2^2 == -4`, `tests/test_scene.py:21`), comparisons (`<= >= == != < >`), booleans (`and`, `or`, `not`; truthiness `1.0`/`0.0`).
- **3 Special Forms (`expr.py:210-235`):** `if(cond, a, b)`, `pick(key, k1, v1, ..., [default])`, `each(i, lo, hi, expr)` (hard cap `MAX_EACH_ITEMS = 400`).
- **30 Built-In Functions (`functions.py:145-177`):**
  - *Math (10):* `abs`, `min`, `max`, `round` (half-up via `floor(abs(x)*p + 0.5 + 1e-9)/p`), `floor`, `ceil`, `sqrt` (returns 0 for `<=0`), `exp` (clamped at `700`), `ln` (returns 0 for `<=0`), `clamp`.
  - *Finance (9):* `pv(amt, r, yrs)`, `fv(amt, r, yrs)`, `annuity(amt, r, yrs)`, `growing(amt, g, r, yrs)`, `perp(amt, r, g=0)`, `npv(r, flows)`, `irr(flows)` (100-iter bisection on `[-0.99, 10.0]`), `call(s,k,t,r,v,q=0)`, `put(s,k,t,r,v)`.
  - *Stats/PRNG (5):* `npdf`, `ncdf` (Abramowitz-Stegun `<1e-7`), `nq` (Acklam inverse normal), `rand(i)` (deterministic sin-hash), `gauss(i)` (`nq(rand(i))`).
  - *List (6):* `sum`, `avg`, `sd`, `median`, `at(xs, i)` (clamped), `len`.
- **21 Number Formats (`core/scene/text.py:37-71`):** `$`, `$2`, `$big`, `$bigs`, `$m`, `$ms`, `$b`, `$bs`, `%`, `%1`, `%2`, `n`, `n1`, `n2`, `x`, `x0`, `x1`, `x2`, `yr`, `s`, plus optional `+` sign prefix (`+$`, `+%`, `+n`, etc.).
- **Note on `core/finance/` gap:** `classroom/maths.py:31-62` registers three extra functions (`bond`, `cost_of_equity`, `cost_of_capital`) backed by `core/finance/` for the Tutor's `work_out` calculator tool, **NOT** in `core/scene/functions.py` or `web/src/lib/scene/functions.ts`. For WACC/CAPM breakdowns (e.g., pilot `4_13`), both formulas are 1-line algebraic expressions in the existing scene language (`rf + beta * erp` and `ke * (1 - d) + kd * (1 - tax) * d`), requiring **zero** new TS functions.

**Critical Runtime Bugs & Parity Divergences Uncovered (Empirically Verified via Python `3.12.3`):**

| Hazard | Location | Observed Behavior | Severity for Runtime Sub-Widgets |
| --- | --- | --- | --- |
| **Uncaught `ZeroDivisionError` in Python finance functions** | `core/scene/functions.py:17,22,29,39,157`; `core/scene/expr.py:238` | `pv(100,-1,1)`, `fv(100,-1,-1)`, `annuity(100,-1,5)`, `growing(100,0.05,-1,5)`, `npv(-1,[100,100])` **crash Python with `ZeroDivisionError`**, whereas JS `expr.ts:127` evaluates `Infinity` → `finite()` → `0`. | **P0** — breaks Python server eval & Py↔TS parity if a slider hits `-100%`. |
| **Uncaught `OverflowError` in `round` / `fv`** | `core/scene/functions.py:12,157` | `round(100, 400)` and `fv(100, 10, 500)` **crash Python with `OverflowError`**, whereas JS returns `0`. | **P0** — crash vector on extreme exponents/digits. |
| **Uncaught `TypeError`/`IndexError` on wrong arity** | `core/scene/expr.py:238`; `functions.py:147-148` | `pv(100)` raises `TypeError`; `min()` raises `IndexError`; `min([])` raises `ValueError` in Python while JS `Math.min()` returns `Infinity → 0`. | **P0** — LLM function-arity hallucination crashes backend & diverges in browser. |
| **`irr([])` / `irr([0])` returns `10.0` (1000%)** | `core/scene/functions.py:42-54`; `web/src/lib/scene/functions.ts:23-34` | `npv(lo, []) * npv(hi, []) == 0` (not `> 0`), so bisection marches `lo` to `10.0`. | **P1** — silently displays bogus `1,000%` IRR. |
| **Unbounded nested `each()` CPU DoS** | `core/scene/expr.py:224-229`; `expr.ts:118-123` | `MAX_EACH_ITEMS = 400` is per-call, not total. Nested `each(i,1,400, sum(each(j,1,400, i*j)))` executes 160K steps per render (×160 curve samples = 25.6M ops/frame). | **P0** — browser tab freeze. |
| **Unconstrained `fmt: str` crashes JS `toFixed()`** | `core/domain/scene*.py`; `web/src/lib/scene/text.ts:13,65` | `fmt` is plain `str`, not a `Literal` enum. `fmt="pct"` throws `FormulaError`; `fmt="$101"` passes Python (`101` decimals!) but throws JS `RangeError: toFixed() digits argument must be between 0 and 100`. | **P0** — client crash on valid-Pydantic JSON! |
| **No `ErrorBoundary` or `try/catch` in `SceneView`** | `web/src/components/scene/SceneView.tsx:48-124` | Uncaught `FormulaError` (e.g., unknown variable, `pick()` missing default, invalid format) or `TypeError` (`CurveView.dot.line` OOB) inside `useMemo` **unmounts the entire Lesson page**. | **P0** — violates `SPEC.md` Law 8 ("no dead ends"). |
| **Extreme axis range stalls `ticks()`** | `web/src/components/scene/kit.tsx:99-108` | If formula yields `±1e308`, `hi - lo` overflows to `Infinity`, producing `step = Infinity` / `NaN` tick loop. | **P1** — UI hang on degenerate scale. |

**Safe Runtime Expression Subset for Tutor Sub-Widgets:**
- **Allow operators:** `+`, `-`, `*`, `/`, `^`, `<`, `<=`, `>`, `>=`, `==`, `!=`, `and`, `or`, `not`, `%` literals, `[...]` lists.
- **Allow functions (19 safe):** `if`, `pick` (server-enforced mandatory default branch — even number of args), `abs`, `min`, `max`, `round` (clamp `digits` to `[0, 4]`), `floor`, `ceil`, `sqrt`, `clamp`, `pv`, `fv`, `annuity`, `growing`, `perp`, `npv`, `sum`, `avg`, `len`.
- **Ban from runtime sub-Widgets (12):** `each` (nested DoS; `timeline` already provides bounded 1D `i` iteration), `irr` (bisection edge bug + rarely needed in breakdown), `rand`, `gauss`, `npdf`, `ncdf`, `nq`, `call`, `put`, `sd`, `median`, `at`, `exp`, `ln` (unless explicitly enabled for a Class 2/3/5 breakdown; `exp`/`ln` only if strictly needed for compounding). *Note: if Class 2/3/5 breakdowns later need `exp`/`ln`, both are already bounded in `functions.py:153-154` (`min(x, 700)` and `x > 0`).*

### 1.5 Cognitive Density Caps & Visual/CSS Palette Complexity (`scene.css` & `views.css`)

**Cognitive & Visual Quality Gates Already Enforced (`SPEC.md` §3/§6/§13.1, `core/lesson_checks/picture.py`, `web/pictures/in-page/*.mjs`):**
- Max 2 controls (`SPEC.md` Law 4; **1 control** is optimal for breakdown sub-**Widgets**); max 3 numbers in prose paragraphs (`SPEC.md` Law 5).
- Takeaway `say` capped at **24 words** (aim `<= 20`, `picture.py:18,93`); task `<= 16 words` (`picture.py:17`, omitted in `bare` breakdowns).
- Automated Playwright pixel/geometry audit (`web/pictures/in-page/`): minimum rendered font size **`10.4 px`** (`words.mjs:5`); zero card overflow/clipping (`words.mjs:13-22`); zero overlapping text boxes (`words.mjs:40-49`); zero lines crossing text (`drawing.mjs:4-17`); zero pills covering dots/lines/bar corners (`drawing.mjs:19-39`); **WCAG 2 AA contrast `>= 4.5:1`** normal text / `>= 3.0:1` large text verified against rendered screenshots (`colors.mjs:6-17`).
- Non-color redundancy: multiple lines/hills auto-assign distinct dash patterns (`charts.tsx:19-31`, `spread.tsx:15`).

**CSS & Visual Palette Complexity (`web/src/components/scene/scene.css`, `views/views.css`, `player.css`):**
- **6 saturated semantic tones** in light & dark (`scene.css:3-5,33-35`): `blue` (`#2e69ff`/`#6ea2ff`), `green` (`#0b8259`/`#3ecf8e`), `red` (`#d03840`/`#ff7b83`), `amber` (`#db8500`/`#ffc25c`), `violet` (`#7050f3`/`#b39dff`), `slate` (`#697180`/`#8d95a3`) — each with 3 CSS variables (`--t`, `--ti` ink, `--on` contrast text, `scene.css:43-48`).
- **Liquid Glass chrome overhead:** `.scene` applies `backdrop-filter: blur(22px) saturate(1.75) brightness(1.01)` (`scene.css:16-17`), a mask-composited gradient rim via `::before` (`scene.css:20-28`), glossy bar gradients (`linear-gradient(180deg, color-mix(...))` + dual inset shadows, `views.css:15`), and **5 full accessibility fallback blocks** (`@supports not`, `prefers-reduced-transparency`, `prefers-contrast: more`, `prefers-reduced-motion`, `forced-colors: active`; `scene.css:139-178`, `views.css:128-164`).
- **Visual friction notes for #119 ("calmer realistic Widget aesthetics"):**
  1. `.sc-block` glossy top-to-bottom gradients + neon-leaning light-mode primaries (`#2e69ff`, `#7050f3`, `#db8500`) create high chromatic contrast; muting/desaturating `--sc-*` tokens in `scene.css` propagates cleanly to all 16 views *as long as* WCAG AA (`4.5:1` for `--sc-ink-*` on `--sc-bg` and `--sc-on-*` on `--sc-*`) stays passing in `web/pictures/in-page/colors.mjs`.
  2. `.sc-paper` (`views.css:91-99`) hardcodes warm cream `#fffefa → #f6f3ea`, dark `#1c211a` text, and a jagged torn-paper `clip-path` polygon even in dark mode — a calm v4 `receipt` surface should adapt to dark mode tokens cleanly.
  3. **Existing dual-context styling already built:** Inside `[data-testid="visual-pane"]`, `player.css:257-284` (desktop) and `scene.css:131-137` (mobile) strip `.scene`'s outer glass border/blur/shadow so `VisualPane` is the single glass frame. Inside the **Tutor** thread, `.pl-guest .scene` (`player.css:52-59`) sets `height: auto` and canvas height `var(--phone-h, 236px)`, and `SceneView.tsx:44` already defines `bare?: boolean` to hide the `Try it:` task row.

---

## 2. LithosAI Strict-Schema & Streaming Audit (`strict=True`)

### 2.1 Installed Versions & Production Inference Stack

Verified directly in `.venv` (`pyproject.toml`, `agent/routing.py`, `agent/adapters/provider_factory.py`, `agent/adapters/pydantic_ai_adapter.py`, `agent/adapters/event_stream.py`):

- **Runtime versions:** Python `3.12.3`, `pydantic==2.14.4`, `pydantic-ai-slim==2.80.0`.
- **Call sites (`agent/routing.py:114-121`, `docs/adr/0002` Amendments):**
  - `tutor`: `deepseek-ai/DeepSeek-V4.1-Flash-ultra`, `reasoning_effort="none"`, `max_tokens=1600`, `timeout_s=25.0`, server deadline `40.0s` (`classroom/stream.py:35`), fallback chain `Flash-ultra → Flash-fast → Flash → optional FALLBACK_MODEL` (`provider_factory.py:149-174`).
  - `tutor_deep`: `moonshotai/Kimi-K3.1-Pro-ultra`, `reasoning_effort="high"`, `max_tokens=8192`, `timeout_s=60.0`, server deadline `90.0s`, fallback chain `Kimi-Pro-ultra → Flash-ultra → Flash-fast → Flash → optional FALLBACK_MODEL` (`provider_factory.py:157-162`).
  - `UsageLimits(request_limit=4)` enforced on both (`pydantic_ai_adapter.py:49, 68-69`).
- **LithosAI profile (`agent/adapters/provider_factory.py:45-58`):** Uses `OpenAICompatibleProvider("lithosai", ...)` + `OpenAIChatModel` with `OpenAIModelProfile`:
  - `openai_chat_streaming_repeats_usage_totals=True` (prevents 103× input / 44× output inflation on cumulative SSE usage chunks; verified by `tests/test_inference_stack.py:249-313`).
  - `openai_chat_thinking_field="reasoning_content"`, `openai_chat_send_back_thinking_parts="field"`, `supports_json_schema_output=True`, `supports_forced_tool_choice=True`, `openai_supports_reasoning_effort_none=True`, `openai_chat_supports_max_reasoning_effort=True`.
  - **`json_schema_transformer=OpenAIJsonSchemaTransformer`** (NOT the private `_OpenAIJsonSchemaTransformer` subclass).
- **Wire transmission (`pydantic_ai/models/openai/_chat_model.py:588-592, 1439-1448`):** For `NativeOutput(Model, strict=True)`, `OpenAIChatModel` sends:
  ```json
  "response_format": {
    "type": "json_schema",
    "json_schema": { "name": "...", "schema": "<transformed>", "strict": true }
  }
  ```
  simultaneously alongside `tools` (`look_up`, `work_out`, each `@tool(strict=True)`, `classroom/tutor.py:27,36`).

### 2.2 Exact `strict=True` JSON Schema Rules (`pydantic_ai==2.80.0` Primary Source)

Verified line-by-line in `.venv/lib/python3.12/site-packages/pydantic_ai/profiles/openai.py:955-1255` and empirically tested via Python:

| Schema Feature | `OpenAIJsonSchemaTransformer(strict=True)` Behavior | Impact on Sub-Widget Schema Design |
| --- | --- | --- |
| **`additionalProperties` & `required`** | `_transform_object` (`openai.py:1156-1166`) forces `"additionalProperties": false` and `"required": list(properties.keys())` on **every** object. | Optional fields MUST be `T \| None`; **every** key must be emitted by the LLM on every output (no omitted keys!). Minimizing optional fields directly cuts output tokens & error rate. |
| **Default values (`default`)** | `transform` (`openai.py:1084-1089`) strips `"default"` completely. | Model receives zero schema defaults — defaults like `tone="blue"` or `fmt="$"` still force the model to generate them explicitly. |
| **`dict[str, Any]` / `Record`** | `_transform_object` (`openai.py:1158-1166`) sets `"properties": {}`, `"required": []`, `"additionalProperties": false` while keeping `is_strict_compatible = True`! | **Silent footgun:** never use `dict[str, ...]` anywhere in a `strict=True` output or tool schema — it silently forces `{}`. Use typed lists of `{id, formula}` objects (as `Scene.values` already does). |
| **Discriminated unions (`anyOf`/`oneOf`)** | `transform` (`openai.py:1081, 1096-1099`) **strips `"discriminator"`**, converts `oneOf` → `anyOf`, and wraps `$ref` with sibling metadata into `anyOf: [{"$ref": ...}]` (`openai.py:1119-1122`). Root `anyOf` is forbidden (`openai.py:1058`). | `Annotated[ViewA \| ViewB, Field(discriminator="kind")]` works cleanly inside a root object via `anyOf` + `"kind": {"const": "..."}` + `"additionalProperties": false`. Pydantic still runs fast discriminated validation server-side. |
| **String/object length constraints** | `_STRICT_INCOMPATIBLE_KEYS` (`openai.py:955-968, 1126-1154`): `minLength`, `maxLength`, `patternProperties`, `minProperties`, `maxProperties`, `contains`, `uniqueItems` are **stripped and appended to `description`** (because `lithos_model_profile()` uses `OpenAIJsonSchemaTransformer` with `_strict_supports_length_constraints = False`, line 1047). | **Length caps (`Label`, `Template`, `Formula`) are NOT grammar-enforced on LithosAI!** Server-side validation/repair MUST enforce all char/word limits. |
| **Surviving constraint keywords** | Empirically verified on transformed `Scene`: **`pattern`**, **`minimum`**, **`maximum`**, **`exclusiveMinimum`**, **`minItems`**, **`maxItems`**, **`const`**, **`enum`**, **`anyOf`**, **`$defs`/`$ref`** all **survive** into the wire schema (only regex lookarounds `(?=`, `(?!`, `(?<=`, `(?<!` are stripped, `openai.py:983, 1151-1153`). | `TutorAnswer` already uses `pattern` (`session_id`) and `enum` (`step`) in production on LithosAI. However, `minItems`/`maxItems`/`exclusiveMinimum`/`const` have **not yet been live-tested on LithosAI** — `#119` must run a live LithosAI smoke test verifying both `DeepSeek-V4.1-Flash-ultra` and `Kimi-K3.1-Pro-ultra` compile `const` + `anyOf` + `pattern` + `minItems`/`maxItems` cleanly (or strip `minItems`/`maxItems`/`exclusiveMinimum` from the wire schema and enforce them in Pydantic/repair if LithosAI's grammar backend rejects them). |
| **Recursive types** | Supported via `$defs` + root `"$ref": "#"` (`openai.py:1068-1075, 1111-1112`). | Unnecessary for breakdowns (`Scene` is non-recursive, max depth 4–5). Keep sub-**Widgets** strictly acyclic. |
| **Untyped `list` / tuples (`prefixItems`)** | Untyped `list` raises `UserError` (`openai.py:1185-1194`); tuples with `prefixItems` fail `_OpenAIGuardedJsonSchemaTransformer` (`openai.py:1244`). | Always use concrete `list[Model]` / `list[str]`. |
| **Nesting depth & property count ceilings** | OpenAI's legacy documented caps are **5 object nesting levels / 100 total properties / 15,000 enum+name chars**; OpenAI's expanded caps encoded in `pydantic_ai` (`openai.py:996-997`) are **10 levels / 5,000 properties** (counted per schema/def without following `$ref`s, `_json_schema.py:739-753`). | Staying under the **conservative legacy ceiling (`<= 5` ref-followed depth, `<= 100` unique properties, `<= 15,000` string chars)** guarantees compatibility across OpenAI, LithosAI (vLLM/SGLang/XGrammar), MoonshotAI, and any cross-provider `FALLBACK_MODEL`. |

### 2.3 Empirical Schema Footprint Measurements (`pydantic_ai==2.80.0` + `o200k_base`)

Measured directly from `OpenAIJsonSchemaTransformer(cls.model_json_schema(), strict=True).walk()` (compact JSON):

| Schema Candidate | Wire Bytes | Est. Tokens (`o200k_base`) | `$defs` | Unique Props | Ref-Followed Obj Depth | Fits Legacy `<=100` Props & `<=5` Depth? |
| --- | ---: | ---: | ---: | ---: | ---: | :---: |
| `TutorAnswer` (current baseline, `classroom/models.py:45-59`) | 1,798 B | 441 | 2 | 9 | 2 | Yes |
| `LeanBreakdown5` (`bars`, `bridge`, `towers`, `receipt`, `cards`) | 5,379 B | 1,565 | 17 | 65 | 4 | **Yes** |
| **`LeanBreakdown6` (+ `timeline`)** | **5,888 B** | **1,716** | **18** | **72** | **4** | **Yes** |
| `LeanBreakdown7` (+ `gauge`) | 6,610 B | 1,931 | 20 | 83 | 4 | **Yes** |
| `TutorAnswer + Sub5Reuse` (reusing full `BarsView`..`CardsView`) | 10,598 B | 2,806 | 22 | 86 | 5 | Yes (borderline) |
| `TutorAnswer + Sub6Reuse` (+ `TimelineView`) | 11,503 B | 3,047 | 23 | 95 | 5 | Yes (borderline) |
| `TutorAnswer + Sub7Reuse` (+ `GaugeView`) | 12,958 B | 3,437 | 26 | 109 | 5 | **No (>100 props)** |
| Full `Scene` (all 16 views, standalone) | 23,868 B | 6,483 | 49 | 213 | 4 | **No (2.1× cap)** |
| `TutorAnswer + Full Scene` (all 16 views) | 25,614 B | 6,921 | 52 | 223 | 5 | **No (2.2× cap)** |

*Key insight:* Stripping non-essential view sub-features (`RefLine`, `BarGroup`, `Bar.note`, `SliderControl.stops`, `CompareCard.icon`, `ReceiptLine.term`, `GaugeMark`) and typing `fmt` as a strict `Literal[...]` enum cuts schema size by **45–50%** (`5,888 B` vs `9,749 B` for 6 views) AND removes optional `null` fields the LLM would otherwise waste output tokens generating.

### 2.4 Streaming Text + Structured Payload + Tool Calls Interaction

Examined in `agent/adapters/event_stream.py:55-104`, `classroom/deps.py:22-58`, `classroom/stream.py:222-278`, `classroom/tutor.py:14-58`, and `docs/adr/0002`:

1. **How current progressive streaming works:**
   - `classroom_tutor` uses `NativeOutput(TutorAnswer, strict=True)` with `retries=1` (`classroom/tutor.py:14-20`).
   - `stream_agent_events()` (`event_stream.py:67-104`) consumes `agent.run_stream_events()`. Tool calls emit `FunctionToolCallEvent` → `status` SSE frame (`"Working out the numbers…"`). As `TextPartDelta` chunks of the JSON arrive, `ClassroomDeps.read_partial()` (`deps.py:49-53`) parses incomplete JSON via `pydantic_core.from_json(raw_json, allow_partial="trailing-strings")` (`deps.py:25`) and streams only settled, repaired `say` paragraphs (`delta` frames).
   - **Field ordering matters:** `TutorAnswer` puts `moves` *before* `say` (`classroom/models.py:45-59`, `deps.py:31`) so `keep_honest()` knows whether the **Widget** moved before streaming `"I've set it to…"` text.
   - **Current SSE contract (5 frames, `classroom/models.py:160-193`):** `ack`, `status`, `delta`, `final`, `error` (`web/src/components/player/useAsking.ts:104-118`). Note `event_stream.py:82-85` can still emit `reset` on `ModelResponseRejectedEvent`, though `classroom/stream.py:269-275` currently drops `kind="reset"` into `status` (because `repair_answer()` repairs rather than raising `ModelRetry`, except on empty `say`, `tutor.py:56`).
2. **Three candidate synthesis architectures (trade-offs for #116):**

| Architecture | Wire Mechanism | Streaming UX & TTFT Impact | Validation / Honesty Coupling | Prefix Cache & Token Impact |
| --- | --- | --- | --- | --- |
| **A: Always-on field in `TutorAnswer`** | Add `breakdown: LeanBreakdown \| None` at the *end* of `TutorAnswer` (`NativeOutput(..., strict=True)`). | `say` streams at normal TTFT (`say` precedes `breakdown`); breakdown arrives on `final` (~+0.9s tail). | **Weak:** Tutor writes `say` *before* server validates `breakdown`. If `breakdown` is invalid and dropped, `say` may refer to a breakdown that never appeared (requires prose scrubbing). | **Bad:** Adds +1,700–3,000 schema tokens to **100% of routine turns** (even when `breakdown: null`), bloating context & grammar compilation cost. |
| **B: Routed breakdown `NativeOutput` (Recommended for Flash or Kimi)** | Keep routine `classroom_tutor` (`TutorAnswer`, 441 schema tok) untouched. Use a sibling `breakdown_tutor` agent with `NativeOutput(BreakdownTutorAnswer, strict=True)` **only** when triggered (explicit `"Break this down"` button `AskKind="breakdown"` or auto-escalation on `lost_twice`). | **0 ms impact on 85–95% of routine turns.** On breakdown turns: if `say` is placed before `breakdown`, prose streams immediately and breakdown lands on `final` (or early `breakdown` SSE frame once parsed); if `breakdown` is placed first, TTFT delays by ~0.9s (Flash) / ~2–3s (Kimi) while ~280 JSON tokens emit, allowing early `event: visual`/`breakdown` before prose. | **Medium–Strong:** Single round-trip; `repair_breakdown()` runs in output validator (with `retries=1` only if breakdown is completely broken, triggering `reset` or deterministic drop + prose scrub). | **Good:** Routine turns keep 94% cache hit (`>= 85%` gate intact). Breakdown turns share their own static prefix cache. |
| **C: Strict Tool `propose_breakdown(...)` on `tutor_deep`** | Register `@tool(strict=True)` `propose_breakdown(scene: LeanBreakdown)` on `tutor_deep` (or breakdown agent). Server validates, evaluates formulas, returns computed numbers + takeaway to model; emits `event: breakdown` immediately on tool return; model then streams short `say` citing server-computed values. | **Hits ADR-0002's LithosAI buffering bottleneck:** `delta.tool_calls` on DeepSeek-V4.1-Flash buffers 1 giant chunk for **2.3–6s** (`docs/adr/0002:10`), plus a 2nd LLM round-trip before `say` starts. Acceptable on `tutor_deep` (`10s` TTFT gate, `"Building a breakdown…"` status), **too slow for routine `tutor`**. | **Strongest:** Server computes and proves every number & takeaway *before* the Tutor writes a single word of `say`; tool validation errors loop back naturally without discarding streamed prose (zero `event: reset`!). | **Moderate:** Extra round-trip re-reads cached prefix (+~1K–2K cached input tokens, low cost on Flash, noticeable on Kimi if tool triggers extra high-reasoning pass). |

*Note on `pydantic_ai` constraint:* `pydantic_ai/agent/__init__.py:4615-4617` raises `UserError` if you override `output_type` per-run on an `Agent` that has `@output_validator` decorators. Therefore Architecture B MUST define a separate sibling `Agent` instance (e.g., `breakdown_tutor` in `classroom/breakdown_tutor.py`), reusing the same `ClassroomDeps` and `ModelPort`.

---

## 3. Server-Side Validation, Repair & Zero-LLM-Arithmetic Invariants (for #116)

Because `tests/test_boundaries.py:88-98` forbids runtime packages (`classroom/`, `api/`) from importing `core/lesson_checks/` (which reads build-time repo files), runtime sub-**Widget** verification MUST live in a dedicated runtime module (e.g., `core/scene/validate.py` + `classroom/breakdown_repair.py`) enforcing **7 defense-in-depth layers**:

### Layer 1: Hardened Formula Evaluator (`core/scene/expr.py` & `functions.py`)
1. Wrap `fn(*args)` in `core/scene/expr.py:238` to catch `(ZeroDivisionError, OverflowError)` and return `0.0` (matching TS `finite()`), while converting `(TypeError, ValueError, IndexError)` into `FormulaError` so bad arity/types fail cleanly during server validation rather than crashing with uncaught exceptions.
2. Fix `irr([])`/`irr([0])` in both `core/scene/functions.py:42-54` and `web/src/lib/scene/functions.ts:23-34` to return `0.0` when `not flows` or all flows are `0`.
3. Guard `round_half_up` `digits` to `clamp(int(digits), -6, 6)` so `10**digits` can never overflow in Python or trigger `RangeError` in JS `toFixed()`.
4. Add an AST complexity validator (`max_nodes <= 40`, `max_depth <= 6`, `max_chars <= 200`) and function allowlist check (rejecting `each`, `rand`, `gauss`, `call`, `put`, etc. for breakdowns) before evaluation.

### Layer 2: Strict Schema & Structural Integrity (`core/domain/scene_breakdown.py`)
- Constrain `fmt` to an explicit `Literal["$", "$2", "$big", "$m", "$b", "+$", "%", "%1", "+%", "n", "n1", "x", "yr"]` (eliminates invalid format crashes at grammar time!).
- Enforce hard density caps stricter than authored lessons so sub-**Widgets** fit cleanly in both split-pane and phone views without overlapping:
  - `title <= 48 chars`; `controls <= 1` (`slider` with `min < max`, `step > 0`, `(max-min)/step <= 50`; `switch`; or `pick` with `2..4` options); `values <= 6`; `say: 1..3` rules (last rule `when=None`, each rendered caption `<= 24 words`); no `task`.
  - View item caps: `bars.items <= 5`, `bridge.moves <= 4`, `towers.towers <= 2` (`parts <= 4`), `receipt.lines <= 6`, `cards.cards <= 3` (`lines <= 2`), `timeline` (`1 <= count <= 12`, `rate` absent or `> -0.5`), `gauge` (if included: `zones 2..4`, `lo < hi`).
- Validate every cross-reference (`TowersView.balance => len == 2`; unique `controls + values` IDs; `pick()` always has an even number of args so it has a fallback default).

### Layer 3: Exhaustive Runtime Control-Stop Sweep (Zero NaN / Inf / Overflow / Crash)
- Evaluate all `values`, every view `Formula`, and every `Template` (`{expr|fmt}`) across **all legal stops** of the 0–1 control (capped at `<= 50` stops; takes `< 1 ms` in Python) using the exact same `clean_controls()` + `scene_scope()` + `fill_template()` path as `core/scene/state.py`.
- Reject (or repair) if **any** stop produces:
  - `FormulaError`, `ValueError`, `TypeError`, `ArithmeticError`, or non-numeric result where a number is required;
  - Non-finite value or extreme magnitude `abs(v) > 1e14` (prevents `ticks()` overflow and `$1e300` layout blowup);
  - Rendered text containing `nan`/`inf`, or any template `{...}` left unclosed, or any label `> 36 chars` / `say` `> 24 words`;
  - For `timeline`: `count < 1` or `count > 12` at any stop, or `rate <= -0.5`.

### Layer 4: Zero-LLM-Arithmetic Enforcement (Anti-Cheating Invariants)
How an LLM could smuggle self-calculated numbers into a `Scene`, and the exact mechanical check blocking each vector:
1. **Hardcoded number in `say` or `cards.big` instead of `{formula|fmt}`:** Check that every numeric literal rendered in `say` (outside `{...}`) or `cards.big` either appears verbatim in `<page>` / `<lecture_passages>` / `work_out` results OR comes from a `{...}` template expression. Better yet, instruct & verify that at least one `{...}` placeholder exists in `say` whenever a control exists.
2. **Constant/dead control (LLM pre-baked answers instead of wiring formulas to the control):** When `len(controls) == 1`, verify that moving the control across its stops actually changes **at least one** evaluated view number AND changes the rendered `say` caption (or at least one displayed figure). If all outputs are constant across stops, reject/strip the dead control (or reject the breakdown).
3. **Receipt arithmetic mismatch (`SPEC.md:232`):** For `receipt` views, verify that any `role="total"` line's formula either references prior value IDs via `+`/`-` or equals `sum(plus) - sum(minus)` within `0.5` of the rounding unit at every stop! (Note `bridge` and `towers` auto-sum in the renderer, so they are inherently reconciliation-safe.)
4. **Prose vs breakdown consistency:** When using Architecture B, if server validation drops a broken `breakdown` (fallback to prose-only), pass `say` through a `classroom/claims.py`-style filter stripping sentences claiming `"I've built a breakdown below"` / `"look at the chart I made"`.

### Layer 5: Deterministic Repair vs Retry vs Graceful Fallback
- **Deterministic repair first (no extra LLM latency):** Strip unknown/unneeded fields, clamp `slider.start` into `[min, max]`, snap `step` if `(max-min)/step > 50`, ensure last `say` rule has `when=None`, strip banned words/emoji via `classroom/wording.py:tidy()`, drop `note`/`term` if too long.
- **At most 1 `ModelRetry` (optional, Architecture B/C):** If formulas fail syntax/unknown-name checks, return exact error (`"Unknown name 'debt_pct'; defined controls/values are ['debt_share']"`). Bounded by existing `retries=1` and `UsageLimits(request_limit=4)`.
- **Never fail the Learner's turn (`SPEC.md` Law 8):** If the sub-**Widget** still fails validation after repair/retry, set `breakdown = None`, scrub references in `say`, log structured telemetry (`breakdown_rejected_reason`), and deliver the valid prose reply.

### Layer 6: Client-Side Defense-in-Depth (`web/src/components/scene/`)
- Wrap `<SceneView />` (specifically inside breakdown surfaces, and ideally globally) in a tiny React `ErrorBoundary` (~20 LOC) that silently collapses a broken breakdown card without affecting the **Lesson** **Widget** or conversation thread.

### Layer 7: Persistence & Idempotency
- Storing the validated `breakdown: BreakdownScene | None` inside `TutorAnswer` (`classroom/models.py:45-59`) serializes cleanly into the existing `classroom_turns.answer` JSON column (`classroom/asking.py:113-116`) with **zero DB schema migration** and automatic replay via `replay_turn()` (`classroom/stream.py:72-75`). (If `#118` adds explicit Learner-initiated **Saved Widgets**, saving a breakdown copies that immutable validated JSON snapshot into the new additive table.)

---

## 4. Token, Cost, Latency & Operational Gate Impact

Grounded in `docs/adr/0002`, `eval/tutor_exam/prices.json`, `agent/routing.py:114-121`, `api/dev_telemetry.py:13-19`, and empirical `o200k_base` token counts:

### 4.1 Baseline Costs & Budgets

| Metric | `tutor` (`DeepSeek-V4.1-Flash-ultra`) | `tutor_deep` (`Kimi-K3.1-Pro-ultra`) | Source |
| --- | --- | --- | --- |
| Pricing (Input / Cached / Output per 1M tok) | `$0.35` / `$0.07` / `$1.40` | `$6.00` / `$0.30` / `$30.00` | `eval/tutor_exam/prices.json:6-27` |
| Reasoning effort / `max_tokens` / timeout | `none` / `1,600` / `25s` (deadline `40s`) | `high` / `8,192` / `60s` (deadline `90s`) | `agent/routing.py:115-119`, `classroom/stream.py:35` |
| Measured baseline TTFT / total / speed | `0.81s` TTFT / `0.90s` total / `312 tok/s` | `5–10s` TTFT (high reasoning) | `docs/adr/0002:9,20`, `SPEC.md:309` |
| Operational `/dev/traces` gates | p50 TTFT `<= 1.2s`, p90 TTFT `<= 2.2s`, p90 total `<= 4.5s` | p90 TTFT `<= 10.0s`, p90 total `<= 20.0s` | `api/dev_telemetry.py:13-18` |
| Turn-2+ prefix cache gate | `>= 85%` (measured `94%`) | `>= 85%` | `api/dev_telemetry.py:19`, `docs/adr/0002:9` |
| Baseline cost per turn | `~$0.00044–$0.0005` | `~$0.06–$0.15` | `docs/adr/0002:9`, `SPEC.md:310` |

### 4.2 Projected Delta for a `LeanBreakdown6` Sub-Widget Turn

- **Prompt & schema input delta:** `tutor_v4.md` is currently `1,930` tokens; `TutorAnswer` schema is `441` tokens. Adding `LeanBreakdown6` schema (`+1,716` tokens) + concise breakdown authoring rules (`~350` prompt tokens) adds **`~2,066` static prefix tokens** (cacheable across breakdown turns).
- **Output token delta:** A realistic WACC `towers` sub-**Widget** (1 slider, 5 values, 2 parts, 2 `say` rules) measures **867 chars = `277` output tokens** (typical range: **220–380 tokens**). Combined with 70–130 word prose (~110–190 tokens), total output is **~330–570 tokens** — comfortably within `tutor`'s `max_tokens=1600` (and well under `tutor_deep`'s `8192`).
- **Latency delta (Architecture B — single-pass `NativeOutput`):**
  - **`tutor` (Flash-ultra, `312 tok/s`):** `+277–380` output tokens adds **`+0.9–1.2s`** total generation time (`~1.8–2.1s` total vs `4.5s` p90 gate). If `say` precedes `breakdown` in JSON, TTFT stays near **`~0.9–1.1s`** (within `1.2s` p50 / `2.2s` p90 gate). *Caveat:* first-time grammar compilation on LithosAI for a 72-prop schema may add one-time/cold overhead — must be benchmarked live in `#119`.
  - **`tutor_deep` (Kimi-Pro-ultra, `reasoning_effort="high"`):** Reasoning dominates TTFT (`5–10s`); adding `~300` JSON tokens adds **`~2–4s`** tail generation (`~12–16s` total, within `20s` p90 gate).
- **Latency delta (Architecture C — tool call + prose round-trip):**
  - On Flash-ultra: `2.3–6.0s` buffered `delta.tool_calls` (`docs/adr/0002:10`) + `~1.0s` second-pass prose = **`3.5–7.0s` TTFT** (blows `tutor`'s `2.2s` p90 TTFT gate; fits only `tutor_deep`'s `10s` TTFT gate).
- **Cost delta per breakdown turn:**
  - **On `tutor` (Flash-ultra):**
    - Uncached schema/prompt (+2,066 in): `+$0.00072` (cached: `+$0.00014`)
    - Sub-**Widget** output (+320 out): `+$0.00045`
    - **Total breakdown turn on Flash:** **`~$0.0011–$0.0017`** (~2.5× routine turn, still 40–100× cheaper than Kimi!).
  - **On `tutor_deep` (Kimi-Pro-ultra):**
    - Uncached schema/prompt (+2,066 in): `+$0.0124` (cached: `+$0.00062`)
    - Sub-**Widget** output (+320 visible out + ~300–600 extra reasoning tokens): `+$0.019–$0.028`
    - **Total breakdown turn on Kimi:** **`~$0.08–$0.18`** (already rate-capped at `CAREFUL_A_DAY = 30` in `classroom/limits.py:13`).
- **Course-wide cost implication:** If Learners trigger ~1 breakdown every 3 Lessons (~55 breakdowns across 163 Lessons), running explicit `"Break this down"` turns on **Flash (`tutor`)** adds **`~$0.08` per Learner**, whereas routing every breakdown to **Kimi (`tutor_deep`)** adds **`~$5–$10` per Learner** (doubling the `$4–$9` full-course budget in `SPEC.md:505-516`!).

---

## 5. SSE Wire Contract, Boundary & `<= 300` LOC Architecture Constraints

### 5.1 Current vs Proposed SSE Wire Contract

- **Current 5-frame SSE contract** (`classroom/models.py:160-193`, `classroom/stream.py`, `web/src/components/player/useAsking.ts:104-118`, exported to `web/src/generated/classroom.ts` via `scripts/generate_ts_types.py:194-200`):
  `ack` → `status` → `delta` (`{say: string[]}`) → `final` (`{turn: ClassroomTurn}`) or `error`.
- **Carrying a sub-Widget without breaking streaming:**
  - *Minimal-change path (Architecture B, `say` first):* Keep the exact 5 SSE frames! Stream `say` via `delta`, emit optional `status` (`"Building your breakdown…"` once `say` completes while `breakdown` JSON finishes streaming), and deliver the validated `breakdown: BreakdownScene | None` inside `FinalFrame.turn.answer.breakdown`. Zero changes to `useAsking.ts` event dispatch; instant replay from `classroom_turns`.
  - *Early-visual path (Architecture C, or Architecture B with `breakdown` first):* Re-add a 6th SSE frame `event: breakdown` (`BreakdownFrame(scene: BreakdownScene)`) emitted as soon as the server validates the sub-**Widget** (before `say` finishes), while still including `breakdown` on `FinalFrame.turn.answer` for persistence/replay. Note `agent/ports.py:57` (`StreamEventKind`) and `scripts/generate_ts_types.py:194` (`CLASSROOM_FRAMES`) are trivial to extend.

### 5.2 Boundary & `<= 300` LOC Compliance (`tests/test_boundaries.py`)

Verified exact line counts & AST rules:

| Existing File | Current LOC / 300 Limit | Headroom | AST Boundary Rule (`tests/test_boundaries.py`) |
| --- | :---: | :---: | --- |
| `classroom/service.py` | **297 / 300** | **3 lines** | Orchestration only; extract breakdown helpers out. |
| `agent/adapters/pydantic_ai_adapter.py` | **296 / 300** | **4 lines** | Sole Pydantic AI execution boundary. |
| `agent/adapters/provider_factory.py` | **287 / 300** | **13 lines** | Sole provider SDK factory. |
| `classroom/context.py` | **278 / 300** | **22 lines** | Zero DB/web imports (`test_boundaries.py:255-268`). |
| `classroom/stream.py` | **278 / 300** | **22 lines** | Streams SSE frames. |
| `core/domain/scene.py` | **277 / 300** | **23 lines** | Stdlib + `pydantic` ONLY (`test_boundaries.py:44-57`). |
| `core/domain/scene_cards.py` | 228 / 300 | 72 lines | Stdlib + `pydantic` ONLY. |
| `classroom/models.py` | 193 / 300 | 107 lines | Zero DB/web imports; exported to TS by `generate_ts_types.py`. |
| `classroom/repair.py` | 67 / 300 | 233 lines | Zero DB/web imports. |
| `classroom/tutor.py` | 58 / 300 | 242 lines | Zero DB/web imports. |
| `classroom/deps.py` | 58 / 300 | 242 lines | Zero DB/web imports; **must NOT import `pydantic_ai`**. |

**Clean Modular Plan (respecting every AST rule and `<= 300` LOC ceiling):**
- `core/domain/scene_breakdown.py` (new, ~130 LOC): Lean strict-schema Pydantic models (`BreakdownScene`, `BreakdownView`, `BreakdownControl`, `BreakdownFmt` Literal) + `to_scene()` converter returning a standard `Scene` so `SceneView.tsx` renders it unchanged!
- `core/scene/validate.py` (new, ~130 LOC): Runtime AST complexity/allowlist check + bounded stop-sweep evaluator (stdlib + `core.domain` + `core.scene` only; zero `core.lesson_checks` imports!).
- `classroom/breakdown_repair.py` (new, ~120 LOC): Deterministic repair, anti-LLM-arithmetic checks (control sensitivity + receipt sum + grounded numbers), and fallback prose scrubber.
- `classroom/breakdown_tutor.py` (new, ~60 LOC): Sibling `Agent` (`NativeOutput(BreakdownTutorAnswer, strict=True)` or tool-based variant) keeping `classroom/tutor.py` untouched.
- `classroom/prompts/breakdown_v1.md` (new): Compact breakdown synthesis rules appended ONLY to `breakdown_tutor`'s cached system prefix.
- `web/src/components/scene/SceneErrorBoundary.tsx` (new, ~25 LOC): Client safety net around runtime-synthesized `<SceneView bare />`.

---

## 6. Sharpest Decision Trade-Offs for Grilling Ticket #116

1. **View Set Size (6 vs 7 views, lean vs reused types):**
   - *Lean 6 views* (`bars`, `bridge`, `towers`, `receipt`, `cards`, `timeline`) = **72 unique props / 1,716 schema tokens** — covers Accounting statements/bridges/receipts, Corporate Finance WACC/capital stacks, TVM timelines, and scenario comparisons while staying safely under legacy 100-prop limits.
   - *Add `gauge` as #7?* Costs only `+11` props / `+215` tokens (`83 props / 1,931 tokens`), adding ratio/threshold zones (e.g., interest coverage, debt ratio). Adding `curve`/`scatter`/`flow` crosses 100 props and introduces severe axis/layout failure modes.
2. **Synthesis Protocol (Architecture B single-pass `NativeOutput` vs Architecture C `propose_breakdown` tool):**
   - *Architecture B (dedicated `breakdown_tutor` `NativeOutput`)* wins on **latency** (`~1.0s` TTFT on Flash, single round-trip, zero `delta.tool_calls` buffering) and **cost** (`~$0.0014`/turn on Flash), at the expense of requiring prose scrubbing if the trailing `breakdown` fails server validation.
   - *Architecture C (strict tool on `tutor_deep`)* wins on **math-to-prose truthfulness** (server evaluates the sub-**Widget** before the Tutor writes `say`) and **early visual frame delivery**, at the expense of **2.3–6s tool buffering + 2nd round-trip** and Kimi cost (`$0.08–$0.18`/turn).
3. **Model Routing (`tutor` Flash vs `tutor_deep` Kimi for breakdowns):**
   - *Explicit `"Break this down"` on Flash (`tutor`) + automatic `lost_twice` breakdown on Kimi (`tutor_deep`)* keeps course cost near baseline (`+$0.08`/Learner) and gives 2s responsiveness on first breakdown, reserving Kimi's 10s deep reasoning for Learners who are genuinely stuck twice.
   - *All breakdowns on Kimi (`tutor_deep`)* gives higher first-attempt formula-authoring accuracy (needs live comparison in `#119`!) at ~60–100× higher per-breakdown cost and 5–10s wait.
4. **Placement UX (Left `VisualPane` layered stack vs Inline in `Thread`):**
   - *Left `VisualPane` layered stack* (tab/pill toggle `"Lesson Widget | Breakdown"` with 1-tap return) preserves `SPEC.md` Law 9 ("no more than one thing to look at"), gives the breakdown full desktop canvas width (`max-w-[720px]`), and avoids cramped inline scroll in the right thread; on phones (`< 900px`), either swaps in-place inside `.pl-picture` with a jump link or renders inline via existing `.pl-guest` (`player.css:52-59`).
   - *Inline in `Thread`* matches existing `GuestPicture` (`Thread.tsx:22-37`), keeps chronological history inside the conversation, and works identically on desktop and mobile — but puts two live **Widgets** on screen simultaneously on desktop (tension with `SPEC.md` Law 9) and constrains width to `<= 556px` (forcing horizontal `bars`/`bridge` layouts earlier).
5. **Mandatory Live Prototype Risk Gate for `#119`:**
   - Before locking the final v4 schema in `#120`, `#119` MUST run a live LithosAI probe testing `LeanBreakdown6` (`anyOf` + `const` + `pattern` + `enum` + `minItems`/`maxItems`) on **both** `DeepSeek-V4.1-Flash-ultra` (`reasoning_effort="none"`) and `Kimi-K3.1-Pro-ultra` (`reasoning_effort="high"`) to measure: (a) strict-schema acceptance (no 400 from LithosAI's grammar compiler), (b) cold vs warm TTFT, and (c) first-attempt formula validity rate on Flash vs Kimi for Class 1 + `4_13` WACC breakdowns.

---

## Primary Sources Cited

- **Spec & Architecture:** `SPEC.md`, `GLOSSARY.md`, `AGENTS.md`, `docs/adr/0001-a2ui-wire-semantics-native-renderer.md`, `docs/adr/0002-lithosai-tiered-inference-and-native-event-streaming.md`, `docs/writing-lessons.md`
- **Scene Domain & Engine (Python):** `core/domain/scene_controls.py`, `core/domain/scene.py`, `core/domain/scene_cards.py`, `core/scene/expr.py`, `core/scene/functions.py`, `core/scene/state.py`, `core/scene/text.py`, `core/finance/__init__.py`, `core/finance/wacc.py`, `core/finance/tvm_bonds.py`, `core/finance/adjustments.py`, `core/finance/guards.py`
- **Scene Engine & 16 Views (Web):** `web/src/lib/scene/expr.ts`, `web/src/lib/scene/functions.ts`, `web/src/lib/scene/state.ts`, `web/src/lib/scene/text.ts`, `web/src/lib/scene/parity.test.ts`, `web/src/lib/finance/calculators.ts`, `web/src/components/scene/SceneView.tsx`, `Controls.tsx`, `domain.ts`, `icons.tsx`, `kit.tsx`, `measure.ts`, `place.ts`, `scene.css`, `web/src/components/scene/views/{index.tsx,views.css,axes.tsx,bars.tsx,blocks.tsx,cards.tsx,charts.tsx,flow.tsx,heights.ts,paths.tsx,people.tsx,sort.tsx,spread.tsx,towers.tsx}`
- **Lesson UI & Picture Quality Gates:** `web/src/components/player/{LessonPlayer.tsx,Room.tsx,Thread.tsx,AskBar.tsx,useAsking.ts,useClassroom.ts,player.css}`, `web/src/components/lesson/VisualPane.tsx`, `core/lesson_checks/{picture.py,play.py,parts.py}`, `web/pictures/in-page/{picture.mjs,words.mjs,drawing.mjs,colors.mjs}`, `web/e2e/lesson.spec.ts`
- **Agent, Tutor & Telemetry:** `agent/ports.py`, `agent/routing.py`, `agent/adapters/{provider_factory.py,pydantic_ai_adapter.py,event_stream.py,runtime_helpers.py}`, `classroom/{models.py,tutor.py,deps.py,stream.py,repair.py,claims.py,settings.py,wording.py,routing.py,limits.py,maths.py,context.py,asking.py,service.py,inflight.py,prompts/tutor_v4.md}`, `api/{classroom.py,dev_traces.py,dev_telemetry.py}`, `eval/tutor_exam/prices.json`
- **Guardrails & Codegen:** `scripts/check_guardrails.py`, `scripts/generate_ts_types.py`, `tests/test_boundaries.py`, `tests/test_scene.py`, `tests/test_finance_parity.py`, `tests/test_inference_stack.py`, `pyproject.toml`, `web/package.json`
- **Installed SDK Primary Source:** `pydantic_ai==2.80.0` (`profiles/openai.py:955-1285`, `_json_schema.py:1-753`, `models/openai/_chat_model.py:565-645,1439-1467`, `output.py:167-214`, `agent/__init__.py:4614-4622`), `pydantic==2.14.4`
- **External Primary Specification:** OpenAI Structured Outputs documentation (`https://developers.openai.com/api/docs/guides/structured-outputs`, cross-checked against `pydantic_ai/profiles/openai.py:996-999`).
