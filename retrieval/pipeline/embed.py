"""Stage 4 (Embed): generate dense (and optional sparse) vectors and write 04_embedded.jsonl (§7.2)."""

from collections.abc import Sequence
from pathlib import Path

from core.domain import Chunk
from retrieval.pipeline.models import PipelineDropError, StageReport
from retrieval.ports import EmbeddingPort, SparseEmbeddingPort, VectorRecord


def embed_chunks(
    chunks: Sequence[Chunk],
    embeddings: EmbeddingPort,
    out_dir: Path,
    *,
    sparse_embeddings: SparseEmbeddingPort | None = None,
) -> tuple[list[VectorRecord], StageReport]:
    """Embed every enriched chunk (dense + optional sparse) and write inspectable 04_embedded.jsonl."""
    if not chunks:
        raise PipelineDropError("Embed stage received 0 chunks.")

    texts = [c.text_for_embedding for c in chunks]
    vectors = embeddings.embed_texts(texts)
    if len(vectors) != len(chunks):
        raise PipelineDropError(f"Embed stage count mismatch: in={len(chunks)} vectors={len(vectors)}")

    sparse_vectors = sparse_embeddings.embed_sparse_texts(texts) if sparse_embeddings is not None else None
    if sparse_vectors is not None and len(sparse_vectors) != len(chunks):
        raise PipelineDropError(f"Sparse embed stage count mismatch: in={len(chunks)} vectors={len(sparse_vectors)}")

    records = [
        VectorRecord(
            chunk=chunk,
            vector=vec,
            sparse_vector=sparse_vectors[idx] if sparse_vectors is not None else None,
        )
        for idx, (chunk, vec) in enumerate(zip(chunks, vectors, strict=True))
    ]
    out_dir.mkdir(parents=True, exist_ok=True)
    artifact = out_dir / "04_embedded.jsonl"
    artifact.write_text("\n".join(rec.model_dump_json() for rec in records) + "\n", encoding="utf-8")

    report = StageReport(
        stage="embed",
        in_count=len(chunks),
        out_count=len(records),
        skipped_count=0,
        skipped=[],
        artifact_path=str(artifact),
    )
    (out_dir / "04_embedded.stats.json").write_text(report.model_dump_json(indent=2) + "\n", encoding="utf-8")
    return records, report
