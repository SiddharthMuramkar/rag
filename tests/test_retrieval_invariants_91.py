"""Permanent retrieval, ranking, and corpus-exclusion invariant tests (companion shard for #91)."""

from __future__ import annotations

import json
import math
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest
from pydantic import ValidationError

from agent.prefetch import _LESSON_PREFETCH_SOURCE_KINDS, prefetch_turn_context
from agent.tools import tool_retrieve_source
from core.domain import Beat, Chunk, Hit, Paragraph, Query, RemediationPath, RemediationStep
from core.loader import load_concept_graph, load_curriculum
from retrieval.adapters.local_embeddings import (
    LocalHashEmbeddings,
    normalize_finance_text,
    tokenize_finance_text,
)
from retrieval.adapters.memory_store import InMemoryVectorStore, LexicalHybridReranker
from retrieval.adapters.pinecone_store import (
    PineconeEmbeddings,
    PineconeReranker,
    PineconeVectorStore,
    build_pinecone_filter,
)
from retrieval.eval import load_eval_cases
from retrieval.pipeline.acquire import acquire_corpus
from retrieval.pipeline.coverage import verify_corpus_coverage
from retrieval.pipeline.enrich import enrich_segments
from retrieval.pipeline.models import AcquiredDocument
from retrieval.pipeline.segment import segment_documents
from retrieval.pipeline.sources import CORE_SOURCES, _assert_allowed_source_path, discover_source_files
from retrieval.ports import ScoredRecord, VectorRecord
from retrieval.query_rewrite import rewrite_learner_query
from retrieval.service import RetrievalService

REPO_ROOT = Path(__file__).resolve().parents[1]
EXPECTED_LAB_GUIDE_COUNT = 39
EXPECTED_LAB_GUIDE_WEBCASTS = 28
EXPECTED_LAB_GUIDE_PDFS = 11
EXPECTED_TOTAL_CONCEPTS = 76
EXPECTED_TOTAL_CLASSES = 7
EXPECTED_TOTAL_CHUNKS = 7248
EXPECTED_CLASS1_CONCEPTS = 18
EXPECTED_CLASS1_SESSIONS = 12


@dataclass(frozen=True)
class _CorpusFixture:
    docs: list[AcquiredDocument]
    chunks: list[Chunk]
    chunk_by_id: dict[str, Chunk]


@pytest.fixture(scope="module")
def enriched_corpus(tmp_path_factory: pytest.TempPathFactory) -> _CorpusFixture:
    """Run Acquire -> Segment -> Enrich once into a temp directory without touching tracked files."""
    work_dir = tmp_path_factory.mktemp("retrieval_invariants_91")
    tags_copy = work_dir / "concept_tags.json"
    tags_copy.write_text((REPO_ROOT / "content" / "concept_tags.json").read_text(encoding="utf-8"), encoding="utf-8")

    docs, r1 = acquire_corpus(REPO_ROOT, out_dir=work_dir / "stage", specs=CORE_SOURCES)
    assert r1.in_count == r1.out_count + r1.skipped_count
    segments, r2 = segment_documents(docs, out_dir=work_dir / "stage")
    assert r2.in_count == len(docs)
    graph = load_concept_graph(REPO_ROOT / "content")
    chunks, r3 = enrich_segments(segments, graph=graph, out_dir=work_dir / "stage", concept_tags_path=tags_copy)
    assert r3.in_count == len(segments)
    assert r3.out_count == len(chunks)
    assert r3.skipped_count == 0
    return _CorpusFixture(
        docs=docs,
        chunks=chunks,
        chunk_by_id={c.chunk_id: c for c in chunks},
    )


def _make_chunk(
    chunk_id: str,
    *,
    source_id: str = "src.t1_test",
    source_kind: str = "slide",
    track_id: str = "track.1_accounting",
    module_id: str = "module.1_1_statements_and_ratios",
    session_id: str = "session.1_02_income_statements",
    session_ids: list[str] | None = None,
    concept_ids: list[str] | None = None,
    locator: str = "Session 2 · Slide 4",
    difficulty: int = 1,
    pedagogical_rung: str = "mechanics",
    text: str = "Operating income measures core profit before interest and taxes.",
) -> Chunk:
    return Chunk(
        chunk_id=chunk_id,
        source_id=source_id,
        source_kind=source_kind,  # type: ignore[arg-type]
        track_id=track_id,
        module_id=module_id,
        session_id=session_id,
        session_ids=session_ids if session_ids is not None else [session_id],
        concept_ids=concept_ids if concept_ids is not None else ["concept.income_statement"],
        locator=locator,
        prerequisites=[],
        difficulty=difficulty,
        pedagogical_rung=pedagogical_rung,  # type: ignore[arg-type]
        text=text,
        text_for_embedding=text,
    )


# ---------------------------------------------------------------------------
# 1. Lab-guide corpus existence & routine lesson prefetch exclusion
# ---------------------------------------------------------------------------


