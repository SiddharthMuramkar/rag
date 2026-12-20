"""Per-Class corpus coverage ratchet: Class 1 strict gate + Classes 2-7 non-regression baseline."""

from __future__ import annotations

import hashlib
import json
import re
from collections import defaultdict
from collections.abc import Sequence
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from retrieval.pipeline.models import AcquiredDocument, PipelineDropError
from retrieval.pipeline.sources import _assert_allowed_source_path

DEFAULT_COVERAGE_BASELINE_PATH = Path(__file__).resolve().parent / "corpus_coverage_baseline.json"

_PAGE_SPLIT_RE = re.compile(r"<!--\s*page\s+(\d+)\s*-->", re.IGNORECASE)
_SKIP_PAGE_TAG_RE = re.compile(r"<!--\s*(?:cover|decorative)\s*-->", re.IGNORECASE)
_HTML_COMMENT_RE = re.compile(r"<!--.*?-->", re.DOTALL)
_TIMESTAMP_RE = re.compile(r"\[\d{1,2}:\d{2}(?::\d{2})?\]")
_WORD_RE = re.compile(r"[A-Za-z0-9']+")
_SENT_PUNCT_RE = re.compile(r"[.!?]")

_ASR_BLOCKLIST: tuple[re.Pattern[str], ...] = (
    re.compile(r"\blibrarie\b", re.IGNORECASE),
    re.compile(r"\bcurrent\s+librar(?:y|ies|ie)\b", re.IGNORECASE),
    re.compile(r"\bcap(?:e|a)x\s+ex\b", re.IGNORECASE),
    re.compile(r"\be\s+bit\s+da\b", re.IGNORECASE),
    re.compile(r"\bdamo\s+daran\b", re.IGNORECASE),
    re.compile(r"\bdamadoran\b", re.IGNORECASE),
    re.compile(r"\bpelican\b", re.IGNORECASE),
    re.compile(r"\bnordstrum\b", re.IGNORECASE),
    re.compile(r"\bam\s+jen\b", re.IGNORECASE),
    re.compile(r"\bgap\s+accounting\b", re.IGNORECASE),
    re.compile(r"\boperating\s+leashes\b", re.IGNORECASE),
    re.compile(r"\bdeferred\s+avenue\b", re.IGNORECASE),
    re.compile(r"\bcash\s+flower\b", re.IGNORECASE),
)

_MIN_SLIDE_ALNUM = 60
_MIN_PUNCT_PER_100W = 0.4
_MAX_RUNON_WORDS = 250
_EXPECTED_CORE_TRANSCRIPTS = 163


class TrackCoverageMetrics(BaseModel):
    """Measured slide extraction, transcript punctuation, and ASR quality for one Damodaran Class."""

    model_config = ConfigDict(extra="forbid")

    track_id: str
    mode: Literal["strict", "pending"]
    slide_docs: int = Field(ge=0)
    slide_pages: int = Field(ge=0)
    empty_slide_pages: int = Field(ge=0)
    transcript_docs: int = Field(ge=0)
    unpunctuated_transcripts: int = Field(ge=0)
    asr_blocklist_hits: int = Field(ge=0)


class CorpusCoverageReport(BaseModel):
    """Aggregate coverage report validated against corpus_coverage_baseline.json."""

    model_config = ConfigDict(extra="forbid")

    unique_core_transcripts: int = Field(ge=0)
    total_lab_guides: int = Field(ge=0)
    tracks: dict[str, TrackCoverageMetrics]


def count_slide_pages(raw_text: str) -> tuple[int, int]:
    """Return (total_pages, empty_untagged_pages) for one slide deck markdown document."""
    parts = _PAGE_SPLIT_RE.split(raw_text)
    if len(parts) == 1:
        if _SKIP_PAGE_TAG_RE.search(raw_text):
            return 1, 0
        body = _HTML_COMMENT_RE.sub("", raw_text)
        alnum = sum(ch.isalnum() for ch in body)
        return 1, (1 if alnum < _MIN_SLIDE_ALNUM else 0)

    total = 0
    empty = 0
    for idx in range(1, len(parts), 2):
        raw_body = parts[idx + 1] if idx + 1 < len(parts) else ""
        total += 1
        if _SKIP_PAGE_TAG_RE.search(raw_body):
            continue
        body = _HTML_COMMENT_RE.sub("", raw_body)
        alnum = sum(ch.isalnum() for ch in body)
        if alnum < _MIN_SLIDE_ALNUM:
            empty += 1
    return total, empty


def transcript_punctuation_metrics(raw_text: str) -> tuple[float, int]:
    """Return (sentence_punct_per_100_words, max_runon_words) on timestamp-stripped transcript prose."""
    cleaned = _TIMESTAMP_RE.sub(" ", raw_text)
    words = _WORD_RE.findall(cleaned)
    word_count = max(1, len(words))
    punct_count = len(_SENT_PUNCT_RE.findall(cleaned))
    punct_per_100w = (punct_count * 100.0) / word_count
    segments = re.split(r"[.!?]+", cleaned)
    max_runon = max((len(_WORD_RE.findall(seg)) for seg in segments), default=0)
    return punct_per_100w, max_runon


