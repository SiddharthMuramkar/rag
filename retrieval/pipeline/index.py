"""Stage 5 (Index) for rebuildable stores: replace all VectorRecords and persist the local snapshot."""

from collections.abc import Sequence
from pathlib import Path

from retrieval.adapters.memory_store import InMemoryVectorStore
from retrieval.pipeline.models import PipelineDropError, StageReport
from retrieval.ports import SyncStorePort, VectorRecord, VectorStorePort


def index_records(
    records: Sequence[VectorRecord],
    store: VectorStorePort,
    out_dir: Path,
    *,
    snapshot_path: Path | None = None,
) -> StageReport:
    """Idempotently replace the store's chunks and verify zero drops."""
    if not records:
        raise PipelineDropError("Index stage received 0 records.")
    if isinstance(store, SyncStorePort):
        raise TypeError("A live hosted index is never cleared; update it with retrieval.pipeline.sync.IndexSync.")

    store.clear()
    written = store.upsert(records)
    if written != len(records):
        raise PipelineDropError(f"Index stage count mismatch: in={len(records)} written={written}")

    out_dir.mkdir(parents=True, exist_ok=True)
    artifact = snapshot_path or (out_dir / "05_index.jsonl")
    if isinstance(store, InMemoryVectorStore):
        saved = store.save_to_file(artifact)
        if saved != len(records):
            raise PipelineDropError(f"Snapshot write mismatch: expected={len(records)} saved={saved}")
    else:
        artifact = out_dir / "05_indexed.stats.json"

    report = StageReport(
        stage="index",
        in_count=len(records),
        out_count=written,
        skipped_count=0,
        skipped=[],
        artifact_path=str(artifact),
    )
    (out_dir / "05_indexed.stats.json").write_text(report.model_dump_json(indent=2) + "\n", encoding="utf-8")
    return report