def test_all_39_lab_guide_sources_exist_and_ingest_cleanly(enriched_corpus: _CorpusFixture) -> None:
    """All 39 lab_guide corpus sources exist on disk, resolve via CORE_SOURCES, and emit valid chunks."""
    manifest = json.loads((REPO_ROOT / "content" / "curriculum" / "corpus_sources.json").read_text(encoding="utf-8"))
    manifest_guides = manifest["lab_guides"]
    assert len(manifest_guides) == EXPECTED_LAB_GUIDE_COUNT

    for row in manifest_guides:
        rel_path = str(row["path"])
        abs_path = REPO_ROOT / rel_path
        assert abs_path.is_file(), f"Missing lab_guide source file: {rel_path}"
        assert abs_path.stat().st_size > 100, f"Unexpectedly small lab_guide file: {rel_path}"

    lg_specs = tuple(spec for spec in CORE_SOURCES if spec.source_kind == "lab_guide")
    assert len(lg_specs) == EXPECTED_LAB_GUIDE_COUNT
    assert sum(1 for spec in lg_specs if spec.guide_format == "webcast") == EXPECTED_LAB_GUIDE_WEBCASTS
    assert sum(1 for spec in lg_specs if spec.guide_format == "pdf") == EXPECTED_LAB_GUIDE_PDFS

    discovered_lg = discover_source_files(REPO_ROOT, lg_specs)
    assert len(discovered_lg) == EXPECTED_LAB_GUIDE_COUNT
    assert len({path for _, path in discovered_lg}) == EXPECTED_LAB_GUIDE_COUNT

    lg_docs = [doc for doc in enriched_corpus.docs if doc.source_kind == "lab_guide"]
    assert len(lg_docs) == EXPECTED_LAB_GUIDE_COUNT

    lg_chunks = [chunk for chunk in enriched_corpus.chunks if chunk.source_kind == "lab_guide"]
    assert len(lg_chunks) >= 1000
    assert {chunk.source_id for chunk in lg_chunks} == {doc.source_id for doc in lg_docs}
    assert all(chunk.pedagogical_rung == "exhibit" for chunk in lg_chunks)
    assert all(len(chunk.session_ids) >= 1 for chunk in lg_chunks)
    assert all(len(chunk.concept_ids) >= 1 for chunk in lg_chunks)


def test_lab_guides_strictly_excluded_from_routine_lesson_prefetch() -> None:
    """Routine lesson prefetch never surfaces lab_guide chunks across actions, remediation, or fallback."""
    assert "lab_guide" not in _LESSON_PREFETCH_SOURCE_KINDS
    assert set(_LESSON_PREFETCH_SOURCE_KINDS) == {"lecture", "slide", "sheet", "post"}

    emb = LocalHashEmbeddings()
    target_session = "session.1_02a_income_statements_illustrations"
    fallback_session = "session.1_03_balance_sheets"
    concept_id = "concept.income_statement"

    decoy_text = "Reading a 10-K guide for Coca-Cola FY2019 revenue operating income line by line walkthrough."
    lesson_chunk = _make_chunk(
        "chunk.t1_slide_ko_legit",
        source_kind="slide",
        session_id=target_session,
        concept_ids=[concept_id],
        text="Coca-Cola FY2019 income statement shows revenue, gross profit, and operating income.",
    )
    track_fallback_chunk = _make_chunk(
        "chunk.t1_lec_track_fallback",
        source_kind="lecture",
        session_id="session.1_02_income_statements",
        concept_ids=[concept_id],
        text="Income statement revenue recognition and operating income across FY2019 statements.",
    )
    lab_decoy_target = _make_chunk(
        "chunk.lg_decoy_target",
        source_id="src.lg_reading_10k",
        source_kind="lab_guide",
        session_id=target_session,
        concept_ids=[concept_id],
        locator="Valuation Tools Webcast: Reading a 10-K · ~01:00-02:00",
        pedagogical_rung="exhibit",
        text=decoy_text,
    )
    lab_decoy_only_session = _make_chunk(
        "chunk.lg_decoy_fallback_only",
        source_id="src.lg_reading_10k_bs",
        source_kind="lab_guide",
        session_id=fallback_session,
        concept_ids=[concept_id],
        locator="Valuation Tools Webcast: Reading a 10-K · ~03:00-04:00",
        pedagogical_rung="exhibit",
        text=decoy_text,
    )

    store = InMemoryVectorStore(
        [
            VectorRecord(chunk=c, vector=emb.embed_query(c.text))
            for c in (lesson_chunk, track_fallback_chunk, lab_decoy_target, lab_decoy_only_session)
        ]
    )
    service = RetrievalService(embeddings=emb, store=store, reranker=LexicalHybridReranker())
    catalog = load_curriculum()
    session = catalog.get_session(target_session)
    beat = Beat(
        beat_id="beat.test_prefetch_exclusion",
        session_id=session.session_id,
        order=1,
        title="Income Statement Illustration",
        concept_id=concept_id,
        paragraphs=[Paragraph(text="Review Coca-Cola FY2019 revenue.")],
    )

    # 1. All routine user actions must exclude lab_guide decoys.
    for action in ("start", "continue", "message", "jump_beat"):
        prefetched = prefetch_turn_context(
            retrieval=service,
            session=session,
            beat=beat,
            concept_graph=catalog.concept_graph,
            active_concept_id=concept_id,
            max_difficulty=3,
            user_action=action,
            user_message=decoy_text,
            active_remediation=None,
            widget_states={},
            recent_widget_events=[],
        )
        assert prefetched.retrieve_result.found is True
        assert all(ref.source_kind != "lab_guide" for ref in prefetched.retrieve_result.source_refs)
        assert all(ref.chunk_id != "chunk.lg_decoy_target" for ref in prefetched.retrieve_result.source_refs)

    # 2. Remediation prefetch must also exclude lab_guide decoys.
    remediation = RemediationPath(
        path_id="remed.test_lg_excl",
        user_id="user.test_invariants",
        session_id=session.session_id,
        target_concept_id=concept_id,
        frontier_concept_id=concept_id,
        steps=[RemediationStep(concept_id=concept_id)],
        created_at=datetime.now(UTC),
    )
    remed_prefetched = prefetch_turn_context(
        retrieval=service,
        session=session,
        beat=beat,
        concept_graph=catalog.concept_graph,
        active_concept_id=concept_id,
        max_difficulty=3,
        user_action="message",
        user_message=decoy_text,
        active_remediation=remediation,
        widget_states={},
        recent_widget_events=[],
    )
    assert remed_prefetched.retrieve_result.found is True
    assert all(ref.source_kind != "lab_guide" for ref in remed_prefetched.retrieve_result.source_refs)

    # 3. Session with ONLY a lab_guide chunk must fall back to non-lab_guide track chunk, never the decoy.
    fallback_sess_obj = catalog.get_session(fallback_session)
    fallback_beat = Beat(
        beat_id="beat.test_prefetch_fallback",
        session_id=fallback_session,
        order=1,
        title="Fallback Check",
        concept_id=concept_id,
        paragraphs=[Paragraph(text="Check track fallback.")],
    )
    fallback_prefetched = prefetch_turn_context(
        retrieval=service,
        session=fallback_sess_obj,
        beat=fallback_beat,
        concept_graph=catalog.concept_graph,
        active_concept_id=concept_id,
        max_difficulty=3,
        user_action="message",
        user_message=decoy_text,
        active_remediation=None,
        widget_states={},
        recent_widget_events=[],
    )
    assert fallback_prefetched.retrieve_result.found is True
    assert all(ref.source_kind != "lab_guide" for ref in fallback_prefetched.retrieve_result.source_refs)

    # 4. Store containing ONLY lab_guide chunks must return found=False on routine prefetch.
    lg_only_store = InMemoryVectorStore([VectorRecord(chunk=lab_decoy_target, vector=emb.embed_query(decoy_text))])
    lg_only_service = RetrievalService(embeddings=emb, store=lg_only_store, reranker=LexicalHybridReranker())
    empty_prefetched = prefetch_turn_context(
        retrieval=lg_only_service,
        session=session,
        beat=beat,
        concept_graph=catalog.concept_graph,
        active_concept_id=concept_id,
        max_difficulty=3,
        user_action="message",
        user_message=decoy_text,
        active_remediation=None,
        widget_states={},
        recent_widget_events=[],
    )
    assert empty_prefetched.retrieve_result.found is False
    assert empty_prefetched.retrieve_result.source_refs == []

    # 5. Explicit Query(source_kinds=["lab_guide"]) still retrieves lab guides cleanly.
    explicit_lg_hits = service.search(
        Query(
            text=decoy_text,
            session_ids=[target_session],
            source_kinds=["lab_guide"],
            k=5,
        )
    )
    assert [hit.chunk.chunk_id for hit in explicit_lg_hits] == ["chunk.lg_decoy_target"]


