"""Turn learner English into comparable word stems: phrasal verbs, irregular forms, stop words, Porter stemming."""

from __future__ import annotations

import re
from functools import lru_cache

_WORD = re.compile(r"[a-z0-9]+")
_MAKE = r"(?:make|makes|making|made)"
_GO = r"(?:go|goes|going|went|gone)"

# Everyday verb phrases whose meaning is lost once small words ("up", "down", "back") are dropped.
_PHRASES: tuple[tuple[re.Pattern[str], str], ...] = tuple(
    (re.compile(pattern), f" {meaning} ")
    for pattern, meaning in (
        (r"\bups and downs\b|\bup and down\b|\bjump(?:s|ing|ed)? around\b|\ball over the place\b", "swing"),
        (r"\bstill (?:around|alive|here|going|standing|open|in business)\b", "survive"),
        (r"\b(?:get|gets|getting|got) rid of\b|\bdump(?:s|ing|ed)?\b", "sell"),
        (r"\bwhat (?:is|are|s) (?:a |an |the )?(\w+) (?:actually |really )?for\b", r"purpose \1"),
        (r"\bfall(?:s|ing)? apart\b|\bgo(?:es|ing)? downhill\b", "decline"),
        (r"\bbreak(?:s|ing)? even\b|\bpa(?:y|ys|id|ying) for itself\b", "payback"),
        (rf"\b{_GO} public\b", "ipo"),
        (r"\b1 ?\+ ?1 ?= ?3\b|\bone plus one\b", "synergy"),
        (rf"\b{_GO} (?:bust|broke|under|bankrupt|out of business)\b", "bankrupt"),
        (rf"\b{_GO}(?: \w+)? up\b", "rise"),
        (rf"\b(?:{_GO}|come|comes|came|coming)(?: \w+)? down\b", "drop"),
        (r"\b(?:pay|pays|paid|paying|give|gives|gave|giving)(?: \w+){0,2} back\b", "repay"),
        (r"\b(?:pay|pays|paid|paying) (?:off|down)\b", "repay"),
        (r"\b(?:put|puts|putting|set|setting) (?:\w+ )?(?:away|aside)\b", "save"),
        (r"\bleft over\b", "leftover"),
        (r"\btak(?:e|es|ing|en) over\b|\btook over\b", "takeover"),
        (
            r"\b(?:buy|buys|buying|bought) (?:up )?(?:another|a rival|a competitor|other) ?"
            r"(?:company|companies|firm|firms|business)?\b",
            "takeover",
        ),
        (r"\b(?:run|runs|running|ran) out of\b", "short"),
        (r"\bused to\b", ""),
        (r"\b(?:the )?last (?=(?:year|month|week|quarter|summer|decade)s?\b)", ""),  # not "will it last"
        (r"\bright now\b|\bat the moment\b", "now"),
        (r"\bin charge\b", "control"),
        (rf"\b{_MAKE} (?:more |less |enough |no |any |a |some )?money\b", "profit"),
        (r"\bpercent\b|%", "percent"),
        (r"\bworn? out\b|\bwear(?:s|ing)? out\b", "wear"),
        (r"\bzero\b|\bno\b(?= risk)", "without"),
    )
)

_SPELLINGS: tuple[tuple[str, str], ...] = (
    ("\u2019", "'"),
    ("risk-free", "riskfree"),
    ("risk free", "riskfree"),
    ("r&d", "rd"),
    ("d&a", "depreciation amortization"),
    ("t-bond", "tbond"),
    ("t-bill", "tbill"),
    ("cashflow", "cash flow"),
    ("start-up", "startup"),
    ("start up", "startup"),
    ("buy-back", "buyback"),
    ("buy back", "buyback"),
    ("lifecycle", "life cycle"),
    ("non-cash", "noncash"),
    ("non cash", "noncash"),
    ("'s ", " "),
    ("n't", "nt"),
    ("'", ""),
)

# Shorthand and nicknames: finance terms are indexed together with their full words, so either finds the other.
_SHORTHAND: dict[str, str] = {
    "wacc": "wacc weighted cost capital",
    "erp": "erp equity risk premium",
    "crp": "crp country risk premium",
    "capex": "capex capital expenditure",
    "ebitda": "ebitda operating income depreciation amortization",
    "ebit": "ebit operating income",
    "roic": "roic return invested capital",
    "roe": "roe return equity",
    "roc": "roc return capital",
    "fcff": "fcff free cash flow firm",
    "fcfe": "fcfe free cash flow equity",
    "cogs": "cogs cost goods sold",
    "rd": "rd research development",
    "npv": "npv net present value",
    "irr": "irr internal rate return",
    "dcf": "dcf discounted cash flow",
    "ipo": "ipo initial public offering",
    "ipos": "ipo initial public offering",
    "coke": "coca cola",
    "usa": "united states",
    "uk": "united kingdom",
    "britain": "united kingdom",
    "tbond": "treasury bond",
    "tbill": "treasury bill",
}

_IRREGULAR: dict[str, str] = {
    "paid": "pay",
    "sold": "sell",
    "bought": "buy",
    "spent": "spend",
    "owed": "owe",
    "owes": "owe",
    "grew": "grow",
    "fell": "fall",
    "rose": "rise",
    "lost": "lose",
    "kept": "keep",
    "losses": "loss",
    "people": "person",
    "lots": "many",
    "loads": "many",
    "several": "many",
    "various": "many",
    "different": "many",
}

