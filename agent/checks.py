"""Deterministic comprehension check grading and confusion signal detection (§5.2, §5.3)."""

from __future__ import annotations

import re

from core.domain import CheckQuestion, WidgetEvent

_CONFUSION_PHRASES = (
    "don't get",
    "dont get",
    "do not get",
    "confused",
    "i'm lost",
    "im lost",
    "lost me",
    "not sure",
    "no idea",
    "makes no sense",
    "explain simpler",
    "break it down",
    "too fast",
    "what does that mean",
    "help me understand",
)

_STOP_WORDS = frozenset(
    {
        "the",
        "and",
        "for",
        "that",
        "this",
        "with",
        "from",
        "into",
        "your",
        "what",
        "when",
        "where",
        "why",
        "how",
        "are",
        "was",
        "were",
        "has",
        "have",
        "not",
        "can",
        "its",
        "you",
        "all",
        "only",
        "more",
        "less",
        "than",
        "because",
        "about",
        "there",
        "their",
        "they",
    }
)


def _tokens(text: str) -> set[str]:
    raw = re.findall(r"[a-z0-9]+(?:\.[0-9]+)?%?", text.lower())
    return {tok for tok in raw if len(tok) >= 2 and tok not in _STOP_WORDS}


def find_expected_choice(check: CheckQuestion) -> str | None:
    """Identify the intended choice matching check.expected_idea deterministically."""
    if not check.choices:
        return None
    expected_toks = _tokens(check.expected_idea)
    if not expected_toks:
        return check.choices[0]
    best_idx = 0
    best_score = -1.0
    for idx, choice in enumerate(check.choices):
        c_toks = _tokens(choice)
        if not c_toks:
            continue
        overlap = len(expected_toks & c_toks) / max(1, len(expected_toks))
        if overlap > best_score:
            best_score = overlap
            best_idx = idx
    return check.choices[best_idx]


def evaluate_check_answer(check: CheckQuestion, learner_answer: str) -> bool:
    """Deterministically grade a Beat or remediation CheckQuestion (closed choices or short free text)."""
    cleaned = learner_answer.strip()
    if not cleaned:
        return False
    if check.choices:
        expected_choice = find_expected_choice(check)
        norm_cleaned = cleaned.lower()
        for choice in check.choices:
            if norm_cleaned == choice.strip().lower():
                return expected_choice is not None and norm_cleaned == expected_choice.strip().lower()
    expected_toks = _tokens(check.expected_idea)
    answer_toks = _tokens(cleaned)
    if not expected_toks or not answer_toks:
        return False
    recall = len(expected_toks & answer_toks) / len(expected_toks)
    hits = len(expected_toks & answer_toks)
    return hits >= 2 and recall >= 0.28


def is_confusion_signal(
    *,
    user_action: str,
    user_message: str,
    check_passed: bool | None,
    recent_widget_events: list[WidgetEvent],
) -> tuple[bool, str]:
    """Detect learner confusion from explicit action, phrasing, failed check, or widget distortion."""
    if user_action == "confused":
        return True, "explicit_confused_action"
    if check_passed is False:
        return True, "failed_check_question"
    lowered = user_message.strip().lower()
    for phrase in _CONFUSION_PHRASES:
        if phrase in lowered:
            return True, f"confusion_phrase:{phrase}"
    if user_action == "message" and recent_widget_events:
        latest = recent_widget_events[0]
        if latest.output_snapshot.get("wrong_mental_model"):
            return True, f"widget_misconception:{latest.widget}.{latest.control}"
    return False, "none"