# ---------------------------------------------------------------------------
# 2. Class 1 accounting 100% coverage + 76 concepts / 7 classes / 7,248 chunks
# ---------------------------------------------------------------------------


def test_class1_accounting_and_seven_class_corpus_coverage(enriched_corpus: _CorpusFixture) -> None:
    """76 concepts across 7 classes, 7,248 chunks, and 100% Class 1 accounting concept/session coverage."""
    catalog = load_curriculum()
    graph = catalog.concept_graph
    all_concepts = graph.all_concepts()

    assert len(catalog.tracks) == EXPECTED_TOTAL_CLASSES
    assert len(all_concepts) == EXPECTED_TOTAL_CONCEPTS

    # Verify checked-in concept_tags.json matches exact 76 concepts and 7,248 unique chunks.
    tags_payload = json.loads((REPO_ROOT / "content" / "concept_tags.json").read_text(encoding="utf-8"))
    concept_to_chunks: dict[str, list[str]] = tags_payload["concept_to_chunks"]
    assert len(concept_to_chunks) == EXPECTED_TOTAL_CONCEPTS
    empty_tagged = [cid for cid, cids in concept_to_chunks.items() if not cids]
    assert not empty_tagged, f"Concepts with 0 tagged chunks: {empty_tagged}"
    unique_tagged_chunks = {chunk_id for cids in concept_to_chunks.values() for chunk_id in cids}
    assert len(unique_tagged_chunks) == EXPECTED_TOTAL_CHUNKS

    # Verify live enriched corpus matches exact 7,248 chunks and 76/76 concepts.
    assert len(enriched_corpus.chunks) == EXPECTED_TOTAL_CHUNKS
    covered_concepts = {cid for chunk in enriched_corpus.chunks for cid in chunk.concept_ids}
    assert covered_concepts == {c.concept_id for c in all_concepts}

    # Verify all 7 classes have indexed corpus chunks.
    tracks_in_chunks = {chunk.track_id for chunk in enriched_corpus.chunks}
    assert tracks_in_chunks == {track.track_id for track in catalog.tracks}

    # Verify Class 1 accounting corpus covers 100% of Class 1 concepts & sessions with strict quality gates.
    class1_concepts = {c.concept_id for c in all_concepts if c.track_id == "track.1_accounting"}
    assert len(class1_concepts) == EXPECTED_CLASS1_CONCEPTS

    class1_chunks = [c for c in enriched_corpus.chunks if c.track_id == "track.1_accounting"]
    class1_covered = {cid for c in class1_chunks for cid in c.concept_ids if cid in class1_concepts}
    assert class1_covered == class1_concepts, f"Uncovered Class 1 concepts: {class1_concepts - class1_covered}"

    class1_sessions = {s.session_id for s in catalog.sessions if s.track_id == "track.1_accounting"}
    assert len(class1_sessions) == EXPECTED_CLASS1_SESSIONS
    class1_chunk_sessions = {sid for c in class1_chunks for sid in c.session_ids}
    assert class1_sessions.issubset(class1_chunk_sessions), (
        f"Class 1 sessions missing chunks: {class1_sessions - class1_chunk_sessions}"
    )

    coverage_report = verify_corpus_coverage(REPO_ROOT, enriched_corpus.docs)
    assert coverage_report.total_lab_guides == EXPECTED_LAB_GUIDE_COUNT
    t1_metrics = coverage_report.tracks["track.1_accounting"]
    assert t1_metrics.mode == "strict"
    assert t1_metrics.empty_slide_pages == 0
    assert t1_metrics.unpunctuated_transcripts == 0
    assert t1_metrics.asr_blocklist_hits == 0


