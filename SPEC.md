# SPEC.md — Diversified: Structured Interactive Finance Course Platform

> **Status**: Authoritative, zero-ambiguity engineering specification.
> **Execution target**: Unattended autonomous implementation across **8 sequential CI-gated PRs (`M1`–`M8`)** targeting branch `oneit`.
> **Hard constraints**:
> 1. **Zero Vercel deploys** (`vercel.json` keeps `"git": { "deploymentEnabled": false }`; Vercel project `ragbot` has preview & git builds locked).
> 2. **Zero LithosAI / Pinecone API spend** during development, unit tests, integration tests, Playwright E2E, and CI (`RAGBOT_OFFLINE=1` with deterministic Pydantic AI `FunctionModel` + pure-Python BM25 `LocalCorpusRetriever` over the 10,503 committed chunks in `prepared/`).
> 3. **Zero scope invention**: every module, schema, widget, formula, endpoint, color token, test, and PR boundary is defined below.

---

## 1. Mission, System Architecture & Hard Non-Goals

### 1.1 Product Vision

Transform `ragbot` / **Diversified** from a stateless Q&A prototype into a **structured, flow-state interactive finance course** grounded strictly in Prof. Aswath Damodaran's 13-module corpus (`4,499` slide/post-class chunks + `6,004` lecture transcript chunks + `212` post-class test/solution docs already committed in `prepared/`).

Every learner experiences a crisp, patient, guided loop:
1. **Pick Track & Course** (3 Tracks, 13 Courses mapped 1:1 to `ragbot/filters.py:MODULE_MAP`, 52 structured multi-step lessons).
2. **Enter Flow-State Lesson Studio**:
   - Each lesson progresses through **3–4 ordered Concept Steps** followed by a **Graded End-of-Lesson Mastery Test** (4–5 questions, pass threshold `>= 75%`).
   - On each Concept Step, the **Pydantic AI Tutor** patiently explains the concept from grounded course excerpts and renders a **vibrant, colorful, self-explanatory interactive A2UI v1.0 widget** on the right stage (live slider calculator, interactive SVG cash-flow timeline, WACC/capital-structure U-curve, financial statement waterfall bridge, sensitivity heatmap, lifecycle map, formula breakdown, slide deck, or checkpoint quiz).
   - Every interactive widget includes a plain-English *"How to read this"* cue, a guided *"Try this experiment"* prompt, live baseline deltas, and a **"Share with Tutor →"** interaction bar.
   - When the learner moves sliders, toggles scenarios, clicks a lifecycle stage, or answers a checkpoint, the widget emits a structured `WidgetInteractionEvent` (`report_widget_interaction`). The tutor inspects the learner's exact numbers/choices, explains *why* the result moved in plain finance intuition, and unlocks **"Next Concept →"**.
3. **Complete End-of-Lesson Mastery Test**:
   - Powered by real Damodaran post-class test/solution items where available (plus grounded corpus-derived items for lecture-only courses) and rendered inside the interactive `LessonAssessmentCard`.
   - Passing (`>= 75%`) awards a lesson mastery badge, updates local progress (plus optional SQLite store), and unlocks the next lesson.
   - Scoring `< 75%` generates a targeted, grounded **remediation plan** pointing directly back to the weak Concept Step(s) for a quick review + retake.

### 1.2 Target Repository Structure

Only create or modify files inside this exact tree:

```text
ragbot/
  ai/
    __init__.py
    provider.py          # Model factory: OpenAIChatModel + OpenAICompatibleProvider('lithosai') vs FunctionModel
    deps.py              # Typed Pydantic AI RunContext dependencies (TutorDeps, WidgetDeps, AssessmentDeps, EvalDeps)
    schemas.py           # Structured Pydantic v2 outputs for all 4 agents
    agents.py            # 4 named agents: finance_tutor_agent, a2ui_widget_composer_agent, lesson_assessment_agent, eval_grounding_judge_agent
    offline_models.py    # Deterministic zero-key FunctionModel implementations exercising all 14 widgets & 8 presets
  retrieval/
    __init__.py
    base.py              # Retriever Protocol + SearchResult dataclass
    local.py             # LocalCorpusRetriever: pure-Python BM25 + exact module/source_kind/doc_type filters over prepared/
    pinecone.py          # PineconeRetriever: existing hybrid dense+sparse+RRF+bge-reranker refactored behind Protocol
  course/
    __init__.py
    models.py            # Pydantic v2 models: CourseTrackSpec, CourseSpec, LessonSpec, ConceptStepSpec, AssessmentSpec, LearnerCourseState, WidgetInteractionEvent, etc.
    catalog.py           # Canonical 3-track, 13-course, 52-lesson curriculum graph grounded in MODULE_MAP & prepared/
    postclass_loader.py  # Deterministic parser extracting real post-class questions & solutions from prepared/chunks.jsonl
    state.py             # Pure deterministic Lesson FSM transitions, unlocking logic, mastery scoring (>=75%), remediation planner
    storage.py           # Optional stdlib sqlite3 state repository (active only when RAGBOT_STATE_DB is set)
    service.py           # CourseOrchestrator tying Retriever + Lesson FSM + Pydantic AI agents + Logfire spans together
  a2ui_contract.py       # Extended constants: 14 widget names, 8 calculator presets, 9 action names
  a2ui_composer.py       # Delegates widget composition to a2ui_widget_composer_agent; validates all 14 widgets & 8 presets
  answer.py              # Preserves ask() / ask_with_metadata() public API; delegates to Retriever + finance_tutor_agent
  config.py              # Adds RAGBOT_OFFLINE, RAGBOT_STATE_DB, offline_mode helper
  eval.py                # Delegates grounding judge to eval_grounding_judge_agent; supports offline eval
  observability.py       # Adds logfire.instrument_pydantic_ai() + course span attribute helpers; keeps CHUNK_ID_ATTRIBUTES
  server.py              # Preserves all 5 legacy endpoints; adds 6 /api/course/* endpoints
catalog/
  damodaran_catalog.json # A2UI v1.0 catalog expanded from 10 -> 14 custom widgets & 8 calculator presets
web/
  src/
    app/globals.css      # Adds semantic finance color tokens (light + dark) for colorful widgets
    lib/
      a2ui/schemas.ts    # Mirrors all 14 widgets, 8 presets, 9 actions, course SSE/API DTOs (Zod 3.x)
      a2ui/catalog.tsx   # Registers all 14 custom A2UI v1.0 widgets under STRICT_VALIDATION
      course/
        types.ts         # Frontend course/session/assessment/interaction types mirrored from Zod schemas
        api.ts           # Typed BFF client for /api/rag/api/course/*
        useCourseSession.ts # Flow-state lesson hook: SSE streaming, step progression, widget interaction bridge, assessment submission
      curriculum/
        curriculum.ts    # Synced metadata + helper lookups for all 13 courses & 52 lessons
        useCourseProgress.ts # Extended localStorage persistence + mastery scores + JSON export/import + optional server sync
      finance/
        calculators.ts   # Expanded from 5 -> 8 named presets + pure curves for SVG charts (cashflow timeline, capital structure curve, statement bridge)
    components/
      widgets/
        shared.tsx       # Upgraded colorful WidgetCard (color accent strip, domain badge, "How to read this", "Try this experiment", WidgetInteractionBar)
        CashFlowTimelineChart.tsx      # NEW pure-SVG interactive widget
        CapitalStructureCurveChart.tsx # NEW pure-SVG interactive widget
        FinancialStatementBridge.tsx   # NEW pure-SVG interactive widget
        LessonAssessmentCard.tsx       # NEW multi-question mastery exam widget
        (10 upgraded existing widgets)
        index.ts
      studio/
        LessonFlowRail.tsx       # NEW horizontal/collapsible concept step rail (Concept 1..N -> Mastery Test)
        WidgetInteractionBar.tsx # NEW inline "Share discovery with Tutor ->" telemetry strip
        LessonMasteryBanner.tsx  # NEW score ring, pass badge, remediation jump / next lesson CTA
        ProgressExportControls.tsx # NEW JSON progress export/import & reset controls
        WidgetStagePane.tsx      # Upgraded with flow-state context, interaction telemetry indicator, vibrant stage header
        SyllabusDrawer.tsx       # Upgraded with step-level progress & exam mastery badges
      workspace/
        RagWorkspace.tsx         # Dual-mode studio: Structured Course Flow (default when lesson selected) + Free-Form RAG Tutor
  e2e/
    course-flow.spec.ts          # Playwright offline end-to-end tests
  playwright.config.ts           # Deterministic 1-worker Playwright config spawning offline FastAPI + Next.js
tests/                           # Comprehensive pytest suite (unit + contract sync + capfire + FastAPI SSE)
```

### 1.3 Strict Dependency Allowlist

You may ONLY add these dependencies:
- **Python (`pyproject.toml` `[project].dependencies`)**:
  - `pydantic-ai-slim[openai,logfire]>=1.0.0` (verified compatible with Python 3.12+ and `logfire`)
- **Python (`[dependency-groups].dev`)**:
  - Already installed: `httpx>=0.29.0`, `mypy>=1.15.0`, `pytest`, `pytest-cov>=6.0.0`, `ruff>=0.11.0`
- **Web (`web/package.json` `devDependencies` — M8 only)**:
  - `@playwright/test`

