"""Zero-key retrieval over the committed corpus: a pure-Python Okapi BM25 index (SPEC 1.5, 2.2).

``LocalCorpusRetriever`` reads ``prepared/chunks.jsonl`` and ``prepared/transcripts/chunks.jsonl`` under a corpus
root, plus the slide-image Chunks ingest would index, and answers ``Retriever.search`` in-process: no provider key,
no network. It is the offline stand-in for the Pinecone hybrid pipeline (``ragbot.answer``).

Chunks
  Each prepared row becomes exactly the RetrievedChunk the live pipeline returns for it: its metadata is what
  ingest stores in Pinecone (``ingest.prepared_metadata``: list fields comma-joined, None dropped, ``source`` = the
  id before ``#``; ingest's change-detection hashes are not computed, as no RetrievedChunk field holds them), read
  by ``answer._retrieved_chunk`` (strings only when strings, ints only when ints, ``courses`` as stored).
  ``source_kind`` is normalized by SOURCE_KIND_TO_GLOSSARY, so it is always slide, transcript or image. A row is
  skipped, never fatal, when it is not a JSON object, its source_kind is not in SOURCE_KIND_TO_GLOSSARY, ingest
  refuses it (no id, text that is not a string, an id that is not ASCII or is over 512 characters, a string with
  no UTF-8 encoding such as an unpaired ``\\ud800`` escape), or its module or image_path is not text. A repeated id
  keeps its first row. A missing chunk file contributes nothing.
  Image Chunks are ``ingest.image_chunk`` for each manifest slide image (``images.discover_slide_images``) whose
  description is in the image-description cache for ``description_model``, in manifest order, after the text
  Chunks. With no cache file, or an empty one, no PNG is read; an unreadable cache or manifest (a missing
  image_dir, say) yields no image Chunks and a warning, never an error. The default cache is
  ``.ragbot-cache/image-descriptions.jsonl`` under the corpus root (IMAGE_CACHE_PATH for REPO_ROOT); a relative
  ``image_cache_path`` is read from the corpus root.

Slide PNGs (v2 SPEC 4.2)
  ``search`` gives each slide chunk it returns without an ``image_path`` the served path of its first slide PNG on
  disk (``slide_linker.attach_slide_images`` over the corpus root's shared ``SlideImageIndex``): a PNG of its
  document on one of its pages, else its document's first slide. ``assets/`` is an optional mount: without it the
  index is empty and every chunk is returned as stored. Ids, scores and order never change.

Analyzer (``tokenize``)
  The words of a text are its maximal runs of ASCII letters and digits, lowercased (``[a-z0-9]+``): any other
  character, accented letters included, separates words. A word in STOPWORDS (a basic English list) is dropped; a
  remaining word longer than 3 characters loses one trailing ``s`` ("rates" -> "rate", "bus" stays). Queries, chunk
  text, titles and headings all go through it. (``ragbot.ai.offline_models.terms`` is a different analyzer on purpose: it truncates
  words to 6 letters, adds acronym terms and drops course words such as "call" and "work", for the tutor's term
  overlap; BM25 needs term frequencies of the words as written.)

Scoring
  Okapi BM25 with K1 = 1.5 and B = 0.75, summed over the query's distinct terms (a repeated query word counts once)::

      score(q, d) = sum over terms t of q in d's text of
                    idf(t) * tf(t, d) * (K1 + 1) / (tf(t, d) + K1 * (1 - B + B * len(d) / avg_len))
      idf(t)      = ln(1 + (N - df(t) + 0.5) / (df(t) + 0.5))

  tf(t, d) counts t in the chunk text; len(d) counts the analyzed words of the text (stopwords excluded); N, df and
  avg_len are taken over the whole index, so a filter never changes a chunk's score. The "+1" inside the log (as in
  Lucene) keeps every idf positive.
  Title/heading boost: a chunk that matches gets TITLE_BOOST (+0.35) added to its score, once, when at least one
  query term is among the analyzed terms of its ``title`` or ``heading``. The boost only re-orders matches: a chunk
  whose text has none of the query terms is never a result, whatever its title says.
  Ranking is by score, highest first; equal scores keep corpus order (the slide file, then the transcript file,
  then image Chunks). A query term's postings are summed in query order, so equal input gives equal output.

Filters (exact; a value is a string, or a sequence of strings meaning any of them)
  - ``session_filters["source_kind"]``: the normalized kind (slide, transcript, image). The raw "slides" matches
    nothing, as it would in Pinecone.
  - ``session_filters["module"]``: a canonical MODULE_MAP slug stands for its raw module names; any other string is
    a raw module name. A sequence may mix both. An unknown module matches nothing (an empty result, no error).
  - ``doc_types``: an allowlist on ``doc_type``. None means any; an empty sequence allows nothing.
  - Any other key is an exact match on the RetrievedChunk field of that name, like Pinecone's metadata filter; a key
    that names no field matches nothing. A None value sets no condition; a non-string value matches nothing.

Result
  ``chunks`` are the ``top_n`` best; ``scores`` their BM25 scores in the same order; ``fused_ids`` the best
  ``candidates`` ids in rank order; ``sparse_ids`` the same ids (the BM25 ranking is the sparse ranking, and there is
  nothing to fuse it with); ``dense_ids`` empty (no dense search offline); ``reranked_ids`` the returned ids (no
  reranker offline: the BM25 order stands); backend "local".
  An empty, whitespace-only or stopword-only query returns an empty result. The depths are the ones every Retriever
  serves (``base.check_depth``): ``candidates`` above MAX_RERANK_DOCUMENTS (100) is refused here too, although no
  reranker runs offline, so offline tests never accept a depth the live retriever refuses.
  Each search is one ``retrieval`` span (backend="local", fetch_k=candidates) recording top_n, the query, its
  terms, the filters, the matching chunk count, fused_ids and reranked_ids. Chunk ids are exempt from scrubbing
  (``observability.CHUNK_ID_ATTRIBUTES``).

Index and cache
  ``load_index`` builds one immutable BM25Index per corpus root (SPEC 1.5), resolved first, so a str, a Path and a
  relative path of one root share it. The image-description cache and the description model join the key only
  when that cache holds descriptions (a non-empty file), the one case where they change the chunks: without one,
  every retriever of a root shares one index, whatever description model it was given. It is an
  ``lru_cache(maxsize=2)``, and the first build runs under a lock, so concurrent first searches build once. The
  cyclic garbage collector is paused while an index is built. Chunk text is held once, in the RetrievedChunks.
  Postings are one ``array('Q')`` per term of ``doc << 32 | tf`` with integer term ids. The index never re-reads
  the corpus: a change to it is seen by a new process, or by a new retriever after ``clear_index_cache``.
  Budget (SPEC 1.5): a build in < 1.0 s using < 80 MB. Measured on the full corpus (10,503 chunks, 27,189 terms;
  CPython 3.12 on the project VPS, 28 fresh processes): first build 0.84-1.16 s, median 0.93 s, so about one
  build in five takes 1.0 s or more as the VPS's speed varies; tracemalloc peak 62 MB (58 MB held). Most of the
  time is pure-Python work on the 4.1 million words (splitting them, counting them, appending 1.2 million
  postings), and SPEC 1.3 rules out a native BM25 or array library. ``ragbot serve`` builds the index in a
  background thread at startup; ``ragbot ask``, ``eval`` and ``chat`` build it once per process. Warm searches
  p50 2 ms, p95 5 ms. tests/test_local_retriever.py checks the memory budget as stated, and the build time against
  a baseline timed on the same host (decoding the rows and counting their words), so a slowdown fails on any host.
"""

