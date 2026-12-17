"""5-stage idempotent Damodaran corpus ingestion pipeline (§7.2)."""

from retrieval.pipeline.acquire import acquire_corpus
from retrieval.pipeline.embed import embed_chunks
from retrieval.pipeline.enrich import enrich_segments
from retrieval.pipeline.index import index_records
from retrieval.pipeline.models import AcquiredDocument, PipelineDropError, PipelineResult, RawSegment, StageReport
from retrieval.pipeline.runner import DEFAULT_CONCEPT_TAGS_PATH, DEFAULT_PIPELINE_DIR, run_pipeline
from retrieval.pipeline.segment import segment_documents
from retrieval.pipeline.sources import CORE_SOURCES, SourceSpec, discover_source_files

__all__ = [
    "CORE_SOURCES",
    "DEFAULT_CONCEPT_TAGS_PATH",
    "DEFAULT_PIPELINE_DIR",
    "AcquiredDocument",
    "PipelineDropError",
    "PipelineResult",
    "RawSegment",
    "SourceSpec",
    "StageReport",
    "acquire_corpus",
    "discover_source_files",
    "embed_chunks",
    "enrich_segments",
    "index_records",
    "run_pipeline",
    "segment_documents",
]
