# `mastery/`: unified spaced recall, Formula Vault & Worth Another Look

The course has 76 concepts and a growing catalog of formal equations (19 formulas in the v4 pilot across Class 1 Accounting + Lesson `4_13` WACC). This package owns the unified non-demoting spaced-recall scheduler that powers **Formula Vault**, **Worth Another Look** inside **Notebook** (`/notebook`), and **"One from earlier"** at the end of every lesson.

Nothing here calls an AI model or touches search. Reading a page never stretches an interval — only active recall moves the next review date further out.

## The four mastery levels (Non-Demoting `solid` Rule)

| Level | How someone gets there | Expanding recall windows |
| --- | --- | --- |
| `unseen` | They haven't met it | Never |
| `introduced` | They read about it | 3 days |
| `working` | They answered a question about it in a lesson | 10 days, then 21 |
| `solid` | They did well in a lesson's short test, and nowhere else | 21 days, then 45, 90, 180 |

**Non-demoting `solid`:** Missing a Short Test or active recall check **never demotes `solid` → `introduced`**. Earned `solid` stays `solid`, `confidence` drops to `0.35`, `review_stage` resets to `0`, `decay_due_at` moves to `+3` days, and an `active` misconception is recorded so the unified scheduler surfaces it immediately.

Formula Vault recall states (`formula_recall_state`) use expanding windows `(3, 10, 21, 45, 90, 180)` days (`FORMULA_DECAY_WINDOWS_DAYS` in `core/domain/formulas.py`).

## Files

| File | What it does |
| --- | --- |
| `decay.py` | Pure decay math: `refresh_date` and `confidence_left` fading toward each level's floor. No database. |
| `scheduler.py` | Single unified priority scheduler (`Tier 0` active `misconception_ledger` → `Tier 1` overdue `formula_recall_state` → `Tier 2` overdue `mastery` → `Tier 3` shaky short tests → `Tier 4` longest unseen earlier step) shared by `"One from earlier"` (`classroom/warmup.py`) and Worth Another Look (`refresh.py`). |
| `formula_vault.py` | Idempotent anti-avalanche lazy backfill for returning learners (triggered on both `GET /api/vault/formulas` and `GET /api/mastery`; caps immediately due formulas at `<= 3` and staggers remaining unlocked formulas at `+3d, +6d, +9d, …`), vault listing/filtering, and pin toggle. |
| `formula_recall.py` | Deterministic zero-typing 4-stage recall (`cloze`, `parsons` with commutative AST grading, single-flaw `trap` resolving active misconceptions, real-company `transfer` micro-widgets) plus interleaved `discriminate` when `>= 2` confusable formulas are unlocked; enforces cycle-safe `client_attempt_id` + `recall_cycle` idempotency (`409 cycle_already_completed` / `409 prompt_stale`). |
| `refresh.py` | Builds enriched `IdeaToRefresh` entries for `GET /api/mastery` (`action_kind`: `"formula_recall"` or `"step_check"`, `formula_id`, `formula_symbol`, `due_stage`, answer-stripped `step_question`, `has_active_misconception`, `misconception_summary`, `last_seen_at`) so learners clear items inline inside Notebook. |

The HTTP routes are `api/mastery.py` (`GET /api/mastery`) and `api/formula_vault.py` (`/api/vault/formulas/*`).

## Which file to edit

| To change | Edit |
| --- | --- |
| Concept or formula decay intervals | `EXPANDING_DECAY_WINDOWS_DAYS` in `core/domain/mastery.py`, `FORMULA_DECAY_WINDOWS_DAYS` in `core/domain/formulas.py` |
| How fast confidence fades after due date | `HALF_LIFE_DAYS` and `FLOOR_CONFIDENCE` in `decay.py` |
| Priority order across misconceptions, formulas, and concepts | `scheduler.py` |
| Anti-avalanche backfill stagger or vault filters | `formula_vault.py` |
| Tap-only recall grading, stage selection, or escape hatch | `formula_recall.py` |
| Server-only recall prompts & distractors | `content/formulas/class_1_pilot.json` and `core/formulas.py` |
| What a lesson or short test records | `classroom/evidence.py`, `assessment/lesson_result.py` |
| How Notebook renders Formula Vault and Worth Another Look | `web/src/components/notebook/`, `web/src/components/vault/`, `web/src/components/progress/RefreshList.tsx`, `web/src/copy/notebook.ts` |

## Rules that must stay true

- **Only a short test makes an idea `solid`, and earned `solid` is never demoted.**
- **Zero AI and zero answer leakage.** Recall decks stay server-side in `content/formulas/`, never shipped to browser bundles; `GET /recall` returns `404` for locked formulas and strips answer keys.
- **No scores, streaks, badges, points, or countdowns,** here or on any page that uses this.
- **Strict package isolation.** Nothing in `mastery/` imports `agent/`, `retrieval/`, `labs/`, FastAPI, or a provider library (`tests/test_boundaries.py` checks).