from __future__ import annotations

import functools
import gc
import heapq
import json
import math
import threading
import time
from array import array
from collections import Counter
from collections.abc import Callable, Iterable, Iterator, Mapping, Sequence
from contextlib import contextmanager
from dataclasses import fields
from os import PathLike
from pathlib import Path
from typing import Any, Final, NamedTuple

import logfire

from ragbot import ingest
from ragbot.answer import RetrievedChunk, _retrieved_chunk
from ragbot.config import DEFAULT_ANSWER_MODEL, DEFAULT_CANDIDATES, DEFAULT_TOP_N, IMAGE_CACHE_PATH, REPO_ROOT
from ragbot.corpus_index import canonical_module
from ragbot.filters import MODULE_MAP, SOURCE_KINDS, SourceKind
from ragbot.images import DescriptionCache, discover_slide_images
from ragbot.retrieval.base import RetrievalResult, check_depth, module_names
from ragbot.retrieval.slide_linker import (
    SlideImageIndex,
    attach_slide_images,
    clear_slide_image_cache,
    slide_image_index,
)

BACKEND = "local"
K1: Final = 1.5
B: Final = 0.75
TITLE_BOOST: Final = 0.35

# ingest maps the two prepared kinds; image Chunks carry "image" already. Every kind a RetrievedChunk can have.
SOURCE_KIND_TO_GLOSSARY: Final[Mapping[str, SourceKind]] = {**ingest.SOURCE_KIND_TO_GLOSSARY, "image": "image"}

