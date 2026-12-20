"""Comprehensive Phase 1 tests: 5-stage pipeline, adapters, concept filtering, eval harness, and /api/dev/retrieval."""

import json
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.testclient import TestClient

from api.app import create_app
from core.domain import Chunk, Hit, Query
from core.loader import load_concept_graph
from persistence.db import Database
from persistence.migrator import apply_migrations
from retrieval.adapters.factory import build_adapters
from retrieval.adapters.local_embeddings import (
    LocalHashEmbeddings,
    LocalSparseEmbeddings,
    normalize_finance_text,
)
from retrieval.adapters.memory_store import InMemoryVectorStore, LexicalHybridReranker
from retrieval.adapters.openai_embeddings import OpenAIEmbeddings
from retrieval.adapters.pinecone_store import (
    PineconeEmbeddings,
    PineconeReranker,
    PineconeVectorStore,
    build_pinecone_filter,
)
from retrieval.cli import main as cli_main
from retrieval.eval import run_retrieval_eval
from retrieval.pipeline.acquire import acquire_corpus
from retrieval.pipeline.embed import embed_chunks
from retrieval.pipeline.enrich import enrich_segments
from retrieval.pipeline.index import index_records
from retrieval.pipeline.models import PipelineDropError, RawSegment
from retrieval.pipeline.runner import run_pipeline
from retrieval.pipeline.segment import segment_documents
from retrieval.pipeline.sources import SourceSpec
from retrieval.ports import ScoredRecord, VectorRecord
from retrieval.query_rewrite import rewrite_learner_query
from retrieval.service import RetrievalService

REPO_ROOT = Path(__file__).resolve().parents[1]


def _make_chunk(
    chunk_id: str,
    *,
    concept_ids: list[str],
    track_id: str = "track.3_foundations",
    source_kind: str = "slide",
    difficulty: int = 2,
    text: str = "Risk-free rate is the return where actual return equals expected return with zero default risk.",
) -> Chunk:
    return Chunk(
        chunk_id=chunk_id,
        source_id="src.cf_session5_slides",
        source_kind=source_kind,  # type: ignore[arg-type]
        track_id=track_id,
        module_id="module.foundations_rates",
        session_id="session.risk_free_rates",
        concept_ids=concept_ids,
        locator="Corporate Finance Session 5 · Slide 4",
        prerequisites=[],
        difficulty=difficulty,
        text=text,
        text_for_embedding=text,
    )


def test_local_embeddings_normalize_damodaran_finance_spellings() -> None:
    """Damodaran compound spellings like 'riskfree' normalize identically to 'risk free'."""
    norm = normalize_finance_text("Riskfree Rate & T-Bond Yield (ERP)")
    assert "risk free" in norm
    assert "treasury bond" in norm
    emb = LocalHashEmbeddings(dimension=128)
    v1 = emb.embed_query("riskfree rate")
    v2 = emb.embed_query("risk-free rate")
    assert len(v1) == 128
    assert v1 == v2
    assert emb.embed_texts([]) == []


