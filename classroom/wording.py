"""Makes a reply fit to show: plain punctuation, no inside words, no flattery, never too long, never half a word."""

from __future__ import annotations

import re
import unicodedata
from itertools import pairwise

from agent.plain_language import INTERNAL_TERMS

MAX_PARAGRAPHS = 4
_CAREFUL_NEAR_LIMIT = 25  # words; closer to the limit than this, sentences are shown only once they are whole
_ABBREVIATIONS = frozenset("co corp dr e.g etc i.e inc jr ltd mr mrs ms no prof st u.k u.s vs".split())
# Hindi, Urdu, Arabic, Chinese and Japanese end their sentences with other marks. The last two put no space after one.
_ENDS = ".?…।॥۔؟。？"
_SENTENCE_END = re.compile(r"[.!?…।॥۔؟]+[\"”’')\]*]*(?=\s)|[。！？]+[\"”’')\]*」』）]*")
_NO_SPACES = re.compile(r"[\u0e00-\u0eff\u3040-\u30ff\u3400-\u9fff]")  # Thai, Lao, Japanese and Chinese
_BULLET = re.compile(r"^\s*(?:[-*•]|\d{1,2}[.)]|#{1,6})\s+")
_INSIDE_WORDS: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"</?[a-z_]+>"), ""),
    (re.compile(r"\[([^\]]*)\]\([^)]*\)"), r"\1"),
    (re.compile(r"https?://\S+"), ""),
    (re.compile(r"\byoutu\.be/\S+|\byoutube(?:-nocookie)?\.com\S*", re.I), ""),
    (re.compile(r"(?:\[|~)\d{1,2}:\d{2}(?:\s*[-–]\s*\d{1,2}:\d{2})?\]?|\b\d{1,2}:\d{2}\s*[-–]\s*\d{1,2}:\d{2}\b"), ""),
    (re.compile(r"\b(?:watch|play|hear)\s+(?:the\s+|this\s+)?(?:video|clip)\b", re.I), ""),
    (re.compile(r"\b(?:see|check|in|also\s+in)\s+the\s+extras?\b", re.I), ""),
    (re.compile(r"\balso\s+in\s+this\s+lecture\b", re.I), ""),
    (
        re.compile(
            r"\b(?:chunk|session|lesson|concept|beat|track|module|goal|obj|cturn|formula|fra|sw)\.[a-z0-9][\w.-]*\w"
        ),
        "",
    ),
    (re.compile(r"\blook_up\b"), "the lecture notes"),
    (re.compile(r"\bwork_out\b"), "the maths"),
    (re.compile(r"\b(?:system prompt|cited_chunk_ids|next_questions)\b", re.I), "how I work"),
    (re.compile(r"\b(in|on|from|at|of|see|during) step (?:[1-3]|one|two|three)\b", re.I), r"\1 this lesson"),
    (
        re.compile(r"\b(the|this|that|these|those|your|my|lecture|given|provided) (?:passages|excerpts)\b", re.I),
        r"\1 lectures",
    ),
    (re.compile(r"\b(the|this|that|lecture|given|provided) (?:passage|excerpt)\b(?! of time)", re.I), r"\1 lecture"),
    (re.compile(r"\(\s*[,;]?\s*\)|\[\s*[,;]?\s*\]"), ""),
)
_ONLY = re.compile(r"\bjust (?=\$?\d|(?:one|two|three|four|five|a few|a couple)\b)", re.I)
_FILLER = re.compile(
    r"\b(?:simply|obviously|basically|of course)\b,? ?"
    r"|\bjust (?!as\b|over\b|under\b|enough\b|before\b|after\b|like\b|about\b|right\b|short\b|in time\b|below\b|above\b"
    r"|behind\b|ahead\b|now\b|because\b|started\b|bought\b|been\b|opened\b|paid\b)",
    re.I,
)
_START_OF_SENTENCE = re.compile(r"(?:^|(?<=[.?!…:] ))[a-z]")
_JOINED_NAME = re.compile(r"(?<=[A-Za-z0-9])_(?=[A-Za-z0-9])")
_FLATTERY = re.compile(
    r"^(?:(?:wow|oh|ah|hey|hi|hello|yes|ok|okay)[,.] )?(?:(?:that['’]s|that is|this is|what) )?(?:an? )?"
    r"(?:really |very |such an? )?(?:great|good|excellent|fantastic|wonderful|brilliant|smart|amazing|perfect|awesome) "
    r"(?:question|point|thinking|observation|job|work|catch|instinct)\b[^.!?]{0,30}[.!?,:]+ *"
    r"|^(?:sure thing|sure|of course|absolutely|certainly|definitely|no problem|great|correct|awesome|perfect)[.,!] *"
    r"|^(?:i['’]m|i am) (?:so )?glad you asked[^.!?]{0,20}[.!?] *"
    r"|^(?:i['’]d|i would) be (?:happy|glad) to (?:help|explain)[^.!?]{0,40}[.!?] *",
    re.I,
)
# The next word settles these.
_UNDECIDED = re.compile(r"\b(?:step|system|relevance|passages?(?:\s+of)?|of|just(?:\s+(?:a|in))?)\W*$", re.I)
_OPENING_MARK = re.compile(r"\[|<(?=/?[a-z])")
_FLATTERY_STARTS = frozenset(
    "wow oh ah hey hi hello yes ok okay that's that’s that this what a an great good excellent fantastic wonderful "
    "brilliant smart amazing perfect awesome sure of absolutely certainly definitely no correct i'm i’m i i'd i’d".split()
)


