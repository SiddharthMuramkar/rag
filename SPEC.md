# Diversified Product & Implementation Spec

Build a finance course for adults who have never studied finance. A clinic owner should be able to open a set of accounts, explain why reported profit and bank cash differ, and eventually build and defend a range of values for a business — then repeat it with unfamiliar numbers and explain what would change their mind.

The product builds on Prof. Aswath Damodaran's lectures, slides, practice questions, and valuation workbook across **7 courses, 163 lessons (136 with short tests, 27 exercise-only), 76 concepts, and 148 prerequisite edges**. The same fictional clinic connects Accounting through the Valuation workbench; real filings and unfamiliar cases test transfer.

## 1. What the learner does

1. **Start from an everyday decision.** *"Your clinic made a profit this month. Why did the bank balance fall?"*
2. **Try an interactive picture before jargon.** Show an invoice beside the key figures and let the learner toggle when the customer pays.
3. **Predict, see the change, then name the idea.** The visual updates immediately in the browser; the tutor explains what moved in 2–3 short sentences and names the concept only after showing it.
4. **Ask freely or tap "I don't understand".** Free questions stay in conversation without hijacking the step. Tapping **I don't understand** walks down the concept graph (`core/dag.py`) to the missing building block, explains it briefly with an everyday analogy, and brings the learner back with an explicit reassembly chain.
5. **Prove transfer on an isolated short test.** After finishing every step of a lesson, the learner takes a server-graded short test on `/test/:assessmentId` with unfamiliar numbers. Later lessons resurface overdue earlier concepts (`mastery/decay.py`).

Keep the current step, question, and next action clear. Put sources and optional formulas behind controls. On a phone, keep the lesson, picture, and controls in clean order with no clipped tables or overlapping buttons. Persist beat position, check completion, and picture state so returning after an interruption resumes cleanly.

Use plain words first: say *"money customers still owe you"* before introducing **accounts receivable**, introduce at most one new term per reply, and never leak internal plumbing words (`agent/plain_language.py` and `web/src/copy/bannedJargon.json`).

## 2. The clinic anchor fixture (Accounting Lesson 1)

Start Accounting with a fictional clinic that begins the month with **$100,000** in the bank, earns **$10,000** in cash visits plus **$20,000** billed on an invoice, pays **$12,000** in operating expenses, and buys **$15,000** of equipment at month end (zero tax, depreciation, debt, or other opening assets):

| What the learner sees | Invoice unpaid | Invoice paid this month |
| --- | ---: | ---: |
| Profit for the month | $18,000 | $18,000 |
| Money customers owe you | $20,000 | $0 |
| Cash from operations | −$2,000 | $18,000 |
| Cash spent on equipment | $15,000 | $15,000 |
| Closing bank cash | $83,000 | $103,000 |

Total assets ($83,000 cash + $20,000 owed + $15,000 equipment = $118,000) and owner equity ($100,000 opening + $18,000 profit = $118,000) reconcile in both states. The same fixture powers the How It Works preview (`web/src/components/landing/ClinicPaymentDemo.tsx`) and Accounting Lesson 1 (`content/sessions/track_1_accounting.json`).

## 3. How the tutor adapts

Each lesson supplies its goal, worked examples, authored comprehension checks (`core/domain/curriculum.py`), concept misconceptions (`content/concepts/*.json`), prerequisites (`core/dag.py`), and allowed visuals (`widgets/registry.py`).

- **Memory & turn awareness:** The tutor receives recent conversation turns, the learner's exact action and message, the graded check outcome and reason, and only fresh picture interactions recorded since the previous turn (`agent/service.py`, `agent/weave.py`).
- **Patience & brevity:** Replies stay short (2–3 concise paragraphs; shorter on "I don't understand"), introduce at most one new technical term, and offer deeper detail on request.
- **No surprise detours:** Conversational questions stay on the current step. Prerequisite decomposition (`agent/decomposition.py`) starts only when the learner explicitly taps **I don't understand** or misses a check.
- **Layout-aware wording:** The tutor knows whether a picture is currently displayed, how it is operated (click vs slider), whether the viewport is split or stacked, and which navigation buttons are visible.

### Practice, mastery, and recall

