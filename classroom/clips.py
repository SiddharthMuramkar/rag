"""Turns a lecture passage the tutor relied on into the seconds of the video where the professor says it."""

from __future__ import annotations

import json
import logging
from collections.abc import Mapping, Sequence
from functools import lru_cache
from pathlib import Path

from core.domain import SourceRef
from core.domain.steps import StepClip

_LOGGER = logging.getLogger(__name__)
PASSAGE_TIMES = Path(__file__).resolve().parent.parent / "content" / "lectures" / "passage_times.json"
SHORTEST_SECONDS = 25  # a passage can be a single sentence, and nobody wants a four-second video


@lru_cache(maxsize=2)
def passage_times(path: Path = PASSAGE_TIMES) -> Mapping[str, tuple[str, int, int]]:
    """Video, first second and last second of every spoken passage. Replies work without it, so a missing file only logs."""
    try:
        raw: dict[str, tuple[str, int, int]] = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        _LOGGER.exception("CLASSROOM_NO_PASSAGE_TIMES: replies will not offer the lecture moment")
        return {}
    return raw


def clip_for(sources: Sequence[SourceRef]) -> StepClip | None:
    """The first cited passage that was said aloud, as a clip. None when nothing cited comes from a lecture."""
    for source in sources:
        found = passage_times().get(source.chunk_id) if source.source_kind == "lecture" else None
        if found:
            video_id, start, end = found
            return StepClip(video_id=video_id, start=start, end=max(end, start + SHORTEST_SECONDS), title=source.title)
    return None
