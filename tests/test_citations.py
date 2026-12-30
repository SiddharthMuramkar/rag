"""Zero-reembed citation sanitization, excerpt cleanliness gate, 4_13 OCR backfill, and wording strip tests."""

from __future__ import annotations

import json
import re
from datetime import UTC, datetime
from pathlib import Path

import pytest

from classroom.asking import as_turn, parse_cached_turn
from classroom.citations import (
    MAX_EXCERPT_CHARS,
    build_source_ref,
    clean_excerpt,
    extract_chunk_title,
    format_locator,
    readable_money,
    sanitize_source_ref,
)
from classroom.passages import LESSON_SOURCE_KINDS
from classroom.wording import tidy
from core.domain import Chunk, SourceKind, SourceRef
from persistence.classroom import SavedTurn

REPO_ROOT = Path(__file__).resolve().parents[1]
SESSION13_PATH = REPO_ROOT / "prepared" / "text" / "04-Corporate-Finance-Online" / "slides" / "session13.md"


def _chunk(
    *,
    chunk_id: str = "chunk.t1_lec_001",
    source_id: str = "src.t1_lec_02",
    source_kind: SourceKind = "lecture",
    track_id: str = "track.1_accounting",
    locator: str = "Session 2: The Income Statement · ~01:20-02:15 · https://youtu.be/Q8wKr1QDSwg?t=80",
    title_line: str | None = "Session 2: The Income Statement",
    text: str = "Operating income measures profit from core operations before interest and taxes are deducted.",
) -> Chunk:
    tfe = f"Course: Accounting\nTitle: {title_line}\n\n{text}" if title_line else text
    return Chunk(
        chunk_id=chunk_id,
        source_id=source_id,
        source_kind=source_kind,
        track_id=track_id,
        module_id="module.1_1_statements_and_ratios",
        session_id="session.1_02_income_statements",
        concept_ids=["concept.income_statement"],
        locator=locator,
        difficulty=1,
        text=text,
        text_for_embedding=tfe,
    )


def test_lesson_source_kinds_include_sheet_exhibits_and_exclude_lab_guides() -> None:
    assert LESSON_SOURCE_KINDS == ["lecture", "slide", "sheet"]
    assert "lab_guide" not in LESSON_SOURCE_KINDS


