# SPEC.md — Diversified v2: Beginner-to-Mastery Interactive Finance Course Platform

> **Execution Contract**: This document is the single, deterministic engineering specification for **Diversified v2** on integration branch `course-v2`. Follow `CLAUDE.md` literally. Execute milestones **`V2-M1` through `V2-M9`** in strict order. Do **not** invent extra architecture, add unlisted packages, spawn unauthorized subagents, or skip verification.

---

## §1. Mission, Product Philosophy, Repo Layout & Hard Non-Goals

### 1.1 Product Vision: A Structured Beginner Course, Not a Reference Lookup App

Diversified v2 transforms Professor Aswath Damodaran's complete corpus (10,503 committed chunks across slides & lecture transcripts, 2,772 real manifest slide PNGs in `assets/`, OCR/vision descriptions, KaTeX formulas, and 559 keyed post-class exam questions) into a **patient, sequential 7-class interactive finance course** built for complete beginners.

**The Golden Learner Loop (every single milestone serves this exact loop):**
1. **Sign In**: Learner authenticates with passwordless WorkOS AuthKit (Email + OTP; bypassed offline when `RAGBOT_OFFLINE=1`).
2. **7-Class Journey Map (`/learn`)**: Learner lands directly on 7 clean classes in exact beginner-to-mastery order:
   1. **Accounting** (`accounting`, `ACC-101`, 6 lessons)
   2. **Statistics** (`statistics`, `STAT-102`, 6 lessons)
   3. **Foundations of Finance** (`foundations-of-finance`, `FIN-103`, 6 lessons)
   4. **Corporate Finance** (`corporate-finance`, `CF-201`, 8 lessons)
   5. **Valuation** (`valuation`, `VAL-301`, 8 lessons)
   6. **Investment Philosophies** (`investment-philosophies`, `INV-401`, 6 lessons)
   7. **The Corporate Life Cycle** (`corporate-life-cycle`, `CLC-501`, 5 lessons — capstone)
   - **Total**: **7 Classes · 45 Lessons · ~160 Concept Steps · 45 Graded Mastery Tests**.
   - **Unlocking Policy**: Course 1 Lesson 1 is immediately open. Passing each lesson's Mastery Test (`>= 75%`) unlocks the next lesson; completing a class unlocks the next class. An explicit **"Unlock All / Jump Ahead"** toggle (`unlock_all_mode`) lets any learner jump freely across all 7 classes when desired.
3. **Auto-Welcome Lesson Studio**: Opening a lesson **immediately** starts the tutor — no manual "Start Lesson" wall. The tutor greets the learner warmly (*"Welcome to Accounting — Lesson 1: Financial Statements Overview..."*), previews the lesson roadmap in 2 crisp bullets, streams live Markdown + KaTeX (`answer_delta` SSE), and renders a colorful interactive **A2UI v1.0 widget** on demand.
4. **Interactive Experimentation**: Learner manipulates sliders, probability curves, compounding timelines, financial bridges, or real slide decks. The tutor reacts first to the exact before/after numbers and explains the business intuition in plain English.
5. **Adaptive Confusion-Breaker (Why Pydantic AI Is Under the Hood)**: Whenever the learner clicks **"I don't understand — show a simpler visual"** (`still_confused`) OR asks a confused question (*"I don't get it"*, *"too fast"*, *"break this down"*, *"why does..."*), Pydantic AI's **`AdaptiveConfusionCapability`** detects the confusion, drops heavy algebra in favor of an everyday real-world analogy, and emits an **`AdaptiveWidgetDirective`** that **dynamically swaps in a NEW simplifying visual widget** (e.g., `ConceptBreakdownMap`, `FormulaBreakdownCard`, `DistributionChart`, or `CompoundGrowthVisualizer`).
6. **Graded Mastery Test & Remediation**: After completing the lesson's 3–4 concept steps, the learner takes a 4–5 question Mastery Test combining real keyed post-class MCQs with grounded numeric/case questions. Passing (`>= 75%`) marks the lesson mastered and advances to the next lesson/class; failing pinpoints the exact missed steps for slower re-teaching from a fresh angle.
7. **Persistent Per-User Progress**: Saved per WorkOS `user.id` (HMAC-SHA256 verified from Next.js BFF to FastAPI) into **Postgres/Neon** (`DATABASE_URL` in production) or **SQLite** (`RAGBOT_STATE_DB` offline/VPS/CI), with automatic `localStorage` fallback.

### 1.2 Target File Tree (Only Files Touched Across `V2-M1`–`V2-M9`)

```text
rag/
├── SPEC.md                                   # V2-M0 (this spec)
├── CLAUDE.md                                 # V2-M0 (Opus Max execution contract)
├── PROGRESS.md                               # V2-M0..V2-M9 milestone tracker
├── vercel.json                               # V2-M0 (deploy-locked on course-v2; DO NOT TOUCH in M1-M9)
├── pyproject.toml                            # V2-M3 adds ONLY psycopg[binary]>=3.2.0
├── uv.lock                                   # V2-M3 updated via uv lock
├── .github/workflows/ci.yml                  # V2-M0 (5-job zero-spend PR CI)
├── .github/workflows/live-eval.yml           # V2-M0 (manual workflow_dispatch live eval)
├── scripts/verify.sh                         # V2-M0 (local 1:1 mirror of all 5 PR CI jobs)
├── scripts/claude-preflight.sh               # V2-M0 (VPS readiness check)
├── catalog/damodaran_catalog.json            # V2-M6 (14 -> 17 A2UI v1.0 widgets)
├── ragbot/
│   ├── config.py                             # V2-M3 (DATABASE_URL, RAGBOT_BFF_HMAC_SECRET)
│   ├── filters.py                            # V2-M2 (COURSE_CORPUS_MODULES, course_session_filters)
│   ├── observability.py                      # V2-M1, V2-M4 (adaptive & journey span helpers + scrub exemptions)
│   ├── a2ui_contract.py                      # V2-M4, V2-M6 (17 WidgetName + 10 ACTION_NAMES)
│   ├── a2ui_composer.py                      # V2-M4, V2-M6 (validators for 3 new widgets + real slide URLs + request_simpler_widget)
│   ├── server.py                             # V2-M3, V2-M4 (HMAC X-Learner-Id, /journey, /preferences, answer_delta & adaptive_widget SSE)
│   ├── ai/
│   │   ├── capabilities.py                   # V2-M1 [NEW] (GroundingGuardrailCapability, PedagogyHooksCapability, AdaptiveConfusionCapability)
│   │   ├── schemas.py                        # V2-M1 (AdaptiveWidgetDirective, TutorTurnOutput confusion/adaptive fields)
│   │   ├── deps.py                           # V2-M1, V2-M4 (confusion/adaptive context blocks + welcome_lesson/still_confused actions)
│   │   ├── agents.py                         # V2-M1 (attach capabilities, stream_tutor_turn via run_stream_events)
│   │   ├── offline_models.py                 # V2-M1, V2-M4, V2-M6 (offline confusion handling, adaptive widget planning, 3 new widget builders, real slide PNGs)
│   │   └── provider.py                       # Unchanged (DeepSeek-V4.1-Flash + LithosAI OpenAICompatibleProvider)
│   ├── retrieval/
│   │   ├── slide_linker.py                   # V2-M2 [NEW] (SlideImageIndex linking manifest + page_start..page_end -> 2,772 PNGs + vision cache)
│   │   ├── local.py                          # V2-M2 (attach slide PNGs, index cached vision descriptions, support 7-course unions)
│   │   └── pinecone.py                       # V2-M2 (attach slide PNGs to returned slide chunks, 7-course $in filters)
│   └── course/
│       ├── models.py                         # V2-M3, V2-M4, V2-M5 (unlock_all_mode, CourseJourneySummary, 5..8 lessons/course, TurnAction extensions)
│       ├── storage.py                        # V2-M3 (ProgressStore Protocol, SQLiteStateStore, PostgresStateStore)
│       ├── state.py                          # V2-M3 (course_journey, sequential 1->7 unlock rules, set_unlock_all_mode)
│       ├── postclass_loader.py               # V2-M2, V2-M5 (unified course slug lookup for Corporate Finance & Valuation)
│       ├── catalog.py                        # V2-M5 (7 unified courses, 45 canonical lessons, ~160 steps)
│       └── service.py                        # V2-M3, V2-M4 (auto-welcome, confusion-triggered dynamic widget swap, answer_delta streaming, auto-persist)
├── tests/
│   ├── test_ai_capabilities.py               # V2-M1 [NEW] (Capabilities, Hooks, confusion detection, streaming, capfire)
│   ├── test_slide_linker.py                  # V2-M2 [NEW] (manifest->PNG linking, 7-course union retrieval, vision cache)
│   ├── test_progress_store.py                # V2-M3 [NEW] (SQLite + Postgres fake driver, HMAC BFF auth, 1->7 unlock FSM)
│   ├── test_adaptive_course_api.py           # V2-M4 [NEW] (auto-welcome, still_confused widget swap, answer_delta SSE, /journey, /preferences)
│   ├── test_seven_course_curriculum.py       # V2-M5 [NEW] (7 courses, 45 lessons, retrieval coverage >= 1 chunk/step, postclass session check)
│   └── ... (existing tests updated cleanly where 13->7 or 14->17 assertions apply)
└── web/
    ├── src/app/api/rag/[...path]/route.ts    # V2-M3 (HMAC-SHA256 signed X-Learner-Id + X-Learner-Sig forwarding)
    ├── src/lib/a2ui/schemas.ts               # V2-M6 (17 Zod v3 widget schemas + 10 actions)
    ├── src/lib/a2ui/catalog.tsx              # V2-M6 (register 17 widgets)
    ├── src/lib/a2ui/sse.ts                   # V2-M7 (handle answer_delta & adaptive_widget SSE events)
    ├── src/lib/curriculum/curriculum.ts      # V2-M5 (7 courses, 45 lessons in sync with backend catalog)
    ├── src/lib/course/useCourseSession.ts    # V2-M7 (auto-welcome on mount, live answer_delta streaming, still_confused action, server journey sync)
    ├── src/components/widgets/
    │   ├── ConceptBreakdownMap.tsx           # V2-M6 [NEW] (+ ConceptBreakdownMap.test.tsx)
    │   ├── DistributionChart.tsx             # V2-M6 [NEW] (+ DistributionChart.test.tsx)
    │   ├── CompoundGrowthVisualizer.tsx      # V2-M6 [NEW] (+ CompoundGrowthVisualizer.test.tsx)
    │   ├── SlideDeckViewer.tsx               # V2-M6 (real PNG rendering + thumbnails + OCR caption)
    │   └── index.ts                          # V2-M6 (export all 17 widgets)
    ├── src/components/landing/
    │   ├── CurriculumBoard.tsx               # V2-M7 (7-class beginner journey map + unlock toggle)
    │   └── LandingPage.tsx                   # V2-M7 (course-first framing for 7 classes)
    ├── src/components/studio/
    │   ├── LessonStage.tsx                   # V2-M7 (auto-welcome, "I don't understand" button, adapted visual badge, next-lesson/course celebration)
    │   ├── CourseJourneyView.tsx             # V2-M7 [NEW] (+ CourseJourneyView.test.tsx — /learn 7-class roadmap + Unlock All toggle)
    │   └── CourseCompletionModal.tsx         # V2-M7 [NEW] (Course & 7-Class completion celebration)
    └── e2e/
        └── course-flow.spec.ts               # V2-M8 (full beginner journey + confusion widget swap + mastery unlock + reload persistence)
```

### 1.3 Strict Dependency Allowlist (Mechanically Enforced by CI `guardrails`)

