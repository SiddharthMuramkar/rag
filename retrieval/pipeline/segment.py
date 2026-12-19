"""Stage 2 (Segment): slide-bounded, topic-bounded, and sheet-bounded segmentation (§7.2)."""

import re
from collections.abc import Sequence
from pathlib import Path

from retrieval.pipeline.models import AcquiredDocument, PipelineDropError, RawSegment, StageReport

_PAGE_SPLIT_RE = re.compile(r"<!--\s*page\s+(\d+)\s*-->", re.IGNORECASE)
_TIMESTAMP_LINE_RE = re.compile(r"\[(\d{1,2}:\d{2}(?::\d{2})?)\]")
_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+")
_DISCOURSE_RE = re.compile(
    r"\b(?:now let's|so let's|let's talk about|let's look at|next let's|to summarize|in summary|"
    r"one final point|second,|third,|finally,)\b",
    re.IGNORECASE,
)
_SLUG_SAFE_RE = re.compile(r"[^a-z0-9]+")


def _clean_slide_text(text: str) -> str:
    lines = [line.rstrip() for line in text.strip().splitlines()]
    # Remove isolated page-number footers and repeated author watermarks without losing content.
    kept = [line for line in lines if line.strip() not in {"Aswath Damodaran", ""} or line == ""]
    cleaned = re.sub(r"\n{3,}", "\n\n", "\n".join(kept)).strip()
    return cleaned


def _format_mmss(seconds: int) -> str:
    secs = max(0, int(seconds))
    mins, rem = divmod(secs, 60)
    return f"{mins:02d}:{rem:02d}"


def _make_chunk_id(source_id: str, suffix: str) -> str:
    base = source_id.removeprefix("src.")
    safe_base = _SLUG_SAFE_RE.sub("_", base.lower()).strip("_")[:80]
    safe_suffix = _SLUG_SAFE_RE.sub("_", suffix.lower()).strip("_")[:30]
    return f"chunk.{safe_base}.{safe_suffix}"[:120]


def _segment_slides_or_posts(doc: AcquiredDocument) -> list[RawSegment]:
    parts = _PAGE_SPLIT_RE.split(doc.raw_text)
    pages: list[tuple[int, str]] = []
    if len(parts) == 1:
        cleaned = _clean_slide_text(doc.raw_text)
        if cleaned:
            pages.append((1, cleaned))
    else:
        for idx in range(1, len(parts), 2):
            page_num = int(parts[idx])
            body = _clean_slide_text(parts[idx + 1] if idx + 1 < len(parts) else "")
            if body:
                pages.append((page_num, body))

    if not pages:
        return []

    # Merge tiny cover/divider slides (< 90 chars) into the next slide so no text is silently dropped.
    merged: list[tuple[int, int, str]] = []
    pending_start: int | None = None
    pending_text: list[str] = []
    for page_num, body in pages:
        if len(body) < 90:
            if pending_start is None:
                pending_start = page_num
            pending_text.append(body)
            continue
        if pending_start is not None:
            combined = "\n\n".join([*pending_text, body])
            merged.append((pending_start, page_num, combined))
            pending_start = None
            pending_text = []
        else:
            merged.append((page_num, page_num, body))

    if pending_start is not None:
        tail = "\n\n".join(pending_text)
        if merged:
            s_start, _, prev_body = merged[-1]
            merged[-1] = (s_start, pages[-1][0], f"{prev_body}\n\n{tail}")
        else:
            merged.append((pending_start, pages[-1][0], tail))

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
                session_id=doc.session_id,
                default_concept_ids=list(doc.default_concept_ids),
                title=heading,
                locator=f"{doc.source_path} · {page_label}",
                text=body,
            )
        )
    return segments


_MAX_LECTURE_SEGMENT_CHARS = 1600


def _split_word_windows(text: str) -> list[str]:
    """Split punctuation-sparse or run-on transcript prose into bounded discourse/word windows."""
    words = text.split()
    if not words:
        return []
    units: list[str] = []
    buf: list[str] = []
    for word in words:
        buf.append(word)
        joined = " ".join(buf)
        if len(joined) >= 1050 and _DISCOURSE_RE.search(" ".join(buf[-5:])):
            units.append(joined)
            buf = []
        elif len(joined) >= 1350:
            units.append(joined)
            buf = []
    if buf:
        tail = " ".join(buf)
        if units and len(tail) < 250 and len(units[-1]) + 1 + len(tail) <= _MAX_LECTURE_SEGMENT_CHARS:
            units[-1] = f"{units[-1]} {tail}"
        else:
            units.append(tail)
    return units


def _split_transcript_units(text: str) -> list[str]:
    sentences = [s.strip() for s in _SENTENCE_SPLIT_RE.split(text.strip()) if s.strip()]
    if len(sentences) <= 1:
        # Auto-generated transcripts often omit periods; split on discourse markers or word windows.
        return _split_word_windows(text)

    chunks: list[str] = []
    current: list[str] = []
    cur_len = 0
    for sentence in sentences:
        hits_topic_shift = cur_len >= 750 and bool(_DISCOURSE_RE.search(sentence[:80]))
        exceeds_soft_max = cur_len > 0 and cur_len + len(sentence) > 1400
        if hits_topic_shift or exceeds_soft_max:
            chunks.append(" ".join(current))
            current = [sentence]
            cur_len = len(sentence)
        else:
            current.append(sentence)
            cur_len += len(sentence) + 1
    if current:
        if chunks and cur_len < 250:
            chunks[-1] = f"{chunks[-1]} {' '.join(current)}"
        else:
            chunks.append(" ".join(current))
    return chunks


def _segment_lecture(doc: AcquiredDocument) -> list[RawSegment]:
    units = _split_transcript_units(doc.raw_text)
    if not units:
        return []
    expanded: list[tuple[str, str]] = []
    for idx, unit in enumerate(units, start=1):
        parts = _split_word_windows(unit) if len(unit) > _MAX_LECTURE_SEGMENT_CHARS else [unit]
        for sub_idx, part in enumerate(parts, start=1):
            suffix = f"s{idx:02d}" if sub_idx == 1 else f"s{idx:02d}_p{sub_idx:02d}"
            expanded.append((suffix, part))

    total_chars = max(1, sum(len(part) for _, part in expanded))
    duration = doc.duration_seconds or max(60, int(total_chars / 15))
    cursor = 0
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
                source_kind="lecture",
                track_id=doc.track_id,
                module_id=doc.module_id,
                session_id=doc.session_id,
                default_concept_ids=list(doc.default_concept_ids),
                title=doc.title,
                locator=f"{doc.title} · {window}{yt}",
                text=part,
            )
        )
    return segments


def _segment_sheet(doc: AcquiredDocument) -> list[RawSegment]:
    entries = doc.sheet_entries or []
    return [
        RawSegment(
            chunk_id=_make_chunk_id(doc.source_id, str(entry["key"])),
            source_id=doc.source_id,
            source_kind="sheet",
            track_id=doc.track_id,
            module_id=doc.module_id,
            session_id=doc.session_id,
            default_concept_ids=list(doc.default_concept_ids),
            title=str(entry["title"]),
            locator=str(entry["locator"]),
            text=str(entry["text"]),
        )
        for entry in entries
    ]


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
        elif doc.source_kind == "lecture":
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