**Banned additions**: Do NOT add `langchain`, `langgraph`, `crewai`, `autogen`, `sqlalchemy`, `alembic`, `redis`, `celery`, `rank-bm25`, `numpy`, `scipy`, `recharts`, `chart.js`, `d3`, `echarts`, `plotly`, `framer-motion`, `zustand`, `prisma`, `drizzle`, or `zod@4`. Keep `web/package.json` `zod` pinned to `^3.25.76`.

### 1.4 Hard Non-Goals (Anti-Overthinking Guardrails)

- Do NOT build a generic dynamic agent-spawning framework, meta-orchestrator, or custom DAG execution engine. Use the 4 explicit Pydantic AI agents and the deterministic Python FSM in `ragbot/course/state.py`.
- Do NOT require PostgreSQL, Neon, Redis, Docker, or any external cloud credential.
- Do NOT break or remove existing endpoints (`/health`, `/api/corpus/facets`, `/api/assets/{path}`, `/api/chat/stream`, `/api/a2ui/action`) or existing CLI commands (`ragbot ingest|ask|chat|eval|serve`).
- Do NOT touch `vercel.json` or trigger Vercel builds.

### 1.5 VPS Resource Budget (32 GB RAM, Modest CPU)

- Always run heavy checks sequentially via `./scripts/verify.sh`, which uses `flock` (Linux) / `lockf` (macOS) on `/tmp/ragbot-heavy.lock`.
- Cap frontend workers: `VITEST_MAX_WORKERS=2`, `NODE_OPTIONS="--max-old-space-size=4096"`.
- Playwright runs with `--workers=1` and `retries: 1` in CI.
- `LocalCorpusRetriever` loads `prepared/chunks.jsonl` + `prepared/transcripts/chunks.jsonl` once into an in-process cached index (`@functools.lru_cache(maxsize=2)` keyed by `corpus_root`) in `< 1.0s` using `< 80 MB` RAM.

---

## 2. Offline-First Runtime & Zero-Key Contract

### 2.1 Configuration (`ragbot/config.py`)

Add the following constants and `Settings` fields while preserving every existing field and default:
- `OFFLINE_ENV = "RAGBOT_OFFLINE"` — truthy values `{"1", "true", "yes", "on"}` (case-insensitive).
- `STATE_DB_ENV = "RAGBOT_STATE_DB"` — optional filesystem path to a local SQLite database for progress persistence (`None` by default = stateless API).
- Add to `Settings`:
  - `offline: bool = False` (read from `RAGBOT_OFFLINE`)
  - `state_db_path: Path | None = None` (read from `RAGBOT_STATE_DB`)
  - Helper property `is_offline(self) -> bool`: returns `self.offline`.
- **Backward compatibility rule**:
  - `require_keys(settings)` MUST still raise `MissingKeyError` when `settings.offline` is `False` and `PINECONE_API_KEY` or `LITHOSAI_API_KEY` is missing (preserving all existing unit tests!).
  - When `settings.offline` is `True`, `require_keys(settings)` returns immediately without raising, and `ragbot serve`, `ragbot ask`, `ragbot eval`, and all `/api/course/*` routes run completely offline using `LocalCorpusRetriever` and `OfflineModelRegistry`.
  - `/health` MUST include `"mode": "offline" if resolved.offline else "live"` alongside all existing keys (additive field, zero breaking change).

### 2.2 Retriever Protocol (`ragbot/retrieval/`)

Define a single clean `Retriever` protocol in `ragbot/retrieval/base.py`:

```python
from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Protocol

from ragbot.answer import RetrievedChunk


@dataclass(frozen=True)
class RetrievalResult:
    chunks: list[RetrievedChunk]
    dense_ids: tuple[str, ...] = ()
    sparse_ids: tuple[str, ...] = ()
    fused_ids: tuple[str, ...] = ()
    reranked_ids: tuple[str, ...] = ()
    backend: str = "local"


class Retriever(Protocol):
    def search(
        self,
        query: str,
        *,
        session_filters: Mapping[str, str | Sequence[str]] | None = None,
        doc_types: Sequence[str] | None = None,
        candidates: int = 50,
        top_n: int = 8,
    ) -> RetrievalResult: ...
```

#### `LocalCorpusRetriever` (`ragbot/retrieval/local.py`)
- Reads `prepared/chunks.jsonl` (`4,499` rows) and `prepared/transcripts/chunks.jsonl` (`6,004` rows) under `corpus_root`.
- **CRITICAL normalization**: Normalize raw `source_kind` using `SOURCE_KIND_TO_GLOSSARY = {"slides": "slide", "transcript": "transcript", "image": "image"}` (matching `ragbot/ingest.py`!) so `RetrievedChunk.source_kind` is ALWAYS one of `"slide" | "transcript" | "image"`.
- Also loads slide image metadata from `prepared/manifest.jsonl` + `.ragbot-cache/image-descriptions.jsonl` if present (non-fatal if absent), resolving `image_path` cleanly.
- **Scoring**: Pure-Python Okapi BM25 (`k1 = 1.5`, `b = 0.75`) over lowercase alphanumeric tokens with basic stopword removal and light plural stemming (drop trailing `s` on length `> 3`), plus a `+0.35` title/heading boost when query terms match `title` or `heading`.
- **Exact filtering**:
  - `session_filters["source_kind"]`: exact match on normalized `source_kind`.
  - `session_filters["module"]`: accepts either canonical slug (resolved via `MODULE_MAP`), single raw module string, or sequence of raw module strings.
  - `doc_types`: optional allowlist matching `chunk.doc_type` (e.g., `("slides", "session")` for lessons or `("test", "soln", "postclass")` for assessments).
- **Span emission**: Opens a `logfire.span("retrieval", backend="local", fetch_k=candidates)` recording `fused_ids` and `reranked_ids` (all exempt under `CHUNK_ID_ATTRIBUTES`).
- **Performance**: Cached per `corpus_root`; query latency `< 40 ms` across all 10,503 chunks.

#### `PineconeRetriever` (`ragbot/retrieval/pinecone.py`)
- Wraps the existing hybrid dense + sparse + RRF (`k=60`) + `bge-reranker-v2-m3` pipeline from `ragbot/answer.py` behind `Retriever` with identical error mapping (`IndexNotReadyError`, `RerankError`, `ProviderUnavailableError`, `AskError`).

---

## 3. Pydantic AI + Logfire Agent Framework (`ragbot/ai/`)

### 3.1 Provider Factory (`ragbot/ai/provider.py`)

Use official Pydantic AI 1.x provider abstractions (never roll custom OpenAI HTTP loops inside agents):

```python
from pydantic_ai.models import Model
from pydantic_ai.models.openai import OpenAIChatModel
from pydantic_ai.providers.openai import OpenAIProvider  # or OpenAICompatibleProvider per installed version
```

> **Implementation note for M1**: After running `uv add "pydantic-ai-slim[openai,logfire]>=1.0.0"`, verify via `uv run python -c "from pydantic_ai.providers.openai import OpenAIProvider; ..."` whether `OpenAICompatibleProvider` is exported from `pydantic_ai.providers.openai_compatible` or `pydantic_ai.providers.openai`. Prefer `OpenAICompatibleProvider(name="lithosai", base_url=LITHOSAI_BASE_URL, api_key=settings.lithosai_api_key)` if present in the installed version, else `OpenAIProvider(base_url=LITHOSAI_BASE_URL, api_key=settings.lithosai_api_key)`.

Factory contract:
- `build_model(settings: Settings, *, role: Literal["tutor", "widget", "assessment", "judge"]) -> Model`:
  - If `settings.offline`: returns the deterministic `FunctionModel` from `ragbot/ai/offline_models.py` for `role`. **Zero network calls.**
  - If not `settings.offline`: requires `settings.lithosai_api_key` and returns `OpenAIChatModel(settings.answer_model, provider=...)`.
- For live `tutor` calls, set `OpenAIChatModelSettings(max_tokens=MAX_OUTPUT_TOKENS, extra_body={"thinking": {"type": "enabled"}})`.
- For live `widget`, `assessment`, and `judge` calls, set `OpenAIChatModelSettings(max_tokens=COMPOSE_MAX_TOKENS, extra_body={"thinking": {"type": "disabled"}})` so JSON structured outputs never burn tokens on reasoning traces.

### 3.2 Typed Dependencies (`ragbot/ai/deps.py`)

```python
@dataclass(frozen=True)
class TutorDeps:
    settings: Settings
    retriever: Retriever
    chunks: tuple[RetrievedChunk, ...]
    lesson_context: LessonStepContext | None = None
    widget_interaction: WidgetInteractionEvent | None = None
    history: tuple[Turn, ...] = ()

@dataclass(frozen=True)
class WidgetDeps:
    settings: Settings
    question: str
    answer_text: str
    excerpts: tuple[RetrievedChunk, ...]
    target_widget: str | None = None
    guided_experiment: str | None = None

@dataclass(frozen=True)
class AssessmentDeps:
    settings: Settings
    lesson: LessonSpec
    excerpts: tuple[RetrievedChunk, ...]
    postclass_items: tuple[PostClassQuestionItem, ...] = ()

@dataclass(frozen=True)
class JudgeDeps:
    question: str
    answer_text: str
    excerpts: tuple[RetrievedChunk, ...]
```

### 3.3 The Four Named Pydantic AI Agents (`ragbot/ai/agents.py`)

