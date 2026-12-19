"""TDD tests for Retrieval v2: hybrid Pinecone codec/store, two-tier rewriter, cascade, and Tier 1 invariants."""

from __future__ import annotations

import ast
from pathlib import Path
from typing import Any

import pytest

from core.domain import Chunk, Hit
from retrieval.adapters.factory import build_adapters
from retrieval.adapters.local_embeddings import LocalHashEmbeddings, LocalSparseEmbeddings
from retrieval.adapters.memory_store import InMemoryVectorStore
from retrieval.adapters.pinecone_codec import (
    build_pinecone_filter,
    build_upsert_vector,
    chunk_to_metadata,
    format_rerank_document,
    hybrid_score_norm,
    metadata_to_chunk,
    parse_sparse_embedding,
)
from retrieval.adapters.pinecone_store import (
    PineconeReranker,
    PineconeSparseEmbeddings,
    PineconeVectorStore,
    _chunk_to_metadata,
    _metadata_to_chunk,
)
from retrieval.adapters.pinecone_store import (
    build_pinecone_filter as store_build_pinecone_filter,
)
from retrieval.pipeline.embed import embed_chunks
from retrieval.ports import SparseVector, VectorRecord

REPO_ROOT = Path(__file__).resolve().parents[1]


def _sample_chunk(
    chunk_id: str = "chunk.t1_sheet_ko",
    *,
    source_kind: str = "sheet",
    session_ids: list[str] | None = None,
    concept_ids: list[str] | None = None,
    difficulty: int = 1,
    text: str = "Coca-Cola FY2019 net operating revenues $37,266M and operating income $10,086M.",
    locator: str = "real_statements.json · KO!income_statement",
) -> Chunk:
    sids = (
        session_ids
        if session_ids is not None
        else [
            "session.1_02_income_statements",
            "session.1_02a_income_statements_illustrations",
        ]
    )
    cids = concept_ids or ["concept.income_statement", "concept.operating_income_ebit"]
    tfe = f"Concepts: Income Statement, Operating Income (EBIT)\nTitle: Coca-Cola Income Statement\nLocator: {locator}\n\n{text}"
    return Chunk(
        chunk_id=chunk_id,
        source_id="src.t1_sheet_real_statements",
        source_kind=source_kind,  # type: ignore[arg-type]
        track_id="track.1_accounting",
        module_id="module.1_01_statements",
        session_id=sids[0] if sids else None,
        session_ids=sids,
        concept_ids=cids,
        locator=locator,
        prerequisites=[],
        difficulty=difficulty,
        pedagogical_rung="exhibit" if source_kind == "sheet" else "mechanics",
        text=text,
        text_for_embedding=tfe,
    )


