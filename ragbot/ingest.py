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
  sha256 of ``text``. ``metadata_hash`` is the sha256 of every other metadata
  field. A Chunk is rewritten when either hash differs.
- Duplicate text under different IDs is kept. Every Chunk is indexed.
- Corpus files are only read, never written.

Re-ingest is a diff against the index:

- Added: a Chunk whose ID has no stored chunk. Updated: the stored
  ``content_hash`` or ``metadata_hash`` differs. Unchanged: both equal. Stored hashes are read by ID with
  ``fetch``, not with metadata filters (filtered queries lag writes by about a
  minute). Only added and updated Chunks are written.
- Deleted: any stored ID that is not in the current corpus. That covers a
  removed Source and a Chunk position that a shrunk Source no longer has.
  Stored IDs come from a full ``list`` walk of the namespace, not a prefix
  walk: a removed Source's module can be absent from the corpus, so its prefix
  is unknown. A list call costs 1 read unit per call, so the walk is cheap.
- Failures are per item. A write batch that still fails after transient-error
  retries (429, 5xx, timeouts, connection errors) is recorded under
  ``failed_ids`` and the run continues; it does not raise. Delete batches work
  the same way. A failed item keeps its old state in the index (absent for an
  add, stale for an update or delete), so the next run classifies it again and
  retries it. Read failures (fetch, list) raise before any write: the run cannot
  classify safely without them.
- Upserts and deletes apply asynchronously. Observed live: an inserted record was
  visible to fetch on the first read (about 1s after the run); an edited record's
  new hash took about 6s to appear. A run started within seconds of another run's
  update can therefore see the old hash and rewrite that Chunk once more. That is
  an extra write, not a wrong index. The owner's runs are minutes apart, so this
  is accepted. The live test waits for visibility before its next run.

