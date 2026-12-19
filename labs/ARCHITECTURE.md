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
- `labs/__init__.py` — Public re-export facade for Lab protocol ports and isolation/firewall guards.
- `labs/ports.py` — Protocol contracts (`LabRepositoryPort`, `LabRuntimeDeps`) binding `labs/` exclusively to `agent.ports.ModelPort` and `retrieval.ports.RetrievalPort`.
- `labs/firewall.py` — Deterministic Trap Card stripping (`strip_trap_cards_for_client`), active pair selection (`select_phase2_trap_cards`), syllabus concept firewall (`is_concept_allowed_in_lab`, `filter_allowed_concepts`, `build_lab_guide_query`), and ingestion source guard (`assert_not_lab_filing_source`).

## Which File To Edit
| To change... | Edit |
| --- | --- |
| Lab storage/inference/retrieval protocol seams | `labs/ports.py` |
| Trap Card client stripping, pair selection, or syllabus concept firewall rules | `labs/firewall.py` |
| Public package exports | `labs/__init__.py` |
| Pure Lab domain models (`LabDefinition`, `DecisionBrief`, `TrapCard`, etc.) | `core/domain/labs.py` |

## Boundary & Isolation Rules
- **Protocol-only inference & retrieval (AST-enforced):** `labs/` may import `agent.ports` and `retrieval.ports` only — never concrete `agent.*` or `retrieval.*` implementation modules, never `pinecone`, and never provider SDKs (`openai`, `anthropic`, `pydantic_ai.providers`, `pydantic_ai.models`).
- **Mutual isolation from Mastery Tests (AST-enforced):** `labs/` never imports `assessment`, and isolated `assessment/` runtime + `api/assessment.py` + `mastery/` never import `labs`.
- **Zero raw Lab filings in Pinecone:** Verified SEC Form 10-K snapshots live strictly in deterministic JSON loaded by `labs/`, never embedded into vector search.
- **File budget:** Every module stays at or below 300 lines with `>= 85%` offline test coverage.
