"""Retrieval backends behind one ``Retriever`` protocol (``ragbot.retrieval.base``)."""

from ragbot.retrieval.base import RetrievalResult, Retriever, ScopedRetriever, scoped

__all__ = ["RetrievalResult", "Retriever", "ScopedRetriever", "scoped"]