- **Practice:** Comprehension checks use authored multiple-choice options with explicit `correct_choice` or model-graded free-text answers (`agent/checks.py`, `agent/turn_planner.py`). Once a step's check passes, the server sets `can_continue=True` and stops re-showing the completed check even after follow-up questions.
- **Mastery & pass mark:** Short tests run in complete isolation from `agent/` and `retrieval/` (`assessment/runtime.py`, `api/assessment.py`). Critical objectives require every item right (`100%`); non-critical objectives and rubric-graded open answers use the single canonical **two-thirds (`>= 2/3`)** pass mark (`PASS_THRESHOLD_FRACTION` in `assessment/remediation.py`, shared with `assessment/open_graders.py`). Answer keys stay on the server while an attempt is in progress. Only passing a short test promotes a concept to `solid` (`persistence/mastery_repo.py`).
- **Review:** Missed test questions link to the exact concept and lesson step (`assessment/remediation.py`). Passing a test records completion atomically (`persistence/assessment_repo.py`, `persistence/progression.py`) and unlocks the next lesson.
- **Navigation:** Linear unlocking opens lessons in sequence across the 7 courses (`core/progression.py`); **Unlock all / Jump ahead** opens any lesson without changing mastery.

## 4. How the app works

```mermaid
flowchart LR
    A["Learner asks, answers, or edits a picture"] --> B["Next.js WorkOS BFF (web/src/app/api/bff)"]
    B --> C["FastAPI lesson router (api/lesson.py)"]
    C --> D["Turn planner & server prefetch (agent/ + retrieval/)"]
    D --> E["Pydantic AI tutor (agent/tutor.py)"]
    E --> F["Output validation & widget registry (agent/ + widgets/)"]
    F --> G["SQLite / Neon Postgres (persistence/)"]
    G --> H["React two-pane lesson (LessonShell + WidgetRenderer)"]
    H -->|"Next turn or typed WidgetEvent"| B
```

| Subsystem | Role in this repo | Entry points |
| --- | --- | --- |
| Curriculum & DAG | 7 courses, 163 lessons, 76 concepts, 148 prerequisite edges, linear progression, pure domain models, deterministic finance math | [core/loader.py](core/loader.py) · [core/progression.py](core/progression.py) · [core/dag.py](core/dag.py) · [core/domain/curriculum.py](core/domain/curriculum.py) · [core/finance/statements.py](core/finance/statements.py) |
| Tutor | Turn planning, adaptive DAG decomposition, structured `TutorTurn` generation, validation, plain-language guard, provider isolation | [agent/service.py](agent/service.py) · [agent/turn_planner.py](agent/turn_planner.py) · [agent/tutor.py](agent/tutor.py) · [agent/tutor_validation.py](agent/tutor_validation.py) · [agent/ports.py](agent/ports.py) · [agent/adapters/pydantic_ai_adapter.py](agent/adapters/pydantic_ai_adapter.py) |
| Retrieval | 5-stage corpus ingestion, session/concept-scoped search, vector search & reranking, retrieval evaluation (strictly excludes `postclass/`) | [retrieval/service.py](retrieval/service.py) · [retrieval/ports.py](retrieval/ports.py) · [retrieval/adapters/memory_store.py](retrieval/adapters/memory_store.py) · [retrieval/adapters/pinecone_store.py](retrieval/adapters/pinecone_store.py) · [retrieval/eval.py](retrieval/eval.py) |
| Widgets | Server- and client-validated interactive teaching pictures under the three-file rule, typed events merged into persisted lesson state | [widgets/registry.py](widgets/registry.py) · [api/widgets.py](api/widgets.py) · [web/src/components/widgets/WidgetRenderer.tsx](web/src/components/widgets/WidgetRenderer.tsx) · [web/src/components/lesson/VisualPane.tsx](web/src/components/lesson/VisualPane.tsx) |
| Assessment | Isolated frozen short tests, deterministic & rubric graders, per-concept work orders, atomic submission + mastery writes | [api/assessment.py](api/assessment.py) · [assessment/runtime.py](assessment/runtime.py) · [assessment/grader.py](assessment/grader.py) · [assessment/open_graders.py](assessment/open_graders.py) · [assessment/remediation.py](assessment/remediation.py) |
| Mastery & Persistence | Time-decayed confidence, resurfacing callbacks, SQL migrations, SQLite/Postgres repositories | [mastery/service.py](mastery/service.py) · [mastery/decay.py](mastery/decay.py) · [persistence/db.py](persistence/db.py) · [persistence/lessons.py](persistence/lessons.py) · [persistence/assessment_repo.py](persistence/assessment_repo.py) |
| Web App & BFF | WorkOS AuthKit BFF proxy, two-pane lesson UI, isolated test UI, progress map, valuation workbench, generated TS contracts | [web/src/app/api/bff/[...path]/route.ts](web/src/app/api/bff/%5B...path%5D/route.ts) · [web/src/components/lesson/useLessonSession.ts](web/src/components/lesson/useLessonSession.ts) · [web/src/components/assessment/AssessmentSurface.tsx](web/src/components/assessment/AssessmentSurface.tsx) · [scripts/generate_ts_types.py](scripts/generate_ts_types.py) |

