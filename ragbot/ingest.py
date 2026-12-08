"""Ingest prepared slide and transcript Chunks into the course Namespace.

Decisions recorded here:

- Chunk ID is the prepared ``id`` used verbatim, e.g.
  ``01-Accounting-101/postclass/session2Asoln.md#0000`` or
  ``transcripts/<module>/<video_id>#NNNN``. The golden set depends on it.
- ``source_kind`` maps ``slides`` to ``slide`` and ``transcript`` to
  ``transcript`` (the GLOSSARY terms). Unknown kinds are rejected.
- ``source`` is the ID without its ``#NNNN`` position suffix (the Source).
- Metadata is flat. Every prepared field is kept except ``id`` and ``text``.
  The one list field, transcript ``courses`` (284 rows), is stored as a
  comma-joined string. ``None`` values are dropped. ``content_hash`` is the
  sha256 of ``text``.
- Duplicate text under different IDs is kept. Every Chunk is indexed.
- Corpus files are only read, never written.
- The quota guard counts one run's estimated embed tokens (chars/4) against the
  monthly budget, per model. Both models embed each Chunk, so one estimate covers
  both. It does not know tokens already spent earlier in the month.
"""

from __future__ import annotations

import hashlib
import json
import time
from collections import Counter
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from pinecone import Pinecone, RateLimitError, SchemaBuilder

from ragbot.config import Settings, require_keys

CORPUS_FILES = ("prepared/chunks.jsonl", "prepared/transcripts/chunks.jsonl")
SOURCE_KIND_TO_GLOSSARY = {"slides": "slide", "transcript": "transcript"}
UPSERT_BATCH_SIZE = 96  # documents per request when the schema has embed fields
MAX_UPSERT_RETRIES = 6
MAX_BACKOFF_SECONDS = 60
DENSE_MODEL = "llama-text-embed-v2"
DENSE_DIMENSION = 1024
SPARSE_MODEL = "pinecone-sparse-english-v0"
SPARSE_MAX_TOKENS = 2048
MAX_ID_LENGTH = 512


class QuotaRefusedError(RuntimeError):
    """The estimated run exceeds the monthly embed budget and --confirm-quota was not given."""


@dataclass(frozen=True)
class Chunk:
    id: str
    text: str
    metadata: Mapping[str, Any]

    def to_document(self) -> dict[str, Any]:
        return {"_id": self.id, "text": self.text, **self.metadata}


@dataclass(frozen=True)
class IngestOptions:
    settings: Settings
    dry_run: bool = False
    confirm_quota: bool = False
    batch_size: int = UPSERT_BATCH_SIZE
    sleep: Callable[[float], None] | None = None


@dataclass
class IngestReport:
    dry_run: bool
    total_chunks: int
    chunks_by_source_kind: dict[str, int]
    estimated_embed_tokens: int
    monthly_embed_token_budget: int
    added: int = 0
    # Placeholders filled in by the change-detection ticket (#4).
    updated: int = 0
    unchanged: int = 0
    deleted: int = 0
    failed: int = 0
    failed_ids: list[str] = field(default_factory=list)

    @property
    def over_budget(self) -> bool:
        return self.estimated_embed_tokens > self.monthly_embed_token_budget


def to_chunk(record: Mapping[str, Any]) -> Chunk:
    """Map one prepared JSON record to a Chunk with flat, filterable metadata."""
    chunk_id = record["id"]
    if not chunk_id.isascii() or len(chunk_id) > MAX_ID_LENGTH:
        raise ValueError(f"chunk id must be ASCII and at most {MAX_ID_LENGTH} characters: {chunk_id!r}")
    prepared_kind = record["source_kind"]
    if prepared_kind not in SOURCE_KIND_TO_GLOSSARY:
        raise ValueError(f"unknown source_kind {prepared_kind!r} in {chunk_id}")
    text = record["text"]

    metadata: dict[str, Any] = {}
    for key, value in record.items():
        if key in ("id", "text", "source_kind") or value is None:
            continue
        if isinstance(value, list):
            if not value:
                continue
            value = ", ".join(str(item) for item in value)
        metadata[key] = value
    metadata["source_kind"] = SOURCE_KIND_TO_GLOSSARY[prepared_kind]
    metadata["source"] = chunk_id.rsplit("#", 1)[0]
    metadata["content_hash"] = hashlib.sha256(text.encode("utf-8")).hexdigest()
    return Chunk(id=chunk_id, text=text, metadata=metadata)


