"""Measures how plain a text is, and finds the words and marks a lesson never uses."""

from __future__ import annotations

import re
from collections.abc import Iterable

from core.lesson_checks.report import Notes

_HOLE = re.compile(r"\{[^}]*\}")  # a number the picture fills in, such as {loan|$}
_QUOTED = re.compile(r'"([^"]*)"')
_WORD = re.compile(r"[A-Za-z0-9$%'’.,-]*[A-Za-z0-9$%]")
_SENTENCE_BREAK = re.compile(r"(?<=[.!?…])[\"”’)*]*\s+")
_VOWELS = re.compile(r"[aeiouy]+")
_YEAR = re.compile(r"\b(?:19|20)\d\d\b")
_NUMBER = re.compile(r"\$?\d[\d,.]*(?:%| ?(?:billion|million|thousand|trillion))?")


def _any_word(*patterns: str, ignore_case: bool = True) -> re.Pattern[str]:
    """One pattern that finds any of these as whole words."""
    return re.compile(rf"\b(?:{'|'.join(patterns)})\b", re.IGNORECASE if ignore_case else 0)


# Words that make a text sound like a machine wrote it, or make a reader feel slow.
BANNED = _any_word(
    *("simply", "just", "obviously", "basically", "of course", "in other words", "important to note"),
    *("let's dive", "dive in", "delve", "unlock", "journey", "navigate", "landscape", "realm", "tapestry"),
    *("crucial", "vital", "pivotal", "robust", "utilize", "testament", "game.changer"),
    *(r"leverag\w+", r"seamless\w*", r"showcas\w+"),
)
# "CEO" is missing on purpose: it's an ordinary word now.
ABBREVIATIONS = _any_word(
    *(r"EBIT(?:DA)?", "WACC", "FCFF", "FCFE", "FCF", "OCF", "CF", "CAPEX", "CapEx", "D&A", "TV", "YoY", "COGS", "SG&A"),
    *("PP&E", "R&D", "ROIC", "ROE", "ROCE", "EPS", "P/E", "PE", "PEG", "PBV", "EV", "NPV", "IRR", "APV", "EVA"),
    *("ERP", "CAPM", "DCF", "GARP", "IPO", "ETF", "M&A", "CFO", "CFI", "CFF", "NCWC", "ICR", "SBC", "NOPAT"),
    *("DTL", "DTA", "AR", "AP", "Ke", "Kd", "SEC", "GAAP", "IFRS", "bps?", r"FY\d*", "10-K", "IS", "BS"),
    *("KO", "NFLX", "COST", "CMG", "PG", "MSFT", "LLY", "NVDA", "XOM", "DAL"),
    ignore_case=False,
)
PERMANENTLY_BANNED_ABBREVIATIONS: frozenset[str] = frozenset(
    {"YoY", "bp", "bps", "PP&E", "10-K", "IS", "BS", "KO", "NFLX"}
    | {"COST", "CMG", "PG", "MSFT", "LLY", "NVDA", "XOM", "DAL"}
)
_FY_RE = re.compile(r"^FY\d*$")
BRITISH = _any_word(
    *("centres?", "colours?", "favourites?", "flavours?", r"neighbours?\w*", "labour", r"honour\w*", "behaviours?"),
    r"(?:organ|real|recogn|apolog|special|priorit)is(?:e|es|ed|ing|ations?)",
    *("analys(?:e|ed|ing)", "programmes?", "theatres?", "litres?", "metres?", "cheques?", "defence", "licence"),
    *("travell(?:er|ers|ed|ing)", "grey", "storeys?", "flatmates?", "holidays"),
)
_TOO_EXACT = re.compile(r"\d+\.\d\d+%")
_TOO_EXACT_FORMAT = re.compile(r"\|\+?%[2-9]\}")
_NOT_X_ITS_Y = re.compile(r"\b\w+'t (?:about )?\w+[^.?!]{0,40}[.;,] It'?s\b")
_NOT_JUST = re.compile(r"\bisn't just\b|\bnot just\b")


def words(text: str) -> list[str]:
    """The words of a text. "$70,000" and "10-year" count as one each."""
    return _WORD.findall(text)