def test_retrieval_eval_cases_reference_valid_non_lab_guide_chunks(enriched_corpus: _CorpusFixture) -> None:
    """Every retrieval_eval.json expected chunk exists in the 7,248-chunk corpus and is not a lab_guide or postclass."""
    cases = load_eval_cases(REPO_ROOT / "eval" / "retrieval_eval.json")
    assert len(cases) >= 68

    for case in cases:
        achievable_expected = 0
        for expected_id in case.expected_chunk_ids:
            assert expected_id in enriched_corpus.chunk_by_id, (
                f"Eval case {case.case_id} references unknown chunk {expected_id}"
            )
            chunk = enriched_corpus.chunk_by_id[expected_id]
            assert chunk.source_kind != "lab_guide", f"Eval case {case.case_id} targets lab_guide {expected_id}"
            assert "postclass" not in chunk.source_id.lower()
            concept_ok = (not case.concepts) or bool(set(case.concepts).intersection(chunk.concept_ids))
            diff_ok = (case.max_difficulty is None) or (chunk.difficulty <= case.max_difficulty)
            if concept_ok and diff_ok:
                achievable_expected += 1
        assert achievable_expected >= 1, (
            f"Eval case {case.case_id} has 0 expected chunks matching concepts={case.concepts} "
            f"and max_difficulty={case.max_difficulty}"
        )


# ---------------------------------------------------------------------------
# 3. Zero assessment-only companies or postclass answer keys in corpus/datasets
# ---------------------------------------------------------------------------


def test_zero_assessment_companies_or_postclass_keys_leak_into_corpus_and_datasets(
    enriched_corpus: _CorpusFixture,
) -> None:
    """Google/Alphabet/Navistar and postclass answer keys never leak into prefetch datasets or corpus sources."""
    assessment_tokens = ("google", "alphabet", "navistar")
    postclass_tokens = ("postclass", "answer_key", "answer key", "soln.md", "test.md")

    # 1. Verified prefetch datasets must contain zero assessment-only companies or postclass keys.
    for rel_dataset in (
        "content/datasets/real_statements.json",
        "content/datasets/damodaran_2026.json",
        "content/datasets/real_world_lab_library.json",
    ):
        raw = (REPO_ROOT / rel_dataset).read_text(encoding="utf-8").lower()
        for token in (*assessment_tokens, *postclass_tokens):
            assert token not in raw, f"Forbidden token {token!r} leaked into {rel_dataset}"

    real_statements = json.loads((REPO_ROOT / "content" / "datasets" / "real_statements.json").read_text("utf-8"))
    tickers = {c["ticker"].upper() for c in real_statements["companies"]}
    assert tickers == {"KO", "NFLX", "PTON", "TM", "TOT", "HSBC", "RDY", "JWN"}
    assert not tickers.intersection({"GOOG", "GOOGL", "NAV"})

    lab_library = json.loads((REPO_ROOT / "content" / "datasets" / "real_world_lab_library.json").read_text("utf-8"))
    assert lab_library.get("pinecone_excluded") is True

    # 2. Corpus manifest, CORE_SOURCES, and discovered source paths must contain zero leaks.
    manifest_raw = (REPO_ROOT / "content" / "curriculum" / "corpus_sources.json").read_text(encoding="utf-8").lower()
    for token in (*assessment_tokens, "postclass", "soln", "real_world_lab_library"):
        assert token not in manifest_raw, f"Forbidden token {token!r} in corpus_sources.json"

    discovered = discover_source_files(REPO_ROOT, CORE_SOURCES)
    assert len(discovered) == len(CORE_SOURCES)
    for spec, path in discovered:
        rel = str(path.relative_to(REPO_ROOT)).lower()
        for token in (*assessment_tokens, "postclass", "soln", "real_world_lab_library", ".xls", ".xlsx"):
            assert token not in rel, f"Forbidden path leak ({token!r}) in discovered corpus source: {rel}"
        assert spec.source_kind != "post"

    # 3. Enriched chunks and concept_tags.json IDs must contain zero postclass/assessment-company leaks.
    tags_payload = json.loads((REPO_ROOT / "content" / "concept_tags.json").read_text(encoding="utf-8"))
    all_tag_chunk_ids = {cid for cids in tags_payload["concept_to_chunks"].values() for cid in cids}
    for chunk_id in all_tag_chunk_ids:
        lowered_id = chunk_id.lower()
        for token in (*assessment_tokens, "postclass", "soln", "lab_library"):
            assert token not in lowered_id, f"Forbidden token {token!r} in concept_tags chunk_id: {chunk_id}"

    for chunk in enriched_corpus.chunks:
        meta_blob = f"{chunk.chunk_id} {chunk.source_id} {chunk.locator}".lower()
        for token in (*assessment_tokens, "postclass", "soln", "lab_library"):
            assert token not in meta_blob, f"Forbidden token {token!r} in chunk metadata: {meta_blob}"
        if chunk.source_kind == "sheet":
            body_lower = chunk.text.lower()
            for token in (*assessment_tokens, "postclass", "answer key"):
                assert token not in body_lower, f"Forbidden token {token!r} in sheet chunk {chunk.chunk_id}"

    # 4. Path guard rejects every known leak pattern explicitly.
    for forbidden_path in (
        "prepared/text/01-Accounting-101/postclass/session2Asoln.md",
        "prepared/text/01-Accounting-101/postclass/session2Atest.md",
        "content/datasets/google_10k.json",
        "content/datasets/navistar_2019.json",
        "content/datasets/real_world_lab_library.json",
        "prepared/text/04-Corporate-Finance-Online/slides/apple10K.md",
        "assets/fcffsimpleginzu.xlsx",
        "transcripts/09_corporate_finance_mba_spring_2025/01_intro.md",
    ):
        with pytest.raises(ValueError):
            _assert_allowed_source_path(forbidden_path)