- **Python (`pyproject.toml`)**:
  - Existing dependencies stay untouched.
  - **ONLY 1 new package is permitted across `V2-M1`–`V2-M9`**: `psycopg[binary]>=3.2.0` (added in `V2-M3` for Neon Postgres `ProgressStore`).
- **Web (`web/package.json`)**:
  - **ZERO new runtime or dev dependencies are permitted**.
  - `zod` **MUST remain on `3.x`** (`@a2ui/react` peer dependency).
  - `@workos-inc/authkit-nextjs` and `@playwright/test` are already installed on `course-v2`.
- **Banned Packages (CI fails immediately if any appears in `pyproject.toml` or `web/package.json`)**:
  - Python: `langchain`, `langchain-core`, `langgraph`, `llama-index`, `crewai`, `autogen`, `sqlalchemy`, `sqlmodel`, `alembic`, `redis`, `celery`, `dramatiq`, `django`.
  - Web: `recharts`, `chart.js`, `react-chartjs-2`, `d3`, `plotly.js`, `echarts`, `apexcharts`, `victory`, `zustand`, `redux`, `@reduxjs/toolkit`, `mobx`, `jotai`, `recoil`, `framer-motion`, `prisma`, `@prisma/client`, `drizzle-orm`.

### 1.4 Hard Non-Goals & Anti-Overthinking Invariants

1. **No dynamic agent spawners or generic DAG/workflow engines**: The system has **exactly 4 module-level Pydantic AI agents** (`finance_tutor_agent`, `a2ui_widget_composer_agent`, `lesson_assessment_agent`, `eval_grounding_judge_agent`) + **3 Capabilities** (`GroundingGuardrailCapability`, `PedagogyHooksCapability`, `AdaptiveConfusionCapability`). Add zero extra agents.
2. **No Pinecone re-ingestion**: `MODULE_MAP` raw module names never change; unified 7-course retrieval works purely via `$in` unions (`COURSE_CORPUS_MODULES`).
3. **Pure responsive SVG for all visual widgets**: Zero third-party charting libraries. Use existing semantic `--fin-*` CSS tokens (`web/src/components/widgets/charts.tsx` & `shared.tsx`) with light/dark WCAG AA contrast.
4. **Next.js 16 `cacheComponents: true` compliance**: NEVER export `runtime` or `dynamic` from any Next.js page or route handler. Always read `web/node_modules/next/dist/docs/` before touching Next.js config/routing.
5. **Backward compatibility**: `/health`, `/api/corpus/facets` (still returns all 13 underlying corpus module facets), `/api/assets/{path}`, `/api/chat/stream`, and `/api/a2ui/action` MUST remain 100% functional.
6. **Zero live spend in dev/PR CI**: `RAGBOT_OFFLINE=1` with all provider keys emptied. Never make live network calls to LithosAI, Pinecone, WorkOS, or Logfire cloud during `V2-M1`–`V2-M9`.
7. **VPS resource caps**: Run full checks ONLY via `./scripts/verify.sh` (auto-locks via `flock`/`lockf` on `/tmp/ragbot-heavy.lock`, `NODE_OPTIONS=--max-old-space-size=4096`, `vitest --maxWorkers=2`, Playwright `workers: 1`). Never run parallel `next build` + `vitest` + `pytest`.

---

## §2. Runtime Modes: Offline Zero-Key & Live DeepSeek-V4.1-Flash

| Subsystem | Offline Mode (`RAGBOT_OFFLINE=1`) | Live Production Mode (`RAGBOT_OFFLINE=0`) |
| --- | --- | --- |
| **LLM Provider** | Deterministic `FunctionModel` (`ragbot/ai/offline_models.py`) + `TestModel` in unit tests | `OpenAIChatModel(settings.answer_model)` via `OpenAICompatibleProvider("lithosai", base_url=LITHOSAI_BASE_URL)` |
| **Default Model** | `offline:tutor` / `offline:widget` / `offline:assessment` / `offline:judge` | `deepseek-ai/DeepSeek-V4.1-Flash` (env-overridable via `RAGBOT_ANSWER_MODEL`) |
| **DeepSeek Thinking** | Deterministic offline tutor reasoning + chunked `answer_delta` streaming | Enabled on `tutor` (`extra_body={"thinking": {"type": "enabled"}}`, `supports_forced_tool_choice_with_thinking=False`); disabled on `widget`/`assessment`/`judge` |
| **RAG Retriever** | `LocalCorpusRetriever` (BM25 over `prepared/chunks.jsonl` + `prepared/transcripts/chunks.jsonl` + cached vision descriptions) + `SlideImageIndex` (2,772 PNGs) | `PineconeRetriever` (`ragbot-course` / `course` / `bge-reranker-v2-m3`) + `SlideImageIndex` PNG attachment |
| **Auth** | WorkOS bypassed (`isOfflineAuthBypassEnabled()`), BFF forwards `X-Learner-Id: offline-learner` | WorkOS AuthKit Email+OTP (`withAuth()`), BFF forwards HMAC-SHA256 signed `X-Learner-Id` + `X-Learner-Sig` |
| **Progress Store** | `SQLiteStateStore` (`RAGBOT_STATE_DB`) or stateless + browser `localStorage` | `PostgresStateStore` (`DATABASE_URL` / Neon) -> fallback `SQLiteStateStore` -> fallback stateless + `localStorage` |
| **Observability** | `logfire.configure(send_to_logfire=False)` + `instrument_pydantic_ai()`, verified via `capfire` | `logfire.configure(send_to_logfire=True)` with `CHUNK_ID_ATTRIBUTES` scrubbing exemption |

---

## §3. Pydantic AI 2.80 Adaptive Agentic Framework (`ragbot/ai/`)

Verified installed SDKs: **`pydantic-ai == 2.80.0`**, **`logfire == 6.2.0`**.

> **API Precision Note (Pydantic AI 2.80)**:
> - Import capabilities from `pydantic_ai.capabilities` (`AbstractCapability`, `Hooks`).
> - Do **NOT** use deprecated `history_processors`; use `AbstractCapability.process_history(self, ctx, messages)` or `before_model_request(self, ctx, request_context)`.
> - `Agent.run_stream_events(...)` returns an async context manager — ALWAYS consume as:
>   ```python
>   async with finance_tutor_agent.run_stream_events(prompt, deps=deps, model=chosen, usage_limits=limits) as events:
>       async for event in events:
>           ...
>   ```

### 3.1 Three Reusable Capabilities (`ragbot/ai/capabilities.py`)

Create `ragbot/ai/capabilities.py` with three pure, strongly typed `AbstractCapability[TutorDeps]` classes attached to `finance_tutor_agent` (`capabilities=[GroundingGuardrailCapability(), PedagogyHooksCapability(), AdaptiveConfusionCapability()]`):

1. **`GroundingGuardrailCapability(AbstractCapability[TutorDeps])`**:
   - `before_model_request(self, ctx: RunContext[TutorDeps], request_context: ModelRequestContext) -> ModelRequestContext`:
     - Records excerpt count and source-kind mix on the active context/span; ensures history stays bounded (`<= 12` prior messages) via `process_history`.
   - `after_output_validate(self, ctx: RunContext[TutorDeps], *, output_context: OutputContext, output: TutorTurnOutput) -> TutorTurnOutput`:
     - Strips accidental inline bracketed excerpt citations like `[Excerpt 1]` or `[1]` from `output.answer_markdown` (sources are displayed separately in A2UI `sources-surface`).
     - Verifies `output.used_excerpt_numbers` contains only valid `1..len(ctx.deps.chunks)` integers and `is_refusal` matches `REFUSAL`. Raises `ModelRetry` on violation.

2. **`PedagogyHooksCapability(AbstractCapability[TutorDeps])`**:
   - `get_instructions(self)` returns a callable `(ctx: RunContext[TutorDeps]) -> str` injecting action-tailored beginner pedagogy instructions:
     - `welcome_lesson`: *"Open warmly: 'Welcome to <Course> — Lesson <N>: <Title>.' Give a 2-bullet roadmap of what the learner will master in this lesson, then teach Step 1 from scratch assuming zero prior finance knowledge. Define every acronym on first use and invite them to try the interactive widget."*
     - `start_step`: *"Introduce Step <k> of <n> intuitively with a real-world company or everyday example before writing any formula, then invite the guided experiment."*
     - `widget_interaction`: *"React first to the exact numbers the learner changed (before -> after and signed delta), then explain the economic intuition in plain language."*
     - `remediate`: *"The learner missed this concept on the Mastery Test. Re-teach slowly from a fresh angle, highlight the common trap, and guide them back into the widget."*
     - `advance_step`: *"Celebrate progress in one sentence, recap the key takeaway, and smoothly introduce the next step (or invite the Mastery Test if all steps are complete)."*
   - `after_run(self, ctx: RunContext[TutorDeps], *, result: AgentRunResult[TutorTurnOutput]) -> AgentRunResult[TutorTurnOutput]`:
     - Sets safe Logfire attributes on current span: `pedagogy.action`, `pedagogy.confusion_detected`, `pedagogy.adapted_widget` (never raw PII).

3. **`AdaptiveConfusionCapability(AbstractCapability[TutorDeps])`**:
   - Export pure dataclass `ConfusionSignal(detected: bool, reason: str, trigger: Literal["explicit_button", "remediation", "confusion_phrase", "repeated_question", "none"])`.
   - Export pure function `detect_confusion(message: str | None, action: TurnAction, history: Sequence[Turn]) -> ConfusionSignal`:
     - Returns `detected=True, trigger="explicit_button"` when `action == "still_confused"`.
     - Returns `detected=True, trigger="remediation"` when `action == "remediate"`.
     - Returns `detected=True, trigger="confusion_phrase"` when `message` matches compiled case-insensitive regex covering: `don'?t (understand|get|follow)`, `confused`, `i'?m lost`, `too fast`, `explain (it )?(simpler|again|like i'?m)`, `break (it|this) down`, `makes no sense`, `eli5`, `still not clear`, `what does .+ mean`.
     - Returns `detected=True, trigger="repeated_question"` when `action == "user_message"` and `len(history) >= 2` with no widget interaction recorded on the current step (`ctx.deps.step_interaction_count == 0`).
     - Otherwise `detected=False, trigger="none"`.
   - Export pure function `select_simplifying_widget(current_widget: WidgetName, course_slug: str, concept_title: str, *, preferred_angle: str | None = None) -> AdaptiveWidgetDirective`:
     - Deterministic selection policy so confused learners ALWAYS get a fresh, simpler visual:
       - If `current_widget in ("ValuationCalculator", "SensitivityMatrix", "CapitalStructureCurveChart")`: choose `FormulaBreakdownCard` (if concept has a formula) or `ConceptBreakdownMap` (`simplification_angle="analogy_map"`).
       - If `course_slug == "statistics"` and `current_widget != "DistributionChart"`: choose `DistributionChart` (`simplification_angle="visual_distribution"`).
       - If `any(k in concept_title.lower() for k in ("time value", "compound", "discount", "present value", "future value", "growth"))` and `current_widget != "CompoundGrowthVisualizer"`: choose `CompoundGrowthVisualizer` (`simplification_angle="growth_curve"`).
       - If `current_widget != "ConceptBreakdownMap"`: choose `ConceptBreakdownMap` (`simplification_angle="analogy_map"`).
       - If already on `ConceptBreakdownMap`: choose `FormulaBreakdownCard` (`simplification_angle="formula_parts"`).
   - `get_instructions(self)`: when `detect_confusion(...)` is active, injects concrete beginner-reassurance instructions: *"The learner needs a simpler visual explanation. Reassure them warmly, skip dense notation first, explain the core intuition using a simple everyday business (like a coffee shop or lemonade stand), and set confusion_detected=True and adaptive_widget to the simpler visual widget."*
   - `after_output_validate(self, ctx, *, output_context, output)`: if `detect_confusion(...)` is `True` and `output.adaptive_widget is None`, deterministically fills `confusion_detected=True` and `adaptive_widget=select_simplifying_widget(...)` so **confusion ALWAYS guarantees an adaptive widget swap** both live and offline!