def sentences(text: str) -> list[str]:
    """The sentences of a text, without bold marks."""
    return [part for part in _SENTENCE_BREAK.split(text.replace("**", "").strip()) if part]


def longest_sentence(text: str) -> tuple[int, str]:
    """How many words the longest sentence has, and the sentence."""
    return max(((len(words(sentence)), sentence) for sentence in sentences(text)), key=lambda s: s[0], default=(0, ""))


def numbers(text: str) -> list[str]:
    """The figures in a text. Years don't count, because nobody has to work with them."""
    return _NUMBER.findall(_YEAR.sub("", text))


def _syllables(word: str) -> int:
    """A close guess: runs of vowels, without the silent e at the end."""
    letters = re.sub(r"[^a-z]", "", word.lower())
    silent_e = len(letters) > 3 and letters.endswith("e") and not letters.endswith(("le", "ee"))
    return max(1, len(_VOWELS.findall(letters)) - silent_e)


def school_grade(text: str) -> float:
    """The Flesch-Kincaid school grade. A 12-year-old reads grade 6 with ease."""
    spoken = [word for word in words(text) if re.search("[A-Za-z]", word)]
    sentence_length = len(spoken) / max(1, len(sentences(text)))
    word_length = sum(map(_syllables, spoken)) / max(1, len(spoken))
    return 0.39 * sentence_length + 11.8 * word_length - 15.59


def key_words(text: str) -> frozenset[str]:
    """The longer words of a text, to compare it with another one."""
    return frozenset(word.lower() for word in words(text) if len(word) > 3)


def overlap(a: frozenset[str], b: frozenset[str]) -> float:
    """How alike two texts are, from 0 (no word in common) to 1 (the same words)."""
    return len(a & b) / max(1, len(a | b))


def check_sentences(name: str, text: str, notes: Notes, *, most: int) -> None:
    """No sentence may be longer than `most` words."""
    length, sentence = longest_sentence(text)
    if length > most:
        notes.error(f"{name} has a {length}-word sentence (max {most}): “{sentence[:90]}…”")


def is_permanently_banned_abbreviation(symbol: str) -> bool:
    """Return True when an abbreviation or bare ticker may never appear in learner prose."""
    return symbol in PERMANENTLY_BANNED_ABBREVIATIONS or bool(_FY_RE.match(symbol))


def check_wording(texts: Iterable[str], notes: Notes, *, allowed_abbreviations: frozenset[str] = frozenset()) -> None:
    """Find banned words, untaught abbreviations, British spelling, over-exact percentages and marks we don't use."""
    everything = "\n".join(texts)
    written = _HOLE.sub(_words_in_hole, everything)
    allowed = frozenset(sym for sym in allowed_abbreviations if not is_permanently_banned_abbreviation(sym))
    for found in _each(BANNED, written):
        notes.error(f"banned word “{found}”")
    for found in _each(ABBREVIATIONS, written):
        if found not in allowed:
            notes.error(f"abbreviation “{found}”: say it in plain words")
    for found in _each(BRITISH, written):
        notes.error(f"British word “{found}” (we use American spelling)")
    for found in _each(_TOO_EXACT, written):
        notes.error(f"“{found}”: percentages have at most one decimal")
    if _TOO_EXACT_FORMAT.search(everything):
        notes.error("a percentage in the picture shows more than one decimal")
    if "!" in written:
        notes.error("exclamation mark")
    if "—" in written or " – " in written:
        notes.error("dash used as punctuation")
    if _NOT_X_ITS_Y.search(written) and _NOT_JUST.search(written):
        notes.error("“not just X, it's Y” phrasing")


def check_braces(texts: Iterable[str], notes: Notes) -> None:
    """Numbers in {...} are only filled in where a picture says so. Anywhere else a learner would see the braces."""
    for text in texts:
        if "{" in text:
            notes.error(f"a number in {{...}} isn't filled in here, so the braces would show: “{text[:60]}…”")


def _words_in_hole(hole: re.Match[str]) -> str:
    """What a learner may read of a {...}: only its quoted words. The names and sums inside never show."""
    return " ".join(_QUOTED.findall(hole.group()))


def _each(pattern: re.Pattern[str], text: str) -> list[str]:
    return sorted({match.group() for match in pattern.finditer(text)})
