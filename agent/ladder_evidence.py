"""Learning Goal evidence validation and deterministic tutor_deep escalation (#95)."""

from __future__ import annotations

import re
from collections.abc import Mapping, Sequence
from typing import Protocol

from agent.checks import is_confusion_signal
from agent.tutor_types import LadderCommand
from core.domain import (
    GoalEvidenceStatus,
    GoalEvidenceUpdate,
    Lesson,
    WidgetEvent,
)

__all__ = [
    "detect_deep_tutor_escalation",
    "evaluate_goal_evidence_updates",
    "init_goal_evidence",
]

_WORD_RE = re.compile(r"[a-z0-9$%]+")
_HOLLOW_TOKENS = frozenset(
    "ok okay k got it i get makes sense that this understood understand clear yep yes yeah "
    "sure cool nice thanks thank you sounds good next continue ready move on aha oh see great "
    "right alright fine totally definitely all set".split()
)
_CLICK_ONLY_RE = re.compile(
    r"^(?:i\s+)?(?:moved|slid|dragged|clicked|toggled|changed|set|adjusted|switched|selected|picked)\b"
)
_REASONING_MARKERS = frozenset("because since so therefore means causes while whereas instead".split())
_EVIDENCE_RANK: dict[GoalEvidenceStatus, int] = {"not_yet": 0, "observed": 1, "verified": 2}
_DEEP_DIVE_PHRASES = ("dig deeper", "tell me more", "go deeper")


class _PriorTurnLike(Protocol):
    @property
    def user_action(self) -> str: ...
    @property
    def user_message(self) -> str: ...
    @property
    def beat_id(self) -> str: ...


def init_goal_evidence(
    lesson: Lesson,
    existing: Mapping[str, GoalEvidenceStatus],
) -> dict[str, GoalEvidenceStatus]:
    """Ensure every authored LearningGoal in `lesson` has a status key without losing prior progress."""
    return {goal.goal_id: existing.get(goal.goal_id, "not_yet") for goal in lesson.learning_goals}


def _substantive_tokens(text: str) -> list[str]:
    return [tok for tok in _WORD_RE.findall(text.lower()) if tok not in _HOLLOW_TOKENS]


def _is_echo_of_revealed(user_message: str, last_revealed_answer: str | None) -> bool:
    if not last_revealed_answer:
        return False
    u_tokens = set(_WORD_RE.findall(user_message.lower()))
    r_tokens = set(_WORD_RE.findall(last_revealed_answer.lower()))
    if not u_tokens or not r_tokens:
        return False
    overlap = len(u_tokens & r_tokens) / max(1, len(u_tokens))
    return overlap >= 0.8 and not bool(u_tokens & _REASONING_MARKERS)


def evaluate_goal_evidence_updates(
    *,
    lesson: Lesson,
    current_evidence: Mapping[str, GoalEvidenceStatus],
    proposed_updates: Sequence[GoalEvidenceUpdate],
    user_action: str,
    user_message: str,
    recent_widget_events: Sequence[WidgetEvent] = (),
    last_revealed_answer: str | None = None,
    check_passed: bool | None = None,
) -> dict[str, GoalEvidenceStatus]:
    """Validate proposed Learning Goal updates, rejecting hollow replies, raw clicks, and echoes."""
    updated = init_goal_evidence(lesson, current_evidence)
    if not proposed_updates or user_action in ("start", "continue", "jump_beat", "confused"):
        return updated

    clean_msg = user_message.strip()
    substantive = _substantive_tokens(clean_msg)
    if not clean_msg or not substantive:
        return updated
    if recent_widget_events and _CLICK_ONLY_RE.match(clean_msg.lower()) and len(substantive) < 6:
        return updated
    if _is_echo_of_revealed(clean_msg, last_revealed_answer):
        return updated

    has_reasoning = bool(set(substantive) & _REASONING_MARKERS) or any(ch.isdigit() for ch in clean_msg)
    can_verify = check_passed is True or len(substantive) >= 6 or (len(substantive) >= 4 and has_reasoning)

    valid_goal_ids = {g.goal_id for g in lesson.learning_goals}
    for upd in proposed_updates:
        if upd.goal_id not in valid_goal_ids or upd.status == "not_yet" or len(upd.evidence_note.strip()) < 8:
            continue
        effective: GoalEvidenceStatus = upd.status
        if effective == "verified" and not can_verify:
            effective = "observed" if len(substantive) >= 3 else "not_yet"
        if _EVIDENCE_RANK[effective] > _EVIDENCE_RANK[updated[upd.goal_id]]:
            updated[upd.goal_id] = effective
    return updated


def detect_deep_tutor_escalation(
    *,
    action: str,
    user_message: str,
    beat_id: str,
    prior_turns: Sequence[_PriorTurnLike],
    ladder_command: LadderCommand | None = None,
) -> bool:
    """Deterministically escalate to `tutor_deep` on 2+ consecutive confused turns or explicit deep-dive."""
    if ladder_command == "dig_deeper":
        return True
    lower = user_message.lower()
    if any(phrase in lower for phrase in _DEEP_DIVE_PHRASES):
        return True
    cur_confused = (
        action == "confused"
        or is_confusion_signal(
            user_action=action, user_message=user_message, check_passed=None, recent_widget_events=[]
        )[0]
    )
    if not cur_confused or not prior_turns:
        return False
    last = prior_turns[-1]
    prev_confused = (
        last.user_action == "confused"
        or is_confusion_signal(
            user_action=last.user_action, user_message=last.user_message, check_passed=None, recent_widget_events=[]
        )[0]
    )
    return prev_confused and last.beat_id == beat_id
