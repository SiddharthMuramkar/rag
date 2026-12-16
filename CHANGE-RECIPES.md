# Diversified Change Recipes

Literal, step-by-step instructions for the seven most common changes in Diversified. Every command below runs offline with zero live API spend (`RAGBOT_OFFLINE=1`). See [ARCHITECTURE.md](ARCHITECTURE.md) for the high-level subsystem map and each package's `ARCHITECTURE.md` for internal helpers.

---

## 1. Add a new widget

Diversified enforces the **three-file rule** (`widgets/ARCHITECTURE.md`). `web/src/components/widgets/WidgetRenderer.tsx` dispatches widgets dynamically from the auto-generated `web/src/generated/widgetRegistry.ts`, so you do **not** edit `WidgetRenderer.tsx` by hand.

### Files to touch (in order)
1. **`widgets/schemas/<snake_name>.py`** (new file) — Define and export `TITLE`, `TEACHES`, `CONCEPT_IDS` (valid `concept.*` IDs from `content/concepts/*.json`), `PROPS_MODEL`, `EVENT_MODEL`, and `build_fixture()`. Use real filings/rates via `widgets/schemas/_datasets.py` (`content/datasets/real_statements.json`, `content/datasets/damodaran_2026.json`) — never placeholder values. If new financial formulas are required, add pure stdlib functions in `core/finance/` and mirror them in `web/src/lib/financeMath.ts`.
2. **`widgets/registry.py`** — Add one `("<PascalName>", "widgets.schemas.<snake_name>")` entry to `REGISTRY`.
3. **`web/widgets/<PascalName>.tsx`** (new file) — Default-export a self-explanatory React component typed with `WidgetComponentProps<"<PascalName>">` from `@/generated/widgets`. Wrap every financial abbreviation with `<Abbrev />` (`web/src/components/widgets/Abbrev.tsx`) and emit typed events through `onWidgetEvent`.
4. **Run codegen** — Execute `uv run python scripts/generate_ts_types.py` to regenerate `web/src/generated/widgets.ts` (props/event types + Zod validators) and `web/src/generated/widgetRegistry.ts` (wiring `<PascalName>` into `web/src/components/widgets/WidgetRenderer.tsx`).
5. **`content/sessions/track_<n>_*.json`** — Add a `WidgetMount` for `"<PascalName>"` in at least one `Beat.widgets` list so learners reach it in curriculum sessions (and to satisfy the all-registered-widgets-mounted boundary check).
6. **`tests/test_boundaries.py`, `tests/test_widgets.py`, & `web/widgets/widgets.test.tsx`** — Add `"<PascalName>"` to `required_widgets` and update the `mounted_names` count in `tests/test_boundaries.py`; add schema/event round-trip tests in `tests/test_widgets.py` and a React render/interaction test in `web/widgets/widgets.test.tsx`. Inspect the live fixture card at `/dev/widgets` (`web/src/app/dev/widgets/page.tsx`).

### Command that verifies it worked
```bash
uv run python scripts/generate_ts_types.py --check && RAGBOT_OFFLINE=1 uv run pytest tests/test_widgets.py tests/test_boundaries.py -q && pnpm --dir web typecheck && pnpm --dir web test widgets/widgets.test.tsx src/components/widgets/WidgetRenderer.test.tsx
```

---

## 2. Add a new session

Sessions, Objectives, and Lessons/Beats live as module bundles in `content/sessions/*.json`, cross-validated against the Concept DAG by `core/loader.py` and seeded into SQL on startup by `persistence/seed.py`. Every `Objective` requires at least **4 reviewed seed items** in `content/items/` so retakes draw fresh questions.

### Files to touch (in order)
1. **`content/concepts/track_<n>_*.json`** (if introducing new concepts) — Define every `concept_id` referenced by the session and set `introduced_in_session_id` to the new `session.<slug>` (see Recipe 7).
2. **`content/curriculum/tracks.json`** (only if creating a brand-new Module) — Add the new `module.<slug>` to the parent Track's `module_ids`.
3. **`content/sessions/track_<n>_*.json`** — Append the new `session.<slug>` to `module.session_ids` and add a `{ "session", "objectives", "lesson" }` bundle under `sessions`:
   - Every session with `order > 1` in its track must declare at least one earlier `concept_id` in `session.callbacks` (`ConceptGraph.validate_session_callbacks` in `core/dag.py`).
   - Every `WidgetMount` in `lesson.beats[*].widgets` must reference a registered widget from `widgets/registry.py` (the `"$real_statements"` token hydrates automatically from `content/datasets/real_statements.json`).