**Provider & search configuration:** `PINECONE_API_KEY` authenticates Pinecone search and reranking (`retrieval/adapters/pinecone_store.py`). Model requests use `LITHOSAI_API_KEY`, `AI_GATEWAY_API_KEY`, `OPENAI_API_KEY`, or `ANTHROPIC_API_KEY` selected by `RAGBOT_PROVIDER` (`auto` prefers configured cloud credentials) and per-site overrides `TUTOR_MODEL`, `GRADING_MODEL`, and `ITEM_GEN_MODEL` (`agent/ports.py`). Production refuses to boot on offline or in-memory defaults (`api/app.py`). `RAGBOT_OFFLINE=1` runs local deterministic models and in-memory search for development and CI.

## 5. How pictures and numbers work

1. Every interactive picture follows the **three-file rule** (`widgets/schemas/*.py`, `widgets/registry.py`, `web/widgets/*.tsx`) enforced by [tests/test_boundaries.py](tests/test_boundaries.py).
2. Each lesson step declares which pictures fit its difficulty level. Invalid or empty mounts fall back cleanly to the step's active picture rather than blanking the visual pane.
3. All financial calculations run deterministically in Python ([core/finance/](core/finance)) and mirrored browser helpers ([web/src/lib/financeMath.ts](web/src/lib/financeMath.ts), [web/src/lib/finance/calculators.ts](web/src/lib/finance/calculators.ts)) — never inside an LLM prompt.
4. Learner picture interactions post typed `WidgetEvent` records to `api/widgets.py`, merge into `lesson_progress.widget_states`, and survive page reload and follow-up turns without resetting.
5. Every picture adapts to its pane width with CSS container queries (`web/src/components/widgets/WidgetFrame.tsx`), keeps `Sources` in the pane header with zero overlap, and formats numbers compactly (`$924.7M`) consistently between picture and tutor prose.

## 6. The valuation workbench

The capstone workbench ([web/src/components/valuator/ValuatorWorkspace.tsx](web/src/components/valuator/ValuatorWorkspace.tsx), `/learn/beta`) starts from the clinic scenario a few years later and lets the learner value their own business with annual inputs:

- **Read the business → Forecast FCFF → Estimate WACC → Value the clinic:** Uses `EBIT × (1 − tax rate) + D&A − CapEx − ΔNCWC`, combines after-tax debt cost and equity cost into WACC, and guards against `WACC <= terminal growth`.
- **Acceptance fixture:** Three-year EBIT of $160k / $168k / $176k, D&A $12k / $13k / $14k, CapEx $32k / $33k / $34k, 25% tax, $10k annual ΔNCWC yields FCFF of **$90k / $96k / $102k**. With 60% equity at 12% and 40% debt at 6% pre-tax (`WACC = 9%`) and 3% stable growth, operating value is **$1,594.23k** (at 10% WACC: **$1,365.41k**; at 8% WACC: **$1,914.61k**), and equity value with $60k excess cash and $200k debt is **$1,454.23k** (84.81% from terminal value).
- **Excel bridge:** Maps browser inputs and outputs directly to Damodaran's `fcffsimpleginzu.xlsx` workbook (`web/src/components/valuator/WorkbookGuide.tsx`).

## 7. The seven-course journey

