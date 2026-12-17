# `agent/` — Structured Tutor Agent, Adaptive Decomposition & Lesson Orchestration

## What goes in
- Learner lesson actions (`start`, `message`, `answer_check`, `confused`, `continue`, `jump_beat`), saved widget control states, and recent `WidgetEvent` snapshots.
- Curriculum contracts (`Session`, `Lesson`, `Beat`, `ConceptGraph`, `Mastery`) and injected Ports (`RetrievalPort`, `MasteryStorePort`, `ModelPort`).
- Versioned tutor instructions from `agent/prompts/tutor_v1.md` (loaded from disk, never inline in Python).

## What comes out
- Schema-validated `TutorTurn` objects (`say`, `mount`, `check`, `advance`, `cited`) — the UI renders typed paragraphs, clickable concept terms, and server-validated widgets rather than parsing raw prose.
- Restorable `LessonState` payloads pairing transcript history, beat position, widget controls, active/past `RemediationPath` detours, decayed/resurfaced callbacks, and an honest assessment readiness signal.
- Persisted `ModelCallRecord` rows capturing call-site, model ID, prompt version, token counts, latency, first-attempt validity, and errors.

## Module map
- `agent/service.py` — `TutorLessonService` orchestrator connecting SQL persistence, linear progression (`ProgressionRepository` + `core/progression.py`), `turn_planner`, `weave`, `complete_exercise_session`, and `run_tutor_turn` (also re-exports `LessonState`, `SessionLockedError`, `UnknownSessionError`).
- `agent/lesson_state.py` — `LessonState` payload model (including `has_test`, `is_completed`, `next_session_id`), session unlock errors (`UnknownSessionError`, `SessionLockedError`), honest assessment/exercise readiness messaging, and widget state merging.
- `agent/turn_planner.py` — Pure deterministic state machine (`PlannedTurn`, `plan_start_turn`, `plan_lesson_turn`) computing beat progression, check grading, and remediation transitions before calling the model.
- `agent/tutor.py` — Single Pydantic AI `tutor_agent` definition, `TutorDeps`, `TutorTurnExecution`, prompt loading (`PROMPT_VERSION`, `load_tutor_prompt`), dynamic instructions, thin `@tutor_agent.tool` bindings (with session-scoped `retrieve_source` falling back to track/concept scope on empty session hits), and `run_tutor_turn`.
- `agent/tutor_validation.py` — Server-side `TutorTurn` output validator enforcing widget mount validation/fixture hydration, mandatory reassembly chains, and opening-beat callback weaving.
- `agent/tools.py` — Pure, independently testable tool implementations (`retrieve_source`, `mount_widget`, `read_widget_state`, `get_mastery`, `record_evidence`) with zero DB or HTTP coupling.
- `agent/finance_tool.py` — Deterministic `compute_finance` dispatcher delegating all financial math to `core/finance/` so the model never computes arithmetic in prose.
- `agent/decomposition.py` — Unbounded DAG frontier walking (`advance_decomposition`), widget selection per prerequisite, remediation probe generation, and explicit reassembly statements.
- `agent/checks.py` — Deterministic comprehension check grading (`evaluate_check_answer`, `find_expected_choice`) and confusion signal detection (`is_confusion_signal`).
- `agent/weave.py` — Cross-track callback resolution (`resolve_lesson_weave`), decayed-concept resurfacing, dynamic lesson context formatting, and opening-beat callback weave checks.
- `agent/ports.py` — Protocol boundaries (`ModelPort`, `MasteryStorePort`), `ModelExecutionError`, and env-driven per-call-site routing (`TUTOR_MODEL`, `ITEM_GEN_MODEL`, `GRADING_MODEL`, `RAGBOT_PROVIDER`, `RAGBOT_OFFLINE`).
- `agent/prompts/tutor_v1.md` — Reviewable, versioned tutor system prompt encoding plain-language-first teaching, grounding, widgets, and mandatory reassembly rules.
- `agent/adapters/pydantic_ai_adapter.py` — Sole provider-SDK boundary implementing `ModelPort`, per-call-site model construction, and SQL `model_calls` logging.
- `agent/adapters/offline_adapter.py` & `agent/adapters/offline_composer.py` — Deterministic offline `FunctionModel` executing real tools and composing grounded `TutorTurn` payloads for zero-key dev and tests.
- `agent/adapters/widget_reactions.py` — Finance calculation summaries, learner widget manipulation reactions, and Capstone valuation interrogation prompts for offline turns.
- `agent/adapters/offline_assessment_models.py` — Deterministic offline `FunctionModel` implementations for isolated rubric grading and pre-test item generation.

## Which file to edit to change behavior X

| To change... | Edit |
| --- | --- |
| Tutor teaching tone, plain-language rules, or reassembly wording | `agent/prompts/tutor_v1.md` |
| Beat progression, check pass/fail transitions, or jump/continue behavior | `agent/turn_planner.py` |
| Comprehension check grading or confusion phrases/signals | `agent/checks.py` |
| Confusion decomposition, DAG frontier walk, or reassembly chain text | `agent/decomposition.py` |
| Cross-track callbacks, decayed-concept resurfacing, or dynamic turn context | `agent/weave.py` |
| Server-side `TutorTurn` validation (widget fixture hydration, reassembly, weave retries) | `agent/tutor_validation.py` |
| Tutor tools, `TutorDeps`, or Pydantic AI agent wiring | `agent/tutor.py` & `agent/tools.py` |
| Arithmetic / finance formulas exposed to the tutor | `agent/finance_tool.py` (and math in `core/finance/`) |
| Model provider routing, env vars, or `ModelPort` / `MasteryStorePort` contracts | `agent/ports.py` |
| LLM provider SDK construction or SQL `model_calls` logging | `agent/adapters/pydantic_ai_adapter.py` |
| Offline widget event reactions or Capstone assumption interrogation | `agent/adapters/widget_reactions.py` & `agent/adapters/offline_composer.py` |
| Offline tutor tool choreography | `agent/adapters/offline_adapter.py` |
| Assessment readiness copy, unlock errors, or widget control merging | `agent/lesson_state.py` |
| Lesson start/resume/turn persistence orchestration | `agent/service.py` |

## Hard rules (enforced by `tests/test_boundaries.py`)
- Never import provider SDKs (`openai`, `anthropic`, `pydantic_ai.models.*`, `pydantic_ai.providers.*`) outside `agent/adapters/`.
- Never import `persistence`, `sqlite3`, `psycopg`, `fastapi`, `starlette`, `httpx`, or `urllib` inside `agent/tutor.py`, `agent/tutor_validation.py`, `agent/tools.py`, `agent/decomposition.py`, `agent/checks.py`, or `agent/weave.py`.
- Never let the model perform arithmetic in prose; call `compute_finance` or read widget snapshots instead.
- Never allow lesson evidence to promote a concept to `solid` mastery (isolated assessment surface only, §9.1).
