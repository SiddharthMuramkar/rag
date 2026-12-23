"""Where the compact index lives, and how it is written, opened, and rebuilt when it is missing or out of date."""

from __future__ import annotations

import json
import logging
import time
import zlib
from collections.abc import Iterator, Sequence
from functools import lru_cache
from pathlib import Path

from core.domain import Chunk
from retrieval.local.builder import build_local_index
from retrieval.local.container import IndexFormatError, write_atomically
from retrieval.local.index import LocalIndex

_LOGGER = logging.getLogger(__name__)

COMPACT_INDEX_NAME = "05_local.idx"
DEFAULT_CONTENT_ROOT = Path(__file__).resolve().parents[2] / "content"
_TAIL_BYTES = 65536


def compact_index_path(snapshot: Path) -> Path:
    """Return the compact index that belongs to a JSONL snapshot (`05_index.jsonl` -> `05_local.idx`)."""
    if snapshot.name == "05_index.jsonl":
        return snapshot.with_name(COMPACT_INDEX_NAME)
    return snapshot.with_name(f"{snapshot.stem}.local.idx")


def snapshot_fingerprint(snapshot: Path) -> dict[str, int]:
    """Identify a snapshot by its size and the checksum of its last bytes, without reading all of it."""
    size = snapshot.stat().st_size
    with snapshot.open("rb") as handle:
        handle.seek(max(0, size - _TAIL_BYTES))
        return {"bytes": size, "tail_crc32": zlib.crc32(handle.read())}


def _snapshot_chunks(snapshot: Path) -> Iterator[Chunk]:
    with snapshot.open(encoding="utf-8") as handle:
        for line in handle:
            if line.strip():
                yield Chunk.model_validate(json.loads(line)["chunk"])


def write_compact_index(chunks: Sequence[Chunk], snapshot: Path, content_root: Path) -> tuple[Path, int]:
    """Build and atomically write the compact index next to its snapshot; returns the path and its size."""
    path = compact_index_path(snapshot)
    source = snapshot_fingerprint(snapshot) if snapshot.is_file() else None
    data = build_local_index(chunks, content_root, source=source)
    write_atomically(path, data)
    return path, len(data)


def _identity(path: Path) -> tuple[int, int]:
    if not path.is_file():
        return 0, 0
    stat = path.stat()
    return stat.st_mtime_ns, stat.st_size


@lru_cache(maxsize=4)
def _open_cached(
    snapshot: Path, snapshot_id: tuple[int, int], compact_id: tuple[int, int], content_root: Path
) -> LocalIndex | None:
    compact = compact_index_path(snapshot)
    if compact_id != (0, 0):
        try:
            index = LocalIndex.open(compact)
            if snapshot_id == (0, 0) or index.source == snapshot_fingerprint(snapshot):
                return index if index.size else None
            _LOGGER.warning("LOCAL_INDEX_STALE: %s was built from another %s", compact, snapshot.name)
        except IndexFormatError as exc:
            _LOGGER.error("LOCAL_INDEX_UNREADABLE: %s", exc)
    if snapshot_id == (0, 0):
        return None
    started = time.perf_counter()
    chunks = list(_snapshot_chunks(snapshot))
    if not chunks:
        return None
    index = LocalIndex.from_bytes(build_local_index(chunks, content_root, source=snapshot_fingerprint(snapshot)))
    _LOGGER.warning(
        "LOCAL_INDEX_REBUILT in memory from %s in %.1fs; run `python -m retrieval.cli build-index` to avoid this",
        snapshot,
        time.perf_counter() - started,
    )
    return index


def local_index_exists(snapshot: Path) -> bool:
    """Tell whether there is anything to open for a snapshot, without reading it."""
    return compact_index_path(snapshot).is_file() or snapshot.is_file()


def open_local_index(snapshot: Path, content_root: Path = DEFAULT_CONTENT_ROOT) -> LocalIndex | None:
    """Open the compact index for a snapshot, shared per process; None when neither file has any passages."""
    resolved = snapshot.resolve()
    compact = compact_index_path(resolved)
    return _open_cached(resolved, _identity(resolved), _identity(compact), content_root)