def count_asr_blocklist_hits(raw_text: str) -> int:
    """Count known ASR corruption patterns in transcript text."""
    return sum(len(pat.findall(raw_text)) for pat in _ASR_BLOCKLIST)


def verify_corpus_coverage(
    repo_root: Path,
    docs: Sequence[AcquiredDocument],
    *,
    baseline_path: Path = DEFAULT_COVERAGE_BASELINE_PATH,
) -> CorpusCoverageReport:
    """Enforce global 163-transcript uniqueness, Class 1 strict gates, and Classes 2-7 non-regression ratchet."""
    _ = repo_root
    baseline_raw = json.loads(baseline_path.read_text(encoding="utf-8"))
    track_baselines: dict[str, dict[str, int | str]] = baseline_raw["tracks"]

    lecture_hashes: dict[str, str] = {}
    lab_guides = 0
    by_track_slides: dict[str, list[AcquiredDocument]] = defaultdict(list)
    by_track_lectures: dict[str, list[AcquiredDocument]] = defaultdict(list)

    for doc in docs:
        try:
            _assert_allowed_source_path(doc.source_path)
        except ValueError as exc:
            raise PipelineDropError(str(exc)) from exc
        if doc.source_kind == "slide":
            by_track_slides[doc.track_id].append(doc)
        elif doc.source_kind == "lecture":
            by_track_lectures[doc.track_id].append(doc)
            digest = hashlib.sha256(doc.raw_text.strip().encode("utf-8")).hexdigest()
            if digest in lecture_hashes:
                raise PipelineDropError(
                    f"Duplicate core transcript content: {doc.source_path} duplicates {lecture_hashes[digest]}"
                )
            lecture_hashes[digest] = doc.source_path
        elif doc.source_kind == "lab_guide":
            lab_guides += 1

    if len(lecture_hashes) != _EXPECTED_CORE_TRANSCRIPTS:
        raise PipelineDropError(
            f"Expected {_EXPECTED_CORE_TRANSCRIPTS} unique core transcripts, got {len(lecture_hashes)}"
        )

    track_reports: dict[str, TrackCoverageMetrics] = {}
    for track_id, base in track_baselines.items():
        mode: Literal["strict", "pending"] = "strict" if base["mode"] == "strict" else "pending"
        slides = by_track_slides.get(track_id, [])
        lectures = by_track_lectures.get(track_id, [])

        slide_pages = 0
        empty_slide_pages = 0
        for sdoc in slides:
            pages, empty = count_slide_pages(sdoc.raw_text)
            slide_pages += pages
            empty_slide_pages += empty

        unpunctuated = 0
        asr_hits = 0
        for ldoc in lectures:
            p100, max_runon = transcript_punctuation_metrics(ldoc.raw_text)
            if p100 < _MIN_PUNCT_PER_100W or max_runon > _MAX_RUNON_WORDS:
                unpunctuated += 1
            asr_hits += count_asr_blocklist_hits(ldoc.raw_text)

        metrics = TrackCoverageMetrics(
            track_id=track_id,
            mode=mode,
            slide_docs=len(slides),
            slide_pages=slide_pages,
            empty_slide_pages=empty_slide_pages,
            transcript_docs=len(lectures),
            unpunctuated_transcripts=unpunctuated,
            asr_blocklist_hits=asr_hits,
        )
        track_reports[track_id] = metrics

        if mode == "strict":
            if empty_slide_pages > 0:
                raise PipelineDropError(
                    f"Strict track {track_id} failed coverage: empty_slide_pages={empty_slide_pages} (expected 0)"
                )
            if unpunctuated > 0:
                raise PipelineDropError(
                    f"Strict track {track_id} failed coverage: unpunctuated_transcripts={unpunctuated} (expected 0)"
                )
            if asr_hits > 0:
                raise PipelineDropError(
                    f"Strict track {track_id} failed coverage: asr_blocklist hits={asr_hits} (expected 0)"
                )
        else:
            max_empty = int(base["empty_slide_pages"])
            max_unpunct = int(base["unpunctuated_transcripts"])
            if empty_slide_pages > max_empty:
                raise PipelineDropError(
                    f"Pending track {track_id} coverage regression: "
                    f"empty_slide_pages={empty_slide_pages} > baseline={max_empty}"
                )
            if unpunctuated > max_unpunct:
                raise PipelineDropError(
                    f"Pending track {track_id} coverage regression: "
                    f"unpunctuated_transcripts={unpunctuated} > baseline={max_unpunct}"
                )

    return CorpusCoverageReport(
        unique_core_transcripts=len(lecture_hashes),
        total_lab_guides=lab_guides,
        tracks=track_reports,
    )