def test_pipeline_stages_individually_and_fail_on_silent_drop(tmp_path: Path) -> None:
    """Each of the 5 pipeline stages runs standalone, writes artifacts, and rejects empty drops (§7.2)."""
    slides_dir = tmp_path / "slides"
    slides_dir.mkdir()
    (slides_dir / "session5.md").write_text(
        "<!-- page 1 -->\n# Riskfree Rate\nCover\n\n"
        "<!-- page 2 -->\n## Riskfree Rate Requirements\n"
        "For an investment to be riskfree, there must be no default risk and no reinvestment risk. "
        "The actual return equals the expected return across the time horizon.\n",
        encoding="utf-8",
    )
    spec = SourceSpec(
        rel_dir="slides",
        pattern="*.md",
        source_kind="slide",
        track_id="track.3_foundations",
        module_id="module.foundations_rates",
        course_label="Foundations of Finance",
        prefix="t3.slide",
    )

    docs, r1 = acquire_corpus(tmp_path, out_dir=tmp_path / "out", specs=[spec])
    assert r1.in_count == 1 and r1.out_count == 1 and len(docs) == 1
    assert (tmp_path / "out" / "01_acquired.jsonl").is_file()

    segments, r2 = segment_documents(docs, out_dir=tmp_path / "out")
    assert r2.in_count == 1 and r2.out_count == len(segments) >= 1
    assert (tmp_path / "out" / "02_segmented.jsonl").is_file()

    graph = load_concept_graph(REPO_ROOT / "content")
    tags_path = tmp_path / "concept_tags.json"
    chunks, r3 = enrich_segments(
        segments,
        graph=graph,
        out_dir=tmp_path / "out",
        concept_tags_path=tags_path,
    )
    assert r3.out_count == len(chunks) >= 1
    assert "concept.risk_free_rate" in chunks[0].concept_ids
    assert tags_path.is_file()

    emb = LocalHashEmbeddings()
    records, r4 = embed_chunks(chunks, embeddings=emb, out_dir=tmp_path / "out")
    assert r4.out_count == len(records) == len(chunks)

    store = InMemoryVectorStore()
    snap = tmp_path / "out" / "05_index.jsonl"
    r5 = index_records(records, store=store, out_dir=tmp_path / "out", snapshot_path=snap)
    assert r5.out_count == len(records)
    assert store.count() == len(records)
    assert InMemoryVectorStore.load_from_file(snap).count() == len(records)

    with pytest.raises(PipelineDropError):
        acquire_corpus(tmp_path, out_dir=tmp_path / "empty", specs=[])
    with pytest.raises(PipelineDropError):
        segment_documents([], out_dir=tmp_path / "empty")
    with pytest.raises(PipelineDropError):
        enrich_segments(
            [
                RawSegment(
                    chunk_id="chunk.orphan_01",
                    source_id="src.unknown",
                    source_kind="post",
                    track_id="track.3_foundations",
                    module_id="module.foundations_rates",
                    locator="Orphan post",
                    title="Blank",
                    text="Completely unrelated text about gardening and weather forecasts.",
                )
            ],
            graph=graph,
            out_dir=tmp_path / "empty",
            concept_tags_path=tmp_path / "empty_tags.json",
        )
    with pytest.raises(PipelineDropError):
        embed_chunks([], embeddings=emb, out_dir=tmp_path / "empty")
    with pytest.raises(PipelineDropError):
        index_records([], store=store, out_dir=tmp_path / "empty")


def test_acquire_skips_empty_files_and_segments_yaml_transcripts(tmp_path: Path) -> None:
    """Acquire explicitly accounts for empty files while extracting YAML metadata and timestamped lecture locators."""
    lec_dir = tmp_path / "lectures"
    lec_dir.mkdir()
    (lec_dir / "01_riskfree.md").write_text(
        "---\ntitle: The Riskfree Rate\nvideo_id: abc123xyz\nduration: 20m 0s\n---\n"
        "## Transcript (plain)\n"
        + ("For an investment to be risk free there can be no default risk or reinvestment risk. " * 25)
        + "\n\n"
        + ("The equity risk premium measures the extra return investors demand over a risk free rate. " * 25),
        encoding="utf-8",
    )
    (lec_dir / "02_empty.md").write_text("---\ntitle: Blank\n---\nToo short.", encoding="utf-8")

    spec = SourceSpec(
        rel_dir="lectures",
        pattern="*.md",
        source_kind="lecture",
        track_id="track.3_foundations",
        module_id="module.foundations_rates",
        course_label="Foundations Lecture",
        prefix="t3.lec",
    )
    docs, report = acquire_corpus(tmp_path, out_dir=tmp_path / "out", specs=[spec])
    assert report.in_count == 2 and report.out_count == 1 and report.skipped_count == 1
    assert report.skipped[0].reason == "empty_transcript"
    assert docs[0].video_id == "abc123xyz" and docs[0].duration_seconds == 1200

    segs, seg_report = segment_documents(docs, out_dir=tmp_path / "out")
    assert seg_report.out_count == len(segs) >= 2
    assert "youtu.be/abc123xyz?t=" in segs[0].locator
    assert "~00:00-" in segs[0].locator