# ---------------------------------------------------------------------------
# 4. Hybrid/vector/reranker adapter edge cases & filter invariants
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "raw_query",
    [
        "",
        " ",
        "\t\n  ",
        "!!!",
        "///---???",
        "$%^*()[]{}",
    ],
)
def test_adapters_handle_empty_whitespace_and_punctuation_only_queries(raw_query: str) -> None:
    """Empty, whitespace, and punctuation-only queries never raise unhandled exceptions in retrieval adapters."""
    emb = LocalHashEmbeddings(dimension=128)
    reranker = LexicalHybridReranker()
    chunk = _make_chunk("chunk.t1_edge_empty", text="Costco (COST) EV/EBITDA and ASC 842 operating lease liability.")
    store = InMemoryVectorStore([VectorRecord(chunk=chunk, vector=emb.embed_query(chunk.text))])
    service = RetrievalService(embeddings=emb, store=store, reranker=reranker)

    assert isinstance(normalize_finance_text(raw_query), str)
    assert tokenize_finance_text(raw_query) == []

    vec = emb.embed_query(raw_query)
    assert len(vec) == 128
    assert all(math.isfinite(v) for v in vec)
    assert sum(abs(v) for v in vec) == 0.0

    batch_vecs = emb.embed_texts([raw_query, "COST"])
    assert len(batch_vecs) == 2
    assert all(len(v) == 128 and all(math.isfinite(x) for x in v) for v in batch_vecs)

    rewritten = rewrite_learner_query(raw_query)
    assert rewritten.raw_query == raw_query.strip()

    recalled = store.query(vec, concepts=["concept.income_statement"], top_k=5)
    assert len(recalled) == 1
    assert math.isfinite(recalled[0].score)

    candidate_hits = [Hit(chunk=r.chunk, score=r.score, stage="recall") for r in recalled]
    reranked = reranker.rerank(raw_query, candidate_hits, top_k=5)
    assert len(reranked) <= 5
    assert all(0.0 <= h.score <= 1.0 and math.isfinite(h.score) for h in reranked)

    # PineconeReranker skips inference on blank/whitespace queries and handles punctuation-only cleanly.
    calls = {"count": 0}

    class _FakePineconeClient:
        class inference:
            @staticmethod
            def rerank(**kwargs: Any) -> dict[str, Any]:
                calls["count"] += 1
                return {"data": [{"index": 0, "score": 0.25}]}

    pc_reranker = PineconeReranker(client=_FakePineconeClient())
    pc_ranked = pc_reranker.rerank(raw_query, candidate_hits, top_k=5)
    if not raw_query.strip():
        assert pc_ranked == []
        assert calls["count"] == 0
        with pytest.raises(ValidationError):
            Query(text=raw_query, concepts=["concept.income_statement"])
    else:
        assert len(pc_ranked) == 1
        assert calls["count"] == 1
        trace = service.search_with_trace(Query(text=raw_query, concepts=["concept.income_statement"], k=5))
        assert all(math.isfinite(h.score) for h in trace.hits)

    # Tutor retrieval tool safely falls back on empty/whitespace text without crashing.
    tool_res = tool_retrieve_source(service, text=raw_query, concepts=["concept.income_statement"], k=3)
    assert isinstance(tool_res.found, bool)


