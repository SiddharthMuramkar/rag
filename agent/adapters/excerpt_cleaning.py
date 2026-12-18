"""Plain-reading cleanup for slide, transcript and course text that the offline tutor shows to learners.

Raw retrieved text still carries slide markup: CAPS deck headings, markdown headings, bullet glyphs,
"> " quote markers, raw URLs, chart picture text and words broken by PDF ligatures ("valuaFon").
These helpers turn that into plain sentences, or into "" when nothing readable is left, so the
composer can skip the paragraph instead of showing debris. Standard library only.
"""

from __future__ import annotations

import re

_DECK_TOPICS_PREFIX = re.compile(r"^\s*Key topics covered in Prof\.? Damodaran's deck:\s*", re.IGNORECASE)
_WALKTHROUGH_PREFIX = re.compile(r"^\s*Walkthrough focus:\s*", re.IGNORECASE)
_PICTURE_BLOCK = re.compile(r"<!--\s*Start of picture text\s*-->.*?(?:<!--\s*End of picture text\s*-->|$)", re.S)
_HTML_COMMENT = re.compile(r"<!--.*?(?:-->|$)", re.S)
_BREAK_TAG = re.compile(r"<br\s*/?>", re.IGNORECASE)
_HTML_TAG = re.compile(r"</?[A-Za-z][A-Za-z0-9]*(?:\s[^<>]*)?/?>")
_URL = re.compile(r"(?:https?://|www\.)\S+", re.IGNORECASE)
_URL_MARK = "\x00"
_LINK_LABEL = re.compile(r"\b(?:Slides?|Webcast|Video|Link|Spreadsheet|Post[- ]class test)\s*:\s*", re.IGNORECASE)
_LABELED_URL = re.compile(rf"{_LINK_LABEL.pattern}{_URL.pattern}", re.IGNORECASE)
_URL_SENTENCE = re.compile(rf"[^.!?\n]*{_URL_MARK}[^.!?\n]*[.!?]?")  # "See <link> for data." goes whole
_SESSION_LABEL = re.compile(r"^\s*Session Description\s*:\s*", re.IGNORECASE)
_DANGLING_EXERCISE = re.compile(r"\bExercise\s*:\s*(?:For [^.:]{1,80}:\s*)?a\.\s*$", re.IGNORECASE)
_EXERCISE_ENUM = re.compile(r"\b(Exercise\s*:\s*(?:For [^.:]{1,80}:\s*)?)a\.\s+(?=[A-Z])")
_QUOTE_MARKER = re.compile(r"(^|\n)\s*>\s?")
_INLINE_QUOTE = re.compile(r"(?<=[.!?])\s+>\s+")
_ARROW = re.compile(r"\s*-+>\s*")
_GLYPHS = "¨¤•▪■□◦●○◆◇➢➤►▶§"
_GLYPH_RUN = re.compile(f"[{_GLYPHS}]")
_INLINE_BULLET = re.compile(rf"[{_GLYPHS}]|(?:^|\s)[qo]\s+(?=[A-Z])")
_LIST_MARKER = re.compile(rf"^\s*(?:[-*+‐]\s+|[{_GLYPHS}]\s*|[qo]\s+(?=[A-Z]))+")
_PAGE_NUMBER = re.compile(r"^\s*\d{1,3}\s*$")
_ITALIC = re.compile(r"(?<![\w*])[_*]{1,2}([^_*\n]+?)[_*]{1,2}(?![\w*])")
_SESSION_HEADING = re.compile(r"\bSESSION\s+\d+[A-Z]?\s*:\s*", re.IGNORECASE)
_TITLE_SLIDE = re.compile(r"^\s*(?:SESSION\s+\d+[A-Z]?\s*:|Session\s+\d+[A-Z]?\s+[A-Z][^.!?:]*$)")
_HEADING_NUMBER = re.compile(r"^\s*(?:SESSION|CHAPTER)\s+\d+[A-Z]?\s*:\s*", re.IGNORECASE)
_CAPS_WORD = r"(?:[A-Z][A-Z0-9'’.\-/]+|[&:–—-])"
_CAPS_RUN = re.compile(rf"(?<![\w&])(?:{_CAPS_WORD}\s+){{2,}}{_CAPS_WORD}(?![\w&])")
_CAMEL_WORD = re.compile(r"\b[A-Za-z]*[a-z][A-Z][A-Za-z]*\b")
# Real brand and author names that look like ligature damage; everything else with an inner capital is debris.
_REAL_CAMEL_WORDS = frozenset(
    "BuyBacks CapEx OpEx ExxonMobil YouTube TikTok SoftBank DeBondt easyJet BlackScholes BlackRock ConEd LinkedIn"
    " LucasArts DreamWorks PayPal FedEx JPMorgan MasterCard PepsiCo PetroChina AstraZeneca GlaxoSmithKline WeWork"
    " eBay iPhone iPhones iPad iPads iPod iPods iTunes iCloud McKenzie McKinsey McDonald McDonalds McDonald's"
    " MacKenzie DuPont GameStop AirBnB".split()
)
_GLYPH_GARBLE = re.compile(r"[A-Za-z][<:?][a-z]|[a-z][0-9][a-z]")  # Es<ma<ng, Ra:os, Ge?ng, Ra9os
_FORMULA_GARBLE = re.compile(r"[a-z]\$|[A-Za-z][=+](?!\+)|=[A-Za-z]|(?:^|\s)[#'](?:\s|$)")
_SENTENCE_SPLIT = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9“\"(])")
_DOT_RUN = re.compile(r"(?:\.{2,}|…)+\.?")
_TRAILING_ELLIPSIS = re.compile(r"\s*…\s*$")
_SPACE_BEFORE_PUNCT = re.compile(r"\s+([,.;:!?])")
_LOWER_I = re.compile(r"(?<![\w'’])i(?=(?:['’](?:m|ve|ll|d)\b)|\s)")
_WHITESPACE = re.compile(r"\s+")
_LETTER = re.compile(r"[A-Za-z]")
_DANGLING_WORDS = frozenset(
    "a an and as at by for from in including into is of on or that the to with which are be than because between such".split()
)
_MIN_WORDS = 3
_LONG_SENTENCE_WORDS = 40
_AUTHOR_NAMES = frozenset({"aswath damodaran", "prof. damodaran", "damodaran"})


