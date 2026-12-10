"""Retrieval backends behind one ``Retriever`` protocol (``ragbot.retrieval.base``).

- ``LocalCorpusRetriever`` (``local``): zero-key BM25 over the committed ``prepared/`` corpus; offline mode.
- ``PineconeRetriever`` (``pinecone``): the live hybrid search and reranker of ``ragbot.answer``.

``build_retriever(settings)`` picks the one the run mode needs.
"""

from __future__ import annotations

from os import PathLike

from ragbot.config import REPO_ROOT, Settings
from ragbot.retrieval.base import RetrievalResult, Retriever, ScopedRetriever, check_depth, module_names, scoped
from ragbot.retrieval.local import LocalCorpusRetriever
from ragbot.retrieval.pinecone import PineconeRetriever


def build_retriever(settings: Settings, corpus_root: str | PathLike[str] = REPO_ROOT) -> Retriever:
    """The retriever for the run mode of ``settings``. Offline: ``LocalCorpusRetriever`` over ``corpus_root``,
    reading slide-image descriptions cached for ``settings.answer_model`` (the model ingest describes them with).
    Live: ``PineconeRetriever(settings)``; ``corpus_root`` is not read. Building either reads no file and makes
    no network call."""
    if settings.offline:
        return LocalCorpusRetriever(corpus_root, description_model=settings.answer_model)
    return PineconeRetriever(settings)


__all__ = [
    "LocalCorpusRetriever",
    "PineconeRetriever",
    "RetrievalResult",
    "Retriever",
    "ScopedRetriever",
    "build_retriever",
    "check_depth",
    "module_names",
    "scoped",
]