def test_pipeline_idempotency_and_manual_concept_tag_overrides(tmp_path: Path) -> None:
    """Running the pipeline twice produces identical IDs/counts and preserves human overrides in concept_tags.json."""
    out_dir = tmp_path / "pipeline"
    tags_path = tmp_path / "concept_tags.json"
    snap_path = tmp_path / "05_index.jsonl"
    emb = LocalHashEmbeddings()

    store1 = InMemoryVectorStore()
    res1 = run_pipeline(
        repo_root=REPO_ROOT,
        out_dir=out_dir,
        concept_tags_path=tags_path,
        snapshot_path=snap_path,
        embeddings=emb,
        store=store1,
    )
    first_tags = tags_path.read_text(encoding="utf-8")

    store2 = InMemoryVectorStore()
    res2 = run_pipeline(
        repo_root=REPO_ROOT,
        out_dir=out_dir,
        concept_tags_path=tags_path,
        snapshot_path=snap_path,
        embeddings=emb,
        store=store2,
    )
    assert res1.total_chunks == res2.total_chunks > 500
    assert res1.unique_concepts_covered == res2.unique_concepts_covered == 76
    assert tags_path.read_text(encoding="utf-8") == first_tags

    # Add a human review override to concept_tags.json and prove re-running preserves & applies it.
    tags_payload = json.loads(first_tags)
    sample_chunk = tags_payload["concept_to_chunks"]["concept.risk_free_rate"][0]
    tags_payload["manual_add"] = {"concept.wacc": [sample_chunk]}
    tags_payload["manual_remove"] = {"concept.risk_free_rate": [sample_chunk]}
    tags_path.write_text(json.dumps(tags_payload, indent=2), encoding="utf-8")

    store3 = InMemoryVectorStore()
    run_pipeline(
        repo_root=REPO_ROOT,
        out_dir=out_dir,
        concept_tags_path=tags_path,
        snapshot_path=snap_path,
        embeddings=emb,
        store=store3,
    )
    updated_tags = json.loads(tags_path.read_text(encoding="utf-8"))
    assert sample_chunk in updated_tags["concept_to_chunks"]["concept.wacc"]
    assert sample_chunk not in updated_tags["concept_to_chunks"]["concept.risk_free_rate"]
    assert updated_tags["manual_add"] == {"concept.wacc": [sample_chunk]}
    assert updated_tags["manual_remove"] == {"concept.risk_free_rate": [sample_chunk]}


