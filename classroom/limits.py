"""How much one learner may ask. Someone learning never gets near it. A script would, and every reply costs money."""

from __future__ import annotations

from dataclasses import replace

from classroom.routing import Route
from persistence.tutor_usage import AskedLately

QUESTIONS_AN_HOUR = 60
QUESTIONS_A_DAY = 250
CAREFUL_A_DAY = 30
IN_TROUBLE_A_DAY = 1000

ASKED_A_LOT = "That's more questions than I can answer at once. Ask me again in an hour. Your lesson still works."


def may_ask(route: Route, asked: AskedLately) -> bool:
    """Whether the tutor answers this one. Someone in trouble gets an answer long after anyone else has to wait."""
    if route.upset:
        return asked.today <= IN_TROUBLE_A_DAY
    return asked.this_hour <= QUESTIONS_AN_HOUR and asked.today <= QUESTIONS_A_DAY


def within_reason(route: Route, asked: AskedLately) -> Route:
    """The careful tutor costs about a hundred times as much. After a full day of it, the quick one answers instead."""
    if route.call_site == "tutor_deep" and asked.careful_today >= CAREFUL_A_DAY:
        return replace(route, call_site="tutor")
    return route
