"""Read side of the compact local index: filters, postings, topics, and lazily decoded chunks."""

from __future__ import annotations

import json
import zlib
from collections import OrderedDict
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any, cast

from core.domain import Chunk, ConceptId, SessionId, SourceKind, TrackId
from retrieval.local.container import SectionFile
from retrieval.local.postings import Postings
from retrieval.local.typos import TypoFixer

_CHUNK_CACHE_SIZE = 512


@dataclass(frozen=True)
class Topic:
    """One everyday topic: its lessons (by number), lecture vocabulary, and beginner phrases as stems."""

    name: str
    lessons: tuple[int, ...]
    terms: dict[str, float]
    phrases: tuple[frozenset[str], ...]
    vocabulary: frozenset[str]


def bit_positions(mask: int) -> list[int]:
    """List the positions of the set bits, lowest first."""
    return [i for i, bit in enumerate(reversed(f"{mask:b}")) if bit == "1"]


class LocalIndex:
    """The bundled corpus, ready to rank without a network, a model, or a database."""

    def __init__(self, sections: SectionFile) -> None:
        meta = cast(dict[str, Any], sections.json("meta"))
        self.size = int(meta["chunks"])
        self.sessions: tuple[SessionId, ...] = tuple(meta["sessions"])
        self.source: dict[str, int] = meta["source"]
        self.exhibits: dict[str, frozenset[int]] = {n: frozenset(v) for n, v in meta["exhibit_names"].items()}
        self.body = Postings(sections, "body", self.size)
        self.pairs = Postings(sections, "pairs", self.size)
        self.lesson = Postings(sections, "lesson", len(self.sessions))
        self.spoken = Postings(sections, "spoken", len(self.sessions))
        self.groups = cast(dict[str, str], sections.json("groups"))
        self.topics = tuple(self._topic(row) for row in cast(list[dict[str, Any]], sections.json("topics")))
        self.topic = Postings(sections, "topic", len(self.topics))
        vocabulary = cast(dict[str, Any], sections.json("words"))
        self.typos = TypoFixer(dict(zip(vocabulary["words"].split(" "), vocabulary["counts"], strict=True)))
        self._offsets = sections.view("chunks.offsets").cast("I")
        self._chunks = sections.view("chunks.json")
        self._filter_names = {n: i for i, n in enumerate(cast(list[str], sections.json("filters.names")))}
        self._filter_bits = sections.view("filters.bits")
        self._session_bits = [self._bits(f"session:{s}") for s in self.sessions]
        self.session_chunks = [bit_positions(bits) for bits in self._session_bits]
        self.chunk_lessons: list[list[int]] = [[] for _ in range(self.size)]
        for lesson, chunks in enumerate(self.session_chunks):
            for chunk in chunks:
                self.chunk_lessons[chunk].append(lesson)
        self.sheets = frozenset(bit_positions(self._bits("kind:sheet")))
        self._cache: OrderedDict[int, Chunk] = OrderedDict()
        self.everything = (1 << self.size) - 1

    @classmethod
    def open(cls, path: Path) -> LocalIndex:
        return cls(SectionFile.open(path))

    @classmethod
    def from_bytes(cls, data: bytes) -> LocalIndex:
        return cls(SectionFile(data, "in-memory local index"))

    def _topic(self, row: dict[str, Any]) -> Topic:
        phrases = tuple(frozenset(p) for p in row["phrases"])
        lecture_words = {self.groups.get(t, t) for t in row["terms"]}
        return Topic(
            row["name"], tuple(row["lessons"]), row["terms"], phrases, frozenset(lecture_words.union(*phrases))
        )

    def chunk(self, number: int) -> Chunk:
        """Decode one chunk, keeping recently shown ones in memory."""
        cached = self._cache.get(number)
        if cached is None:
            raw = zlib.decompress(self._chunks[self._offsets[number] : self._offsets[number + 1]])
            cached = Chunk.model_validate(json.loads(raw))
            self._cache[number] = cached
            while len(self._cache) > _CHUNK_CACHE_SIZE:
                self._cache.popitem(last=False)
        return cached

    def _bits(self, name: str) -> int:
        position = self._filter_names.get(name)
        if position is None:
            return 0
        width = (self.size + 7) // 8
        return int.from_bytes(self._filter_bits[position * width : (position + 1) * width], "little")

    def _any_of(self, prefix: str, values: Iterable[object]) -> int:
        bits = 0
        for value in values:
            bits |= self._bits(f"{prefix}:{value}")
        return bits

    def allowed(
        self,
        *,
        concepts: Sequence[ConceptId] = (),
        session_ids: Sequence[SessionId] | None = None,
        tracks: Sequence[TrackId] | None = None,
        max_difficulty: int | None = None,
        source_kinds: Sequence[SourceKind] | None = None,
        exclude_source_kinds: Sequence[SourceKind] | None = None,
    ) -> int:
        """Return the chunks that pass every filter as a bit set."""
        bits = self.everything
        if concepts:
            bits &= self._any_of("concept", concepts)
        if session_ids:
            bits &= self._any_of("session", session_ids)
        if tracks:
            bits &= self._any_of("track", tracks)
        if max_difficulty is not None:
            bits &= self._any_of("difficulty", range(1, max_difficulty + 1))
        if source_kinds:
            bits &= self._any_of("kind", source_kinds)
        if exclude_source_kinds:
            bits &= ~self._any_of("kind", exclude_source_kinds)
        return bits

    def session_bits(self, number: int) -> int:
        """Return the chunks that belong to one lesson."""
        return self._session_bits[number]
