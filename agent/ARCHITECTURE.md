# `agent/` — Structured Tutor Agent, Adaptive Decomposition & Lesson Orchestration

## What goes in
- Learner lesson actions (`start`, `message`, `answer_check`, `confused`, `continue`, `jump_beat`), saved widget control states, and recent `WidgetEvent` snapshots.
- Curriculum contracts (`Session`, `Lesson`, `Beat`, `ConceptGraph`, `Mastery`) and injected Ports (`RetrievalPort`, `MasteryStorePort`, `ModelPort`).
- Versioned tutor instructions from `agent/prompts/tutor_v2.md` (loaded from disk, never inline in Python).

## What comes out
- Schema-validated `TutorTurn` objects (`say`, `mount`, `check`, `advance`, `cited`) — the UI renders typed paragraphs, clickable concept terms, and server-validated widgets rather than parsing raw prose.
- Restorable `LessonState` payloads pairing transcript history, beat position, widget controls, active/past `RemediationPath` detours, decayed/resurfaced callbacks, and an honest assessment readiness signal.
- Persisted `ModelCallRecord` rows capturing call-site, model ID, prompt version, token counts, latency, first-attempt validity, and errors.

## Module map
- `agent/service.py` — `TutorLessonService` orchestrator connecting SQL persistence, linear progression (`ProgressionRepository` + `core/progression.py`), `turn_planner`, `weave`, `complete_non_test_session`, and `run_tutor_turn` (also re-exports `LessonState`, `SessionLockedError`, `UnknownSessionError`).
- `agent/lesson_state.py` — `LessonState` payload model (including `has_test`, `session_completed`, `next_session_id`), session unlock errors (`UnknownSessionError`, `SessionLockedError`), honest assessment/exercise readiness messaging, and widget state merging.
- `agent/turn_planner.py` — Pure deterministic state machine (`PlannedTurn`, `plan_start_turn`, `plan_lesson_turn`) computing beat progression, check grading, and remediation transitions before calling the model.
- `agent/tutor.py` — Single Pydantic AI `tutor_agent` definition, `TutorDeps`, `TutorTurnExecution`, prompt loading (`PROMPT_VERSION`, `load_tutor_prompt`), dynamic instructions, thin `@tutor_agent.tool` bindings (with session-scoped `retrieve_source` falling back to track/concept scope on empty session hits), and `run_tutor_turn`.
- `agent/tutor_validation.py` — Server-side `TutorTurn` output validator enforcing widget mount validation/fixture hydration, mandatory reassembly chains, pacing limits, and the plain-language guard (`validate_plain_language`). Rigid Beat-1 callback name-drop enforcement is retired (#93) in favor of organic prerequisite/Anchor bridges.
- `agent/plain_language.py` — The internal words that must never reach a learner (`INTERNAL_TERMS`, `find_internal_terms`, `replace_internal_terms`), mirroring the "system" tier of `web/src/copy/bannedJargon.json`.
- `agent/tools.py` — Pure, independently testable tool implementations (`retrieve_source`, `mount_widget`, `read_widget_state`, `get_mastery`, `record_evidence`) with zero DB or HTTP coupling.
- `agent/finance_tool.py` — Deterministic `compute_finance` adapter delegating all financial math through `visuals/calculators.py` → `core/finance/` so the model never computes arithmetic in prose.
- `agent/decomposition.py` — Unbounded DAG frontier walking (`advance_decomposition`), widget selection per prerequisite, remediation probe generation, and explicit reassembly statements.
- `agent/checks.py` — Deterministic authored multiple-choice matching (`evaluate_choice_answer`, `find_expected_choice`) and confusion signal detection (`is_confusion_signal`).
- `agent/check_grader.py` — Free-text in-lesson check grading (`grade_check_answer`, `check_grader_agent`, `agent/prompts/check_grader_v1.md`).
- `agent/weave.py` — Cross-track callback resolution (`resolve_lesson_weave`, defaulting to `<= 1` resurfaced overdue concept) and static lesson context formatting (`format_tutor_context_block`, keeping volatile learner memory out of system instructions).
- `agent/memory_envelope.py` — Pure three-layer volatile cross-Class memory assembler (`assemble_memory_envelope`, `format_volatile_memory_envelope`, `attach_volatile_memory_envelope`) injected strictly into the trailing user turn message: `<= 1` overdue prerequisite recall cue, `<= 3` neutral in-scope `active` misconception cues, and Anchor Company carryover (single-line Anchor Brief Echo in connected Classes 2–7 Lessons, compact prior Decision Brief digests in Labs, zero raw filing tables).
- `agent/history.py` — Multi-turn message history builder, fresh widget-event filter, volatile memory-envelope hydration into the trailing user prompt (`prepare_planned_turn_deps`), and atomic turn + mastery + `reviewed` misconception persistence (`finalize_turn_persistence`, never persisting the volatile envelope into `lesson_turns`).
- `agent/ports.py` — Protocol boundaries (`ModelPort`, `MasteryStorePort`), `ModelExecutionError`, and env-driven per-call-site routing (`TUTOR_MODEL`, `ITEM_GEN_MODEL`, `GRADING_MODEL`, `RAGBOT_PROVIDER`, `RAGBOT_OFFLINE`).
- `agent/prompts/tutor_v2.md` — Reviewable, versioned tutor system prompt encoding plain-language-first teaching, grounding, widgets, and mandatory reassembly rules.
- `agent/adapters/pydantic_ai_adapter.py` — Sole provider-SDK boundary implementing `ModelPort`, per-call-site model construction, and SQL `model_calls` logging.
- `agent/adapters/offline_adapter.py` & `agent/adapters/offline_composer.py` — Deterministic offline `FunctionModel` executing real tools and composing grounded `TutorTurn` payloads for zero-key dev and tests.
- `agent/adapters/excerpt_cleaning.py` — Stdlib-only text tidying for offline turns: `clean_excerpt` (retrieved slide/transcript text), `clean_course_paragraph` (authored step text), and `clip` (sentence-aware shortening).
- `agent/adapters/widget_reactions.py` — Finance calculation summaries, learner widget manipulation reactions, and Capstone valuation interrogation prompts for offline turns.
- `agent/adapters/offline_assessment_models.py` — Deterministic offline `FunctionModel` implementations for isolated rubric grading and pre-test item generation.

## Which file to edit to change behavior X

| To change... | Edit |
| --- | --- |
| Tutor teaching tone, plain-language rules, or reassembly wording | `agent/prompts/tutor_v2.md` |
| Beat progression, check pass/fail transitions, or jump/continue behavior | `agent/turn_planner.py` |
| Comprehension check grading or confusion phrases/signals | `agent/checks.py` |
| Confusion decomposition, DAG frontier walk, or reassembly chain text | `agent/decomposition.py` |
| Cross-track callbacks or static lesson context formatting | `agent/weave.py` |
| Volatile trailing user-turn cross-Class memory envelope (overdue recall `<= 1`, active misconceptions `<= 3`, Anchor Brief Echo / Lab digests) | `agent/memory_envelope.py` (wired in `agent/history.py`) |
| Server-side `TutorTurn` validation (widget fixture hydration, reassembly, pacing, plain words) | `agent/tutor_validation.py` |
| Tutor tools, `TutorDeps`, or Pydantic AI agent wiring | `agent/tutor.py` & `agent/tools.py` |
| Arithmetic / finance formulas exposed to the tutor | `agent/finance_tool.py` (and math in `core/finance/`) |
| Model provider routing, env vars, or `ModelPort` / `MasteryStorePort` contracts | `agent/ports.py` |
| LLM provider SDK construction or SQL `model_calls` logging | `agent/adapters/pydantic_ai_adapter.py` |
| Offline widget event reactions or Capstone assumption interrogation | `agent/adapters/widget_reactions.py` & `agent/adapters/offline_composer.py` |
| Offline tutor tool choreography | `agent/adapters/offline_adapter.py` |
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
- How it runs: `validate_tutor_turn` (in `agent/tutor_validation.py`) calls `validate_plain_language` last, after widget, reassembly and callback checks. It checks only `say`, because the check shown to the learner is always the authored one.
  - Default: a leaked word raises `ModelRetry` naming the word and the plain alternative, so the model rewrites its reply.
  - With `final_attempt=True`: it swaps each leaked word for its plain stand-in and logs a warning instead of failing the turn.
- Output validator wiring: `_validate_tutor_turn` in `agent/tutor.py` passes `final_attempt=ctx.last_attempt`, so leaked words trigger `ModelRetry` while retries remain and are swapped to plain stand-ins on the final attempt instead of failing the turn.
- The backend never reads files under `web/`. `tests/test_plain_copy.py` does three things:
  - keeps `INTERNAL_TERMS` in step with `bannedJargon.json`;
  - covers retry-then-swap;
  - runs an offline lesson in every class to confirm the replies stay free of jargon.
