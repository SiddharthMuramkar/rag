"""Decides whether a question gets the quick tutor or the one that thinks first."""

from __future__ import annotations

import os
import re
from collections.abc import Sequence
from dataclasses import dataclass

from agent.ports import CallSite
from classroom.models import AskKind
from persistence.classroom import SavedTurn

QUICK_WORDS = 70
LONG_WORDS = 130
MANY_NUMBERS = 3
LONG_MESSAGE_WORDS = 90
WHYS_IN_A_ROW = 3

_LOST = re.compile(
    r"\b(?:confus\w+|lost me|i'?m (?:so |totally |completely )?(?:lost|stuck)|(?:makes?|making) no sense"
    r"|(?:do(?:es)?n'?t|did ?n'?t|not|no longer) (?:really |quite )?(?:get|getting|understand\w*|follow\w*|make sense|making sense)"
    r"|(?:don'?t|can'?t) (?:really )?(?:see (?:how|why)|follow|understand)|no idea what|too (?:hard|complicated|fast)"
    r"|(?:explain|say) (?:it|that|this) again)\b|^\W*(?:huh|what|eh)\W*$",
    re.I,
)
_STILL = re.compile(r"\b(?:still|even after|yet)\b", re.I)
# The same in Hindi, in either script, and in Spanish. Without \b, because Python doesn't see Hindi's vowel signs as letters.
_LOST_ELSEWHERE = re.compile(
    r"samajh (?:me(?:in|n)? )?(?:nahi|nhi|nai|ni )|nahin? samajh|समझ (?:में )?नहीं|नहीं समझ|no (?:lo )?entiend|no entend",
    re.I,
)
_STILL_ELSEWHERE = re.compile(r"\b(?:ab|abhi|phir|fir) bhi\b|अभी भी|अब भी|फिर भी|todavía|sigo sin", re.I)
_CAREFUL = re.compile(
    r"\b(?:calculat\w+|work(?:ed|ing)? (?:it |this |that )?out|step[- ]by[- ]step|walk me through|derive|prove"
    r"|show (?:me )?(?:the |your )?(?:maths?|working)|go deeper|more detail|in depth)\b",
    re.I,
)
_OWN = r"(?:my|our)"
_KIN = r"(?:son|daughter|child|kid|baby|mum|mom|mother|dad|father|wife|husband|partner|brother|sister|friend)"
_UPSET = re.compile(
    r"\b(?:kill (?:myself|himself|herself)|suicid\w+|hurt(?:ing)? myself|end it all|don'?t want to (?:live|be here)"
    r"|no reason to live|better off (?:dead|without me)|can'?t (?:cope|go on|sleep|breathe|stop crying)|(?:i'?m|been) crying"
    r"|panic(?:king| attacks?)|i'?m (?:so )?(?:desperate|terrified|ashamed|hopeless|going bankrupt)|i feel (?:so )?(?:sick|hopeless|ashamed)"
    rf"|(?:i|we)(?:'?ve)? (?:lost|am losing|'?re losing) (?:everything|it all)|(?:lost|losing|lose) (?:all {_OWN}|{_OWN} (?:house|home|job|flat|savings|life savings))"
    rf"|(?:can'?t|couldn'?t) (?:pay|afford) {_OWN}|(?:evict|foreclos|repossess)\w+|(?:debt collector|loan shark|bailiff)s?"
    rf"|drowning in debt|gambl\w+ (?:away|addict\w*|problem)|{_OWN} {_KIN}\b[^.?!]{{0,40}}\b(?:sick|ill|hospital|died|dying|cancer)"
    r"|passed away)\b",
    re.I,
)
_UPSET_ELSEWHERE = re.compile(
    r"आत्महत्या|ख़?ुदकुशी|मर(?:ना| जाना) चाहत|जीना नहीं|मैंने सब कुछ खो|मैं कर्ज़? में डूब"
    r"|a+tmahatya|khudkushi|mar(?:na| jana) chaht|j(?:ee|i)na nahi|mai(?:n)?ne sab kuch kho|main karz? (?:me|mein) doob"
    r"|quiero morir|no quiero vivir|quitarme la vida|matarme|lo (?:he )?perd(?:í|ido) todo",
    re.I,
)
_NUMBER = re.compile(r"\d[\d,.]*")
_WHY = re.compile(r"\b(?:why|how come)\b", re.I)


@dataclass(frozen=True)
class Route:
    """Which tutor answers, how long the reply may be, and how the learner is doing.

    `lost`: the last explanation has to be thrown away. `upset`: this isn't about the lesson at all.
    `breakdown`: route through `breakdown_tutor` to emit a constrained interactive breakdown widget.
    """

    call_site: CallSite
    word_limit: int
    lost: bool
    upset: bool = False
    breakdown: bool = False


def _breakdowns_enabled() -> bool:
    return os.environ.get("DIVERSIFIED_ENABLE_BREAKDOWNS", "1").strip().lower() not in ("0", "false")


def _signals(kind: str, message: str) -> int:
    """How many times this one message says "I'm lost". "I still don't get it" says it twice."""
    if kind == "simpler":
        return 1
    if not (_LOST.search(message.replace("’", "'")) or _LOST_ELSEWHERE.search(message)):
        return 0
    return 2 if _STILL.search(message) or _STILL_ELSEWHERE.search(message) else 1


def _needs_care(message: str) -> bool:
    return (
        bool(_CAREFUL.search(message))
        or len(_NUMBER.findall(message)) >= MANY_NUMBERS
        or len(message.split()) >= LONG_MESSAGE_WORDS
    )


def choose_route(kind: AskKind, message: str, earlier: Sequence[SavedTurn], *, allow_breakdown: bool = True) -> Route:
    """Pick the tutor for a question, given the questions already asked on the same step.

    Follows the 8-row precedence table in SPEC-v4 §6.2: kill switch, distress, lab restriction, explicit
    breakdown (Flash vs Kimi when already lost twice), automatic lost-twice breakdown, deep, and routine.
    """
    if _UPSET.search(message.replace("’", "'")) or _UPSET_ELSEWHERE.search(message):
        return Route(call_site="tutor", word_limit=LONG_WORDS, lost=False, upset=True, breakdown=False)
    prior = sum(_signals(turn.kind, turn.question) for turn in earlier)
    now = _signals(kind, message)
    lost_twice = (now > 0 and now + prior >= 2) or (kind == "breakdown" and prior >= 2)
    can_breakdown = _breakdowns_enabled() and allow_breakdown
    if kind == "breakdown":
        if lost_twice:
            return Route(call_site="tutor_deep", word_limit=LONG_WORDS, lost=True, breakdown=can_breakdown)
        return Route(call_site="tutor", word_limit=QUICK_WORDS, lost=False, breakdown=can_breakdown)
    recent = [*(turn.question for turn in earlier[-(WHYS_IN_A_ROW - 1) :]), message]
    digging = len(recent) == WHYS_IN_A_ROW and all(_WHY.search(text) for text in recent)
    auto_breakdown = can_breakdown and lost_twice and kind in ("ask", "simpler")
    deep = kind == "deeper" or lost_twice or digging or _needs_care(message)
    return Route(
        call_site="tutor_deep" if deep else "tutor",
        word_limit=LONG_WORDS if deep or kind == "simpler" else QUICK_WORDS,
        lost=lost_twice,
        breakdown=auto_breakdown,
    )
