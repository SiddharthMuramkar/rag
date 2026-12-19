# `agent/` — Structured Tutor Agent, Adaptive Decomposition & Lesson Orchestration

## What goes in
- Learner lesson actions (`start`, `message`, `answer_check`, `confused`, `continue`, `jump_beat`), saved widget control states, and recent `WidgetEvent` snapshots.
- Curriculum contracts (`Session`, `Lesson`, `Beat`, `ConceptGraph`, `Mastery`) and injected Ports (`RetrievalPort`, `MasteryStorePort`, `ModelPort`).
- Versioned tutor instructions from `agent/prompts/tutor_v2.md` (`v1_beats`, Classes 2–7) and `agent/prompts/tutor_v3.md` (`v2_ladder`, Class 1 Abstraction Ladder) loaded from disk, never inline in Python.

## What comes out
- Lean `TutorReply` structured output (`NativeOutput(TutorReply, strict=True)`) streamed via `agent.run_stream_events()`, then assembled server-side into authoritative `TutorTurn` objects (`say`, `mount`, `check`, `advance`, `cited`) — the UI renders typed paragraphs, clickable concept terms, and server-validated widgets rather than parsing raw prose.
- 7-frame SSE lesson turns (`ack`, `status`, `visual`, `delta`, `reset`, `final`, `error`) opening immediately before check grading, retrieval prefetch, or model invocation, plus a thin synchronous `/turn` path for deterministic offline tests.
- Restorable `LessonState` payloads pairing transcript history, beat position, widget controls, active/past `RemediationPath` detours, decayed/resurfaced callbacks, and an honest assessment readiness signal.
- Persisted `ModelCallRecord` rows (SQL + Logfire) capturing call-site, provider, model ID, prompt version, reasoning effort, input/cached/output tokens, TTFT, latency, fallback usage, first-attempt validity, and errors.

