# `mastery/` — Mastery Progression, Decay & ConceptMap Projection

Plain-language guide to how Diversified tracks what a learner knows, decays confidence over time, selects concepts to resurface in lessons and tests, and projects the live ConceptMap across all 7 tracks, 76 concepts, and 135 prerequisite edges (§0.3, §6.3, §9, §13.2).

## What goes in

- **Learner identity & clock:** A `user_id` and an optional UTC reference timestamp `now` (used for deterministic decay evaluation in services and tests).
- **Curriculum graph:** The validated `CurriculumCatalog` (`ConceptGraph` across 7 tracks, 76 concepts, and 135 directed prerequisite edges, plus sessions and objectives).
- **Stored mastery & evidence:** Raw `Mastery` rows and immutable `MasteryEvidence` audit records loaded and written through `MasteryRepository`.
- **Optional UI focus:** `current_concept_id` and `callback_concept_ids` when projecting the `ConceptMap` inside an active lesson or overview.

## What comes out

- **Four-level mastery progression (`unseen -> introduced -> working -> solid`):**
  - Lesson interactions (`lesson_ack`, `beat_check`, `widget_event`) advance a concept only up to `working`.
  - **Test-only `solid` rule (§9.1):** Only a passing isolated `assessment_item` promotes a concept to `solid` (stored confidence ≥ `0.95`). Failing an assessment item steps the concept back to `introduced` (`0.35` confidence) so gaps stay visible.
- **Auditable evidence ledger (§9.2):** `ConceptMasteryDetailResponse` returns one concept's decay state, direct prerequisites and dependents (including cross-track flags and reasons), and its immutable `MasteryEvidence` trail (`from_level -> to_level`, `kind`, `source_id`, `attempt_id`, `item_id`, `widget_event_id`, `summary`) answering *"why does Diversified think this learner knows X?"*.
- **Deterministic decay schedule & resurfacing callbacks (§9.3):**
  - `evaluate_decay()` and `apply_decay()` compute time-decayed `effective_confidence`, `decay_status` (`unseen` / `fresh` / `aging` / `due`), and `needs_resurfacing` **without mutating certified stored levels** (`solid` remains `solid`).
  - Decay windows: `introduced` = 3 days (half-life 4d, floor `0.15`), `working` = 10 days (half-life 14d, floor `0.25`), `solid` = 21 days (half-life 30d, floor `0.35`); `aging` begins at 70% of the window (`AGING_THRESHOLD_RATIO = 0.70`).
  - **Lesson weave callbacks:** `select_due_concepts_for_lesson()` (called via `MasteryService.resolve_session_callbacks()`) surfaces overdue earlier concepts for upcoming lessons, prioritizing prerequisites first, then cross-track concepts, lower effective confidence, and most overdue items.
  - **Assessment review interleaving:** `select_due_concepts_for_assessment()` chooses overdue previously learned concepts (`working`/`solid` first, then prerequisites) to interleave onto later isolated assessments.
- **DAG classification & live `ConceptMap` projection (§6.3):**
  - `classify_concept_nodes()` classifies every concept as `is_frontier` (below `working` with all direct prerequisites at least `working`) or `is_locked` (`unseen` with unmet prerequisites).
  - `build_concept_map_mount()` projects all 7 tracks, 76 concepts, and 135 edges into a server-validated `ConceptMap` `WidgetMount` (checked via `widgets.registry.validate_mount`) bundled inside `MasteryOverviewResponse` for `/api/mastery`.

## Module map

| File | Responsibility |
| --- | --- |
| `mastery/decay.py` | Pure Pydantic decay schedule (`DECAY_WINDOWS_DAYS`, `HALF_LIFE_DAYS`, `FLOOR_CONFIDENCE`, `AGING_THRESHOLD_RATIO`), `evaluate_decay()`, `apply_decay()`, DAG unlock/frontier classification (`classify_concept_nodes()`), and due-concept selectors (`select_due_concepts_for_lesson()`, `select_due_concepts_for_assessment()`). Zero database or framework imports. |
| `mastery/views.py` | Typed API response models (`MasterySummary`, `ConceptMasteryStatus`, `ConceptEdgeInfo`, `MasteryOverviewResponse`, `ConceptMasteryDetailResponse`), `derive_node_status()`, and pure `build_concept_map_mount()` projection. |
| `mastery/service.py` | `MasteryService`: single orchestrator combining `CurriculumCatalog`, `MasteryRepository`, decay evaluation, lesson callback resolution (`resolve_session_callbacks()`), `/api/mastery` overview assembly (`get_overview()`), and `/api/mastery/{concept_id}` evidence inspection (`get_concept_detail()`). |
| `mastery/__init__.py` | Public package re-exports for decay primitives, `MasteryService`, and response/projection models. |

## Which file to edit to change behavior X

| To change behavior X | Edit this file |
| --- | --- |
| Change decay windows, half-lives, confidence floors, or `aging` threshold | `mastery/decay.py` (`DECAY_WINDOWS_DAYS`, `HALF_LIFE_DAYS`, `FLOOR_CONFIDENCE`, `AGING_THRESHOLD_RATIO`, `evaluate_decay`) |
| Change which overdue concepts resurface in lessons or get interleaved into assessments | `mastery/decay.py` (`select_due_concepts_for_lesson`, `select_due_concepts_for_assessment`) |
| Change how a concept is marked `frontier` vs `locked` from prerequisite mastery | `mastery/decay.py` (`classify_concept_nodes`) and `mastery/views.py` (`derive_node_status`) |
| Change the `ConceptMap` widget props, node/edge fields, or default selected concept | `mastery/views.py` (`build_concept_map_mount`) |
| Change `/api/mastery` overview summary counts, due-for-refresh ordering, or `/api/mastery/{concept_id}` detail assembly | `mastery/service.py` (`_build_statuses`, `get_overview`, `get_concept_detail`) and `mastery/views.py` |
| Change how lesson callbacks combine authored callbacks with decayed resurfacing concepts | `mastery/service.py` (`resolve_session_callbacks`) |
| Change evidence storage, default confidence/decay dates on write, or the test-only `solid` rule (§9.1) | `persistence/mastery_repo.py` |
| Change `/api/mastery` HTTP routes or auth wiring | `api/mastery.py` |

## Hard rules (AST-enforced in `tests/test_boundaries.py`)

- **Strict dependency boundary:** `mastery/` MUST NEVER import `agent`, `retrieval`, `fastapi`, `starlette`, `httpx`, `openai`, `anthropic`, or `pinecone`.
- **Test-only `solid` & non-destructive decay:** Only isolated assessment passes grant `solid` (`persistence/mastery_repo.py`); time decay lowers `effective_confidence` and sets `needs_resurfacing` without overwriting stored certified mastery levels.
- **No gamification:** No gamified counters, rankings, awards, or timers anywhere in mastery state or views.