### 3.2 Schema Extensions (`ragbot/ai/schemas.py`)

Add `AdaptiveWidgetDirective` and two backward-compatible optional fields to `TutorTurnOutput`:

```python
SimplificationAngle = Literal[
    "analogy_map",
    "formula_parts",
    "visual_distribution",
    "growth_curve",
    "concrete_numbers",
]

class AdaptiveWidgetDirective(BaseModel):
    widget: WidgetName = Field(description="Simpler interactive widget to render for the confused learner.")
    calculator_preset: CalculatorPreset | None = Field(default=None)
    reason: str = Field(description="One plain sentence explaining why this visual makes the concept clearer.")
    simplification_angle: SimplificationAngle = Field(default="analogy_map")
    focus_concept: str = Field(description="Short concept label the simplified widget breaks down.")
```

Add to `TutorTurnOutput` (with defaults so all existing callers stay valid):
```python
confusion_detected: bool = Field(default=False, description="True when the learner signaled confusion or needs a simpler visual.")
adaptive_widget: AdaptiveWidgetDirective | None = Field(default=None, description="Optional dynamically chosen simpler widget when confusion_detected is true.")
```

### 3.3 Token Streaming Runner (`ragbot/ai/agents.py`)

Add `TutorStreamEvent` (`delta: str | None`, `turn: TutorTurn | None`) and async generator:
```python
async def stream_tutor_turn(
    deps: TutorDeps,
    message: str,
    *,
    model: Model | None = None,
) -> AsyncIterator[TutorStreamEvent]:
```
- Enters `async with chosen:` and `async with finance_tutor_agent.run_stream_events(prompt, deps=deps, model=chosen, usage_limits=UsageLimits(request_limit=TUTOR_REQUEST_LIMIT)) as events:`.
- For `PartDeltaEvent` with `TextPartDelta`, emits incremental `delta` chunks.
- When the final `AgentRunResultEvent` arrives, if no text deltas were emitted during structured tool-call output (common with structured JSON tool responses or `FunctionModel`), streams `result.output.answer_markdown` in clean word-boundary chunks (e.g., 24-char chunks) before yielding the final `TutorStreamEvent(delta=None, turn=TutorTurn(...))`.
- Keep synchronous `run_tutor_turn(...)` 100% intact for CLI & existing tests.

### 3.4 Logfire Instrumentation & Scrubbing (`ragbot/observability.py`)

- Keep `configure_logfire`, `instrument_pydantic_ai`, and `CHUNK_ID_ATTRIBUTES`.
- Add to `CHUNK_ID_ATTRIBUTES`: `"course.slug"`, `"pedagogy.action"`, `"pedagogy.adapted_widget"`, `"adaptive.widget"`, `"adaptive.angle"`.
- Add span constants & attribute helpers:
  - `ADAPTIVE_WIDGET_SPAN = "course.adaptive_widget"`
  - `COURSE_JOURNEY_SPAN = "course.journey"`
  - `adaptive_widget_attributes(*, course_slug, lesson_id, step_id, previous_widget, adapted_widget, trigger, angle)`

---

## §4. Unified Multi-Modal RAG Over All 7 Courses

### 4.1 7-Course Retrieval Union (`ragbot/filters.py`) — Zero Pinecone Re-Ingestion

Keep `MODULE_MAP` (13 entries) unchanged so `/api/corpus/facets` and Pinecone metadata stay 100% backward compatible. Add:

```python
COURSE_CORPUS_MODULES: dict[str, tuple[str, ...]] = {
    "accounting": MODULE_MAP["accounting"],
    "statistics": MODULE_MAP["statistics"],
    "foundations-of-finance": MODULE_MAP["foundations-of-finance"],
    "corporate-finance": (
        *MODULE_MAP["corporate-finance-online"],
        *MODULE_MAP["corporate-finance-mba-2025"],
        *MODULE_MAP["corporate-finance-ug-2016"],
        *MODULE_MAP["corporate-finance-exec-2016"],
    ),
    "valuation": (
        *MODULE_MAP["valuation-online"],
        *MODULE_MAP["valuation-mba-2025"],
        *MODULE_MAP["valuation-ug-2025"],
        *MODULE_MAP["standalone-videos"],
    ),
    "investment-philosophies": MODULE_MAP["investment-philosophies"],
    "corporate-life-cycle": MODULE_MAP["corporate-life-cycle"],
}
```

- Add `course_session_filters(course_slug: str, *, source_kind: SourceKind | None = None) -> dict[str, str | tuple[str, ...]]`: validates `course_slug in COURSE_CORPUS_MODULES` and returns `{"module": COURSE_CORPUS_MODULES[course_slug], ...}`.
- Update `session_filters(*, source_kind=None, module=None)` so passing `"corporate-finance"` or `"valuation"` also resolves via `COURSE_CORPUS_MODULES` (while all 13 `MODULE_MAP` slugs still resolve identically!).
- Add `COURSE_POSTCLASS_MODULES: dict[str, tuple[str, ...]]` in `ragbot/course/postclass_loader.py` mapping `"corporate-finance"` → `("corporate-finance-online",)` and `"valuation"` → `("valuation-online",)` (and 1:1 for the other 5 courses) so `items_for_course(items, "corporate-finance")` returns all 152 keyed corporate finance items and `items_for_course(items, "valuation")` returns all 112 keyed valuation items.

### 4.2 Deterministic Slide-Chunk-to-PNG Linker (`ragbot/retrieval/slide_linker.py`)

> **Important Repo Invariant (`.gitignore`)**: `assets/` (the separate 1.6 GB `SiddharthMuramkar/Damodaran-Slides` repo holding 2,772 manifest PNGs) and `.ragbot-cache/image-descriptions.jsonl` are **git-ignored optional mounts** — they exist on developer machines / VPS installs that clone `assets/`, but are **absent** on GitHub Actions CI, fresh `git clone` checkouts, and Vercel serverless bundles (`vercel.json` excludes `assets/**`). Every function and test MUST work cleanly both WITH and WITHOUT `assets/` and `.ragbot-cache/` on disk!

Create `ragbot/retrieval/slide_linker.py`:
- `SlideAsset(served_path: str, page: int | None, doc_id: str, module: str, doc_type: str, description: str = "")`
- `SlideImageIndex`:
  - Built once per `corpus_root` from `prepared/manifest.jsonl` + PNG filenames found on disk under `corpus_root / image_dir` (gracefully skips missing `image_dir` folders — NEVER raises when `assets/` is absent!). Uses `ragbot.images._page_number(path.name)` without hashing PNG bytes unless a non-empty `.ragbot-cache/image-descriptions.jsonl` exists.
  - Indexes:
    - `by_doc_page: dict[tuple[str, int], list[SlideAsset]]`
    - `by_doc: dict[str, list[SlideAsset]]` (sorted by page)
    - `by_module: dict[str, list[SlideAsset]]`
  - `resolve_for_chunk(chunk: RetrievedChunk, *, max_slides: int = 4) -> tuple[SlideAsset, ...]`:
    1. If `chunk.image_path` is already set and exists under `corpus_root`, return it first.
    2. Match `chunk.source` (`doc_id`) + integer range `chunk.page_start..chunk.page_end` (or `chunk.page`) against `by_doc_page`.
    3. If no exact page match, return first `max_slides` assets in `by_doc[chunk.source]`.
  - `attach_slide_images(chunks: Sequence[RetrievedChunk], index: SlideImageIndex) -> tuple[RetrievedChunk, ...]`:
    - For every `slide` chunk missing `image_path` that has a matched on-disk `SlideAsset`, fills `image_path` with the primary matched `SlideAsset.served_path` (e.g., `assets/01-Accounting-101/.../foo.png`). Leaves `image_path` unchanged when `assets/` is not mounted on disk.
    - Returns new immutable `RetrievedChunk` instances (`dataclasses.replace`).
- Wire `SlideImageIndex` into:
  - `LocalCorpusRetriever`: attaches `image_path` on slide chunks when on-disk PNGs exist AND indexes cached descriptions from `.ragbot-cache/image-descriptions.jsonl` when present.
  - `PineconeRetriever`: attaches `image_path` on returned slide chunks lacking `image_path` when on-disk PNGs exist.
  - `ragbot/ai/offline_models.py` & `ragbot/a2ui_composer.py`: `SlideDeckViewer` receives real manifest PNG URLs (`/api/rag/api/assets/<served_path>`) whenever on-disk PNGs exist, AND renders rich structured slide cards (slide title, page range, structured text/formulas, caption) cleanly when `assets/` is not mounted on disk!
  - **Testing rule (`tests/test_slide_linker.py`)**: Test full manifest-to-PNG page linking, multi-page ranges, and vision-cache enrichment using deterministic `tmp_path` fixtures containing synthetic `prepared/manifest.jsonl` + PNG files (so CI verifies 100% of PNG linking with zero dependency on git-ignored `assets/`), PLUS test graceful empty-index behavior when `assets/` is absent.

---

## §5. Canonical 7-Course, 45-Lesson Beginner-to-Mastery Curriculum Blueprint

> **Zero Ambiguity Rule**: Every single one of the **7 courses** and **45 lessons** below MUST exist with these EXACT `slug`, `code`, `order`, `lesson_id`, `postclass_sessions`, and widget assignments in BOTH `ragbot/course/catalog.py` AND `web/src/lib/curriculum/curriculum.ts` (enforced by `tests/test_seven_course_curriculum.py` and `tests/test_contract_sync.py`).

### 5.1 Course Structure & Model Updates (`ragbot/course/models.py`)

- Update constants in `ragbot/course/models.py`:
  - `MIN_LESSONS_PER_COURSE = 5`
  - `MAX_LESSONS_PER_COURSE = 8`
  - `MAX_LESSON_ORDER = 8`
  - `MIN_LESSON_STEPS = 3`
  - `MAX_LESSON_STEPS = 4`
- Add fields to `CourseSpec`:
  - `order: int = Field(ge=1, le=7)` (exact linear sequence 1..7)
  - `prerequisite_course_slug: str | None = None`
  - `corpus_modules: tuple[str, ...]` (the `MODULE_MAP` slugs unified under this course)
- Validate `CourseSpec.slug in COURSE_CORPUS_MODULES` (and `LessonSpec.course_slug in COURSE_CORPUS_MODULES`).
- Keep `TrackId = Literal["foundations", "corporate-finance", "valuation-investing"]`:
  - Track 1 (`foundations`, `TRK-01`): Courses 1–3 (`accounting`, `statistics`, `foundations-of-finance`)
  - Track 2 (`corporate-finance`, `TRK-02`): Course 4 (`corporate-finance`)
  - Track 3 (`valuation-investing`, `TRK-03`): Courses 5–7 (`valuation`, `investment-philosophies`, `corporate-life-cycle`)

### 5.2 All 7 Courses & 45 Lessons (Exact Canonical Enumeration)

Every lesson has **3 or 4 concept steps** (`{lesson_id}--s1` .. `{lesson_id}--sN`) plus 1 Mastery Test (`{lesson_id}--exam`, `question_count=5`, `pass_threshold=0.75`). Every step's `retrieval_query` MUST retrieve `>= 2` grounded chunks from `LocalCorpusRetriever` under its course scope (verified in CI by `tests/test_seven_course_curriculum.py`!).

#### Course 1: Accounting (`accounting` · `ACC-101` · Order 1 · Prereq: `None` · 6 Lessons)
*Unified corpus*: `("accounting",)` · *Keyed post-class bank*: 27 items (`2, 2A, 3, 3A, 4, 4A, 5, 6`)