def test_build_source_ref_all_five_source_kinds() -> None:
    lecture = build_source_ref(_chunk())
    assert lecture.title == "The Income Statement"
    assert lecture.locator == "Accounting 101 · Session 2"
    assert lecture.excerpt is not None and "Operating income" in lecture.excerpt

    slide = build_source_ref(
        _chunk(
            chunk_id="chunk.t4_slide_s13_p06",
            source_id="src.t4_slide_13",
            source_kind="slide",
            track_id="track.4_corporate_finance",
            locator="prepared/text/04-Corporate-Finance-Online/slides/session13.md · Slide 6",
            title_line="Session 13: Hurdle Rates — Weights & WACC",
            text="Disney's market value of equity is $121,878 million and total debt is $15,961 million, giving a 7.81% WACC.",
        )
    )
    assert slide.title == "Hurdle Rates — Weights & WACC"
    assert slide.locator == "Corporate Finance · Slide 6"
    assert slide.excerpt is not None and "7.81%" in slide.excerpt

    sheet_stmt = build_source_ref(
        _chunk(
            chunk_id="chunk.t1_sheet_ko",
            source_id="src.t1_sheet_ko",
            source_kind="sheet",
            track_id="track.1_accounting",
            locator="real_statements.json · KO!income_statement",
            title_line="Coca-Cola Income Statement (FY2019)",
            text="Coca-Cola reported revenue of $37,266 million and operating income of $10,086 million in FY2019.",
        )
    )
    assert sheet_stmt.title == "Coca-Cola Income Statement (FY2019)"
    assert sheet_stmt.locator == "Accounting 101 · Company financial statement"
    assert ".json" not in sheet_stmt.locator and "!" not in sheet_stmt.locator

    sheet_adj = build_source_ref(
        _chunk(
            chunk_id="chunk.t1_sheet_adj",
            source_id="src.t1_sheet_adj",
            source_kind="sheet",
            track_id="track.1_accounting",
            locator="real_statements.json · adjustments!rd_capitalization (Session 5A)",
            title_line="Session 5A: Capitalizing R&D Expenses",
            text="Capitalizing R&D increases operating income and book equity for research-intensive firms.",
        )
    )
    assert sheet_adj.locator == "Accounting 101 · Session 5A exhibit"

    sheet_data = build_source_ref(
        _chunk(
            chunk_id="chunk.t3_sheet_erp",
            source_id="src.t3_sheet_erp",
            source_kind="sheet",
            track_id="track.3_foundations",
            locator="damodaran_2026.json · country_risk!us_erp",
            title_line="Damodaran Country Risk & Equity Risk Premiums (2026)",
            text="The implied equity risk premium for the United States reflects current index prices and expected cash flows.",
        )
    )
    assert sheet_data.locator == "Finance Foundations · Damodaran Data (2026)"

    lg_pdf = build_source_ref(
        _chunk(
            chunk_id="chunk.lg_pdf_wacc_01",
            source_id="src.lg_pdf_wacc",
            source_kind="lab_guide",
            track_id="track.4_corporate_finance",
            locator="prepared/text/lab_guides/wacc.md · Page 4",
            title_line="Practical Guide: Computing Cost of Capital",
            text="Step-by-step guide to estimating debt and equity weights from an annual filing.",
        )
    )
    assert lg_pdf.title == "Computing Cost of Capital"
    assert lg_pdf.locator == "Practice Guide · Page 4"
    assert lg_pdf.excerpt is None  # pre-gate unconditionally suppresses lab_guide excerpts

    lg_webcast = build_source_ref(
        _chunk(
            chunk_id="chunk.lg_webcast_rf_01",
            source_id="src.lg_webcast_rf",
            source_kind="lab_guide",
            track_id="track.4_corporate_finance",
            locator="Valuation Tools Webcast #2: Estimating Risk free Rates · ~00:00-00:43 · https://youtu.be/abc12345678?t=0",
            title_line="Valuation Tools Webcast #2: Estimating Risk free Rates",
            text="Start with a default-free government bond rate in the same currency as your cash flows.",
        )
    )
    assert lg_webcast.locator == "Practice Guide · Valuation Tools Webcast #2: Estimating Risk free Rates"
    assert "youtu.be" not in lg_webcast.locator and "~00:00" not in lg_webcast.locator
    assert lg_webcast.excerpt is None

    post = build_source_ref(
        _chunk(
            chunk_id="chunk.t5_post_01",
            source_id="src.t5_post_01",
            source_kind="post",
            track_id="track.5_valuation",
            locator="Musings on Markets · 2024",
            title_line="Country Risk Revisited",
            text="Country risk premiums compensate equity investors for macroeconomic and governance risk.",
        )
    )
    assert post.locator == "Valuation · Article"


def test_sanitize_source_ref_cleans_legacy_dirty_rows() -> None:
    dirty_lecture = SourceRef(
        chunk_id="chunk.t4_lec_13_02",
        source_id="src.t4_lec_13",
        source_kind="lecture",
        locator="Session 13: Hurdle Rates X · ~14:22-15:08 · https://youtu.be/abcdefghijk?t=862",
        title="Session 13: Hurdle Rates X · ~14:22",
        excerpt="Watch https://youtu.be/abcdefghijk?t=862 for the Disney WACC calculation in full.",
    )
    clean_lec = sanitize_source_ref(dirty_lecture)
    assert clean_lec.locator == "Corporate Finance · Session 13"
    assert clean_lec.title == "Hurdle Rates X"
    assert clean_lec.excerpt is None

    dirty_slide = SourceRef(
        chunk_id="chunk.t4_slide_13_p06",
        source_id="src.t4_slide_13",
        source_kind="slide",
        locator="prepared/text/04-Corporate-Finance-Online/slides/session13.md · Slides 3-4",
        title="The professor's notes",
        excerpt="<u>Market value weights</u> reflect today's cost of raising debt and equity capital for the business.",
    )
    clean_slide = sanitize_source_ref(dirty_slide)
    assert clean_slide.locator == "Corporate Finance · Slides 3–4"
    assert clean_slide.title == "Prof. Damodaran's slides"
    assert clean_slide.excerpt == (
        "Market value weights reflect today's cost of raising debt and equity capital for the business."
    )


