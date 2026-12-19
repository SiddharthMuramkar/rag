# `assessment/` — Isolated Assessment Engine, Grading & Pre-Test Item Generation

## What Goes In
- **Isolated test runtime:** A learner `user_id`, `session_id` or `assessment_id`, append-only draft `Response` payloads (answer + optional `work_shown`), `CurriculumCatalog`, `AssessmentRepository`, `MasteryRepository`, an optional `clock`, and an injected `RubricGraderPort`.
- **Pre-test item generator (`/dev/items` only):** A `Session`, target `Objective`, concept-filtered `RetrievalPort` chunks, and `ModelPort(call_site="item_generation")`.
- **Seed item bank:** Real Damodaran post-class test questions and official solutions under `content/items/*.json` (681 items across all 136 testable sessions; 0 items on the 27 exercise-only sessions), validated against `CurriculumCatalog` at startup.

## What Comes Out
- **Frozen `Assessment` snapshots (`AssessmentAttemptView`):** Answer keys, distractors, expected numeric/classification answers, model assertions, calculator configs, and rubrics are stripped while `in_progress`. Static A2UI `model_task` items expose a validated `mode="assessment"` `visual_snapshot` (`VisualSurfaceSnapshot`) with `"surface"` and `"calculator"` stripped from `initial_props`. Frozen items record explicit `item_roles` (`"current_lesson"` vs `"interleaved_review"`), overdue earlier-lesson checks (`<= 1` per test, placed after current-lesson items) are marked `is_interleaved_review=True`, and `is_repeated` / `has_repeated_items` flag familiar items only after both Form A and Form B have been seen on prior non-discarded attempts.
- **Per-Item grades (`ItemGrade`):** Deterministic grades for `multiple_choice` (named misconception distractors), `numeric` (normalized units + tolerance), `classification`, and `model_task` (recomputed deterministically through `visuals.calculators` for static A2UI surfaces and `core/finance/` for legacy widgets so spoofed client outputs fail), plus rubric-scored `CriterionScore`s for `interpretation`, propagating `role` (`current_lesson` vs `interleaved_review`) and appending Damodaran's `Official solution:` explanation after submission.
- **Diagnostic work order & Review with Tutor handoffs (`AssessmentResultView`):** Per-Objective critical gates (`>= 2/3` pass mark on non-critical objectives, `100%` on critical objectives, and `failed_critical_objective_ids`, strictly isolated from `interleaved_review` misses so spaced recall never fails or contaminates the current lesson), per-Concept `ConceptBreakdown` (`solid` vs `gap`), leak-free `review_handoffs` (`ReviewHandoffView`) for EVERY missed question (even after passing, routing earlier-lesson misses back to that earlier Lesson with `target_rung` `1|2|3` and zero answer keys), downstream `unlocked_session_ids` / `blocked_session_ids`, `next_session_id`, atomic `session_completions` recording on pass, role-aware `assessment_item` `MasteryEvidence` rows (the sole path that grants `solid`, §9.1), and atomic `misconception_ledger` writes (`active` on every miss including passed non-critical misses, `reviewed` via `POST /api/assessment/{id}/review-handoff`, `resolved` on clean pass).

## Isolation Boundary (§4.2) & Atomic Submit Transaction
- **Strict runtime isolation (§4.2):** The isolated assessment core (`__init__.py`, `ports.py`, `item_bank.py`, `runtime.py`, `submission.py`, `sampler.py`, `grader.py`, `model_task_grader.py`, `legacy_model_metrics.py`, `open_graders.py`, `remediation.py`, `review_handoff.py`, `views.py`) never imports `agent`, `retrieval`, `labs`, `assessment.generator`, or `assessment.adapters`. Only two outer edges cross into `agent`/`retrieval`:
  - `assessment/adapters/rubric_grader.py` calls `ModelPort(call_site="grading")` inside a strict `RubricGradingDeps` envelope containing only the `InterpretationItem`, its rubric, and the learner's response — never lesson transcripts, tutor memory, or retrieval context.
  - `assessment/generator.py` runs strictly offline/pre-test from `/dev/items` (never during an active `Attempt`), saving candidate items as `reviewed=False` grounded in concept-filtered retrieval.
- **Atomic submit-grade-mastery transaction:** `AssessmentRuntime.submit_assessment` grades all frozen items first (including any slow rubric call), then `assessment/submission.py` hands the evaluated grades and a `write_mastery(conn)` callback to `AssessmentRepository.finalize_submitted_attempt(...)`. Inside one SQL transaction, the repository locks the `in_progress` attempt, verifies no concurrent draft save or discard changed the attempt while grading ran (raising `AttemptImmutableError` / HTTP 409 if modified), seals the `attempts` row (`status='submitted'`, grades, breakdown, `passed`), writes `session_completions` when passed, writes every `assessment_item` `MasteryEvidence` row (with `role`), and updates `misconception_ledger` (`active` on miss, `resolved` on clean pass) on that same connection. If any write fails, the entire transaction rolls back so attempt state, mastery records, and misconceptions never diverge.

