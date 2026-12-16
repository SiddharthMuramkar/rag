"""Stage 4 (Embed): generate dense vectors via EmbeddingPort and write 04_embedded.jsonl (§7.2)."""

from collections.abc import Sequence
from pathlib import Path

from core.domain import Chunk
from retrieval.pipeline.models import PipelineDropError, StageReport
from retrieval.ports import EmbeddingPort, VectorRecord


def embed_chunks(
    chunks: Sequence[Chunk],
    embeddings: EmbeddingPort,
    out_dir: Path,
) -> tuple[list[VectorRecord], StageReport]:
    """Embed every enriched chunk and write inspectable 04_embedded.jsonl."""
    if not chunks:
        raise PipelineDropError("Embed stage received 0 chunks.")

    vectors = embeddings.embed_texts([c.text_for_embedding for c in chunks])
    if len(vectors) != len(chunks):
        raise PipelineDropError(f"Embed stage count mismatch: in={len(chunks)} vectors={len(vectors)}")

    records = [VectorRecord(chunk=chunk, vector=vec) for chunk, vec in zip(chunks, vectors, strict=True)]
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
