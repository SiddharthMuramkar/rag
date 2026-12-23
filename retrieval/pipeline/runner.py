"""Orchestrates the 5 idempotent ingestion stages end to end."""

import shutil
import tempfile
from pathlib import Path

from core.dag import ConceptGraph
from core.domain import Chunk
from core.loader import load_concept_graph
from retrieval.adapters.factory import DEFAULT_INDEX_PATH, build_adapters
from retrieval.adapters.memory_store import InMemoryVectorStore
from retrieval.local import write_compact_index
from retrieval.pipeline.acquire import acquire_corpus
from retrieval.pipeline.coverage import verify_corpus_coverage
from retrieval.pipeline.embed import embed_chunks
from retrieval.pipeline.enrich import enrich_segments
from retrieval.pipeline.index import index_records
from retrieval.pipeline.models import PipelineResult, SkippedItem, StageReport
from retrieval.pipeline.segment import segment_documents
from retrieval.pipeline.sources import CORE_SOURCES, SourceSpec
from retrieval.pipeline.sync import IndexSync
from retrieval.ports import EmbeddingPort, SparseEmbeddingPort, SyncStorePort, VectorStorePort

DEFAULT_PIPELINE_DIR = Path("data/pipeline")
DEFAULT_CONCEPT_TAGS_PATH = Path("content/concept_tags.json")


def prepare_chunks(
    root: Path,
    pipeline_dir: Path,
    tags_path: Path,
    *,
    graph: ConceptGraph | None = None,
    specs: tuple[SourceSpec, ...] = CORE_SOURCES,
) -> tuple[list[Chunk], list[StageReport]]:
    """Run Acquire -> Segment -> Enrich: everything that needs no embedding model and no vector store."""
    docs, acquired = acquire_corpus(root, pipeline_dir, specs=specs)
    if specs is CORE_SOURCES:
        verify_corpus_coverage(root, docs)
    segments, segmented = segment_documents(docs, pipeline_dir)
    chunks, enriched = enrich_segments(segments, graph or load_concept_graph(root / "content"), pipeline_dir, tags_path)
    return chunks, [acquired, segmented, enriched]


def preview_chunks(root: Path, tags_path: Path) -> list[Chunk]:
    """Prepare the corpus in a throwaway folder, for a dry run that must not change any file."""
    with tempfile.TemporaryDirectory(prefix="diversified-dry-run-") as folder:
        tags_copy = Path(folder) / tags_path.name
        if tags_path.is_file():
            shutil.copyfile(tags_path, tags_copy)
        return prepare_chunks(root, Path(folder), tags_copy)[0]


def _sync_reports(chunks: list[Chunk], embedded: int, deleted: int, target: str) -> list[StageReport]:
    kept = len(chunks) - embedded
    reused = SkippedItem(
        item_ref=target, reason=f"{kept} passages kept their vectors because their text did not change"
    )
    removed = SkippedItem(item_ref=target, reason=f"{deleted} passages left the corpus and were deleted")
    return [
        StageReport(
            stage="embed",
            in_count=len(chunks),
            out_count=embedded,
            skipped_count=kept,
            skipped=[reused] if kept else [],
            artifact_path=target,
        ),
        StageReport(
            stage="index",
            in_count=len(chunks),
            out_count=len(chunks),
            skipped_count=0,
            skipped=[removed] if deleted else [],
            artifact_path=target,
        ),
    ]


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
    approved: bool = False,
) -> PipelineResult:
    """Execute Acquire -> Segment -> Enrich -> Embed -> Index with full stage accounting.

    A hosted index is updated in place (see `retrieval.pipeline.sync`); `approved` allows a run that
    needs many embedding tokens. The in-memory store is rebuilt and saved with its compact index.
    """
    root = repo_root or Path.cwd()
    pipeline_dir = out_dir or (root / DEFAULT_PIPELINE_DIR)
    tags_path = concept_tags_path or (root / DEFAULT_CONCEPT_TAGS_PATH)
    snap_path = snapshot_path or (root / DEFAULT_INDEX_PATH)

    if embeddings is None or store is None:
        bundle = build_adapters(index_path=snap_path, ingest=True)
        embeddings = embeddings or bundle.embeddings
        sparse_embeddings = sparse_embeddings if sparse_embeddings is not None else bundle.sparse_embeddings
        store = store or bundle.store

    chunks, stages = prepare_chunks(root, pipeline_dir, tags_path, graph=graph, specs=specs)
    if isinstance(store, SyncStorePort):
        sync = IndexSync(store, embeddings, sparse_embeddings)
        plan = sync.plan(chunks)
        sync.announce(plan)
        done = sync.apply(plan, approved=approved)
        stages += _sync_reports(chunks, len(done.embed), len(done.delete), store.store_id)
    else:
        records, embedded = embed_chunks(chunks, embeddings, pipeline_dir, sparse_embeddings=sparse_embeddings)
        stages += [embedded, index_records(records, store, pipeline_dir, snapshot_path=snap_path)]
        if isinstance(store, InMemoryVectorStore):
            write_compact_index(chunks, snap_path, root / "content")

    covered = {cid for chunk in chunks for cid in chunk.concept_ids}
    result = PipelineResult(
        stages=stages,
        concept_tags_path=str(tags_path),
        total_chunks=len(chunks),
        unique_concepts_covered=len(covered),
    )
    (pipeline_dir / "pipeline_report.json").write_text(result.model_dump_json(indent=2) + "\n", encoding="utf-8")
    return result