## Module map
- `agent/service.py` — `TutorLessonService` orchestrator connecting SQL persistence, linear progression (`ProgressionRepository` + `core/progression.py`), `preflight_submitted_turn` (pre-SSE 404/403 and idempotent replay), `prepare_submitted_turn`, `finalize_prepared_turn`, `turn_planner`, `weave`, `complete_non_test_session`, and `run_tutor_turn` (also re-exports `LessonState`, `SessionLockedError`, `UnknownSessionError`).
- `agent/tutor_stream.py` — Async 7-frame SSE turn streamer (`stream_tutor_turn`, `stream_lesson_turn_sse`, `PreparedTurn`, `format_sse_frame`) emitting immediate `ack`/`status`, pre-prose `visual`, incremental `delta`, `reset` on hard semantic rejection, authoritative `final`, and `error` with `call_id` on failure.
- `agent/history.py` — Multi-turn message history builder (`build_message_history`), fresh widget-event filter, volatile memory-envelope hydration into the trailing user prompt (`prepare_planned_turn_deps`), and atomic turn + mastery + `reviewed` misconception persistence (`finalize_turn_persistence`, never persisting the volatile envelope into `lesson_turns`).
- `agent/lesson_ops.py` — Session unlock checks (`load_unlocked_session`), deterministic deep-tutor escalation (`should_escalate_to_deep_tutor`), `LessonState` hydration, checkpoint saves, non-test completion, and check grading dispatch.
- `agent/lesson_state.py` — `LessonState` payload model (including `has_test`, `session_completed`, `next_session_id`), session unlock errors (`UnknownSessionError`, `SessionLockedError`), honest assessment/exercise readiness messaging, and widget state merging.
- `agent/turn_planner.py` — Pure deterministic state machine (`PlannedTurn`, `plan_start_turn`, `plan_lesson_turn`) computing beat progression, check grading, and remediation transitions before calling the model, delegating `v2_ladder` lessons to `agent/ladder_planner.py`.
- `agent/ladder_planner.py`, `agent/ladder_state.py`, `agent/ladder_evidence.py`, `agent/ladder_persistence.py` — Pure three-rung Abstraction Ladder state machine under strict Learner control (continue when ready, jump ahead/back, jump to wrap-up, optional practice/skip, zero autonomous rung advancement), background Learning Goal evidence validator (rejecting hollow replies, raw control clicks, and revealed-answer echoes), deterministic `tutor_deep` escalation, and atomic SQL rung-anchor / visual-state / goal-evidence persistence for `beats=[]` lessons.
- `agent/tutor_v3.py`, `agent/visual_tools.py`, `agent/prompts/tutor_v3.md` — Patient Tutor v3 (`v2_ladder`) with 100% static per-Lesson system prefix caching (volatile state + bounded `<= 950`-char RAG excerpts + 3-layer memory envelope strictly in the trailing user turn), deterministic pre-prose A2UI step-opener emission (`visuals/step_openers.py`), adaptive brevity, and strictly 5 `strict=True` tools (`show_scene`, `compose_visual`, `patch_visual`, discriminated-union `compute_finance`, `retrieve_source` with `preview_only=True`).
- `agent/tutor.py` — Legacy `v1_beats` Pydantic AI `tutor_agent` (`Agent[TutorDeps, TutorReply]` with `NativeOutput(TutorReply, strict=True)`), prompt loading (`PROMPT_VERSION`, `load_tutor_prompt`), dynamic instructions, thin `@tutor_agent.tool` bindings (`retrieve_source`, `compute_finance`, `mount_widget`, `read_widget_state`, `get_mastery`, `record_evidence`), and `run_tutor_turn` (routing to `tutor_deep` when `deps.use_deep_tutor` is set).
- `agent/tutor_types.py` — Shared `TutorDeps`, `PlannedTurn`, `TutorTurnExecution`, and `ViewportMode` types.
- `agent/tutor_validation.py` — Server-side `TutorReply` / `TutorTurn` output validators enforcing mandatory reassembly chains, brevity/pacing, deterministic step visual mounting (`resolve_step_visual_mounts`), server-side `TutorTurn` assembly (`assemble_tutor_turn`), and inline plain-language scrubbing (`validate_plain_language`). Rigid Beat-1 callback name-drop enforcement is retired (#93) in favor of organic prerequisite/Anchor bridges.
- `agent/plain_language.py` — The internal words that must never reach a learner (`INTERNAL_TERMS`, `find_internal_terms`, `replace_internal_terms`), mirroring the "system" tier of `web/src/copy/bannedJargon.json`.
- `agent/tools.py` — Pure, independently testable tool implementations (`retrieve_source`, `mount_widget`, `read_widget_state`, `get_mastery`, `record_evidence`) with zero DB or HTTP coupling.
- `agent/finance_tool.py` — Deterministic `compute_finance` adapter delegating all financial math through `visuals/calculators.py` → `core/finance/` so the model never computes arithmetic in prose.
- `agent/decomposition.py` — Unbounded DAG frontier walking (`advance_decomposition`), widget selection per prerequisite, remediation probe generation, and explicit reassembly statements.
- `agent/checks.py` — Deterministic authored multiple-choice matching (`evaluate_choice_answer`, `find_expected_choice`) and confusion signal detection (`is_confusion_signal`).
- `agent/check_grader.py` — Free-text in-lesson check grading (`grade_check_answer`, `check_grader_agent`, `agent/prompts/check_grader_v1.md`) routed through `call_site="check_grading"`.
- `agent/weave.py` — Cross-track callback resolution (`resolve_lesson_weave`, defaulting to `<= 1` resurfaced overdue concept) and static lesson context formatting (`format_tutor_context_block`, keeping volatile learner memory out of system instructions).
- `agent/memory_envelope.py` — Pure three-layer volatile cross-Class memory assembler (`assemble_memory_envelope`, `format_volatile_memory_envelope`, `attach_volatile_memory_envelope`) injected strictly into the trailing user turn message: `<= 1` overdue prerequisite recall cue, `<= 3` neutral in-scope `active` misconception cues, and Anchor Company carryover (single-line Anchor Brief Echo in connected Classes 2–7 Lessons, compact prior Decision Brief digests in Labs, zero raw filing tables).
- `agent/routing.py` — 5-call-site LithosAI-primary routing matrix (`tutor`, `tutor_deep`, `check_grading`, `rubric_grading`, `item_generation`), explicit `ModelRoutingConfig.from_env()` with zero implicit `OPENAI_API_KEY` sniffing, fail-fast production guard (no silent `offline` fallback), and optional `RAGBOT_FALLBACK_MODEL`.
- `agent/ports.py` — Protocol boundaries (`ModelPort`, `StreamingModelPort`, `MasteryStorePort`), `CallSite`, `StreamChunk`, `ModelExecutionError`, `PUBLIC_MODEL_ERROR_MESSAGE`, and re-exports from `agent/routing.py`.
- `agent/prompts/tutor_v2.md` — Reviewable, versioned tutor system prompt encoding plain-language-first teaching, grounding, widgets, and mandatory reassembly rules.
- `agent/adapters/provider_factory.py` — Provider SDK construction (`OpenAICompatibleProvider('lithosai', ...)` with `openai_chat_streaming_repeats_usage_totals=True` and `reasoning_content` profile, `MoonshotAIProvider`, OpenAI, Anthropic, offline), per-site `ModelSettings`, and logged Pydantic AI `FallbackModel` cascade (`ultra → fast → base` + optional cross-provider fallback).
- `agent/adapters/event_stream.py` — Native `agent.run_stream_events()` bridge parsing incremental partial `NativeOutput` JSON with inline internal-term scrubbing, mapping internal tool calls to plain-English `status`, emitting `visual` on `mount_widget` completion, and emitting `reset` strictly on `ModelResponseRejectedEvent`.
- `agent/adapters/pydantic_ai_adapter.py` — `PydanticAIModelAdapter` implementing `ModelPort` and `StreamingModelPort` with `UsageLimits(request_limit=4)` on tutor turns, SQL `model_calls` persistence, Logfire telemetry emission, and `ModelExecutionError` carrying `call_record`.
- `agent/adapters/offline_adapter.py`, `agent/adapters/offline_v3.py` & `agent/adapters/offline_composer.py` — Deterministic offline `FunctionModel` (sync + async streaming) executing real tools (`v1_beats` and `v2_ladder` 5-tool v3) and composing grounded `TutorReply` payloads for zero-key dev and tests.
- `agent/adapters/excerpt_cleaning.py` — Stdlib-only text tidying for offline turns: `clean_excerpt` (retrieved slide/transcript text), `clean_course_paragraph` (authored step text), and `clip` (sentence-aware shortening).
- `agent/adapters/widget_reactions.py` — Finance calculation summaries, learner widget manipulation reactions, and Capstone valuation interrogation prompts for offline turns.
- `agent/adapters/offline_assessment_models.py` — Deterministic offline `FunctionModel` implementations for isolated rubric grading and pre-test item generation.

## Which file to edit to change behavior X

| To change... | Edit |
| --- | --- |
| Tutor v3 (`v2_ladder`) prompt, static-prefix caching, or 5 strict tools | `agent/prompts/tutor_v3.md`, `agent/tutor_v3.py`, `agent/visual_tools.py` |
| Abstraction Ladder navigation, optional practice, or Learning Goal evidence rules | `agent/ladder_planner.py`, `agent/ladder_state.py`, `agent/ladder_evidence.py`, `agent/ladder_persistence.py` |
| Tutor teaching tone, plain-language rules, or reassembly wording | `agent/prompts/tutor_v2.md` |
| Beat progression, check pass/fail transitions, or jump/continue behavior | `agent/turn_planner.py` |
| Comprehension check grading or confusion phrases/signals | `agent/checks.py` & `agent/check_grader.py` |
| Confusion decomposition, DAG frontier walk, or reassembly chain text | `agent/decomposition.py` |
| Cross-track callbacks or static lesson context formatting | `agent/weave.py` |
| Volatile trailing user-turn cross-Class memory envelope (overdue recall `<= 1`, active misconceptions `<= 3`, Anchor Brief Echo / Lab digests) | `agent/memory_envelope.py` (wired in `agent/history.py`) |
| Server-side `TutorReply` validation, step visual mounts, or `TutorTurn` assembly | `agent/tutor_validation.py` |
| Tutor tools, `TutorDeps`, `NativeOutput`, or Pydantic AI agent wiring | `agent/tutor.py` & `agent/tools.py` |
| 7-frame SSE streaming (`ack`/`status`/`visual`/`delta`/`reset`/`final`/`error`) | `agent/tutor_stream.py` & `agent/adapters/event_stream.py` |
| Deep-tutor escalation rules or conversation history projection | `agent/lesson_ops.py` & `agent/history.py` |
| Arithmetic / finance formulas exposed to the tutor | `agent/finance_tool.py` (and math in `core/finance/`) |
| 5-call-site LithosAI routing matrix, env vars, or fail-fast config | `agent/routing.py` & `agent/ports.py` |
| Provider SDK wiring, `OpenAIModelProfile`, or logged `FallbackModel` chain | `agent/adapters/provider_factory.py` |
| Telemetry persistence (`provider`, `ttft_ms`, cache hits, fallback) & SQL/Logfire logging | `agent/adapters/pydantic_ai_adapter.py` |
| Offline widget event reactions or Capstone assumption interrogation | `agent/adapters/widget_reactions.py` & `agent/adapters/offline_composer.py` |
| Offline tutor tool choreography (sync + streaming) | `agent/adapters/offline_adapter.py` |
| Assessment readiness copy, unlock errors, or widget control merging | `agent/lesson_state.py` |
| Words the tutor must never show a learner, or their plain stand-ins | `agent/plain_language.py` (keep `bannedJargon.json` in step) |
| How offline turns tidy slide headings, links, quote marks, or garbled text | `agent/adapters/excerpt_cleaning.py` |
| Lesson start/resume/turn persistence orchestration | `agent/service.py` |

## Hard rules (enforced by `tests/test_boundaries.py`)
- Never import provider SDKs (`openai`, `anthropic`, `pydantic_ai.models.*`, `pydantic_ai.providers.*`) outside `agent/adapters/`.
- Never import `persistence`, `sqlite3`, `psycopg`, `fastapi`, `starlette`, `httpx`, or `urllib` inside `agent/tutor.py`, `agent/tutor_validation.py`, `agent/tools.py`, `agent/decomposition.py`, `agent/checks.py`, `agent/weave.py`, or `agent/memory_envelope.py`.
- Never let the model perform arithmetic in prose; call `compute_finance` or read widget snapshots instead.
- Never allow lesson evidence to promote a concept to `solid` mastery (isolated assessment surface only, §9.1).

## Learner-facing copy rules
- Anything a learner can read uses plain English. That covers `TutorTurn.say`, readiness messages and lock reasons from `agent/lesson_state.py`, and API error details. Use these words:
  - "lesson", not session
  - "step", not beat
  - "the picture" (or "the Visual panel" on desktop / "the Visual tab" on mobile), not widget
  - "short test", not assessment or post-class test
  - "this course", not corpus
- Never show raw IDs (`concept.x`, `session.y`, `beat_id`), tool names (`retrieve_source`, `mount_widget`), type names (`TutorTurn`) or search words (corpus, chunk, relevance floor).
- Model-facing text may use those words. That covers `agent/prompts/tutor_v2.md` (rule 12 there lists the banned words for the model), tool docstrings and `ModelRetry` messages.
- When the course has no answer, the reply says so plainly instead of guessing. The offline reply is "This course doesn't cover that question, so I won't guess at an answer." (`agent/adapters/offline_composer.py`).
- Offline replies quote course text only after tidying it:
  - `clean_excerpt` handles retrieved slide or transcript text.
  - `clean_course_paragraph` handles authored step text.
  - Both live in `agent/adapters/excerpt_cleaning.py`.
- Course-authored text (titles, paragraphs, check prompts) is changed only by `scripts/build_damodaran_curriculum.py`. `tests/test_curriculum_fingerprint.py` proves wording edits leave IDs, order, answers and counts unchanged.

## Plain-language output guard
- What it guards: `agent/plain_language.py` lists the internal words a learner must never see (`INTERNAL_TERMS`), each with a plain stand-in.
  - Examples: widget becomes picture, corpus becomes course, `TutorTurn` becomes reply.
  - Every pattern copies a rule in the "system" tier of `web/src/copy/bannedJargon.json`, the same list the web uses in its jargon checks.
  - "beat" and "session" are left out on purpose: Damodaran's own course text uses them.
- How it runs:
  - During live SSE streaming (`agent/adapters/event_stream.py`), `_parse_partial_paragraphs` scrubs leaked internal terms deterministically inline before emitting `delta` frames.
  - On final validation (`agent/tutor_validation.py`), `validate_plain_language` deterministically replaces any leaked internal term in `say` with its plain stand-in and logs a warning — zero `ModelRetry` and zero `event: reset` for simple word leaks. Hard semantic violations (missing reassembly, brevity violation) still raise `ModelRetry` and emit `event: reset` during streaming.
- The backend never reads files under `web/`. `tests/test_plain_copy.py` does three things:
  - keeps `INTERNAL_TERMS` in step with `bannedJargon.json`;
  - verifies inline plain-language scrubbing without retries;
  - runs an offline lesson in every class to confirm the replies stay free of jargon.
