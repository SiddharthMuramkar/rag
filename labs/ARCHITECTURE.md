# `labs/` — Isolated Real-World Lab Domain Runtime & Firewall

Plain-language guide to how Diversified runs **Real-World Labs** on a **Learner**'s persistent **Anchor Company** without leaking server-only Trap Cards, breaching syllabus firewalls, or coupling to the isolated **Mastery Test** runtime.

## What Goes In
- Authored `LabDefinition` specifications (allowed syllabus concepts, fixed contrast peer pairings, and server-only `TrapCard` challenges).
- Protocol ports only: `ModelPort` from `agent.ports` (for Phase 1 hints and Phase 2 *Defend Your Call* inference), `RetrievalPort` from `retrieval.ports` (strictly scoped to `lab_guide` excerpts), and `LabRepositoryPort` for **Anchor Company**, **Lab** session, and **Decision Brief** storage.
- Frozen audited SEC Form 10-K company library snapshots (`content/datasets/real_world_lab_library.json`, strictly excluded from Pinecone).

## What Comes Out
- Client-safe `LabClientView` payloads stripped of all server-only `TrapCard` prompts before Phase 1 rendering.
- Pair-filtered Phase 2 `TrapCard` sets injected solely into the volatile Phase 2 prompt envelope.
- Syllabus-firewalled `lab_guide` retrieval `Query` objects and hard guards blocking Lab filings or `postclass/` test files from vector ingestion.

## Module Inventory
- `labs/__init__.py` — Public re-export facade for Lab protocol ports, isolation/firewall guards, and the Core-8 filing library loader/models.
- `labs/ports.py` — Protocol contracts (`LabRepositoryPort`, `LabRuntimeDeps`) binding `labs/` exclusively to `agent.ports.ModelPort` and `retrieval.ports.RetrievalPort`.
- `labs/firewall.py` — Deterministic Trap Card stripping (`strip_trap_cards_for_client`), active pair selection (`select_phase2_trap_cards`), syllabus concept firewall (`is_concept_allowed_in_lab`, `filter_allowed_concepts`, `build_lab_guide_query`), and ingestion source guard (`assert_not_lab_filing_source`).
- `labs/filing_models.py` — Pure Pydantic schemas for audited SEC Form 10-K statement snapshots (`AnnualIncomeStatement`, `AnnualBalanceSheet`, `AnnualCashFlow`), multi-year R&D histories, ASC 842 lease schedules, `-20%` revenue shock splits, and 60-month return series (`2021-12`–`2026-11`).
- `labs/library_models.py` — Validated Core-8 container schemas (`Core8CompanyEntry`, `BaselineSnapshot`, `FilingTrapSpec`, `LabSpecEntry`, `RealWorldLabLibrary`) enforcing `$0` latest-FY accounting identities, positive book equity, neutral filing baselines, fixed contrast peers, and Lab 1.1 `1_00`–`1_04a` Trap Card firewall invariants.
- `labs/library.py` — Pure cached loader (`load_real_world_lab_library`, `list_starter_companies`, `list_all_companies`, `get_company`, `get_contrast_peer`, `get_baseline_snapshot`, `get_lab_definition`, `get_filing_traps_for_pair`) and deterministic Class 1 verifier bridges (`verify_company_lab1_1`, `verify_company_lab1_2`) backed by frozen `content/datasets/real_world_lab_library.json` (8 Core-8 companies + 24 filing-anchored Class 1 Trap Cards, permanently excluded from Pinecone).

## Which File To Edit
| To change... | Edit |
| --- | --- |
| Lab storage/inference/retrieval protocol seams | `labs/ports.py` |
| Trap Card client stripping, pair selection, or syllabus concept firewall rules | `labs/firewall.py` |
| SEC 10-K statement, schedule, shock-split, or return-series Pydantic schemas | `labs/filing_models.py` |
| Core-8 library, neutral baseline, or Trap Card validation invariants | `labs/library_models.py` |
| Frozen library loading, starter/all-8 lookup, peer lookup, or `LabDefinition` hydration | `labs/library.py` |
| Frozen audited Core-8 SEC 10-K figures, baselines, and 24 Class 1 Trap Cards | `content/datasets/real_world_lab_library.json` |
| Public package exports | `labs/__init__.py` |
| Pure Lab domain models (`LabDefinition`, `DecisionBrief`, `TrapCard`, etc.) | `core/domain/labs.py` |

## Boundary & Isolation Rules
- **Protocol-only inference & retrieval (AST-enforced):** `labs/` may import `agent.ports` and `retrieval.ports` only — never concrete `agent.*` or `retrieval.*` implementation modules, never `pinecone`, and never provider SDKs (`openai`, `anthropic`, `pydantic_ai.providers`, `pydantic_ai.models`).
- **Mutual isolation from Mastery Tests (AST-enforced):** `labs/` never imports `assessment`, and isolated `assessment/` runtime + `api/assessment.py` + `mastery/` never import `labs`.
- **Zero raw Lab filings in Pinecone:** Verified SEC Form 10-K snapshots live strictly in deterministic JSON loaded by `labs/`, never embedded into vector search.
- **File budget:** Every module stays at or below 300 lines with `>= 85%` offline test coverage.
