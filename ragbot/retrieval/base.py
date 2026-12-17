"""The retrieval seam: one result type and one protocol, so callers work with any backend.

The local BM25 retriever and the Pinecone hybrid pipeline both satisfy ``Retriever``, both read a
``session_filters["module"]`` value the same way (``module_names``), and both serve the same depths
(``check_depth``): the same search selects the same modules, and is accepted or refused alike, whichever backend
serves it.
"""

from __future__ import annotations

import re
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from typing import Protocol

from ragbot.answer import RetrievedChunk
from ragbot.config import MAX_RERANK_DOCUMENTS
from ragbot.filters import COURSE_CORPUS_MODULES, MODULE_MAP

_SESSION_BASE = re.compile(r"^0*(\d+)")
_SESSION_RAW = re.compile(r"^\s*0*(\d+)([A-Za-z])?\s*$")
_SESSION_TEXT = re.compile(
    r"\b(?:(?:chapter\s*/\s*)?session|chapter)\s*#?\s*0*(\d+)([A-Za-z])?(?![A-Za-z0-9])",
    re.IGNORECASE,
)
_SESSION_FILE = re.compile(
    r"(?:^|[/_\-])(?:session|ch(?:apter)?)[-_\s]*0*(\d+)([A-Za-z])?(?:test|soln)?(?![A-Za-z0-9])",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class RetrievalResult:
    chunks: list[RetrievedChunk]
    dense_ids: tuple[str, ...] = ()
    sparse_ids: tuple[str, ...] = ()
    fused_ids: tuple[str, ...] = ()
    reranked_ids: tuple[str, ...] = ()
    backend: str = "local"
    scores: tuple[float, ...] = ()


class Retriever(Protocol):
    def search(
        self,
        query: str,
        *,
        session_filters: Mapping[str, str | Sequence[str]] | None = None,
        doc_types: Sequence[str] | None = None,
        candidates: int = 50,
        top_n: int = 8,
    ) -> RetrievalResult: ...


def module_names(value: object) -> tuple[str, ...]:
    """The stored (raw) module names a ``session_filters["module"]`` value stands for (SPEC 2.2): a canonical
    MODULE_MAP slug stands for its raw names, a unified course slug (COURSE_CORPUS_MODULES, v2 SPEC 4.1) for the raw
    names of its modules, any other string for itself, and a sequence for the names of each of its strings, so a slug
    may sit among raw names. In order, without repeats. A value that is neither a string nor a sequence of strings
    stands for no module."""
    items: Iterable[object] = (value,) if isinstance(value, str) else value if isinstance(value, Iterable) else ()
    return tuple(dict.fromkeys(raw for item in items if isinstance(item, str) for raw in _raw_names(item)))


def _raw_names(name: str) -> tuple[str, ...]:
    if name in MODULE_MAP:
        return MODULE_MAP[name]
    return COURSE_CORPUS_MODULES.get(name, (name,))


def check_depth(candidates: int, top_n: int) -> None:
    """Raise ValueError unless every Retriever serves this search depth: ``candidates`` and ``top_n`` positive,
    ``top_n`` at most ``candidates``, and ``candidates`` at most MAX_RERANK_DOCUMENTS, what the live reranker takes
    in one request (Settings holds RAGBOT_CANDIDATES and RAGBOT_TOP_N to the same rule). The local retriever could
    serve more, but refuses as the live one does, so a depth that offline tests accept is one a live search
    serves."""
    if candidates < 1 or top_n < 1:
        raise ValueError(f"candidates and top_n must be positive, got candidates={candidates}, top_n={top_n}")
    if top_n > candidates:
        raise ValueError(f"top_n ({top_n}) cannot exceed candidates ({candidates})")
    if candidates > MAX_RERANK_DOCUMENTS:
        raise ValueError(
            f"candidates ({candidates}) cannot exceed {MAX_RERANK_DOCUMENTS}, the reranker's per-request document limit"
        )


@dataclass(frozen=True)
class ScopedRetriever:
    """A retriever held to one turn's session filters: every search keeps each of them, over any filter the
    caller passes for the same key. The tutor's lookup tool searches through one, so a chat filtered to one
    course or source kind never draws supplementary excerpts from another."""

    retriever: Retriever
    scope: Mapping[str, str | Sequence[str]]

    def search(
        self,
        query: str,
        *,
        session_filters: Mapping[str, str | Sequence[str]] | None = None,
        doc_types: Sequence[str] | None = None,
        candidates: int = 50,
        top_n: int = 8,
    ) -> RetrievalResult:
        filters = {**(session_filters or {}), **self.scope}
        return self.retriever.search(
            query, session_filters=filters or None, doc_types=doc_types, candidates=candidates, top_n=top_n
        )


def scoped(retriever: Retriever, session_filters: Mapping[str, str | Sequence[str]] | None) -> Retriever:
    """``retriever`` held to ``session_filters`` (``ScopedRetriever``); ``retriever`` itself when there are none."""
    return ScopedRetriever(retriever, dict(session_filters)) if session_filters else retriever


def session_base(key: str) -> str:
    """The leading session number of a canonical session key (``"2A"`` -> ``"2"``, ``"12"`` -> ``"12"``)."""
    cleaned = key.strip()
    match = _SESSION_BASE.match(cleaned)
    return str(int(match.group(1))) if match else cleaned


def chunk_session_key(chunk: RetrievedChunk) -> str | None:
    """Canonical session key of ``chunk`` (e.g. ``"1"``, ``"2A"``, ``"6B"``), or None when unknown.

    Checked in order: ``chunk.session`` -> ``chunk.title`` -> ``chunk.heading`` -> ``chunk.file`` (falling back to
    ``chunk.source`` when ``chunk.file`` is unset, e.g. slide-image chunks).
    """
    if chunk.session:
        raw = chunk.session.strip()
        if match := _SESSION_RAW.fullmatch(raw):
            return _format_session_key(match.group(1), match.group(2))
        if match := _SESSION_TEXT.search(raw):
            return _format_session_key(match.group(1), match.group(2))
    for text in (chunk.title, chunk.heading):
        if text and (match := _SESSION_TEXT.search(text)):
            return _format_session_key(match.group(1), match.group(2))
    for path in (chunk.file, chunk.source if not chunk.file else ""):
        if path and (match := _SESSION_FILE.search(path)):
            return _format_session_key(match.group(1), match.group(2))
    return None


def _format_session_key(digits: str, suffix: str | None) -> str:
    number = str(int(digits))
    # Post-class test/solution metadata sometimes stores lowercase "2t"/"2s" without a real session letter.
    if suffix and suffix not in ("s", "t"):
        return f"{number}{suffix.upper()}"
    return number


__all__ = [
    "RetrievalResult",
    "Retriever",
    "ScopedRetriever",
    "check_depth",
    "chunk_session_key",
    "module_names",
    "scoped",
    "session_base",
]