Slide images (ticket #9):

- Each in-scope slide image is one image Chunk. Its ID is the served path (for
  example ``assets/<module>/<folder>/<stem>_assets/<file>.png``), its text is the
  Image description, and its ``source`` is the slide Source (the manifest's
  ``doc_id`` field). Scope is the manifest: PNGs in no manifest ``image_dir`` (skipped
  duplicates, excluded legacy slides) are not described or indexed.
- Descriptions are cached in ``.ragbot-cache/image-descriptions.jsonl`` (git-ignored)
  by the PNG's sha256, the model and the prompt version. A cache hit makes no vision
  call. Identical bytes in two decks are described once. Only successful descriptions
  are cached, one line each, as soon as they are made.
- A per-image failure (DescriptionError) is recorded by image ID and the run goes on.
  Its stored state is kept, not treated as stale, so the next run retries it.
- An account or model refusal (VisionAccessError: 401, 402, 403, 404) stops the run
  before any index write.
- The quota guard runs twice. Before any vision call it counts each uncached image at
  PLANNED_DESCRIPTION_EMBED_TOKENS (a planning figure), so a run that is over budget
  makes no vision call. After the descriptions, it checks the real estimate before any
  Pinecone write, which can refuse if the real descriptions are longer than planned.
  Descriptions made before that second refusal stay cached.
- A dry run reads the cache only. It counts uncached images and makes no vision call.
- Skip mode (``IngestOptions.skip_images``, CLI ``--skip-images``) makes no vision call
  at all. Cached descriptions index as usual. An uncached image is left out of the run
  and passed as a ``keep_ids`` entry, like a failed description, so it is never deleted
  as stale. Its stored state (absent, or the old description of a changed PNG) stays.
  It is counted as ``images_skipped`` and has no vision estimate.

Quota guard:

- Estimates embed tokens as characters divided by 4, summed over the Chunks this
  run will write (added plus updated), after the diff. Both models embed each
  Chunk, so one estimate covers both. The budget is per model per month.
- Known gap: embed tokens spent by earlier runs in the same month are not counted.
  The guard sees one run, not the month.
- A dry run makes no network call, so it cannot diff. Its estimate is an upper
  bound: every Chunk in the corpus.
- A refused run writes nothing. The index is not created until the guard passes.
"""

from __future__ import annotations

import hashlib
import json
import time
from collections import Counter
from collections.abc import Callable, Collection, Iterator, Mapping, Sequence
from dataclasses import dataclass, field
from functools import partial
from pathlib import Path
from typing import Any, TypeVar

import logfire
from pinecone import (
    Pinecone,
    PineconeConnectionError,
    PineconeError,
    PineconeTimeoutError,
    RateLimitError,
    SchemaBuilder,
    ServiceError,
)

from ragbot.config import IMAGE_CACHE_PATH, Settings, require_keys
from ragbot.filters import SourceKind
from ragbot.images import (
    DescriptionCache,
    DescriptionError,
    ImageDescriber,
    SlideImage,
    discover_slide_images,
    make_describer,
)

# Planning figure for one image description, in embed tokens (chars/4). Used only by the quota
# guard before any vision call. One live sample was 752 characters, about 188 tokens; the
# exact check before any write uses the real descriptions.
PLANNED_DESCRIPTION_EMBED_TOKENS = 250
CORPUS_FILES = ("prepared/chunks.jsonl", "prepared/transcripts/chunks.jsonl")
SOURCE_KIND_TO_GLOSSARY: dict[str, SourceKind] = {"slides": "slide", "transcript": "transcript"}
UPSERT_BATCH_SIZE = 96  # documents per request when the schema has embed fields
FETCH_BATCH_SIZE = 1000  # ids per fetch request (API cap)
DELETE_BATCH_SIZE = 1000  # ids per delete request (API cap)
MAX_RETRIES = 6
MAX_BACKOFF_SECONDS = 60
TRANSIENT_ERRORS = (RateLimitError, ServiceError, PineconeTimeoutError, PineconeConnectionError)
DENSE_MODEL = "llama-text-embed-v2"
DENSE_DIMENSION = 1024
SPARSE_MODEL = "pinecone-sparse-english-v0"
SPARSE_MAX_TOKENS = 2048
MAX_ID_LENGTH = 512

T = TypeVar("T")


class QuotaRefusedError(RuntimeError):
    """The estimated run exceeds the monthly embed budget and --confirm-quota was not given."""


@dataclass(frozen=True)
class StoredHashes:
    """The two hashes that decide whether a stored Chunk is current. None when the index lacks them."""

    content_hash: str | None
    metadata_hash: str | None


@dataclass(frozen=True)
class Chunk:
    id: str
    text: str
    metadata: Mapping[str, Any]

    @property
    def hashes(self) -> StoredHashes:
        return StoredHashes(self.metadata["content_hash"], self.metadata["metadata_hash"])

    def to_pinecone_payload(self) -> dict[str, Any]:
        return {"_id": self.id, "text": self.text, **self.metadata}


@dataclass(frozen=True)
class IngestOptions:
    settings: Settings
    dry_run: bool = False
    confirm_quota: bool = False
    skip_images: bool = False  # make no vision call; index only slide images already in the cache
    batch_size: int = UPSERT_BATCH_SIZE
    sleep: Callable[[float], None] | None = None
    describe: ImageDescriber | None = None  # None: build the LithosAI describer from settings
    image_cache_path: Path = IMAGE_CACHE_PATH


@dataclass
class IngestReport:
    """Counts for one run. ``failed`` counts failed upserts and failed deletes.

    ``added`` and ``updated`` count Chunks that were written. ``failed_ids`` lists
    every item that was not written or deleted, by ID.
    """

    dry_run: bool
    total_chunks: int
    chunks_by_source_kind: dict[SourceKind, int]
    estimated_embed_tokens: int  # tokens for this run's writes; dry run: upper bound
    monthly_embed_token_budget: int
    added: int = 0
    updated: int = 0
    unchanged: int = 0
    deleted: int = 0
    failed: int = 0
    failed_ids: list[str] = field(default_factory=list)
    first_failure_reason: str | None = None
    images: int = 0  # in-scope slide images
    images_from_cache: int = 0
    images_described: int = 0
    images_to_describe: int = 0  # dry run only: distinct uncached PNG contents, i.e. vision calls a real run needs
    images_skipped: int = 0  # skip mode only: uncached images left out of this run (no vision call)
    description_failed_ids: list[str] = field(default_factory=list)
    first_description_failure: str | None = None

    @property
    def over_budget(self) -> bool:
        return self.estimated_embed_tokens > self.monthly_embed_token_budget

    def record_on(self, span: Any) -> None:
        """Set this run's counts as attributes on the ``ingest`` span."""
        span.set_attributes(
            {
                "total_chunks": self.total_chunks,
                "chunks_by_source_kind": self.chunks_by_source_kind,
                "estimated_embed_tokens": self.estimated_embed_tokens,
                "over_budget": self.over_budget,
                "added": self.added,
                "updated": self.updated,
                "unchanged": self.unchanged,
                "deleted": self.deleted,
                "failed": self.failed,
                "images": self.images,
                "images_from_cache": self.images_from_cache,
                "images_described": self.images_described,
                "images_skipped": self.images_skipped,
                "description_failed": len(self.description_failed_ids),
            }
        )


@dataclass(frozen=True)
class IndexNamespace:
    """One namespace of one index: the handle every read and write goes through."""

    index: Any
    name: str


@dataclass(frozen=True)
class Plan:
    """What a run will do, decided from the corpus and the index's current state."""

    added: list[Chunk]
    updated: list[Chunk]
    unchanged: list[Chunk]
    stale_ids: list[str]

    @property
    def pending(self) -> list[Chunk]:
        return self.added + self.updated


def _add_hashes(text: str, metadata: dict[str, Any]) -> None:
    """Set ``metadata_hash`` (every field so far) and ``content_hash`` (the text). Call last."""
    canonical = json.dumps(metadata, sort_keys=True, ensure_ascii=False)
    metadata["metadata_hash"] = hashlib.sha256(canonical.encode("utf-8")).hexdigest()
    metadata["content_hash"] = hashlib.sha256(text.encode("utf-8")).hexdigest()


def chunk_from_prepared_row(row: Mapping[str, Any]) -> Chunk:
    """Map one prepared JSON row to a Chunk with flat, filterable metadata."""
    metadata = prepared_metadata(row)
    text = row["text"]
    _add_hashes(text, metadata)
    return Chunk(id=row["id"], text=text, metadata=metadata)


def prepared_metadata(row: Mapping[str, Any]) -> dict[str, Any]:
    """The flat, filterable metadata of one prepared JSON row, before the change-detection hashes
    ``chunk_from_prepared_row`` adds: every field but id, text and source_kind, with None values and empty
    lists dropped and other lists comma-joined, then the glossary ``source_kind`` and ``source`` (the id before
    ``#``). Raises ValueError for an id that is not ASCII or is longer than MAX_ID_LENGTH, or a source_kind
    with no glossary entry."""
    chunk_id = row["id"]
    if not chunk_id.isascii() or len(chunk_id) > MAX_ID_LENGTH:
        raise ValueError(f"chunk id must be ASCII and at most {MAX_ID_LENGTH} characters: {chunk_id!r}")
    prepared_kind = row["source_kind"]
    if prepared_kind not in SOURCE_KIND_TO_GLOSSARY:
        raise ValueError(f"unknown source_kind {prepared_kind!r} in {chunk_id}")

    metadata: dict[str, Any] = {}
    for key, value in row.items():
        if key in ("id", "text", "source_kind") or value is None:
            continue
        if isinstance(value, list):
            if not value:
                continue
            value = ", ".join(str(item) for item in value)
        metadata[key] = value
    metadata["source_kind"] = SOURCE_KIND_TO_GLOSSARY[prepared_kind]
    metadata["source"] = chunk_id.rsplit("#", 1)[0]
    return metadata


def image_chunk(image: SlideImage, description: str) -> Chunk:
    """One slide image as a Chunk: text is the Image description; Source is its slide document.

    The Chunk ID is the stable image ID (the served path). Unlike slide and transcript
    IDs, it does not end in ``#NNNN``, so ``source`` is set explicitly.
    """
    if not image.served_path.isascii() or len(image.served_path) > MAX_ID_LENGTH:
        raise ValueError(f"image id must be ASCII and at most {MAX_ID_LENGTH} characters: {image.served_path!r}")
    metadata: dict[str, Any] = {
        "source_kind": "image",
        "source": image.source_id,
        "module": image.module,
        "doc_type": image.doc_type,
        "image_path": image.served_path,
        "image_sha256": image.sha256,
    }
    if image.page is not None:
        metadata["page"] = image.page
    _add_hashes(description, metadata)
    return Chunk(id=image.served_path, text=description, metadata=metadata)


def load_corpus(corpus_root: Path) -> list[Chunk]:
    """Read both prepared chunk files under corpus_root. Read-only."""
    chunks: list[Chunk] = []
    seen: set[str] = set()
    for relative in CORPUS_FILES:
        with (corpus_root / relative).open(encoding="utf-8") as fh:
            for line in fh:
                if not line.strip():
                    continue
                chunk = chunk_from_prepared_row(json.loads(line))
                if chunk.id in seen:
                    raise ValueError(f"duplicate chunk id across corpus files: {chunk.id}")
                seen.add(chunk.id)
                chunks.append(chunk)
    return chunks


def estimate_embed_tokens(chunks: Sequence[Chunk]) -> int:
    """Heuristic: characters divided by 4, summed over the given Chunks. Per model."""
    return sum(len(chunk.text) // 4 for chunk in chunks)


def count_by_source_kind(chunks: list[Chunk]) -> dict[SourceKind, int]:
    return dict(Counter(chunk.metadata["source_kind"] for chunk in chunks))


def plan_writes(
    chunks: Sequence[Chunk],
    stored_hashes: Mapping[str, StoredHashes],
    stored_ids: Collection[str],
    keep_ids: Collection[str] = (),
) -> Plan:
    """Classify each Chunk against the index. Pure: no network.

    ``stored_hashes`` maps the stored IDs among the corpus's IDs to their stored hashes.
    A Chunk is updated when either hash differs. ``stored_ids`` is every ID in the namespace. ``keep_ids`` are
    IDs that are not in ``chunks`` on purpose (an image whose description failed
    this run); they keep their stored state and are never deleted as stale.
    """
    added: list[Chunk] = []
    updated: list[Chunk] = []
    unchanged: list[Chunk] = []
    for chunk in chunks:
        if chunk.id not in stored_hashes:
            added.append(chunk)
        elif stored_hashes[chunk.id] != chunk.hashes:
            updated.append(chunk)
        else:
            unchanged.append(chunk)
    current = {chunk.id for chunk in chunks}
    kept = set(keep_ids)
    stale = sorted(chunk_id for chunk_id in stored_ids if chunk_id not in current and chunk_id not in kept)
    return Plan(added=added, updated=updated, unchanged=unchanged, stale_ids=stale)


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
    """Bring the index in line with the corpus. Returns the run report.

    Order: key check, corpus read, then (unless a dry run) the index state read, the
    quota guard before any vision call, the slide image descriptions, the exact quota
    guard, index creation if missing, deletes, and upserts. A dry run stops after the
    corpus read and never builds a client or calls a model.

    Tracing: each run is one ``ingest`` span with the run's counts, and each Chunk that is
    written or deleted gets one ``ingest item`` span with its action and outcome.
    """
    require_keys(options.settings, allow_offline=False)  # live-only: offline mode still needs both keys
    with logfire.span("ingest", dry_run=options.dry_run, confirm_quota=options.confirm_quota) as run:
        report = _ingest(corpus_root, options)
        report.record_on(run)
        return report


def _ingest(corpus_root: Path, options: IngestOptions) -> IngestReport:
    settings = options.settings
    chunks = load_corpus(corpus_root)
    if options.dry_run:
        images = _dry_run_image_step(corpus_root, options)
        dry_chunks = chunks + images.chunks
        return IngestReport(
            dry_run=True,
            total_chunks=len(dry_chunks),
            chunks_by_source_kind=count_by_source_kind(dry_chunks),
            estimated_embed_tokens=estimate_embed_tokens(dry_chunks),
            monthly_embed_token_budget=settings.monthly_embed_token_budget,
            images=images.image_count,
            images_from_cache=images.from_cache,
            images_to_describe=images.to_describe,
            images_skipped=len(images.skipped_ids),
        )

    # Order: index state is read, then the quota guard runs on what is known, then any
    # vision call, then the exact guard, then any Pinecone write. The guard never waits
    # behind a vision call except for the images whose description length is unknown.
    cache = DescriptionCache(options.image_cache_path, settings.answer_model)
    slides = discover_slide_images(corpus_root)
    cached_text = {image.served_path: cache.get(image.sha256) for image in slides}
    known_images = [
        image_chunk(image, description)
        for image in slides
        if (description := cached_text[image.served_path]) is not None
    ]
    uncached = [image.served_path for image in slides if cached_text[image.served_path] is None]

    client = Pinecone(api_key=settings.pinecone_api_key)
    index = _open_index(client, settings, options)
    if index is None:
        stored_hashes: dict[str, StoredHashes] = {}
        stored_ids: set[str] = set()
    else:
        target = IndexNamespace(index, settings.namespace)
        stored_hashes = _read_stored_hashes(target, [chunk.id for chunk in chunks + known_images] + uncached, options)
        stored_ids = _read_stored_ids(target, options)

    known_plan = plan_writes(chunks + known_images, stored_hashes, stored_ids, keep_ids=uncached)
    # Skip mode makes no vision call, so no uncached image is counted at the planning figure.
    vision_images = 0 if options.skip_images else len(uncached)
    planned_tokens = estimate_embed_tokens(known_plan.pending) + vision_images * PLANNED_DESCRIPTION_EMBED_TOKENS
    _refuse_if_over_budget(
        planned_tokens,
        len(known_plan.pending) + vision_images,
        options,
        before_vision=bool(vision_images),
    )

    if options.skip_images:
        images = ImageStep(
            chunks=known_images,
            image_count=len(slides),
            from_cache=len(known_images),
            skipped_ids=uncached,
        )
    else:
        images = _describe_slide_images(slides, cache, options)
    all_chunks = chunks + images.chunks
    _check_unique_ids(all_chunks)
    _emit_item_spans([(chunk_id, "described") for chunk_id in images.failed_ids], "failed")
    plan = plan_writes(all_chunks, stored_hashes, stored_ids, keep_ids=images.failed_ids + images.skipped_ids)

    report = IngestReport(
        dry_run=False,
        total_chunks=len(all_chunks),
        chunks_by_source_kind=count_by_source_kind(all_chunks),
        estimated_embed_tokens=estimate_embed_tokens(plan.pending),
        monthly_embed_token_budget=settings.monthly_embed_token_budget,
        unchanged=len(plan.unchanged),
        images=images.image_count,
        images_from_cache=images.from_cache,
        images_described=images.described,
        images_skipped=len(images.skipped_ids),
        description_failed_ids=images.failed_ids,
        first_description_failure=images.first_failure,
    )
    _refuse_if_over_budget(report.estimated_embed_tokens, len(plan.pending), options)

    if index is None:
        _ensure_index(client, settings, options)
        index = client.index(name=settings.index_name)
    target = IndexNamespace(index, settings.namespace)
    _apply_deletes(target, plan.stale_ids, options, report)
    _apply_upserts(target, plan, options, report)
    return report


def _check_unique_ids(chunks: Sequence[Chunk]) -> None:
    seen: set[str] = set()
    for chunk in chunks:
        if chunk.id in seen:
            raise ValueError(f"duplicate chunk id: {chunk.id}")
        seen.add(chunk.id)


@dataclass
class ImageStep:
    chunks: list[Chunk] = field(default_factory=list)
    image_count: int = 0
    from_cache: int = 0
    described: int = 0
    failed_ids: list[str] = field(default_factory=list)
    first_failure: str | None = None
    to_describe: int = 0  # dry run: distinct uncached contents
    skipped_ids: list[str] = field(default_factory=list)  # skip mode: uncached image IDs, left out of the run


def _dry_run_image_step(corpus_root: Path, options: IngestOptions) -> ImageStep:
    """Count slide images and use cached descriptions. No vision call, no network.

    In skip mode an uncached image is counted as skipped, not as a vision call to make.
    """
    step = ImageStep()
    images = discover_slide_images(corpus_root)
    step.image_count = len(images)
    cache = DescriptionCache(options.image_cache_path, options.settings.answer_model)
    uncached: set[str] = set()
    for image in images:
        description = cache.get(image.sha256)
        if description is not None:
            step.from_cache += 1
            step.chunks.append(image_chunk(image, description))
        elif options.skip_images:
            step.skipped_ids.append(image.served_path)
        else:
            uncached.add(image.sha256)
    step.to_describe = len(uncached)
    return step


def _describe_slide_images(slides: list[SlideImage], cache: DescriptionCache, options: IngestOptions) -> ImageStep:
    """Image Chunks for every in-scope slide image, in order. Cache hits make no vision call.

    A cache miss is described once; an identical PNG later in the run is a hit. A failed
    description is recorded by image ID and left out of the chunks; the run continues.
    Only successful descriptions are cached, so the next run retries the failed ones.
    """
    step = ImageStep(image_count=len(slides))
    describe = options.describe
    for image in slides:
        description = cache.get(image.sha256)
        if description is None:
            if describe is None:  # built only on the first cache miss
                describe = make_describer(options.settings.lithosai_api_key, options.settings.answer_model)
            try:
                description = describe(image.served_path, image.path.read_bytes())
            except DescriptionError as err:
                step.failed_ids.append(image.served_path)
                if step.first_failure is None:
                    step.first_failure = f"{image.served_path}: {err}"
                continue
            cache.put(image.sha256, description)
            step.described += 1
        else:
            step.from_cache += 1
        step.chunks.append(image_chunk(image, description))
    return step


def _refuse_if_over_budget(
    estimated_tokens: int,
    pending_count: int,
    options: IngestOptions,
    *,
    before_vision: bool = False,
) -> None:
    """Raise QuotaRefusedError when the estimate exceeds the budget and --confirm-quota is absent.

    The check before vision uses PLANNED_DESCRIPTION_EMBED_TOKENS for each image whose
    description is not yet cached. The exact check, before any Pinecone write, uses
    the real descriptions.
    """
    budget = options.settings.monthly_embed_token_budget
    if estimated_tokens <= budget or options.confirm_quota:
        return
    if before_vision:
        raise QuotaRefusedError(
            "Refusing ingest before any vision call: estimated "
            f"{estimated_tokens:,} embed tokens per model for {pending_count} pending chunks, "
            f"counting each uncached image description at {PLANNED_DESCRIPTION_EMBED_TOKENS} tokens "
            f"(a planning figure), exceeds the monthly budget of {budget:,}. "
            "The owner must decide: re-run with --confirm-quota to go past the budget, "
            "or raise RAGBOT_MONTHLY_EMBED_TOKEN_BUDGET."
        )
    raise QuotaRefusedError(
        f"Refusing ingest: estimated {estimated_tokens:,} embed tokens per model "
        f"for {pending_count} pending chunks exceeds the monthly budget of "
        f"{budget:,}. "
        "The owner must decide: re-run with --confirm-quota to go past the budget, "
        "or raise RAGBOT_MONTHLY_EMBED_TOKEN_BUDGET."
    )


def _emit_item_spans(items: list[tuple[str, str]], outcome: str) -> None:
    """One span per (chunk_id, action) with its outcome. Emitted after the batch call returns.

    A batch is one request, so the item spans record outcomes, not per-item latency.
    """
    for chunk_id, action in items:
        with logfire.span(
            "ingest item",
            chunk_id=chunk_id,
            action=action,
            outcome=outcome,
            _level="error" if outcome == "failed" else None,
        ):
            pass


def _open_index(client: Pinecone, settings: Settings, options: IngestOptions):
    """Return the index if it exists, else None. Creation waits until after the quota guard."""
    if not _call_with_backoff(partial(client.indexes.exists, settings.index_name), options):
        return None
    return client.index(name=settings.index_name)


def _ensure_index(client: Pinecone, settings: Settings, options: IngestOptions) -> None:
    _call_with_backoff(
        partial(
            client.indexes.create,
            name=settings.index_name,
            schema=build_schema(),
            deployment={
                "deployment_type": "managed",
                "cloud": settings.cloud,
                "region": settings.region,
            },
        ),
        options,
    )


def _read_stored_hashes(target: IndexNamespace, ids: list[str], options: IngestOptions) -> dict[str, StoredHashes]:
    """Stored hashes for each ID that exists in the namespace. Missing IDs are absent."""
    found: dict[str, StoredHashes] = {}
    for batch in _batches(ids, FETCH_BATCH_SIZE):
        call = partial(
            target.index.documents.fetch,
            namespace=target.name,
            ids=batch,
            include_fields=["content_hash", "metadata_hash"],
        )
        response = _call_with_backoff(call, options)
        for chunk_id, doc in response.documents.items():
            found[chunk_id] = StoredHashes(doc.get("content_hash"), doc.get("metadata_hash"))
    return found


def _read_stored_ids(target: IndexNamespace, options: IngestOptions) -> set[str]:
    """Every ID in the namespace, from a full list walk (no prefix)."""

    def walk() -> set[str]:
        return {entry.id for entry in target.index.documents.list(namespace=target.name)}

    return _call_with_backoff(walk, options)


def _apply_deletes(target: IndexNamespace, stale_ids: list[str], options: IngestOptions, report: IngestReport) -> None:
    def delete(batch: list[str]) -> None:
        target.index.documents.delete(namespace=target.name, ids=batch)

    def count(batch: list[str]) -> None:
        report.deleted += len(batch)

    _write_batches(
        _batches(stale_ids, DELETE_BATCH_SIZE),
        write=delete,
        item=lambda chunk_id: (chunk_id, "deleted"),
        on_written=count,
        options=options,
        report=report,
    )


def _apply_upserts(target: IndexNamespace, plan: Plan, options: IngestOptions, report: IngestReport) -> None:
    updated_ids = {chunk.id for chunk in plan.updated}

    def upsert(batch: list[Chunk]) -> None:
        target.index.documents.upsert(namespace=target.name, documents=[chunk.to_pinecone_payload() for chunk in batch])

    def count(batch: list[Chunk]) -> None:
        for chunk in batch:
            if chunk.id in updated_ids:
                report.updated += 1
            else:
                report.added += 1

    _write_batches(
        _batches(plan.pending, options.batch_size),
        write=upsert,
        item=lambda chunk: (chunk.id, "updated" if chunk.id in updated_ids else "added"),
        on_written=count,
        options=options,
        report=report,
    )


def _write_batches(
    batches: Iterator[list[T]],
    *,
    write: Callable[[list[T]], None],
    item: Callable[[T], tuple[str, str]],
    on_written: Callable[[list[T]], None],
    options: IngestOptions,
    report: IngestReport,
) -> None:
    """The shape shared by delete and upsert batches. One request per batch, with transient retries.

    A batch that still fails is recorded under failed_ids and the run goes on. Each item gets one
    span with its (chunk ID, action) and outcome, emitted after the batch call returns.
    """
    for batch in batches:
        items = [item(entry) for entry in batch]
        try:
            _call_with_backoff(partial(write, batch), options)
        except PineconeError as err:
            _record_failed(report, [chunk_id for chunk_id, _ in items], err)
            _emit_item_spans(items, "failed")
            continue
        on_written(batch)
        _emit_item_spans(items, "ok")


def _record_failed(report: IngestReport, ids: list[str], error: PineconeError) -> None:
    report.failed += len(ids)
    report.failed_ids.extend(ids)
    if report.first_failure_reason is None:
        report.first_failure_reason = str(error)


def _call_with_backoff(call: Callable[[], T], options: IngestOptions) -> T:
    """Call once, retrying transient errors with backoff. Non-transient errors propagate at once."""
    attempt = 0
    while True:
        try:
            return call()
        except TRANSIENT_ERRORS as err:
            attempt += 1
            if attempt > MAX_RETRIES:
                raise
            retry_after = getattr(err, "retry_after", None)
            if retry_after is not None:
                wait = float(retry_after)
            else:
                wait = min(2**attempt, MAX_BACKOFF_SECONDS)
            (options.sleep or time.sleep)(wait)


def _batches(items: Sequence[T], size: int) -> Iterator[list[T]]:
    for start in range(0, len(items), size):
        yield list(items[start : start + size])