@pytest.mark.parametrize(
    ("kind", "text"),
    [
        ("lab_guide", "Clean prose over fifty characters long that must still be suppressed for lab guides."),
        ("slide", "Corrupted glyph \ue012 inside otherwise normal slide prose about capital weights."),
        ("slide", "Replacement character \ufffd breaks clean reading of this financial slide excerpt."),
        ("slide", "Soft hyphen\xad artifact left behind by PDF extraction across long corporate finance terms."),
        ("slide", "Broken OCR exclamation mid!word artifact inside an otherwise readable finance sentence."),
        ("slide", "Strikethrough ~~deleted text~~ noise from markdown conversion of an old slide deck."),
        ("slide", "Broken PDF ligature like diJferent or eJfective from a scanned corporate finance slide."),
        ("slide", "Raw HTML break<br>tag leaked from a slide markdown table into an excerpt."),
        ("slide", "Raw HTML <table><tr><td>12%</td></tr></table> inside a slide excerpt."),
        ("lecture", "See https://youtu.be/Q8wKr1QDSwg?t=45 for the full explanation of depreciation."),
        ("lecture", "Look at prepared/text/01-Accounting-101/slides/session1.md for the table."),
        ("lecture", "At ~03:15-04:00 Prof. Damodaran explains why market value beats book value."),
        ("lecture", "At [03:15] Prof. Damodaran explains why market value beats book value in WACC."),
        (
            "slide",
            "| Item | Amount |\n|---|---|\n| Equity | $121.9B |\n| Debt | $16.0B |",
        ),
        (
            "lecture",
            "so when we compute the cost of capital for a company we never use book value weights because book value "
            "reflects accounting history rather than what it would actually cost the company to raise money today",
        ),
        ("lecture", "Too short to be a useful citation quote."),
    ],
)
def test_clean_excerpt_rejects_dirty_and_unreadable_inputs(kind: SourceKind, text: str) -> None:
    assert clean_excerpt(text, kind) is None


def test_clean_excerpt_formats_money_and_truncates_cleanly() -> None:
    raw = "## Heading\n- **Disney** reported $924,745 thousand in cash flow from operations during the period."
    out = clean_excerpt(raw, "slide")
    assert out == "Heading Disney reported $924.7M in cash flow from operations during the period."
    assert readable_money("-$1,250,000 thousand") == "-$1.25B"

    long_sentences = (
        "Market value weights matter because cost of capital measures what a company would pay to raise funds today. "
        "Book value reflects historical accounting decisions and often understates equity while overstating cheap debt. "
        "Using book weights makes capital look artificially cheap and pushes managers into value-destroying projects. "
        "Always convert debt to market value and capitalize operating leases before computing the final weighted average. "
        "This final extra sentence pushes the total well past the four hundred and twenty character limit for quotes."
    )
    truncated = clean_excerpt(long_sentences, "lecture")
    assert truncated is not None
    assert len(truncated) <= MAX_EXCERPT_CHARS
    assert truncated.endswith(".")

    one_run_on = " ".join(["Operating income captures core profitability before financing costs"] * 12) + "."
    ellipsis_cut = clean_excerpt(one_run_on, "slide")
    assert ellipsis_cut is not None
    assert len(ellipsis_cut) <= MAX_EXCERPT_CHARS
    assert ellipsis_cut.endswith("…")


def test_extract_chunk_title_fallback_never_uses_professors_notes_on_slides_or_sheets() -> None:
    chunk = _chunk(
        track_id="track.4_corporate_finance",
        source_kind="slide",
        locator="prepared/text/04-Corporate-Finance-Online/slides/session13.md · Slide 2",
        title_line=None,
    )
    assert extract_chunk_title(chunk) == "Prof. Damodaran's slides"
    assert format_locator(chunk) == "Corporate Finance · Slide 2"


