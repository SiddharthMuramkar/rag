"""The live retriever: the Pinecone hybrid pipeline of ``ragbot.answer`` behind ``Retriever`` (SPEC 2.2).

``PineconeRetriever.search`` is the retrieval half of the live ``ask``, built from the same pieces, so the two
cannot drift:
  1. ``answer.hybrid_search``: dense and sparse searches of the namespace with one metadata filter
     (``answer.metadata_filter``), fused by Reciprocal Rank Fusion (k=60) to the best ``candidates``.
  2. ``answer.select_for_generation``: the hosted bge-reranker-v2-m3 orders those and keeps the best ``top_n``.
  3. ``slide_linker.attach_slide_images`` (v2 SPEC 4.2): each slide chunk without an ``image_path`` gets the served
     path of its first slide PNG on disk under ``corpus_root``. ``assets/`` is an optional mount: without it the
     chunks are returned as Pinecone stored them. Ids, text and order never change, so this cannot drift from ``ask``
     either.
Errors map exactly as in ``ask`` (``answer._pinecone_errors`` and ``answer._rerank_errors``): IndexNotReadyError
for a missing index or an empty namespace, RerankError for the reranker, ProviderUnavailableError when Pinecone
is unreachable, AskError for the rest. A filter that matches nothing in a non-empty namespace is an empty result
(``ask`` refuses there).

The client is built per search, as ``ask`` builds it, through ``ragbot.answer.Pinecone`` looked up at call time:
a test that fakes Pinecone for ``ask`` fakes it here too.

Filters: ``session_filters`` render as in ``ask`` (a string is ``$eq``, a sequence ``$in``, several combine with
``$and``); a None value sets no condition. A module filter is read as every Retriever reads it
(``base.module_names``): Pinecone stores raw module names only, so a canonical MODULE_MAP slug, alone or in a
sequence, becomes ``$in`` over its raw names; one raw name stays ``$eq``, exactly what ``ask`` sends. ``doc_types``
adds an allowlist on the stored ``doc_type`` metadata (``$in``), combined with the session filters by ``$and``; an
empty allowlist allows nothing and makes no call.

Result: ``dense_ids`` and ``sparse_ids`` as Pinecone ranked them, ``fused_ids`` the fused candidates,
``reranked_ids`` the ids of ``chunks`` (the reranker's top ``top_n``), backend "pinecone". Spans: the pipeline's
``retrieval`` span (with backend="pinecone") and ``rerank`` span, as under ``ask``.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from os import PathLike
from typing import Any

import logfire

from ragbot import answer
from ragbot.config import (
    DEFAULT_CANDIDATES,
    DEFAULT_TOP_N,
    ENV_FILE,
    PINECONE_KEY,
    REPO_ROOT,
    MissingKeyError,
    Settings,
)
from ragbot.retrieval.base import RetrievalResult, check_depth, module_names
from ragbot.retrieval.slide_linker import attach_slide_images, slide_image_index

BACKEND = "pinecone"


class PineconeRetriever:
    """Hybrid search and reranking in the Pinecone index of ``settings`` (module docstring). Building one makes
    no network call; each search needs PINECONE_API_KEY."""

    def __init__(self, settings: Settings, *, corpus_root: str | PathLike[str] = REPO_ROOT) -> None:
        """``corpus_root``: where the returned slide chunks' PNGs are looked up (``assets/`` under it)."""
        self.settings = settings
        self.corpus_root = corpus_root

    def search(
        self,
        query: str,
        *,
        session_filters: Mapping[str, str | Sequence[str]] | None = None,
        doc_types: Sequence[str] | None = None,
        candidates: int = DEFAULT_CANDIDATES,
        top_n: int = DEFAULT_TOP_N,
    ) -> RetrievalResult:
        """The reranker's ``top_n`` best of the ``candidates`` fused matches for ``query``. Raises ValueError for
        a depth no Retriever serves (``base.check_depth``: the reranker takes at most MAX_RERANK_DOCUMENTS),
        MissingKeyError without PINECONE_API_KEY, and the AskErrors of ``ask``."""
        check_depth(candidates, top_n)
        settings = self.settings
        if not settings.pinecone_api_key:
            raise MissingKeyError(f"Missing {PINECONE_KEY}. Set it in {ENV_FILE} or the environment, then re-run.")
        allowed = _allowlist(doc_types)
        if allowed == ():
            return RetrievalResult(chunks=[], backend=BACKEND)
        with answer._pinecone_errors(settings):
            client = answer.Pinecone(api_key=settings.pinecone_api_key)
            index = client.index(name=settings.index_name)
            found = answer.hybrid_search(
                index,
                namespace=settings.namespace,
                question=query,
                metadata_filter=search_filter(session_filters, allowed),
                fetch_k=candidates,
                backend=BACKEND,
            )
            # As in ask: an empty namespace is reported as empty; a filter that matches nothing is an empty result.
            if not found.chunks and not answer._namespace_has_chunks(index, settings.namespace):
                raise answer.IndexNotReadyError(
                    answer.EMPTY_INDEX_MESSAGE.format(index=settings.index_name, namespace=settings.namespace)
                )
        if not found.chunks:
            return RetrievalResult(chunks=[], dense_ids=found.dense_ids, sparse_ids=found.sparse_ids, backend=BACKEND)
        with logfire.span("rerank", input_ids=list(found.fused_ids), top_n=top_n) as span:
            chunks = answer.select_for_generation(client, query, found.chunks, top_n)
            span.set_attribute("reranked_ids", [chunk.id for chunk in chunks])
        chunks = list(
            attach_slide_images(chunks, slide_image_index(self.corpus_root, description_model=settings.answer_model))
        )
        return RetrievalResult(
            chunks=chunks,
            dense_ids=found.dense_ids,
            sparse_ids=found.sparse_ids,
            fused_ids=found.fused_ids,
            reranked_ids=tuple(chunk.id for chunk in chunks),
            backend=BACKEND,
        )