# A basic English stopword list: function words, pronouns, auxiliaries, question words and the pieces a contraction
# leaves once its apostrophe splits it ("don't" -> "don", "t"). No course or finance word is a stopword.
STOPWORDS: Final = frozenset(
    """
    a about above after again against all also am an and any are aren as at be because been before being below
    between both but by can could couldn d did didn do does doesn doing don down during each few for from further
    had hadn has hasn have haven having he her here hers herself him himself his how i if in into is isn it its
    itself just ll m ma me might mightn more most must mustn my myself needn no nor not now o of off on once only or
    other others our ours ourselves out over own re s same shan she should shouldn so some such t than that the
    their theirs them themselves then there these they this those through to too under until up upon ve very was
    wasn we were weren what when where which while who whom why will with won would wouldn y you your yours
    yourself yourselves
    """.split()
)

# Words are split on the UTF-8 bytes: ASCII letters are lowercased, digits kept, and every other byte (each byte of
# a non-ASCII character among them) becomes a space, so ``split()`` yields the runs of ASCII letters and digits. It
# is twice as fast as a regex over the lowercased text and differs from one only on the few characters whose
# lowercase is an ASCII letter (U+0130, U+212A), which split words here.
_ASCII_WORDS = bytes(
    byte + 32 if 65 <= byte <= 90 else byte if 48 <= byte <= 57 or 97 <= byte <= 122 else 32 for byte in range(256)
)
_STOP = -1  # the term id of a stopword while building
_TF_BITS = 32  # a posting is doc << _TF_BITS | tf
_TF_MASK = (1 << _TF_BITS) - 1
_CHUNK_FIELDS = frozenset(field.name for field in fields(RetrievedChunk))
_DEFAULT_IMAGE_CACHE = IMAGE_CACHE_PATH.relative_to(REPO_ROOT)  # .ragbot-cache/image-descriptions.jsonl


def tokenize(text: str) -> list[str]:
    """The BM25 terms of ``text``, in order: its lowercase [a-z0-9]+ words without stopwords, a trailing ``s``
    dropped from words longer than 3 characters."""
    return [term for word in _words(text) if (term := _term(word)) is not None]


def _words(text: str) -> list[bytes]:
    """The runs of ASCII letters and digits in ``text``, lowercased, as ASCII bytes."""
    return text.encode("utf-8", "surrogatepass").translate(_ASCII_WORDS).split()


def _term(word: bytes) -> str | None:
    """The BM25 term of one word: None for a stopword, else the word with a plural ``s`` dropped."""
    text = word.decode("ascii")
    if text in STOPWORDS:
        return None
    return text[:-1] if len(text) > 3 and text[-1] == "s" else text


def _query_terms(query: str) -> list[str]:
    """The distinct terms of ``query`` in first-seen order: each one is scored once."""
    return list(dict.fromkeys(tokenize(query)))


class ScoredChunk(NamedTuple):
    chunk: RetrievedChunk
    score: float  # BM25, plus TITLE_BOOST when a query term is in the chunk's title or heading


