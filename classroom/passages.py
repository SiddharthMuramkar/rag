"""Finds what the professor said about a question: this lesson first, then this course, then earlier courses."""

from __future__ import annotations

import logging
from collections.abc import Sequence
from dataclasses import dataclass

from classroom.citations import build_source_ref, readable_money
from classroom.library import content_words
from core.domain import Hit, Query, SessionId, SourceKind, SourceRef, TrackId
from retrieval.ports import RetrievalPort
from retrieval.service import RetrievalService, SessionScopedRetrieval

_LOGGER = logging.getLogger(__name__)
LESSON_SOURCE_KINDS: list[SourceKind] = ["lecture", "slide", "sheet"]
MAX_PASSAGES = 3
MAX_PASSAGE_CHARS = 420
_SHORT_QUESTION = 3  # words; "why?" alone finds nothing, so the step's title is searched with it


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


def _as_passage(hit: Hit) -> Passage:
    chunk = hit.chunk
    return Passage(source=build_source_ref(chunk), text=_shorten(readable_money(chunk.text)))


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
        here = Query(text=query, session_ids=[scope.session_id], source_kinds=LESSON_SOURCE_KINDS, k=MAX_PASSAGES)
        hits = _search(retrieval, here, then=[scope.track_id])
        if not hits and earlier:
            before = Query(text=query, tracks=earlier, source_kinds=LESSON_SOURCE_KINDS, k=MAX_PASSAGES)
            hits = _search(retrieval, before, then=[])
    except Exception:
        _LOGGER.exception("CLASSROOM_SEARCH_FAILED: answering without passages for session=%s", scope.session_id)
        return []
    return [_as_passage(hit) for hit in hits[:MAX_PASSAGES]]
