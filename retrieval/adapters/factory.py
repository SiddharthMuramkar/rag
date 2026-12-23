"""Configuration-driven adapter construction — swap vector store, embedder, or reranker without code edits."""

import os
from dataclasses import dataclass
from pathlib import Path

from retrieval.adapters.local_embeddings import LocalHashEmbeddings, LocalSparseEmbeddings
from retrieval.adapters.memory_store import InMemoryVectorStore, LexicalHybridReranker
from retrieval.ports import EmbeddingPort, RerankerPort, SparseEmbeddingPort, VectorStorePort

DEFAULT_INDEX_PATH = Path("data/pipeline/05_index.jsonl")


def resolve_index_path() -> Path:
    """Return the local snapshot path, honouring DIVERSIFIED_INDEX_PATH."""
    return Path(os.getenv("DIVERSIFIED_INDEX_PATH", "").strip() or DEFAULT_INDEX_PATH)


@dataclass(frozen=True)
class RetrievalAdapters:
    """Bundled dense/sparse embedding, vector store, and reranker ports selected by configuration."""

    embeddings: EmbeddingPort
    store: VectorStorePort
    reranker: RerankerPort
    sparse_embeddings: SparseEmbeddingPort | None = None
    vector_store_kind: str = "memory"
    embeddings_kind: str = "local"
    sparse_embeddings_kind: str = "none"
    reranker_kind: str = "lexical"


def build_adapters(
    *,
    vector_store: str | None = None,
    embedding_provider: str | None = None,
    sparse_provider: str | None = None,
    reranker_provider: str | None = None,
    index_path: Path | None = None,
    ingest: bool = False,
) -> RetrievalAdapters:
    """Instantiate retrieval adapters from explicit args or environment variables.

    Opens no connection and reads no index: every adapter connects or loads on first use.
    `ingest` gives hosted adapters long timeouts and retries instead of failing fast.
    """
    offline = os.getenv("RAGBOT_OFFLINE", "").strip() == "1"
    store_choice = (vector_store or os.getenv("DIVERSIFIED_VECTOR_STORE") or "memory").strip().lower()
    embed_choice = (embedding_provider or os.getenv("DIVERSIFIED_EMBEDDINGS") or "local").strip().lower()
    rerank_choice = (reranker_provider or os.getenv("DIVERSIFIED_RERANKER") or "lexical").strip().lower()
    default_sparse = "pinecone" if embed_choice == "pinecone" else ("local" if embed_choice == "local" else "none")
    sparse_choice = (sparse_provider or os.getenv("DIVERSIFIED_SPARSE_EMBEDDINGS") or default_sparse).strip().lower()

    if offline:
        store_choice = "memory"
        embed_choice = "local"
        sparse_choice = "local"
        rerank_choice = "lexical"

    embeddings: EmbeddingPort
    if embed_choice == "local":
        embeddings = LocalHashEmbeddings()
    elif embed_choice == "openai":
        from retrieval.adapters.openai_embeddings import OpenAIEmbeddings

        embeddings = OpenAIEmbeddings()
    elif embed_choice == "pinecone":
        from retrieval.adapters.pinecone_store import PineconeEmbeddings

        embeddings = PineconeEmbeddings(ingest=ingest)
    else:
        raise ValueError(f"Unsupported embedding provider: {embed_choice!r}")

    sparse_embeddings: SparseEmbeddingPort | None
    if sparse_choice == "local":
        sparse_embeddings = LocalSparseEmbeddings()
    elif sparse_choice == "pinecone":
        from retrieval.adapters.pinecone_store import PineconeSparseEmbeddings

        sparse_embeddings = PineconeSparseEmbeddings(ingest=ingest)
    elif sparse_choice in {"none", "off", ""}:
        sparse_embeddings = None
        sparse_choice = "none"
    else:
        raise ValueError(f"Unsupported sparse embedding provider: {sparse_choice!r}")

    store: VectorStorePort
    if store_choice == "memory":
        store = InMemoryVectorStore.open_later(index_path or resolve_index_path())
    elif store_choice == "pinecone":
        from retrieval.adapters.pinecone_store import PineconeVectorStore

        store = PineconeVectorStore(ingest=ingest)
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
        sparse_embeddings=sparse_embeddings,
        vector_store_kind=store_choice,
        embeddings_kind=embed_choice,
        sparse_embeddings_kind=sparse_choice,
        reranker_kind=rerank_choice,
    )
