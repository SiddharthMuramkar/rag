# `retrieval/` — Concept-Filtered RAG Subsystem (§7)

## What Goes In
- **Ingestion:** Raw Damodaran slide decks (`prepared/text/*/slides/`), lecture transcripts (`transcripts/*/`), 28 *In-Practice*/*Tools* webcasts and 11 practical guide PDFs (`source_kind="lab_guide"`), and verified structured datasets (`content/datasets/real_statements.json`, `content/datasets/damodaran_2026.json`) mapped for all 163 sessions across all 7 classes via `content/curriculum/corpus_sources.json` (strictly excluding `postclass/` test and solution files, 16 legacy raw 10-Ks, 198 alternate MBA/UG transcripts, raw `.xls`/`.xlsx` dumps, and `real_world_lab_library.json`); plus the Concept DAG (`content/concepts/track_*.json`) and human-reviewable tagging files (`content/concept_lexicon.json`, `content/concept_tags.json`).
- **Queries:** Typed `Query` models (`core/domain/retrieval.py`) carrying optional `session_ids` (multi-Lesson session scope), `concepts`, `tracks`, `max_difficulty` ceiling (`1..5`), `source_kinds`, `preview_only`, and `k`.

## What Comes Out
- **Ingestion:** Inspectable per-stage artifacts in `data/pipeline/` (`data/pipeline/01_acquired.jsonl` → `data/pipeline/02_segmented.jsonl` → `data/pipeline/03_enriched.jsonl` → `data/pipeline/04_embedded.jsonl` → `data/pipeline/05_index.jsonl`, each paired with `data/pipeline/*.stats.json`, plus `data/pipeline/pipeline_report.json`), updated `content/concept_tags.json`, and 7,248 indexed chunks covering all 163 sessions, 39 lab guides, and 76 concepts (with zero `postclass/` or legacy-10K leaks) written with dense + sparse vectors through `VectorStorePort`.
- **Queries:** Ranked `list[Hit]` above the relevance floor (`DEFAULT_RELEVANCE_FLOOR = 0.12` offline / `NEURAL_RELEVANCE_FLOOR = 0.15` neural) after two-tier query rewriting (`< 2 ms` data-driven plain-English lexicon + conditional `<= 600 ms` `DeepSeek-V4.1-Flash-ultra` `reasoning_effort="none"` expansion on below-floor misses or explicit `preview_only=True` tangents), hybrid dense+sparse recall, confidence-tiered widening cascade (active Lesson + linked exhibits → current & completed Classes when top-1 rerank `< cascade_widen_floor` → bounded cross-Class tangent ONLY when `preview_only=True`), context-enriched reranking (`Concepts / Title / Locator + text`), and a persisted `RetrievalCallRecord` row in `retrieval_calls`.
- **Evaluation:** Two-tier benchmark (`retrieval/eval.py` + `retrieval/eval_calibration.py`) over `eval/retrieval_eval.json` (28 `expert` + 40 `beginner_regression` with realistic Lesson/Class scope and strict `max_difficulty = concept.difficulty`) plus the 42-case SHA-256-locked `eval/beginner_unseen.json` (`eval/beginner_unseen.sha256`, 18 Class 1 + 4 each Classes 2–7 across 6 categories, absorbing migrated `golden_set.json` negative & exhibit probes). Supports offline Tier 1 CI gates (`$0`) and `--live --sweep-floor --report-out` Tier 2 Pinecone/reranker calibration.

## Module Inventory
- `retrieval/__init__.py` — Re-exports `RetrievalService`, `SearchTrace`, protocol ports, and `run_retrieval_eval`.
- `retrieval/ports.py` — Protocol contracts (`EmbeddingPort`, `SparseEmbeddingPort`, `VectorStorePort`, `RerankerPort`, `RetrievalPort`) and `SparseVector` / `VectorRecord` / `ScoredRecord` models.
- `retrieval/lexicon_index.py` — Tokenizer, stemmer, and cached plain-English lexicon index built from `glossary.json`, `content/concepts/track_*.json`, and `content/concept_lexicon.json`.
- `retrieval/query_rewrite.py` — `< 2 ms` deterministic data-driven plain-English lexicon rewriter + bounded-timeout `expand_query_with_llm`.
- `retrieval/llm_rewrite.py` — Conditional `<= 600 ms` `DeepSeek-V4.1-Flash-ultra` (`reasoning_effort="none"`) query expander over stdlib `urllib.request` (zero provider SDK imports; rejects `OUT_OF_CORPUS`).
- `retrieval/call_log.py` — SQL `retrieval_calls` persistence/hydration helpers (`persist_retrieval_call`, `read_recent_calls`) and `SessionScopedRetrieval` wrapper.
- `retrieval/cascade.py` — Defense-in-depth `filter_safe_candidates`, `resolve_exclude_source_kinds` (blocks `lab_guide` from routine queries), `merge_reranked_hits`, `run_cascade_widening`, and `SearchTrace`.
- `retrieval/service.py` — `RetrievalService` (hybrid dense+sparse search, confidence-tiered `lesson` → `class_widen` → `tangent_preview` cascade, conditional LLM rewrite, relevance floor, SQL logging) and `SessionScopedRetrieval` re-export.
- `retrieval/eval_models.py` — Pydantic contracts (`EvalTier`, `EvalCase`, `EvalCaseResult`, `EvalReport`) for the two-tier benchmark harness.
- `retrieval/eval.py` — Benchmark loader, `verify_unseen_sha256`, and `run_retrieval_eval_with_traces` tracking recall@k, MRR, filter precision, difficulty compliance, negative rejection, zero-hit, exhibit top-3, LLM rewrite rate/p95, and leak invariants.
- `retrieval/eval_calibration.py` — Zero-extra-API-call `sweep_relevance_floors` (`0.05..0.40`), `recommend_floors`, Tier 1/Tier 2 `check_eval_gates`, and `CalibrationSummary` builder.
- `retrieval/cli.py` — CLI entrypoints (`uv run python -m retrieval.cli ingest|eval|search`, including `--live`, `--sweep-floor`, `--report-out`).
- `retrieval/adapters/`:
  - `__init__.py` — Adapter re-exports.
  - `factory.py` — Config-driven `build_adapters()` reading `RAGBOT_OFFLINE`, `DIVERSIFIED_VECTOR_STORE`, `DIVERSIFIED_EMBEDDINGS`, `DIVERSIFIED_SPARSE_EMBEDDINGS`, `DIVERSIFIED_RERANKER`, and `DIVERSIFIED_INDEX_PATH` (default `data/pipeline/05_index.jsonl`).
  - `local_embeddings.py` — Zero-network 384-dim `LocalHashEmbeddings` and `LocalSparseEmbeddings` with finance normalization (`normalize_finance_text`, `tokenize_finance_text`).
  - `memory_store.py` — Deterministic hybrid dense+sparse `InMemoryVectorStore` (JSONL snapshot I/O) and IDF-weighted `LexicalHybridReranker` for local dev and CI.
  - `openai_embeddings.py` — `OpenAIEmbeddings` (`text-embedding-3-small`, 384-dim) behind `EmbeddingPort`.
  - `pinecone_codec.py` — Pure-Python Pinecone metadata filter (`session_ids` `$in`), hybrid upsert/query payload codec, and context-enriched rerank document formatter (`0` `pinecone` SDK imports).
  - `pinecone_store.py` — `PineconeEmbeddings` (`llama-text-embed-v2` 1024d), `PineconeSparseEmbeddings` (`pinecone-sparse-english-v0`), `PineconeVectorStore` (native hybrid `dotproduct` dense+sparse with `alpha` scaling), and `PineconeReranker` (`bge-reranker-v2-m3`); thin re-export shims for `build_pinecone_filter`, `_chunk_to_metadata`, `_metadata_to_chunk`.
- `retrieval/pipeline/`:
  - `__init__.py` — Pipeline re-exports.
  - `models.py` — Stage contracts (`AcquiredDocument`, `RawSegment`, `SkippedItem`, `StageReport`, `PipelineResult`) and `PipelineDropError`.
  - `sources.py` — Declarative `CORE_SOURCES` manifest (`SourceSpec`) loaded from `content/curriculum/corpus_sources.json` mapping all 7 classes' slides, transcripts, 39 `lab_guide` webcasts/PDFs, and verified datasets while rejecting `postclass/`, legacy 10-Ks, alternate transcripts, spreadsheets, and Real-World Lab library files, plus `discover_source_files()`.
  - `sheet_entries.py` — Structured exhibit builders for `damodaran_2026.json` and 8-company `real_statements.json` (+ `1_05a` adjustment exhibits) with multi-Lesson `session_ids` binding.
  - `acquire.py` — Stage 1 (`acquire_corpus`): normalizes raw files, accounts for skips, writes `01_acquired.jsonl`.
  - `coverage.py` & `corpus_coverage_baseline.json` — Per-Class coverage ratchet enforcing Class 1 `strict` gates (`0` empty slides, `0` unpunctuated transcripts, `0` ASR blocklist hits) and Classes 2–7 non-regression ceilings plus `163/163` unique core transcript verification.
  - `chunking.py` — Sentence-bounded 700–900 char overlapping transcript windows (~120-char overlap) and 1-slide-per-chunk parser skipping tagged `<!-- cover -->`/`<!-- decorative -->` pages.
  - `segment.py` — Stage 2 (`segment_documents`): slide/page-bounded, overlapping transcript, `lab_guide`, and multi-session sheet chunking into `02_segmented.jsonl`.
  - `tagger.py` — Deterministic concept tagger reading `content/concept_lexicon.json` and human `manual_add` / `manual_remove` overrides in `content/concept_tags.json`.
  - `enrich.py` — Stage 3 (`enrich_segments`): attaches DAG concept tags, multi-Lesson `session_ids`, `pedagogical_rung`, direct prerequisites, difficulty (`1..5`), and `text_for_embedding`; writes `03_enriched.jsonl` and refreshes `content/concept_tags.json`.
  - `embed.py` — Stage 4 (`embed_chunks`): embeds chunks via `EmbeddingPort` and writes `04_embedded.jsonl`.
  - `index.py` — Stage 5 (`index_records`): idempotently replaces/upserts into `VectorStorePort` and writes `05_index.jsonl` for in-memory stores.
  - `runner.py` — `run_pipeline()` orchestrating Stages 1→5 + coverage ratchet and writing `data/pipeline/pipeline_report.json`.

## Which File To Edit
| To change... | Edit |
| --- | --- |
| Concept tags for specific chunks or matching phrases | `content/concept_tags.json` (`manual_add`/`manual_remove`) or `content/concept_lexicon.json`, then run `uv run python -m retrieval.cli ingest` |
| Raw courses, transcripts, or datasets included in the corpus | `retrieval/pipeline/sources.py` (and `retrieval/pipeline/acquire.py` for new sheet schemas) |
| Slide, transcript, or sheet chunking boundaries | `retrieval/pipeline/segment.py` (then re-run `ingest` and `eval`) |
| Track difficulty floors or embedding text formatting | `retrieval/pipeline/enrich.py` |
| Active vector store, embedder, or reranker selection | Env vars (`DIVERSIFIED_VECTOR_STORE`, `DIVERSIFIED_EMBEDDINGS`, `DIVERSIFIED_RERANKER`) or `retrieval/adapters/factory.py` |
| Lexical reranking weights or relevance score floor | `retrieval/adapters/memory_store.py` (`LexicalHybridReranker`) or `retrieval/service.py` (`DEFAULT_RELEVANCE_FLOOR`) |
| Fixed benchmark queries and locked holdout | `eval/retrieval_eval.json` (never tune `query_rewrite.py` against `eval/beginner_unseen.json`, locked by `eval/beginner_unseen.sha256`) |

## Boundary & Isolation Rules
- **Single Pinecone importer:** `retrieval/adapters/pinecone_store.py` is the **only** file in the repository allowed to import `pinecone` (AST-enforced by `tests/test_boundaries.py`).
- **Provider SDK isolation:** `retrieval/adapters/openai_embeddings.py` is the sole retrieval importer of `openai`; provider SDKs are forbidden outside `retrieval/adapters/` and `agent/adapters/` (`tests/test_boundaries.py`).
- **Protocol-first consumers:** Application code talks only to `RetrievalPort` / `VectorStorePort` / `EmbeddingPort` / `RerankerPort`.
- **Hard filter & ceiling invariants:** Both store adapters and `RetrievalService` enforce `session_ids`/`concepts` filtering, `max_difficulty` ceilings (defense-in-depth), and zero `postclass/` test or solution files in the tutor RAG corpus.
- **Zero silent drops:** Every pipeline stage verifies input/output/skip counts and raises `PipelineDropError` on any mismatch.
- **Deterministic offline mode:** `RAGBOT_OFFLINE=1` forces `memory` + `local` + `lexical` in `retrieval/adapters/factory.py` with zero network calls.