def test_pinecone_codec_has_zero_pinecone_imports_and_store_keeps_reexports() -> None:
    """pinecone_codec.py must stay 100% free of pinecone SDK imports while pinecone_store re-exports shims."""
    codec_path = REPO_ROOT / "retrieval" / "adapters" / "pinecone_codec.py"
    tree = ast.parse(codec_path.read_text(encoding="utf-8"))
    imported = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            imported.extend(a.name for a in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module:
            imported.append(node.module)
    assert not any(m == "pinecone" or m.startswith("pinecone.") for m in imported)
    assert store_build_pinecone_filter is build_pinecone_filter
    assert _chunk_to_metadata is chunk_to_metadata
    assert _metadata_to_chunk is metadata_to_chunk


def test_pinecone_codec_filters_hybrid_scaling_and_rerank_formatting() -> None:
    """Codec builds session_ids/exclude_source_kinds/preview_only filters, hybrid vectors, and rich rerank text."""
    # preview_only=True permits empty filter (returns None)
    assert build_pinecone_filter(preview_only=True) is None
    with pytest.raises(ValueError, match="at least one concept"):
        build_pinecone_filter(preview_only=False)

    # exclude_source_kinds adds $ne for single exclusion and $nin for multiple
    f_excl = build_pinecone_filter(
        session_ids=["session.1_02_income_statements"],
        max_difficulty=1,
        exclude_source_kinds=["lab_guide"],
    )
    assert f_excl == {
        "$and": [
            {"session_ids": {"$in": ["session.1_02_income_statements"]}},
            {"difficulty": {"$lte": 1}},
            {"source_kind": {"$ne": "lab_guide"}},
        ]
    }
    f_excl_multi = build_pinecone_filter(
        tracks=["track.1_accounting"],
        exclude_source_kinds=["lab_guide", "post"],
    )
    assert f_excl_multi == {
        "$and": [
            {"track_id": {"$in": ["track.1_accounting"]}},
            {"source_kind": {"$nin": ["lab_guide", "post"]}},
        ]
    }

    # SparseVector validation + hybrid_score_norm
    with pytest.raises(ValueError, match="length"):
        SparseVector(indices=[1, 2], values=[0.5])

    svec = SparseVector(indices=[10, 42], values=[2.0, 4.0])
    hdense, hsparse = hybrid_score_norm([0.8, 0.6], svec, alpha=0.75)
    assert hdense == [pytest.approx(0.6), pytest.approx(0.45)]
    assert hsparse == {"indices": [10, 42], "values": [pytest.approx(0.5), pytest.approx(1.0)]}
    assert hybrid_score_norm([0.8, 0.6], None, alpha=0.75) == ([0.8, 0.6], None)

    # Sparse embedding row parser handles Pinecone 10.x dict and object shapes
    parsed = parse_sparse_embedding({"sparse_indices": [7, 99], "sparse_values": [1.25, 0.75]})
    assert parsed == SparseVector(indices=[7, 99], values=[1.25, 0.75])

    # Upsert vector includes sparse_values when present and omits when absent
    chunk = _sample_chunk()
    rec_hybrid = VectorRecord(chunk=chunk, vector=[0.5, 0.5], sparse_vector=svec)
    up_hybrid = build_upsert_vector(rec_hybrid)
    assert up_hybrid["sparse_values"] == {"indices": [10, 42], "values": [2.0, 4.0]}
    assert metadata_to_chunk(up_hybrid["metadata"]) == chunk

    rec_dense = VectorRecord(chunk=chunk, vector=[0.5, 0.5])
    assert "sparse_values" not in build_upsert_vector(rec_dense)

    # Context-enriched rerank document preserves Concepts / Title / Locator + text
    doc_text = format_rerank_document(chunk)
    assert "Concepts:" in doc_text and "Locator:" in doc_text and "Coca-Cola" in doc_text


def test_pinecone_hybrid_store_reranker_and_sparse_embeddings_with_fakes() -> None:
    """Pinecone adapters send dense+sparse payloads, rich rerank text, and sparse-english-v0 inference calls."""
    chunk = _sample_chunk()
    svec = SparseVector(indices=[3, 8], values=[1.0, 2.0])
    captured: dict[str, Any] = {}

    class FakeIndex:
        def upsert(self, *, vectors: list[dict[str, Any]], namespace: str) -> None:
            captured["upsert"] = vectors

        def query(self, **kwargs: Any) -> dict[str, Any]:
            captured["query"] = kwargs
            return {"matches": [{"score": 0.91, "metadata": captured["upsert"][0]["metadata"]}]}

        def describe_index_stats(self) -> dict[str, Any]:
            return {"namespaces": {"ns": {"vector_count": len(captured.get("upsert", []))}}}

        def delete(self, *, delete_all: bool, namespace: str) -> None:
            pass

    store = PineconeVectorStore(index_name="diversified-v2", namespace="ns", index=FakeIndex())
    assert store.upsert([VectorRecord(chunk=chunk, vector=[1.0, 0.0], sparse_vector=svec)]) == 1
    assert captured["upsert"][0]["sparse_values"] == {"indices": [3, 8], "values": [1.0, 2.0]}

    hits = store.query(
        [1.0, 0.0],
        sparse_vector=svec,
        session_ids=["session.1_02a_income_statements_illustrations"],
        exclude_source_kinds=["lab_guide"],
        alpha=0.75,
        top_k=5,
    )
    assert len(hits) == 1 and hits[0].chunk.chunk_id == chunk.chunk_id
    assert captured["query"]["vector"] == [pytest.approx(0.75), pytest.approx(0.0)]
    assert captured["query"]["sparse_vector"] == {
        "indices": [3, 8],
        "values": [pytest.approx(0.25), pytest.approx(0.5)],
    }
    assert captured["query"]["filter"]["$and"][1] == {"source_kind": {"$ne": "lab_guide"}}

    # preview_only query omits filter when none specified
    store.query([1.0, 0.0], preview_only=True, top_k=3)
    assert "filter" not in captured["query"]

    class FakePCClient:
        class inference:
            @staticmethod
            def rerank(**kwargs: Any) -> dict[str, Any]:
                captured["rerank"] = kwargs
                return {"data": [{"index": 0, "score": 0.87}]}

            @staticmethod
            def embed(*, model: str, inputs: list[str], parameters: dict[str, Any]) -> dict[str, Any]:
                captured.setdefault("sparse_calls", []).append((model, len(inputs), dict(parameters)))
                return {
                    "data": [
                        {"sparse_indices": [1, i + 2], "sparse_values": [0.9, 0.4], "vector_type": "sparse"}
                        for i in range(len(inputs))
                    ]
                }

    reranker = PineconeReranker(client=FakePCClient())
    ranked = reranker.rerank("Coca-Cola operating income", [Hit(chunk=chunk, score=0.5, stage="recall")], top_k=3)
    assert len(ranked) == 1 and ranked[0].score == 0.87
    rerank_doc = captured["rerank"]["documents"][0]["text"]
    assert "Concepts:" in rerank_doc and "Locator:" in rerank_doc and "Coca-Cola" in rerank_doc

    sparse_emb = PineconeSparseEmbeddings(batch_size=2, client=FakePCClient())
    assert sparse_emb.model_id == "pinecone:pinecone-sparse-english-v0"
    assert sparse_emb.embed_sparse_texts([]) == []
    vecs = sparse_emb.embed_sparse_texts(["doc a", "doc b", "doc c"])
    assert len(vecs) == 3
    assert captured["sparse_calls"][0] == (
        "pinecone-sparse-english-v0",
        2,
        {"input_type": "passage", "truncate": "END"},
    )
    q_svec = sparse_emb.embed_sparse_query("operating income")
    assert q_svec.indices == [1, 2]
    assert captured["sparse_calls"][-1][2]["input_type"] == "query"


def test_offline_hybrid_memory_store_embed_and_factory(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    """Offline mode supports LocalSparseEmbeddings, hybrid InMemoryVectorStore, exclude_source_kinds, preview_only."""
    c_sheet = _sample_chunk("chunk.t1_sheet_ko", source_kind="sheet")
    c_lab = _sample_chunk(
        "chunk.lg_webcast_01",
        source_kind="lab_guide",
        text="Coca-Cola webcast practical lab guide for valuation spreadsheet setup.",
    )
    dense = LocalHashEmbeddings()
    sparse = LocalSparseEmbeddings()
    records, report = embed_chunks([c_sheet, c_lab], dense, tmp_path / "embed", sparse_embeddings=sparse)
    assert report.out_count == 2
    assert all(rec.sparse_vector is not None and len(rec.sparse_vector.indices) > 0 for rec in records)

    store = InMemoryVectorStore(records)
    q_dense = dense.embed_query("Coca-Cola operating income")
    q_sparse = sparse.embed_sparse_query("Coca-Cola operating income")

    # Routine query excludes lab_guide via exclude_source_kinds and hits multi-session sheet
    hits = store.query(
        q_dense,
        sparse_vector=q_sparse,
        session_ids=["session.1_02a_income_statements_illustrations"],
        exclude_source_kinds=["lab_guide"],
        top_k=5,
    )
    assert [h.chunk.chunk_id for h in hits] == ["chunk.t1_sheet_ko"]

    # preview_only allows unfiltered search across all chunks
    preview_hits = store.query(q_dense, sparse_vector=q_sparse, preview_only=True, top_k=5)
    assert len(preview_hits) == 2

    # Factory wires LocalSparseEmbeddings in offline mode
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    adapters = build_adapters(index_path=tmp_path / "missing.jsonl")
    assert adapters.sparse_embeddings is not None
    assert adapters.sparse_embeddings_kind == "local"


def test_query_rewrite_has_zero_regex_expansion_table() -> None:
    """retrieval/query_rewrite.py must replace ad-hoc _EXPANSION_RULES regexes with data-driven lexicon."""
    qr_path = REPO_ROOT / "retrieval" / "query_rewrite.py"
    source = qr_path.read_text(encoding="utf-8")
    assert "_EXPANSION_RULES" not in source
    tree = ast.parse(source)
    re_compiles = [
        node
        for node in ast.walk(tree)
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and node.func.attr == "compile"
    ]
    assert len(re_compiles) <= 2


def test_plain_english_lexicon_rewriter_expands_beginner_queries_fast_and_ignores_negatives() -> None:
    """Deterministic lexicon rewriter expands beginner phrasing in <2ms and never pollutes out-of-corpus queries."""
    import time

    from retrieval.query_rewrite import rewrite_learner_query

    # Warm up cached lexicon load
    r1 = rewrite_learner_query("a customer hasn't paid me yet, does that still count as a sale?")
    assert "accrual" in r1.rewritten_query.lower()
    assert "accounting" in r1.rewritten_query.lower()
    assert r1.rewrite_tier == "lexicon"
    assert not r1.used_llm

    r2 = rewrite_learner_query("why did my bank balance go down even though I made a profit?")
    assert "cash" in r2.rewritten_query.lower() and "accrual" in r2.rewritten_query.lower()
    assert r2.rewrite_tier == "lexicon"

    r3 = rewrite_learner_query("what a business owns minus what it owes on one specific day")
    assert any(tok in r3.rewritten_query.lower() for tok in ("balance", "equity", "assets"))

    r4 = rewrite_learner_query("spreading the upfront cost of a machine across the years you use it")
    assert "depreciation" in r4.rewritten_query.lower()

    r5 = rewrite_learner_query("why is a dollar today worth more than money next year")
    assert any(tok in r5.rewritten_query.lower() for tok in ("present", "discount", "time"))

    # Out-of-corpus negatives must NOT get spurious finance terms even when active concepts are supplied
    for neg in (
        "How much ibuprofen should I take for a headache?",
        "How do I deploy a Kubernetes pod on AWS?",
        "What is the best recipe for sourdough bread?",
    ):
        res = rewrite_learner_query(neg, concepts=["concept.income_statement"])
        assert res.rewritten_query == neg
        assert res.expansions == []
        assert res.rewrite_tier == "none"

    # Latency budget: < 2 ms per query after lexicon load
    t0 = time.perf_counter()
    for _ in range(25):
        rewrite_learner_query("a customer hasn't paid me yet, does that still count as a sale?")
    avg_ms = ((time.perf_counter() - t0) * 1000.0) / 25.0
    assert avg_ms < 2.0, f"Lexicon rewrite too slow: {avg_ms:.3f} ms"


def test_lithos_llm_rewriter_uses_stdlib_only_enforces_timeout_and_rejects_out_of_corpus(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """retrieval/llm_rewrite.py stays provider-SDK-free, honors offline/timeout, and filters OUT_OF_CORPUS."""
    import json

    from retrieval.llm_rewrite import DEFAULT_REWRITE_MODEL, LithosQueryRewriter, build_llm_rewriter

    llm_path = REPO_ROOT / "retrieval" / "llm_rewrite.py"
    tree = ast.parse(llm_path.read_text(encoding="utf-8"))
    imported: list[str] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            imported.extend(a.name for a in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module:
            imported.append(node.module)
    forbidden = {"openai", "anthropic", "pydantic_ai", "httpx"}
    assert not any(m.split(".")[0] in forbidden for m in imported)

    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    monkeypatch.setenv("LITHOSAI_API_KEY", "test-key")
    assert build_llm_rewriter() is None

    monkeypatch.setenv("RAGBOT_OFFLINE", "0")
    monkeypatch.delenv("LITHOSAI_API_KEY", raising=False)
    assert build_llm_rewriter() is None

    captured: dict[str, Any] = {}

    class _FakeResp:
        def __init__(self, content: str) -> None:
            self._body = json.dumps({"choices": [{"message": {"content": content}}]}).encode("utf-8")

        def read(self) -> bytes:
            return self._body

        def __enter__(self) -> _FakeResp:
            return self

        def __exit__(self, *args: Any) -> None:
            return None

    def _opener_ok(req: Any, timeout: float) -> _FakeResp:
        captured["url"] = req.full_url
        captured["timeout"] = timeout
        captured["payload"] = json.loads(req.data.decode("utf-8"))
        return _FakeResp("operating margin ebitda reinvestment capex")

    rewriter = LithosQueryRewriter(api_key="k-test", opener=_opener_ok, timeout_s=0.55)
    assert rewriter("weird startup burn question") == "operating margin ebitda reinvestment capex"
    assert captured["payload"]["model"] == DEFAULT_REWRITE_MODEL
    assert captured["payload"]["reasoning_effort"] == "none"
    assert captured["payload"]["temperature"] == 0
    assert captured["timeout"] <= 0.6

    rewriter_ooc = LithosQueryRewriter(api_key="k-test", opener=lambda req, timeout: _FakeResp("OUT_OF_CORPUS"))
    assert rewriter_ooc("How much ibuprofen should I take?") is None

    def _opener_timeout(req: Any, timeout: float) -> _FakeResp:
        raise TimeoutError("simulated 600ms timeout")

    rewriter_slow = LithosQueryRewriter(api_key="k-test", opener=_opener_timeout)
    assert rewriter_slow("why do bond prices drop") is None


def test_service_excludes_lab_guide_by_default_and_allows_explicit_or_preview() -> None:
    """Routine queries exclude lab_guide by default; explicit source_kinds=['lab_guide'] or preview_only allows it."""
    from core.domain import Query
    from retrieval.adapters.memory_store import LexicalHybridReranker
    from retrieval.service import RetrievalService

    c_sheet = _sample_chunk("chunk.t1_sheet_ko", source_kind="sheet", difficulty=1)
    c_lab = _sample_chunk(
        "chunk.lg_webcast_01",
        source_kind="lab_guide",
        difficulty=1,
        text="Coca-Cola FY2019 net operating revenues $37,266M operating income webcast practical lab guide.",
    )
    dense, sparse = LocalHashEmbeddings(), LocalSparseEmbeddings()
    store = InMemoryVectorStore(
        [
            VectorRecord(
                chunk=c,
                vector=dense.embed_query(c.text_for_embedding),
                sparse_vector=sparse.embed_sparse_query(c.text_for_embedding),
            )
            for c in (c_sheet, c_lab)
        ]
    )
    svc = RetrievalService(
        embeddings=dense,
        sparse_embeddings=sparse,
        store=store,
        reranker=LexicalHybridReranker(),
    )

    routine = svc.search_with_trace(
        Query(
            text="Coca-Cola operating income revenues",
            session_ids=["session.1_02a_income_statements_illustrations"],
            max_difficulty=1,
            k=5,
        )
    )
    assert routine.hybrid_used is True
    assert [h.chunk.chunk_id for h in routine.hits] == ["chunk.t1_sheet_ko"]
    assert all(h.chunk.source_kind != "lab_guide" for h in routine.hits)

    explicit = svc.search_with_trace(
        Query(
            text="Coca-Cola webcast lab guide",
            session_ids=["session.1_02a_income_statements_illustrations"],
            source_kinds=["lab_guide"],
            k=5,
        )
    )
    assert [h.chunk.chunk_id for h in explicit.hits] == ["chunk.lg_webcast_01"]

    preview = svc.search_with_trace(Query(text="Coca-Cola webcast lab guide", preview_only=True, k=5))
    assert preview.cascade_tier == "tangent_preview"
    assert "chunk.lg_webcast_01" in [h.chunk.chunk_id for h in preview.hits]


def test_confidence_tiered_cascade_widens_below_floor_and_fires_llm_conditionally() -> None:
    """Cascade stays in Lesson on confident hits (0 LLM calls), widens to allowed Classes below floor, and respects max_difficulty."""
    from core.domain import Query
    from retrieval.adapters.memory_store import LexicalHybridReranker
    from retrieval.service import RetrievalService

    c_lesson_strong = _sample_chunk(
        "chunk.lesson_income",
        source_kind="lecture",
        session_ids=["session.1_02_income_statements"],
        concept_ids=["concept.income_statement"],
        difficulty=1,
        text="Income statement measures revenues earned minus operating expenses to compute operating profit.",
    )
    c_class_strong = _sample_chunk(
        "chunk.class_cashflow_d1",
        source_kind="lecture",
        session_ids=["session.1_04_cashflow_statements"],
        concept_ids=["concept.cash_flow_statement"],
        difficulty=1,
        text="Cash flow statement reconciles bank balance changes through operating cash flow and working capital.",
    )
    c_class_too_hard = _sample_chunk(
        "chunk.class_cashflow_d3",
        source_kind="post",
        session_ids=["session.1_04_cashflow_statements"],
        concept_ids=["concept.cash_flow_statement"],
        difficulty=3,
        text="Cash flow statement reconciles bank balance changes through operating cash flow and working capital advanced.",
    )
    c_future_class = Chunk(
        chunk_id="chunk.t5_terminal",
        source_id="src.t5_lec_09",
        source_kind="lecture",
        track_id="track.5_valuation",
        module_id="module.5_03_terminal",
        session_id="session.5_09_terminal_value",
        session_ids=["session.5_09_terminal_value"],
        concept_ids=["concept.terminal_value_gordon"],
        locator="Valuation Session 9",
        prerequisites=[],
        difficulty=3,
        pedagogical_rung="mechanics",
        text="Terminal value in stable growth uses Gordon growth perpetuity where growth cannot exceed the risk free rate.",
        text_for_embedding="Concepts: Terminal Value\nTitle: Terminal Value\nLocator: Valuation Session 9\n\nTerminal value in stable growth uses Gordon growth perpetuity where growth cannot exceed the risk free rate.",
    )

    dense, sparse = LocalHashEmbeddings(), LocalSparseEmbeddings()
    store = InMemoryVectorStore(
        [
            VectorRecord(
                chunk=c,
                vector=dense.embed_query(c.text_for_embedding),
                sparse_vector=sparse.embed_sparse_query(c.text_for_embedding),
            )
            for c in (c_lesson_strong, c_class_strong, c_class_too_hard, c_future_class)
        ]
    )
    llm_calls: list[str] = []

    def _counting_llm(q: str) -> str:
        llm_calls.append(q)
        return "operating cash flow statement working capital terminal value gordon growth"

    svc = RetrievalService(
        embeddings=dense,
        sparse_embeddings=sparse,
        store=store,
        reranker=LexicalHybridReranker(),
        llm_rewriter=_counting_llm,
        cascade_widen_floor=0.45,
    )

    # 1. Confident active-lesson hit stays in Tier 1 with ZERO LLM rewrite calls
    t_lesson = svc.search_with_trace(
        Query(
            text="income statement revenues minus operating expenses operating profit",
            session_ids=["session.1_02_income_statements"],
            max_difficulty=1,
            k=3,
        ),
        widen_tracks=["track.1_accounting"],
    )
    assert t_lesson.cascade_tier == "lesson"
    assert t_lesson.llm_rewrite_used is False
    assert llm_calls == []
    assert t_lesson.hits[0].chunk.chunk_id == "chunk.lesson_income"

    # 2a. Below-floor miss in active Lesson widens deterministically to allowed Class 1 (0 LLM calls when confident)
    t_widen = svc.search_with_trace(
        Query(
            text="reconciles bank balance operating cash flow working capital",
            session_ids=["session.1_02_income_statements"],
            max_difficulty=1,
            k=5,
        ),
        widen_tracks=["track.1_accounting"],
    )
    assert t_widen.cascade_tier == "class_widen"
    assert t_widen.llm_rewrite_used is False
    assert len(llm_calls) == 0
    hit_ids = [h.chunk.chunk_id for h in t_widen.hits]
    assert "chunk.class_cashflow_d1" in hit_ids
    assert "chunk.class_cashflow_d3" not in hit_ids
    assert "chunk.t5_terminal" not in hit_ids

    # 2b. Colloquial below-floor miss that still misses after deterministic class_widen fires LLM rewriter once
    t_widen_llm = svc.search_with_trace(
        Query(
            text="why did my checking account shrink after buying inventory",
            session_ids=["session.1_02_income_statements"],
            max_difficulty=1,
            k=5,
        ),
        widen_tracks=["track.1_accounting"],
    )
    assert t_widen_llm.cascade_tier == "class_widen"
    assert t_widen_llm.llm_rewrite_used is True
    assert len(llm_calls) == 1
    llm_hit_ids = [h.chunk.chunk_id for h in t_widen_llm.hits]
    assert "chunk.class_cashflow_d1" in llm_hit_ids
    assert "chunk.class_cashflow_d3" not in llm_hit_ids
    assert "chunk.t5_terminal" not in llm_hit_ids

    # 3. Explicit preview_only=True allows bounded cross-Class widening into Class 5
    t_preview = svc.search_with_trace(
        Query(
            text="how do you estimate terminal value after year ten with gordon growth",
            session_ids=["session.1_02_income_statements"],
            preview_only=True,
            k=3,
        ),
    )
    assert t_preview.cascade_tier == "tangent_preview"
    assert "chunk.t5_terminal" in [h.chunk.chunk_id for h in t_preview.hits]


def test_agent_history_strict_max_difficulty_and_prefetch_cascade() -> None:
    """build_tutor_deps and prepare_planned_turn_deps strictly enforce max_difficulty = concept.difficulty."""
    from datetime import UTC, datetime

    from agent.history import build_tutor_deps, prepare_planned_turn_deps
    from agent.ladder_planner import initial_step_beat_id
    from agent.prefetch import resolve_allowed_tracks
    from agent.tools import tool_retrieve_source
    from agent.turn_planner import plan_start_turn
    from core.loader import load_curriculum
    from persistence.db import Database
    from persistence.mastery_repo import MasteryRepository
    from persistence.migrator import apply_migrations
    from persistence.seed import seed_baseline_rows
    from retrieval.adapters.memory_store import LexicalHybridReranker
    from retrieval.service import RetrievalService

    catalog = load_curriculum()
    session = catalog.get_session("session.1_02_income_statements")
    lesson = catalog.get_lesson(session.session_id)
    concept = catalog.concept_graph.get("concept.income_statement")
    assert concept.difficulty == 1

    db = Database(":memory:")
    try:
        apply_migrations(db)
        seed_baseline_rows(db, catalog.tracks, catalog.concept_graph, catalog=catalog)
        from core.domain import LessonProgress

        mastery_repo = MasteryRepository(db)
        now = datetime(2026, 4, 1, 12, 0, tzinfo=UTC)
        progress = LessonProgress(
            user_id="offline-learner",
            session_id=session.session_id,
            current_beat_id=initial_step_beat_id(lesson),
            completed_beat_ids=[],
            updated_at=now,
        )
        plan = plan_start_turn(lesson=lesson, progress=progress)
        dense, sparse = LocalHashEmbeddings(), LocalSparseEmbeddings()
        c_ok = _sample_chunk("chunk.t1_is_d1", source_kind="lecture", difficulty=1)
        c_hard = _sample_chunk("chunk.t1_is_d2", source_kind="lecture", difficulty=2)
        c_lab = _sample_chunk("chunk.lg_is", source_kind="lab_guide", difficulty=1)
        store = InMemoryVectorStore(
            [
                VectorRecord(
                    chunk=c,
                    vector=dense.embed_query(c.text_for_embedding),
                    sparse_vector=sparse.embed_sparse_query(c.text_for_embedding),
                )
                for c in (c_ok, c_hard, c_lab)
            ]
        )
        svc = RetrievalService(
            embeddings=dense,
            sparse_embeddings=sparse,
            store=store,
            reranker=LexicalHybridReranker(),
        )
        deps, _, _ = prepare_planned_turn_deps(
            db,
            catalog=catalog,
            retrieval=svc,
            mastery_repo=mastery_repo,
            now=now,
            user_id="offline-learner",
            session=session,
            action="start",
            plan=plan,
        )
        assert deps.max_difficulty == 1
        assert deps.prefetched is not None
        assert all(h.difficulty <= 1 for h in deps.prefetched.retrieve_result.hits)
        assert all(h.source_ref.source_kind != "lab_guide" for h in deps.prefetched.retrieve_result.hits)

        deps_direct = build_tutor_deps(
            user_id="offline-learner",
            session=session,
            plan=plan,
            action="start",
            graph=catalog.concept_graph,
            mastery={},
            mastery_store=mastery_repo,
            retrieval=svc,
            declared_callbacks=[],
            resurfaced_callbacks=[],
            recent_events=[],
            prior_turns=[],
        )
        assert deps_direct.max_difficulty == 1
        assert resolve_allowed_tracks(catalog, session, set()) == ["track.1_accounting"]

        preview_res = tool_retrieve_source(svc, text="Coca-Cola webcast lab", preview_only=True, k=3)
        assert preview_res.found is True
    finally:
        db.close()


def test_dev_retrieval_api_exposes_hybrid_cascade_and_rewrite_diagnostics() -> None:
    """/api/dev/retrieval/meta and /search expose hybrid sparse info, lab_guide, session_ids, preview_only, and cascade trace."""
    from fastapi.testclient import TestClient

    from api.app import create_app
    from retrieval.adapters.memory_store import LexicalHybridReranker
    from retrieval.service import RetrievalService

    dense, sparse = LocalHashEmbeddings(), LocalSparseEmbeddings()
    c1 = _sample_chunk(
        "chunk.t1_is_dev",
        source_kind="lecture",
        session_ids=["session.1_02_income_statements"],
        concept_ids=["concept.income_statement"],
        difficulty=1,
        text="Income statement measures revenues earned minus expenses incurred over a period.",
    )
    c_cf = _sample_chunk(
        "chunk.t1_cf_dev",
        source_kind="sheet",
        session_ids=["session.1_04_cashflow_statements"],
        concept_ids=["concept.cash_flow_statement"],
        difficulty=1,
        text="Cash flow statement reconciles bank balance changes and working capital.",
    )
    c_lab = _sample_chunk(
        "chunk.t1_lab_dev",
        source_kind="lab_guide",
        session_ids=["session.1_02_income_statements"],
        concept_ids=["concept.income_statement"],
        difficulty=1,
        text="Lab guide walkthrough for Apple annual filing income statement audit.",
    )
    store = InMemoryVectorStore(
        [
            VectorRecord(
                chunk=c,
                vector=dense.embed_query(c.text_for_embedding),
                sparse_vector=sparse.embed_sparse_query(c.text_for_embedding),
            )
            for c in (c1, c_cf, c_lab)
        ]
    )
    svc = RetrievalService(
        embeddings=dense,
        sparse_embeddings=sparse,
        store=store,
        reranker=LexicalHybridReranker(),
    )
    app = create_app(":memory:", retrieval_service=svc)
    with TestClient(app) as client:
        r_meta = client.get("/api/dev/retrieval/meta")
        assert r_meta.status_code == 200
        meta = r_meta.json()
        assert "lab_guide" in meta["source_kinds"]
        assert meta["sparse_embeddings"] == "local-sparse-v1"
        assert meta["hybrid_enabled"] is True
        assert meta["cascade_widen_floor"] > 0
        assert len(meta["sessions"]) >= 20

        # Unscoped non-preview query rejected with HTTP 422
        r_bad = client.post("/api/dev/retrieval/search", json={"text": "unscoped query"})
        assert r_bad.status_code == 422

        # Session-scoped search with widen_tracks cascades when active lesson lacks cash flow
        r_cascade = client.post(
            "/api/dev/retrieval/search",
            json={
                "text": "cash flow statement bank balance working capital",
                "session_ids": ["session.1_02_income_statements"],
                "widen_tracks": ["track.1_accounting"],
                "max_difficulty": 1,
                "k": 3,
            },
        )
        assert r_cascade.status_code == 200
        body = r_cascade.json()
        assert body["hybrid_used"] is True
        assert body["cascade_tier"] == "class_widen"
        assert body["llm_rewrite_used"] is False
        assert body["top_rerank_score"] is not None
        assert any(h["chunk"]["chunk_id"] == "chunk.t1_cf_dev" for h in body["hits"])
        assert all(h["chunk"]["source_kind"] != "lab_guide" for h in body["hits"])

        # Preview-only unscoped search returns tangent_preview and can inspect lab_guide
        r_prev = client.post(
            "/api/dev/retrieval/search",
            json={
                "text": "Apple annual filing income statement audit lab guide",
                "preview_only": True,
                "k": 3,
            },
        )
        assert r_prev.status_code == 200
        prev_body = r_prev.json()
        assert prev_body["cascade_tier"] == "tangent_preview"
        assert any(h["chunk"]["chunk_id"] == "chunk.t1_lab_dev" for h in prev_body["hits"])


def test_beginner_unseen_sha256_lock_and_golden_set_retired() -> None:
    """Locked 42-case holdout matches SHA-256, covers 18 Class 1 + 4x6 Classes 2-7 + 6 categories, and golden_set.json is retired."""
    from retrieval.eval import (
        DEFAULT_UNSEEN_PATH,
        DEFAULT_UNSEEN_SHA256_PATH,
        load_eval_cases,
        verify_unseen_sha256,
    )

    assert not (REPO_ROOT / "eval" / "golden_set.json").exists()
    ok, expected, actual = verify_unseen_sha256(REPO_ROOT / DEFAULT_UNSEEN_PATH, REPO_ROOT / DEFAULT_UNSEEN_SHA256_PATH)
    assert ok, f"SHA-256 mismatch: expected {expected}, got {actual}"

    cases = load_eval_cases(REPO_ROOT / DEFAULT_UNSEEN_PATH)
    assert len(cases) == 42
    assert sum(1 for c in cases if c.is_class_1) == 18
    categories = {c.category for c in cases}
    assert {
        "everyday_phrasing",
        "misconception_probe",
        "exhibit_lookup",
        "cross_lesson_widen",
        "tangent_preview",
        "negative_and_guardrail",
    }.issubset(categories)
    assert sum(1 for c in cases if c.out_of_corpus) >= 3
    assert sum(1 for c in cases if c.expect_exhibit) >= 9


def test_query_rewrite_zero_case_specific_regex_lists() -> None:
    """retrieval/query_rewrite.py uses data-driven lexicon only (no _EXPANSION_RULES; single tokenizer regex)."""
    src = (REPO_ROOT / "retrieval" / "query_rewrite.py").read_text(encoding="utf-8")
    assert "_EXPANSION_RULES" not in src
    tree = ast.parse(src)
    re_compiles = [
        node
        for node in ast.walk(tree)
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and node.func.attr == "compile"
    ]
    assert len(re_compiles) == 1


def test_eval_calibration_floor_sweep_and_gate_checks() -> None:
    """Floor sweep and Tier 1/Tier 2 gate checks operate cleanly on captured traces without extra API calls."""
    from retrieval.adapters.memory_store import LexicalHybridReranker
    from retrieval.eval import EvalCase, run_retrieval_eval_with_traces
    from retrieval.eval_calibration import (
        build_calibration_summary,
        check_eval_gates,
        recommend_floors,
        sweep_relevance_floors,
    )
    from retrieval.service import RetrievalService

    c_ok = _sample_chunk(
        "chunk.t1_cal_ok",
        source_kind="lecture",
        session_ids=["session.1_02_income_statements"],
        concept_ids=["concept.income_statement"],
        difficulty=1,
        text="Income statement measures revenue minus expenses over a fiscal year.",
    )
    dense, sparse = LocalHashEmbeddings(), LocalSparseEmbeddings()
    store = InMemoryVectorStore(
        [
            VectorRecord(
                chunk=c_ok,
                vector=dense.embed_query(c_ok.text_for_embedding),
                sparse_vector=sparse.embed_sparse_query(c_ok.text_for_embedding),
            )
        ]
    )
    svc = RetrievalService(embeddings=dense, sparse_embeddings=sparse, store=store, reranker=LexicalHybridReranker())
    import json
    import tempfile

    raw_cases = [
        EvalCase(
            case_id="cal_pos",
            tier="beginner_unseen",
            category="everyday_phrasing",
            is_class_1=True,
            query="income statement revenue expenses fiscal year",
            session_ids=["session.1_02_income_statements"],
            max_difficulty=1,
            expected_chunk_ids=["chunk.t1_cal_ok"],
        ).model_dump(),
        EvalCase(
            case_id="cal_neg",
            tier="beginner_unseen",
            category="negative_and_guardrail",
            is_class_1=True,
            out_of_corpus=True,
            query="recommended adult ibuprofen headache dosage",
            session_ids=["session.1_02_income_statements"],
            max_difficulty=1,
            expected_chunk_ids=[],
        ).model_dump(),
    ]
    with tempfile.TemporaryDirectory() as tmp:
        p = Path(tmp) / "cal.json"
        p.write_text(json.dumps(raw_cases), encoding="utf-8")
        report, cases, traces = run_retrieval_eval_with_traces(svc, eval_path=p)
    assert report.negative_rejection_rate == 1.0
    assert report.beginner_unseen_recall_at_k == 1.0
    sweep = sweep_relevance_floors(cases, traces, start=0.05, stop=0.25, step=0.05)
    assert len(sweep) == 5
    rec_rel, rec_widen = recommend_floors(sweep, cases, traces)
    assert 0.05 <= rec_rel <= 0.25
    assert rec_widen >= rec_rel
    assert check_eval_gates(report, live=False) == []
    summary = build_calibration_summary(
        svc,
        report,
        live=False,
        sweep=sweep,
        recommended_relevance_floor=rec_rel,
        recommended_cascade_widen_floor=rec_widen,
        gate_failures=[],
    )
    assert summary.gates_passed is True
    assert summary.sparse_embeddings == sparse.model_id


def test_retrieval_call_record_persists_and_round_trips_preview_only() -> None:
    """#106-G2: RetrievalCallRecord.preview_only is populated from Query and round-trips through SQL persistence."""
    from types import SimpleNamespace

    from core.domain import Query
    from eval.v2_tutor_benchmark.db_snapshots import snapshot_new_retrieval_calls
    from persistence.db import Database
    from persistence.migrator import apply_migrations
    from retrieval.adapters.memory_store import LexicalHybridReranker
    from retrieval.service import RetrievalService

    c_ok = _sample_chunk(
        "chunk.t1_preview_ok",
        source_kind="lecture",
        difficulty=1,
        text="Operating cash flow reconciles net income with cash collected from customers.",
    )
    dense, sparse = LocalHashEmbeddings(), LocalSparseEmbeddings()
    store = InMemoryVectorStore(
        [
            VectorRecord(
                chunk=c_ok,
                vector=dense.embed_query(c_ok.text_for_embedding),
                sparse_vector=sparse.embed_sparse_query(c_ok.text_for_embedding),
            )
        ]
    )
    db = Database(":memory:")
    try:
        apply_migrations(db)
        svc = RetrievalService(
            embeddings=dense,
            sparse_embeddings=sparse,
            store=store,
            reranker=LexicalHybridReranker(),
            db=db,
        )

        tangent_trace = svc.search_with_trace(Query(text="how does DCF terminal value work", preview_only=True, k=3))
        scoped_trace = svc.search_with_trace(
            Query(
                text="operating cash flow",
                concepts=["concept.income_statement"],
                preview_only=False,
                k=3,
            )
        )
        assert tangent_trace.call_record.preview_only is True
        assert scoped_trace.call_record.preview_only is False

        persisted = {r.call_id: r for r in svc.recent_calls(limit=10)}
        assert persisted[tangent_trace.call_record.call_id].preview_only is True
        assert persisted[scoped_trace.call_record.call_id].preview_only is False

        # Verify benchmark snapshot helper observes persisted preview_only=True cleanly.
        fake_app = SimpleNamespace(state=SimpleNamespace(retrieval=svc))
        snaps = snapshot_new_retrieval_calls(fake_app, seen_ids=set(), persona_id="p_tangent", session_id=None)
        by_id = {s.call_id: s for s in snaps}
        assert by_id[tangent_trace.call_record.call_id].preview_only is True
        assert by_id[scoped_trace.call_record.call_id].preview_only is False
    finally:
        db.close()