## Module Map
- `assessment/runtime.py` — `AssessmentRuntime` lifecycle: create/resume frozen tests, fetch stripped views, list session attempts, append-only draft saves, penalty-free discard, submit/result entrypoints, and `start_review_handoff`.
- `assessment/submission.py` — Post-grading submission coordination: Objective/Concept evaluation, atomic `finalize_submitted_attempt` + `assessment_item` mastery & misconception persistence, and `AssessmentResultView` assembly.
- `assessment/sampler.py` — Pre-test frozen sampler: enforces `exhibit_ready=True`, serves disjoint Form A on attempt 1 and fresh Form B on first retake (flagging repeats only after both forms are exhausted), weights critical Objectives and thin/decayed Mastery, and appends at most one separated `interleaved_review` item.
- `assessment/grader.py` — Unit normalization, append-only response collapsing, deterministic `multiple_choice`, `numeric`, and `classification` graders, and top-level `grade_item` / `grade_assessment` dispatch.
- `assessment/model_task_grader.py` — Static assessment-mode A2UI `VisualSurfaceSnapshot` validation (`visuals.validator`), calculator/surface answer-key stripping, deterministic `visuals.calculators` recomputation (anti-spoofing), and unified `grade_model_task`.
- `assessment/legacy_model_metrics.py` — Deterministic `core/finance/` recomputation for legacy widget `model_task` items (Classes 2–7).
- `assessment/open_graders.py` — Isolated rubric grading for `interpretation` items plus `model_task` re-exports.
- `assessment/remediation.py` — Per-Objective pass rules, critical-objective progression blocking, current-vs-interleaved Concept isolation (`solid`/`gap`), remediation beat resolution, and downstream Session unlock checks.
- `assessment/review_handoff.py` — Leak-free post-submit `ReviewHandoffView` builder (routing earlier-lesson misses back to their Lesson and resolving `target_rung` `1|2|3` for `v2_ladder`/`v1_beats`) and isolated `active -> reviewed` misconception transition.
- `assessment/views.py` — Answer-key-stripped Pydantic view contracts (`AssessmentItemView`, `DraftAnswerView`, `AssessmentAttemptView`, `ReviewHandoffView`, `AssessmentReviewHandoffResponse`, `AssessmentResultView`, `SessionAttemptSummary`) and projection helpers.
- `assessment/ports.py` — `RubricGraderPort`, `RubricGradeOutput`, and domain exceptions (`AssessmentNotFoundError`, `AttemptImmutableError`, `EmptyItemPoolError`).
- `assessment/item_bank.py` — Loader and `CurriculumCatalog` validator for baseline seed items under `content/items/*.json`.
- `assessment/adapters/rubric_grader.py` — `ModelRubricGrader` implementing `RubricGraderPort` via `ModelPort(call_site="grading")` and `prompts/grader_v1.md`.
- `assessment/generator.py` — `ItemPoolGenerator` for pre-test `/dev/items` item generation (`reviewed=False`) grounded in concept-filtered retrieval and `prompts/item_gen_v1.md`.
- `assessment/prompts/grader_v1.md` & `assessment/prompts/item_gen_v1.md` — Versioned, reviewable prompt files for rubric grading and item generation.

## Which File To Edit To Change Behavior X

| Behavior to change | File(s) to edit |
| --- | --- |
| Grade `multiple_choice`, `numeric` (units/tolerance), or `classification` items | `assessment/grader.py` |
| Validate/grade static A2UI `model_task` surfaces or legacy widget recomputation | `assessment/model_task_grader.py`, `assessment/legacy_model_metrics.py` |
| Grade `interpretation` rubric threshold | `assessment/open_graders.py` |
| Change `exhibit_ready` filtering, Form A/B rotation, repeat detection, or interleaved review selection | `assessment/sampler.py` (decay windows live in `mastery/decay.py`) |
| Edit rubric-grading or pre-test item-generation prompts | `assessment/prompts/grader_v1.md`, `assessment/prompts/item_gen_v1.md` (adapters in `assessment/adapters/rubric_grader.py`, `assessment/generator.py`) |
| Change remediation beat routing, Objective pass rules, or critical-objective blocking | `assessment/remediation.py` |
| Change post-submit Review with Tutor handoff routing or `active -> reviewed` transition | `assessment/review_handoff.py` |
| Change atomic submit-grade-mastery coordination or result view assembly | `assessment/submission.py` (SQL transaction lives in `persistence/assessment_repo.py`) |
| Change create/resume, append-only draft save, discard, or stripped test payloads | `assessment/runtime.py`, `assessment/views.py` |
| Add or validate baseline seed items | `content/items/*.json`, `assessment/item_bank.py` |

## Hard Rules (Enforced by AST Tests)
- Isolated runtime modules (`assessment/__init__.py`, `ports.py`, `item_bank.py`, `runtime.py`, `submission.py`, `sampler.py`, `grader.py`, `model_task_grader.py`, `legacy_model_metrics.py`, `open_graders.py`, `remediation.py`, `review_handoff.py`, `views.py`, and `api/assessment.py`) must never import `agent`, `retrieval`, `labs`, `assessment.generator`, or `assessment.adapters` (§4.2).
- Never generate items during an active `Attempt`; assessments are sampled and frozen before the test begins.
- Never compute pass/fail from an aggregate percentage; failing any `critical: true` Objective blocks progression regardless of total score (§4.3).