STOP_WORDS = frozenset(
    "a about actually after again all already also always am an and another any anyone anything are around as at away "
    "basically be because been being between bit both but by can cannot cant cos could couldnt cuz did didnt do does "
    "doesnt doing done dont down each else enough etc even ever every exactly explain far first for from further get gets "
    "getting give given go goes going gonna good got had has have having he help her here hers him his how i id if ill im "
    "in instead into is isnt it its itself ive just kind know least less let lets like little long lot made make makes "
    "may me mean means might mine more most much must my need never next no nor not nothing now of off often ok okay on once "
    "one only or other our out over own perhaps please pretty put question questions quite rather really right s said same say says see "
    "seem seems she should shouldnt since so some something sometimes sort still stuff such sure t take tell than "
    "thanks that thats the their them then there theres these they thing things this those though through thru till to "
    "today too towards try trying two under until up upon us use usually very want was wasnt way we well were werent "
    "what whats when whenever where wheres whether which while who whom whos whose why will with without wont word words works "
    "would wouldnt yes yesterday yet you your yours youre".split()
) - {"own", "today", "without"}

_STEP2 = (
    ("ational", "ate"), ("tional", "tion"), ("enci", "ence"), ("anci", "ance"), ("izer", "ize"), ("abli", "able"),
    ("alli", "al"), ("entli", "ent"), ("eli", "e"), ("ousli", "ous"), ("ization", "ize"), ("ation", "ate"),
    ("ator", "ate"), ("alism", "al"), ("iveness", "ive"), ("fulness", "ful"), ("ousness", "ous"), ("aliti", "al"),
    ("iviti", "ive"), ("biliti", "ble"),
)  # fmt: skip
_STEP3 = (("icate", "ic"), ("ative", ""), ("alize", "al"), ("iciti", "ic"), ("ical", "ic"), ("ful", ""), ("ness", ""))
_STEP4 = (
    "al", "ance", "ence", "er", "ic", "able", "ible", "ant", "ement", "ment", "ent", "ion", "ou", "ism", "ate", "iti",
    "ous", "ive", "ize",
)  # fmt: skip


def _consonant(word: str, i: int) -> bool:
    if word[i] in "aeiou":
        return False
    return i == 0 or word[i] != "y" or not _consonant(word, i - 1)


def _measure(stem: str) -> int:
    """Count vowel-consonant sequences, Porter's rough syllable count."""
    count, previous = 0, True
    for i in range(len(stem)):
        current = _consonant(stem, i)
        if current and not previous:
            count += 1
        previous = current
    return count


def _has_vowel(stem: str) -> bool:
    return any(not _consonant(stem, i) for i in range(len(stem)))


def _short_syllable(word: str) -> bool:
    n = len(word)
    return (
        n > 2
        and _consonant(word, n - 1)
        and not _consonant(word, n - 2)
        and _consonant(word, n - 3)
        and word[-1] not in "wxy"
    )


def _strip_plural_and_tense(word: str) -> str:
    if word.endswith(("sses", "ies")):
        word = word[:-2]
    elif word.endswith("s") and not word.endswith("ss"):
        word = word[:-1]
    if word.endswith("eed"):
        return word[:-1] if _measure(word[:-3]) > 0 else word
    base = next(
        (word[: -len(end)] for end in ("ed", "ing") if word.endswith(end) and _has_vowel(word[: -len(end)])), ""
    )
    if not base:
        return word
    if base.endswith(("at", "bl", "iz")):
        return base + "e"
    if len(base) > 1 and base[-1] == base[-2] and _consonant(base, len(base) - 1) and base[-1] not in "lsz":
        return base[:-1]
    return base + "e" if _measure(base) == 1 and _short_syllable(base) else base


@lru_cache(maxsize=65536)
def stem(word: str) -> str:
    """Return the Porter stem of one lower-case word ("companies", "company" -> "compani")."""
    if len(word) <= 2 or not word.isalpha():
        return word
    word = _strip_plural_and_tense(word)
    if word.endswith("y") and _has_vowel(word[:-1]):
        word = word[:-1] + "i"
    for table in (_STEP2, _STEP3):
        for suffix, replacement in table:
            if word.endswith(suffix):
                if _measure(word[: -len(suffix)]) > 0:
                    word = word[: -len(suffix)] + replacement
                break
    for suffix in _STEP4:
        if word.endswith(suffix):
            base = word[: -len(suffix)]
            if _measure(base) > 1 and (suffix != "ion" or base[-1:] in ("s", "t")):
                word = base
            break
    if word.endswith("e"):
        base = word[:-1]
        if _measure(base) > 1 or (_measure(base) == 1 and not _short_syllable(base)):
            word = base
    return word[:-1] if word.endswith("ll") and _measure(word) > 1 else word


def words(text: str) -> list[str]:
    """Split text into lower-case words after folding spelling variants and everyday verb phrases."""
    lowered = text.lower()
    for source, target in _SPELLINGS:
        if source in lowered:
            lowered = lowered.replace(source, target)
    for pattern, meaning in _PHRASES:
        lowered = pattern.sub(meaning, lowered)
    return [part for word in _WORD.findall(lowered) for part in _SHORTHAND.get(word, word).split(" ")]


def content_words(text: str) -> list[str]:
    """Return the words that carry meaning: no stop words, single letters, or bare numbers."""
    return [w for w in words(text) if len(w) > 1 and w not in STOP_WORDS and not w.isdigit()]


def to_stem(word: str) -> str:
    """Stem one content word, folding irregular forms first ("bought" -> "buy")."""
    return stem(_IRREGULAR.get(word, word))


def terms(text: str) -> list[str]:
    """Return the searchable stems of a text, in order and with repeats."""
    return [to_stem(w) for w in content_words(text)]


def pairs(stems: list[str]) -> list[str]:
    """Return neighbouring stems as two-word terms ("market risk", "bottom up beta" minus small words)."""
    return [f"{a} {b}" for a, b in zip(stems, stems[1:], strict=False) if a != b]