4. **`content/items/track_1_and_3_items.json` or `content/items/track_2_4_5_6_7_items.json`** (or a new `content/items/*.json`) — Author at least 4 reviewed (`"reviewed": true, "active": true`) seed items per new `Objective`. Point every distractor and `remediation_beat_id` to valid concepts and beats in the session (`assessment/item_bank.py` validates all references).
5. **`tests/test_capstone.py`** — Update the expected total session count assertion (`len(sessions)`) if you expanded the 12-session baseline, and verify the new session unlocks cleanly when its prerequisites reach `working`.

### Command that verifies it worked
```bash
RAGBOT_OFFLINE=1 uv run pytest tests/test_dag.py tests/test_domain.py tests/test_boundaries.py tests/test_assessment.py tests/test_capstone.py -q
```

---

## 3. Change what the tutor does when a user is confused

Confusion handling separates deterministic DAG planning from LLM prose: `agent/checks.py` detects confusion signals, `agent/decomposition.py` walks the Concept DAG to the learner's deepest unmastered prerequisite frontier and builds the mandatory reassembly chain, `agent/turn_planner.py` computes the next state, and `agent/tutor.py` renders a schema-validated `TutorTurn` using `agent/prompts/tutor_v1.md`.

### Files to touch (in order)
1. **`agent/checks.py`** — Edit `_CONFUSION_PHRASES` or `is_confusion_signal()` to change what learner phrasing triggers decomposition, or `evaluate_check_answer()` to change comprehension check grading.
2. **`agent/decomposition.py`** — Edit `advance_decomposition()` (frontier walk via `ConceptGraph.find_frontier`), `select_widget_for_concept()` (remediation widget selection from `widgets/registry.py`), `build_decomposition_check()` (single-concept probe), or `build_reassembly_statement()` (explicit frontier-to-target reassembly).
3. **`agent/turn_planner.py`** — Edit `plan_lesson_turn()` if changing how `action="confused"`, wrong check answers, or completed remediation steps update `LessonProgress` and `RemediationPath`.
4. **`agent/prompts/tutor_v1.md`, `agent/tutor.py`, & `agent/tutor_validation.py`** — Update the **Adaptive Decomposition & Mandatory Reassembly** instructions (or create `agent/prompts/tutor_v<N>.md` and bump `PROMPT_VERSION` in `agent/tutor.py` so `model_calls.prompt_version` tracks the rollout), update `TutorDeps` in `agent/tutor.py` if context changes, and update structured output validators (`validate_tutor_turn`, `validate_widget_mounts`, `validate_reassembly`) in `agent/tutor_validation.py`.
5. **`agent/adapters/offline_composer.py` & `agent/adapters/offline_adapter.py`** — Mirror the updated confusion/reassembly turn composition and tool call order so zero-key offline mode and CI stay faithful to live behavior.
6. **`tests/test_decomposition.py` & `tests/test_tutor.py`** — Update or add tests covering confusion detection, multi-level DAG walkback, widget mounting at each step, and explicit reassembly before `advance=True`.

### Command that verifies it worked
```bash
RAGBOT_OFFLINE=1 uv run pytest tests/test_decomposition.py tests/test_tutor.py tests/test_boundaries.py -q
```

---

## 4. Swap the vector store

All retrieval callers depend strictly on `VectorStorePort` (`retrieval/ports.py`). Adapters are selected by environment configuration inside `retrieval/adapters/factory.py`, so `retrieval/service.py`, `agent/`, and `api/` require zero edits.