| # | `lesson_id` | Title | Concept Steps (3–4) & Primary Widgets | `postclass_sessions` |
| --- | --- | --- | --- | --- |
| 1 | `acc-01-financial-statements-overview` | Financial Statements: The Language of Business | s1: Why Accounting Exists (`ConceptBreakdownMap`); s2: The Three Core Statements (`FinancialStatementBridge`); s3: Cash vs. Accrual Thinking (`FinancialComparisonTable`); s4: Reading a Real Filing (`SlideDeckViewer`) | `("2", "2A")` |
| 2 | `acc-02-income-statement` | The Income Statement: Revenue to Net Income | s1: Revenue Recognition (`ConceptBreakdownMap`); s2: Operating vs. Financing Expenses (`FinancialStatementBridge`); s3: Gross, Operating & Net Margins (`FormulaBreakdownCard`); s4: One-Time Items & Earnings Quality (`ConceptQuizCard`) | `("3", "3A")` |
| 3 | `acc-03-balance-sheet` | The Balance Sheet: Assets, Debt & Equity | s1: The Accounting Identity A = L + E (`FormulaBreakdownCard`); s2: Current Assets & Working Capital (`FinancialStatementBridge`); s3: Book Value vs. Market Value (`FinancialComparisonTable`); s4: Goodwill & Intangibles (`SlideDeckViewer`) | `("4", "4A")` |
| 4 | `acc-04-cash-flow-statement` | The Statement of Cash Flows: Following the Cash | s1: Why Profit Is Not Cash (`ConceptBreakdownMap`); s2: Operating, Investing & Financing Flows (`FinancialStatementBridge`); s3: Working Capital & CapEx Cash Impact (`CashFlowTimelineChart`); s4: Free Cash Flow Bridge (`ValuationCalculator:fcff_reinvestment`) | `("5",)` |
| 5 | `acc-05-accounting-inconsistencies` | Fixing Accounting: R&D, Operating Leases & Adjustments | s1: Why R&D Is Really CapEx (`ConceptBreakdownMap`); s2: Capitalizing R&D Effect on EBIT & Equity (`FinancialStatementBridge`); s3: Operating Leases as Debt (`FinancialComparisonTable`); s4: Adjusted Book Capital & Earnings (`FormulaBreakdownCard`) | `("5", "6")` |
| 6 | `acc-06-financial-ratios-roic` | Financial Ratios, Profitability & Return on Capital | s1: Liquidity & Solvency Ratios (`FinancialComparisonTable`); s2: ROE vs. ROIC (`FormulaBreakdownCard`); s3: Margin vs. Turnover Drivers (`SensitivityMatrix`); s4: Putting Accounting Together (`ConceptQuizCard`) | `("6",)` |

#### Course 2: Statistics (`statistics` · `STAT-102` · Order 2 · Prereq: `accounting` · 6 Lessons)
*Unified corpus*: `("statistics",)` · *Keyed post-class bank*: 18 items (`1, 2, 3, 4, 5B, 6, 6B`)

| # | `lesson_id` | Title | Concept Steps (3–4) & Primary Widgets | `postclass_sessions` |
| --- | --- | --- | --- | --- |
| 1 | `stat-01-data-and-sampling` | Data, Samples & Bias in Financial Markets | s1: Population vs. Sample (`ConceptBreakdownMap`); s2: Survivorship & Selection Bias (`FinancialComparisonTable`); s3: Cross-Sectional vs. Time-Series Data (`SlideDeckViewer`) | `("1",)` |
| 2 | `stat-02-descriptive-statistics` | Averages, Spread & What Typical Really Means | s1: Mean vs. Median in Skewed Markets (`DistributionChart`); s2: Variance & Standard Deviation (`FormulaBreakdownCard`); s3: Arithmetic vs. Geometric Returns (`CompoundGrowthVisualizer`); s4: Outliers & Robust Summary Stats (`ConceptQuizCard`) | `("2",)` |
| 3 | `stat-03-distributions-and-tails` | Distributions, Skewness & Fat Tails | s1: The Normal Bell Curve (`DistributionChart`); s2: Skewness & Asymmetric Payoffs (`DistributionChart`); s3: Fat Tails & Market Crashes (`FinancialComparisonTable`); s4: Reading Financial Histograms (`SlideDeckViewer`) | `("3",)` |
| 4 | `stat-04-correlation-and-regression` | Covariance, Correlation & Linear Regression | s1: Co-Movement & Diversification (`ConceptBreakdownMap`); s2: Correlation Coefficient & R-Squared (`FormulaBreakdownCard`); s3: Ordinary Least Squares Slope & Intercept (`SensitivityMatrix`); s4: Regression Pitfalls & Spurious Fits (`ConceptQuizCard`) | `("4",)` |
| 5 | `stat-05-probability-expected-value` | Probability, Expected Value & Decision Trees | s1: Discrete & Conditional Probabilities (`ConceptBreakdownMap`); s2: Expected Value vs. Realized Outcomes (`FormulaBreakdownCard`); s3: Risk-Adjusted Payoff Scenarios (`DistributionChart`) | `("5B",)` |
| 6 | `stat-06-simulation-and-uncertainty` | Monte Carlo Simulation & Living With Uncertainty | s1: Point Estimates vs. Ranges (`ConceptBreakdownMap`); s2: Picking Input Distributions (`DistributionChart`); s3: Interpreting Simulation Output (`SensitivityMatrix`); s4: Avoiding False Precision (`LectureVideoCard`) | `("6", "6B")` |

#### Course 3: Foundations of Finance (`foundations-of-finance` · `FIN-103` · Order 3 · Prereq: `statistics` · 6 Lessons)
*Unified corpus*: `("foundations-of-finance",)` · *Keyed post-class bank*: 47 items (`2..12`)

| # | `lesson_id` | Title | Concept Steps (3–4) & Primary Widgets | `postclass_sessions` |
| --- | --- | --- | --- | --- |
| 1 | `fin-01-first-steps-business-structure` | First Steps in Finance & Business Decisions | s1: The Financial Balance Sheet View (`ConceptBreakdownMap`); s2: Investment, Financing & Dividend Decisions (`FinancialStatementBridge`); s3: Sole Proprietorship vs. Corporation (`FinancialComparisonTable`) | `("2", "3")` |
| 2 | `fin-02-understanding-measuring-risk` | What Is Risk? Diversification & Risk Models | s1: Risk as Danger + Opportunity (`ConceptBreakdownMap`); s2: Firm-Specific vs. Market Risk (`DistributionChart`); s3: CAPM & Expected Return Intuition (`ValuationCalculator:capm_beta`); s4: Measuring Default Risk (`SlideDeckViewer`) | `("4", "5")` |
| 3 | `fin-03-time-value-of-money` | Time Value of Money: Compounding & Discounting | s1: Why a Dollar Today Beats a Dollar Tomorrow (`CompoundGrowthVisualizer`); s2: Present Value & Future Value (`ValuationCalculator:tvm_pv_fv`); s3: Annuities & Perpetuities (`CashFlowTimelineChart`); s4: Compounding Frequency & Effective Rates (`FormulaBreakdownCard`) | `("6", "7")` |
| 4 | `fin-04-valuing-bonds-and-yields` | Valuing Bonds, Yields & Interest Rate Risk | s1: Anatomy of a Bond (`ConceptBreakdownMap`); s2: Pricing Coupon Bonds (`ValuationCalculator:bond_valuation`); s3: Yield to Maturity & Price-Yield Sensitivity (`SensitivityMatrix`); s4: Credit Spreads & Duration (`CashFlowTimelineChart`) | `("8", "9")` |
| 5 | `fin-05-equity-and-option-basics` | Equity Valuation & Option Thinking Basics | s1: Dividend Discount Intuition (`CashFlowTimelineChart`); s2: Earnings Growth & Intrinsic Value (`CompoundGrowthVisualizer`); s3: Calls, Puts & Asymmetric Upside (`DistributionChart`); s4: Equity as an Option (`ConceptQuizCard`) | `("10", "11")` |
| 6 | `fin-06-inflation-rates-currencies` | Inflation, Interest Rates & Global Currencies | s1: Nominal vs. Real Cash Flows (`FormulaBreakdownCard`); s2: Fisher Equation & Purchasing Power (`CompoundGrowthVisualizer`); s3: Exchange Rates & Currency Consistency (`FinancialComparisonTable`) | `("12",)` |

#### Course 4: Corporate Finance (`corporate-finance` · `CF-201` · Order 4 · Prereq: `foundations-of-finance` · 8 Lessons)
*Unified corpus*: `("corporate-finance-online", "corporate-finance-mba-2025", "corporate-finance-ug-2016", "corporate-finance-exec-2016")` · *Keyed post-class bank*: 152 items (`1..35`)

| # | `lesson_id` | Title | Concept Steps (3–4) & Primary Widgets | `postclass_sessions` |
| --- | --- | --- | --- | --- |
| 1 | `cf-01-objective-function-governance` | The Objective Function & Corporate Governance | s1: Why Maximize Firm Value (`ConceptBreakdownMap`); s2: Managers vs. Stockholders Agency Costs (`FinancialComparisonTable`); s3: Bondholders, Markets & Social Costs (`SlideDeckViewer`) | `("1", "2", "3", "4")` |
| 2 | `cf-02-risk-free-rates-erp` | Risk-Free Rates & Equity Risk Premiums | s1: What Makes an Asset Truly Risk-Free (`ConceptBreakdownMap`); s2: Historical vs. Implied Equity Risk Premium (`FinancialComparisonTable`); s3: Country Risk Premiums (`FormulaBreakdownCard`); s4: Building Expected Equity Return (`ValuationCalculator:capm_beta`) | `("5", "6", "7", "8")` |
| 3 | `cf-03-regression-bottom-up-betas` | Regression Betas vs. Bottom-Up Betas | s1: Reading a Market Regression Beta (`SlideDeckViewer`); s2: Why Regression Betas Are Noisy (`DistributionChart`); s3: Unlevering & Relevering Bottom-Up Betas (`FormulaBreakdownCard`); s4: Operating Leverage & Beta Drivers (`ValuationCalculator:capm_beta`) | `("9", "10", "11", "12")` |
| 4 | `cf-04-cost-of-debt-and-wacc` | Cost of Debt, Synthetic Ratings & WACC | s1: Synthetic Ratings from Interest Coverage (`FinancialComparisonTable`); s2: Pre-Tax vs. After-Tax Cost of Debt (`FormulaBreakdownCard`); s3: Market Value Weights & WACC (`ValuationCalculator:wacc`); s4: WACC Sensitivity to Leverage (`SensitivityMatrix`) | `("13", "14", "15", "16")` |
| 5 | `cf-05-investment-returns-npv-irr` | Measuring Investment Returns: NPV, IRR & Hurdle Rates | s1: Accounting Return vs. Cash Flow Return (`FinancialStatementBridge`); s2: Incremental Cash Flows & Sunk Costs (`CashFlowTimelineChart`); s3: NPV vs. IRR Decision Rules (`ValuationCalculator:npv_irr`); s4: Side Costs, Synergies & Project Risk (`ConceptQuizCard`) | `("17", "18", "19", "20", "21")` |
| 6 | `cf-06-financing-tradeoff-optimal-mix` | The Financing Trade-Off & Optimal Capital Structure | s1: Debt Tax Shield vs. Bankruptcy Distress (`ConceptBreakdownMap`); s2: Cost of Capital Curve Across Debt Ratios (`CapitalStructureCurveChart`); s3: Minimizing WACC to Maximize Firm Value (`ValuationCalculator:debt_tradeoff`); s4: Industry & Peer Comparisons (`FinancialComparisonTable`) | `("22", "23", "24", "25", "26")` |
| 7 | `cf-07-designing-debt-moving-optimal` | Designing the Right Debt & Moving to Optimal | s1: Matching Debt Cash Flows to Asset Cash Flows (`ConceptBreakdownMap`); s2: Maturity, Currency & Fixed vs. Floating (`FinancialComparisonTable`); s3: Gradual vs. Immediate Leverage Shifts (`CapitalStructureCurveChart`) | `("27", "28", "29", "30")` |
| 8 | `cf-08-dividend-policy-returning-cash` | Dividend Policy, Buybacks & Returning Cash | s1: Dividends vs. Stock Buybacks (`FinancialComparisonTable`); s2: Free Cash Flow to Equity Capacity (`FinancialStatementBridge`); s3: Returning Cash vs. Reinvesting (`ValuationCalculator:fcff_reinvestment`); s4: Assessing Management's Cash Trust (`LectureVideoCard`) | `("31", "32", "33", "34", "35")` |

