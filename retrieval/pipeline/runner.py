"""Orchestrates the 5 idempotent ingestion stages end to end (§7.2)."""

from pathlib import Path

from core.dag import ConceptGraph
from core.loader import load_concept_graph
from retrieval.adapters.factory import DEFAULT_INDEX_PATH, build_adapters
from retrieval.pipeline.acquire import acquire_corpus
from retrieval.pipeline.coverage import verify_corpus_coverage
from retrieval.pipeline.embed import embed_chunks
from retrieval.pipeline.enrich import enrich_segments
from retrieval.pipeline.index import index_records
from retrieval.pipeline.models import PipelineResult
from retrieval.pipeline.segment import segment_documents
from retrieval.pipeline.sources import CORE_SOURCES, SourceSpec
from retrieval.ports import EmbeddingPort, SparseEmbeddingPort, VectorStorePort

DEFAULT_PIPELINE_DIR = Path("data/pipeline")
DEFAULT_CONCEPT_TAGS_PATH = Path("content/concept_tags.json")


def run_pipeline(
    *,
    repo_root: Path | None = None,
    out_dir: Path | None = None,
    concept_tags_path: Path | None = None,
    snapshot_path: Path | None = None,
    graph: ConceptGraph | None = None,
    embeddings: EmbeddingPort | None = None,
    sparse_embeddings: SparseEmbeddingPort | None = None,
    store: VectorStorePort | None = None,
    specs: tuple[SourceSpec, ...] = CORE_SOURCES,
) -> PipelineResult:
    """Execute Acquire -> Segment -> Enrich -> Embed -> Index with full stage accounting."""
    root = repo_root or Path.cwd()
    pipeline_dir = out_dir or (root / DEFAULT_PIPELINE_DIR)
    tags_path = concept_tags_path or (root / DEFAULT_CONCEPT_TAGS_PATH)
    snap_path = snapshot_path or (root / DEFAULT_INDEX_PATH)

    concept_graph = graph or load_concept_graph(root / "content")
    if embeddings is None or store is None:
        bundle = build_adapters(index_path=snap_path)
        embeddings = embeddings or bundle.embeddings
        sparse_embeddings = sparse_embeddings if sparse_embeddings is not None else bundle.sparse_embeddings
        store = store or bundle.store

    docs, r1 = acquire_corpus(root, pipeline_dir, specs=specs)
    if specs is CORE_SOURCES:
        verify_corpus_coverage(root, docs)
    segments, r2 = segment_documents(docs, pipeline_dir)
    chunks, r3 = enrich_segments(segments, concept_graph, pipeline_dir, tags_path)
    records, r4 = embed_chunks(chunks, embeddings, pipeline_dir, sparse_embeddings=sparse_embeddings)
    r5 = index_records(records, store, pipeline_dir, snapshot_path=snap_path)

    covered = {cid for chunk in chunks for cid in chunk.concept_ids}
    result = PipelineResult(
        stages=[r1, r2, r3, r4, r5],
        concept_tags_path=str(tags_path),
        total_chunks=len(chunks),
        unique_concepts_covered=len(covered),
    )
    (pipeline_dir / "pipeline_report.json").write_text(result.model_dump_json(indent=2) + "\n", encoding="utf-8")
    return result