def test_adapters_handle_long_queries_cleanly() -> None:
    """Very long queries (10k+ chars with repeated terms/punctuation) run fast with finite normalized outputs."""
    long_query = (
        "Why doesn't ASC 842 operating lease capitalization change COST vs CMG EV/EBITDA, "
        "R&D amortization, D&A, and T-Bond riskfree rate? "
    ) * 100
    assert len(long_query) > 10_000

    emb = LocalHashEmbeddings(dimension=256)
    vec = emb.embed_query(long_query)
    assert len(vec) == 256
    assert all(math.isfinite(v) for v in vec)
    norm = math.sqrt(sum(v * v for v in vec))
    assert abs(norm - 1.0) < 1e-4

    rewritten = rewrite_learner_query(long_query, concepts=["concept.operating_leases"])
    assert len(rewritten.rewritten_query) >= len(long_query.strip())

    c1 = _make_chunk(
        "chunk.t1_long_match",
        concept_ids=["concept.operating_leases"],
        text="Under ASC 842 operating leases appear on the balance sheet and adjust EV/EBITDA and EBIT.",
    )
    c2 = _make_chunk(
        "chunk.t1_long_other",
        concept_ids=["concept.operating_leases"],
        text="Simple inventory turnover and working capital ratios.",
    )
    store = InMemoryVectorStore([VectorRecord(chunk=c, vector=emb.embed_query(c.text)) for c in (c1, c2)])
    service = RetrievalService(embeddings=emb, store=store, reranker=LexicalHybridReranker())

    trace = service.search_with_trace(Query(text=long_query, concepts=["concept.operating_leases"], k=5))
    assert trace.candidate_count == 2
    assert len(trace.hits) >= 1
    assert trace.hits[0].chunk.chunk_id == "chunk.t1_long_match"
    assert all(0.0 <= h.score <= 1.0 and math.isfinite(h.score) for h in trace.hits)


@pytest.mark.parametrize(
    ("query_text", "expected_chunk_id"),
    [
        ("COST", "chunk.t1_ticker_cost"),
        ("CMG", "chunk.t1_ticker_cmg"),
        ("EV/EBITDA", "chunk.t1_ratio_ev_ebitda"),
        ("ASC 842", "chunk.t1_rule_asc842"),
        ("COST vs CMG EV/EBITDA multiple ($1,250.5M / 14.2x)", "chunk.t1_ratio_ev_ebitda"),
        ("ASC 842 lease liability & R&D / D&A T-Bond adjustments", "chunk.t1_rule_asc842"),
    ],
)
def test_adapters_handle_tickers_and_finance_punctuation_cleanly(query_text: str, expected_chunk_id: str) -> None:
    """Ticker symbols and finance punctuation (COST, CMG, EV/EBITDA, ASC 842) tokenize and rank cleanly."""
    tokens = tokenize_finance_text("COST, CMG, EV/EBITDA, ASC 842, R&D, D&A, T-Bond")
    for expected_tok in ("cost", "cmg", "ev", "ebitda", "asc", "842", "research", "depreciation", "treasury"):
        assert expected_tok in tokens

    emb = LocalHashEmbeddings()
    chunks = [
        _make_chunk(
            "chunk.t1_ticker_cost",
            concept_ids=["concept.financial_ratios"],
            locator="Retail Exhibit · COST",
            text="COST (Costco Wholesale) membership warehouse margin and inventory turnover analysis.",
        ),
        _make_chunk(
            "chunk.t1_ticker_cmg",
            concept_ids=["concept.financial_ratios"],
            locator="Restaurant Exhibit · CMG",
            text="CMG (Chipotle Mexican Grill) unit economics, restaurant-level operating margin, and store growth.",
        ),
        _make_chunk(
            "chunk.t1_ratio_ev_ebitda",
            concept_ids=["concept.financial_ratios"],
            locator="Multiples · EV/EBITDA",
            text="EV/EBITDA compares enterprise value to operating income plus depreciation and amortization for COST and CMG.",
        ),
        _make_chunk(
            "chunk.t1_rule_asc842",
            concept_ids=["concept.financial_ratios"],
            locator="Adjustments · ASC 842",
            text="ASC 842 capitalizes operating lease liabilities onto the balance sheet alongside R&D, D&A, and T-Bond rates.",
        ),
    ]
    store = InMemoryVectorStore([VectorRecord(chunk=c, vector=emb.embed_query(c.text)) for c in chunks])
    service = RetrievalService(embeddings=emb, store=store, reranker=LexicalHybridReranker())

    trace = service.search_with_trace(Query(text=query_text, concepts=["concept.financial_ratios"], k=5))
    assert trace.hits, f"Expected hits for {query_text!r}"
    assert trace.hits[0].chunk.chunk_id == expected_chunk_id
    assert all(0.0 <= h.score <= 1.0 and math.isfinite(h.score) for h in trace.hits)

    # Verify Pinecone adapter stack also handles ticker/punctuation payloads cleanly offline.
    captured_vectors: dict[str, dict[str, Any]] = {}

    class _FakeIndex:
        def upsert(self, *, vectors: list[dict[str, Any]], namespace: str) -> None:
            for item in vectors:
                captured_vectors[item["id"]] = item

        def query(self, *, vector: list[float], top_k: int, **kwargs: Any) -> dict[str, Any]:
            items = list(captured_vectors.values())[:top_k]
            return {"matches": [{"score": 0.85, "metadata": it["metadata"]} for it in items]}

        def describe_index_stats(self) -> dict[str, Any]:
            return {"namespaces": {"test": {"vector_count": len(captured_vectors)}}}

        def delete(self, *, delete_all: bool, namespace: str) -> None:
            captured_vectors.clear()

    class _FakePCClient:
        class inference:
            @staticmethod
            def embed(*, model: str, inputs: list[str], parameters: dict[str, Any]) -> dict[str, Any]:
                return {"data": [{"values": [0.25, 0.5, 0.25, 0.5]} for _ in inputs]}

            @staticmethod
            def rerank(*, query: str, documents: list[dict[str, str]], top_n: int, **kwargs: Any) -> dict[str, Any]:
                scored = [
                    {
                        "index": i,
                        "score": 0.95 if doc["id"] == expected_chunk_id else 0.20,
                    }
                    for i, doc in enumerate(documents)
                ]
                scored.sort(key=lambda r: -r["score"])
                return {"data": scored[:top_n]}

    pc_emb = PineconeEmbeddings(dimension=4, client=_FakePCClient())
    pc_store = PineconeVectorStore(index_name="test", namespace="test", index=_FakeIndex())
    pc_store.upsert([VectorRecord(chunk=c, vector=pc_emb.embed_query(c.text)) for c in chunks])
    pc_service = RetrievalService(embeddings=pc_emb, store=pc_store, reranker=PineconeReranker(client=_FakePCClient()))
    pc_hits = pc_service.search(Query(text=query_text, concepts=["concept.financial_ratios"], k=4))
    assert pc_hits[0].chunk.chunk_id == expected_chunk_id


