# `labs/` — Isolated Real-World Lab Domain Runtime & Firewall

Plain-language guide to how Diversified runs **Real-World Labs** on a **Learner**'s persistent **Anchor Company** without leaking server-only Trap Cards, breaching syllabus firewalls, or coupling to the isolated **Mastery Test** runtime.

## What Goes In
- Authored `LabDefinition` specifications (allowed syllabus concepts, fixed contrast peer pairings, and server-only `TrapCard` challenges).
- Protocol ports only: `ModelPort` / `StreamingModelPort` from `agent.ports` (for Phase 1 hints on `tutor` and Phase 2 *Defend Your Call* inference on `tutor_deep`), `RetrievalPort` from `retrieval.ports` (strictly scoped to `lab_guide` excerpts), `LabRepositoryPort`, `LabMisconceptionPort`, `LabMasteryRecallPort`, and `LabProgressionPort`.
- Frozen audited SEC Form 10-K company library snapshots (`content/datasets/real_world_lab_library.json`, strictly excluded from Pinecone).

## What Comes Out
- Client-safe `LabListResponse` and `LabWorkspaceView` payloads stripped of all server-only `TrapCard` prompts during Phase 1 (`GET /api/labs`, `start`, `checkpoint`, `commit`).
- Validated A2UI v1.0 `VisualSurfaceSnapshot` (`catalog_id="diversified.v2"`, `mode="lab"`) for both Lab 1.1 (strictly honoring `1_00`–`1_04a`) and Lab 1.2 (full Class 1 `1_00`–`1_06a` ratios, Basis A→B leases, R&D capitalization, SBC/RSU FCF, and live `0%` to `-30%` revenue shock).
- Lab 1.1 → Lab 1.2 carryover context: injects a concise Lab 1.1 Decision Brief digest when the learner stayed on the same Anchor Company, or a deterministic neutral `baseline_snapshot` when Lab 1.1 was skipped or the learner switched Anchor Companies.
- Pair-filtered Phase 2 `TrapCard` sets injected solely into the volatile server-side Phase 2 prompt envelope (`labs/prompts.py`).
- Deterministic `[ERR]` conceptual-error gating writing `active` `misconception_ledger` rows and linking directly to the relevant Class 1 Lesson until **Revise Brief** + clean re-defense marks them `resolved`, while `[OP]` judgment stress-testing asks `<= 1` concise counterweight question with zero buy/sell advice.
- Persisted `DecisionBrief` records (including neutral `baseline_snapshot` records on optional skip or Anchor switch) plus active-recall interval advances (`working` / `review_stage`, never granting `solid`).

