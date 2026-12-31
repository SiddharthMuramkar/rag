# `retrieval/`: search over the lectures

## What Goes In
- **Ingestion:** Raw Damodaran slide decks (`prepared/text/*/slides/`, including the clean 13-page in-repo backfill of `prepared/text/04-Corporate-Finance-Online/slides/session13.md`), lecture transcripts (`transcripts/*/`), 28 *In-Practice*/*Tools* webcasts and 11 practical guide PDFs (`source_kind="lab_guide"`), and verified structured datasets (`content/datasets/real_statements.json`, `content/datasets/damodaran_2026.json`) mapped for all 163 sessions across all 7 classes via `content/curriculum/corpus_sources.json` (strictly excluding `postclass/` test and solution files, 16 legacy raw 10-Ks, 198 alternate MBA/UG transcripts, raw `.xls`/`.xlsx` dumps, and `real_world_lab_library.json`); plus the Concept DAG (`content/concepts/track_*.json`) and human-reviewable tagging files (`content/concept_lexicon.json`, `content/concept_tags.json`). Lesson tutor search (`classroom/passages.py`) queries `["lecture", "slide", "sheet"]`, unlocking all 43 indexed `sheet` exhibits while excluding `lab_guide`, and `classroom/citations.py` sanitizes all locators and cleanliness-gated excerpts with zero re-embedding.
- **Queries:** Typed `Query` models (`core/domain/retrieval.py`) carrying optional `session_ids` (multi-Lesson session scope), `concepts`, `tracks`, `max_difficulty` ceiling (`1..5`), `source_kinds`, `preview_only`, and `k`.

## What Comes Out
- **Ingestion:** Inspectable per-stage artifacts in `data/pipeline/` (`data/pipeline/01_acquired.jsonl` → `data/pipeline/02_segmented.jsonl` → `data/pipeline/03_enriched.jsonl` → `data/pipeline/04_embedded.jsonl` → `data/pipeline/05_index.jsonl` plus the compact `data/pipeline/05_local.idx` that ships with the backend, each paired with `data/pipeline/*.stats.json`, plus `data/pipeline/pipeline_report.json`), updated `content/concept_tags.json`, and 7,248 indexed chunks covering all 163 sessions, 39 lab guides, and 76 concepts (with zero `postclass/` or legacy-10K leaks) written with dense + sparse vectors through `VectorStorePort`.
- **Queries:** Ranked `list[Hit]` above the relevance floor of the backend that scored them (`retrieval/floors.py`) after two-tier query rewriting (`< 2 ms` data-driven plain-English lexicon + conditional `<= 600 ms` `DeepSeek-V4.1-Flash-ultra` `reasoning_effort="none"` expansion on below-floor misses or explicit `preview_only=True` tangents), hybrid dense+sparse recall, confidence-tiered widening cascade (active Lesson + linked exhibits → current & completed Classes when top-1 rerank `< cascade_widen_floor` → bounded cross-Class tangent ONLY when `preview_only=True`), context-enriched reranking (`Concepts / Title / Locator + text`), and a persisted `RetrievalCallRecord` row in `retrieval_calls`.
- **During an outage:** The same, from the bundled local index. Hosted search has 1.2 s in total (`DIVERSIFIED_SEARCH_BUDGET_S`). When it is slow, over quota, failing, or empty, one `RETRIEVAL_DEGRADED` warning is logged, everyone is answered locally for 60 s (`DIVERSIFIED_SEARCH_COOLDOWN_S`), and then a single request probes whether hosted search is back. `SearchTrace.served_by` says who answered.
- **Evaluation:** `retrieval.cli eval-beginner` scores the local index on `eval/beginner_questions.json` (120 questions in beginners' words, 30 of them held out of all tuning). Two-tier benchmark (`retrieval/eval.py` + `retrieval/eval_calibration.py`) over `eval/retrieval_eval.json` (28 `expert` + 40 `beginner_regression` with realistic Lesson/Class scope and strict `max_difficulty = concept.difficulty`) plus the 42-case SHA-256-locked `eval/beginner_unseen.json` (`eval/beginner_unseen.sha256`, 18 Class 1 + 4 each Classes 2–7 across 6 categories). Supports offline Tier 1 CI gates (`$0`) and `--live --sweep-floor --report-out` Tier 2 Pinecone/reranker calibration.

## Module Inventory
- `retrieval/__init__.py` — Re-exports `RetrievalService`, `SearchTrace`, protocol ports, and `run_retrieval_eval`.
- `retrieval/ports.py` — Protocol contracts (`EmbeddingPort`, `SparseEmbeddingPort`, `VectorStorePort`, `RerankerPort`, `RetrievalPort`) and `SparseVector` / `VectorRecord` / `ScoredRecord` models.
- `retrieval/fallback.py` — `ResilientRetrievalService` (hosted search in a worker thread with a hard deadline, local answers on any failure) and `build_local_retrieval`.
- `retrieval/breaker.py` — `CircuitBreaker`: closed, open, and one probe at a time, safe under concurrency.
- `retrieval/budget.py` — Search budget and pause from the environment, and the `Deadline` that lets the cascade skip optional steps.
- `retrieval/floors.py` — Relevance and widen floors per scoring backend, with how each was calibrated.
- `retrieval/lexicon_index.py` — Tokenizer, stemmer, and cached plain-English lexicon index built from `content/beginner_glossary.json`, `content/concepts/track_*.json`, and `content/concept_lexicon.json`.
- `retrieval/query_rewrite.py` — `< 2 ms` deterministic data-driven plain-English lexicon rewriter + bounded-timeout `expand_query_with_llm`.
- `retrieval/llm_rewrite.py` — Conditional `<= 600 ms` `DeepSeek-V4.1-Flash-ultra` (`reasoning_effort="none"`) query expander over stdlib `urllib.request` (zero provider SDK imports; rejects `OUT_OF_CORPUS`).
- `retrieval/call_log.py` — SQL `retrieval_calls` persistence/hydration helpers (`persist_retrieval_call`, `log_retrieval_call`, which never fails a search, and `read_recent_calls`) and `SessionScopedRetrieval` wrapper.
- `retrieval/cascade.py` — Defense-in-depth `filter_safe_candidates`, `resolve_exclude_source_kinds` (blocks `lab_guide` from routine queries), `merge_reranked_hits`, `run_cascade_widening`, and `SearchTrace`.
- `retrieval/service.py` — `RetrievalService` (hybrid dense+sparse search, confidence-tiered `lesson` → `class_widen` → `tangent_preview` cascade, conditional LLM rewrite, relevance floor, SQL logging) and `SessionScopedRetrieval` re-export.
- `retrieval/eval_models.py` — Pydantic contracts (`EvalTier`, `EvalCase`, `EvalCaseResult`, `EvalReport`) for the two-tier benchmark harness.
- `retrieval/eval.py` — Benchmark loader, `verify_unseen_sha256`, and `run_retrieval_eval_with_traces` tracking recall@k, MRR, filter precision, difficulty compliance, negative rejection, zero-hit, exhibit top-3, LLM rewrite rate/p95, and leak invariants.
- `retrieval/eval_calibration.py` — Zero-extra-API-call `sweep_relevance_floors` (`0.05..0.40`), `recommend_floors`, Tier 1/Tier 2 `check_eval_gates`, and `CalibrationSummary` builder.
- `retrieval/eval_report.py` — Prints `retrieval.cli eval` and applies its gates. `retrieval/eval_beginner.py` — loads and scores the beginner questions.
- `retrieval/cli.py` — CLI entrypoints (`uv run python -m retrieval.cli ingest|build-index|eval|eval-beginner|search`, including `ingest --dry-run|--yes`, `--live`, `--sweep-floor`, `--report-out`).
- `retrieval/local/` — Search without network, model, or database; used offline and as the fallback:
  - `text.py`, `typos.py` — Learner English to comparable stems: verb phrases ("went up" → rise), shorthand, Porter stemming, spelling.
  - `everyday.py`, `profiles.py` — `content/everyday_language.json` (how beginners say each idea, and which lessons explain it) and what each lesson says about itself.
  - `container.py`, `postings.py`, `builder.py`, `index.py`, `files.py` — The 10 MB memory-mapped `05_local.idx`: checksummed sections, quantised BM25 postings, filter bit sets, compressed passages; rebuilt from the snapshot when missing or stale.
  - `rank.py`, `service.py` — Finds the lessons that explain the question, then their best passages; `LocalSearchService` plugs that into `RetrievalService`.
- `retrieval/adapters/`:
  - `__init__.py` — Adapter re-exports.
  - `factory.py` — Config-driven `build_adapters()` reading `RAGBOT_OFFLINE`, `DIVERSIFIED_VECTOR_STORE`, `DIVERSIFIED_EMBEDDINGS`, `DIVERSIFIED_SPARSE_EMBEDDINGS`, `DIVERSIFIED_RERANKER`, and `DIVERSIFIED_INDEX_PATH` (default `data/pipeline/05_index.jsonl`). Opens no connection and reads no index.
  - `local_embeddings.py` — Zero-network 384-dim `LocalHashEmbeddings` and `LocalSparseEmbeddings` with finance normalization (`normalize_finance_text`, `tokenize_finance_text`).
  - `memory_store.py` — Deterministic hybrid dense+sparse `InMemoryVectorStore` (JSONL snapshot I/O) and IDF-weighted `LexicalHybridReranker` for local dev and CI.
  - `openai_embeddings.py` — `OpenAIEmbeddings` (`text-embedding-3-small`, 384-dim) behind `EmbeddingPort`.
  - `pinecone_codec.py` — Pure-Python Pinecone metadata filter (`session_ids` `$in`), hybrid upsert/query payload codec, and context-enriched rerank document formatter (`0` `pinecone` SDK imports).
  - `pinecone_connection.py` — Serving (fail fast, no retries) and ingest (patient) settings, and the `Lazy` holder that connects on first use.
  - `pinecone_inference.py` — `PineconeEmbeddings` (`llama-text-embed-v2` 1024d), `PineconeSparseEmbeddings` (`pinecone-sparse-english-v0`), and `PineconeReranker` (`bge-reranker-v2-m3`).
  - `pinecone_store.py` — The SDK client and `PineconeVectorStore` (native hybrid `dotproduct` dense+sparse with `alpha` scaling, plus list/fetch/upsert/delete by id for syncing; `PINECONE_INDEX_HOST` skips the lookup call); thin re-export shims for `build_pinecone_filter`, `_chunk_to_metadata`, `_metadata_to_chunk`.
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
  - `index.py` — Stage 5 (`index_records`) for the in-memory store: replaces its records and writes `05_index.jsonl`. Refuses hosted stores.
  - `sync.py` — Stages 4 and 5 for a hosted index (`IndexSync`): each passage carries a fingerprint of its text and embedding models, so only new or changed text is embedded; labels are updated and old passages deleted by id; the index is never cleared; runs above 200,000 tokens need `--yes`.
  - `runner.py` — `run_pipeline()` orchestrating Stages 1→5 + coverage ratchet and writing `data/pipeline/pipeline_report.json`.

## Which File To Edit
| To change... | Edit |
| --- | --- |
| Concept tags for specific chunks or matching phrases | `content/concept_tags.json` (`manual_add`/`manual_remove`) or `content/concept_lexicon.json`, then run `uv run python -m retrieval.cli ingest` |
| Raw courses, transcripts, or datasets included in the corpus | `retrieval/pipeline/sources.py` (and `retrieval/pipeline/acquire.py` for new sheet schemas) |
| Slide, transcript, or sheet chunking boundaries | `retrieval/pipeline/segment.py` (then re-run `ingest` and `eval`) |
| Track difficulty floors or embedding text formatting | `retrieval/pipeline/enrich.py` |
| Active vector store, embedder, or reranker selection | Env vars (`DIVERSIFIED_VECTOR_STORE`, `DIVERSIFIED_EMBEDDINGS`, `DIVERSIFIED_RERANKER`) or `retrieval/adapters/factory.py` |
| How a beginner's words reach a lesson | `content/everyday_language.json`, then `uv run python -m retrieval.cli build-index` and `eval-beginner` |
| Local ranking weights, or any relevance floor | `retrieval/local/rank.py` (`Weights`, `Confidence`) or `retrieval/floors.py` |
| Time budget or pause for hosted search | `DIVERSIFIED_SEARCH_BUDGET_S`, `DIVERSIFIED_SEARCH_COOLDOWN_S` |
| Fixed benchmark queries and locked holdout | `eval/retrieval_eval.json` (never tune `query_rewrite.py` against `eval/beginner_unseen.json`, locked by `eval/beginner_unseen.sha256`), and `eval/beginner_questions.json` (never tune against its `held_out` split, never copy its questions into `content/everyday_language.json`) |

## Boundary & Isolation Rules
- **Single Pinecone importer:** `retrieval/adapters/pinecone_store.py` is the **only** file in the repository allowed to import `pinecone` (AST-enforced by `tests/test_boundaries.py`).
- **Provider SDK isolation:** `retrieval/adapters/openai_embeddings.py` is the sole retrieval importer of `openai`; provider SDKs are forbidden outside `retrieval/adapters/` and `agent/adapters/` (`tests/test_boundaries.py`).
- **Protocol-first consumers:** Application code talks only to `RetrievalPort` / `VectorStorePort` / `EmbeddingPort` / `RerankerPort`.
- **Hard filter & ceiling invariants:** Both store adapters and `RetrievalService` enforce `session_ids`/`concepts` filtering, `max_difficulty` ceilings (defense-in-depth), and zero `postclass/` test or solution files in the tutor RAG corpus.
- **Core-8 Lab filing isolation:** `tests/test_boundaries.py` enforces that `retrieval/` never imports `core.company_data` or references `real_world_lab_library.json` or `content/labs/companies.json`.
- **Zero silent drops:** Every pipeline stage verifies input/output/skip counts and raises `PipelineDropError` on any mismatch.
- **Deterministic offline mode:** `RAGBOT_OFFLINE=1` forces `memory` + `local` + `lexical` in `retrieval/adapters/factory.py` with zero network calls; searches then use `retrieval/local/`.
- **No network at startup:** Building the app opens no connection to Pinecone or an AI provider (`tests/test_startup_offline.py` blocks every socket to prove it).