def load_corpus(corpus_root: Path) -> list[Chunk]:
    """Read both prepared chunk files under corpus_root. Read-only."""
    chunks: list[Chunk] = []
    seen: set[str] = set()
    for relative in CORPUS_FILES:
        with (corpus_root / relative).open(encoding="utf-8") as fh:
            for line in fh:
                if not line.strip():
                    continue
                chunk = to_chunk(json.loads(line))
                if chunk.id in seen:
                    raise ValueError(f"duplicate chunk id across corpus files: {chunk.id}")
                seen.add(chunk.id)
                chunks.append(chunk)
    return chunks


def estimate_embed_tokens(chunks: list[Chunk]) -> int:
    """Heuristic: characters divided by 4, summed over every Chunk. Per model."""
    return sum(len(chunk.text) // 4 for chunk in chunks)


def count_by_source_kind(chunks: list[Chunk]) -> dict[str, int]:
    return dict(Counter(chunk.metadata["source_kind"] for chunk in chunks))


def build_schema() -> dict[str, Any]:
    """One document index: `text` is embedded densely and sparsely by Pinecone.

    Metadata is not declared. The server rejects metadata-only fields in a create
    schema (400) and indexes metadata automatically on first upsert, so
    `source_kind` and `module` are filterable without declaration.
    """
    return (
        SchemaBuilder()
        .add_string_field(
            "text",
            embed={"model": DENSE_MODEL, "dimension": DENSE_DIMENSION},
            sparse_embed={
                "model": SPARSE_MODEL,
                "write_parameters": {"max_tokens_per_sequence": SPARSE_MAX_TOKENS},
                "read_parameters": {"max_tokens_per_sequence": SPARSE_MAX_TOKENS},
            },
        )
        .build()
    )


def ingest(corpus_root: Path, options: IngestOptions) -> IngestReport:
    """Index every prepared Chunk. Returns the run report.

    Order: key check, corpus read, quota guard, then client and index setup.
    A dry run stops after the corpus read and never builds a client.
    """
    settings = options.settings
    require_keys(settings)

    chunks = load_corpus(corpus_root)
    report = IngestReport(
        dry_run=options.dry_run,
        total_chunks=len(chunks),
        chunks_by_source_kind=count_by_source_kind(chunks),
        estimated_embed_tokens=estimate_embed_tokens(chunks),
        monthly_embed_token_budget=settings.monthly_embed_token_budget,
    )
    if options.dry_run:
        return report
    if report.over_budget and not options.confirm_quota:
        raise QuotaRefusedError(
            f"Refusing ingest: estimated {report.estimated_embed_tokens:,} embed tokens per model "
            f"exceeds the monthly budget of {report.monthly_embed_token_budget:,}. "
            "The owner must decide: re-run with --confirm-quota to go past the budget, "
            "or raise RAGBOT_MONTHLY_EMBED_TOKEN_BUDGET."
        )

    client = Pinecone(api_key=settings.pinecone_api_key)
    index = _ensure_index(client, settings)
    documents = [chunk.to_document() for chunk in chunks]
    for start in range(0, len(documents), options.batch_size):
        batch = documents[start : start + options.batch_size]
        _upsert_with_backoff(index, settings.namespace, batch, options)
        report.added += len(batch)
    return report


def _ensure_index(client: Pinecone, settings: Settings):
    if not client.indexes.exists(settings.index_name):
        client.indexes.create(
            name=settings.index_name,
            schema=build_schema(),
            deployment={
                "deployment_type": "managed",
                "cloud": settings.cloud,
                "region": settings.region,
            },
        )
    return client.index(name=settings.index_name)


def _upsert_with_backoff(index, namespace: str, batch: list[dict[str, Any]], options: IngestOptions) -> None:
    attempt = 0
    while True:
        try:
            index.documents.upsert(namespace=namespace, documents=batch)
            return
        except RateLimitError as err:
            attempt += 1
            if attempt > MAX_UPSERT_RETRIES:
                raise
            if err.retry_after is not None:
                wait = float(err.retry_after)
            else:
                wait = min(2**attempt, MAX_BACKOFF_SECONDS)
            (options.sleep or time.sleep)(wait)
