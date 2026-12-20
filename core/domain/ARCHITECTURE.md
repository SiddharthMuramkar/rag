# `core/domain/` — Pure Domain Contracts (§2)

## What Goes In
- Raw JSON payloads from `content/` seed files, SQLite/Postgres rows, FastAPI request bodies, widget interaction events, and structured LLM outputs.

## What Comes Out
- Strictly validated Pydantic v2 domain models (`ConfigDict(extra="forbid")`) shared by every backend package and compiled into `web/src/generated/domain.ts` by `scripts/generate_ts_types.py`.

## Module Inventory
- `core/domain/__init__.py` — Single import facade re-exporting all domain models, slug ID types, and literals.
- `core/domain/ids.py` — Regex-constrained slug identifier types (`SlugId`, `TrackId`, `ModuleId`, `SessionId`, `LessonId`, `BeatId`, `ConceptId`, `ObjectiveId`, `ItemId`, `AssessmentId`, `AttemptId`, `ResponseId`, `ChunkId`, `UserId`, `WidgetName`, `LabId`, `BriefId`, `GoalId`, `SurfaceId`, `ComponentId`, `TrapCardId`, `MisconceptionId`, `TickerSymbol`).
- `core/domain/concepts.py` — `Concept` (`difficulty: 1..5`, `abbreviations`), `ConceptEdge` (rejects self-loops), and `Objective` (`outcome_ref: 1..7`).
- `core/domain/curriculum.py` — `Track` (tracks `1..7`), `Module`, `Session` (`callbacks`, `is_capstone`), dual-mode `Lesson` (`v1_beats` + `v2_ladder` with `LadderRung`, `LearningGoal`, `PracticeQuestion`), `Beat`, `Paragraph`, `CheckQuestion`, `WidgetMount`, `BeatAnchor`, legacy `TutorTurn`, and lean strict `TutorReply` / `GoalEvidenceUpdate`.
- `core/domain/assessment.py` — Discriminated `Item` union across all 5 item types with `provenance`, `form_group`, and `exhibit_ready` metadata, `AssessmentItem`, `AssessmentItemRole`, `Assessment` (`frozen=True`, `item_roles`), `Attempt`, `Response`, `ItemGrade`, `CriterionScore`, `RemediationTarget`, and `ConceptBreakdown`.
- `core/domain/mastery.py` — `MasteryLevel` (`unseen`, `introduced`, `working`, `solid`), `EvidenceKind`, `Mastery` (with expanding `review_stage`), `EXPANDING_DECAY_WINDOWS_DAYS` (`solid` 21→45→90→180d, `working` 10→21d, `introduced` 3d), pure active-recall transition reducers (`compute_lesson_transition`, `compute_active_recall_transition`, `compute_assessment_transition`), `MasteryEvidence`, `Enrollment`, `LessonProgress` (with `active_rung`, `visual_state`, `goal_evidence`), three-state `MisconceptionEntry`, `RemediationStep`, and `RemediationPath`.
- `core/domain/retrieval.py` — `SourceKind` (`lecture`, `slide`, `sheet`, `post`, `lab_guide`), `PedagogicalRung`, `ReasoningEffort`, `SourceRef`, multi-session `Chunk` (`session_ids`, `pedagogical_rung`), `Query` (supports tangent `preview_only=True`), `Hit`, extended `ModelCallRecord` telemetry, and `RetrievalCallRecord`.
- `core/domain/labs.py` — `AnchorCompanySelection`, server-only `TrapCard`, `LabDefinition` / client-safe `LabClientView`, `EvidencePill`, `LabVerdict`, `TrapOutcome`, `DecisionBrief`, and `LabSessionState`.
- `core/domain/visual_bindings.py` — RFC 6901 `@path` binding models (`DataBinding`, `ComputedBinding`, `InputBinding`, `AnnotationBinding`) and shared visual literal types.
- `core/domain/visual_components.py` — Strictly typed 10-primitive A2UI v1.0 visual component models (`VisualStage`, `MetricStrip`, `EquationBar`, `ComparisonTable`, `ChartSeries`, `ConceptSorter`, `ControlGroup`, `Callout`, `FlowDiagram`, `DecisionPrompt`).
- `core/domain/visuals.py` — A2UI v1.0 wire envelope models (`CreateSurface`, `UpdateComponents`, `UpdateDataModel`, `DeleteSurface`, `VisualAction`, `VisualSurfaceSnapshot`, `VisualEnvelope`) with zero untyped dicts.
- `core/domain/widgets.py` — `Widget` catalog entry (`props_schema`, `event_schema`) and persisted `WidgetEvent`.
- `core/domain/entitlements.py` — Pure purchase/entitlement contracts (`EntitlementStatus`, `PaymentEventType`, `AccessDecisionReason`, `OfferPlan`, `LearnerEntitlement`, `PaymentWebhookEvent`, `EntitlementAccessDecision`) and deterministic reducers (`apply_payment_event`, `evaluate_course_access`) with idempotency, out-of-order protection, grandfathering, and strict isolation from navigation `unlock_all`.

## Which File To Edit
| To change... | Edit |
| --- | --- |
| Slug ID prefixes or character constraints | `core/domain/ids.py` |
| `Concept`, `ConceptEdge`, or `Objective` | `core/domain/concepts.py` |
| `Track`, `Module`, `Session`, `Lesson`, `Beat`, `Paragraph`, `CheckQuestion`, `WidgetMount`, or `TutorTurn` | `core/domain/curriculum.py` |
| `Item` variants, `Assessment`, `Attempt`, `Response`, or grading models | `core/domain/assessment.py` |
| `Mastery`, `MasteryEvidence`, `Enrollment`, `LessonProgress`, or `RemediationPath` | `core/domain/mastery.py` |
| `Chunk`, `Query`, `Hit`, `SourceRef`, `ModelCallRecord`, or `RetrievalCallRecord` | `core/domain/retrieval.py` |
| `AnchorCompanySelection`, `LabDefinition`, `LabClientView`, `DecisionBrief`, `LabSessionState`, or `TrapCard` | `core/domain/labs.py` |
| A2UI v1.0 `@path` bindings, 10 visual primitives, or wire envelopes | `core/domain/visual_bindings.py`, `core/domain/visual_components.py`, `core/domain/visuals.py` |
| `Widget` metadata or `WidgetEvent` | `core/domain/widgets.py` |
| Purchase offers, learner entitlements, payment event reduction, or course access evaluation | `core/domain/entitlements.py` |
| Public package exports after adding a model | `core/domain/__init__.py` |

After any edit here, regenerate TypeScript contracts (`uv run python scripts/generate_ts_types.py`) and run `uv run pytest tests/test_domain.py`.

## Boundary & Isolation Rules
- **Pure Pydantic only:** `core/domain/` imports **only** the Python standard library, `pydantic`, and sibling `core.domain.*` modules — never FastAPI, Pydantic AI, Pinecone, OpenAI, Anthropic, SQLite, or Postgres (AST-enforced by `tests/test_boundaries.py`).
- **No silent extra fields:** Every model sets `ConfigDict(extra="forbid")`.
- **No gamification (§1.4):** Zero banned tokens (`streak`, `leaderboard`, `badge`, `xp_points`, `countdown`, `timer_seconds`) in `core/domain/` (`tests/test_boundaries.py`).
- **Python ↔ TypeScript lockstep:** `tests/test_boundaries.py` runs `scripts/generate_ts_types.py --check` so generated TS types cannot drift.
