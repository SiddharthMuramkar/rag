"""Ticket #90 tests: 163/163 transcripts, lab guides, chunking, and the coverage ratchet."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

import pytest

from core.domain import Query
from core.loader import load_concept_graph
from retrieval.adapters.local_embeddings import LocalHashEmbeddings
from retrieval.adapters.memory_store import InMemoryVectorStore, LexicalHybridReranker
from retrieval.adapters.pinecone_store import _chunk_to_metadata, build_pinecone_filter
from retrieval.pipeline.acquire import _extract_transcript_body, _parse_frontmatter, acquire_corpus
from retrieval.pipeline.coverage import (
    DEFAULT_COVERAGE_BASELINE_PATH,
    verify_corpus_coverage,
)
from retrieval.pipeline.enrich import enrich_segments
from retrieval.pipeline.models import AcquiredDocument, PipelineDropError
from retrieval.pipeline.segment import segment_documents
from retrieval.pipeline.sources import CORE_SOURCES, _assert_allowed_source_path
from retrieval.ports import VectorRecord
from retrieval.service import RetrievalService

REPO_ROOT = Path(__file__).resolve().parents[1]


def test_global_163_unique_non_empty_core_transcripts_and_zero_leaks() -> None:
    """All 163 core Lessons have unique non-empty transcripts and CORE_SOURCES excludes forbidden material."""
    cs_payload = json.loads((REPO_ROOT / "content" / "curriculum" / "corpus_sources.json").read_text(encoding="utf-8"))
    sessions = cs_payload["sessions"]
    assert len(sessions) == 163

    hashes: dict[str, str] = {}
    for row in sessions:
        sid = str(row["session_id"])
        tp = row.get("transcript_path")
        assert tp, f"Missing transcript_path for {sid}"
        path = REPO_ROOT / str(tp)
        assert path.is_file(), f"Missing transcript file for {sid}: {tp}"
        _, body = _parse_frontmatter(path.read_text(encoding="utf-8"))
        extracted = _extract_transcript_body(body)
        assert len(extracted) >= 60, f"Empty/short transcript for {sid}: {len(extracted)} chars"
        digest = hashlib.sha256(extracted.strip().encode("utf-8")).hexdigest()
        assert digest not in hashes, f"Duplicate transcript content for {sid} and {hashes[digest]}"
        hashes[digest] = sid

    assert len(hashes) == 163
    core_dirs = (
        "01_foundations",
        "02_accounting",
        "03_statistics",
        "04_corporate_finance_online",
        "05_valuation_online",
        "06_investment_philosophies",
        "07_corporate_life_cycle",
        "15_lab_guides",
    )
    failed_files = [
        p
        for d in core_dirs
        if (REPO_ROOT / "transcripts" / d).is_dir()
        for p in (REPO_ROOT / "transcripts" / d).rglob("*.FAILED.txt")
    ]
    assert not failed_files, f"Found uncleaned failed transcript markers in core/lab dirs: {failed_files}"

    forbidden_substrings = (
        "postclass",
        "real_world_lab_library",
        "navistar",
        "google",
        "apple10k",
        "apple10q",
        "dell10k",
        "disneyannual",
        "homedepot10k",
        "homedepot10q",
        "hpannual",
        "hpdef14a",
        "ut10k",
        "walmart10k",
        "cisco10k",
        "proctergamble10k",
        ".xls",
        ".xlsx",
        "transcripts/08_",
        "transcripts/09_",
        "transcripts/10_",
        "transcripts/11_",
        "transcripts/12_",
        "transcripts/13_",
        "transcripts/14_",
    )
    for spec in CORE_SOURCES:
        rel = f"{spec.rel_dir}/{spec.pattern}".lower()
        for bad in forbidden_substrings:
            assert bad not in rel, f"Forbidden source leak ({bad}) in CORE_SOURCES: {rel}"

    for bad_path in (
        "prepared/text/01-Accounting-101/postclass/session2test.md",
        "prepared/text/04-Corporate-Finance-Online/slides/apple10K.md",
        "transcripts/09_cf_mba_2025/01_intro.md",
        "content/datasets/real_world_lab_library.json",
        "assets/spreadsheets/rd.xls",
    ):
        with pytest.raises(ValueError):
            _assert_allowed_source_path(bad_path)


def test_class1_strict_coverage_and_classes_2_to_7_ratchet(tmp_path: Path) -> None:
    """Class 1 passes strict coverage and Classes 2-7 ratchet fails on any empty-slide or punctuation regression."""
    assert DEFAULT_COVERAGE_BASELINE_PATH.is_file()
    docs, _ = acquire_corpus(REPO_ROOT, out_dir=tmp_path / "acq", specs=CORE_SOURCES)
    report = verify_corpus_coverage(REPO_ROOT, docs)

    assert report.unique_core_transcripts == 163
    t1 = report.tracks["track.1_accounting"]
    assert t1.mode == "strict"
    assert t1.empty_slide_pages == 0
    assert t1.unpunctuated_transcripts == 0
    assert t1.asr_blocklist_hits == 0

    for pending_track in (
        "track.2_statistics",
        "track.3_foundations",
        "track.4_corporate_finance",
        "track.5_valuation",
        "track.6_investment_philosophies",
        "track.7_corporate_life_cycle",
    ):
        assert report.tracks[pending_track].mode == "pending"

    # (a) Empty untagged Class 1 slide page must fail loudly
    bad_slide_docs = [
        d.model_copy(update={"raw_text": d.raw_text + "\n\n<!-- page 99 -->\n# Stub\n1 2\n"})
        if d.track_id == "track.1_accounting" and d.source_kind == "slide" and "session2a" in d.source_id
        else d
        for d in docs
    ]
    with pytest.raises(PipelineDropError, match="empty_slide_pages"):
        verify_corpus_coverage(REPO_ROOT, bad_slide_docs)

    # (b) ASR-corrupted Class 1 transcript must fail loudly
    bad_asr_docs = [
        d.model_copy(update={"raw_text": d.raw_text + " Now look at current librarie on the balance sheet."})
        if d.session_id == "session.1_03_balance_sheets" and d.source_kind == "lecture"
        else d
        for d in docs
    ]
    with pytest.raises(PipelineDropError, match="asr_blocklist"):
        verify_corpus_coverage(REPO_ROOT, bad_asr_docs)

    # (c) Unpunctuated Class 1 transcript must fail loudly
    runon_text = " ".join(["accounting"] * 300)
    bad_punct_docs = [
        d.model_copy(update={"raw_text": runon_text})
        if d.session_id == "session.1_02_income_statements" and d.source_kind == "lecture"
        else d
        for d in docs
    ]
    with pytest.raises(PipelineDropError, match="unpunctuated_transcripts"):
        verify_corpus_coverage(REPO_ROOT, bad_punct_docs)

    # (d) Regression in a pending Class 2-7 baseline must fail loudly
    bad_pending_docs = [
        d.model_copy(update={"raw_text": d.raw_text + "\n\n<!-- page 999 -->\n# Blank\n"})
        if d.track_id == "track.3_foundations" and d.source_kind == "slide" and "session1" in d.source_id
        else d
        for d in docs
    ]
    with pytest.raises(PipelineDropError, match="regression"):
        verify_corpus_coverage(REPO_ROOT, bad_pending_docs)


def test_lab_guides_ingest_cleanly(tmp_path: Path) -> None:
    """All 28 webcasts and 11 practical guide PDFs come in as lab guides. Lessons never quote them (see
    ``test_retrieval_invariants_91.py``)."""
    lab_specs = tuple(s for s in CORE_SOURCES if s.source_kind == "lab_guide")
    assert len(lab_specs) == 39
    assert sum(1 for s in lab_specs if s.guide_format == "webcast") == 28
    assert sum(1 for s in lab_specs if s.guide_format == "pdf") == 11

    docs, r1 = acquire_corpus(REPO_ROOT, out_dir=tmp_path / "lg", specs=lab_specs)
    assert r1.in_count == 39 and r1.out_count == 39 and r1.skipped_count == 0
    segments, _ = segment_documents(docs, out_dir=tmp_path / "lg")
    assert len(segments) >= 100
    assert all(seg.source_kind == "lab_guide" for seg in segments)
    assert all(seg.pedagogical_rung == "exhibit" for seg in segments)
    assert all(len(seg.session_ids) >= 1 for seg in segments)


def test_upgraded_chunking_overlapping_transcripts_one_slide_per_chunk_and_multi_session_sheets(
    tmp_path: Path,
) -> None:
    """700-900 char overlapping transcript chunks, 1-slide-per-chunk, multi-Lesson session_ids, and pedagogical_rung."""
    # 1. Punctuated transcript -> 700-900 char sentence-bounded overlapping chunks
    sentences = [
        f"Sentence {i:02d} explains how accrual revenue recognition matches earnings to delivery in corporate finance."
        for i in range(1, 26)
    ]
    lec_doc = AcquiredDocument(
        source_id="src.t1.lec.overlap_test",
        source_path="transcripts/02_accounting/overlap_test.md",
        source_kind="lecture",
        track_id="track.1_accounting",
        module_id="module.1_1_statements_and_ratios",
        session_id="session.1_02_income_statements",
        session_ids=["session.1_02_income_statements"],
        default_concept_ids=["concept.income_statement"],
        pedagogical_rung="mechanics",
        title="Overlap Test Lecture",
        raw_text=" ".join(sentences),
        duration_seconds=600,
    )
    lec_segs, _ = segment_documents([lec_doc], tmp_path / "ov")
    assert len(lec_segs) >= 3
    for seg in lec_segs[:-1]:
        assert 650 <= len(seg.text) <= 980, f"Unexpected chunk length: {len(seg.text)}"
    # Adjacent chunks share overlapping trailing sentence context (~120 chars)
    overlap_found = False
    for a, b in zip(lec_segs, lec_segs[1:], strict=False):
        tail_words = a.text.split()[-12:]
        if " ".join(tail_words) in b.text:
            overlap_found = True
            break
    assert overlap_found, "Expected overlapping boundary sentence between consecutive transcript chunks"

    # 2. 1 slide = 1 chunk after extraction; cover/decorative explicitly skipped
    slide_doc = AcquiredDocument(
        source_id="src.t1.slide.deck_test",
        source_path="prepared/text/01-Accounting-101/slides/deck_test.md",
        source_kind="slide",
        track_id="track.1_accounting",
        module_id="module.1_1_statements_and_ratios",
        session_id="session.1_02a_income_statements_illustrations",
        session_ids=["session.1_02a_income_statements_illustrations"],
        default_concept_ids=["concept.income_statement"],
        pedagogical_rung="exhibit",
        title="Deck Test",
        raw_text=(
            "<!-- page 1 -->\n<!-- cover -->\n# Cover Slide\nAswath Damodaran\n\n"
            "<!-- page 2 -->\n# Coca-Cola FY2019 Income Statement\n"
            "Revenues were $37,266 million with gross profit $22,647 million and operating income $10,086 million.\n\n"
            "<!-- page 3 -->\n<!-- decorative -->\nDivider\n\n"
            "<!-- page 4 -->\n# Peloton FY2019 Income Statement\n"
            "Total revenue reached $915.0 million with gross profit $383.6 million and operating loss -$202.3 million.\n"
        ),
    )
    slide_segs, _ = segment_documents([slide_doc], tmp_path / "sl")
    assert [s.chunk_id for s in slide_segs] == [
        "chunk.t1_slide_deck_test.p02",
        "chunk.t1_slide_deck_test.p04",
    ]
    assert all(s.pedagogical_rung == "exhibit" for s in slide_segs)

    # 3. Multi-Lesson session_ids binding on sheet exhibits + Pinecone metadata & filter
    sheet_specs = tuple(s for s in CORE_SOURCES if s.source_kind == "sheet")
    sheet_docs, _ = acquire_corpus(REPO_ROOT, tmp_path / "sh", specs=sheet_specs)
    sheet_segs, _ = segment_documents(sheet_docs, tmp_path / "sh")
    graph = load_concept_graph(REPO_ROOT / "content")
    sheet_chunks, _ = enrich_segments(
        sheet_segs,
        graph=graph,
        out_dir=tmp_path / "sh",
        concept_tags_path=tmp_path / "sh_tags.json",
    )
    assert all(len(c.session_ids) >= 1 for c in sheet_chunks), "Every sheet chunk must bind to >= 1 Lesson session_id"
    assert all(c.pedagogical_rung == "exhibit" for c in sheet_chunks)

    emb = LocalHashEmbeddings()
    store = InMemoryVectorStore([VectorRecord(chunk=c, vector=emb.embed_query(c.text)) for c in sheet_chunks])
    service = RetrievalService(embeddings=emb, store=store, reranker=LexicalHybridReranker())

    ko_hits = service.search(
        Query(
            text="Coca-Cola FY2019 revenue and operating income",
            session_ids=["session.1_02a_income_statements_illustrations"],
            k=5,
        )
    )
    assert any("ko_income_statement" in h.chunk.chunk_id for h in ko_hits)

    amgen_hits = service.search(
        Query(
            text="Amgen R&D capitalization research asset and adjusted EBIT",
            session_ids=["session.1_05a_accounting_inconsistencies_illustrations"],
            k=5,
        )
    )
    assert any("amgen_rd" in h.chunk.chunk_id for h in amgen_hits)

    jwn_hits = service.search(
        Query(
            text="Nordstrom post-ASC 842 operating lease liability and imputed interest",
            session_ids=["session.1_05a_accounting_inconsistencies_illustrations"],
            k=5,
        )
    )
    assert any("nordstrom_post_asc842" in h.chunk.chunk_id for h in jwn_hits)

    # Pinecone codec stores session_ids list + pedagogical_rung and filters on session_ids
    pc_filter = build_pinecone_filter(session_ids=["session.1_02a_income_statements_illustrations"])
    assert pc_filter == {"session_ids": {"$in": ["session.1_02a_income_statements_illustrations"]}}
    meta = _chunk_to_metadata(ko_hits[0].chunk)
    assert "session.1_02a_income_statements_illustrations" in meta["session_ids"]
    assert meta["pedagogical_rung"] == "exhibit"

    # All 3 pedagogical rungs appear across CORE_SOURCES
    rungs = {spec.pedagogical_rung for spec in CORE_SOURCES}
    assert rungs == {"intuition", "mechanics", "exhibit"}
