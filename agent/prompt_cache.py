"""Bounded in-memory verbatim prompt cache for v2_ladder multi-turn KV-prefix reuse."""

from __future__ import annotations

from collections import OrderedDict
from collections.abc import Sequence
from typing import TYPE_CHECKING

from pydantic_ai.messages import ModelMessage, ModelRequest, ModelResponse, TextPart, UserPromptPart

from core.domain import TutorReply

if TYPE_CHECKING:
    from persistence.lessons import LessonTurnEntry

_MAX_SESSIONS = 256
_PROMPT_CACHE: OrderedDict[tuple[str, str], dict[int, str]] = OrderedDict()


def remember_turn_prompt(user_id: str, session_id: str, turn_index: int, prompt: str) -> None:
    """Store exact rendered user prompt by `(user_id, session_id, turn_index)` with bounded session LRU."""
    key = (user_id, session_id)
    bucket = _PROMPT_CACHE.get(key)
    if bucket is None:
        bucket = {}
        _PROMPT_CACHE[key] = bucket
    bucket[turn_index] = prompt
    _PROMPT_CACHE.move_to_end(key)
    while len(_PROMPT_CACHE) > _MAX_SESSIONS:
        _PROMPT_CACHE.popitem(last=False)


def get_turn_prompts(user_id: str, session_id: str) -> dict[int, str]:
    """Return cached exact turn prompts for `(user_id, session_id)`, updating LRU recency on hit."""
    key = (user_id, session_id)
    bucket = _PROMPT_CACHE.get(key)
    if bucket is None:
        return {}
    _PROMPT_CACHE.move_to_end(key)
    return bucket


def clear_prompt_cache() -> None:
    """Clear all cached turn prompts (used by tests)."""
    _PROMPT_CACHE.clear()


def format_v2_assistant_json(entry: LessonTurnEntry) -> str:
    """Serialize one stored v2_ladder tutor turn back into strict `TutorReply` JSON for history replay."""
    reply = TutorReply(
        say=list(entry.tutor_turn.say),
        cited_chunk_ids=[ref.chunk_id for ref in entry.tutor_turn.cited],
        advance_suggestion=entry.tutor_turn.advance,
    )
    return reply.model_dump_json()


def build_v2_cached_history(
    turns: Sequence[LessonTurnEntry],
    *,
    user_id: str,
    session_id: str,
    max_turns: int = 6,
) -> list[ModelMessage]:
    """Build alternating v2_ladder history replaying verbatim user prompts and `TutorReply` JSON."""
    if max_turns <= 0 or not turns:
        return []
    start_idx = max(0, len(turns) - max_turns)
    recent = turns[start_idx:]
    cached = get_turn_prompts(user_id, session_id)
    history: list[ModelMessage] = []
    for offset, entry in enumerate(recent):
        abs_idx = start_idx + offset
        if abs_idx in cached:
            user_prompt = cached[abs_idx]
        else:
            user_body = entry.user_message.strip() or f"(action: {entry.user_action})"
            user_prompt = f"[Step {entry.beat_id} | action={entry.user_action}] {user_body}"
        history.append(ModelRequest(parts=[UserPromptPart(content=user_prompt)]))
        history.append(ModelResponse(parts=[TextPart(content=format_v2_assistant_json(entry))]))
    return history