def _without_emoji(text: str) -> str:
    """Drop emoji. The invisible mark that ties some of them together also ties letters in Hindi, and stays there."""
    kept: list[str] = []
    for i, ch in enumerate(text):
        if ch == "\u200d":
            in_a_word = kept and unicodedata.category(kept[-1])[0] in "LM" and text[i + 1 : i + 2].isalpha()
        else:
            in_a_word = ch != "\ufe0f" and (unicodedata.category(ch) != "So" or ch in "°©®™")
        if in_a_word:
            kept.append(ch)
    return "".join(kept)


def _without_filler(text: str) -> str:
    """Drop words that make something sound easy to a person who finds it hard, and mend the capital letter."""
    plain = _FILLER.sub("", _ONLY.sub("only ", text))
    if plain == text:
        return text
    return _START_OF_SENTENCE.sub(lambda first: first.group().upper(), plain)


def tidy(text: str) -> str:
    """Plain punctuation and plain words: no exclamation marks, emoji, dashes as commas, links, filler or inside terms."""
    for term in INTERNAL_TERMS:
        text = term.regex.sub(term.substitute, text)
    for pattern, plain in _INSIDE_WORDS:
        text = pattern.sub(plain, text)
    text = _without_emoji(text).replace("`", "")
    text = _JOINED_NAME.sub(" ", text)
    text = re.sub(r"\s*—\s*|\s+–\s+", ", ", text)
    text = re.sub(r"!*\?[!?]*", "?", text)
    text = re.sub(r"!+", ".", text).replace("！", "。")
    text = re.sub(r"\s+(?=[,.;:?।۔؟،](?:\s|$))", "", text)
    text = re.sub(r",(?=\s*[,.;:?])|^\s*,", "", text)
    return _without_filler(" ".join(text.split()))


def _is_abbreviation(word: str) -> bool:
    return word.lower().strip("(\"“'*").removesuffix(".") in _ABBREVIATIONS


def is_finished(sentence: str) -> bool:
    """Whether a sentence has its full stop, and not only the dot of "Prof."."""
    return bool(sentence) and sentence[-1] in _ENDS and not _is_abbreviation(sentence.split()[-1])


def sentence_spans(text: str) -> list[tuple[int, int]]:
    """Where each sentence starts and ends, without breaking after "Prof." or "vs."."""
    ends, start = [], 0
    for end in _SENTENCE_END.finditer(text):
        before = text[start : end.start()].split()
        if end.group().startswith(".") and before and _is_abbreviation(before[-1]):
            continue
        ends.append(end.end())
        start = end.end()
    edges = [0, *ends, len(text)]
    spans = [(a + len(text[a:b]) - len(text[a:b].lstrip()), a + len(text[a:b].rstrip())) for a, b in pairwise(edges)]
    return [(a, b) for a, b in spans if a < b]