#### Course 5: Valuation (`valuation` · `VAL-301` · Order 5 · Prereq: `corporate-finance` · 8 Lessons)
*Unified corpus*: `("valuation-online", "valuation-mba-2025", "valuation-ug-2025", "standalone-videos")` · *Keyed post-class bank*: 112 items (`1..24, 19A`)

| # | `lesson_id` | Title | Concept Steps (3–4) & Primary Widgets | `postclass_sessions` |
| --- | --- | --- | --- | --- |
| 1 | `val-01-intrinsic-value-narrative-numbers` | Intrinsic Value, Myths & Narrative to Numbers | s1: Three Approaches to Valuation (`ConceptBreakdownMap`); s2: Turning a Business Story Into Drivers (`FinancialStatementBridge`); s3: Possible, Plausible & Probable Checks (`SlideDeckViewer`) | `("1", "2", "3")` |
| 2 | `val-02-discount-rates-country-risk` | Valuation Discount Rates & Operating Consistency | s1: Matching Cash Flow Currency to Discount Rate (`FormulaBreakdownCard`); s2: Country Risk Exposure by Revenue (`FinancialComparisonTable`); s3: Dynamic WACC as Firms Mature (`ValuationCalculator:wacc`) | `("4", "5", "6")` |
| 3 | `val-03-free-cash-flows-reinvestment` | Estimating Free Cash Flows (FCFF) & Reinvestment | s1: Operating Income & Effective vs. Marginal Tax (`FinancialStatementBridge`); s2: Net CapEx, R&D & Working Capital (`ValuationCalculator:fcff_reinvestment`); s3: Projecting Multi-Year Free Cash Flows (`CashFlowTimelineChart`); s4: Quality of Reinvestment (`ConceptQuizCard`) | `("7", "8", "9")` |
| 4 | `val-04-fundamental-growth-terminal-value` | Fundamental Growth & Terminal Value Discipline | s1: Growth = Reinvestment Rate x ROIC (`FormulaBreakdownCard`); s2: Compounding Growth Over the Forecast Window (`CompoundGrowthVisualizer`); s3: Terminal Value & The Stable-Growth Cap (`ValuationCalculator:dcf_tv`); s4: DCF Sensitivity to WACC & Terminal Growth (`SensitivityMatrix`) | `("10", "11", "12")` |
| 5 | `val-05-loose-ends-cash-options-distress` | Loose Ends: Cash, Debt, Employee Options & Distress | s1: Enterprise Value to Equity Value Bridge (`FinancialStatementBridge`); s2: Cash, Cross-Holdings & Debt Market Value (`FormulaBreakdownCard`); s3: Employee Stock Options Dilution (`FinancialComparisonTable`); s4: Distress Truncation & Survival Probability (`DistributionChart`) | `("13", "14", "15")` |
| 6 | `val-06-relative-valuation-multiples` | Relative Valuation & Multiples (PE, EV/EBITDA, PBV) | s1: Pricing vs. Intrinsic Valuation (`ConceptBreakdownMap`); s2: Consistency & Companion Variables (`FinancialComparisonTable`); s3: Deconstructing PE & EV/EBITDA (`FormulaBreakdownCard`); s4: Controlling for Growth & Risk (`SensitivityMatrix`) | `("16", "17", "18", "19", "19A")` |
| 7 | `val-07-young-cyclical-private-firms` | Valuing Young, Cyclical, Commodity & Private Firms | s1: Valuing Money-Losing Start-Ups (`CorporateLifeCycleMap`); s2: Normalizing Cyclical & Commodity Earnings (`CashFlowTimelineChart`); s3: Private Business Illiquidity Discounts (`FinancialComparisonTable`); s4: Scenario & Probability Weighting (`DistributionChart`) | `("20", "21", "22")` |
| 8 | `val-08-real-options-synergy-acquisitions` | Real Options, Acquisition Synergy & Value Enhancement | s1: Option to Delay, Expand & Abandon (`ConceptBreakdownMap`); s2: Valuing Synergy Without Double Counting (`FinancialStatementBridge`); s3: Why Acquirers Overpay (`LectureVideoCard`); s4: Levers of Value Enhancement (`ValuationCalculator:dcf_tv`) | `("23", "24")` |

#### Course 6: Investment Philosophies (`investment-philosophies` · `INV-401` · Order 6 · Prereq: `valuation` · 6 Lessons)
*Unified corpus*: `("investment-philosophies",)` · *Keyed post-class bank*: 203 items (`1..42N`)

| # | `lesson_id` | Title | Concept Steps (3–4) & Primary Widgets | `postclass_sessions` |
| --- | --- | --- | --- | --- |
| 1 | `inv-01-risk-trading-costs-efficiency` | Risk, Trading Costs & Market Efficiency | s1: What Is an Investment Philosophy (`ConceptBreakdownMap`); s2: Bid-Ask Spreads, Price Impact & Taxes (`FormulaBreakdownCard`); s3: Weak, Semi-Strong & Strong Efficiency (`FinancialComparisonTable`); s4: Why Most Active Funds Trail Benchmarks (`DistributionChart`) | `("1", "2N", "3N", "4N", "5", "6")` |
| 2 | `inv-02-momentum-technical-analysis` | Technical Analysis, Momentum & Behavioral Biases | s1: Investor Psychology & Crowd Behavior (`ConceptBreakdownMap`); s2: Short-Term Reversals vs. Intermediate Momentum (`CashFlowTimelineChart`); s3: Price Patterns & Volume Evidence (`SlideDeckViewer`); s4: Trading Cost Drag on Momentum (`ConceptQuizCard`) | `("7", "8", "9", "10", "11", "12", "13")` |
| 3 | `inv-03-value-investing-contrarian-activist` | Value Investing: Screeners, Contrarians & Activists | s1: Passive Low-Multiple Screening (`FinancialComparisonTable`); s2: Margin of Safety & Value Traps (`ConceptBreakdownMap`); s3: Contrarian Bets on Distressed Winners (`DistributionChart`); s4: Activist Value Creation (`LectureVideoCard`) | `("14", "15", "16", "17", "18", "19", "20", "21")` |
| 4 | `inv-04-growth-investing-ipos-garp` | Growth Investing, Small Caps, IPOs & GARP | s1: Small-Cap & Young-Growth Payoffs (`CompoundGrowthVisualizer`); s2: IPO Pop vs. Long-Run Returns (`FinancialComparisonTable`); s3: GARP & PEG Ratio Discipline (`FormulaBreakdownCard`); s4: Growth Trap Sensitivity (`SensitivityMatrix`) | `("22", "23", "24", "25", "26", "27", "28")` |
| 5 | `inv-05-information-trading-arbitrage` | Information Trading, Earnings Surprises & Arbitrage | s1: Post-Earnings Announcement Drift (`CashFlowTimelineChart`); s2: Insider Trading & Acquisition Rumors (`SlideDeckViewer`); s3: Pure, Near & Speculative Arbitrage (`FinancialComparisonTable`) | `("29", "30", "31", "32", "33", "34")` |
| 6 | `inv-06-market-timing-indexing-alternatives` | Market Timing, Passive Indexing & Picking Your Style | s1: Why Market Timing Rarely Beats Buy-and-Hold (`CompoundGrowthVisualizer`); s2: Low-Cost Indexing Power (`DistributionChart`); s3: Matching Philosophy to Your Personality (`FinancialComparisonTable`); s4: Building Your Personal Playbook (`ConceptQuizCard`) | `("35", "36", "37", "38N", "39N", "40N", "41N", "42N")` |

#### Course 7: The Corporate Life Cycle (`corporate-life-cycle` · `CLC-501` · Order 7 · Prereq: `investment-philosophies` · 5 Lessons)
*Unified corpus*: `("corporate-life-cycle",)` · *Keyed post-class bank*: `()` (corpus-grounded capstone exams synthesizing Courses 1–6)

| # | `lesson_id` | Title | Concept Steps (3–4) & Primary Widgets | `postclass_sessions` |
| --- | --- | --- | --- | --- |
| 1 | `clc-01-six-stage-life-cycle-framework` | The Six-Stage Corporate Life Cycle Framework | s1: Birth to Decline Across Every Firm (`CorporateLifeCycleMap`); s2: How Cash Flows Shift by Stage (`CashFlowTimelineChart`); s3: Matching Metrics to Life-Cycle Stage (`FinancialComparisonTable`) | `()` |
| 2 | `clc-02-startups-young-growth-firms` | Start-Ups & Young Growth Companies | s1: Story Over Spreadsheets (`ConceptBreakdownMap`); s2: Survival Risk & Venture Financing (`DistributionChart`); s3: High Growth With Negative Cash Flow (`CompoundGrowthVisualizer`); s4: Reading Early-Stage Slides (`SlideDeckViewer`) | `()` |
| 3 | `clc-03-scaling-transitions-growth-financing` | Scaling Up, Transitions & Growth Financing | s1: Surviving the Bar Mitzvah Moment (`CorporateLifeCycleMap`); s2: Shifting From Equity to Debt Capacity (`CapitalStructureCurveChart`); s3: Reinvestment Discipline & ROIC (`ValuationCalculator:fcff_reinvestment`) | `()` |
| 4 | `clc-04-mature-cash-cows-dividends` | Mature Cash Cows, Dividends & Valuation Stability | s1: Peak Operating Margins & Stable Debt (`CapitalStructureCurveChart`); s2: Returning Cash Without Destroying Value (`FinancialStatementBridge`); s3: Mature Firm DCF & Multiples (`ValuationCalculator:dcf_tv`); s4: Fighting Corporate Complacency (`LectureVideoCard`) | `()` |
| 5 | `clc-05-decline-aging-gracefully-capstone` | Decline, Aging Gracefully & Complete Finance Capstone | s1: Recognizing Structural Decline (`CorporateLifeCycleMap`); s2: Shrinking Gracefully & Divesting (`CashFlowTimelineChart`); s3: Integrating All 7 Classes Into One Decision (`ConceptBreakdownMap`); s4: Capstone Synthesis Check (`ConceptQuizCard`) | `()` |

---

## §6. WorkOS Identity Bridge, Dual `ProgressStore` & Sequential Unlocking FSM

### 6.1 HMAC-Signed `X-Learner-Id` Forwarding (`web/src/app/api/rag/[...path]/route.ts` & `ragbot/server.py`)

- **BFF (`web/src/app/api/rag/[...path]/route.ts`)**:
  - Strip any incoming `x-learner-id` and `x-learner-sig` headers from the browser request (never trust client-supplied identity headers!).
  - When `isAuthEnforced()` (`RAGBOT_OFFLINE !== "1"`):
    - Call `const { user } = await withAuth();` → return 401 if `!user`.
    - Set `headers.set("x-learner-id", user.id)`.
    - If `process.env.RAGBOT_BFF_HMAC_SECRET` is set (non-empty), compute `crypto.createHmac("sha256", secret).update(user.id).digest("hex")` and set `headers.set("x-learner-sig", sig)`.
  - When `isOfflineAuthBypassEnabled()` (`RAGBOT_OFFLINE === "1"`):
    - Set `headers.set("x-learner-id", "offline-learner")`.