class BM25Index:
    """The immutable BM25 index of one corpus root. Built by ``load_index``; searched by LocalCorpusRetriever."""

    def __init__(
        self,
        chunks: Sequence[RetrievedChunk],
        vocabulary: dict[str, int],
        postings: list[array[int]],
        lengths: array[int],
        field_terms: list[frozenset[str]],
        *,
        skipped_rows: int,
        build_seconds: float,
    ) -> None:
        self.chunks: tuple[RetrievedChunk, ...] = tuple(chunks)
        self.skipped_rows = skipped_rows  # prepared rows left out: not an object, unknown kind, refused, duplicate id
        self.build_seconds = build_seconds
        self._by_id = {chunk.id: doc for doc, chunk in enumerate(self.chunks)}
        self._vocabulary = vocabulary  # term -> term id
        self._postings = postings  # term id -> array('Q') of doc << 32 | tf, by doc
        self._field_terms = field_terms  # doc -> terms of its title and heading (shared between equal pairs)
        count = len(self.chunks)
        self.average_length = sum(lengths) / count if count else 0.0
        scale = self.average_length or 1.0
        # The per-chunk part of BM25's denominator: K1 * (1 - B + B * len(d) / avg_len).
        self._norm = array("d", [K1 * (1.0 - B + B * length / scale) for length in lengths])
        self._idf = array("d", [math.log(1.0 + (count - df + 0.5) / (df + 0.5)) for df in map(len, postings)])

    @property
    def term_count(self) -> int:
        return len(self._vocabulary)

    def get(self, chunk_id: str) -> RetrievedChunk | None:
        doc = self._by_id.get(chunk_id)
        return None if doc is None else self.chunks[doc]

    def rank(
        self, terms: Sequence[str], keep: Callable[[RetrievedChunk], bool] | None, limit: int
    ) -> tuple[list[tuple[int, float]], int]:
        """The best ``limit`` (doc, score) pairs for the distinct ``terms``, among chunks ``keep`` accepts, and how
        many chunks matched in all."""
        scores: dict[int, float] = {}
        get, norm, shift, mask = scores.get, self._norm, _TF_BITS, _TF_MASK
        for term in terms:
            term_id = self._vocabulary.get(term)
            if term_id is None:
                continue
            weight = self._idf[term_id] * (K1 + 1.0)
            for posting in self._postings[term_id]:
                doc = posting >> shift
                tf = posting & mask
                scores[doc] = get(doc, 0.0) + weight * tf / (tf + norm[doc])
        query = frozenset(terms)
        chunks, field_terms = self.chunks, self._field_terms
        ranked: list[tuple[float, int]] = []
        for doc, score in scores.items():
            if keep is not None and not keep(chunks[doc]):
                continue
            if not query.isdisjoint(field_terms[doc]):
                score += TITLE_BOOST
            ranked.append((-score, doc))
        return [(doc, -negated) for negated, doc in heapq.nsmallest(limit, ranked)], len(ranked)

    @functools.cached_property
    def source_kind_counts(self) -> dict[str, int]:
        counts = Counter(chunk.source_kind for chunk in self.chunks)
        return {kind: counts[kind] for kind in SOURCE_KINDS}

    @functools.cached_property
    def module_counts(self) -> dict[str, int]:
        counts = Counter(canonical_module(chunk.module) for chunk in self.chunks)
        return {slug: counts[slug] for slug in MODULE_MAP}


