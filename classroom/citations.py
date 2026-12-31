"""Zero-reembed citation formatting and deterministic excerpt cleanliness gate (stdlib + core.domain only)."""

from __future__ import annotations

import re

from core.domain import Chunk, SourceKind, SourceRef

MAX_EXCERPT_CHARS = 420
_MIN_SENTENCE_CUT, _MIN_EXCERPT_ALNUM, _ASR_WALL_MIN_CHARS, _ASR_MAX_CHARS_PER_SENTENCE = 240, 45, 120, 260

_TRACK_NAMES: dict[str, str] = {
    "track.1_accounting": "Accounting 101",
    "track.2_statistics": "Statistics 101",
    "track.3_foundations": "Finance Foundations",
    "track.4_corporate_finance": "Corporate Finance",
    "track.5_valuation": "Valuation",
    "track.6_investment_philosophies": "Investment Philosophies",
    "track.7_corporate_life_cycle": "Corporate Life Cycle",
}
_TRACK_NUM_NAMES = {k.split(".")[1][0]: v for k, v in _TRACK_NAMES.items()}
_THOUSANDS = re.compile(r"(-?)\$\s*(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(?:\(in\s+)?thousands?\)?", re.I)
_SIZES = ((1e12, "T", 2), (1e9, "B", 2), (1e6, "M", 1))
_CHUNK_TRACK_RE = re.compile(r"\bchunk\.t([1-7])_")
_PATH_TRACK_RE = re.compile(r"(?:^|/)0([1-7])-[A-Za-z-]+")
_SESSION_NUM_RE = re.compile(r"\b(?:Chapter/)?(?:Session|Class)\s+(\d+[A-Za-z]?)\b", re.I)
_TITLE_PREFIX_RE = re.compile(
    r"^(?:(?:Chapter/)?(?:Session|Class)\s+\w+(?:\s*\(of\s+\d+\))?|Practical\s+Guide)\s*:\s*", re.I
)
_BARE_LOCATOR_RE = re.compile(r"^(?:Slides?|Pages?)\s+\d+(?:\s*[-–]\s*\d+)?$", re.I)
_SLIDE_RANGE_RE = re.compile(r"\bSlides?\s+(\d+(?:\s*[-–]\s*\d+)?)", re.I)
_PAGE_RANGE_RE = re.compile(r"\bPages?\s+(\d+(?:\s*[-–]\s*\d+)?)", re.I)
_URL_OR_PATH_RE = re.compile(r"https?://\S+|youtu\.be/\S+|youtube(?:-nocookie)?\.com\S*|prepared/text/\S+", re.I)
_VIDEO_TS_RE = re.compile(
    r"(?:\[|~)\d{1,2}:\d{2}(?:\s*[-–]\s*\d{1,2}:\d{2})?\]?|\b\d{1,2}:\d{2}\s*[-–]\s*\d{1,2}:\d{2}\b"
)
_DIRTY_OCR_RE = re.compile(r"[\ue000-\uf8ff\ufffd\xad]|[A-Za-z]![A-Za-z]|~~[^~]+~~|[a-z]J[a-z]")
_DIRTY_MARKUP_RE = re.compile(
    r"<(?:br|table|tr|td|th|div|span)\b|https?://|youtu\.be/|youtube(?:-nocookie)?\.com|prepared/text/", re.I
)
_UNDERLINE_RE = re.compile(r"</?u>", re.I)
_MD_LINE_PREFIX_RE = re.compile(r"^\s*(?:#{1,6}\s+|[-*•]\s+)", re.M)
_SENTENCE_END_RE = re.compile(r"[.!?](?=[\"”’')\]*]*(?:\s|$))")
_DEFAULT_TITLES: dict[SourceKind, str] = {
    "lecture": "Prof. Damodaran's lecture",
    "slide": "Prof. Damodaran's slides",
    "sheet": "Course financial exhibit",
    "lab_guide": "Valuation Tools Guide",
    "post": "Prof. Damodaran's article",
}


def readable_money(text: str) -> str:
    """Convert '$924,745 thousand' to '$924.7M' so neither tutor nor citations misread units."""

    def _money(m: re.Match[str]) -> str:
        dollars = float(m[2].replace(",", "")) * 1000
        for size, letter, digits in _SIZES:
            if dollars >= size:
                return f"{m[1]}${dollars / size:.{digits}f}{letter}"
        return f"{m[1]}${dollars:,.0f}"

    return _THOUSANDS.sub(_money, text)


def _course_name(track_id: str | None = None, chunk_id: str = "", locator: str = "") -> str:
    if track_id and track_id in _TRACK_NAMES:
        return _TRACK_NAMES[track_id]
    if m := _CHUNK_TRACK_RE.search(chunk_id) or _PATH_TRACK_RE.search(locator):
        return _TRACK_NUM_NAMES[m.group(1)]
    return next((name for name in _TRACK_NAMES.values() if locator.startswith(name)), "Damodaran Course")


def _strip_noise(text: str) -> str:
    cleaned = _VIDEO_TS_RE.sub("", _URL_OR_PATH_RE.sub("", text))
    return " · ".join(p for p in (part.strip(" ·-–|") for part in cleaned.split("·")) if p)