Define **exactly 4** module-level Pydantic AI `Agent` instances with `defer_model_check=True` (so importing modules NEVER demands API keys):

1. **`finance_tutor_agent: Agent[TutorDeps, TutorTurnOutput]`**
   - `output_type = TutorTurnOutput` (`answer_markdown: str`, `used_excerpt_numbers: list[int]`, `is_refusal: bool`, `key_takeaway: str`, `next_action_hint: str`, `ready_to_advance: bool`, `recommended_widget: WidgetName | None`).
   - `@agent.instructions` injects:
     - Grounding rule: cite ONLY provided excerpts; refuse with exact `REFUSAL` string in free-form Q&A when evidence is missing.
     - Patient-tutor pedagogy when `deps.lesson_context` is present: explain intuitively step-by-step, define every acronym on first use, connect formulas to business intuition, and explicitly react to `deps.widget_interaction` (e.g., *"You raised the debt ratio from 25% to 55% — notice how the tax shield initially lowered WACC before rising distress risk pushed cost of debt up"*).
   - `@agent.tool` `fetch_additional_excerpts(ctx: RunContext[TutorDeps], query: str, module: str | None = None) -> str`: allows grounded lookup through `ctx.deps.retriever` (bounded to max 4 extra chunks, never mutating external state).
   - `@agent.output_validator`: validates every index in `used_excerpt_numbers` is within `1..len(ctx.deps.chunks)` (else `ModelRetry`), and ensures non-empty `answer_markdown`.

2. **`a2ui_widget_composer_agent: Agent[WidgetDeps, WidgetSurfaceOutput]`**
   - `output_type = WidgetSurfaceOutput` (`messages: list[dict[str, Any]]`, `widget_names: list[str]`).
   - `@agent.output_validator` runs the FULL A2UI v1.0 strict verification pipeline:
     - `_force_surface(messages)`
     - `validate_messages(messages)` (`STRICT_VALIDATION` against `BasicCatalog` + `damodaran_catalog.json`)
     - `_check_valuation_presets(messages)` (all 8 named presets + `custom`)
     - `_check_grounding(messages, excerpt_ids)` (every `sourceChunkId` / `sourceChunkIds` exists in `ctx.deps.excerpts`)
     - `_check_quiz_cards(messages)` & `_check_assessment_cards(messages)` & `_check_slide_urls(messages)`
     - Raises `ModelRetry(reason)` on failure (max `retries=2`), and `compose_widgets_surface` still guarantees never-raise fallback to `ExcerptComparisonPanel`.

3. **`lesson_assessment_agent: Agent[AssessmentDeps, GeneratedAssessment]`**
   - `output_type = GeneratedAssessment` (`lesson_id: str`, `title: str`, `pass_threshold: float`, `questions: list[AssessmentQuestion]`).
   - Mixes real Damodaran post-class items (`ctx.deps.postclass_items`) with grounded corpus checks into 4–5 graded questions (`kind: Literal["mcq", "numeric", "case_mcq"]`, `options`, `correct_option_id` or `expected_numeric` + `tolerance_pct`, `hint`, `explanation`, `remediation_step_id`, `source_chunk_id`).
   - `@agent.output_validator`: enforces `4 <= len(questions) <= 5`, valid `remediation_step_id` belonging to `ctx.deps.lesson`, valid `source_chunk_id` in `ctx.deps.excerpts`, valid `correct_option_id` for MCQs (else `ModelRetry`).

4. **`eval_grounding_judge_agent: Agent[JudgeDeps, GroundingVerdict]`**
   - `output_type = GroundingVerdict` (`grounded: bool`, `reason: str`).
   - Replaces raw OpenAI judge call in `ragbot/eval.py` while keeping `eval/golden_set.json` compatibility 100% intact.

### 3.4 Deterministic Offline `FunctionModel` Registry (`ragbot/ai/offline_models.py`)

When `RAGBOT_OFFLINE=1` (or in non-live tests), `OfflineModelRegistry` supplies Pydantic AI `FunctionModel` implementations that inspect the actual prompt/deps/chunks and return **rich, finance-accurate, schema-valid structured outputs** with **zero network calls**:
- **Tutor FunctionModel**: Synthesizes a clear, patient explanation quoting real sentences from the retrieved `prepared/` chunks, explicitly references any `WidgetInteractionEvent` (reporting the exact delta between previous and new widget inputs/outputs), returns valid `used_excerpt_numbers`, and sets `ready_to_advance=True` once the learner has engaged with the step or completed the guided experiment.
- **Widget FunctionModel**: Builds STRICT-valid A2UI v1.0 surfaces targeting `deps.target_widget` (or inferring from the question/lesson topic) so **every single one of the 14 widgets and all 8 `ValuationCalculator` presets** is genuinely producible and testable offline! Uses real chunk IDs from `deps.excerpts` so grounding validation passes 100%.
- **Assessment FunctionModel**: Builds 4–5 grounded questions from `deps.postclass_items` (when present for that course) and `deps.excerpts`, with real hints, grounded rationales, and valid `remediation_step_id`s.
- **Judge FunctionModel**: Deterministically verifies token overlap / grounding against `deps.excerpts` (refusal -> grounded, overlap >= threshold -> grounded).

### 3.5 Logfire Instrumentation (`ragbot/observability.py`)