def test_retrieval_enforces_hard_concept_difficulty_and_logs_to_sql(tmp_path: Path) -> None:
    """RetrievalService enforces concept filter, max_difficulty ceiling, relevance floor, and SQL logging (§7.3-7.5)."""
    emb = LocalHashEmbeddings()
    c_beginner = _make_chunk(
        "chunk.rf_basic",
        concept_ids=["concept.risk_free_rate"],
        difficulty=2,
        text="A risk-free rate means actual return equals expected return with zero default risk.",
    )
    c_advanced = _make_chunk(
        "chunk.rf_advanced",
        concept_ids=["concept.risk_free_rate"],
        difficulty=4,
        text="A risk-free rate in sovereign crisis markets requires stripping CDS default spreads.",
    )
    c_wrong_concept = _make_chunk(
        "chunk.other_concept",
        concept_ids=["concept.balance_sheet"],
        track_id="track.1_accounting",
        difficulty=1,
        text="A risk-free rate exact lexical decoy placed in an accounting chunk.",
    )

    store = InMemoryVectorStore()
    store.upsert(
        [VectorRecord(chunk=c, vector=emb.embed_query(c.text)) for c in (c_beginner, c_advanced, c_wrong_concept)]
    )

    db = Database(f"sqlite:///{tmp_path / 'retrieval.db'}")
    apply_migrations(db)
    service = RetrievalService(
        embeddings=emb,
        store=store,
        reranker=LexicalHybridReranker(),
        db=db,
        relevance_floor=0.10,
    )

    # Hard concept filter + max_difficulty=2 must exclude both c_wrong_concept and c_advanced.
    trace = service.search_with_trace(
        Query(
            text="what is a risk-free rate",
            concepts=["concept.risk_free_rate"],
            max_difficulty=2,
            k=5,
        )
    )
    assert [h.chunk.chunk_id for h in trace.hits] == ["chunk.rf_basic"]
    assert all(h.stage == "rerank" for h in trace.hits)
    assert trace.candidate_count == 1

    # Unreasonably high relevance floor must filter out weak hits and record filtered_below_floor.
    strict_trace = service.search_with_trace(
        Query(text="what is a risk-free rate", concepts=["concept.risk_free_rate"], k=5),
        min_score=0.9999,
    )
    assert strict_trace.hits == []
    assert strict_trace.filtered_below_floor >= 1

    # SQL retrieval_calls table must contain both persisted traces.
    logged = service.recent_calls(limit=10)
    assert len(logged) == 2
    assert {row.call_id for row in logged} == {trace.call_record.call_id, strict_trace.call_record.call_id}

    # Defense-in-depth: even if a broken store ignores filters, RetrievalService still strips violating chunks.
    c_wrong_kind = _make_chunk(
        "chunk.rf_post",
        concept_ids=["concept.risk_free_rate"],
        source_kind="post",
        difficulty=2,
        text="Risk-free rate post-class quiz.",
    )
    c_wrong_track = _make_chunk(
        "chunk.rf_track1",
        concept_ids=["concept.risk_free_rate"],
        track_id="track.1_accounting",
        difficulty=2,
        text="Risk-free rate note placed under track 1.",
    )

    class LeakyStore:
        store_id = "leaky"

        def upsert(self, records: Any) -> int:
            return 0

        def query(self, vector: Any, **kwargs: Any) -> list[ScoredRecord]:
            return [
                ScoredRecord(chunk=c_wrong_concept, score=0.99),
                ScoredRecord(chunk=c_advanced, score=0.95),
                ScoredRecord(chunk=c_wrong_kind, score=0.92),
                ScoredRecord(chunk=c_wrong_track, score=0.91),
                ScoredRecord(chunk=c_beginner, score=0.50),
            ]

        def count(self) -> int:
            return 5

        def clear(self) -> None:
            pass

    guarded = RetrievalService(embeddings=emb, store=LeakyStore(), reranker=LexicalHybridReranker())
    assert guarded.recent_calls() == []
    safe_hits = guarded.search(
        Query(
            text="what is a risk-free rate",
            concepts=["concept.risk_free_rate"],
            tracks=["track.3_foundations"],
            max_difficulty=2,
            source_kinds=["slide"],
            k=5,
        )
    )
    assert [h.chunk.chunk_id for h in safe_hits] == ["chunk.rf_basic"]


