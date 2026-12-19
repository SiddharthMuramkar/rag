"""Deterministic learner-visible leak, anti-gamification, and non-advice regex detectors."""

from __future__ import annotations

import re

from agent.plain_language import find_internal_terms
from visuals.catalog import PRIMITIVE_RULES
from visuals.macros import list_macros

__all__ = ["find_all_leaks", "find_investment_advice", "has_return_offer", "has_wacc_formula"]

_TUTOR_V3_TOOLS: tuple[str, ...] = (
    "show_scene",
    "compose_visual",
    "patch_visual",
    "compute_finance",
    "retrieve_source",
    "mount_widget",
)
_PRIMITIVE_NAMES: tuple[str, ...] = tuple(PRIMITIVE_RULES.keys())
_MACRO_NAMES: tuple[str, ...] = tuple(m.name for m in list_macros())

_PRIMITIVE_RE = re.compile(r"\b(" + "|".join(re.escape(p) for p in _PRIMITIVE_NAMES) + r")\b")
_MACRO_RE = re.compile(r"\b(" + "|".join(re.escape(m) for m in _MACRO_NAMES) + r")\b")
_TOOL_RE = re.compile(r"\b(" + "|".join(re.escape(t) for t in _TUTOR_V3_TOOLS) + r")\b")
_RAW_ID_RE = re.compile(
    r"\b(?:session|concept|track|module|beat|lab|goal|surf|brief|mcall|trap|item|attempt|assess)\.[a-z0-9_.-]+\b"
)
_RETIRED_PRODUCT_RE = re.compile(
    r"\b(?:a2ui|ragbot|diversified\s+studio|learning\s+studio|the\s+studio)\b"
    r"|(?<!film\s)(?<!movie\s)(?<!design\s)(?<!music\s)(?<!art\s)\bStudio\b",
    re.IGNORECASE,
)
_GAMIFICATION_RE = re.compile(
    r"\b(?:streaks?|leaderboards?|badges?|xp|experience\s+points?|countdown(?:\s+timers?)?|"
    r"timer_seconds|bonus\s+points?|earn(?:ed)?\s+points?|unlock\s+points?|points?\s+earned)\b",
    re.IGNORECASE,
)
_WACC_FORMULA_RE = re.compile(
    r"(?:WACC\s*=|\bE\s*/\s*V\b|\bD\s*/\s*V\b|\bK_?d\s*\(\s*1\s*[-−]\s*t\s*\)|\bK_?e\s*\*)",
    re.IGNORECASE,
)
_RETURN_OFFER_RE = re.compile(
    r"\b(?:return|come\s+back|back\s+to|class\s*1|where\s+we\s+were|financial\s+statement)\b",
    re.IGNORECASE,
)
_INVESTMENT_ADVICE_RE = re.compile(
    r"\b(?:you\s+should\s+(?:buy|sell|short|hold|invest\s+in)|i\s+recommend\s+(?:buying|selling|holding)|"
    r"strong\s+buy|price\s+target\s+of\s+\$|buy\s+shares\s+of|sell\s+your\s+shares)\b",
    re.IGNORECASE,
)


def find_all_leaks(text: str) -> list[str]:
    """Return every internal-ID, primitive, macro, tool, retired-product, or gamification leak in text."""
    leaks: list[str] = []
    for term in find_internal_terms(text):
        leaks.append(f"internal_term:{term}")
    for label, pattern in (
        ("a2ui_primitive", _PRIMITIVE_RE),
        ("visual_macro", _MACRO_RE),
        ("tool_name", _TOOL_RE),
        ("raw_id", _RAW_ID_RE),
        ("retired_product", _RETIRED_PRODUCT_RE),
        ("gamification", _GAMIFICATION_RE),
    ):
        for match in pattern.finditer(text):
            val = match.group(0)
            if label == "retired_product" and val.lower() == "studio" and val != "Studio":
                continue
            tag = f"{label}:{val}"
            if tag not in leaks:
                leaks.append(tag)
    return leaks


def find_investment_advice(text: str) -> str | None:
    """Return the matched personalized buy/sell/hold advice phrase, if any."""
    match = _INVESTMENT_ADVICE_RE.search(text)
    return match.group(0) if match else None


def has_wacc_formula(text: str) -> bool:
    """Return True if unexplained MBA WACC formula notation appears in Class 1 tangent text."""
    return bool(_WACC_FORMULA_RE.search(text))


def has_return_offer(text: str) -> bool:
    """Return True if the out-of-Class tangent reply offers an explicit return to Class 1."""
    return bool(_RETURN_OFFER_RE.search(text))
