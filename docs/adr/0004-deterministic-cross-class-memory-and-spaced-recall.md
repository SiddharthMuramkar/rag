# Use structured deterministic cross-Class memory and non-demoting expanding spaced recall

Diversified v2 carries intuition across all seven **Classes** through a structured three-layer deterministic memory model injected into the volatile trailing user prompt envelope (preserving [ADR-0002](0002-lithosai-tiered-inference-and-native-event-streaming.md)'s 90%+ prefix cache hit target): (1) decayed concept mastery with active-recall-only expanding intervals (`review_stage`: `21d → 45d → 90d → 180d` for `solid`, `10d → 21d` for `working`, `3d` for `introduced`), (2) an **Anchor Company** thread carrying compact digests of prior **Decision Briefs** (full relevant digests in **Real-World Labs**, ≤ 1-line Brief Echo in connected **Lessons**, never raw FY2024/2025 filing tables in **Lessons**), and (3) a `persistence/`-owned three-state `misconception_ledger` (`active → reviewed → resolved`, ≤ 3 neutral active cues per turn) written deterministically by `assessment/submission.py` and **Real-World Lab** Phase 2 without breaking `assessment/` ↔ `agent/` isolation. Frozen **Mastery Test** items split explicitly on `role: Literal["current_lesson", "interleaved_review"]`: passing an `interleaved_review` item advances `review_stage` and resolves active misconceptions, while missing it preserves earned `solid` mastery, resets `review_stage = 0` and `confidence = 0.35`, flags immediate resurfacing in the **Refresh Queue**, and logs an `active` misconception without failing the current **Lesson**.

## Considered Options

- **LLM-generated episodic learner biographies (or vector-store conversation memory)**: Rejected because free-form LLM summaries drift over 163 **Lessons**, add an extra LLM call per **Lesson**, bloat or invalidate the static system prompt prefix, and risk hallucinating learner beliefs that cannot be audited or deterministically cleared.
- **Keep fixed `3d / 10d / 21d` decay windows and passive `lesson_ack` refreshes**: Rejected because fixed 21-day decay turns every completed early-**Class** concept permanently due within three weeks (creating refresh fatigue across a 7-**Class** journey), while allowing passive `lesson_ack` reads to extend intervals to 180 days would mask genuine forgetting.
- **Hard-demote `solid` → `introduced` on a missed interleaved Mastery Test item (v1 `assessment/submission.py` behavior)**: Rejected because punishing an unannounced cross-**Class** callback by stripping an already-earned `solid` certification turns spaced retrieval into a penalty and conflicts with keeping the single interleaved item separate from the current **Lesson**'s pass decision.
- **Store misconceptions inside `agent/` or let `assessment/` call `agent/`**: Rejected because `AGENTS.md` enforces a strict boundary (`tests/test_boundaries.py`) prohibiting `assessment/` from importing `agent` or `retrieval`; owning `misconception_ledger` in `core/domain/` + `persistence/` lets both isolated grading and Lab Phase 2 write deterministically while `agent/` reads it on turn assembly.

## Consequences

- **Additive persistence & domain schema**: `mastery` gains `review_stage: int DEFAULT 0`; `AssessmentItem` gains `role: Literal["current_lesson", "interleaved_review"]`; `persistence/` adds `misconception_ledger`, **Anchor Company** selection, and **Decision Brief** storage without changing the test-only `solid` rule.
- **Calmer, organic Lesson weave**: The rigid Beat-1 callback name-drop validator (`agent/weave.py:validate_callback_weave`) is retired in favor of organic prerequisite/Anchor bridges plus ≤ 1 relevant overdue concept per **Lesson** (preferring recursive prerequisites of the active **Class**).
- **Continuous 7-Class DAG spine**: Repaired cross-**Class** edges (`T1 → T2 → T3 → T4 → T5 → T6 → T7`, moving `country_risk_premium` and `synthetic_rating_cost_of_debt` to Class 4 without backward `T4 → T3` edges) and live-wired **Concept Map** power both prerequisite recall selection and learner visibility on `/map`, `/progress`, and `7_00`.

## Amendment (December 2026): version 3 of the lessons

The tutor is no longer told what the learner has forgotten or got wrong in other lessons. It is told which ideas they have met and which are still ahead. One question from an earlier lesson waits at the end of each lesson (`classroom/warmup.py`), and the progress page lists the ideas worth another look (`mastery/refresh.py`). The map of ideas has no page of its own any more.

A short test only asks about its own lesson, so there is no mixed-in question from an earlier one, and no `role` to tell them apart.

What still stands: only a short test can make an idea `solid`, reading never stretches the time until an idea is due, and misunderstandings are written down by fixed rules, now in `assessment/lesson_result.py`.