def test_parse_cached_turn_and_as_turn_drop_legacy_clip_and_sanitize_sources() -> None:
    now = datetime(2026, 12, 1, 9, 0, tzinfo=UTC)
    dirty_source = {
        "chunk_id": "chunk.t4_lec_13_01",
        "source_id": "src.t4_lec_13",
        "source_kind": "lecture",
        "locator": "Session 13: Weights and WACC · ~02:10-03:00 · https://youtu.be/Q8wKr1QDSwg?t=130",
        "title": "Session 13: Weights and WACC",
        "excerpt": "Watch at ~02:10 for how Disney computes market value weights for debt and equity.",
    }
    legacy_turn_json = json.dumps(
        {
            "turn_id": "cturn.legacy123",
            "client_turn_id": "client-1",
            "step": 2,
            "kind": "ask",
            "question": "Why market value weights?",
            "answer": {
                "moves": [],
                "say": ["Market value reflects what raising money costs today."],
                "picture": None,
                "next_questions": [],
                "cited_chunk_ids": ["chunk.t4_lec_13_01"],
            },
            "sources": [dirty_source],
            "clip": {
                "video_id": "Q8wKr1QDSwg",
                "start": 130,
                "end": 180,
                "title": "Session 13: Weights and WACC",
            },
            "created_at": now.isoformat(),
        }
    )
    parsed = parse_cached_turn(legacy_turn_json)
    assert not hasattr(parsed, "clip")
    assert parsed.sources[0].locator == "Corporate Finance · Session 13"
    assert parsed.sources[0].title == "Weights and WACC"
    assert parsed.sources[0].excerpt is None

    saved = SavedTurn(
        turn_id="cturn.saved123",
        session_id="session.4_13_hurdle_rates_weights_and_wacc",
        step=2,
        kind="ask",
        question="Why market value weights?",
        answer={
            "answer": {
                "moves": [],
                "say": ["Market value reflects what raising money costs today."],
                "picture": None,
                "next_questions": [],
                "cited_chunk_ids": ["chunk.t4_lec_13_01"],
            },
            "sources": [dirty_source],
        },
        model_call_id=None,
        client_turn_id="client-2",
        created_at=now,
    )
    turn = as_turn(saved)
    assert turn.sources[0].locator == "Corporate Finance · Session 13"
    assert turn.sources[0].excerpt is None


def test_wording_tidy_strips_youtube_timestamps_and_extra_pointers() -> None:
    cleaned = tidy("Watch the clip at ~02:15-03:00 on youtu.be/Q8wKr1QDSwg or see the extras for also in this lecture.")
    for forbidden in ("youtu.be", "youtube", "02:15", "watch the clip", "see the extras", "also in this lecture"):
        assert forbidden not in cleaned.lower(), cleaned


def test_session13_ocr_backfill_invariants() -> None:
    raw = SESSION13_PATH.read_text(encoding="utf-8")
    markers = re.findall(r"<!-- page (\d+) -->", raw)
    assert markers == [str(n) for n in range(1, 14)]

    pages = re.split(r"<!-- page \d+ -->", raw)[1:]
    assert len(pages) == 13
    dirty_ocr_re = re.compile(r"[\ue000-\uf8ff\ufffd\xad]|[A-Za-z]![A-Za-z]|~~[^~]+~~|[a-z]J[a-z]")
    dirty_br_re = re.compile(r"<br\b", re.I)
    passed_excerpts = 0
    for idx, page in enumerate(pages, start=1):
        alnum = sum(ch.isalnum() for ch in page)
        assert alnum >= 60, f"session13.md page {idx} has only {alnum} alnum chars"
        assert dirty_ocr_re.search(page) is None and dirty_br_re.search(page) is None, (
            f"session13.md page {idx} contains dirty OCR token"
        )
        if clean_excerpt(page, "slide") is not None:
            passed_excerpts += 1

    assert passed_excerpts >= 9, f"Expected >= 9 clean excerpts in session13.md, got {passed_excerpts}"
    for key_fact in ("7.81%", "8.52%", "3.75%", "36.1%", "2.40%", "11.58%", "12.15%", "12.42%", "10.30%"):
        assert key_fact in raw, f"Missing audited 4_13 figure {key_fact} in session13.md"