def test_adapters_handle_top_k_boundaries_0_1_20() -> None:
    """InMemoryVectorStore, LexicalHybridReranker, PineconeReranker, and RetrievalService respect top_k=0/1/20."""
    emb = LocalHashEmbeddings()
    chunks = [
        _make_chunk(
            f"chunk.t1_topk_{i:02d}",
            concept_ids=["concept.cash_flow_statement"],
            text=f"Operating cash flow statement exhibit {i:02d} working capital depreciation amortization.",
        )
        for i in range(25)
    ]
    store = InMemoryVectorStore([VectorRecord(chunk=c, vector=emb.embed_query(c.text)) for c in chunks])
    reranker = LexicalHybridReranker()
    service = RetrievalService(embeddings=emb, store=store, reranker=reranker, relevance_floor=0.0)

    q_vec = emb.embed_query("operating cash flow working capital")
    for k in (0, 1, 20, 50):
        recalled = store.query(q_vec, concepts=["concept.cash_flow_statement"], top_k=k)
        assert len(recalled) == min(k, len(chunks))
        assert [r.score for r in recalled] == sorted((r.score for r in recalled), reverse=True)

    all_candidates = [
        Hit(chunk=r.chunk, score=r.score, stage="recall")
        for r in store.query(q_vec, concepts=["concept.cash_flow_statement"], top_k=25)
    ]
    for k in (0, 1, 20, 50):
        reranked = reranker.rerank("operating cash flow working capital", all_candidates, top_k=k)
        assert len(reranked) == min(k, len(chunks))
        assert all(h.stage == "rerank" and 0.0 <= h.score <= 1.0 for h in reranked)
        assert [h.score for h in reranked] == sorted((h.score for h in reranked), reverse=True)

    pc_calls = {"count": 0}

    class _FakePCClient:
        class inference:
            @staticmethod
            def rerank(*, documents: list[dict[str, str]], top_n: int, **kwargs: Any) -> dict[str, Any]:
                pc_calls["count"] += 1
                return {
                    "data": [{"index": i, "score": round(1.0 - i * 0.01, 4)} for i in range(min(top_n, len(documents)))]
                }

    pc_reranker = PineconeReranker(client=_FakePCClient())
    assert pc_reranker.rerank("operating cash flow", all_candidates, top_k=0) == []
    assert pc_calls["count"] == 0
    assert len(pc_reranker.rerank("operating cash flow", all_candidates, top_k=1)) == 1
    assert len(pc_reranker.rerank("operating cash flow", all_candidates, top_k=20)) == 20

    # RetrievalService / Query boundary: k=1 and k=20 succeed; k=0 cleanly rejected by domain contract.
    assert len(service.search(Query(text="operating cash flow", concepts=["concept.cash_flow_statement"], k=1))) == 1
    assert len(service.search(Query(text="operating cash flow", concepts=["concept.cash_flow_statement"], k=20))) == 20
    with pytest.raises(ValidationError):
        Query(text="operating cash flow", concepts=["concept.cash_flow_statement"], k=0)