### Files to touch (in order)
1. **`retrieval/ports.py`** — Verify your implementation matches `VectorStorePort` (`store_id`, `upsert`, `query` with mandatory `concepts` hard filter plus optional `tracks`, `max_difficulty`, `source_kinds`, `top_k`, `count`, `clear`). Keep vendor types out of `ports.py`.
2. **`retrieval/adapters/<new_store>.py`** (new file) — Implement `VectorStorePort` following `retrieval/adapters/memory_store.py` and `retrieval/adapters/pinecone_store.py`. Keep all vendor SDK imports strictly inside this adapter file and enforce hard `concepts` and `max_difficulty` filtering inside `query()`.
3. **`retrieval/adapters/factory.py`** — Add a new `elif store_choice == "<name>":` branch in `build_adapters()` that lazy-imports your adapter when `DIVERSIFIED_VECTOR_STORE=<name>` is set (keeping `RAGBOT_OFFLINE=1` pinned to `"memory"`).
4. **`tests/test_boundaries.py`** — Add an AST boundary test modeled on `test_pinecone_only_in_pinecone_adapter` ensuring the new vector store SDK is never imported outside `retrieval/adapters/<new_store>.py`.
5. **`tests/test_retrieval.py`** — Add contract tests for the new adapter covering `upsert`, `count`, `clear`, hard concept-filter precision (`1.0`), and `max_difficulty` compliance (`1.0`).

