"""Words of our own machinery that must never reach a learner, each with the plain word to say instead.

Each pattern copies the matching rule in the "system" tier of web/src/copy/bannedJargon.json.
tests/test_plain_copy.py keeps the two lists in step; the backend never reads files under web/.
"beat" and "session" are left out on purpose: Damodaran uses them himself.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field


@dataclass(frozen=True)
class InternalTerm:
    """One banned internal word: its bannedJargon rule id, regex, and plain stand-ins keyed by lowercase match."""

    rule_id: str
    pattern: str
    case_sensitive: bool
    replacements: dict[str, str] = field(default_factory=dict)
    fallback: str = "this"

    @property
    def regex(self) -> re.Pattern[str]:
        return re.compile(self.pattern, 0 if self.case_sensitive else re.IGNORECASE)

    def substitute(self, match: re.Match[str]) -> str:
        return self.plain_word(match.group(0))

    def plain_word(self, matched: str) -> str:
        word = self.replacements.get(matched.lower(), self.fallback)
        return word[:1].upper() + word[1:] if matched[:1].isupper() else word


INTERNAL_TERMS: tuple[InternalTerm, ...] = (
    InternalTerm("corpus", r"\bcorp(us|ora)\b", False, {"corpus": "course", "corpora": "course"}, "course"),
    InternalTerm("chunk-id", r"\bchunk_ids?\b", False, {"chunk_id": "source", "chunk_ids": "sources"}, "source"),
    InternalTerm("tool-names", r"\b(look_up|work_out)\b", False, {"look_up": "look up", "work_out": "work out"}),
    InternalTerm("scene", r"\bscenes?\b", False, {"scene": "widget", "scenes": "widgets"}, "widget"),
    InternalTerm(
        "sub-widget",
        r"\bsub[- ]?widgets?\b",
        False,
        {
            "sub-widget": "breakdown",
            "sub-widgets": "breakdowns",
            "subwidget": "breakdown",
            "subwidgets": "breakdowns",
            "sub widget": "breakdown",
            "sub widgets": "breakdowns",
        },
        "breakdown",
    ),
    InternalTerm("relevance-floor", r"\brelevance floor\b", False, {"relevance floor": "course coverage"}, "course"),
)


def find_internal_terms(text: str) -> list[str]:
    """Return each internal word found in ``text``, in order and without repeats."""
    found: list[str] = []
    for term in INTERNAL_TERMS:
        for match in term.regex.finditer(text):
            if match.group(0) not in found:
                found.append(match.group(0))
    return found
