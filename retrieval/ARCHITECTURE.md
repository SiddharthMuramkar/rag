# `retrieval/` — Concept-Filtered RAG Subsystem (§7)

## What Goes In
- **Ingestion:** Raw Damodaran slide decks (`prepared/text/*/slides/`), post-class notes (`prepared/text/*/postclass/`), lecture transcripts (`transcripts/*/`), and verified structured datasets (`content/datasets/real_statements.json`, `content/datasets/damodaran_2026.json`) across all 7 tracks; plus the Concept DAG (`content/concepts/track_*.json`) and human-reviewable tagging files (`content/concept_lexicon.json`, `content/concept_tags.json`).
- **Queries:** Typed `Query` models (`core/domain/retrieval.py`) carrying mandatory `concepts` (hard filter), optional `tracks`, `max_difficulty` ceiling (`1..5`), `source_kinds`, and `k`.

## What Comes Out
- **Ingestion:** Inspectable per-stage artifacts in `data/pipeline/` (`data/pipeline/01_acquired.jsonl` → `data/pipeline/02_segmented.jsonl` → `data/pipeline/03_enriched.jsonl` → `data/pipeline/04_embedded.jsonl` → `data/pipeline/05_index.jsonl`, each paired with `data/pipeline/*.stats.json`, plus `data/pipeline/pipeline_report.json`), updated `content/concept_tags.json`, and 1,212 indexed chunks covering all 64 concepts written through `VectorStorePort`.
- **Queries:** Ranked `list[Hit]` above the relevance floor (`DEFAULT_RELEVANCE_FLOOR = 0.12`) after two-stage retrieval (concept-filtered vector recall → rerank) and a persisted `RetrievalCallRecord` row in `retrieval_calls`.
- **Evaluation:** Benchmark `EvalReport` over the 24 fixed cases in `eval/retrieval_eval.json` reporting `recall@k`, `mrr`, `concept_filter_precision`, and `difficulty_compliance`.

## Module Inventory
- `retrieval/__init__.py` — Re-exports `RetrievalService`, `SearchTrace`, protocol ports, and `run_retrieval_eval`.
- `retrieval/ports.py` — Protocol contracts (`EmbeddingPort`, `VectorStorePort`, `RerankerPort`, `RetrievalPort`) and `VectorRecord` / `ScoredRecord` models.
- `retrieval/service.py` — `RetrievalService` (defense-in-depth concept/track/difficulty/kind filtering, two-stage recall → rerank, relevance floor, `SearchTrace`, SQL `retrieval_calls` logging) and `SessionScopedRetrieval` wrapper.
- `retrieval/eval.py` — Fixed 24-case retrieval benchmark harness (`load_eval_cases`, `run_retrieval_eval`, `EvalReport`) reading `eval/retrieval_eval.json`.
- `retrieval/cli.py` — CLI entrypoints (`uv run python -m retrieval.cli ingest|eval|search`).
- `retrieval/adapters/`:
  - `__init__.py` — Adapter re-exports.
  - `factory.py` — Config-driven `build_adapters()` reading `RAGBOT_OFFLINE`, `DIVERSIFIED_VECTOR_STORE`, `DIVERSIFIED_EMBEDDINGS`, `DIVERSIFIED_RERANKER`, and `DIVERSIFIED_INDEX_PATH` (default `data/pipeline/05_index.jsonl`).
  - `local_embeddings.py` — Zero-network 384-dim `LocalHashEmbeddings` with finance normalization (`normalize_finance_text`, `tokenize_finance_text`).
  - `memory_store.py` — Deterministic `InMemoryVectorStore` (JSONL snapshot I/O) and `LexicalHybridReranker` for local dev and CI.
  - `openai_embeddings.py` — `OpenAIEmbeddings` (`text-embedding-3-small`, 384-dim) behind `EmbeddingPort`.
  - `pinecone_store.py` — `PineconeVectorStore` (with `build_pinecone_filter`) and `PineconeReranker` (`bge-reranker-v2-m3`).