### Command that verifies it worked
```bash
RAGBOT_OFFLINE=1 uv run pytest tests/test_retrieval.py tests/test_boundaries.py -q && RAGBOT_OFFLINE=1 uv run python -m retrieval.cli ingest && RAGBOT_OFFLINE=1 uv run python -m retrieval.cli eval
```
To benchmark a newly wired store in a local or staging environment (using your environment's store configuration without committing secrets), run `uv run python -m retrieval.cli --store <name> ingest` followed by `uv run python -m retrieval.cli --store <name> eval` and confirm `concept_precision=1.0000`, `difficulty_compliance=1.0000`, and `recall@k` above the `--min-recall` threshold in `retrieval/cli.py`.

---

## 5. Swap the model

Every LLM call routes through `ModelPort` (`agent/ports.py`) implemented by `PydanticAIModelAdapter` (`agent/adapters/pydantic_ai_adapter.py`). Tutoring, item generation, and rubric grading can each run on a different model, and every invocation writes a `ModelCallRecord` row to SQL `model_calls` (`persistence/model_calls.py`, visible at `/api/dev/calls` and `/dev/traces`).

### Files to touch (in order)
1. **Runtime config (for existing providers: `offline`, `openai`, `vercel_gateway`, `lithos`)** — No code changes needed. Set `TUTOR_MODEL`, `ITEM_GEN_MODEL`, and/or `GRADING_MODEL` using `<provider>:<model_id>` syntax resolved by `ModelRoutingConfig.from_env()` in `agent/ports.py` (keep `RAGBOT_OFFLINE=1` for local deterministic runs).
2. **`agent/ports.py`** (only if changing default models or adding a new provider) — Update `ProviderKind`, `_resolve_site()`, and default model IDs in `ModelRoutingConfig.from_env()`. Never import provider SDKs in `agent/ports.py`.
3. **`agent/adapters/pydantic_ai_adapter.py`** (only if adding a new provider SDK) — Add the provider branch in `_construct_provider_model()`. This is the sole file allowed to import `pydantic_ai.models.*` and `pydantic_ai.providers.*`.
4. **`tests/test_decomposition.py` & `tests/test_boundaries.py`** — Add routing and `list_model_calls()` logging assertions in `tests/test_decomposition.py` (confirming `call_site`, `model_id`, `prompt_version`, latency, and `first_attempt_valid` persist via `persistence/model_calls.py`). If you introduced a new SDK package, add its module prefix to `banned_prefixes` in `test_provider_sdks_only_in_adapters` inside `tests/test_boundaries.py`.

### Command that verifies it worked
```bash
RAGBOT_OFFLINE=1 uv run pytest tests/test_decomposition.py tests/test_tutor.py tests/test_assessment.py tests/test_boundaries.py -q
```

---

## 6. Change how an item type is graded

Assessment grading is strictly isolated from the tutor and RAG retrieval (`tests/test_boundaries.py` forbids importing `agent` or `retrieval` anywhere in `assessment/runtime.py`, `assessment/submission.py`, `assessment/grader.py`, `assessment/open_graders.py`, `assessment/remediation.py`, or `api/assessment.py`). Closed, numeric, classification, and widget `model_task` items are graded deterministically; `interpretation` items run through an isolated `RubricGraderPort`.

### Files to touch (in order)
1. **`core/domain/assessment.py`** (only if adding/changing `Item` or `ItemGrade` schema fields) — Update the Pydantic contract and re-run `uv run python scripts/generate_ts_types.py` to keep `web/src/generated/domain.ts` synchronized.
2. **`assessment/grader.py`** — Edit `_grade_multiple_choice()`, `_grade_numeric()` / `normalize_unit()` / `_UNIT_ALIASES`, `_grade_classification()`, or `grade_item()` dispatch for closed/numeric/classification rules.
3. **`assessment/open_graders.py`** — Edit `recompute_model_metrics()` / `grade_model_task()` (always recomputing via `core/finance/` so client-spoofed outputs fail) or `grade_interpretation()` (enforcing rubric coverage and point bounds).
4. **`assessment/prompts/grader_v1.md` & `assessment/adapters/rubric_grader.py`** (if changing open-ended rubric scoring) — Update the versioned grader prompt (or add `assessment/prompts/grader_v<N>.md` and bump `GRADER_PROMPT_VERSION` in `assessment/adapters/rubric_grader.py`) and adjust `_format_grading_prompt()` while keeping `RubricGradingDeps` strictly limited to item, rubric, and learner response.
5. **`assessment/runtime.py`, `assessment/submission.py`, & `assessment/remediation.py`** (only if changing objective pass rules, critical-objective gating, or per-Concept beat routing) — Preserve zero imports of `agent` or `retrieval` and keep atomic attempt sealing + mastery evidence persistence inside `assessment/submission.py` (invoked by `assessment/runtime.py`) calling `persistence/assessment_repo.py` and `persistence/mastery_repo.py` in one transaction.
6. **`tests/test_assessment.py` & `tests/test_assessment_atomic.py`** — Add tests verifying the new grading behavior, tolerance/unit edge cases, spoofed-output rejection, and atomic mastery evidence recording.

### Command that verifies it worked
```bash
RAGBOT_OFFLINE=1 uv run pytest tests/test_assessment.py tests/test_assessment_atomic.py tests/test_boundaries.py -q
```
If step 1 changed `core/domain/assessment.py`, also run `uv run python scripts/generate_ts_types.py --check && pnpm --dir web typecheck`.

---

## 7. Add a new concept and wire its prerequisites

Concepts and prerequisite edges live together inside `content/concepts/track_<n>_*.json` (there is no separate `edges.json`). `core/loader.py` loads all `content/concepts/*.json` files into `ConceptGraph` (`core/dag.py`), which enforces unique IDs, valid endpoints, acyclicity (`CycleError`), and deterministic topological ordering.

### Files to touch (in order)
1. **`content/concepts/track_<n>_*.json`** — Append the new `Concept` (`concept_id: "concept.<slug>"`, `name`, `plain_definition`, `track_id`, `introduced_in_session_id`, `difficulty`, `abbreviations`) to `"concepts"`, and append every incoming and outgoing `ConceptEdge` (`prerequisite_id`, `dependent_id`, `reason`) to `"edges"`. Cross-track prerequisite edges are supported and belong in the dependent concept's track file.
2. **`content/concept_lexicon.json`** (and optionally `manual_add` / `manual_remove` in **`content/concept_tags.json`**) — Add deterministic phrase patterns under `"concept_patterns"["concept.<slug>"]` so Stage 3 tagging (`retrieval/pipeline/tagger.py`) links relevant Damodaran slides, notes, and transcripts to the new concept.
3. **`content/sessions/track_<n>_*.json`** (when teaching or calling back to the concept) — Reference `"concept.<slug>"` in the target `Objective.concept_ids`, `Beat.concept_id`, `Paragraph.terms`, or downstream `Session.callbacks`, and mount any associated widget if `widgets/schemas/<name>.py` declares it in `CONCEPT_IDS`.
4. **`tests/test_dag.py`** — Update the exact baseline counts (`len(concepts)`, `len(edges)`, `len(order)`) and add assertions checking `prerequisites_of()`, `dependents_of()`, and topological precedence for the new concept.

### Command that verifies it worked
```bash
RAGBOT_OFFLINE=1 uv run python -m retrieval.cli ingest && RAGBOT_OFFLINE=1 uv run pytest tests/test_dag.py tests/test_retrieval.py tests/test_boundaries.py -q
```