| # | Course | Lessons | What the learner can do at the end |
| --- | --- | ---: | --- |
| 1 | Accounting | 12 | Read the three statements, trace an invoice through them, and explain profit, cash, debt, and equipment spending from a real filing. |
| 2 | Statistics | 14 | Read variation and uncertainty in demand or business outcomes, and explain what a small sample can support. |
| 3 | Foundations of Finance | 12 | Compare money today and later, explain what a bond pays, and describe why risk changes required returns. |
| 4 | Corporate Finance | 37 | Decide whether an investment creates value, estimate costs of equity and debt, and defend a WACC assumption. |
| 5 | Valuation | 25 | Value a business from cash flows, bridge firm to equity value, and compare multiples across comparable companies. |
| 6 | Investment Philosophies | 42 | Compare investment approaches, inspect their assumptions, and identify what evidence changes a conclusion. |
| 7 | The Corporate Life Cycle | 21 | Adapt growth, risk, and financing assumptions for young, mature, or declining businesses. |

## 8. Where to change things

| I want to change… | Edit first | Verify with |
| --- | --- | --- |
| Lesson steps, examples, or checks | [content/sessions/track_1_accounting.json](content/sessions/track_1_accounting.json) (and sibling track JSONs) | `RAGBOT_OFFLINE=1 uv run pytest tests/test_boundaries.py tests/test_curriculum_fingerprint.py -q` |
| Tutor prompt, brevity, or plain-language guard | [agent/prompts/tutor_v2.md](agent/prompts/tutor_v2.md), [agent/tutor_validation.py](agent/tutor_validation.py), [agent/plain_language.py](agent/plain_language.py) | `RAGBOT_OFFLINE=1 uv run pytest tests/test_plain_copy.py tests/test_tutor.py -q` |
| Retrieval ranking or query rewriting | [retrieval/service.py](retrieval/service.py) · [retrieval/adapters/pinecone_store.py](retrieval/adapters/pinecone_store.py) | `RAGBOT_OFFLINE=1 uv run python -m retrieval.cli eval` |
| An interactive picture or its schema | [widgets/schemas/](widgets/schemas), [widgets/registry.py](widgets/registry.py), [web/widgets/](web/widgets) | `uv run python scripts/generate_ts_types.py --check` |
| Financial formulas | [core/finance/](core/finance) · [web/src/lib/financeMath.ts](web/src/lib/financeMath.ts) · [web/src/lib/finance/calculators.ts](web/src/lib/finance/calculators.ts) | `RAGBOT_OFFLINE=1 uv run pytest tests/test_finance.py -q` |
| Short-test grading or pass thresholds | [assessment/grader.py](assessment/grader.py) · [assessment/open_graders.py](assessment/open_graders.py) · [assessment/remediation.py](assessment/remediation.py) | `RAGBOT_OFFLINE=1 uv run pytest tests/test_assessment.py -q` |
| Model routing or provider defaults | [agent/ports.py](agent/ports.py) · [agent/adapters/pydantic_ai_adapter.py](agent/adapters/pydantic_ai_adapter.py) | `RAGBOT_OFFLINE=1 uv run pytest tests/test_live_tutor.py -m "not live" -q` |

See [CHANGE-RECIPES.md](CHANGE-RECIPES.md) for detailed recipes and [scripts/verify.sh](scripts/verify.sh) for the locked offline verification suite.

## 9. Definition of done

| Area | Verification gate |
| --- | --- |
| Offline integrity | `./scripts/verify.sh` passes guardrails, TS codegen, ruff, mypy, `>= 85%` Python coverage, Vitest coverage, Next.js build, HTTP smoke (`scripts/smoke_backend.py`), and Playwright E2E (`web/e2e/`). |
| Doc accuracy | `tests/test_docs_paths.py` verifies every referenced repo path in `SPEC.md`, `README.md`, and `ARCHITECTURE.md` exists on disk. |
| Live tutor & search | Budget-capped live journeys (`tests/test_live_tutor.py`) and beginner retrieval eval (`eval/retrieval_eval.json`) verify grounded replies, accurate check grading, and `< 3s` TTFT / `< 8s` p90 total latency on production providers. |
| Reliability | Session expiry never reloads mid-turn; duplicate turn submissions are idempotent; locked or unfinished lessons return 403 on `/api/assessment/create`; production refuses to boot with offline/in-memory defaults. |
