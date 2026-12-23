"""Update a hosted index in place: embed only new or changed text, relabel or delete the rest.

Embedding tokens are the scarce resource: re-embedding the whole corpus costs about 2 million of them and once
used up the monthly quota that live search also depends on. Every stored passage therefore carries a fingerprint
of the text and the models that produced its vector. The index is never cleared, so lessons keep working while
it is updated, and an interrupted run continues where it stopped.
"""

from __future__ import annotations

import hashlib
import math
from collections.abc import Callable, Iterator, Sequence
from dataclasses import dataclass, replace
from itertools import islice
from typing import TypeVar

from core.domain import Chunk, ChunkId
from retrieval.ports import EmbeddingPort, SparseEmbeddingPort, SyncStorePort, VectorRecord

TOKENS_WITHOUT_APPROVAL = 200_000
_CHARACTERS_PER_TOKEN = 4
_EMBED_BATCH = 96
_FETCH_BATCH = 50
_LEGACY_SAMPLES = 3
_SAME_MODEL_SIMILARITY = 0.98

T = TypeVar("T")


class ApprovalRequired(RuntimeError):
    """The run would spend more embedding tokens than allowed without an explicit yes."""


@dataclass(frozen=True)
class SyncPlan:
    """What one run would do. Only `embed` costs embedding tokens."""

    embed: tuple[Chunk, ...]
    relabel: tuple[Chunk, ...]
    unverified: tuple[Chunk, ...]
    delete: tuple[ChunkId, ...]
    unchanged: int
    tokens: int


def _batches(items: Sequence[T], size: int) -> Iterator[list[T]]:
    iterator = iter(items)
    while batch := list(islice(iterator, size)):
        yield batch


def estimate_tokens(chunks: Sequence[Chunk], *, models: int = 1) -> int:
    """Estimate embedding tokens at four characters each, once per hosted model."""
    return models * sum(math.ceil(len(c.text_for_embedding) / _CHARACTERS_PER_TOKEN) for c in chunks)


