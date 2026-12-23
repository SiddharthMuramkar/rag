"""Decides which search and which model the app uses, and refuses unsafe production settings (no network, no SDKs)."""

from __future__ import annotations

import logging
import os
from pathlib import Path
from typing import TYPE_CHECKING

from agent.ai_libraries import load_ai_libraries
from agent.deferred_port import DeferredModelPort
from agent.ports import ModelPort, ModelRoutingConfig
from persistence.db import Database
from retrieval.adapters.factory import RetrievalAdapters, resolve_index_path
from retrieval.fallback import ResilientRetrievalService, build_local_retrieval
from retrieval.llm_rewrite import build_llm_rewriter
from retrieval.local import local_index_exists
from retrieval.service import RetrievalService

if TYPE_CHECKING:
    from agent.adapters.pydantic_ai_adapter import PydanticAIModelAdapter

_LOGGER = logging.getLogger(__name__)


def _deployed() -> bool:
    return os.getenv("VERCEL_ENV", "").strip() in {"production", "preview"}


def production_is_strict() -> bool:
    """Return True on production, unless offline stand-ins were explicitly allowed."""
    allowed = os.getenv("DIVERSIFIED_ALLOW_OFFLINE_DEFAULTS", "").strip() == "1"
    return os.getenv("VERCEL_ENV", "").strip() == "production" and not allowed


def choose_retrieval(adapters: RetrievalAdapters, db: Database, index_path: Path | None) -> RetrievalService:
    """Wire search. The hosted service is not contacted here: the first question finds out whether it answers."""
    in_memory = adapters.vector_store_kind == "memory"
    if production_is_strict() and (in_memory or adapters.embeddings_kind == "local"):
        raise RuntimeError(
            "Production refuses to boot with in-memory/local-hash retrieval defaults. "
            "Configure DIVERSIFIED_VECTOR_STORE and DIVERSIFIED_EMBEDDINGS."
        )
    snapshot = index_path or resolve_index_path()
    rewriter = build_llm_rewriter()
    if not in_memory:
        if not local_index_exists(snapshot):
            _LOGGER.error("LOCAL_INDEX_MISSING: nothing can answer when hosted search is down. Run build-index first.")
        return ResilientRetrievalService(
            adapters=adapters,
            local_factory=lambda: build_local_retrieval(snapshot, db),
            db=db,
            llm_rewriter=rewriter,
        )
    local = build_local_retrieval(snapshot, db, llm_rewriter=rewriter)
    if local is not None:
        return local
    if _deployed():
        raise RuntimeError("The deployed retrieval corpus is missing or empty.")
    return RetrievalService(
        embeddings=adapters.embeddings,
        sparse_embeddings=adapters.sparse_embeddings,
        store=adapters.store,
        reranker=adapters.reranker,
        db=db,
        llm_rewriter=rewriter,
    )


def choose_model_port(db: Database) -> ModelPort:
    """Wire the model adapter so that the AI libraries load with the first question."""
    if production_is_strict() and any(site.provider == "offline" for site in ModelRoutingConfig.from_env().all_sites()):
        raise RuntimeError(
            "Production refuses to boot with offline model defaults. "
            "Configure RAGBOT_PROVIDER=lithosai or explicit provider:model env vars and API keys."
        )

    def build() -> PydanticAIModelAdapter:
        load_ai_libraries()
        from agent.adapters.pydantic_ai_adapter import PydanticAIModelAdapter
        from api.telemetry import trace_model_calls

        trace_model_calls()
        return PydanticAIModelAdapter(db=db)

    return DeferredModelPort(build)