def test_pinecone_and_openai_adapters_with_fake_clients() -> None:
    """PineconeVectorStore, PineconeReranker, and OpenAIEmbeddings satisfy their Protocols without live network."""
    f_single = build_pinecone_filter(concepts=["concept.wacc"])
    assert f_single == {"concept_ids": {"$in": ["concept.wacc"]}}
    f_full = build_pinecone_filter(
        concepts=["concept.wacc"],
        tracks=["track.3_foundations"],
        max_difficulty=3,
        source_kinds=["slide", "lecture"],
    )
    assert "$and" in f_full and len(f_full["$and"]) == 4
    with pytest.raises(ValueError, match="at least one concept"):
        build_pinecone_filter(concepts=[])

    chunk = _make_chunk("chunk.pc_1", concept_ids=["concept.wacc"], difficulty=3)
    captured: dict[str, Any] = {}

    class FakeIndex:
        def upsert(self, *, vectors: list[dict[str, Any]], namespace: str) -> None:
            captured["vectors"] = vectors
            captured["namespace"] = namespace

        def query(self, **kwargs: Any) -> dict[str, Any]:
            captured["query"] = kwargs
            return {"matches": [{"score": 0.88, "metadata": captured["vectors"][0]["metadata"]}]}

        def describe_index_stats(self) -> dict[str, Any]:
            return {"namespaces": {"ns_test": {"vector_count": len(captured.get("vectors", []))}}}

        def delete(self, *, delete_all: bool, namespace: str) -> None:
            captured["deleted"] = (delete_all, namespace)

    pc_store = PineconeVectorStore(index_name="idx", namespace="ns_test", index=FakeIndex())
    assert pc_store.store_id == "pinecone:idx:ns_test"
    pc_store.clear()  # Empty namespace must not call delete (avoids Pinecone 404).
    assert "deleted" not in captured
    assert pc_store.upsert([]) == 0
    assert pc_store.upsert([VectorRecord(chunk=chunk, vector=[0.5, 0.5])]) == 1
    assert pc_store.count() == 1
    recalled = pc_store.query([0.5, 0.5], concepts=["concept.wacc"], max_difficulty=3, top_k=5)
    assert len(recalled) == 1 and recalled[0].chunk.chunk_id == "chunk.pc_1"
    assert captured["query"]["filter"]["$and"][0] == {"concept_ids": {"$in": ["concept.wacc"]}}
    pc_store.clear()
    assert captured["deleted"] == (True, "ns_test")

    class FakePCClient:
        class inference:
            @staticmethod
            def rerank(**kwargs: Any) -> dict[str, Any]:
                captured["rerank_call"] = kwargs
                return {"data": [{"index": 0, "score": 0.91}]}

            @staticmethod
            def embed(*, model: str, inputs: list[str], parameters: dict[str, Any]) -> dict[str, Any]:
                captured["embed_call"] = (model, list(inputs), dict(parameters))
                dim = int(parameters.get("dimension", 4))
                return {"data": [{"values": [float(i + 1)] * dim} for i in range(len(inputs))]}

    reranker = PineconeReranker(model="bge-reranker-v2-m3", client=FakePCClient())
    assert reranker.model_id == "pinecone:bge-reranker-v2-m3"
    assert reranker.rerank("wacc", [], top_k=3) == []
    reranked = reranker.rerank("wacc", [Hit(chunk=chunk, score=0.5, stage="recall")], top_k=3)
    assert len(reranked) == 1 and reranked[0].score == 0.91 and reranked[0].stage == "rerank"
    assert captured["rerank_call"]["parameters"] == {"truncate": "END"}

    pc_emb = PineconeEmbeddings(model="llama-text-embed-v2", dimension=4, client=FakePCClient())
    assert pc_emb.dimension == 4 and pc_emb.model_id == "pinecone:llama-text-embed-v2:4"
    assert pc_emb.embed_texts([]) == []
    assert pc_emb.embed_texts(["p1", "p2"]) == [[1.0, 1.0, 1.0, 1.0], [2.0, 2.0, 2.0, 2.0]]
    assert captured["embed_call"][2]["input_type"] == "passage"
    assert pc_emb.embed_query("query") == [1.0, 1.0, 1.0, 1.0]
    assert captured["embed_call"][2]["input_type"] == "query"

    class FakeOpenAIClient:
        class embeddings:
            @staticmethod
            def create(*, model: str, input: list[str], dimensions: int) -> Any:
                return SimpleNamespace(
                    data=[SimpleNamespace(index=i, embedding=[float(i + 1)] * dimensions) for i in range(len(input))]
                )

    oa = OpenAIEmbeddings(dimension=4, client=FakeOpenAIClient())
    assert oa.dimension == 4 and "text-embedding-3-small" in oa.model_id
    assert oa.embed_texts([]) == []
    assert oa.embed_texts(["a", "b"]) == [[1.0, 1.0, 1.0, 1.0], [2.0, 2.0, 2.0, 2.0]]
    assert oa.embed_query("hello") == [1.0, 1.0, 1.0, 1.0]

    with pytest.raises(RuntimeError, match="PINECONE_API_KEY"):
        PineconeVectorStore(api_key="")
    with pytest.raises(RuntimeError, match="PINECONE_API_KEY"):
        PineconeReranker(api_key="")
    with pytest.raises(RuntimeError, match="PINECONE_API_KEY"):
        PineconeEmbeddings(api_key="")
    with pytest.raises(RuntimeError, match="OPENAI_API_KEY"):
        OpenAIEmbeddings(api_key="")