- Update `configure_logfire(settings: Settings)` to call `logfire.instrument_pydantic_ai()` once (guarded by an idempotent module flag so multiple test runs don't duplicate hooks).
- Keep `send_to_logfire=settings.logfire_token_present and not settings.offline` so offline mode NEVER attempts to transmit spans.
- Extend `CHUNK_ID_ATTRIBUTES` with `{"source_chunk_id", "source_chunk_ids", "lesson_id", "step_id"}` so IDs containing `"session"` (e.g., `session2Atest.md#0000`) are never scrubbed.
- Standard course span names and attributes (asserted via `capfire` in tests):
  - `course.turn`: `course.slug`, `lesson.id`, `step.id`, `turn.action`, `backend.mode`, `has_widget_interaction`
  - `course.assessment.generate`: `course.slug`, `lesson.id`, `question_count`, `postclass_sourced_count`, `backend.mode`
  - `course.assessment.grade`: `course.slug`, `lesson.id`, `assessment.score`, `assessment.passed`, `remediation_step_count`
  - Preserve existing spans `ask`, `retrieval`, `rerank`, `generation`, `compose_widgets`, `ingest`, `vision`.

---

## 4. Canonical 13-Course Curriculum Graph, Post-Class Question Bank & Lesson FSM (`ragbot/course/`)

### 4.1 Curriculum Structure (`ragbot/course/catalog.py`)

Python (`ragbot/course/catalog.py`) is the **single source of truth** for the structured curriculum, covering **all 13 canonical modules** in `ragbot/filters.py:MODULE_MAP` across **3 Tracks**, totaling **52 structured multi-step lessons** (4 lessons per course):

| Track | Course Slug (`MODULE_MAP`) | Code | Lessons (4 per course) | Primary Interactive Widgets Exercised |
| --- | --- | --- | --- | --- |
| `foundations` | `accounting` | `ACC-101` | 1. Accounting vs. Financial Balance Sheet; 2. Accrual Earnings to Cash Flow Bridge; 3. Capitalizing R&D & Leases; 4. Ratios, ROIC & Statement Analysis | `FinancialStatementBridge`, `FinancialComparisonTable`, `FormulaBreakdownCard`, `ConceptQuizCard`, `LessonAssessmentCard` |
| `foundations` | `statistics` | `STAT-102` | 1. Return Distributions, Skewness & Fat Tails; 2. Linear Regression, Slope & R-Squared; 3. Covariance, Correlation & Portfolio Risk; 4. Statistical Noise in Market Data | `FinancialComparisonTable`, `FormulaBreakdownCard`, `SensitivityMatrix`, `SlideDeckViewer`, `LessonAssessmentCard` |
| `foundations` | `foundations-of-finance` | `FIN-103` | 1. Time Value of Money & Discounting (`tvm_pv_fv`); 2. Bond Pricing, Yield & Duration (`bond_valuation`); 3. Risk, Diversification & Market Risk; 4. CAPM, Risk-Free Rate & ERP (`capm_beta`) | `CashFlowTimelineChart`, `ValuationCalculator` (`tvm_pv_fv`, `bond_valuation`, `capm_beta`), `FormulaBreakdownCard`, `LessonAssessmentCard` |
| `corporate-finance` | `corporate-finance-online` | `CF-201` | 1. First Principles & Objective Function; 2. Hurdle Rates & WACC (`wacc`); 3. Synthetic Ratings & Default Spreads; 4. Project Returns: NPV & IRR (`npv_irr`) | `ValuationCalculator` (`wacc`, `npv_irr`), `CashFlowTimelineChart`, `SlideDeckViewer`, `LessonAssessmentCard` |
| `corporate-finance` | `corporate-life-cycle` | `CF-202` | 1. Six Stages of the Corporate Life Cycle; 2. Young Growth Firms & Narrative Risk; 3. Mature Cash Cows & Payout Policy; 4. Managing Corporate Decline Gracefully | `CorporateLifeCycleMap`, `FinancialComparisonTable`, `CashFlowTimelineChart`, `LessonAssessmentCard` |
| `corporate-finance` | `corporate-finance-mba-2025` | `CF-301` | 1. Debt vs. Equity Trade-Off (`debt_tradeoff`); 2. Cost-of-Capital Optimal Mix; 3. Designing Debt Maturity & Currency; 4. Dividends, Buybacks & Cash Returned | `CapitalStructureCurveChart`, `ValuationCalculator` (`debt_tradeoff`), `LectureVideoCard`, `LessonAssessmentCard` |
| `corporate-finance` | `corporate-finance-ug-2016` | `CF-204` | 1. Bottom-Up Betas & Operating Leverage (`capm_beta`); 2. Incremental Cash Flows & Side Costs; 3. Financing Choices & Hybrids; 4. Measuring Return on Equity & Capital | `ValuationCalculator` (`capm_beta`), `FinancialStatementBridge`, `LectureVideoCard`, `LessonAssessmentCard` |
| `corporate-finance` | `corporate-finance-exec-2016` | `CF-305` | 1. Excess Returns: ROIC vs. WACC; 2. Agency Costs & Governance; 3. Capital Allocation Under Uncertainty; 4. Four Levers of Intrinsic Value | `FormulaBreakdownCard`, `FinancialComparisonTable`, `SensitivityMatrix`, `LessonAssessmentCard` |
| `valuation-investing` | `valuation-online` | `VAL-301` | 1. DCF Architecture & WACC (`wacc`); 2. Cash Flows & Reinvestment (`fcff_reinvestment`); 3. Terminal Value & Sensitivity (`dcf_tv`); 4. Relative Valuation & Multiples | `ValuationCalculator` (`wacc`, `fcff_reinvestment`, `dcf_tv`), `CashFlowTimelineChart`, `SensitivityMatrix`, `FinancialStatementBridge`, `LessonAssessmentCard` |
| `valuation-investing` | `investment-philosophies` | `INV-302` | 1. Market Efficiency & Trading Costs; 2. Value Investing & Value Traps; 3. Growth, GARP & Momentum Evidence; 4. Arbitrage, Indexing & Choosing a Philosophy | `FinancialComparisonTable`, `ExcerptComparisonPanel`, `SlideDeckViewer`, `LessonAssessmentCard` |
| `valuation-investing` | `valuation-mba-2025` | `VAL-401` | 1. Narrative & Numbers Discipline; 2. Implied ERP & Country Risk Premia; 3. Loose Ends: Cash, Debt & Options; 4. Real Options & Hard-to-Value Firms | `FinancialStatementBridge`, `SensitivityMatrix`, `LectureVideoCard`, `LessonAssessmentCard` |
| `valuation-investing` | `valuation-ug-2025` | `VAL-304` | 1. Intrinsic Value vs. Market Price; 2. Fundamental Growth & Reinvestment (`fcff_reinvestment`); 3. Cyclical & Commodity Normalization; 4. Distressed Firms & Failure Risk | `ValuationCalculator` (`fcff_reinvestment`), `CashFlowTimelineChart`, `CorporateLifeCycleMap`, `LessonAssessmentCard` |
| `valuation-investing` | `standalone-videos` | `SEM-405` | 1. Inflation, Rates & Pricing Power; 2. Valuing Acquisitions, Control & Synergy; 3. Competitive Moats & Terminal Fade; 4. Market Bubbles & Macro Regimes | `SensitivityMatrix`, `ExcerptComparisonPanel`, `LectureVideoCard`, `LessonAssessmentCard` |

#### Lesson Blueprint Schema (`ragbot/course/models.py`)

Every `LessonSpec` MUST contain:
- `id: str` (stable slug, e.g., `"val-online-01-dcf-wacc"`)
- `course_slug: str` (must exist in `MODULE_MAP`)
- `order: int` (`1..4`)
- `title: str`, `summary: str`, `estimated_minutes: int`, `level: Literal["Introductory", "Core", "Advanced", "Seminar"]`
- `prerequisites: tuple[str, ...]` (prior lesson IDs within the course or track)
- `steps: tuple[ConceptStepSpec, ...]` (**3 to 4 ordered concept steps** per lesson):
  - `id: str` (e.g., `"{lesson_id}--s1"`)
  - `order: int` (`1..4`)
  - `title: str`
  - `learning_objective: str` (clear 1-sentence learner outcome)
  - `retrieval_query: str` (tuned query retrieving high-signal corpus passages)
  - `target_widget: WidgetName` (exact component name from the 14-widget catalog)
  - `calculator_preset: CalculatorPreset | None = None` (when `target_widget == "ValuationCalculator"`)
  - `guided_experiment: str` (specific hands-on prompt, e.g., *"Slide Debt Ratio from 20% to 60% and watch WACC hit its minimum before rising."*)
  - `key_takeaway: str`
  - `preferred_source_kind: SourceKind | None = None`
- `assessment: AssessmentBlueprint`:
  - `step_id: str` (`"{lesson_id}--exam"`)
  - `title: str`
  - `question_count: int` (`4` or `5`)
  - `pass_threshold: float = 0.75`
  - `postclass_sessions: tuple[str, ...]` (optional session tags like `("2A", "2B")` matching `prepared/chunks.jsonl` `session` values)
  - `topics: tuple[str, ...]`

### 4.2 Real Post-Class Question Bank Loader (`ragbot/course/postclass_loader.py`)

Deterministically parses `prepared/chunks.jsonl` rows where `doc_type in ("test", "soln", "postclass")`:
- Groups test chunks and solution chunks by `(canonical_module, session)`.
- Extracts numbered questions (`1.`, `2.`, ...) and lettered multiple-choice options (`a.`, `b.`, `c.`, `d.`, `e.`) plus matching solution text and answer letters (e.g., `**4. d. ...**`) into typed `PostClassQuestionItem` records carrying exact `source_chunk_id` and `solution_chunk_id`.
- Cached in memory (`@functools.lru_cache`). Must parse cleanly across the entire committed `prepared/chunks.jsonl` with zero exceptions and yield `>= 40` structured post-class items across modules that have post-class docs (`accounting`, `statistics`, `foundations-of-finance`, `corporate-finance-online`, `valuation-online`, `investment-philosophies`, `corporate-life-cycle`).

### 4.3 Deterministic Lesson State Machine (`ragbot/course/state.py`)

All course state transitions are **pure, deterministic functions** (no LLM decides unlocking or grading):

- `StepStatus = Literal["locked", "active", "interacted", "completed", "needs_review"]`
- `LessonStatus = Literal["not_started", "in_progress", "ready_for_exam", "passed", "needs_remediation"]`
- `WidgetInteractionEvent`:
  - `widget_name: WidgetName`
  - `interaction_type: Literal["slider_change", "scenario_select", "stage_select", "bridge_stage_click", "quiz_answer", "experiment_complete"]`
  - `summary: str` (human-readable summary of what learner did)
  - `inputs: dict[str, float | str | bool]`
  - `outputs: dict[str, float | str | None]`
  - `baseline_outputs: dict[str, float | str | None] = {}`
- **Transition rules**:
  1. Starting a lesson sets `steps[0]` to `"active"` and remaining concept steps + exam to `"locked"` (learners MAY also jump to any already-visited concept step, and clicking "Next Concept →" completes the active step and unlocks `steps[i+1]`).
  2. Receiving a `WidgetInteractionEvent` on active step `s` records `interaction_count += 1`, transitions `s` to `"interacted"`, and marks the step ready for advancement.
  3. Completing the final `ConceptStepSpec` transitions lesson status to `"ready_for_exam"` and unlocks the `AssessmentBlueprint` step.
  4. Grading an `AssessmentSubmission`:
     - Exact deterministic scoring for MCQ (`selected_option_id == correct_option_id`) and numeric items (`abs(submitted - expected) <= max(abs(expected) * tolerance_pct / 100.0, 0.01)`).
     - `score = correct_count / total_count`, `passed = score >= pass_threshold` (`0.75`).
     - If `passed`: lesson status -> `"passed"`, `best_score = max(best_score, score)`, `mastered = True`.
     - If not `passed`: lesson status -> `"needs_remediation"`, collects deduplicated `remediation_step_ids` from missed questions, marks those steps `"needs_review"`, and builds a concrete `remediation_summary`.

### 4.4 Optional Local SQLite Store (`ragbot/course/storage.py`)

- Uses Python stdlib `sqlite3` ONLY (no ORM).
- Schema: single table `learner_state(learner_id TEXT PRIMARY KEY, state_json TEXT NOT NULL, updated_at TEXT NOT NULL)`.
- When `settings.state_db_path` is `None`, endpoints operate completely statelessly (client owns persistence in `localStorage` and sends `session_state` in request bodies).
- When `settings.state_db_path` is set, `GET/POST /api/course/progress` reads/writes SQLite with atomic transactions and `learner_id` defaulting to `"default"`.

---

## 5. HTTP, SSE & A2UI Action Wire Contract

### 5.1 Backward Compatibility (Untouched Contracts)

Keep all 5 existing endpoints in `ragbot/server.py` working identically:
- `GET /health` (additive `"mode": "offline" | "live"` field)
- `GET /api/corpus/facets`
- `GET /api/assets/{asset_path:path}`
- `POST /api/chat/stream`
- `POST /api/a2ui/action`

### 5.2 New Course Endpoints (`ragbot/server.py`)

All routes use `GET` or `POST` so `web/src/app/api/rag/[...path]/route.ts` relays them with **zero BFF method changes** (and zero `export const runtime`/`dynamic` config):

1. **`GET /api/course/catalog`**
   - Returns `{ tracks, courses, total_lessons, total_steps, corpus_counts_by_module, mode }`.
   - Every course includes its 4 lessons and each lesson's step previews + `has_postclass_tests: bool`.

2. **`GET /api/course/lessons/{lesson_id}`**
   - Returns full `LessonSpec` blueprint, step metadata, corpus chunk counts for that module, and post-class question availability (`404` if unknown `lesson_id`).

3. **`POST /api/course/turn/stream`** (`text/event-stream`)
   - Request body (`CourseTurnRequest`):
     ```json
     {
       "lesson_id": "val-online-01-dcf-wacc",
       "step_id": "val-online-01-dcf-wacc--s1",
       "action": "start_step | user_message | widget_interaction | advance_step | remediate",
       "message": "optional learner question",
       "widget_interaction": { "...WidgetInteractionEvent..." },
       "session_state": { "...LearnerCourseState (optional, defaults to fresh)..." },
       "history": [{ "question": "...", "answer": "..." }],
       "session_filters": { "module": "valuation-online", "source_kind": null }
     }
     ```
   - SSE frame order (matches existing `useRagChat` parser + adds `lesson_state`):
     1. `event: phase` (`retrieving` -> `reranking` -> `generating`)
     2. `event: lesson_state` (`{ lesson_id, active_step_id, lesson_status, step_statuses, can_advance, exam_unlocked, next_step_id, guided_experiment, key_takeaway, state }`)
     3. `event: answer` (same `AnswerEvent` shape + additive `key_takeaway`, `next_action_hint`, `ready_to_advance`)
     4. `event: sources` (same `SourcesEvent` shape)
     5. `event: a2ui` (`surfaceId: "sources-surface"`)
     6. `event: phase` (`composing_ui`)
     7. `event: a2ui` (`surfaceId: "widgets-surface"` — guaranteed to render the step's colorful interactive widget!)
     8. `event: done` (`{}`)
   - Errors emit `event: error` + `event: done` (same contract as `/api/chat/stream`).

4. **`POST /api/course/assessment/generate`**
   - Request: `{ lesson_id, session_state? }`.
   - Returns `{ assessment: GeneratedAssessment, surface_messages: list[dict], source_chunks: list[ChunkDto] }` where `surface_messages` is a STRICT-validated A2UI v1.0 `LessonAssessmentCard` on `widgets-surface`.

5. **`POST /api/course/assessment/grade`**
   - Request: `{ lesson_id, assessment_id, answers: list[{ question_id, selected_option_id?, numeric_value? }], session_state? }`.
   - Returns `{ result: AssessmentResult, updated_state: LearnerCourseState, next_lesson_id: str | None }`.

6. **`GET /api/course/progress` & `POST /api/course/progress`**
   - Query param `learner_id` (default `"default"`).
   - `GET`: returns `{ persisted: bool, state: LearnerCourseState }`.
   - `POST`: accepts `{ learner_id?, state: LearnerCourseState }`, saves if `RAGBOT_STATE_DB` is set, returns `{ persisted: bool, state }`.

### 5.3 Extended A2UI Actions (`ragbot/a2ui_contract.py` & `web/src/lib/a2ui/schemas.ts`)

Keep all 4 legacy action names and append 5 course-flow action names (9 total):
```python
ACTION_NAMES = (
    "ask_scenario_followup",
    "explain_quiz_item",
    "inspect_chunk",
    "apply_module_filter",
    "report_widget_interaction",
    "advance_lesson_step",
    "start_lesson_assessment",
    "submit_lesson_assessment",
    "remediate_concept",
)
```
`handle_a2ui_action` validates every new action's required context fields and returns structured action metadata (`follow_up_question`, `filter`, and additive `course_action: dict[str, Any] | None`).

---

## 6. State-of-the-Art Colorful Interactive Widgets (14 Widgets, 8 Presets)

### 6.1 Semantic Finance Color System (`web/src/app/globals.css`)

Preserve the Swiss Editorial page frame (`--paper`, `--ink`, `--rule`) so the app stays crisp and readable, while introducing **vibrant, high-contrast semantic finance tokens** (WCAG AA compliant in both light and dark modes) dedicated to widgets, charts, flow rails, and badges:

| Token Role | CSS Variables (Light / Dark) | Used For |
| --- | --- | --- |
| Cash / Positive / Mastery | `--fin-cash: #059669` / `#34d399`, `--fin-cash-bg: #ecfdf5` / `#052e23`, `--fin-cash-border: #6ee7b7` / `#065f46` | Free cash flow bars, positive NPV, mastery badges, pass rings |
| Equity / Intrinsic Value | `--fin-equity: #2563eb` / `#60a5fa`, `--fin-equity-bg: #eff6ff` / `#0f1f3d`, `--fin-equity-border: #93c5fd` / `#1d4ed8` | Cost of equity, firm value bars, primary active step, calculators |
| Debt / Tax Shield | `--fin-debt: #d97706` / `#fbbf24`, `--fin-debt-bg: #fffbeb` / `#2c1d06`, `--fin-debt-border: #fcd34d` / `#92400e` | Pre-tax/after-tax debt, leverage ratios, credit spreads, hints |
| Growth / Terminal Value | `--fin-growth: #7c3aed` / `#a78bfa`, `--fin-growth-bg: #f5f3ff` / `#1e1136`, `--fin-growth-border: #c4b5fd` / `#5b21b6` | Terminal value bar, compounding curves, formulas, reinvestment |
| Risk / Distress / Negative | `--fin-risk: #e11d48` / `#fb7185`, `--fin-risk-bg: #fff1f2` / `#300a14`, `--fin-risk-border: #fda4af` / `#9f1239` | WACC curve, distress cost, negative cash flows, missed quiz items |
| Structure / Neutral Flow | `--fin-structure: #0d9488` / `#2dd4bf`, `--fin-structure-bg: #f0fdfa` / `#062825`, `--fin-structure-border: #5eead4` / `#115e59` | Corporate life cycle stages, statement bridges, comparison tables |

Map all `--color-fin-*` tokens in `@theme inline` so Tailwind utilities work seamlessly.

### 6.2 Patient-Learner Anatomy on Every Interactive Widget

Upgrade `WidgetCard` in `web/src/components/widgets/shared.tsx` to accept optional `accent: "cash" | "equity" | "debt" | "growth" | "risk" | "structure"`, `categoryLabel?: string`, `howToRead?: string`, and `experimentPrompt?: string`:
- **Top 3px colored semantic accent bar** matching the widget's finance domain.
- **Color-coded domain pill badge** (e.g., `CASH FLOW MODEL`, `CAPITAL STRUCTURE`, `STATEMENT BRIDGE`, `MASTERY EXAM`).
- **Plain-English "How to read this"** callout line (1 concise sentence explaining what the learner is looking at).
- **Guided "Try this experiment" chip** (highlights what to drag/toggle to see the finance insight).
- **Live delta badge** (`+12.4% vs. baseline` in Emerald or `-0.45% WACC` in Coral/Emerald) whenever the learner changes an input.
- **Inline `WidgetInteractionBar`**: once the learner interacts with a widget, lights up a crisp colored strip (`"You adjusted Debt Ratio to 45% → WACC dropped to 7.82%"`) with a primary button **"Share with Tutor →"** emitting `report_widget_interaction` (so the tutor responds directly to the learner's hands-on move!).

### 6.3 Expanded `ValuationCalculator` (5 → 8 Named Presets + `custom`)

Keep all 5 existing presets (`wacc`, `capm_beta`, `dcf_tv`, `npv_irr`, `debt_tradeoff`) and `custom` 100% unchanged, and add **3 exact new presets** (synced across `catalog/damodaran_catalog.json`, `ragbot/a2ui_composer.py`, `web/src/lib/a2ui/schemas.ts`, and `web/src/lib/finance/calculators.ts`):

1. **`tvm_pv_fv`** (Time Value of Money & Growing Perpetuity):
   - Inputs: `cashFlow` ($), `discountRate` (%), `years` (integer >= 1), `growthRate` (%)
   - Outputs (`formulaKeys`):
     - `presentValue`: `cashFlow / (1 + r)^years`
     - `futureValue`: `cashFlow * (1 + r)^years`
     - `annuityPv`: `cashFlow * annuityFactor(r, years)`
     - `perpetuityPv`: `cashFlow / (r - g)` when `r > g` else `null`
2. **`bond_valuation`** (Bond Price & Current Yield):
   - Inputs: `faceValue` ($), `couponRate` (%), `yieldToMaturity` (%), `yearsToMaturity` (integer >= 1)
   - Outputs (`formulaKeys`):
     - `annualCoupon`: `faceValue * (couponRate / 100)`
     - `bondPrice`: `annualCoupon * annuityFactor(ytm, n) + faceValue / (1 + ytm)^n`
     - `currentYield`: `(annualCoupon / bondPrice) * 100` (when `bondPrice > 0` else `null`)
3. **`fcff_reinvestment`** (Fundamental Growth & Free Cash Flow to Firm):
   - Inputs: `ebit` ($), `taxRate` (%), `reinvestmentRate` (%), `returnOnCapital` (%)
   - Outputs (`formulaKeys`):
     - `nopat`: `ebit * (1 - taxRate / 100)`
     - `reinvestment`: `nopat * (reinvestmentRate / 100)`
     - `fcff`: `nopat - reinvestment`
     - `expectedGrowth`: `(reinvestmentRate / 100) * returnOnCapital` (in %, i.e. `g = Reinvestment Rate × ROIC`)

### 6.4 Four New Pure-SVG Colorful Interactive A2UI v1.0 Widgets

Add these 4 components to `catalog/damodaran_catalog.json`, `web/src/lib/a2ui/schemas.ts`, `web/src/lib/a2ui/catalog.tsx`, and `web/src/components/widgets/`:

1. **`CashFlowTimelineChart`** (`accent: "cash"`)
   - **Props**: `title: string`, `subtitle: string`, `unit: string`, `discountRate: number`, `terminalGrowth: number`, `initialOutflow: number`, `periods: Array<{ year: number; label: string; cashFlow: number; isTerminal?: boolean }>`, `experimentPrompt: string`, `sourceChunkIds: string[]`.
   - **Visual & Interactivity**: Responsive pure-SVG grouped bar chart showing **Nominal Cash Flow** (soft Cobalt/Violet tint) paired with **Discounted Present Value** (vivid Emerald for operating cash flows, Violet for terminal value, Coral Rose for negative outflows). Includes live interactive **Discount Rate (%)** and **Terminal Growth (%)** sliders that recompute every PV bar, total Enterprise Value, and Terminal Value % share in real time, hover/focus bar tooltips with exact math (`CF / (1+r)^t`), and **"Share with Tutor →"** emitting `report_widget_interaction`.

2. **`CapitalStructureCurveChart`** (`accent: "debt"`)
   - **Props**: `title: string`, `subtitle: string`, `firmName: string`, `currentDebtRatio: number`, `unleveredValue: number`, `points: Array<{ debtRatio: number; wacc: number; costOfEquity: number; afterTaxCostOfDebt: number; firmValue: number; creditRating: string }>`, `experimentPrompt: string`, `sourceChunkIds: string[]`.
   - **Visual & Interactivity**: Interactive pure-SVG dual visualization of Damodaran's Cost-of-Capital approach:
     - Top/left panel: smooth SVG **WACC U-curve** (Coral Rose stroke + shaded area) alongside Cost of Equity (Cobalt) and After-Tax Cost of Debt (Amber), highlighting the **Optimal Debt Ratio** star marker where WACC is minimized.
     - Bottom/right panel: **Firm Value bars** (Emerald) peaking at the optimal mix with credit rating pill (`AAA` → `CCC`).
     - Interactive **Debt Ratio slider & clickable points** letting the learner scrub from 0% to 90% debt, see live `Δ Firm Value` and `Credit Rating` downgrade cliff, and click **"Share with Tutor →"** emitting `report_widget_interaction`.

3. **`FinancialStatementBridge`** (`accent: "structure"`)
   - **Props**: `title: string`, `subtitle: string`, `unit: string`, `modeLabel: string`, `steps: Array<{ id: string; label: string; amount: number; kind: "start" | "add" | "subtract" | "subtotal" | "total"; explanation: string }>`, `experimentPrompt: string`, `sourceChunkIds: string[]`.
   - **Visual & Interactivity**: Color-coded interactive SVG **waterfall bridge** (e.g., `Revenue → -COGS → -OpEx → EBIT → -Taxes → NOPAT → +D&A → -CapEx → -ΔWC → FCFF`, or Accounting vs. Financial Balance Sheet conversion). Starting/totals in Cobalt, positive additions in Emerald, deductions in Coral Rose, subtotals in Teal, connected by dashed baseline connectors. Clicking or keyboard-focusing any bar reveals a rich patient explanation card for that line item and enables **"Ask Tutor about this line →"** (`report_widget_interaction`).

4. **`LessonAssessmentCard`** (`accent: "growth"`)
   - **Props**: `assessmentId: string`, `lessonId: string`, `title: string`, `passThreshold: number`, `questions: Array<{ id: string; kind: "mcq" | "numeric" | "case_mcq"; prompt: string; topicLabel: string; difficulty: Difficulty; options: QuizOption[]; expectedUnit: string; hint: string; remediationStepId: string; sourceChunkId: string }>`, `sourceChunkIds: string[]`.
   - **Visual & Interactivity**: Multi-question interactive mastery exam card with numbered colored progress pills, optional **"Show patient hint"** reveal, MCQ radio tiles or numeric input box with unit badge, **"Submit Lesson Test"** button calling `submit_lesson_assessment` (wired to `POST /api/course/assessment/grade`), animated SVG **Score Ring** (Emerald pass `>= 75%` vs. Amber/Coral review `< 75%`), per-question grounded rationales, **"Review weak concept"** remediation button (`remediate_concept`), and **"Continue to Next Lesson →"** CTA on pass.

### 6.5 Upgrades to the 10 Existing Widgets

- `ValuationCalculator`: Vibrant gradient KPI readout cards (Emerald/Cobalt), live baseline delta badges, preset domain color stripe, patient "How to read this" banner, plus `WidgetInteractionBar` emitting `report_widget_interaction` alongside existing `ask_scenario_followup`.
- `SensitivityMatrix`: True multi-stop diverging color heatmap (deep Emerald for highest upside → neutral paper at base case → Coral Rose for downside) with highlighted base-case ring and clickable cell inspection emitting `report_widget_interaction`.
- `CorporateLifeCycleMap`: Distinct vibrant stage colors across all 6 stages (`startup` Violet → `young_growth` Cobalt → `high_growth` Teal → `mature_growth` Emerald → `mature_stable` Amber → `decline` Coral Rose), interactive stage selector emitting `report_widget_interaction`, and SVG lifecycle revenue/cash-flow silhouette header.
- `FormulaBreakdownCard`: Violet-accented KaTeX showcase box, color-coded clickable variable chips that highlight their symbol meaning + worked numerical substitution box.
- `FinancialComparisonTable`: Teal header accent, color-tinted highlight column, inline numeric micro-bars for proportional visual comparison, clean mobile overflow.
- `ConceptQuizCard`: Cobalt/Emerald/Coral instant-feedback tiles, patient hint toggle, and emits `report_widget_interaction` on check so the tutor knows whether the learner nailed or missed the check.
- `SourceCitationCard`, `SlideDeckViewer`, `LectureVideoCard`, `ExcerptComparisonPanel`: Domain-colored badges (Cobalt Slide / Violet Transcript / Amber Visual Slide), crisp visual hierarchy, preserved `inspect_chunk` & safe-link security invariants.

---

## 7. Flow-State Lesson Studio Frontend (`web/`)

### 7.1 Dual-Mode Studio (`RagWorkspace.tsx` + `LearnStudioClient.tsx`)

- **Structured Course Flow Mode** (default when entering `/learn/[slug]` or selecting a lesson from `/learn`):
  - **Top `LessonFlowRail`**: Horizontal progress stepper displaying every `ConceptStepSpec` (`1. ...`, `2. ...`, `3. ...`) + final `Mastery Test` pill with status icons (locked, active Cobalt ring, interacted Teal dot, completed Emerald check, needs-review Amber dot), current learning objective banner, and contextual right-hand CTA (**"Next Concept →"** or **"Start Mastery Test →"**).
  - **Left Pane (Patient Tutor Thread)**: Streams grounded step explanations via `POST /api/course/turn/stream`, displays step transition markers (`Step 2 of 4: Synthetic Ratings`), shows learner widget interaction chips (`"Tested Debt Ratio = 45% -> WACC = 7.82%"`), and provides quick follow-up chips + free-text input to ask clarifying questions at any point in the step.
  - **Right Pane (Vibrant Interactive Widget Stage)**: Renders the active step's live A2UI v1.0 widget(s) on `widgets-surface`, shows the `"Try this experiment"` banner when not yet interacted, provides `WidgetInteractionBar` to feed discoveries back to the tutor, and keeps the **"Sources"** tab (`sources-surface` + slide PNGs) one click away.
  - **Mastery Exam Flow**: Clicking **"Start Mastery Test →"** invokes `POST /api/course/assessment/generate` and mounts `LessonAssessmentCard` on the stage. Submitting invokes `POST /api/course/assessment/grade`, renders `LessonMasteryBanner` (score ring + pass badge + next lesson OR remediation step button), and saves mastery to `useCourseProgress`.
- **Free-Form Tutor Mode** (toggleable tab `"Open Q&A"` or direct `?prompt=` query): Preserves existing `useRagChat` against `/api/chat/stream` so free-form RAG queries work seamlessly alongside structured lessons.

### 7.2 Progress Persistence (`useCourseProgress.ts` + `ProgressExportControls.tsx`)

- Extend `PROGRESS_STORAGE_KEY` state backward-compatibly (reading legacy `diversified-progress-v1` seamlessly without data loss):
  - Stores `completedUnitIds`, `lastVisited`, `lessonStates: Record<string, LessonProgress>` (per-step status, interaction counts, `bestScore`, `attempts`, `mastered`).
- Add `exportProgressJson()` and `importProgressJson(raw: string)` (validated via Zod) exposed in `SyllabusDrawer` / `/learn` header (`ProgressExportControls.tsx`).
- Optional server sync: when `GET /api/course/progress` reports `persisted: true` (VPS with `RAGBOT_STATE_DB`), automatically hydrates and syncs state changes in background without blocking UI.

---

## 8. Strictly Ordered Milestone PR Plan (`M1` → `M8`)

Implement milestones **strictly in order**. Never combine two milestones into one PR.

### Milestone `M1` — Pydantic AI Core, Provider Factory & Logfire Instrumentation
- **Branch**: `m1-pydantic-ai-core` (from `oneit`)
- **PR Title**: `M1: Pydantic AI core agents, provider factory, and Logfire instrumentation`
- **Files**:
  - `pyproject.toml`, `uv.lock` (add `pydantic-ai-slim[openai,logfire]>=1.0.0`)
  - `ragbot/config.py` (add `RAGBOT_OFFLINE`, `RAGBOT_STATE_DB`, `offline` & `state_db_path` fields)
  - `ragbot/observability.py` (add `logfire.instrument_pydantic_ai()`, extend `CHUNK_ID_ATTRIBUTES`)
  - `ragbot/ai/__init__.py`, `ragbot/ai/provider.py`, `ragbot/ai/deps.py`, `ragbot/ai/schemas.py`, `ragbot/ai/agents.py`, `ragbot/ai/offline_models.py`
  - `ragbot/answer.py`, `ragbot/a2ui_composer.py`, `ragbot/eval.py` (route generation/composition/judging through Pydantic AI agents in offline/agent mode while preserving 100% of existing signatures & mock-transport tests!)
  - `tests/test_ai_agents.py` (unit tests using `TestModel` + `FunctionModel`, `@agent.output_validator` retry tests, `capfire` Logfire span verification, zero-network verification)
- **Acceptance Criteria**:
  - All 4 named agents instantiate with `defer_model_check=True` with zero env vars set.
  - `build_model` returns `FunctionModel` when `settings.offline=True` and `OpenAIChatModel` + LithosAI compatible provider when `offline=False`.
  - `capfire` test proves Pydantic AI agent runs emit spans under `configure_logfire` and chunk IDs containing `"session"` are NOT scrubbed.
  - All 499 existing tests + new `test_ai_agents.py` pass; `./scripts/verify.sh` 100% green.

### Milestone `M2` — Retriever Protocol & Zero-Key `LocalCorpusRetriever`
- **Branch**: `m2-local-retriever` (from `oneit`)
- **PR Title**: `M2: Retriever protocol, BM25 LocalCorpusRetriever, and offline RAG mode`
- **Files**:
  - `ragbot/retrieval/__init__.py`, `ragbot/retrieval/base.py`, `ragbot/retrieval/local.py`, `ragbot/retrieval/pinecone.py`
  - `ragbot/answer.py` (support `settings.offline=True` using `LocalCorpusRetriever` + offline `finance_tutor_agent`)
  - `ragbot/server.py` (expose `"mode"` on `/health`, wire offline pipeline & offline widget composer cleanly when `settings.offline=True`)
  - `ragbot/cli.py` (ensure `RAGBOT_OFFLINE=1 uv run ragbot ask/eval/serve` work with zero keys)
  - `tests/test_local_retriever.py` (BM25 ranking, `slides`->`slide` normalization, module & `doc_type` filtering, latency `< 200ms` on real 10,503-chunk corpus, offline `/api/chat/stream` full SSE turn test, offline `ragbot eval` smoke test over `eval/golden_set.json`)
- **Acceptance Criteria**:
  - `LocalCorpusRetriever` loads all 10,503 committed chunks and returns relevant results for all 13 `MODULE_MAP` slugs.
  - `POST /api/chat/stream` with `RAGBOT_OFFLINE=1` streams valid `phase`, `answer`, `sources`, `sources-surface`, `widgets-surface`, and `done` events with zero API keys.
  - `./scripts/verify.sh` 100% green.

### Milestone `M3` — Canonical 13-Course Curriculum Graph, Post-Class Bank & Lesson FSM
- **Branch**: `m3-course-curriculum-fsm` (from `oneit`)
- **PR Title**: `M3: Canonical 13-course curriculum graph, post-class question bank, and lesson FSM`
- **Files**:
  - `ragbot/course/__init__.py`, `ragbot/course/models.py`, `ragbot/course/catalog.py`, `ragbot/course/postclass_loader.py`, `ragbot/course/state.py`, `ragbot/course/storage.py`
  - `tests/test_course_catalog.py`, `tests/test_postclass_loader.py`, `tests/test_course_state.py`, `tests/test_course_storage.py`
- **Acceptance Criteria**:
  - Exactly 3 tracks, all 13 `MODULE_MAP` slugs, 52 lessons (4 per course), every lesson has 3–4 `ConceptStepSpec`s + 1 `AssessmentBlueprint`.
  - Every `target_widget` and `calculator_preset` is valid; every `course_slug` resolves in `MODULE_MAP`.
  - `postclass_loader` extracts `>= 40` real post-class items from `prepared/chunks.jsonl` with valid `source_chunk_id`s.
  - Lesson FSM unit tests cover start -> widget interaction -> advance -> exam unlock -> pass (`>= 75%`) -> fail (`< 75%`) + remediation -> retake pass, plus SQLite roundtrip & corruption/default handling.
  - `./scripts/verify.sh` 100% green.

### Milestone `M4` — Flow-State Course HTTP/SSE API, Assessment Engine & Action Bridge
- **Branch**: `m4-course-api-sse` (from `oneit`)
- **PR Title**: `M4: Flow-state course SSE API, assessment generation/grading, and extended A2UI actions`
- **Files**:
  - `ragbot/course/service.py`
  - `ragbot/a2ui_contract.py` (add 5 course-flow action names; keep synced with `web/src/lib/a2ui/schemas.ts`)
  - `ragbot/a2ui_composer.py` (handle all 9 actions in `handle_a2ui_action`)
  - `ragbot/server.py` (add all 6 `/api/course/*` endpoints)
  - `web/src/lib/a2ui/schemas.ts` (update `ACTION_NAMES` so web typecheck stays aligned)
  - `tests/test_course_api.py` (FastAPI `TestClient` tests for catalog, lesson detail, 404 handling, full multi-step `/api/course/turn/stream` SSE flow including `widget_interaction` reaction, `/api/course/assessment/generate`, `/api/course/assessment/grade` pass & fail+remediation, stateless & SQLite `/api/course/progress`, `capfire` assertions on `course.turn` / `course.assessment.*` spans)
- **Acceptance Criteria**:
  - Full lesson flow works end-to-end over HTTP/SSE in `RAGBOT_OFFLINE=1` mode with `capfire` verifying all required course Logfire span attributes.
  - All 9 A2UI actions validate strictly (422 on missing/invalid fields).
  - `./scripts/verify.sh` 100% green.

### Milestone `M5` — A2UI v1.0 Catalog Expansion (14 Widgets, 8 Presets) & Contract Sync Gates
- **Branch**: `m5-a2ui-catalog-sync` (from `oneit`)
- **PR Title**: `M5: Expand A2UI v1.0 catalog to 14 widgets, 8 presets, and automated contract sync gates`
- **Files**:
  - `catalog/damodaran_catalog.json` (add `CashFlowTimelineChart`, `CapitalStructureCurveChart`, `FinancialStatementBridge`, `LessonAssessmentCard`; add `tvm_pv_fv`, `bond_valuation`, `fcff_reinvestment` to `ValuationCalculator.preset` enum)
  - `ragbot/a2ui_contract.py` (export `WIDGET_NAMES` (14) and `CALCULATOR_PRESET_NAMES` (9 incl. `custom`))
  - `ragbot/a2ui_composer.py` (update `PRESET_INPUTS`, `PRESET_FORMULAS`, `_check_assessment_cards`, prompt rules)
  - `ragbot/ai/offline_models.py` (ensure offline widget composer generates STRICT-valid surfaces for all 14 widgets & all 8 presets)
  - `web/src/lib/a2ui/schemas.ts` (Zod 3.x schemas for all 14 widgets, 8 presets, 9 actions, and course DTOs)
  - `web/src/lib/finance/calculators.ts` (implement `evaluateTvmPvFv`, `evaluateBondValuation`, `evaluateFcffReinvestment`, plus pure chart helpers `computeCashFlowTimeline`, `computeCapitalStructureCurve`)
  - `web/src/components/widgets/{CashFlowTimelineChart,CapitalStructureCurveChart,FinancialStatementBridge,LessonAssessmentCard}.tsx` (typed minimal shells registered in `index.ts` & `catalog.tsx` so build/tests stay green before M6 visual polish)
  - `web/src/lib/a2ui/catalog.tsx` (register all 14 widgets)
  - `tests/test_contract_sync.py` (parses `catalog/damodaran_catalog.json`, `ragbot/a2ui_contract.py`, `ragbot/a2ui_composer.py`, AND `web/src/lib/a2ui/schemas.ts` to assert exact 1:1 parity on widget names, preset names, preset input/formula keys, action names, and catalog IDs!)
  - `web/src/test/calculators.test.ts` (exhaustive tests for all 8 presets + edge cases)
- **Acceptance Criteria**:
  - `validate_messages` (`STRICT_VALIDATION`) passes on Python-generated sample payloads for **every single one of the 14 widgets** and **all 8 presets**.
  - `tests/test_contract_sync.py` guarantees Python, JSON catalog, and TypeScript schemas cannot drift.
  - `./scripts/verify.sh` 100% green.

### Milestone `M6` — Colorful Design System, Upgraded 10 Widgets & 4 New Pure-SVG Interactive Widgets
- **Branch**: `m6-colorful-widgets` (from `oneit`)
- **PR Title**: `M6: Semantic finance color tokens, upgraded 10 widgets, and 4 colorful pure-SVG widgets`
- **Files**:
  - `web/src/app/globals.css` (add light + dark `--fin-*` semantic color tokens & `@theme inline` mappings)
  - `web/src/components/widgets/shared.tsx` (upgrade `WidgetCard` with color accent stripe, domain badge, "How to read this", "Try this experiment" chip, delta badge)
  - `web/src/components/studio/WidgetInteractionBar.tsx`
  - `web/src/components/widgets/CashFlowTimelineChart.tsx` (full colorful pure-SVG implementation)
  - `web/src/components/widgets/CapitalStructureCurveChart.tsx` (full colorful pure-SVG implementation)
  - `web/src/components/widgets/FinancialStatementBridge.tsx` (full colorful pure-SVG implementation)
  - `web/src/components/widgets/LessonAssessmentCard.tsx` (full multi-question exam UI with SVG score ring & remediation triggers)
  - Upgraded 10 existing widgets in `web/src/components/widgets/*.tsx` (vibrant semantic colors, heatmap stops, stage colors, baseline deltas, `report_widget_interaction` emission)
  - `web/src/test/widgets.visual.test.tsx` (Vitest + Testing Library tests covering rendering, slider interaction, SVG geometry, `report_widget_interaction` payload emission, keyboard/ARIA accessibility, and safe-link/KaTeX invariants for all 14 widgets)
- **Acceptance Criteria**:
  - Every interactive widget renders vibrant semantic color tokens, displays plain-English guidance + experiment prompt, and emits structured `report_widget_interaction` envelopes on learner interaction.
  - Zero third-party chart packages added; all charts are pure accessible SVG (`role="img"`, `aria-label`, keyboard-focusable controls).
  - `./scripts/verify.sh` 100% green.

### Milestone `M7` — Flow-State Lesson Studio Frontend, Progress Persistence & Exam UX
- **Branch**: `m7-flow-studio-ui` (from `oneit`)
- **PR Title**: `M7: Flow-state Lesson Studio UI, widget-to-tutor telemetry loop, and mastery progress`
- **Files**:
  - `web/src/lib/course/types.ts`, `web/src/lib/course/api.ts`, `web/src/lib/course/useCourseSession.ts`
  - `web/src/lib/curriculum/curriculum.ts` (sync all 52 lessons & 13 courses with `ragbot/course/catalog.py`)
  - `web/src/lib/curriculum/useCourseProgress.ts` (per-lesson step state, mastery scores, `exportProgressJson`, `importProgressJson`, optional `/api/course/progress` sync)
  - `web/src/components/studio/LessonFlowRail.tsx`, `LessonMasteryBanner.tsx`, `ProgressExportControls.tsx`
  - `web/src/components/studio/WidgetStagePane.tsx`, `SyllabusDrawer.tsx`
  - `web/src/components/workspace/RagWorkspace.tsx`, `web/src/app/learn/LearnStudioClient.tsx`, `web/src/components/landing/CurriculumBoard.tsx`
  - `web/src/test/course-flow.test.tsx` (Vitest integration tests covering full step-by-step flow, widget interaction -> tutor turn dispatch, exam pass/fail + remediation loop, JSON progress export/import, and Open Q&A fallback)
  - `tests/test_contract_sync.py` (extend to verify TS `COURSE_MODULES` slugs & lesson IDs match Python `ragbot/course/catalog.py` 1:1!)
- **Acceptance Criteria**:
  - Learners can open any of the 13 courses / 52 lessons, flow through Concept 1..N with live widget-to-tutor feedback, take the graded mastery exam, see score ring + mastery badge or remediation jump, export/import progress JSON, and switch seamlessly to Open Q&A mode.
  - `./scripts/verify.sh` 100% green.

### Milestone `M8` — Playwright Offline E2E Suite, Hardening & Production Readiness Audit
- **Branch**: `m8-e2e-audit` (from `oneit`)
- **PR Title**: `M8: Playwright offline E2E suite, CI integration, and final production audit`
- **Files**:
  - `web/package.json`, `web/pnpm-lock.yaml` (add `@playwright/test` to `devDependencies`; add `"test:e2e": "playwright test"` script)
  - `web/playwright.config.ts` (`workers: 1`, `retries: process.env.CI ? 1 : 0`, starts offline FastAPI `RAGBOT_OFFLINE=1 uv run ragbot serve --port 8000` + Next.js production server `RAGBOT_API_URL=http://127.0.0.1:8000 pnpm start --port 3000`)
  - `web/e2e/course-flow.spec.ts` (end-to-end browser verification):
    1. Landing page -> Course Track -> Open Valuation lesson -> Lesson Flow Rail visible.
    2. Concept Step 1 loads grounded explanation + colorful `ValuationCalculator` / SVG widget.
    3. Learner adjusts slider -> live output + delta updates -> clicks **"Share with Tutor →"** -> tutor replies referencing learner's adjustment.
    4. Learner advances through Concept steps -> unlocks Mastery Test -> generates `LessonAssessmentCard`.
    5. Wrong answers trigger `< 75%` remediation banner -> clicking **"Review concept"** jumps back to weak step; retaking with correct answers earns `>= 75%` pass badge persisted across `page.reload()`.
    6. JSON progress export/import works and Free-Form Open Q&A still streams grounded answers + sources.
  - `.github/workflows/ci.yml` (verify Playwright runs automatically in `offline-integration` job)
  - `README.md` (concise updated quickstart for Offline Dev Mode, Live Mode, and Course Architecture)
- **Acceptance Criteria**:
  - `pnpm --dir web test:e2e` passes 100% offline with zero live API calls.
  - Full `./scripts/verify.sh` + CI pass 100% green.
  - Live-mode config dry test confirms `Settings(offline=False, ...)` wires `OpenAIChatModel` + `OpenAICompatibleProvider('lithosai')` + `PineconeRetriever` with zero missing imports or runtime errors.

---

## 9. Testing, Coverage & CI Quality Gates

Every PR MUST pass `.github/workflows/ci.yml` (mirrored locally by `./scripts/verify.sh`):

| Gate | Exact Command | Failure Condition |
| --- | --- | --- |
| Vercel & Secret Guardrails | `python3` check in CI & `scripts/verify.sh` | `vercel.json` lacks `git.deploymentEnabled === false`, `.env` tracked, or `catalog/damodaran_catalog.json` fails `a2ui-agent-sdk` load |
| Python Lint & Format | `uv run ruff check ragbot tests && uv run ruff format --check ragbot tests` | Any lint warning or unformatted file |
| Python Static Types | `uv run mypy ragbot` | Any mypy error (strict mode on `ragbot.ai.*`, `ragbot.course.*`, `ragbot.retrieval.*`) |
| Python Tests & Coverage | `RAGBOT_OFFLINE=1 uv run pytest -q -m "not live" --cov=ragbot --cov-fail-under=80` | Any test failure, live-network attempt (blocked by `tests/conftest.py`), or total coverage `< 80%` (target `>= 85%` on `ragbot/ai`, `ragbot/course`, `ragbot/retrieval`) |
| Web Types & Lint | `pnpm --dir web typecheck && pnpm --dir web lint` | Any TypeScript or ESLint error |
| Web Unit & Integration Tests | `VITEST_MAX_WORKERS=2 pnpm --dir web test` | Any Vitest failure |
| Web Production Build | `NODE_OPTIONS="--max-old-space-size=4096" pnpm --dir web build` | Any Next.js 16 build error (`cacheComponents` violation, RSC/client boundary error, etc.) |
| Offline Live HTTP + E2E | Spawns `RAGBOT_OFFLINE=1 uv run ragbot serve --port 8000`, checks `/health`, `/api/corpus/facets`, `/api/course/catalog` (from M4+), and runs Playwright E2E (from M8) | Non-200 response, missing schema fields, or E2E failure |

---

## 10. PR Workflow, Failure Recovery & Post-Build Live Activation

### 10.1 Failure Recovery Inside Any Milestone

- If `gh pr checks --watch` fails: run `gh run view <run-id> --log-failed`, fix the root cause locally, re-run `./scripts/verify.sh`, push to the same branch, and re-watch. NEVER skip checks or merge red PRs.
- If a test fails because `block_live_apis` tripped: you accidentally triggered a real network call! Route that code path through `settings.offline` (`FunctionModel` / `LocalCorpusRetriever`).

### 10.2 Switching Back to Live LithosAI + Re-Enabling Vercel (Human-Only, After M8)

Claude MUST NOT perform these steps. After reviewing `oneit` and merging `oneit` -> `main`, the owner re-enables live mode with:
1. **Local / Production Env**: Set `LITHOSAI_API_KEY`, `PINECONE_API_KEY`, optional `LOGFIRE_TOKEN`, and unset `RAGBOT_OFFLINE` (or set `RAGBOT_OFFLINE=0`).
2. **Smoke-test live endpoints**: `uv run pytest -m live` (uses real LithosAI/Pinecone deliberately).
3. **Unlock Vercel deploys**:
   - Remove `"git": { "deploymentEnabled": false }` from `vercel.json` (and update the CI guardrail check).
   - Re-enable preview & git builds on Vercel project `ragbot` (`prj_WbN2OMyiF9472c9VtXxsxTsd9ME7`, team `acme-ef4b`): set `previewDeploymentsDisabled: false` and `commandForIgnoringBuildStep: null`.
