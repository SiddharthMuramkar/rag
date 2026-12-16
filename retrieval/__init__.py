"""Concept-filtered RAG retrieval package: ports, adapters, 5-stage pipeline, service, and eval harness."""

from retrieval.eval import EvalCase, EvalCaseResult, EvalReport, run_retrieval_eval
from retrieval.ports import EmbeddingPort, RerankerPort, RetrievalPort, ScoredRecord, VectorRecord, VectorStorePort
from retrieval.service import DEFAULT_RELEVANCE_FLOOR, RetrievalService, SearchTrace

__all__ = [
    "DEFAULT_RELEVANCE_FLOOR",
    "EmbeddingPort",
    "EvalCase",
    "EvalCaseResult",
    "EvalReport",
    "RerankerPort",
    "RetrievalPort",
    "RetrievalService",
    "ScoredRecord",
    "SearchTrace",
    "VectorRecord",
    "VectorStorePort",
    "run_retrieval_eval",
]
