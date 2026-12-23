"""Zero-network search over the bundled corpus: compact index format, builder, ranker, and service."""

from retrieval.local.files import compact_index_path, local_index_exists, open_local_index, write_compact_index
from retrieval.local.index import LocalIndex
from retrieval.local.service import LocalSearchService

__all__ = [
    "LocalIndex",
    "LocalSearchService",
    "compact_index_path",
    "local_index_exists",
    "open_local_index",
    "write_compact_index",
]