def split_sentences(text: str) -> list[str]:
    """Split into sentences without breaking after "Prof." or "vs."."""
    return [text[start:end] for start, end in sentence_spans(text)]


def _without_flattery(text: str, *, whole: bool) -> str:
    """Drop a hollow opener such as "Great question". While streaming, wait until it is clear whether it is one."""
    words = text.split()
    if not whole and words and len(words) < 7 and words[0].lower().strip(".,!") in _FLATTERY_STARTS:
        return ""
    rest = _FLATTERY.sub("", text, count=1)
    return rest[:1].upper() + rest[1:] if rest and rest != text else text


def settled_text(text: str) -> str:
    """The start of a half-written paragraph that can no longer change: whole words, closed marks."""
    if text and not text[-1].isspace():
        text = text[: len(text) - len(text.split()[-1])]  # the last word is still being written
    if text.count("**") % 2:
        text = text[: text.rindex("**")]
    for mark in reversed(list(_OPENING_MARK.finditer(text))):
        if not re.search(r"[\]>)]", text[mark.end() :]):
            text = text[: mark.start()]
    undecided = _UNDECIDED.search(text)
    return text[: undecided.start()] if undecided else text


def _join(first: str, second: str) -> str:
    """Run two paragraphs together as sentences."""
    return f"{first} {second}" if first[-1:] in f'{_ENDS}:”"' else f"{first}. {second}"


def _paragraphs(say: list[str], *, whole: bool) -> list[str]:
    """Clean paragraphs, at most four. The last one is unfinished when `whole` is false."""
    lines = [line for item in say for line in (item.split("\n") if item else [""])]
    if lines and not whole:
        lines[-1] = settled_text(lines[-1])
    texts: list[str] = []
    for i, line in enumerate(lines):
        is_open = not whole and i == len(lines) - 1
        if line.count("**") % 2:
            line = line.replace("**", "")
        text = tidy(_BULLET.sub("", line))
        if not texts:
            text = _without_flattery(text, whole=not is_open)
        if text and len(texts) == MAX_PARAGRAPHS:
            texts[-1] = _join(texts[-1], text)
        elif text:
            texts.append(text)
    return texts


def _length(text: str) -> int:
    """How many words a text has. Where a language puts no spaces between words, two letters count as one."""
    return sum(max(1, len(_NO_SPACES.findall(word)) // 2) for word in text.split())


def _cut(sentence: str, limit: int) -> str:
    """Shorten one runaway sentence at a word."""
    return " ".join(sentence.split()[:limit]).rstrip(",;:-* ") + "…"


def _in_a_row(sentences: list[str]) -> str:
    """Sentences as one text, with a space between them unless the language does without."""
    return re.sub(r"(?<=[。？]) ", "", " ".join(sentences))


def fit(say: list[str], limit: int, *, whole: bool = True) -> list[str]:
    """The reply as the learner sees it, ending at a sentence within the word limit.

    With `whole=False` the reply is still being written, and this returns what is safe to show now. Each
    result starts with the one before it, and the finished reply starts with them all, so text never jumps.
    (The one exception is a single sentence too long to fit, which the writing rules forbid anyway.)
    """
    paragraphs = _paragraphs(say, whole=whole)
    shown: list[str] = []
    used, full = 0, False
    for i, paragraph in enumerate(paragraphs):
        kept: list[str] = []
        sentences = split_sentences(paragraph)
        for j, sentence in enumerate(sentences):
            words = sentence.split()
            is_last = i == len(paragraphs) - 1 and j == len(sentences) - 1
            still_open = is_last and not whole and not is_finished(sentence)
            room = limit - used - (_CAREFUL_NEAR_LIMIT if still_open else 0)
            if _length(sentence) > room:
                full = True
                if still_open and room > 0:
                    kept.append(" ".join(words[:room]))
                elif not still_open and not shown and not kept:
                    kept.append(_cut(sentence, limit))
                break
            kept.append(sentence)
            used += _length(sentence)
        if kept:
            shown.append(_in_a_row(kept))
        if full:
            break
    if whole and full and len(shown) > 1 and shown[-1].endswith(":"):  # a lead-in to something that did not fit
        shown.pop()
    return shown


def count_words(say: list[str]) -> int:
    """How long a reply is, in words."""
    return sum(map(_length, say))