- **FastAPI (`ragbot/server.py` & `ragbot/config.py`)**:
  - Add `database_url: str | None = None` (`DATABASE_URL`) and `bff_hmac_secret: str | None = None` (`RAGBOT_BFF_HMAC_SECRET`) to `Settings`.
  - Helper `resolve_request_learner_id(request: Request, settings: Settings, fallback: str | None = None) -> str`:
    - Reads `X-Learner-Id` header.
    - If `not settings.offline` and `settings.bff_hmac_secret`:
      - Requires both `X-Learner-Id` and valid `X-Learner-Sig` (`hmac.compare_digest`); raises HTTP 401 (`"Invalid learner identity signature."`) otherwise.
    - Else (offline or local dev without secret): returns header `X-Learner-Id` if valid, else `fallback` if provided, else `DEFAULT_LEARNER_ID` (`"default"`).

### 6.2 Dual `ProgressStore` Protocol (`ragbot/course/storage.py`)

```python
class ProgressStore(Protocol):
    @property
    def backend_name(self) -> Literal["sqlite", "postgres"]: ...
    def load(self, learner_id: str = DEFAULT_LEARNER_ID) -> LearnerCourseState: ...
    def save(self, learner_id: str, state: LearnerCourseState) -> LearnerCourseState: ...
```

- **`SQLiteStateStore`**: keeps exact existing SQLite implementation (`backend_name = "sqlite"`).
- **`PostgresStateStore`**:
  - Uses `psycopg` v3 (`psycopg[binary]>=3.2.0`) directly — **NO SQLAlchemy / ORM**.
  - Accepts `dsn: str` and optional `connect_fn` factory (for zero-network unit testing with a fake connection/cursor!).
  - Idempotent `CREATE TABLE IF NOT EXISTS learner_state (learner_id TEXT PRIMARY KEY, state_json JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL)`.
  - Atomic `INSERT INTO learner_state (learner_id, state_json, updated_at) VALUES (%s, %s::jsonb, %s) ON CONFLICT (learner_id) DO UPDATE SET state_json = EXCLUDED.state_json, updated_at = EXCLUDED.updated_at`.
  - Unreadable/corrupt JSON logs a `logfire.warn` and returns fresh `LearnerCourseState(learner_id=key)`.
- **`open_state_store(settings: Settings) -> ProgressStore | None`**:
  1. If `settings.database_url` and `not settings.offline` → `PostgresStateStore(settings.database_url)`.
  2. Else if `settings.state_db_path` → `SQLiteStateStore(settings.state_db_path)`.
  3. Else → `None` (stateless; browser `localStorage` fallback).

### 6.3 Sequential 1→7 Unlocking FSM & `unlock_all_mode` (`ragbot/course/models.py` & `ragbot/course/state.py`)

- Add `unlock_all_mode: bool = False` to `LearnerCourseState`.
- Add frozen Pydantic models to `ragbot/course/models.py`:
  - `LessonUnlockStatus(lesson_id: str, course_slug: str, order: int, unlocked: bool, mastered: bool, status: LessonStatus, lock_reason: str | None = None)`
  - `CourseUnlockStatus(slug: str, code: str, title: str, order: int, unlocked: bool, completed: bool, mastered_lessons: int, total_lessons: int, next_lesson_id: str | None, lock_reason: str | None = None, lessons: tuple[LessonUnlockStatus, ...])`
  - `CourseJourneySummary(learner_id: str, unlock_all_mode: bool, mastered_lessons: int, total_lessons: int, completed_courses: int, total_courses: int, recommended_lesson_id: str | None, all_courses_completed: bool, courses: tuple[CourseUnlockStatus, ...])`
- Add pure functions to `ragbot/course/state.py`:
  - `set_unlock_all_mode(state: LearnerCourseState, enabled: bool) -> LearnerCourseState`
  - `is_lesson_unlocked(state: LearnerCourseState, lesson: LessonSpec, courses: Sequence[CourseSpec]) -> tuple[bool, str | None]`:
    - `True, None` if `state.unlock_all_mode` is `True`.
    - `True, None` if `lesson.id` already has progress with `status != "not_started"` or `mastered == True`.
    - `True, None` if `lesson` is Course 1 Lesson 1 (`order == 1` of first course).
    - `True, None` if all `lesson.prerequisites` have `mastered == True` in `state.lessons`.
    - Otherwise `False, f"Pass '{prereq_title}' (>= 75%) or enable Unlock All to start this lesson."`.
  - `course_journey(state: LearnerCourseState, courses: Sequence[CourseSpec]) -> CourseJourneySummary`

---

## §7. HTTP, SSE & A2UI Action Wire Contract

### 7.1 Endpoints (`ragbot/server.py`)

All v1 routes remain intact. New/extended routes:

| Method & Path | Request | Response |
| --- | --- | --- |
| `GET /api/course/journey` | Optional `?learner_id=` (overridden by `X-Learner-Id`) | `{ "journey": CourseJourneySummary, "state": LearnerCourseState, "persisted": bool, "storage_backend": "sqlite" \| "postgres" \| "none" }` |
| `POST /api/course/preferences` | `{ "unlock_all_mode": bool, "session_state"?: LearnerCourseState }` | `{ "state": LearnerCourseState, "journey": CourseJourneySummary, "persisted": bool }` |
| `GET /api/course/progress` | Uses `resolve_request_learner_id` | `{ "state": LearnerCourseState, "journey": CourseJourneySummary, "persisted": bool, "storage_backend": str }` |
| `POST /api/course/progress` | `{ "state": LearnerCourseState, "learner_id"?: str }` | Saves under resolved `learner_id`, returns `{ "state", "journey", "persisted" }` |
| `POST /api/course/lessons/{lesson_id}/turn` | `action` accepts `"welcome_lesson" \| "start_step" \| "user_message" \| "widget_interaction" \| "still_confused" \| "advance_step" \| "remediate"` | SSE stream (see §7.2) + auto-persists updated state to `ProgressStore` if configured |

### 7.2 Upgraded Lesson-Turn SSE Event Sequence

```text
event: phase           data: {"phase": "retrieving"}
event: phase           data: {"phase": "reranking"}
event: phase           data: {"phase": "generating"}
event: answer_delta    data: {"delta": "Welcome to Accounting — "}       # 1..N incremental token frames
event: lesson_state    data: {"lesson_id": "...", ..., "state": {...}, "journey": {...}}
event: answer          data: {"answer": "...", "used_excerpt_numbers": [...], "confusion_detected": bool, ...}
event: sources         data: {"sources": [...]}
event: a2ui            data: {"surfaceId": "sources-surface", "messages": [...]}
event: phase           data: {"phase": "composing_ui"}
event: adaptive_widget data: {"triggered": true, "reason": "...", "simplification_angle": "analogy_map", "previous_widget": "ValuationCalculator", "widget": "ConceptBreakdownMap"}   # emitted when adaptive swap triggered
event: a2ui            data: {"surfaceId": "widgets-surface", "messages": [...]}
event: done            data: {}
```

**Critical v2 Rule (`ragbot/course/service.py`)**:
- When `action == "welcome_lesson"`: idempotently starts the lesson (`start_lesson`), focuses Step 1 (or the active step if already in progress), enforces unlock check (`409` if locked and not `unlock_all_mode`), and streams the warm welcome + Step 1 teaching + interactive widget.
- When `action == "still_confused"` OR `tutor_turn.output.confusion_detected` OR `tutor_turn.output.adaptive_widget is not None`:
  - `CourseOrchestrator` **lifts the v1 hardcoded step-widget lock** and passes `target_widget = widget_target(directive.widget, directive.calculator_preset)` to `a2ui_widget_composer_agent` (and offline builder), emits `event: adaptive_widget`, and validates that the composed surface renders `directive.widget` cleanly under STRICT A2UI validation.

### 7.3 Extended A2UI Action Contract (`ragbot/a2ui_contract.py`)

Add `"request_simpler_widget"` as the 10th action in `ACTION_NAMES` (`COURSE_ACTION_NAMES` becomes `ACTION_NAMES[4:]`, 6 course actions). `handle_a2ui_action` maps `"request_simpler_widget"` to `course_action: {"type": "still_confused", "lesson_id": ..., "step_id": ..., "focus_concept": ...}`.

---

## §8. 17 Colorful Pure-SVG Interactive A2UI v1.0 Widgets

Keep all 14 v1 widgets and add **3 new beginner-first pure-SVG widgets** to `catalog/damodaran_catalog.json`, `ragbot/a2ui_contract.py`, `ragbot/a2ui_composer.py`, `ragbot/ai/offline_models.py`, `web/src/lib/a2ui/schemas.ts`, `web/src/lib/a2ui/catalog.tsx`, and `web/src/components/widgets/`:

### 8.1 Widget #15: `ConceptBreakdownMap` (Primary Confusion-Breaker)
- **Purpose**: Breaks any intimidating finance concept into a colorful, clickable 3-to-5 node visual cause-and-effect map with a plain-English everyday analogy.
- **Props**:
  - `title: string`
  - `centralConcept: string`
  - `plainEnglishAnalogy: string` (e.g., *"Think of WACC like the average interest rate on a coffee shop funded by both your savings and a bank loan."*)
  - `nodes: Array<{ id: string; label: string; role: "input" | "driver" | "output" | "pitfall"; plainExplanation: string; formulaSnippet?: string }>` (3..5 nodes)
  - `edges: Array<{ from: string; to: string; relationship: string }>` (2..6 edges; every `from`/`to` validated against `nodes[].id`)
  - `tryThisPrompt?: string`
  - `sourceChunkId: string`
- **Visual & Interaction**: Responsive SVG layered flow (`viewBox="0 0 720 260"`) with rounded semantic cards (`--fin-emerald` inputs, `--fin-amber` drivers, `--fin-indigo` outputs, `--fin-rose` pitfalls) and directional arrows. Clicking any node highlights connected edges, opens a plain-English detail strip below the SVG, and dispatches `report_widget_interaction` (`interaction_type: "stage_select"`).

### 8.2 Widget #16: `DistributionChart` (Statistics, Risk, Tails & Uncertainty)
- **Purpose**: Makes mean, median, standard deviation, skewness, fat tails, and risk probability intuitive with live sliders.
- **Props**:
  - `title: string`
  - `subtitle?: string`
  - `preset: "normal" | "fat_tails" | "skewed_right" | "skewed_left"`
  - `mean: number`
  - `stdDev: number` (`> 0`)
  - `skewness?: number` (`-2..2`, default `0`)
  - `unit?: string` (e.g., `"%"`)
  - `highlightLabel?: string`
  - `assumptionsNote?: string`
  - `sourceChunkId: string`
- **Visual & Interaction**: Responsive SVG density curve (`viewBox="0 0 680 260"`) using pure TypeScript math (Gaussian / Student-t fat-tail / skew-normal approximation), shaded ±1σ band (emerald) and tail-risk zone (rose), mean vs. median vertical markers. Interactive sliders for **Mean**, **Spread (σ)**, and **Skewness / Fat Tails** recompute the SVG curve at 60fps and dispatch `report_widget_interaction` (`interaction_type: "slider_change"`).

### 8.3 Widget #17: `CompoundGrowthVisualizer` (TVM, Discounting, Growth & Rule of 72)
- **Purpose**: Lets beginners *see* exponential compounding vs. present-value discounting visually.
- **Props**:
  - `title: string`
  - `subtitle?: string`
  - `mode: "future_value" | "present_value" | "compare_rates"`
  - `principal: number` (`> 0`)
  - `annualRatePct: number` (`0..40`)
  - `years: number` (`1..40`)
  - `compareRatePct?: number`
  - `currency?: string` (default `"$"`)
  - `assumptionsNote?: string`
  - `sourceChunkId: string`