def _clean_title(raw: str, source_kind: SourceKind) -> str:
    cleaned = _TITLE_PREFIX_RE.sub("", _strip_noise(raw).split(" · ")[0].strip(" -–:|")).strip(" -–:|")
    low = cleaned.lower()
    is_bad = not cleaned or ".json" in low or "!" in cleaned or bool(_BARE_LOCATOR_RE.match(cleaned))
    if is_bad or (source_kind in ("slide", "sheet") and low == "the professor's notes"):
        return _DEFAULT_TITLES[source_kind]
    return cleaned


def extract_chunk_title(chunk: Chunk) -> str:
    """Extract a clean human title from enriched text_for_embedding line 2 ('Title: ...') with safe fallback."""
    for line in chunk.text_for_embedding.splitlines()[:4]:
        if line.startswith("Title:") and (raw := line.removeprefix("Title:").strip()):
            return _clean_title(raw, chunk.source_kind)
    return _clean_title(chunk.locator, chunk.source_kind)


def _format_locator_parts(source_kind: SourceKind, locator: str, course: str, chunk_id: str, title: str) -> str:
    if source_kind == "lecture":
        m = _SESSION_NUM_RE.search(locator)
        return f"{course} · Session {m.group(1)}" if m else f"{course} · Lecture"
    if source_kind == "slide":
        if m := _SLIDE_RANGE_RE.search(locator):
            span = re.sub(r"\s*[-–]\s*", "–", m.group(1))
            return f"{course} · {'Slides' if '–' in span else 'Slide'} {span}"
        return f"{course} · Slides"
    if source_kind == "sheet":
        low = locator.lower()
        if "real_statements.json" in low:
            return f"{course} · {'Session 5A exhibit' if 'adjustments!' in low else 'Company financial statement'}"
        if "damodaran_2026.json" in low:
            return f"{course} · Damodaran Data (2026)"
        clean_sheet = ".json" not in low and "!" not in low and locator.startswith(f"{course} · ")
        return locator if clean_sheet else f"{course} · Course data"
    if source_kind == "lab_guide":
        if m := _PAGE_RANGE_RE.search(locator):
            return f"Practice Guide · Page {re.sub(r'\s*[-–]\s*', '–', m.group(1))}"
        if chunk_id.startswith("chunk.lg_pdf_"):
            return "Practice Guide"
        webcast = (_strip_noise(locator.split(" · ")[0]) or title).removeprefix("Practice Guide ·").strip(" ·-–")
        return f"Practice Guide · {webcast}" if webcast else "Practice Guide"
    return f"{course} · Article"


def format_locator(chunk: Chunk) -> str:
    """Return a clean, non-video, non-filesystem locator for any indexed chunk."""
    course = _course_name(chunk.track_id, chunk.chunk_id, chunk.locator)
    return _format_locator_parts(chunk.source_kind, chunk.locator, course, chunk.chunk_id, extract_chunk_title(chunk))


def clean_excerpt(text: str | None, source_kind: SourceKind) -> str | None:
    """Two-stage deterministic excerpt cleanliness gate; returns None for dirty OCR, raw tables, or lab guides."""
    if not text or source_kind == "lab_guide":
        return None
    raw = _UNDERLINE_RE.sub("", readable_money(text))
    lines = [line.strip() for line in raw.splitlines() if line.strip()]
    is_table = bool(lines) and sum(1 for ln in lines if ln.startswith("|") or ln.count("|") >= 2) / len(lines) > 0.5
    if is_table or _DIRTY_OCR_RE.search(raw) or _DIRTY_MARKUP_RE.search(raw) or _VIDEO_TS_RE.search(raw):
        return None
    flat = " ".join(_MD_LINE_PREFIX_RE.sub("", raw).replace("**", "").replace("`", "").split())
    if sum(ch.isalnum() for ch in flat) < _MIN_EXCERPT_ALNUM:
        return None
    if source_kind == "lecture" and len(flat) >= _ASR_WALL_MIN_CHARS:
        sentences = len(_SENTENCE_END_RE.findall(flat))
        if sentences == 0 or (len(flat) / sentences) > _ASR_MAX_CHARS_PER_SENTENCE:
            return None
    if len(flat) <= MAX_EXCERPT_CHARS:
        return flat
    window = flat[:MAX_EXCERPT_CHARS]
    cut = max((m.end() for m in _SENTENCE_END_RE.finditer(window) if m.end() >= _MIN_SENTENCE_CUT), default=-1)
    if cut != -1:
        return window[:cut].strip()
    return window[: MAX_EXCERPT_CHARS - 1].rsplit(" ", 1)[0].rstrip(",;:- ") + "…"


def build_source_ref(chunk: Chunk) -> SourceRef:
    """Build a clean, non-video SourceRef from an indexed Chunk without re-embedding."""
    return SourceRef(
        chunk_id=chunk.chunk_id,
        source_id=chunk.source_id,
        source_kind=chunk.source_kind,
        locator=format_locator(chunk),
        title=extract_chunk_title(chunk),
        excerpt=clean_excerpt(chunk.text, chunk.source_kind),
    )


def sanitize_source_ref(ref: SourceRef) -> SourceRef:
    """Sanitize a legacy or persisted SourceRef so URLs, timestamps, and paths never reach learners."""
    course = _course_name(chunk_id=ref.chunk_id, locator=ref.locator)
    title = _clean_title(ref.title, ref.source_kind)
    locator = _format_locator_parts(ref.source_kind, ref.locator, course, ref.chunk_id, title)
    excerpt = clean_excerpt(ref.excerpt, ref.source_kind) if ref.excerpt is not None else None
    return ref.model_copy(update={"title": title, "locator": locator, "excerpt": excerpt})
