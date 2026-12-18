"""Internal system words that must never reach a learner, with plain replacements (§5.3).

Each pattern copies the matching rule in the "system" tier of web/src/copy/bannedJargon.json.
tests/test_plain_copy.py keeps the two lists in step; the backend never reads files under web/.
"beat" and "session" are deliberately absent: Damodaran's own course text uses them.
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
    InternalTerm(
        "tool-names",
        r"\b(retrieve_source|mount_widget)\b",
        False,
        {"retrieve_source": "the course notes", "mount_widget": "the picture"},
        "the course notes",
    ),
    InternalTerm("tutor-turn", r"\bTutorTurns?\b", False, {"tutorturn": "reply", "tutorturns": "replies"}, "reply"),
    InternalTerm("widget", r"\bwidgets?\b", False, {"widget": "picture", "widgets": "pictures"}, "picture"),
    InternalTerm(
        "widget-names",
        (
            r"\b(ClinicInvoice|StatementExplorer|StatementSorter|AccrualVsCash|TimeValueLine|"
            r"BondBuilder|RiskFreePicker|CountryRiskMap|CostOfEquityBuilder|WaccAssembler|"
            r"CashFlowWaterfall|ValuationModel|SensitivityTornado|MultiplesComparator|"
            r"RatioDrilldown|ConceptMap)\b"
        ),
        True,
        {
            "clinicinvoice": "clinic invoice picture",
            "statementexplorer": "statement explorer",
            "statementsorter": "statement sorter",
            "accrualvscash": "accrual vs. cash picture",
            "timevalueline": "time value picture",
            "bondbuilder": "bond builder",
            "riskfreepicker": "risk-free rate picture",
            "countryriskmap": "country risk map",
            "costofequitybuilder": "cost of equity builder",
            "waccassembler": "WACC assembler",
            "cashflowwaterfall": "cash flow waterfall",
            "valuationmodel": "valuation model",
            "sensitivitytornado": "sensitivity chart",
            "multiplescomparator": "multiples comparator",
            "ratiodrilldown": "ratio explorer",
            "conceptmap": "concept map",
        },
        "picture",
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


def replace_internal_terms(text: str) -> str:
    """Swap every internal word in ``text`` for its plain stand-in (used only as a last resort)."""
    for term in INTERNAL_TERMS:
        text = term.regex.sub(term.substitute, text)
    return text