class IndexSync:
    """Plans and applies one update of a hosted index."""

    def __init__(
        self,
        store: SyncStorePort,
        embeddings: EmbeddingPort,
        sparse_embeddings: SparseEmbeddingPort | None = None,
        *,
        say: Callable[[str], None] = print,
    ) -> None:
        self._store = store
        self._embeddings = embeddings
        self._sparse = sparse_embeddings
        self._say = say
        self._models = f"{embeddings.model_id}|{sparse_embeddings.model_id if sparse_embeddings else 'none'}"

    def fingerprint(self, chunk: Chunk) -> str:
        """Identify the vector a passage should have: a hash of the embedding models and the embedded text."""
        return hashlib.sha256(f"{self._models}\n{chunk.text_for_embedding}".encode()).hexdigest()[:32]

    def _tokens(self, chunks: Sequence[Chunk]) -> int:
        return estimate_tokens(chunks, models=2 if self._sparse else 1)

    def plan(self, chunks: Sequence[Chunk]) -> SyncPlan:
        """Compare the corpus with the index. Reads ids and metadata only; spends no embedding tokens."""
        wanted = {c.chunk_id: c for c in chunks}
        stored_ids = set(self._store.list_ids())
        embed = [c for cid, c in wanted.items() if cid not in stored_ids]
        relabel: list[Chunk] = []
        unverified: list[Chunk] = []
        unchanged = 0
        for ids in _batches(sorted(stored_ids & wanted.keys()), _FETCH_BATCH):
            found = self._store.fetch(ids)
            for chunk in (wanted[cid] for cid in ids):
                passage = found.get(chunk.chunk_id)
                if passage is None or passage.chunk is None or bool(self._sparse) != bool(passage.sparse_vector):
                    embed.append(chunk)
                elif passage.fingerprint == self.fingerprint(chunk):
                    if passage.chunk == chunk:
                        unchanged += 1
                    else:
                        relabel.append(chunk)
                elif passage.fingerprint is None and passage.chunk.text_for_embedding == chunk.text_for_embedding:
                    # Indexed before fingerprints existed: same text, but the model is not recorded.
                    unverified.append(chunk)
                else:
                    embed.append(chunk)
        return SyncPlan(
            embed=tuple(embed),
            relabel=tuple(relabel),
            unverified=tuple(unverified),
            delete=tuple(sorted(stored_ids - wanted.keys())),
            unchanged=unchanged,
            tokens=self._tokens(embed) + self._tokens(unverified[:_LEGACY_SAMPLES]),
        )

    def announce(self, plan: SyncPlan) -> None:
        """Say in plain words what a plan would do and what it would cost."""
        for label, value in (
            ("unchanged, left alone", str(plan.unchanged)),
            ("new or changed text, to embed", str(len(plan.embed))),
            ("only labels changed, no tokens", str(len(plan.relabel))),
            ("indexed before fingerprints, to be checked", str(len(plan.unverified))),
            ("no longer in the corpus, to delete", str(len(plan.delete))),
            ("embedding tokens needed", f"about {plan.tokens:,}"),
        ):
            self._say(f"  {label + ':':45s}{value}")

    def _verify_unmarked(self, plan: SyncPlan) -> SyncPlan:
        """Embed a few unmarked passages and compare: only vectors from the same model may be kept."""
        samples = list(plan.unverified[:: max(1, len(plan.unverified) // _LEGACY_SAMPLES)][:_LEGACY_SAMPLES])
        if not samples:
            return plan
        stored = self._store.fetch([c.chunk_id for c in samples])
        fresh = self._embeddings.embed_texts([c.text_for_embedding for c in samples])
        if all(
            _cosine(vector, stored[c.chunk_id].vector) >= _SAME_MODEL_SIMILARITY
            for c, vector in zip(samples, fresh, strict=True)
        ):
            return replace(plan, relabel=plan.relabel + plan.unverified, unverified=())
        embed = plan.embed + plan.unverified
        self._say("The stored vectors come from another embedding model, so all of those passages must be embedded.")
        return replace(plan, embed=embed, unverified=(), tokens=self._tokens(embed))

    def apply(self, plan: SyncPlan, *, approved: bool = False) -> SyncPlan:
        """Carry out a plan in small steps that each leave a working index; returns the plan as executed."""
        self._require_approval(plan, approved)
        plan = self._verify_unmarked(plan)
        self._require_approval(plan, approved)
        done = 0
        for batch in _batches(plan.embed, _EMBED_BATCH):
            texts = [c.text_for_embedding for c in batch]
            dense = self._embeddings.embed_texts(texts)
            sparse = self._sparse.embed_sparse_texts(texts) if self._sparse else [None] * len(batch)
            self._write(
                [VectorRecord(chunk=c, vector=d, sparse_vector=s) for c, d, s in zip(batch, dense, sparse, strict=True)]
            )
            done += len(batch)
            self._say(f"embedded {done}/{len(plan.embed)}")
        for batch in _batches(plan.relabel, _FETCH_BATCH):
            stored = self._store.fetch([c.chunk_id for c in batch])
            self._write(
                [
                    VectorRecord(
                        chunk=c, vector=stored[c.chunk_id].vector, sparse_vector=stored[c.chunk_id].sparse_vector
                    )
                    for c in batch
                ]
            )
        for ids in _batches(plan.delete, _FETCH_BATCH):
            self._store.delete_ids(ids)
        return plan

    def _write(self, records: Sequence[VectorRecord]) -> None:
        self._store.upsert_fingerprinted([(r, self.fingerprint(r.chunk)) for r in records])

    @staticmethod
    def _require_approval(plan: SyncPlan, approved: bool) -> None:
        if plan.tokens > TOKENS_WITHOUT_APPROVAL and not approved:
            raise ApprovalRequired(
                f"This run would use about {plan.tokens:,} embedding tokens, more than the "
                f"{TOKENS_WITHOUT_APPROVAL:,} allowed without approval. Repeat it with --yes to go ahead."
            )


def _cosine(a: Sequence[float], b: Sequence[float]) -> float:
    if len(a) != len(b):
        return 0.0
    norm = math.sqrt(sum(x * x for x in a)) * math.sqrt(sum(y * y for y in b))
    return sum(x * y for x, y in zip(a, b, strict=True)) / norm if norm else 0.0