def search_filter(
    session_filters: Mapping[str, str | Sequence[str]] | None, doc_types: Sequence[str] | None = None
) -> dict[str, Any] | None:
    """The Pinecone metadata filter of one search: ``session_filters`` as ``ask`` renders them
    (``answer.metadata_filter``; None values dropped, a module filter in stored module names), and the
    ``doc_types`` allowlist on ``doc_type``, combined with ``$and``. None when there is no condition."""
    clauses: list[dict[str, Any]] = []
    rendered = answer.metadata_filter(
        {
            name: _stored_modules(value) if name == "module" else value
            for name, value in (session_filters or {}).items()
            if value is not None
        }
    )
    if rendered is not None:
        clauses += rendered["$and"] if "$and" in rendered else [rendered]
    allowed = _allowlist(doc_types)
    if allowed is not None:
        clauses.append({"doc_type": {"$in": list(allowed)}})
    if not clauses:
        return None
    return clauses[0] if len(clauses) == 1 else {"$and": clauses}


def _stored_modules(value: str | Sequence[str]) -> str | Sequence[str]:
    """A module filter in the raw module names Pinecone stores (``base.module_names``): one raw name stays itself
    (``$eq``, as ``ask`` sends it); a slug or a sequence becomes the names it stands for (``$in``)."""
    names = module_names(value)
    return value if isinstance(value, str) and names == (value,) else names


def _allowlist(doc_types: Sequence[str] | None) -> tuple[str, ...] | None:
    """``doc_types`` as a tuple (one string is one doc type); None when there is no allowlist."""
    if doc_types is None:
        return None
    return (doc_types,) if isinstance(doc_types, str) else tuple(doc_types)


__all__ = ["BACKEND", "PineconeRetriever", "search_filter"]
