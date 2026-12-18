"""Configuration-driven adapter construction — swap vector store, embedder, or reranker without code edits."""

import os
from dataclasses import dataclass
from pathlib import Path

from retrieval.adapters.local_embeddings import LocalHashEmbeddings
from retrieval.adapters.memory_store import InMemoryVectorStore, LexicalHybridReranker
from retrieval.ports import EmbeddingPort, RerankerPort, VectorStorePort

DEFAULT_INDEX_PATH = Path("data/pipeline/05_index.jsonl")


@dataclass(frozen=True)
class RetrievalAdapters:
    """Bundled embedding, vector store, and reranker ports selected by configuration."""

    embeddings: EmbeddingPort
    store: VectorStorePort
    reranker: RerankerPort
    vector_store_kind: str = "memory"
    embeddings_kind: str = "local"
    reranker_kind: str = "lexical"


def build_adapters(
    *,
    vector_store: str | None = None,
    embedding_provider: str | None = None,
    reranker_provider: str | None = None,
    index_path: Path | None = None,
) -> RetrievalAdapters:
    """Instantiate retrieval adapters from explicit args or environment variables."""
    offline = os.getenv("RAGBOT_OFFLINE", "").strip() == "1"
    store_choice = (vector_store or os.getenv("DIVERSIFIED_VECTOR_STORE") or "memory").strip().lower()
    embed_choice = (embedding_provider or os.getenv("DIVERSIFIED_EMBEDDINGS") or "local").strip().lower()
    rerank_choice = (reranker_provider or os.getenv("DIVERSIFIED_RERANKER") or "lexical").strip().lower()

    if offline:
        store_choice = "memory"
        embed_choice = "local"
        rerank_choice = "lexical"

    embeddings: EmbeddingPort
    if embed_choice == "local":
        embeddings = LocalHashEmbeddings()
    elif embed_choice == "openai":
        from retrieval.adapters.openai_embeddings import OpenAIEmbeddings

        embeddings = OpenAIEmbeddings()
    elif embed_choice == "pinecone":
        from retrieval.adapters.pinecone_store import PineconeEmbeddings

        embeddings = PineconeEmbeddings()
    else:
        raise ValueError(f"Unsupported embedding provider: {embed_choice!r}")

    store: VectorStorePort
    if store_choice == "memory":
        resolved_index = index_path or Path(os.getenv("DIVERSIFIED_INDEX_PATH", str(DEFAULT_INDEX_PATH)))
        store = InMemoryVectorStore.load_from_file(resolved_index)
    elif store_choice == "pinecone":
        from retrieval.adapters.pinecone_store import PineconeVectorStore

        store = PineconeVectorStore()
    else:
        raise ValueError(f"Unsupported vector store: {store_choice!r}")

    reranker: RerankerPort
    if rerank_choice == "lexical":
        reranker = LexicalHybridReranker()
    elif rerank_choice == "pinecone":
        from retrieval.adapters.pinecone_store import PineconeReranker

        reranker = PineconeReranker()
    else:
        raise ValueError(f"Unsupported reranker provider: {rerank_choice!r}")

    return RetrievalAdapters(
        embeddings=embeddings,
        store=store,
        reranker=reranker,
        vector_store_kind=store_choice,
        embeddings_kind=embed_choice,
        reranker_kind=rerank_choice,
    )