- `retrieval/pipeline/`:
  - `__init__.py` — Pipeline re-exports.
  - `models.py` — Stage contracts (`AcquiredDocument`, `RawSegment`, `SkippedItem`, `StageReport`, `PipelineResult`) and `PipelineDropError`.
  - `sources.py` — Declarative `CORE_SOURCES` manifest (`SourceSpec`) mapping all 7 tracks' slides, post-class notes, transcripts, and datasets, plus `discover_source_files()`.
  - `acquire.py` — Stage 1 (`acquire_corpus`): normalizes raw files, accounts for skips, writes `01_acquired.jsonl`.
  - `segment.py` — Stage 2 (`segment_documents`): slide/page-bounded, transcript topic/timestamp-bounded, and sheet-bounded chunking into `02_segmented.jsonl`.
  - `tagger.py` — Deterministic concept tagger reading `content/concept_lexicon.json` and human `manual_add` / `manual_remove` overrides in `content/concept_tags.json`.
  - `enrich.py` — Stage 3 (`enrich_segments`): attaches DAG concept tags, direct prerequisites, difficulty (`1..5`), and `text_for_embedding`; writes `03_enriched.jsonl` and refreshes `content/concept_tags.json`.
  - `embed.py` — Stage 4 (`embed_chunks`): embeds chunks via `EmbeddingPort` and writes `04_embedded.jsonl`.
  - `index.py` — Stage 5 (`index_records`): idempotently replaces/upserts into `VectorStorePort` and writes `05_index.jsonl` for in-memory stores.
  - `runner.py` — `run_pipeline()` orchestrating Stages 1→5 and writing `data/pipeline/pipeline_report.json`.

## Which File To Edit
| To change... | Edit |
| --- | --- |
| Concept tags for specific chunks or matching phrases | `content/concept_tags.json` (`manual_add`/`manual_remove`) or `content/concept_lexicon.json`, then run `uv run python -m retrieval.cli ingest` |
| Raw courses, transcripts, or datasets included in the corpus | `retrieval/pipeline/sources.py` (and `retrieval/pipeline/acquire.py` for new sheet schemas) |
| Slide, transcript, or sheet chunking boundaries | `retrieval/pipeline/segment.py` (then re-run `ingest` and `eval`) |
| Track difficulty floors or embedding text formatting | `retrieval/pipeline/enrich.py` |
| Active vector store, embedder, or reranker selection | Env vars (`DIVERSIFIED_VECTOR_STORE`, `DIVERSIFIED_EMBEDDINGS`, `DIVERSIFIED_RERANKER`) or `retrieval/adapters/factory.py` |
| Lexical reranking weights or relevance score floor | `retrieval/adapters/memory_store.py` (`LexicalHybridReranker`) or `retrieval/service.py` (`DEFAULT_RELEVANCE_FLOOR`) |
| Fixed benchmark queries and expected chunks | `eval/retrieval_eval.json` (verify with `uv run python -m retrieval.cli eval`) |

## Boundary & Isolation Rules
- **Single Pinecone importer:** `retrieval/adapters/pinecone_store.py` is the **only** file in the repository allowed to import `pinecone` (AST-enforced by `tests/test_boundaries.py`).
- **Provider SDK isolation:** `retrieval/adapters/openai_embeddings.py` is the sole retrieval importer of `openai`; provider SDKs are forbidden outside `retrieval/adapters/` and `agent/adapters/` (`tests/test_boundaries.py`).
- **Protocol-first consumers:** Application code talks only to `RetrievalPort` / `VectorStorePort` / `EmbeddingPort` / `RerankerPort`.
- **Hard filter & ceiling invariants:** Both store adapters and `RetrievalService` enforce mandatory `concepts` filtering and `max_difficulty` ceilings (defense-in-depth).
- **Zero silent drops:** Every pipeline stage verifies input/output/skip counts and raises `PipelineDropError` on any mismatch.
- **Deterministic offline mode:** `RAGBOT_OFFLINE=1` forces `memory` + `local` + `lexical` in `retrieval/adapters/factory.py` with zero network calls.