- **Visual & Interaction**: Responsive SVG stacked area/bar growth chart (`viewBox="0 0 680 260"`) separating Original Principal (slate/indigo) from Compounded Growth / Discount Erosion (emerald/amber), plus live **Ending Value / Present Value**, **Total Growth Multiple**, and **Doubling Time (~72 / r)** badges. Interactive sliders for **Starting Amount**, **Annual Rate (%)**, and **Years** recompute live and dispatch `report_widget_interaction` (`interaction_type: "slider_change"`).

### 8.4 Upgraded `SlideDeckViewer` (Real Manifest PNGs)
- Renders real Professor Damodaran slide PNGs served via `/api/rag/api/assets/<served_path>` with crisp image container, slide counter (`Slide 2 of 4`), clickable thumbnail strip, collapsible OCR/vision notes, and clean accessible `alt` text. Graceful text-card fallback ONLY if an image fails to load or no PNG exists.

---

## §9. Course-First Beginner Frontend UX (`web/src/`)

1. **7-Class Journey Map (`/learn` → `CourseJourneyView.tsx` & `CurriculumBoard.tsx`)**:
   - Displays all 7 courses in numbered sequence `01` → `07` with progress bars, mastered/total lesson counts, lock/unlock state, and a single clear primary button (**"Start Course 1: Accounting"** or **"Continue: Lesson N"**).
   - Header includes an accessible **"Unlock All / Jump Ahead"** toggle (`data-testid="unlock-all-toggle"`) backed by `POST /api/rag/api/course/preferences`.
   - Clicking any unlocked lesson navigates directly to `/learn/[lessonId]` (or opens it in the studio).
   - Secondary *"Free-Form Q&A"* link remains available in header without competing with the structured course path.
2. **Auto-Welcome Lesson Studio (`LessonStage.tsx` & `useCourseSession.ts`)**:
   - On entering a lesson with no messages yet, automatically triggers `POST /api/rag/api/course/lessons/{id}/turn` with `action: "welcome_lesson"` (protected by a React ref guard so React 19 StrictMode double-effect fires exactly once).
   - Renders streaming `answer_delta` tokens live with subtle typing cursor, transitioning cleanly to final Markdown + KaTeX.
   - Displays a visible **"I don't understand — show a simpler visual"** button (`data-testid="still-confused-btn"`) directly beneath the tutor message and in the composer bar. Clicking it sends `action: "still_confused"`, shows an **"Adapted Visual Breakdown"** pill (`data-testid="adaptive-widget-badge"`) with the tutor's reason, and smoothly swaps the right-hand widget pane to the newly composed simpler widget.
3. **Mastery & Course Progression Celebration (`CourseCompletionModal.tsx`)**:
   - Passing a lesson Mastery Test shows score badge, unlocked next lesson preview, and primary **"Next Lesson →"** button.
   - Completing a course's final lesson shows a course graduation banner (**"Accounting Complete! Next up: Statistics"**).
   - Completing Course 7 Lesson 5 shows the **7-Class Complete Celebration** summary across all 45 lessons.
4. **WorkOS Profile & Server Sync**:
   - `useCourseProgress` / `useCourseSession` fetches `GET /api/rag/api/course/journey` on mount, merges with `localStorage` if offline/stateless, and keeps `unlock_all_mode` + mastered lessons synced across reloads.

---

## §10. Strictly Ordered 9-PR Milestone Plan (`V2-M1` → `V2-M9`)

> **Subagent & Worktree Allocation Contract (Zero Deviation)**:
> Follow the EXACT subagent and worktree count listed for each milestone. Do **NOT** spawn subagents on 1-agent milestones. On parallel milestones (`V2-M5`, `V2-M6`, `V2-M7`), spawn ONLY the exact worktree subagents named below, merge their commits cleanly into the milestone branch, delete temporary worktrees, and run `./scripts/verify.sh` ONCE as lead before opening the PR.

| Milestone | Branch Name (Base: `course-v2`) | Agent / Worktree Budget | Primary Deliverable |
| --- | --- | --- | --- |
| **V2-M1** | `v2-m1-pydantic-ai-capabilities` | **1 agent (lead only), 0 worktrees** | Pydantic AI 2.80 Capabilities (`GroundingGuardrailCapability`, `PedagogyHooksCapability`, `AdaptiveConfusionCapability`), `AdaptiveWidgetDirective`, `stream_tutor_turn`, Logfire span helpers & `capfire` tests |
| **V2-M2** | `v2-m2-multimodal-unified-rag` | **1 agent (lead only), 0 worktrees** | `COURSE_CORPUS_MODULES` 7-course retrieval unions, `SlideImageIndex` linking 2,772 manifest PNGs + vision cache into `LocalCorpusRetriever` & `PineconeRetriever`, unified `postclass_loader` |
| **V2-M3** | `v2-m3-user-progress-store` | **1 agent (lead only), 0 worktrees** | HMAC-SHA256 BFF `X-Learner-Id` forwarding, `ProgressStore` Protocol (`SQLiteStateStore` + `PostgresStateStore` via `psycopg[binary]`), sequential 1→7 unlock FSM + `unlock_all_mode` |
| **V2-M4** | `v2-m4-adaptive-course-api` | **1 agent (lead only), 0 worktrees** | Auto-welcome (`welcome_lesson`), confusion-triggered dynamic widget swap (`still_confused`), `answer_delta` & `adaptive_widget` SSE events, `/api/course/journey`, `/api/course/preferences`, auto-persist |
| **V2-M5** | `v2-m5-seven-course-curriculum` | **Lead + 2 parallel worktree subagents** (A: Courses 1–3 [18 lessons]; B: Courses 4–7 [27 lessons]) | Canonical 7-course, 45-lesson curriculum in `ragbot/course/catalog.py` & `web/src/lib/curriculum/curriculum.ts`, retrieval & post-class verification tests |
| **V2-M6** | `v2-m6-a2ui-17-widgets` | **Lead + 3 parallel worktree subagents** (A: `ConceptBreakdownMap`; B: `DistributionChart`; C: `CompoundGrowthVisualizer`) | 17 A2UI v1.0 widgets (`damodaran_catalog.json`, `a2ui_contract.py`, `schemas.ts`, `catalog.tsx`), real PNG `SlideDeckViewer`, `test_contract_sync.py` |
| **V2-M7** | `v2-m7-course-first-studio-ui` | **Lead + 2 parallel worktree subagents** (A: 7-Class Journey Map + Unlock All + Completion Modal; B: Auto-Welcome Studio + `answer_delta` stream + `"I don't understand"` button) | Course-first beginner UX, live token streaming, confusion-breakout flow, WorkOS progress sync |
| **V2-M8** | `v2-m8-e2e-journey-audit` | **1 agent (lead only), 0 worktrees** | Full Playwright offline E2E journey test (auto-welcome -> slider -> confusion swaps to new visual -> fail/remediate/pass -> Lesson 2 unlocks -> Unlock All toggle -> reload persistence), live dry test, `README.md` update |
| **V2-M9** | `v2-m9-final-hardening` | **1 agent (lead only), 0 worktrees** | Backend coverage `>= 82%`, dark/light contrast & a11y audit on all 17 widgets, zero warnings, final clean `./scripts/verify.sh`, `PROGRESS.md` completion |

### Detailed Acceptance Criteria Per Milestone

#### `V2-M1`: Pydantic AI 2.80 Capabilities, Confusion Detection & Streaming (`v2-m1-pydantic-ai-capabilities`)
- **Subagents**: 1 agent (lead only), 0 worktrees.
- **Files**: `ragbot/ai/capabilities.py` [NEW], `ragbot/ai/schemas.py`, `ragbot/ai/deps.py`, `ragbot/ai/agents.py`, `ragbot/ai/offline_models.py`, `ragbot/observability.py`, `tests/test_ai_capabilities.py` [NEW].
- **Acceptance Criteria**:
  - All 3 `AbstractCapability` subclasses attached to `finance_tutor_agent`.
  - `detect_confusion` and `select_simplifying_widget` are 100% deterministic and unit-tested across all 4 triggers.
  - `stream_tutor_turn` uses `async with finance_tutor_agent.run_stream_events(...) as events:` and yields `>= 2` non-empty `delta` chunks plus final `TutorTurn` in offline mode AND with `TestModel`.
  - `capfire` tests prove `finance_tutor_agent` spans emit `pedagogy.action`, `pedagogy.confusion_detected`, `pedagogy.adapted_widget`, and `CHUNK_ID_ATTRIBUTES` remain unredacted.
  - Zero network calls (`tests/test_offline_guard.py` + `tests/test_live_mode_dry.py` pass).

#### `V2-M2`: Unified Multi-Modal RAG & Slide PNG Linker (`v2-m2-multimodal-unified-rag`)
- **Subagents**: 1 agent (lead only), 0 worktrees.
- **Files**: `ragbot/filters.py`, `ragbot/retrieval/slide_linker.py` [NEW], `ragbot/retrieval/local.py`, `ragbot/retrieval/pinecone.py`, `ragbot/course/postclass_loader.py`, `tests/test_slide_linker.py` [NEW].
- **Acceptance Criteria**:
  - `COURSE_CORPUS_MODULES` covers all 7 unified course slugs without altering `MODULE_MAP` (13 entries preserved).
  - `SlideImageIndex` links manifest rows + `page_start..page_end` to real PNGs whenever `assets/` is present on disk (verified deterministically in CI via `tmp_path` fixtures with synthetic PNGs + manifest rows) AND degrades gracefully with zero errors when `assets/` is absent (CI / fresh clone / Vercel).
  - Cached entries in `.ragbot-cache/image-descriptions.jsonl` are searchable as `source_kind="image"` in `LocalCorpusRetriever` (tested via `tmp_path` fixtures).
  - `postclass_loader` resolves unified slugs (`"corporate-finance"` -> 152 keyed items, `"valuation"` -> 112 keyed items).

#### `V2-M3`: WorkOS HMAC Identity, Dual `ProgressStore` & Sequential Unlocking FSM (`v2-m3-user-progress-store`)
- **Subagents**: 1 agent (lead only), 0 worktrees.
- **Files**: `pyproject.toml`, `uv.lock`, `ragbot/config.py`, `ragbot/course/models.py`, `ragbot/course/storage.py`, `ragbot/course/state.py`, `ragbot/server.py`, `web/src/app/api/rag/[...path]/route.ts`, `web/src/app/api/rag/[...path]/route.test.ts`, `tests/test_progress_store.py` [NEW].
- **Acceptance Criteria**:
  - `pyproject.toml` adds ONLY `psycopg[binary]>=3.2.0` (verified by `uv lock` and CI `guardrails`).
  - `ProgressStore` protocol satisfied by both `SQLiteStateStore` and `PostgresStateStore` (Postgres tested offline with a fake psycopg connection/cursor implementing upsert, load, corrupt-JSON recovery, and connection error handling).
  - Next.js BFF strips client-supplied `X-Learner-Id`/`X-Learner-Sig`, forwards signed `user.id` when auth enforced, and `"offline-learner"` when offline.
  - FastAPI rejects forged/missing signatures with HTTP 401 when live + `RAGBOT_BFF_HMAC_SECRET` set.
  - `course_journey` and `is_lesson_unlocked` deterministically enforce Course 1→7 & Lesson 1→N unlocking and respect `unlock_all_mode`.

