"""Deterministic multiple-choice check matching and confusion signal detection (§5.2, §5.3, B2, T4)."""

from __future__ import annotations

from core.domain import CheckQuestion, WidgetEvent


def find_expected_choice(check: CheckQuestion) -> str | None:
    """Return the authored correct choice directly without any word-overlap heuristic (B2)."""
    if not check.choices:
        return None
    return check.correct_choice


def evaluate_choice_answer(check: CheckQuestion, learner_answer: str) -> bool | None:
    """Grade an authored multiple-choice answer deterministically; return None for free-text responses (B2)."""
    cleaned = learner_answer.strip()
    if not cleaned:
        return False
    if not check.choices:
        return None
    expected = find_expected_choice(check)
    norm_cleaned = cleaned.lower()
    for choice in check.choices:
        if norm_cleaned == choice.strip().lower():
            return expected is not None and norm_cleaned == expected.strip().lower()
    return None


def is_confusion_signal(
    *,
    user_action: str,
    user_message: str,
    check_passed: bool | None,
    recent_widget_events: list[WidgetEvent],
) -> tuple[bool, str]:
    """Trigger prerequisite remediation ONLY on explicit 'I don't understand' or a failed check (T4)."""
    _ = (user_message, recent_widget_events)
    if user_action == "confused":
        return True, "explicit_confused_action"
    if check_passed is False:
        return True, "failed_check_question"
    return False, "none"