def _has_broken_word(text: str) -> bool:
    if _GLYPH_GARBLE.search(text):
        return True
    for match in _CAMEL_WORD.finditer(text):
        word = match.group(0)
        if word not in _REAL_CAMEL_WORDS and not word.startswith(("Mc", "Mac")):
            return True
    return False


def _is_garbled(sentence: str) -> bool:
    """True for PDF-ligature or formula debris that a reader cannot follow."""
    if _has_broken_word(sentence) or _FORMULA_GARBLE.search(sentence):
        return True
    visible = sentence.replace(" ", "")
    if not visible:
        return True
    letters = len(_LETTER.findall(visible))
    return letters / len(visible) < 0.6


def _drop_garbled_words(sentence: str) -> str:
    """Long run-on transcript text keeps its words; only the broken tokens go."""
    return " ".join(
        word for word in sentence.split() if not (_has_broken_word(word) or _FORMULA_GARBLE.search(f" {word} "))
    )


def _strip_caps_headings(text: str) -> str:
    text = _SESSION_HEADING.sub(" ", text)
    return _CAPS_RUN.sub(" ", text)


def _tidy(text: str) -> str:
    text = _WHITESPACE.sub(" ", text).strip()
    text = _SPACE_BEFORE_PUNCT.sub(r"\1", text)
    text = re.sub(r"([;:,])\1+", r"\1", text)
    return text.strip(" ;,:-‐–—")


def _strip_markup(text: str) -> str:
    """Remove markup shared by slides and course paragraphs, keeping line breaks."""
    text = _PICTURE_BLOCK.sub("\n", text)
    text = _HTML_COMMENT.sub("\n", text)
    text = _BREAK_TAG.sub("\n", text)
    text = _HTML_TAG.sub("", text)
    text = text.replace("\xad", "").replace("\ufffd", "")
    text = _LABELED_URL.sub(" ", text)
    text = _URL_SENTENCE.sub(" ", _URL.sub(_URL_MARK, text))
    text = _LINK_LABEL.sub(" ", text)
    text = _QUOTE_MARKER.sub(r"\1", text)
    text = _INLINE_QUOTE.sub(" ", text)
    text = _ARROW.sub(" → ", text)
    return _ITALIC.sub(r"\1", text)


def _slide_lines(text: str) -> list[str]:
    """Drop headings (with wrapped continuation lines), tables and page numbers; return readable items."""
    items: list[str] = []
    in_heading = False
    for raw in text.split("\n"):
        stripped = raw.strip()
        if not stripped:
            in_heading = False
            continue
        if stripped.startswith("#"):
            in_heading = True
            continue
        if in_heading and raw[:1].isspace() and not _LIST_MARKER.match(stripped):
            continue
        in_heading = False
        if "|" in stripped or _PAGE_NUMBER.match(stripped):  # table rows, even when not pipe-led
            continue
        is_item = bool(_LIST_MARKER.match(stripped))
        for position, piece in enumerate(_INLINE_BULLET.split(_LIST_MARKER.sub("", stripped))):
            piece = piece.strip()
            if not piece:
                continue
            if position == 0 and items and not is_item and not items[-1].endswith((".", "!", "?", ":")):
                items[-1] = f"{items[-1]} {piece}"
            else:
                items.append(piece)
    return items