## Module Inventory
- `labs/__init__.py` — Public re-export facade for Lab runtime service, models, protocol ports, SSE bridge, firewall guards, and Core-8 library loaders.
- `labs/ports.py` — Protocol contracts (`LabRepositoryPort`, `LabMisconceptionPort`, `LabMasteryRecallPort`, `LabProgressionPort`, `LabRuntimeDeps`) binding `labs/` exclusively to `agent.ports` and `retrieval.ports`.
- `labs/errors.py` — Typed domain exceptions (`UnknownLabError`, `LabLockedError`, `AnchorRequiredError`, `InvalidLabInputError`).
- `labs/firewall.py` — Deterministic Trap Card stripping (`strip_trap_cards_for_client`), active pair selection (`select_phase2_trap_cards`), syllabus concept firewall (`is_concept_allowed_in_lab`, `filter_allowed_concepts`, `build_lab_guide_query`), and ingestion source guard (`assert_not_lab_filing_source`).
- `labs/filing_models.py` — Pure Pydantic schemas for audited SEC Form 10-K statement snapshots, multi-year R&D histories, ASC 842 lease schedules, `-20%` revenue shock splits, and 60-month return series (`2021-12`–`2026-11`).
- `labs/library_models.py` — Validated Core-8 container schemas (`Core8CompanyEntry`, `BaselineSnapshot`, `FilingTrapSpec`, `LabSpecEntry`, `RealWorldLabLibrary`) enforcing `$0` latest-FY accounting identities, positive book equity, neutral filing baselines, fixed contrast peers, and Lab 1.1 `1_00`–`1_04a` Trap Card firewall invariants.
- `labs/library.py` — Pure cached loader (`load_real_world_lab_library`, `list_starter_companies`, `list_all_companies`, `get_company`, `get_contrast_peer`, `get_baseline_snapshot`, `get_lab_definition`, `get_filing_traps_for_pair`) and deterministic Class 1 verifier bridges (`verify_company_lab1_1`, `verify_company_lab1_2`).
- `labs/models.py` & `labs/models_screen.py` — Client-safe Pydantic view models (`CompanyCardView`, `LabFilingLine`, `LabComputedMetric`, `LabCarryoverContext`, `Lab12ClientScreenParams`, `LabPhase1Inputs`, `LabPhase1Verification`, `LabConversationTurn`, `LabRemediationNotice`, `LabWorkspaceView`, `LabCatalogItem`, `LabListResponse`) containing zero Trap Card fields.
- `labs/carryover.py` — Lab 1.1 → Lab 1.2 Decision Brief digest and Anchor Company switch neutral `baseline_snapshot` resolver (`resolve_lab_carryover`, `format_carryover_prompt_block`).
- `labs/dispatch.py` — Central Lab-ID router dispatching workspace builders, Phase 1 verifiers, A2UI surfaces, verdict validators, and active-recall concept lists across `lab.1_1` and `lab.1_2`.
- `labs/lab1_1_data.py` — Pure deterministic Lab 1.1 filing rows, `/computed/*` metrics, evidence pills, and neighborhood-clinic tie-back metadata respecting the `1_00`–`1_04a` firewall.
- `labs/lab1_2_data.py` & `labs/lab1_2_lines.py` — Pure deterministic Lab 1.2 filing rows, 4-family + stress `/computed/*` metrics (from `core/finance/lab_screen.py`), dual Lender/Owner verdict options, and 60 fps TS mirror parameters (`Lab12ClientScreenParams`).
- `labs/phase1.py` — Deterministic 4-step Phase 1 verifier (`verify_lab1_1_phase1`) checking cash-bridge line tagging, Headline FCF, payout funding gap, cash + restricted cash reconciliation, clinic tie-back, verdict, 2–3 evidence pills, and falsifier against `core/finance/lab_checks.py`.
- `labs/lab1_2_phase1.py` — Deterministic 4-step Phase 1 verifier (`verify_lab1_2_phase1`) checking statement tagging, Basis B / R&D-adjusted ROIC, baseline & `-20%` stressed All-In Interest Coverage, coverage-break diagnostic, Lender vs. Owner diagnostic, dual Lender+Owner verdicts, 2–3 evidence pills, and falsifier.
- `labs/phase2.py` & `labs/lab1_2_phase2.py` — Server-only Phase 2 evaluator (`evaluate_phase2_turn`, `sanitize_lab_paragraphs`, `build_final_trap_outcomes`) detecting deterministic check mismatches and all 24 Class 1 `[ERR]` Trap Cards (8 Lab 1.1 + 16 Lab 1.2), writing `misconception_ledger` remediation notices, and stripping any buy/sell advice.
- `labs/prompts.py` & `labs/prompts/lab_tutor_v1.md` — Cacheable Lab system prefix, strict `NativeOutput(..., strict=True)` reply schemas (`LabHintReply`, `LabDefenseReply`), Phase 1 hint prompt builder (zero Trap Cards), and Phase 2 defense prompt builder (server-only active-pair Trap Cards + Lab 1.1 carryover/baseline digest).
- `labs/visual_surface.py` & `labs/lab1_2_surface.py` — Validated A2UI v1.0 `VisualSurfaceSnapshot` builders (`build_lab1_1_visual_surface`, `build_lab1_2_visual_surface`) validated via `visuals.validator.validate_snapshot`.
- `labs/state.py` — Session `visual_state` parsers, deterministic neutral `baseline_snapshot` / draft `DecisionBrief` builders, and `project_lab_workspace_view`.
- `labs/turn_runner.py` — Two-phase turn preparation (`prepare_lab_turn`) and persistence finalization (`finalize_lab_turn`) handling Phase 1 hints, Phase 2 `[ERR]` blockers, `[OP]` stress turns, `misconception_ledger` resolution, completed `DecisionBrief` saves, and active-recall interval advances.
- `labs/service.py` — `RealWorldLabService` orchestrating Anchor Company onboarding/switching, optional Lab skip, Phase 1 checkpoints/commits, Phase 2 defense turns, and chronological Decision Brief history.
- `labs/offline_model.py` — Deterministic offline `LabModelPortAdapter` (`StreamingModelPort`) with zero provider SDK imports and live-site delegation.
- `labs/stream.py` — 7-frame SSE streaming bridge (`stream_lab_turn_sse`: `ack`, `status`, `visual`, `delta`, `reset`, `final`, `error`).

## Which File To Edit
| To change... | Edit |
| --- | --- |
| Lab storage/inference/retrieval/progression protocol seams | `labs/ports.py` |
| Trap Card client stripping, pair selection, or syllabus concept firewall rules | `labs/firewall.py` |
| Frozen audited Core-8 SEC 10-K figures, baselines, and 24 Class 1 Trap Cards | `content/datasets/real_world_lab_library.json` |
| Lab 1.1 filing lines, `/computed/*` metrics, or Phase 1 deterministic checks | `labs/lab1_1_data.py`, `labs/phase1.py` |
| Lab 1.2 filing lines, 4-family/stress metrics, Phase 1 checks, or Trap regexes | `labs/lab1_2_data.py`, `labs/lab1_2_lines.py`, `labs/lab1_2_phase1.py`, `labs/lab1_2_phase2.py` |
| Lab 1.1 / Lab 1.2 A2UI v1.0 left-stage surface projections | `labs/visual_surface.py`, `labs/lab1_2_surface.py` |
| Lab 1.1 → Lab 1.2 carryover digest or Anchor switch neutral baseline | `labs/carryover.py`, `labs/dispatch.py` |
| Phase 2 `[ERR]` vs `[OP]` Trap Card evaluation or buy/sell guard | `labs/phase2.py`, `labs/turn_runner.py` |
| Phase 1 hint / Phase 2 defense structured prompts or output schemas | `labs/prompts.py`, `labs/prompts/lab_tutor_v1.md` |
| Anchor onboarding, skip, switch, checkpoint, commit, or brief orchestration | `labs/service.py`, `labs/state.py` |
| Offline deterministic Lab replies or SSE frame framing | `labs/offline_model.py`, `labs/stream.py` |

## Boundary & Isolation Rules
- **Protocol-only inference & retrieval (AST-enforced):** `labs/` may import `agent.ports` and `retrieval.ports` only — never concrete `agent.*` or `retrieval.*` implementation modules, never `pinecone`, and never provider SDKs (`openai`, `anthropic`, `pydantic_ai.providers`, `pydantic_ai.models`).
- **Mutual isolation from Mastery Tests (AST-enforced):** `labs/` never imports `assessment`, and isolated `assessment/` runtime + `api/assessment.py` + `mastery/` never import `labs`.
- **Zero raw Lab filings in Pinecone:** Verified SEC Form 10-K snapshots live strictly in deterministic JSON loaded by `labs/`, never embedded into vector search.
- **File budget:** Every module stays at or below 300 lines with `>= 85%` offline test coverage.