#### `V2-M4`: Adaptive Course API, Auto-Welcome & Streaming SSE (`v2-m4-adaptive-course-api`)
- **Subagents**: 1 agent (lead only), 0 worktrees.
- **Files**: `ragbot/a2ui_contract.py`, `ragbot/a2ui_composer.py`, `ragbot/course/models.py`, `ragbot/course/service.py`, `ragbot/server.py`, `ragbot/ai/offline_models.py`, `tests/test_adaptive_course_api.py` [NEW], `tests/test_contract_sync.py` (action count sync), `web/src/lib/a2ui/schemas.ts` (add `request_simpler_widget` action name so contract sync stays green!).
- **Acceptance Criteria**:
  - `POST /api/course/lessons/{id}/turn` supports `welcome_lesson` and `still_confused`, streams `answer_delta` frames before `answer`, emits `adaptive_widget` event and dynamically swaps the A2UI widget whenever confusion is detected (no longer blocked by hardcoded step widget lock!).
  - `GET /api/course/journey` and `POST /api/course/preferences` work end-to-end and auto-persist when `ProgressStore` is configured.
  - Attempting to start a locked lesson with `unlock_all_mode=False` returns HTTP 409; enabling `unlock_all_mode=True` unlocks it immediately.

#### `V2-M5`: Canonical 7-Course, 45-Lesson Curriculum (`v2-m5-seven-course-curriculum`)
- **Subagents**: **Lead + exactly 2 parallel worktree subagents**:
  - **Worktree Subagent A**: Draft Python + TS specs for Courses 1–3 (`accounting`, `statistics`, `foundations-of-finance` — 18 lessons) in isolated data modules/files.
  - **Worktree Subagent B**: Draft Python + TS specs for Courses 4–7 (`corporate-finance`, `valuation`, `investment-philosophies`, `corporate-life-cycle` — 27 lessons) in isolated data modules/files.
  - **Lead**: Merges both branches into `v2-m5-seven-course-curriculum`, removes worktrees, wires `ragbot/course/catalog.py` + `web/src/lib/curriculum/curriculum.ts`, updates affected existing 13-course assertions in `tests/test_course_catalog.py` & `web/src/lib/curriculum/curriculum.test.ts`, adds `tests/test_seven_course_curriculum.py`, and verifies via `./scripts/verify.sh`.
- **Note**: In `V2-M5`, map steps targeting the 3 upcoming `V2-M6` widgets temporarily OR keep `V2-M5` using the 14 existing widgets and swap those steps to the 3 new widgets (`ConceptBreakdownMap`, `DistributionChart`, `CompoundGrowthVisualizer`) in `V2-M6`! **REQUIRED RULE**: To guarantee `V2-M5` CI is 100% green before `V2-M6` adds the 3 new widgets, in `V2-M5` assign valid existing v14 widgets (`FormulaBreakdownCard`, `FinancialComparisonTable`, `CashFlowTimelineChart`) to those steps with `# V2-M6: ConceptBreakdownMap|DistributionChart|CompoundGrowthVisualizer` comments, and flip them to the 3 new widgets inside `V2-M6`!
- **Acceptance Criteria**:
  - Exactly 7 courses (`order` 1..7), 45 lessons, 155–175 concept steps, exact slugs/titles from §5.2.
  - `tests/test_seven_course_curriculum.py` runs `LocalCorpusRetriever` against EVERY SINGLE step's `retrieval_query` under its unified course scope and asserts `>= 2` grounded chunks returned per step!
  - Every `postclass_sessions` key in Courses 1–6 resolves to `>= 1` real keyed post-class MCQ in `postclass_loader`.
  - Backend & frontend curriculum counts/IDs/titles match 100%.

#### `V2-M6`: A2UI v1.0 17-Widget Expansion & Real Slide PNG Viewer (`v2-m6-a2ui-17-widgets`)
- **Subagents**: **Lead + exactly 3 parallel worktree subagents**:
  - **Worktree Subagent A**: Build `web/src/components/widgets/ConceptBreakdownMap.tsx` + `ConceptBreakdownMap.test.tsx`.
  - **Worktree Subagent B**: Build `web/src/components/widgets/DistributionChart.tsx` + `DistributionChart.test.tsx`.
  - **Worktree Subagent C**: Build `web/src/components/widgets/CompoundGrowthVisualizer.tsx` + `CompoundGrowthVisualizer.test.tsx`.
  - **Lead**: Merges all 3 worktrees, updates `catalog/damodaran_catalog.json`, `ragbot/a2ui_contract.py`, `ragbot/a2ui_composer.py`, `ragbot/ai/offline_models.py`, `ragbot/course/catalog.py` (flips the `# V2-M6:` step targets to the 3 new widgets), `web/src/lib/a2ui/schemas.ts`, `web/src/lib/a2ui/catalog.tsx`, `web/src/components/widgets/index.ts`, upgrades `SlideDeckViewer.tsx` to render real manifest PNGs + thumbnails, updates `tests/test_contract_sync.py`, and verifies via `./scripts/verify.sh`.
- **Acceptance Criteria**:
  - `WIDGET_NAMES` has exact length 17 across JSON catalog, Python contract, and TS schemas.
  - All 3 new widgets are 100% pure responsive SVG, keyboard-accessible, emit `report_widget_interaction`, and have dedicated Vitest unit tests.
  - `SlideDeckViewer` renders real `/api/rag/api/assets/...` PNGs on slide lessons offline and live.

#### `V2-M7`: Course-First Beginner Studio UI (`v2-m7-course-first-studio-ui`)
- **Subagents**: **Lead + exactly 2 parallel worktree subagents**:
  - **Worktree Subagent A**: Build `CourseJourneyView.tsx` (+ test), `CourseCompletionModal.tsx`, update `CurriculumBoard.tsx` & `LandingPage.tsx` for the 7-class sequential journey + `Unlock All` toggle.
  - **Worktree Subagent B**: Upgrade `web/src/lib/a2ui/sse.ts`, `useCourseSession.ts`, and `LessonStage.tsx` for auto-welcome on lesson open, live `answer_delta` streaming, `"I don't understand — show a simpler visual"` button (`still_confused`), and `"Adapted Visual Breakdown"` badge (`adaptive_widget`).
  - **Lead**: Integrates both worktrees cleanly, verifies zero `runtime`/`dynamic` Next.js 16 exports, ensures WorkOS `AuthNavControl` stays intact, and verifies via `./scripts/verify.sh`.
- **Acceptance Criteria**:
  - Opening an unstarted lesson immediately triggers `welcome_lesson` without requiring a manual "Start Lesson" click.
  - Clicking `data-testid="still-confused-btn"` streams an adaptive explanation + renders a newly adapted visual widget with `data-testid="adaptive-widget-badge"`.
  - Toggling `data-testid="unlock-all-toggle"` calls `POST /api/rag/api/course/preferences` and unlocks all 7 classes / 45 lessons immediately.

#### `V2-M8`: Full Playwright Offline E2E Journey Audit (`v2-m8-e2e-journey-audit`)
- **Subagents**: 1 agent (lead only), 0 worktrees.
- **Files**: `web/e2e/course-flow.spec.ts`, `tests/test_live_mode_dry.py`, `README.md`.
- **Acceptance Criteria**:
  - Playwright Chromium E2E test (`RAGBOT_OFFLINE=1` + temp `RAGBOT_STATE_DB`) proves end-to-end:
    1. `/learn` renders all 7 courses (`ACC-101`..`CLC-501`) with Course 1 Lesson 1 unlocked and Course 2 locked.
    2. Opening Course 1 Lesson 1 auto-welcomes with streamed tutor greeting + colorful interactive widget.
    3. Clicking `"I don't understand"` triggers `adaptive_widget` and renders `ConceptBreakdownMap` (or simpler visual) with badge.
    4. Completing steps → taking Mastery Test → failing triggers remediation → passing (`>= 75%`) marks Lesson 1 mastered and unlocks Lesson 2.
    5. Reloading browser preserves mastered Lesson 1 & unlocked Lesson 2 from backend SQLite store.
    6. Toggling `"Unlock All"` immediately unlocks Course 7 (`The Corporate Life Cycle`).
  - `tests/test_live_mode_dry.py` verifies DeepSeek-V4.1-Flash + LithosAI + `PostgresStateStore` dry wiring with zero outbound network calls.

#### `V2-M9`: Final Hardening & Sign-Off (`v2-m9-final-hardening`)
- **Subagents**: 1 agent (lead only), 0 worktrees.
- **Files**: Targeted test/a11y/coverage polish + `PROGRESS.md`.
- **Acceptance Criteria**:
  - Backend coverage `>= 82%` (`pytest -m "not live" --cov=ragbot --cov-fail-under=82`).
  - All 17 widgets pass dark/light theme contrast & ARIA attribute checks.
  - Zero ruff/mypy/eslint/tsc warnings; 100% green `./scripts/verify.sh` and GitHub Actions CI.
  - `PROGRESS.md` marks `V2-M1`..`V2-M9` `done`.

---

## §11. CI Quality Gates & Human-Only Post-M9 Live Activation Checklist

### 11.1 5-Job PR CI Pipeline (`.github/workflows/ci.yml`)
Every PR targeting `course-v2` runs 5 zero-spend (`RAGBOT_OFFLINE=1`) jobs:
1. **`guardrails`**: `vercel.json` deploy lock (on `course-v2`), no tracked `.env`, banned dependency scanner (`pyproject.toml` + `web/package.json` + `zod` 3.x check), `a2ui-agent-sdk` catalog load, `PROGRESS.md` integrity.
2. **`pydantic-ai-framework`**: Dedicated gate verifying Pydantic AI 2.80 agents, capabilities, hooks, `ModelRetry` output validators, `TestModel`/`FunctionModel` determinism, `capfire` Logfire traces & chunk-ID scrubbing exemption, zero-network isolation, and live DeepSeek/LithosAI dry-wiring.
3. **`python-quality`**: `ruff check`, `ruff format --check`, `mypy ragbot`, full `pytest -m "not live" --cov=ragbot` (`>= 80%` during M1–M8, auto-tightening to `>= 82%` once `V2-M9` is marked `done`), contract sync, and 7-course retrieval coverage.
4. **`web-quality`**: `pnpm typecheck`, `pnpm lint`, `vitest run --maxWorkers=2`, `pnpm build`.
5. **`offline-integration-e2e`**: Starts offline FastAPI with temp `RAGBOT_STATE_DB`, validates `/health`, `/api/corpus/facets` (13 modules), `/api/course/catalog` (13 pre-`V2-M5`, strictly 7 courses / 45 lessons from `V2-M5` onward), `/api/course/progress` SQLite persistence roundtrip, and full Playwright Chromium E2E suite.

### 11.2 Manual Live Evaluation (`.github/workflows/live-eval.yml`)
Triggered **only** manually via `workflow_dispatch` with repository secrets (`LITHOSAI_API_KEY`, `PINECONE_API_KEY`). Runs live DeepSeek-V4.1-Flash + Pinecone smoke & groundedness evals without ever spending tokens on PRs.

### 11.3 Human-Only Post-`V2-M9` Activation Checklist (Never Run by Autonomous Agents)
1. Inspect final `course-v2` diff and merge `course-v2` → `main` via GitHub PR.
2. Remove `"git": { "deploymentEnabled": false }` from `vercel.json` on `main`.
3. Provision Neon Postgres database and configure production env vars in Vercel:
   - `LITHOSAI_API_KEY`, `PINECONE_API_KEY`, `LOGFIRE_TOKEN`, `DATABASE_URL`
   - `WORKOS_CLIENT_ID`, `WORKOS_COOKIE_PASSWORD`, `NEXT_PUBLIC_WORKOS_REDIRECT_URI`
   - `RAGBOT_BFF_HMAC_SECRET` (shared between `web` and `backend` Vercel services; generate with `openssl rand -hex 32`)
   - Ensure `RAGBOT_OFFLINE` is unset or `0`.
4. Trigger `.github/workflows/live-eval.yml` manually to confirm live DeepSeek-V4.1-Flash + Pinecone grounding quality.