class LocalCorpusRetriever:
    """BM25 over the prepared corpus under ``corpus_root``: the offline ``Retriever`` (module docstring).

    Construction is cheap; the first search (or ``load``) builds the shared index, about a second for the full
    corpus. Thread-safe: the index is immutable and its first build is locked.
    """

    def __init__(
        self,
        corpus_root: str | PathLike[str] = REPO_ROOT,
        *,
        image_cache_path: str | PathLike[str] | None = None,
        description_model: str = DEFAULT_ANSWER_MODEL,
    ) -> None:
        """``image_cache_path``: the image-description cache, relative to ``corpus_root`` unless absolute (default
        ``.ragbot-cache/image-descriptions.jsonl``). ``description_model``: the model its descriptions are keyed
        by, as in ingest (``Settings.answer_model``)."""
        self.corpus_root = _resolved_root(corpus_root)
        self.image_cache_path = _resolved_cache(self.corpus_root, image_cache_path)
        self.description_model = description_model
        self._index: BM25Index | None = None
        self._slides: SlideImageIndex | None = None

    def __repr__(self) -> str:
        return f"LocalCorpusRetriever(corpus_root={str(self.corpus_root)!r})"

    def load(self) -> BM25Index:
        """The index for this corpus root, built on first use and shared through ``load_index``'s cache."""
        index = self._index
        if index is None:
            index = self._index = _shared_index(self.corpus_root, self.image_cache_path, self.description_model)
        return index

    def search(
        self,
        query: str,
        *,
        session_filters: Mapping[str, str | Sequence[str]] | None = None,
        doc_types: Sequence[str] | None = None,
        candidates: int = DEFAULT_CANDIDATES,
        top_n: int = DEFAULT_TOP_N,
    ) -> RetrievalResult:
        """The ``top_n`` best chunks for ``query`` among those the filters allow (module docstring). Raises
        ValueError for a depth no Retriever serves (``base.check_depth``): ``candidates`` or ``top_n`` not positive,
        ``top_n`` over ``candidates``, or ``candidates`` over MAX_RERANK_DOCUMENTS, as PineconeRetriever does."""
        check_depth(candidates, top_n)
        with logfire.span("retrieval", backend=BACKEND, fetch_k=candidates) as span:
            terms = _query_terms(query)
            ranked, matched = self._rank(terms, session_filters, doc_types, candidates)
            fused = tuple(item.chunk.id for item in ranked)
            top = ranked[:top_n]
            chunks = list(attach_slide_images([item.chunk for item in top], self._slide_images()))
            scores = tuple(item.score for item in top)
            reranked = fused[:top_n]
            attributes: dict[str, Any] = {
                "top_n": top_n,
                "query": query,
                "terms": terms,
                "filters": {
                    name: _attribute(value) for name, value in (session_filters or {}).items() if value is not None
                },
                "matched": matched,
                "fused_ids": list(fused),
                "reranked_ids": list(reranked),
            }
            if doc_types is not None:
                attributes["doc_types"] = _attribute(doc_types)
            span.set_attributes(attributes)
        return RetrievalResult(
            chunks=chunks,
            sparse_ids=fused,
            fused_ids=fused,
            reranked_ids=reranked,
            backend=BACKEND,
            scores=scores,
        )

    def ranked(
        self,
        query: str,
        *,
        session_filters: Mapping[str, str | Sequence[str]] | None = None,
        doc_types: Sequence[str] | None = None,
        limit: int = DEFAULT_CANDIDATES,
    ) -> list[ScoredChunk]:
        """The best ``limit`` chunks for ``query`` with their scores, as ``search`` ranks them. No span."""
        return self._rank(_query_terms(query), session_filters, doc_types, limit)[0]

    def get(self, chunk_id: str) -> RetrievedChunk | None:
        """The chunk with this id, or None."""
        return self.load().get(chunk_id)

    def chunk_count(self) -> int:
        return len(self.load().chunks)

    def source_kind_counts(self) -> dict[str, int]:
        """Chunks per source kind: slide, transcript and image, zeros included."""
        return dict(self.load().source_kind_counts)

    def module_counts(self) -> dict[str, int]:
        """Chunks per canonical module slug, in MODULE_MAP order, zeros included. A chunk whose module is not in
        MODULE_MAP is not counted."""
        return dict(self.load().module_counts)

    def _slide_images(self) -> SlideImageIndex:
        """The slide PNGs on disk under the corpus root (``slide_linker.slide_image_index``), shared, built once."""
        slides = self._slides
        if slides is None:
            slides = self._slides = slide_image_index(
                self.corpus_root, image_cache_path=self.image_cache_path, description_model=self.description_model
            )
        return slides

    def _rank(
        self,
        terms: Sequence[str],
        session_filters: Mapping[str, str | Sequence[str]] | None,
        doc_types: Sequence[str] | None,
        limit: int,
    ) -> tuple[list[ScoredChunk], int]:
        index = self.load()
        conditions = _conditions(session_filters, doc_types)
        if not terms or any(not allowed for _, allowed in conditions):
            return [], 0
        keep = _keeper(conditions) if conditions else None
        best, matched = index.rank(terms, keep, limit)
        return [ScoredChunk(index.chunks[doc], score) for doc, score in best], matched


