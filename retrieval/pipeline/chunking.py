"""Chunking helpers: 700-900 char overlapping transcript windows and 1-slide-per-chunk page parsing."""

from __future__ import annotations

import re

_PAGE_SPLIT_RE = re.compile(r"<!--\s*page\s+(\d+)\s*-->", re.IGNORECASE)
_SKIP_PAGE_TAG_RE = re.compile(r"<!--\s*(?:cover|decorative)\s*-->", re.IGNORECASE)
_HTML_COMMENT_RE = re.compile(r"<!--.*?-->", re.DOTALL)
_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+")
_DISCOURSE_RE = re.compile(
    r"\b(?:now let's|so let's|let's talk about|let's look at|next let's|to summarize|in summary|"
    r"one final point|second,|third,|finally,)\b",
    re.IGNORECASE,
)

MAX_LECTURE_SEGMENT_CHARS = 1600
_TARGET_MIN_CHARS = 700
_TARGET_MAX_CHARS = 900
_OVERLAP_TARGET_CHARS = 120
_OVERLAP_MAX_CHARS = 260
_MIN_SUBSTANTIVE_SLIDE_ALNUM = 60


def clean_slide_text(text: str) -> str:
    """Strip HTML comments and repeated author footers while preserving slide prose and tables."""
    without_comments = _HTML_COMMENT_RE.sub("", text)
    lines = [line.rstrip() for line in without_comments.strip().splitlines()]
    kept = [line for line in lines if line.strip() not in {"Aswath Damodaran", ""} or line == ""]
    return re.sub(r"\n{3,}", "\n\n", "\n".join(kept)).strip()


def extract_slide_pages(raw_text: str) -> list[tuple[int, int, str]]:
    """Parse page-delimited markdown into 1-slide-per-chunk tuples, skipping explicit cover/decorative pages."""
    parts = _PAGE_SPLIT_RE.split(raw_text)
    pages: list[tuple[int, str]] = []
    if len(parts) == 1:
        if not _SKIP_PAGE_TAG_RE.search(raw_text):
            cleaned = clean_slide_text(raw_text)
            if cleaned:
                pages.append((1, cleaned))
    else:
        for idx in range(1, len(parts), 2):
            page_num = int(parts[idx])
            raw_body = parts[idx + 1] if idx + 1 < len(parts) else ""
            if _SKIP_PAGE_TAG_RE.search(raw_body):
                continue
            body = clean_slide_text(raw_body)
            if body:
                pages.append((page_num, body))

    if not pages:
        return []

    merged: list[tuple[int, int, str]] = []
    pending_start: int | None = None
    pending_text: list[str] = []
    for page_num, body in pages:
        alnum_count = sum(ch.isalnum() for ch in body)
        if alnum_count < _MIN_SUBSTANTIVE_SLIDE_ALNUM:
            if pending_start is None:
                pending_start = page_num
            pending_text.append(body)
            continue
        if pending_start is not None:
            merged.append((pending_start, page_num, "\n\n".join([*pending_text, body])))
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
    return merged


def _select_word_overlap(words: list[str]) -> list[str]:
    if len(words) <= 4:
        return []
    overlap: list[str] = []
    total = 0
    max_take = max(1, len(words) // 3)
    for word in reversed(words):
        if len(overlap) >= max_take:
            break
        add = len(word) + (1 if overlap else 0)
        if overlap and total + add > 160:
            break
        overlap.append(word)
        total += add
        if total >= _OVERLAP_TARGET_CHARS:
            break
    overlap.reverse()
    return overlap


def split_word_windows(text: str) -> list[str]:
    """Split punctuation-sparse or run-on transcript prose into ~850-char overlapping word windows."""
    words = text.split()
    if not words:
        return []
    units: list[str] = []
    buf: list[str] = []
    overlap_len = 0
    for word in words:
        buf.append(word)
        joined = " ".join(buf)
        has_new = len(buf) > overlap_len
        if has_new and len(joined) >= _TARGET_MIN_CHARS and _DISCOURSE_RE.search(" ".join(buf[-5:])):
            units.append(joined)
            overlap = _select_word_overlap(buf)
            buf = list(overlap)
            overlap_len = len(overlap)
        elif has_new and len(joined) >= _TARGET_MAX_CHARS:
            units.append(joined)
            overlap = _select_word_overlap(buf)
            buf = list(overlap)
            overlap_len = len(overlap)
    if len(buf) > overlap_len:
        new_tail = " ".join(buf[overlap_len:])
        if units and len(new_tail) < 220 and len(units[-1]) + 1 + len(new_tail) <= 1150:
            units[-1] = f"{units[-1]} {new_tail}"
        else:
            units.append(" ".join(buf))
    return units


def _select_sentence_overlap(sentences: list[str]) -> list[str]:
    if not sentences:
        return []
    if len(sentences[-1]) > _OVERLAP_MAX_CHARS:
        return []
    overlap: list[str] = []
    total = 0
    for sent in reversed(sentences):
        add = len(sent) + (1 if overlap else 0)
        if overlap and total + add > _OVERLAP_MAX_CHARS:
            break
        if not overlap and add > _OVERLAP_MAX_CHARS:
            break
        overlap.append(sent)
        total += add
        if total >= _OVERLAP_TARGET_CHARS:
            break
    overlap.reverse()
    return overlap


def split_transcript_units(text: str) -> list[str]:
    """Split punctuated transcripts into 700-900 char sentence-bounded chunks with ~120-char overlap."""
    sentences = [s.strip() for s in _SENTENCE_SPLIT_RE.split(text.strip()) if s.strip()]
    if len(sentences) <= 1:
        return split_word_windows(text)

    chunks: list[str] = []
    current: list[str] = []
    overlap_count = 0

    for sentence in sentences:
        cur_len = sum(len(s) for s in current) + max(0, len(current) - 1)
        has_new = len(current) > overlap_count

        if len(sentence) > MAX_LECTURE_SEGMENT_CHARS:
            if has_new:
                chunks.append(" ".join(current))
            chunks.append(sentence)
            current = []
            overlap_count = 0
            continue

        hits_topic_shift = has_new and cur_len >= _TARGET_MIN_CHARS and bool(_DISCOURSE_RE.search(sentence[:80]))
        exceeds_target = (
            has_new and (cur_len + 1 + len(sentence) > _TARGET_MAX_CHARS) and (cur_len >= 650 or len(sentence) > 450)
        )
        if hits_topic_shift or exceeds_target:
            chunks.append(" ".join(current))
            overlap = _select_sentence_overlap(current)
            # Keep overlap from pushing the next chunk far past target when paired with a long sentence.
            while overlap and sum(len(s) for s in overlap) + len(overlap) + len(sentence) > _TARGET_MAX_CHARS + 80:
                overlap.pop(0)
            current = [*overlap, sentence]
            overlap_count = len(overlap)
        else:
            current.append(sentence)

    if len(current) > overlap_count:
        new_text = " ".join(current[overlap_count:])
        if chunks and len(new_text) < 220 and len(chunks[-1]) + 1 + len(new_text) <= 1050:
            chunks[-1] = f"{chunks[-1]} {new_text}"
        else:
            chunks.append(" ".join(current))
    return chunks
