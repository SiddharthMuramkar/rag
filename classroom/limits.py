"""How much one learner may ask. Someone learning never gets near it. A script would, and every reply costs money."""

from __future__ import annotations

from dataclasses import dataclass, replace
from datetime import UTC, datetime

from classroom.routing import Route
from persistence.tutor_usage import AskedLately

QUESTIONS_AN_HOUR = 60
QUESTIONS_A_DAY = 250
CAREFUL_A_DAY = 30
IN_TROUBLE_EXTRA_A_DAY = 10
BREAKDOWNS_A_DAY = 40
CAREFUL_BREAKDOWNS_A_DAY = 8

IN_TROUBLE_HELP: tuple[str, ...] = (
    "That sounds really hard, and the lesson can wait. I'm an AI and I can't give you the support a real person can.",
    "Please reach out to someone you trust, a doctor, a free local debt advice service, "
    "or your local emergency or crisis helpline if anyone is in danger.",
)


@dataclass(frozen=True)
class LimitDecision:
    """What happens to one new question: answer it (normally or as a distress extra), ask to wait, or show help."""

    route: Route
    refusal: str | None = None
    fixed_reply: tuple[str, ...] | None = None
    extra: bool = False


def wait_message(asked: AskedLately, now: datetime) -> str:
    """Plain words naming the real wait before the learner can ask again."""
    if asked.today >= QUESTIONS_A_DAY:
        return "That's more questions than I can answer in one day. Ask me again tomorrow. Your lesson still works."
    mins = 60 - now.astimezone(UTC).minute
    if mins >= 60:
        when = "in an hour"
    elif mins == 1:
        when = "in a minute"
    else:
        when = f"in about {mins} minutes"
    return f"That's more questions than I can answer at once. Ask me again {when}. Your lesson still works."


def within_reason(route: Route, asked: AskedLately) -> Route:
    """Soft daily caps for careful and breakdown replies, in exact SPEC-v4 §6.2 collision precedence."""
    if route.breakdown and asked.breakdowns_today >= BREAKDOWNS_A_DAY:
        keep_careful = route.lost and route.call_site == "tutor_deep" and asked.careful_today < CAREFUL_A_DAY
        return replace(route, call_site="tutor_deep" if keep_careful else "tutor", breakdown=False)
    if (
        route.breakdown
        and route.call_site == "tutor_deep"
        and (asked.careful_breakdowns_today >= CAREFUL_BREAKDOWNS_A_DAY or asked.careful_today >= CAREFUL_A_DAY)
    ):
        return replace(route, call_site="tutor", breakdown=True)
    if route.call_site == "tutor_deep" and asked.careful_today >= CAREFUL_A_DAY:
        return replace(route, call_site="tutor")
    return route


def check_limit(route: Route, asked: AskedLately, now: datetime) -> LimitDecision:
    """Decide whether to answer this question, given how many have already been answered."""
    if asked.this_hour < QUESTIONS_AN_HOUR and asked.today < QUESTIONS_A_DAY:
        return LimitDecision(route=within_reason(route, asked))
    if route.upset:
        if asked.extra_today < IN_TROUBLE_EXTRA_A_DAY:
            return LimitDecision(route=route, extra=True)
        return LimitDecision(route=route, fixed_reply=IN_TROUBLE_HELP)
    return LimitDecision(route=route, refusal=wait_message(asked, now))