def load_index(
    corpus_root: str | PathLike[str] = REPO_ROOT,
    *,
    image_cache_path: str | PathLike[str] | None = None,
    description_model: str = DEFAULT_ANSWER_MODEL,
) -> BM25Index:
    """The shared BM25Index of ``corpus_root``, built on the first call (module docstring)."""
    root = _resolved_root(corpus_root)
    return _shared_index(root, _resolved_cache(root, image_cache_path), description_model)


_BUILD_LOCK = threading.Lock()

# The image-description cache and the model its descriptions are keyed by: they add image Chunks to an index.
Descriptions = tuple[Path, str]


def clear_index_cache() -> None:
    """Forget the cached indexes, the slide PNG index included, so the next load re-reads the corpus. A retriever
    that has loaded keeps its index."""
    with _BUILD_LOCK:
        _cached_index.cache_clear()
    clear_slide_image_cache()


def _shared_index(corpus_root: Path, image_cache_path: Path, description_model: str) -> BM25Index:
    # Without a description to read, the cache and the model change nothing, so the key is the corpus root alone:
    # every retriever of one root then shares one index, whatever description model it was given.
    descriptions = (image_cache_path, description_model) if _has_descriptions(image_cache_path) else None
    with _BUILD_LOCK:  # a cache hit takes the lock for a dict lookup; a miss builds once while others wait
        return _cached_index(corpus_root, descriptions)


@functools.lru_cache(maxsize=2)
def _cached_index(corpus_root: Path, descriptions: Descriptions | None) -> BM25Index:
    return _build_index(corpus_root, descriptions)


def _has_descriptions(cache_path: Path) -> bool:
    """Whether the image-description cache may hold a description: it is a non-empty file, or its state cannot be
    read (the build then reports why)."""
    try:
        return cache_path.is_file() and cache_path.stat().st_size > 0
    except OSError:
        return True


def _resolved_root(corpus_root: str | PathLike[str]) -> Path:
    return Path(corpus_root).expanduser().resolve()


def _resolved_cache(corpus_root: Path, image_cache_path: str | PathLike[str] | None) -> Path:
    path = _DEFAULT_IMAGE_CACHE if image_cache_path is None else Path(image_cache_path).expanduser()
    return (corpus_root / path).resolve()  # an absolute path stays itself


# ---------------------------------------------------------------------------------------------------
# Build
# ---------------------------------------------------------------------------------------------------


def _build_index(corpus_root: Path, descriptions: Descriptions | None) -> BM25Index:
    started = time.perf_counter()
    with logfire.span("local_index.build", corpus_root=str(corpus_root)) as span, _gc_paused():
        builder = _Builder()
        for relative in ingest.CORPUS_FILES:
            for row in _rows(corpus_root / relative):
                chunk = _prepared_chunk(row)
                if chunk is None or not builder.add(chunk):
                    builder.skipped_rows += 1
        images = _image_chunks(corpus_root, descriptions)
        for chunk in images:
            builder.add(chunk)
        index = builder.finish(build_seconds=time.perf_counter() - started)
        span.set_attributes(
            {
                "chunks": len(index.chunks),
                "image_chunks": len(images),
                "terms": index.term_count,
                "skipped_rows": index.skipped_rows,
                "build_seconds": round(index.build_seconds, 3),
            }
        )
    if not index.chunks:
        logfire.warn("No corpus chunks under {corpus_root}: every search is empty", corpus_root=str(corpus_root))
    return index


@contextmanager
def _gc_paused() -> Iterator[None]:
    """The cyclic garbage collector held off while the index is built (when it is on at all). The build keeps
    about 100k containers alive and makes no reference cycle, so each collection during it would only walk them
    again (about 70 ms of a full build). Collections resume at the end; nothing is frozen."""
    if not gc.isenabled():
        yield
        return
    gc.disable()
    try:
        yield
    finally:
        gc.enable()


