"""Finds what the professor said about a question: this lesson first, then this course, then earlier courses."""

from __future__ import annotations

import logging
import re
from collections.abc import Sequence
from dataclasses import dataclass

from classroom.library import content_words
from core.domain import Chunk, Hit, Query, SessionId, SourceKind, SourceRef, TrackId
from retrieval.ports import RetrievalPort
from retrieval.service import RetrievalService, SessionScopedRetrieval

_LOGGER = logging.getLogger(__name__)
SPOKEN_OR_SHOWN: list[SourceKind] = ["lecture", "slide"]  # raw tables of company figures only confuse a beginner
MAX_PASSAGES = 3
MAX_PASSAGE_CHARS = 420
_SHORT_QUESTION = 3  # words; "why?" alone finds nothing, so the step's title is searched with it
_LECTURE_NUMBER = re.compile(r"^(?:Chapter/)?Session\s+\w+(?:\s*\(of \d+\))?\s*:\s*")
_SLIDES = re.compile(r"\bslides?\s+\d+(?:-\d+)?", re.I)
_THOUSANDS = re.compile(r"(-?)\$\s*(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(?:\(in\s+)?thousands?\)?", re.I)
_SIZES = ((1e12, "T", 2), (1e9, "B", 2), (1e6, "M", 1))


@dataclass(frozen=True)
class Passage:
    """A short extract from a lecture, slide or guide, with where it came from."""

    source: SourceRef
    text: str


@dataclass(frozen=True)
class SearchScope:
    """Where a learner's questions may be answered from, nearest first."""

    session_id: SessionId
    track_id: TrackId
    earlier_track_ids: Sequence[TrackId] = ()


def _shorten(text: str) -> str:
    flat = " ".join(text.split())
    if len(flat) <= MAX_PASSAGE_CHARS:
        return flat
    return flat[:MAX_PASSAGE_CHARS].rsplit(" ", 1)[0] + "…"


def _money(match: re.Match[str]) -> str:
    dollars = float(match[2].replace(",", "")) * 1000
    for size, letter, digits in _SIZES:
        if dollars >= size:
            return f"{match[1]}${dollars / size:.{digits}f}{letter}"
    return f"{match[1]}${dollars:,.0f}"


def readable_money(text: str) -> str:
    """Company reports count in thousands. "$924,745 thousand" becomes "$924.7M", so the tutor can't misread it."""
    return _THOUSANDS.sub(_money, text)


def _readable_title(chunk: Chunk) -> str:
    """A source's name as a person would say it. The stored one is made of file paths, timestamps and links."""
    if chunk.source_kind == "lecture":
        return _LECTURE_NUMBER.sub("", chunk.locator.split(" · ")[0]).strip() or "The professor's lecture"
    if chunk.source_kind == "slide":
        slides = _SLIDES.search(chunk.locator)
        return f"The professor's slides, {slides.group().lower()}" if slides else "The professor's slides"
    return "The professor's notes"


def _as_passage(hit: Hit) -> Passage:
    chunk = hit.chunk
    source = SourceRef(
        chunk_id=chunk.chunk_id,
        source_id=chunk.source_id,
        source_kind=chunk.source_kind,
        locator=chunk.locator,
        title=_readable_title(chunk),
    )
    return Passage(source=source, text=_shorten(readable_money(chunk.text)))


def _search(retrieval: RetrievalPort, query: Query, *, then: list[TrackId]) -> list[Hit]:
    """Search where the query says, and in these courses when there is nothing there."""
    if then and hasattr(retrieval, "search_with_trace"):  # the real search widens by itself, in one go
        return list(retrieval.search_with_trace(query, widen_tracks=then).hits)
    found = retrieval.search(query)
    if found or not then:
        return found
    return retrieval.search(query.model_copy(update={"session_ids": None, "tracks": then}))


def find_passages(retrieval: RetrievalPort, question: str, scope: SearchScope, *, about: str = "") -> list[Passage]:
    """Search the course for a question. A search that fails finds nothing; it never stops the reply."""
    query = question.strip()
    if about and len(content_words(query)) < _SHORT_QUESTION:
        query = f"{query} {about}".strip()
    if not content_words(query):
        return []
    if isinstance(retrieval, RetrievalService):
        retrieval = SessionScopedRetrieval(retrieval, scope.session_id)  # the search log then names the lesson
    earlier = list(scope.earlier_track_ids)
    try:
        here = Query(text=query, session_ids=[scope.session_id], source_kinds=SPOKEN_OR_SHOWN, k=MAX_PASSAGES)
        hits = _search(retrieval, here, then=[scope.track_id])
        if not hits and earlier:
            before = Query(text=query, tracks=earlier, source_kinds=SPOKEN_OR_SHOWN, k=MAX_PASSAGES)
            hits = _search(retrieval, before, then=[])
    except Exception:
        _LOGGER.exception("CLASSROOM_SEARCH_FAILED: answering without passages for session=%s", scope.session_id)
        return []
    return [_as_passage(hit) for hit in hits[:MAX_PASSAGES]]