def test_adapter_factory_offline_override_and_validation(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    """build_adapters honors RAGBOT_OFFLINE=1 and rejects unknown provider names."""
    monkeypatch.setenv("RAGBOT_OFFLINE", "1")
    adapters = build_adapters(
        vector_store="pinecone",
        embedding_provider="openai",
        reranker_provider="pinecone",
        index_path=tmp_path / "missing.jsonl",
    )
    assert adapters.store.store_id == "in-memory"
    assert adapters.embeddings.model_id.startswith("local-hash-")
    assert adapters.reranker.model_id == "lexical-hybrid-v1"

    monkeypatch.setenv("RAGBOT_OFFLINE", "0")
    with pytest.raises(ValueError, match="Unsupported embedding provider"):
        build_adapters(embedding_provider="unknown")
    with pytest.raises(ValueError, match="Unsupported vector store"):
        build_adapters(vector_store="unknown")
    with pytest.raises(ValueError, match="Unsupported reranker provider"):
        build_adapters(reranker_provider="unknown")


def test_cli_eval_harness_and_dev_retrieval_api(tmp_path: Path) -> None:
    """End-to-end Phase 1 verification: CLI ingest + eval + search and FastAPI /api/dev/retrieval/*."""
    snap_path = tmp_path / "05_index.jsonl"
    out_dir = tmp_path / "pipeline"
    tags_path = tmp_path / "concept_tags.json"

    assert (
        cli_main(
            [
                "--repo-root",
                str(REPO_ROOT),
                "--index-path",
                str(snap_path),
                "eval",
            ]
        )
        == 1
    )

    assert (
        cli_main(
            [
                "--repo-root",
                str(REPO_ROOT),
                "--index-path",
                str(snap_path),
                "ingest",
                "--out-dir",
                str(out_dir),
                "--concept-tags",
                str(tags_path),
            ]
        )
        == 0
    )
    assert (
        cli_main(
            [
                "--repo-root",
                str(REPO_ROOT),
                "--index-path",
                str(snap_path),
                "eval",
            ]
        )
        == 0
    )
    assert (
        cli_main(
            [
                "--repo-root",
                str(REPO_ROOT),
                "--index-path",
                str(snap_path),
                "search",
                "what is a risk-free rate",
                "--concept",
                "concept.risk_free_rate",
                "--max-difficulty",
                "2",
                "--k",
                "3",
            ]
        )
        == 0
    )

    store = InMemoryVectorStore.load_from_file(snap_path)
    service = RetrievalService(
        embeddings=LocalHashEmbeddings(),
        sparse_embeddings=LocalSparseEmbeddings(),
        store=store,
        reranker=LexicalHybridReranker(),
    )
    report = run_retrieval_eval(service, eval_path=REPO_ROOT / "eval" / "retrieval_eval.json")
    assert report.total_cases >= 68
    assert report.expert_cases == 28
    assert report.beginner_cases == 40
    assert report.recall_at_k >= 0.85
    assert report.expert_recall_at_k >= 0.85
    assert report.beginner_regression_recall_at_k >= 0.80
    assert report.concept_filter_precision == 1.0
    assert report.difficulty_compliance == 1.0

    db_path = tmp_path / "api.db"
    app = create_app(database_dsn=f"sqlite:///{db_path}", index_path=snap_path)
    with TestClient(app) as client:
        meta_resp = client.get("/api/dev/retrieval/meta")
        assert meta_resp.status_code == 200
        meta = meta_resp.json()
        assert meta["indexed_chunks"] == store.count() > 500
        assert len(meta["concepts"]) == 76
        assert len(meta["tracks"]) == 7

        search_resp = client.post(
            "/api/dev/retrieval/search",
            json={
                "text": "what is a risk-free rate",
                "concepts": ["concept.risk_free_rate"],
                "max_difficulty": 2,
                "k": 5,
            },
        )
        assert search_resp.status_code == 200
        payload = search_resp.json()
        assert len(payload["hits"]) >= 1
        assert all("concept.risk_free_rate" in h["chunk"]["concept_ids"] for h in payload["hits"])
        assert all(h["chunk"]["difficulty"] <= 2 for h in payload["hits"])

        bad_resp = client.post("/api/dev/retrieval/search", json={"text": "wacc", "concepts": []})
        assert bad_resp.status_code == 422

        logs_resp = client.get("/api/dev/retrieval/logs?limit=10")
        assert logs_resp.status_code == 200
        calls = logs_resp.json()["calls"]
        assert len(calls) == 1
        assert calls[0]["query_text"] == "what is a risk-free rate"


def test_beginner_query_rewriter_and_build_index_skip(monkeypatch: pytest.MonkeyPatch) -> None:
    """Beginner query rewriter translates everyday speech into finance terms and build-index skips external stores."""
    r1 = rewrite_learner_query("a customer hasn't paid me yet, does that still count as a sale?")
    assert "accrual" in r1.rewritten_query.lower()
    assert "accounting" in r1.rewritten_query.lower()
    assert not r1.used_llm

    r2 = rewrite_learner_query("why did my bank balance go down even though I made a profit?")
    assert "cash" in r2.rewritten_query.lower()
    assert "accrual" in r2.rewritten_query.lower()

    r_llm = rewrite_learner_query("ambiguous question about widgets", llm_rewriter=lambda _q: "operating margin")
    assert r_llm.used_llm is True
    assert "operating" in r_llm.rewritten_query

    def _boom(_q: str) -> str:
        raise RuntimeError("transient timeout")

    r_fallback = rewrite_learner_query("ambiguous question about widgets", llm_rewriter=_boom)
    assert r_fallback.used_llm is False
    assert r_fallback.rewritten_query == "ambiguous question about widgets"

    monkeypatch.setenv("RAGBOT_OFFLINE", "0")
    monkeypatch.setenv("DIVERSIFIED_VECTOR_STORE", "pinecone")
    assert cli_main(["build-index"]) == 0


def test_pinecone_metadata_deduplicates_large_chunks_under_40kb() -> None:
    """Pinecone metadata serialization stays under 40 KB even for 25 KB lecture chunks and round-trips losslessly."""
    from retrieval.adapters.pinecone_store import _chunk_to_metadata, _metadata_to_chunk

    big_text = "Damodaran corporate life cycle valuation note. " * 550  # ~25 KB
    chunk = _make_chunk(
        "chunk.big_lecture",
        concept_ids=["concept.risk_free_rate"],
        text=big_text,
    )
    meta = _chunk_to_metadata(chunk)
    assert len(json.dumps(meta).encode("utf-8")) < 40_000
    assert _metadata_to_chunk(meta) == chunk

    from retrieval.service import NEURAL_RELEVANCE_FLOOR

    class LowScorePineconeReranker:
        @property
        def model_id(self) -> str:
            return "pinecone:bge-reranker-v2-m3"

        def rerank(self, query: str, candidates: Any, top_k: int) -> list[Hit]:
            return [Hit(chunk=c.chunk, score=0.03, stage="rerank") for c in list(candidates)[:top_k]]

    class PassingPineconeReranker:
        @property
        def model_id(self) -> str:
            return "pinecone:bge-reranker-v2-m3"

        def rerank(self, query: str, candidates: Any, top_k: int) -> list[Hit]:
            return [
                Hit(chunk=c.chunk, score=max(0.5, NEURAL_RELEVANCE_FLOOR + 0.05), stage="rerank")
                for c in list(candidates)[:top_k]
            ]

    store = InMemoryVectorStore()
    emb = LocalHashEmbeddings()
    store.upsert([VectorRecord(chunk=chunk, vector=emb.embed_query(chunk.text))])
    low_svc = RetrievalService(embeddings=emb, store=store, reranker=LowScorePineconeReranker())
    assert low_svc.search(Query(text="life cycle valuation", concepts=["concept.risk_free_rate"], k=3)) == []
    passing_svc = RetrievalService(embeddings=emb, store=store, reranker=PassingPineconeReranker())
    hits = passing_svc.search(Query(text="life cycle valuation", concepts=["concept.risk_free_rate"], k=3))
    assert len(hits) == 1 and hits[0].score >= NEURAL_RELEVANCE_FLOOR


def test_pinecone_reranker_batches_over_100_candidates_and_skips_blank_query() -> None:
    from retrieval.adapters.pinecone_store import PineconeReranker

    batch_sizes: list[int] = []

    class _StrictInference:
        def rerank(
            self,
            *,
            model: str,
            query: str,
            documents: list[dict[str, str]],
            top_n: int,
            return_documents: bool,
            parameters: dict[str, Any],
        ) -> dict[str, Any]:
            assert query.strip(), "rerank must never be called with blank query"
            if len(documents) > 100:
                raise ValueError(f"Too many documents for {model}: {len(documents)} > 100")
            batch_sizes.append(len(documents))
            scored = []
            for idx, doc in enumerate(documents):
                num = int(doc["id"].rsplit("_", 1)[1])
                scored.append({"index": idx, "score": round(num / 1000.0, 6)})
            scored.sort(key=lambda r: -r["score"])
            return {"data": scored[:top_n]}

    class _FakePineconeClient:
        inference = _StrictInference()

    candidates = [
        Hit(
            chunk=_make_chunk(f"chunk.batch_{i:03d}", concept_ids=["concept.wacc"], text=f"WACC lecture chunk {i}."),
            score=0.5,
            stage="recall",
        )
        for i in range(130)
    ]
    reranker = PineconeReranker(client=_FakePineconeClient())
    assert reranker.rerank("   ", candidates, top_k=5) == []
    ranked = reranker.rerank("weighted average cost of capital", candidates, top_k=30)
    assert batch_sizes == [100, 30]
    assert len(ranked) == 30
    assert ranked[0].chunk.chunk_id == "chunk.batch_129"
    assert ranked[-1].chunk.chunk_id == "chunk.batch_100"


def test_segment_lecture_splits_oversized_run_on_sentences_with_stable_ids(tmp_path: Path) -> None:
    from retrieval.pipeline.models import AcquiredDocument
    from retrieval.pipeline.segment import segment_documents

    short_intro = "Welcome to valuing mature companies in middle age where cash flows stabilize."
    run_on = " ".join(f"damodaran_token_{i:04d} cash flow growth reinvestment margin" for i in range(130))
    short_outro = "To wrap up, discipline in reinvestment protects shareholder value."
    doc = AcquiredDocument(
        source_id="src.t7_lec_runon_test",
        source_kind="lecture",
        track_id="track.7_corporate_lifecycle",
        module_id="module.7_04_middle_age",
        session_id="session.7_16_investing_in_middle_age",
        default_concept_ids=["concept.corporate_life_cycle"],
        title="Run-on Lecture Test",
        source_path="data/sources/test.txt",
        raw_text=f"{short_intro} {run_on}. {short_outro}",
    )
    segments, _ = segment_documents([doc], tmp_path / "seg")
    assert len(segments) >= 5
    assert all(len(seg.text) <= 1650 for seg in segments), [len(s.text) for s in segments]
    combined = " ".join(seg.text for seg in segments)
    assert "damodaran_token_0000" in combined
    assert "damodaran_token_0129" in combined
    assert short_outro in combined
    assert segments[0].chunk_id.endswith(".s01")
    assert any("_p02" in seg.chunk_id for seg in segments)


def test_blank_whitespace_queries_rejected_by_domain_and_dev_api() -> None:
    from pydantic import ValidationError

    from api.app import create_app

    with pytest.raises(ValidationError):
        Query(text="   \t\n ", concepts=["concept.wacc"])

    app = create_app(":memory:")
    try:
        with TestClient(app) as client:
            res = client.post(
                "/api/dev/retrieval/search",
                json={"text": "   \t ", "concepts": ["concept.wacc"]},
            )
            assert res.status_code == 422
    finally:
        app.state.db.close()


def test_memory_store_load_from_file_shares_cached_records_and_isolates_mutations(tmp_path: Path) -> None:
    snap_path = tmp_path / "snapshot.jsonl"
    chunk_a = _make_chunk("chunk.cache_a", concept_ids=["concept.risk_free_rate"])
    chunk_b = _make_chunk("chunk.cache_b", concept_ids=["concept.wacc"])
    source = InMemoryVectorStore([VectorRecord(chunk=chunk_a, vector=[1.0, 0.0])])
    source.save_to_file(snap_path)

    store_a = InMemoryVectorStore.load_from_file(snap_path)
    store_b = InMemoryVectorStore.load_from_file(snap_path)

    assert store_a._records["chunk.cache_a"] is store_b._records["chunk.cache_a"]
    store_a.clear()
    assert store_a.count() == 0
    assert store_b.count() == 1

    # Saving updated records invalidates the cache even within the same filesystem timestamp tick.
    updated = InMemoryVectorStore([VectorRecord(chunk=chunk_b, vector=[0.0, 1.0])])
    updated.save_to_file(snap_path)

    store_c = InMemoryVectorStore.load_from_file(snap_path)
    assert [c.chunk_id for c in store_c.all_chunks()] == ["chunk.cache_b"]
    assert "chunk.cache_a" not in store_c._records
