# `core/domain/`: the shapes

Everything the backend passes around, stores or sends has its shape here, as a strict Pydantic v2 model (`ConfigDict(extra="forbid")`): an unknown field is an error, not a surprise later. `scripts/generate_ts_types.py` turns the ones the browser needs into TypeScript.

## Files

| File | What it describes |
| --- | --- |
| `ids.py` | How names look: `session.…`, `concept.…`, `formula.…`, `fra.…`, `sw.…`, `item.…`, `lab.…` and the rest |
| `curriculum.py` | The outline: `Track`, `Module` and `Session` |
| `steps.py` | A lesson: three `LessonStep`s (each with a `Scene`, optional `StepFormula`, `formula_refs`, and `StepQuestion`) and `TestQuestion`s with optional `RealScenarioRef` (zero clips or extras) |
| `scene.py`, `scene_cards.py`, `scene_controls.py` | The sixteen kinds of Widget (`Scene`), and what a learner can move in one |
| `scene_breakdown.py` | Wire-decoupled `LeanBreakdown6` (`BreakdownScene`, `BreakdownTutorOutput`, 6 low-failure views, `StrEnum` format allowlists, `BeforeValidator` name coercion) for Tutor Breakdown synthesis |
| `scene_breakdown_compile.py` | Pure compiler `breakdown_to_scene()` turning validated `BreakdownScene` into canonical `Scene` (`task=None`) |
| `formulas.py` | `StepFormula`, `FormulaDisplayFmt` (`Literal[...]`), `FormulaCatalogEntry` recall decks, `FormulaRecallState`, `FormulaRecallAttempt`, `FORMULA_DECAY_WINDOWS_DAYS = (3, 10, 21, 45, 90, 180)`, and Formula Vault API request/response contracts |
| `saved_widgets.py` | `SavedWidget`, `SavedWidgetSummary`, `SavedWidgetOutputs`, `SaveWidgetRequest` (strict `extra="forbid"` rejecting client `widget_spec`/`computed_outputs`), `UpdateSavedWidgetRequest`, `CopySavedWidgetRequest`, and `MAX_SAVED_WIDGETS_PER_LEARNER = 200` |
| `filings.py` | Pure audited filing models migrated from `labs/filing_models.py` |
| `company_snapshots.py` | `Core8CompanySnapshot`, `DamodaranCompanyStatements`, and `DamodaranMarketBenchmark` |
| `concepts.py` | An idea, a link between two ideas, and what a lesson is for |
| `mastery.py` | The four levels, non-demoting `solid` assessment and active-recall transitions, expanding decay windows (`EXPANDING_DECAY_WINDOWS_DAYS`), and `MisconceptionEntry` (`active` / `reviewed` / `resolved`) |
| `assessment.py` | A short test: the questions as they were frozen, what was answered, and how each question and idea went |
| `labs.py` | What is saved about the practice labs: the company looked at last, a decision, and the talk with the tutor |
| `retrieval.py` | A passage, a search, a result (`SourceRef` with optional cleanliness-gated `excerpt`), and one log row for each search and each model call |
| `entitlements.py` | Purchases and who may open what, worked out from payment events in any order |
| `__init__.py` | Offers all of the above from one place |

Some names are older than today's lessons and stay, because rows in people's databases use them: `beat.…` for the name of a step, the evidence kinds `lesson_ack`, `beat_check` and `widget_event`, and `BeatId`.

## Which file to edit

| To change | Edit |
| --- | --- |
| What a lesson file may contain | `steps.py`, `formulas.py`, and the `scene` files for Widgets |
| What a Lesson Widget or Breakdown Widget can be | `scene*.py`, then `core/scene/` and `web/src/components/scene/` |
| Formula Vault or Saved Widget contracts | `formulas.py` or `saved_widgets.py` |
| When an idea or formula is due for another look | `EXPANDING_DECAY_WINDOWS_DAYS` in `mastery.py`, or `FORMULA_DECAY_WINDOWS_DAYS` in `formulas.py` |
| What is logged about a model call or a search | `retrieval.py`, and a new migration for the column |

After any change, run `uv run python scripts/generate_ts_types.py` and `uv run pytest tests/test_domain.py tests/test_ts_codegen.py`.

## Rules that must stay true

- **Only Python and Pydantic.** `tests/test_boundaries.py` checks.
- **Every model refuses unknown fields (`extra="forbid"`).**
- **No streaks, badges, points, leaderboards or countdowns,** not even as a field. The same test looks for the words.
- **TypeScript is never behind.** `scripts/generate_ts_types.py --check` verifies all generated `.ts` files have zero drift and zero empty interfaces.
