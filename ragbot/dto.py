"""JSON-ready shapes for the SSE wire: one Chunk, one slide image, and the token usage of one answer.

Every value is a str, int, float, bool, None, list or dict. Nothing is a tuple or a Path, so
``json.dumps`` accepts the output as it is. Snake_case keys: the envelope rule of the HTTP contract.
"""

from __future__ import annotations

from typing import Any, Protocol

from ragbot.answer import ImageRef, RetrievedChunk
from ragbot.corpus_index import asset_url, canonical_module, module_label


class UsageLike(Protocol):
    """The five usage attributes, read by name. ``ragbot.answer.Usage`` satisfies it, and so does any
    object with the same attributes. Read-only properties, so a frozen dataclass also fits."""

    @property
    def input_tokens(self) -> int: ...

    @property
    def cached_input_tokens(self) -> int: ...

    @property
    def output_tokens(self) -> int: ...

    @property
    def reasoning_tokens(self) -> int: ...

    @property
    def cost_usd(self) -> float | None: ...


def split_courses(courses: str) -> list[str]:
    """A comma-joined ``courses`` string as a list: split on commas, strip, drop empties."""
    return [course.strip() for course in courses.split(",") if course.strip()]


def chunk_dto(chunk: RetrievedChunk, *, rank: int, used: bool) -> dict[str, Any]:
    """One Chunk for the ``sources`` event. ``rank`` is the 1-based retrieval rank, ``used`` says the
    answer relied on it. ``asset_url`` is set only for image Chunks that carry an ``image_path``."""
    module = canonical_module(chunk.module)
    is_image = chunk.source_kind == "image" and bool(chunk.image_path)
    return {
        "id": chunk.id,
        "source": chunk.source,
        "source_kind": chunk.source_kind,
        "module": module,
        "module_label": module_label(module),
        "doc_type": chunk.doc_type,
        "title": chunk.title,
        "heading": chunk.heading,
        "session": chunk.session,
        "file": chunk.file,
        "source_url": chunk.source_url,
        "page_start": chunk.page_start,
        "page_end": chunk.page_end,
        "page": chunk.page,
        "video_id": chunk.video_id,
        "channel": chunk.channel,
        "duration": chunk.duration,
        "chunk_no": chunk.chunk_no,
        "chunk_count": chunk.chunk_count,
        "courses": split_courses(chunk.courses),
        "image_path": chunk.image_path,
        "asset_url": asset_url(chunk.image_path) if is_image else None,
        "text": chunk.text,
        "used_by_answer": used,
        "rank": rank,
    }


def image_dto(ref: ImageRef) -> dict[str, Any]:
    """One slide image the answer relied on, with the BFF URL that serves its PNG."""
    return {
        "id": ref.id,
        "served_path": ref.served_path,
        "asset_url": asset_url(ref.served_path) if ref.served_path else None,
    }


def usage_dto(usage: UsageLike) -> dict[str, Any]:
    """Token counts and the estimated cost of one answer."""
    return {
        "input_tokens": usage.input_tokens,
        "cached_input_tokens": usage.cached_input_tokens,
        "output_tokens": usage.output_tokens,
        "reasoning_tokens": usage.reasoning_tokens,
        "cost_usd": usage.cost_usd,
    }


__all__ = ["UsageLike", "chunk_dto", "image_dto", "split_courses", "usage_dto"]