def _finish(sentence: str) -> str:
    sentence = _LOWER_I.sub("I", sentence)
    if not sentence.endswith((".", "!", "?", ":", "…")):
        last_word = sentence.rsplit(" ", 1)[-1].lower()
        sentence = f"{sentence}{'…' if last_word in _DANGLING_WORDS else '.'}"
    return sentence[0].upper() + sentence[1:]


def _readable_sentences(text: str) -> list[str]:
    kept: list[str] = []
    for sentence in _SENTENCE_SPLIT.split(text):
        sentence = _tidy(_DOT_RUN.sub("…", _strip_caps_headings(sentence)))
        sentence = _TRAILING_ELLIPSIS.sub("", sentence)
        if len(sentence.split()) > _LONG_SENTENCE_WORDS:
            sentence = _drop_garbled_words(sentence)
        if len(sentence.split()) < _MIN_WORDS or _is_garbled(sentence):
            continue
        kept.append(_finish(sentence))
    return kept


def clean_excerpt(text: str) -> str:
    """Turn one retrieved slide, transcript or sheet excerpt into plain sentences ("" if nothing is readable)."""
    if not text or not text.strip():
        return ""
    if _DECK_TOPICS_PREFIX.match(text) or _WALKTHROUGH_PREFIX.match(text):
        return clean_course_paragraph(text)
    sentences: list[str] = []
    for item in _slide_lines(_strip_markup(text)):
        sentences.extend(_readable_sentences(item))
    return " ".join(sentences)


def clip(text: str, limit: int) -> str:
    """Shorten text to at most ``limit`` characters, ending on a sentence or a whole word."""
    text = text.strip()
    if len(text) <= limit:
        return text
    window = text[:limit]
    sentence_end = max(window.rfind(". "), window.rfind("? "), window.rfind("! "))
    if sentence_end >= limit // 2:
        return window[: sentence_end + 1]
    cut = window.rsplit(" ", 1)[0].rstrip(" ,;:-–—")
    return f"{cut}…"


def _clean_topic(topic: str) -> str:
    topic = _ITALIC.sub(r"\1", _HEADING_NUMBER.sub("", topic).replace("\ufffd", "")).strip()
    if _TITLE_SLIDE.match(topic) or re.match(r"(?i)session\s+\d+[a-z]?\b", topic):
        return ""
    if topic.isupper():
        topic = topic.capitalize()
    topic = _GLYPH_RUN.sub(" ", _strip_caps_headings(topic))
    topic = re.sub(r"^\s*\d+[A-Za-z]?[.)]\s+", "", topic)
    topic = _tidy(_DOT_RUN.sub("", topic)).rstrip(".")
    if len(topic) < 3 or not _LETTER.search(topic) or _is_garbled(topic):
        return ""
    return "" if topic.lower() in _AUTHOR_NAMES else topic


def _topic_list(body: str, lead: str) -> str:
    topics: list[str] = []
    for part in _GLYPH_RUN.sub(";", body).split(";"):
        topic = _clean_topic(part)
        if topic and topic.lower() not in {t.lower() for t in topics}:
            topics.append(topic)
    if not topics:
        return ""
    joined = "; ".join(topics)
    return f"{lead} {joined}" if joined.endswith(("?", "!")) else f"{lead} {joined}."


def clean_course_paragraph(text: str) -> str:
    """Clean one authored lesson paragraph; deck topic lists become "This lesson covers: …" ("" if empty)."""
    if not text or not text.strip() or _TITLE_SLIDE.match(text):
        return ""
    if _DECK_TOPICS_PREFIX.match(text):
        return _topic_list(_DECK_TOPICS_PREFIX.sub("", text), "This lesson covers:")
    if _WALKTHROUGH_PREFIX.match(text):
        return _topic_list(_WALKTHROUGH_PREFIX.sub("", text), "In this step:")
    body = _strip_markup(text)
    body = _SESSION_LABEL.sub("", body.strip())
    body = _EXERCISE_ENUM.sub(r"\1", body)
    body = _DANGLING_EXERCISE.sub("", body.strip())
    sentences: list[str] = []
    for item in _INLINE_BULLET.split(body):
        sentences.extend(_readable_sentences(_WHITESPACE.sub(" ", _LIST_MARKER.sub("", item))))
    return " ".join(sentences)