class _WordIds(dict[bytes, int]):
    """Word -> term id while building (``_STOP`` for a stopword). A word seen for the first time is analyzed once,
    so mapping a chunk's words to term ids is one C-level pass."""

    def __init__(self, vocabulary: dict[str, int], postings: list[array[int]]) -> None:
        super().__init__()
        self._vocabulary = vocabulary
        self._postings = postings

    def __missing__(self, word: bytes) -> int:
        term = _term(word)
        if term is None:
            term_id = _STOP
        else:
            found = self._vocabulary.get(term)
            if found is None:
                found = self._vocabulary[term] = len(self._postings)
                self._postings.append(array("Q"))
            term_id = found
        self[word] = term_id
        return term_id


class _Builder:
    def __init__(self) -> None:
        self.skipped_rows = 0
        self._chunks: list[RetrievedChunk] = []
        self._ids: set[str] = set()
        self._vocabulary: dict[str, int] = {}
        self._postings: list[array[int]] = []
        self._lengths = array("I")
        self._field_terms: list[frozenset[str]] = []
        self._field_cache: dict[tuple[str, str], frozenset[str]] = {}
        self._word_ids = _WordIds(self._vocabulary, self._postings)

    def add(self, chunk: RetrievedChunk) -> bool:
        """Index ``chunk``; False (and nothing indexed) when its id is already in."""
        if chunk.id in self._ids:
            return False
        self._ids.add(chunk.id)
        doc = len(self._chunks)
        self._chunks.append(chunk)
        words = _words(chunk.text)
        counts = Counter(map(self._word_ids.__getitem__, words))
        self._lengths.append(len(words) - counts.pop(_STOP, 0))
        base = doc << _TF_BITS
        postings = self._postings
        for term_id, tf in counts.items():
            postings[term_id].append(base | tf)
        key = (chunk.title, chunk.heading)
        terms = self._field_cache.get(key)
        if terms is None:
            terms = self._field_cache[key] = frozenset(tokenize(f"{chunk.title}\n{chunk.heading}"))
        self._field_terms.append(terms)
        return True

    def finish(self, *, build_seconds: float) -> BM25Index:
        return BM25Index(
            self._chunks,
            self._vocabulary,
            self._postings,
            self._lengths,
            self._field_terms,
            skipped_rows=self.skipped_rows,
            build_seconds=build_seconds,
        )


def _rows(path: Path) -> Iterator[Any]:
    """Each line of a JSON Lines file, decoded; None for a line that is not JSON, or whose JSON holds a string that
    is not text (an unpaired ``\\ud800``-style escape: no UTF-8 encoding exists, so ingest cannot hash the row and a
    response could not carry it). A missing file yields nothing. Bytes that are not UTF-8 read as U+FFFD, which the
    analyzer treats as a separator."""
    if not path.is_file():
        return
    with path.open(encoding="utf-8", errors="replace") as fh:
        for line in fh:
            if line.isspace():
                continue
            try:
                row = json.loads(line)
            except ValueError:
                yield None
                continue
            # Only a \u escape can decode to a surrogate; the full check runs on those few lines alone.
            yield row if "\\u" not in line or _utf8_encodable(row) else None


def _utf8_encodable(row: Any) -> bool:
    try:
        json.dumps(row, ensure_ascii=False).encode("utf-8")
    except UnicodeEncodeError:
        return False
    return True


class _Stored(NamedTuple):
    """One Chunk as Pinecone hands it to ``answer._retrieved_chunk``: its id and a lookup of its stored fields."""

    id: str
    get: Callable[[str], Any]


def _stored_chunk(chunk_id: str, text: str, metadata: dict[str, Any], source_kind: SourceKind) -> RetrievedChunk | None:
    """The RetrievedChunk the live pipeline builds for a Chunk once Pinecone stores its ``metadata`` and ``text``
    (``metadata`` is taken over and gains both). None when its module or image_path is not text: the live
    conversion passes those two through unchecked, and the index filters and counts by them."""
    metadata["text"] = text
    metadata["source_kind"] = source_kind
    retrieved = _retrieved_chunk(_Stored(chunk_id, metadata.get))
    unchecked: tuple[object, ...] = (retrieved.module, retrieved.image_path)
    return retrieved if all(isinstance(value, str) for value in unchecked) else None


