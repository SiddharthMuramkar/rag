"""The retrieval seam: one result type and one protocol, so callers work with any backend.

The local BM25 retriever and the Pinecone hybrid pipeline both satisfy ``Retriever``.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Protocol

from ragbot.answer import RetrievedChunk


@dataclass(frozen=True)
class RetrievalResult:
    chunks: list[RetrievedChunk]
    dense_ids: tuple[str, ...] = ()
    sparse_ids: tuple[str, ...] = ()
    fused_ids: tuple[str, ...] = ()
    reranked_ids: tuple[str, ...] = ()
    backend: str = "local"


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
