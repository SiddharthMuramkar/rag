"""Retrieval backends behind one ``Retriever`` protocol (``ragbot.retrieval.base``).

- ``LocalCorpusRetriever`` (``local``): zero-key BM25 over the committed ``prepared/`` corpus; offline mode.
- ``PineconeRetriever`` (``pinecone``): the live hybrid search and reranker of ``ragbot.answer``.

``build_retriever(settings)`` picks the one the run mode needs.
"""

from __future__ import annotations

from os import PathLike

from ragbot.config import LITHOSAI_MODEL, REPO_ROOT, VERCEL_DEFAULT_MODEL, Settings, resolve_provider
from ragbot.retrieval.base import (
    RetrievalResult,
    Retriever,
    ScopedRetriever,
    check_depth,
    chunk_session_key,
    module_names,
    scoped,
    session_base,
)
from ragbot.retrieval.local import LocalCorpusRetriever
from ragbot.retrieval.pinecone import PineconeRetriever


def _description_model(settings: Settings) -> str:
    """Vision model key for cached slide descriptions: falls back to ``LITHOSAI_MODEL`` when running on
    Vercel AI Gateway or using ``VERCEL_DEFAULT_MODEL`` so ingest's description cache stays hit."""
    if resolve_provider(settings) == "vercel" or settings.answer_model == VERCEL_DEFAULT_MODEL:
        return LITHOSAI_MODEL
    return settings.answer_model


def build_retriever(settings: Settings, corpus_root: str | PathLike[str] = REPO_ROOT) -> Retriever:
    """The retriever for the run mode of ``settings``. Offline: ``LocalCorpusRetriever`` over ``corpus_root``,
    reading slide-image descriptions cached for ``settings.answer_model`` (falling back to ``LITHOSAI_MODEL``
    for Vercel models). Live: ``PineconeRetriever(settings, corpus_root=corpus_root)``. Building either reads
    no file and makes no network call."""
    if settings.offline:
        return LocalCorpusRetriever(corpus_root, description_model=_description_model(settings))
    return PineconeRetriever(settings, corpus_root=corpus_root)


__all__ = [
    "LocalCorpusRetriever",
    "PineconeRetriever",
    "RetrievalResult",
    "Retriever",
    "ScopedRetriever",
    "build_retriever",
    "check_depth",
    "chunk_session_key",
    "module_names",
    "scoped",
    "session_base",
]
