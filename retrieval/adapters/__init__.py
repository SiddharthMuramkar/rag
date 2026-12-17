"""Retrieval protocol adapters (vector stores, embeddings, rerankers)."""

from retrieval.adapters.factory import DEFAULT_INDEX_PATH, RetrievalAdapters, build_adapters
from retrieval.adapters.local_embeddings import LocalHashEmbeddings, normalize_finance_text, tokenize_finance_text
from retrieval.adapters.memory_store import InMemoryVectorStore, LexicalHybridReranker

__all__ = [
    "DEFAULT_INDEX_PATH",
    "InMemoryVectorStore",
    "LexicalHybridReranker",
    "LocalHashEmbeddings",
    "RetrievalAdapters",
    "build_adapters",
    "normalize_finance_text",
    "tokenize_finance_text",
]