def test_filter_dicts_and_defense_in_depth_filtering_invariants() -> None:
    """Filter dicts, InMemoryVectorStore, and RetrievalService enforce every filter combination cleanly."""
    # 1. Empty filters raise ValueError cleanly (no unfiltered corpus scans).
    with pytest.raises(ValueError, match="at least one concept"):
        build_pinecone_filter()
    with pytest.raises(ValueError, match="at least one concept"):
        build_pinecone_filter(concepts=[], session_ids=[], tracks=[], max_difficulty=2, source_kinds=["slide"])

    # 2. Single-clause filters emit minimal dicts; multi-clause filters emit structured $and dicts.
    assert build_pinecone_filter(concepts=["concept.wacc"]) == {"concept_ids": {"$in": ["concept.wacc"]}}
    assert build_pinecone_filter(session_ids=["session.1_02_income_statements"]) == {
        "session_ids": {"$in": ["session.1_02_income_statements"]}
    }
    assert build_pinecone_filter(tracks=["track.1_accounting"]) == {"track_id": {"$in": ["track.1_accounting"]}}

    full_filter = build_pinecone_filter(
        concepts=["concept.income_statement"],
        session_ids=["session.1_02_income_statements"],
        tracks=["track.1_accounting"],
        max_difficulty=2,
        source_kinds=["slide", "lecture"],
    )
    assert full_filter == {
        "$and": [
            {"concept_ids": {"$in": ["concept.income_statement"]}},
            {"session_ids": {"$in": ["session.1_02_income_statements"]}},
            {"track_id": {"$in": ["track.1_accounting"]}},
            {"difficulty": {"$lte": 2}},
            {"source_kind": {"$in": ["slide", "lecture"]}},
        ]
    }

    # 3. InMemoryVectorStore handles empty store, mismatched vector lengths, empty filters, and empty matches.
    emb = LocalHashEmbeddings(dimension=64)
    empty_store = InMemoryVectorStore()
    with pytest.raises(ValueError, match="at least one concept"):
        empty_store.query([0.1] * 64)
    assert empty_store.query([0.1] * 64, concepts=["concept.income_statement"], top_k=5) == []

    c_match = _make_chunk(
        "chunk.t1_filter_match",
        source_kind="slide",
        track_id="track.1_accounting",
        session_id="session.1_02_income_statements",
        concept_ids=["concept.income_statement"],
        difficulty=2,
        text="Income statement revenue and operating income.",
    )
    c_wrong_session = _make_chunk(
        "chunk.t1_filter_wrong_session",
        source_kind="slide",
        track_id="track.1_accounting",
        session_id="session.1_03_balance_sheets",
        concept_ids=["concept.income_statement"],
        difficulty=2,
        text="Income statement revenue and operating income.",
    )
    c_wrong_kind = _make_chunk(
        "chunk.t1_filter_wrong_kind",
        source_kind="lab_guide",
        track_id="track.1_accounting",
        session_id="session.1_02_income_statements",
        concept_ids=["concept.income_statement"],
        difficulty=2,
        text="Income statement revenue and operating income.",
    )
    c_too_hard = _make_chunk(
        "chunk.t1_filter_too_hard",
        source_kind="slide",
        track_id="track.1_accounting",
        session_id="session.1_02_income_statements",
        concept_ids=["concept.income_statement"],
        difficulty=4,
        text="Income statement revenue and operating income.",
    )
    c_wrong_track = _make_chunk(
        "chunk.t1_filter_wrong_track",
        source_kind="slide",
        track_id="track.5_valuation",
        session_id="session.1_02_income_statements",
        concept_ids=["concept.income_statement"],
        difficulty=2,
        text="Income statement revenue and operating income.",
    )
    all_chunks = (c_match, c_wrong_session, c_wrong_kind, c_too_hard, c_wrong_track)
    store = InMemoryVectorStore([VectorRecord(chunk=c, vector=emb.embed_query(c.text)) for c in all_chunks])

    # Mismatched/empty vectors return finite 0.0 scores without raising.
    mismatched = store.query([1.0, 0.0], concepts=["concept.income_statement"], top_k=5)
    assert len(mismatched) == len(all_chunks)
    assert all(r.score == 0.0 for r in mismatched)
    assert store.query([], concepts=["concept.income_statement"], top_k=5)[0].score == 0.0

    # Non-matching filter combinations cleanly return empty list.
    assert store.query(emb.embed_query("revenue"), concepts=["concept.nonexistent"], top_k=5) == []
    assert (
        store.query(
            emb.embed_query("revenue"),
            concepts=["concept.income_statement"],
            max_difficulty=1,
            top_k=5,
        )
        == []
    )

    # Full 5-dimension filter returns only c_match.
    exact = store.query(
        emb.embed_query("revenue"),
        concepts=["concept.income_statement"],
        session_ids=["session.1_02_income_statements"],
        tracks=["track.1_accounting"],
        max_difficulty=2,
        source_kinds=["slide", "lecture"],
        top_k=5,
    )
    assert [r.chunk.chunk_id for r in exact] == ["chunk.t1_filter_match"]

    # 4. Defense-in-depth in RetrievalService strips violations across all 5 dimensions even with a leaky store.
    class _LeakyStore:
        store_id = "leaky-all-5"

        def upsert(self, records: Any) -> int:
            return 0

        def query(self, vector: Any, **kwargs: Any) -> list[ScoredRecord]:
            return [ScoredRecord(chunk=c, score=0.95) for c in all_chunks]

        def count(self) -> int:
            return len(all_chunks)

        def clear(self) -> None:
            pass

    guarded = RetrievalService(embeddings=emb, store=_LeakyStore(), reranker=LexicalHybridReranker())
    guarded_hits = guarded.search(
        Query(
            text="income statement revenue",
            concepts=["concept.income_statement"],
            session_ids=["session.1_02_income_statements"],
            tracks=["track.1_accounting"],
            max_difficulty=2,
            source_kinds=["slide", "lecture"],
            k=10,
        )
    )
    assert [h.chunk.chunk_id for h in guarded_hits] == ["chunk.t1_filter_match"]
