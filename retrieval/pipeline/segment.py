"""Stage 2 (Segment): slide-bounded, overlapping-transcript, and multi-session sheet segmentation (§7.2)."""

import re
from collections.abc import Sequence
from pathlib import Path

from retrieval.pipeline.chunking import (
    MAX_LECTURE_SEGMENT_CHARS,
    extract_slide_pages,
    split_transcript_units,
    split_word_windows,
)
from retrieval.pipeline.models import AcquiredDocument, PipelineDropError, RawSegment, StageReport

_TIMESTAMP_LINE_RE = re.compile(r"\[(\d{1,2}:\d{2}(?::\d{2})?)\]")
_SLUG_SAFE_RE = re.compile(r"[^a-z0-9]+")


def _format_mmss(seconds: int) -> str:
    secs = max(0, int(seconds))
    mins, rem = divmod(secs, 60)
    return f"{mins:02d}:{rem:02d}"


def _make_chunk_id(source_id: str, suffix: str) -> str:
    base = source_id.removeprefix("src.")
    safe_base = _SLUG_SAFE_RE.sub("_", base.lower()).strip("_")[:80]
    safe_suffix = _SLUG_SAFE_RE.sub("_", suffix.lower()).strip("_")[:30]
    return f"chunk.{safe_base}.{safe_suffix}"[:120]


def _doc_session_ids(doc: AcquiredDocument) -> list[str]:
    if doc.session_ids:
        return list(doc.session_ids)
    return [doc.session_id] if doc.session_id else []


def _segment_slides_or_posts(doc: AcquiredDocument) -> list[RawSegment]:
    merged = extract_slide_pages(doc.raw_text)
    if not merged:
        return []
    session_ids = _doc_session_ids(doc)
    segments: list[RawSegment] = []
    unit_word = "Slide" if doc.source_kind == "slide" else "Page"
    for start_p, end_p, body in merged:
        heading = doc.title
        for line in body.splitlines():
            if line.strip().startswith("# "):
                heading = line.strip()[2:].strip()
                break
        page_label = f"{unit_word} {start_p}" if start_p == end_p else f"{unit_word}s {start_p}-{end_p}"
        suffix = f"p{start_p:02d}" if start_p == end_p else f"p{start_p:02d}_{end_p:02d}"
        segments.append(
            RawSegment(
                chunk_id=_make_chunk_id(doc.source_id, suffix),
                source_id=doc.source_id,
                source_kind=doc.source_kind,
                track_id=doc.track_id,
                module_id=doc.module_id,
                session_id=doc.session_id or (session_ids[0] if session_ids else None),
                session_ids=session_ids,
                default_concept_ids=list(doc.default_concept_ids),
                pedagogical_rung=doc.pedagogical_rung,
                title=heading,
                locator=f"{doc.source_path} · {page_label}",
                text=body,
            )
        )
    return segments


def _segment_lecture(doc: AcquiredDocument) -> list[RawSegment]:
    units = split_transcript_units(doc.raw_text)
    if not units:
        return []
    expanded: list[tuple[str, str]] = []
    for idx, unit in enumerate(units, start=1):
        parts = split_word_windows(unit) if len(unit) > MAX_LECTURE_SEGMENT_CHARS else [unit]
        for sub_idx, part in enumerate(parts, start=1):
            suffix = f"s{idx:02d}" if sub_idx == 1 else f"s{idx:02d}_p{sub_idx:02d}"
            expanded.append((suffix, part))

    total_chars = max(1, sum(len(part) for _, part in expanded))
    duration = doc.duration_seconds or max(60, int(total_chars / 15))
    cursor = 0
    session_ids = _doc_session_ids(doc)
    segments: list[RawSegment] = []

    for suffix, part in expanded:
        explicit_ts = _TIMESTAMP_LINE_RE.findall(part)
        start_sec = int(duration * (cursor / total_chars))
        cursor += len(part)
        end_sec = int(duration * (cursor / total_chars))
        if explicit_ts:
            window = f"{explicit_ts[0]}-{explicit_ts[-1]}"
        else:
            window = f"~{_format_mmss(start_sec)}-{_format_mmss(end_sec)}"
        yt = f" · https://youtu.be/{doc.video_id}?t={start_sec}" if doc.video_id else ""
        segments.append(
            RawSegment(
                chunk_id=_make_chunk_id(doc.source_id, suffix),
                source_id=doc.source_id,
                source_kind=doc.source_kind,
                track_id=doc.track_id,
                module_id=doc.module_id,
                session_id=doc.session_id or (session_ids[0] if session_ids else None),
                session_ids=session_ids,
                default_concept_ids=list(doc.default_concept_ids),
                pedagogical_rung=doc.pedagogical_rung,
                title=doc.title,
                locator=f"{doc.title} · {window}{yt}",
                text=part,
            )
        )
    return segments


def _segment_sheet(doc: AcquiredDocument) -> list[RawSegment]:
    entries = doc.sheet_entries or []
    segments: list[RawSegment] = []
    for entry in entries:
        entry_sessions = list(entry.get("session_ids") or _doc_session_ids(doc))
        entry_concepts = list(entry.get("default_concept_ids") or doc.default_concept_ids)
        segments.append(
            RawSegment(
                chunk_id=_make_chunk_id(doc.source_id, str(entry["key"])),
                source_id=doc.source_id,
                source_kind="sheet",
                track_id=doc.track_id,
                module_id=doc.module_id,
                session_id=entry_sessions[0] if entry_sessions else doc.session_id,
                session_ids=entry_sessions,
                default_concept_ids=entry_concepts,
                pedagogical_rung="exhibit",
                title=str(entry["title"]),
                locator=str(entry["locator"]),
                text=str(entry["text"]),
            )
        )
    return segments


def segment_documents(
    docs: Sequence[AcquiredDocument],
    out_dir: Path,
) -> tuple[list[RawSegment], StageReport]:
    """Segment every acquired document into semantically coherent RawSegments and write 02_segmented.jsonl."""
    if not docs:
        raise PipelineDropError("Segment stage received 0 documents.")
    segments: list[RawSegment] = []
    seen_ids: set[str] = set()

    for doc in docs:
        if doc.source_kind == "sheet":
            doc_segments = _segment_sheet(doc)
        elif doc.source_kind == "lecture" or (doc.source_kind == "lab_guide" and doc.guide_format == "webcast"):
            doc_segments = _segment_lecture(doc)
        else:
            doc_segments = _segment_slides_or_posts(doc)

        if not doc_segments:
            raise PipelineDropError(f"Segment stage silently dropped document {doc.source_id} ({doc.source_path})")

        for seg in doc_segments:
            if seg.chunk_id in seen_ids:
                raise PipelineDropError(f"Duplicate chunk_id generated: {seg.chunk_id}")
            seen_ids.add(seg.chunk_id)
            segments.append(seg)

    out_dir.mkdir(parents=True, exist_ok=True)
    artifact = out_dir / "02_segmented.jsonl"
    artifact.write_text("\n".join(s.model_dump_json() for s in segments) + "\n", encoding="utf-8")
    report = StageReport(
        stage="segment",
        in_count=len(docs),
        out_count=len(segments),
        skipped_count=0,
        skipped=[],
        artifact_path=str(artifact),
    )
    (out_dir / "02_segmented.stats.json").write_text(report.model_dump_json(indent=2) + "\n", encoding="utf-8")
    return segments, report