def _prepared_chunk(row: Any) -> RetrievedChunk | None:
    """The RetrievedChunk of one prepared row, or None when the row is skipped (module docstring)."""
    if not isinstance(row, dict):
        return None
    raw_kind = row.get("source_kind")
    kind = SOURCE_KIND_TO_GLOSSARY.get(raw_kind) if isinstance(raw_kind, str) else None
    text = row.get("text")
    if kind is None or not isinstance(text, str):  # ingest hashes the text, so it refuses anything else
        return None
    if raw_kind not in ingest.SOURCE_KIND_TO_GLOSSARY:  # an image row: ingest's map lacks the kind, so flatten it
        row = {**row, "source_kind": "slides"}  # under a kind ingest knows; ``_stored_chunk`` restores "image"
    try:
        # What ingest stores for the row, without the change-detection hashes it adds: the index never reads them.
        metadata = ingest.prepared_metadata(row)
    except (AttributeError, KeyError, TypeError, ValueError):  # no id, or an id ingest refuses
        return None
    return _stored_chunk(row["id"], text, metadata, kind)


def _image_chunks(corpus_root: Path, descriptions: Descriptions | None) -> list[RetrievedChunk]:
    """The image Chunks ingest would index: each manifest slide image with a cached description (module docstring)."""
    if descriptions is None:
        return []  # nothing is cached, so no PNG is read or hashed
    cache_path, description_model = descriptions
    try:
        cache = DescriptionCache(cache_path, description_model)
        slides = discover_slide_images(corpus_root)
    except (AttributeError, KeyError, OSError, TypeError, ValueError) as err:
        logfire.warn("Slide image chunks skipped: {error}", error=f"{type(err).__name__}: {err}")
        return []
    found: list[RetrievedChunk] = []
    for image in slides:
        description = cache.get(image.sha256)
        if description is None:
            continue
        try:
            chunk = ingest.image_chunk(image, description)
        except (AttributeError, TypeError, ValueError):  # an id ingest refuses, or a description that is not text
            continue
        retrieved = _stored_chunk(chunk.id, chunk.text, dict(chunk.metadata), "image")
        if retrieved is not None:
            found.append(retrieved)
    return found


# ---------------------------------------------------------------------------------------------------
# Filters
# ---------------------------------------------------------------------------------------------------

Condition = tuple[str, frozenset[str]]  # a RetrievedChunk field and the values it may have


def _conditions(
    session_filters: Mapping[str, str | Sequence[str]] | None, doc_types: Sequence[str] | None
) -> list[Condition]:
    """The field conditions of one search. A condition with no allowed value matches nothing."""
    conditions: list[Condition] = []
    for name, value in (session_filters or {}).items():
        if value is None:
            continue
        if name == "module":
            conditions.append(("module", frozenset(module_names(value))))  # a canonical slug is its raw names
        elif name in _CHUNK_FIELDS:
            conditions.append((name, frozenset(_strings(value))))
        else:
            conditions.append(("id", frozenset()))  # names no field: matches nothing
    if doc_types is not None:
        conditions.append(("doc_type", frozenset(_strings(doc_types))))
    return conditions


def _strings(value: object) -> tuple[str, ...]:
    """A filter value as its strings: one string, or the strings of a sequence. Anything else has none."""
    if isinstance(value, str):
        return (value,)
    if isinstance(value, Iterable):
        return tuple(item for item in value if isinstance(item, str))
    return ()


def _keeper(conditions: Sequence[Condition]) -> Callable[[RetrievedChunk], bool]:
    def keep(chunk: RetrievedChunk) -> bool:
        for name, allowed in conditions:
            if getattr(chunk, name) not in allowed:
                return False
        return True

    return keep


def _attribute(value: object) -> str | list[str]:
    """A filter value as a span attribute."""
    return value if isinstance(value, str) else list(_strings(value))


__all__ = [
    "B",
    "BM25Index",
    "K1",
    "LocalCorpusRetriever",
    "SOURCE_KIND_TO_GLOSSARY",
    "STOPWORDS",
    "ScoredChunk",
    "TITLE_BOOST",
    "clear_index_cache",
    "load_index",
    "tokenize",
]
