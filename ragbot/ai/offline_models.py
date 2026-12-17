"""Deterministic offline models: one Pydantic AI ``FunctionModel`` per agent role (SPEC 3.4).

Offline mode (``RAGBOT_OFFLINE=1``) and the tests run the four agents on these models. Each reads only
what a live model reads: the agent's instructions, where the deps are rendered as tagged blocks
(``ragbot.ai.deps``), and the user prompt. Each returns an output that is schema-valid, passes the
agent's output validator, cites only chunk ids present in the prompt, and makes no network call. Same
prompt, same output: no randomness, no clock.

- tutor: an Apple-Simple explanation quoting real sentences of the most relevant excerpts (term-overlap
  ranking); a free-form answer adds no claim the excerpts do not make, and gets the exact refusal sentence
  when they do not cover the question; in a lesson, concise micro-beats without duplicate UI chrome, crisp
  6-12 word next-action hints, and exact before -> after deltas on widget interactions. A lesson's welcome
  opens warmly in one sentence; a confused learner (the adaptive context block) gets reassurance, an everyday
  analogy and the simpler visual chosen for them.
- widget: a STRICT-valid widgets surface emitting the target widget directly as ``root`` (no ``experiment_note``
  wrapper), using step-specific fallbacks (``ragbot.ai.widget_fallbacks``) for ``ConceptBreakdownMap`` and
  ``FinancialComparisonTable``. ``WIDGET_BUILDERS`` is keyed by widget name; a target no builder makes
  (``LessonAssessmentCard``, issued only by the course's test endpoint) gets the closest widget
  (``WIDGET_FALLBACKS``).
- assessment: 4-5 questions mixing post-class items with lesson-derived ones; numeric answers are computed
  exactly from the calculator preset formulas (``PRESETS``, which mirror web/src/lib/finance/calculators.ts).
- judge: grounded when the answer is the refusal sentence, or when at least ``JUDGE_MIN_TERM_OVERLAP`` of
  its content terms appear in the excerpts.

Every model also streams (``streamed``): its stream function sends the same response, the output tool call's
arguments in one piece, so ``Agent.run_stream_events`` works offline.

The finance inputs are illustrative teaching values; every widget built on them says so.
"""

from __future__ import annotations

import functools
import html
import json
import math
import re
from collections import Counter
from collections.abc import AsyncIterator, Callable, Collection, Iterable, Mapping, Sequence
from dataclasses import dataclass, replace
from os import PathLike
from typing import Any, cast

from pydantic_ai.messages import ModelMessage, ModelRequest, ModelResponse, TextPart, ToolCallPart, UserPromptPart
from pydantic_ai.models.function import AgentInfo, DeltaToolCall, DeltaToolCalls, FunctionModel

from ragbot.a2ui_composer import (
    PRESET_INPUTS,
    _citation_card,
    _excerpt_item,
    _lecture_card,
    _slide_deck,
    _surface_messages,
    has_slide_png,
    slide_pngs_available,
)
from ragbot.a2ui_contract import (
    CALCULATOR_PRESET_NAMES,
    CATALOG_PATH,
    WIDGET_NAMES,
    WIDGETS_SURFACE_ID,
    CalculatorPreset,
    WidgetName,
)
from ragbot.ai.accounting_teaching import (
    build_confusion_paragraphs,
    build_interaction_paragraphs,
    build_intro_paragraphs,
    classify_sort_component,
    detect_misconception_tag,
    filter_plain_sentences,
    financial_statement_viewer_component,
    forbidden_pattern_for_step,
    income_statement_bridge_component,
    misconception_paragraphs,
    predict_check_component,
    tailor_adaptive_component_for_world,
)
from ragbot.ai.deps import (
    ADAPTIVE_TAG,
    ANSWER_TAG,
    CALCULATOR_PRESET_TAG,
    EXCERPT_TAG,
    EXCERPTS_TAG,
    GUIDED_EXPERIMENT_TAG,
    HISTORY_TAG,
    LESSON_CONTEXT_TAG,
    LESSON_MODE,
    LESSON_TAG,
    MODE_TAG,
    POSTCLASS_DOC_TYPES,
    POSTCLASS_TAG,
    QUESTION_TAG,
    STEP_ID_TAG,
    STEP_TITLE_TAG,
    TARGET_WIDGET_TAG,
    WIDGET_INTERACTION_TAG,
    is_default_lesson_prompt,
    restore,
)
from ragbot.ai.schemas import (
    MAX_ASSESSMENT_QUESTIONS,
    MIN_ASSESSMENT_QUESTIONS,
    AdaptiveWidgetDirective,
    AssessmentOption,
    AssessmentQuestion,
    Difficulty,
    GeneratedAssessment,
    GroundingVerdict,
    ModelRole,
    QuestionKind,
    SimplificationAngle,
    TutorTurnOutput,
)
from ragbot.ai.widget_fallbacks import comparison_table_component, concept_map_component, lookup_formula_card
from ragbot.answer import REFUSAL, RetrievedChunk
from ragbot.filters import SOURCE_KINDS, SourceKind

OFFLINE_MODEL_PREFIX = "ragbot-offline"
TUTOR_MIN_COVERAGE = 0.6  # share of the question's content terms one excerpt must contain to be answered
JUDGE_MIN_TERM_OVERLAP = 0.6  # share of the answer's content terms that must appear in the excerpts
MAX_QUOTED_EXCERPTS = 3
POSTCLASS_QUOTA = 2  # at most this many post-class questions per assessment
MAX_CITED_EXCERPTS = 2
NUMERIC_TOLERANCE_PCT = 1.0
REFUSAL_HINT = "Ask about a concept from the course, or choose a course to narrow the search."
# Crisp 6-12 word lesson hints (never duplicate the full guided_experiment string).
VISUAL_HINT = "Try the prompt in this visual, or ask a question."
EXPLORE_HINT = "Explore the interactive visual, or ask a question about this step."
NEXT_STEP_HINT_TEMPLATE = "When you're ready, continue to step {next_order} of {count}."
MASTERY_HINT = "Every concept is complete. Take the Mastery Test next."

# ---------------------------------------------------------------------------------------------------
# Text: terms, sentences, number formatting
# ---------------------------------------------------------------------------------------------------

STOPWORDS = frozenset(
    """
    a about above after again against all also am an and any are as at be because been before being below
    between both but by can could did do does doing done down during each either else etc few for from further
    get gets give given go goes going had has have having he her here hers him his how however i if in into is
    it its itself just let like many may me might more most much must my no nor not now of off on once one only
    or other our out over own per please put same say says said see she should so some such take taken tell than
    that the their them then there these they this those through thus to too under until up upon us use used
    using very via vs want was we well were what when where whether which while who whom why will with within
    without would yes yet you your explain describe mean means meaning define definition example examples know
    need needs think really ok okay course courses class lecture lectures professor damodaran aswath material
    materials question questions answer help understand important matter matters way ways thing things make
    makes made come keep look find show try work call behind happen happens happened seem seems hmm
    don doesn didn isn aren wasn weren hasn haven hadn won wouldn couldn shouldn ll ve re
    """.split()
)  # the last line: what is left of a contraction ("don't", "I've") once its apostrophe splits it
STEM_CHARS = 6  # a term is a word's first six letters: "forecasting" and "forecast", "computed" and "computation"

_WORD = re.compile(r"[a-z0-9]+")

ACRONYMS: dict[str, str] = {
    "WACC": "weighted average cost of capital",
    "CAPM": "capital asset pricing model",
    "ERP": "equity risk premium",
    "NPV": "net present value",
    "IRR": "internal rate of return",
    "DCF": "discounted cash flow",
    "FCFF": "free cash flow to the firm",
    "FCFE": "free cash flow to equity",
    "ROIC": "return on invested capital",
    "ROC": "return on capital",
    "ROE": "return on equity",
    "EBITDA": "earnings before interest, taxes, depreciation and amortization",
    "EBIT": "earnings before interest and taxes",
    "NOPAT": "net operating profit after taxes",
    "YTM": "yield to maturity",
    "COGS": "cost of goods sold",
    "GARP": "growth at a reasonable price",
    "CRP": "country risk premium",
}


# The names the course spells acronyms out as. A text using one has the acronym's term too, so "What is WACC?"
# finds "the cost of capital is ...": the course calls WACC the cost of capital throughout.
_LONG_NAMES: dict[str, str] = {
    **{" ".join(expansion.split()): acronym.lower() for acronym, expansion in ACRONYMS.items()},
    "cost of capital": "wacc",
}
_NAME_WORDS = max(len(name.split()) for name in _LONG_NAMES)
_LONG_NAME = re.compile(
    rf"(?<![a-z0-9])(?:{'|'.join(re.escape(name).replace(r'\ ', r'\s+') for name in sorted(_LONG_NAMES, key=len, reverse=True))})(?![a-z0-9])"
)


def terms(text: str) -> set[str]:
    """Lowercase content terms: stopwords and one-letter words dropped, a plural "s" trimmed (not "ss"), and
    each word cut to its first STEM_CHARS letters, so inflections of one word match. A spelled-out acronym
    ("cost of capital") adds the acronym's term ("wacc")."""
    lowered = text.lower()
    found: set[str] = set()
    for word in _WORD.findall(lowered):
        if len(word) < 2 or word in STOPWORDS:
            continue
        if len(word) > 3 and word.endswith("s") and not word.endswith("ss"):
            word = word[:-1]
        found.add(word[:STEM_CHARS])
    found.update(_LONG_NAMES[" ".join(match.group(0).split())] for match in _LONG_NAME.finditer(lowered))
    return found


# Words that frame a question rather than name its subject ("According to the slides, how is WACC calculated?").
# They never count toward the share of a question an excerpt must cover.
QUESTION_FRAME_TERMS = frozenset(
    terms(
        """
        according slide slides chart charts figure figures graph table list listed respect regard regarding
        session sessions lecture lectures video videos transcript calculate calculated calculating calculation
        compute computed computing computation estimate estimated estimating estimation determine determined
        discuss discussed described described tell called
        """
    )
)


# Words that ask for a kind of explanation, set its pace, steer the lesson or acknowledge it, rather than name a
# subject: "Explain WACC simply", "Give me an overview of WACC", "I'm confused. Can you clarify?", "Let's go on
# to the next step", "What if I double the inputs?", "Thanks, that makes sense". Unlike the framing words they
# go even from a message that has nothing else: such a message names no subject at all.
CONVERSATION_TERMS = frozenset(
    terms(
        """
        simple simply simpler simplify basic basics basically overview summary summarize summarise recap idea
        ideas concept concepts intuition intuitive intuitively explained explaining elaborate clarify
        clarification clearer clearly confused confusing confusion lost slow slower slowly detail details
        breakdown analogy analogies care thanks thank sense sure great cool nice got lesson lessons step steps
        teach teaching learn learning word words next previous repeat slider sliders widget button click input
        inputs
        """
    )
)
# Idioms whose words would otherwise read as a subject ("a real-world example", "walk me through it", "the big
# picture", "in simple terms", "break it down"), and conversational words whose stem a finance term shares
# ("continue" with "continuing value", "explanation" with "explanatory variable"): these go only in this form.
_CONVERSATION_IDIOM = re.compile(
    r"(?<![a-z0-9])(?:real[\s-]+(?:world|life)|walk\s+(?:me\s+|us\s+)?through|big\s+picture"
    r"|(?:simple|plain|layman'?s|everyday)\s+(?:terms|english)"
    r"|break\s+(?:(?:it|this|that|them|these|those)\s+)?down|continue[ds]?|explanations?)(?![a-z0-9])"
)


def content_terms(text: str) -> set[str]:
    """The terms that name what ``text`` is about: its terms without the conversational ones, and without the
    question-framing ones unless nothing else is left."""
    found = terms(_CONVERSATION_IDIOM.sub(" ", text.lower())) - CONVERSATION_TERMS
    return (found - QUESTION_FRAME_TERMS) or found


# Words too common in finance to tie a text to one topic: a post-class question to one lesson step, or a
# learner's message to a subject outside the course.
GENERIC_TERMS = frozenset(
    terms(
        """
        estimate estimated value values rate rates firm firms company companies following best true false
        statement likely number year years time
        """
    )
)


_HTML_TAG = re.compile(r"</?[a-zA-Z][^>]*>")
_EMPHASIS = re.compile(r"(?<![A-Za-z0-9])_(?=\S)|(?<=\S)_(?![A-Za-z0-9])")
_PRIVATE_USE = re.compile(r"[\ue000-\uf8ff]")  # symbol-font glyphs of PDF bullets and digits
_GLYPH = "¨¤§•▪◦"  # bullet glyphs of the slides
# A line that opens a list item: a markdown marker, a number, a bullet glyph, or the "q" and "o" bullets
# of some slides, in any combination ("- ¨ ", "- q ", "1. ", "§ "). A marker needs the space after it, so a
# negative number or a decimal ("-0.35", "1.5 times") keeps its sign and digits.
_LINE_BULLET = re.compile(rf"^(?:(?:[-*+]|\d{{1,2}}[.)])\s+|[{_GLYPH}]+\s*|[qo]\s+(?=[A-Z<\"“(]))+")
# A bullet in the middle of a line: a glyph anywhere, or a "q" bullet between words ("allow for: q Comparisons").
_INLINE_BULLET = re.compile(rf"\s*[{_GLYPH}]+\s*|(?<=[a-z,:;.)])\s+q\s+(?=[A-Z])")
_SKIPPED_LINE = re.compile(r"[\d\s.\ufffd_*]+|[_*\s]*Aswath Damodaran[\s\ufffd\d_*]*")  # page numbers, footers
_FOOTER = re.compile(r"\s*Aswath Damodaran[\s\ufffd\d_*]*$")  # a slide footer at the end of a line
# A sentence ends at ".", "!" or "?", or at one inside quotes ('... all its debt?" If it does, ...').
_SENTENCE_SPLIT = re.compile(r"(?:(?<=[.!?])|(?<=[.!?][\"”]))\s+(?=[A-Z0-9\"“(])")
MIN_SENTENCE_WORDS = 6
MAX_SENTENCE_WORDS = 60
MIN_SENTENCE_TERMS = 3  # a sentence of names, numbers and stopwords teaches nothing
WINDOW_WORDS = 30  # a passage of unpunctuated transcript text


_PICTURE_START, _PICTURE_END = "<!-- Start of picture text -->", "<!-- End of picture text -->"
_PICTURE_TEXT = re.compile(rf"{re.escape(_PICTURE_START)}.*?(?:{re.escape(_PICTURE_END)}|\Z)", re.DOTALL)
_COMMENT = re.compile(r"<!--.*?(?:-->|\Z)", re.DOTALL)


def _drop_picture_text(text: str) -> str:
    """Text without the flattened words of pictures, including a picture cut off by the chunk's start."""
    end = text.find(_PICTURE_END)
    if end >= 0 and _PICTURE_START not in text[:end]:
        text = text[end + len(_PICTURE_END) :]
    return _COMMENT.sub(" ", _PICTURE_TEXT.sub(" ", text))


_CODE_BULLET = re.compile(r"`[oq]`")


def _plain_line(line: str) -> str:
    """A line without symbol-font glyphs, soft hyphens, runs of dashes, or bold, strike and code marks. An "o"
    or "q" bullet set as code ("`o` In my view ... `o` Value assets") becomes a bullet glyph."""
    line = _CODE_BULLET.sub(" • ", line.replace("\xad", "").replace("‐", "-")).replace("`", "")
    line = _PRIVATE_USE.sub("", line)
    return re.sub(r"-{2,}", "-", line.replace("~~", " ").replace("**", " ").replace("__", " "))


def text_blocks(text: str) -> list[str]:
    """Corpus text as plain prose blocks: one per list item or paragraph, without HTML, picture text, emphasis
    marks, headings, tables, bullets, page numbers or slide footers. A list item's wrapped lines stay in its
    block, and so do the items of a list that a line ending in ":" introduces ("allow for: Comparisons across
    companies; Comparisons across time"); any other bullet, at a line's start or in its middle, starts a block."""
    blocks: list[str] = []
    current: list[str] = []
    listing = False  # the current block is a list's introduction and its items so far

    def flush() -> None:
        nonlocal listing
        joined = " ".join(_EMPHASIS.sub("", " ".join(current)).split())
        if joined:
            blocks.append(joined)
        current.clear()
        listing = False

    def item() -> None:  # a bullet: a new block, unless it goes on with a list
        nonlocal listing
        before = " ".join(current).rstrip()
        if not (listing or before.endswith(":")):
            flush()
            return
        if listing and before and not before.endswith((".", ";", ":", "!", "?")):
            current[-1] = f"{current[-1].rstrip()};"
        listing = True

    for raw in _HTML_TAG.sub(" ", _drop_picture_text(text)).splitlines():
        line = _FOOTER.sub("", _plain_line(raw)).strip()
        continued = bool(current) and raw[:1].isspace()  # an indented line goes on with its list item: "  2009"
        if not line or (not continued and (line.startswith(("|", "#")) or _SKIPPED_LINE.fullmatch(line))):
            flush()
            continue
        stripped = _LINE_BULLET.sub("", line)
        if stripped != line:
            item()
        first, *rest = _INLINE_BULLET.split(stripped)
        current.append(first)
        for part in rest:
            item()
            current.append(part)
    flush()
    return blocks


def clean_text(text: str) -> str:
    """Corpus text as one line of plain prose (see ``text_blocks``)."""
    return " ".join(text_blocks(text))


_PROSE_TOKEN = re.compile(r"[\"“(]?[A-Za-z][A-Za-z'’-]*[\"”)]?[,.;:!?]?")
MIN_PROSE_SHARE = 0.8  # share of a sentence's tokens that must be words: tables and charts read as numbers
# An answer option of a test: "b. The pre-tax cost of debt", "(a) Differences in ...", or a stem that ends
# on the next option's letter ("... the cost of capital? a.").
_OPTION = re.compile(r"^\(?[a-hA-H][.)]\s|\s\(?[a-h][.)]?$")


TITLE_CAPS_SHARE = 0.6  # share of a line's longer words that are capitalized in a title or a diagram's labels


def is_title(line: str) -> bool:
    """True for a slide title or a diagram's labels set as a line ("Risk Profiles and Costs of Equity",
    "Benefits of debt Costs of debt Tax benefits Expected Bankruptcy Cost ..."): mostly capitalized words, and
    no punctuation at the end that a sentence or a list's introduction would have."""
    long_words = [word for word in re.findall(r"[A-Za-z][A-Za-z'’-]*", line) if len(word) > 3]
    if len(long_words) < 2 or line.rstrip('"”)').endswith((".", "!", "?", ":")):
        return False
    return sum(word[0].isupper() for word in long_words) / len(long_words) >= TITLE_CAPS_SHARE


def is_prose(sentence: str) -> bool:
    """True when the sentence reads as teaching prose: mostly words (not a flattened table or chart label),
    no unreadable characters, enough content terms, and neither a question, a title, nor a test's answer
    option."""
    tokens = sentence.split()
    if not tokens or "\ufffd" in sentence or sentence.rstrip('"”').endswith("?") or _OPTION.search(sentence):
        return False
    if sum(1 for token in tokens if _PROSE_TOKEN.fullmatch(token)) / len(tokens) < MIN_PROSE_SHARE:
        return False
    return len(terms(sentence)) >= MIN_SENTENCE_TERMS and not is_title(sentence)


def is_formula(line: str) -> bool:
    """True for a slide's definition line: a name in words, " = ", then its formula ("Cost of capital = Cost of
    Equity (Equity/ (Debt + Equity)) + Pre-tax cost of debt (1- tax rate) (Debt/ (Debt + Equity)")."""
    name, equals, formula = line.partition(" = ")
    if not (equals and formula.strip()) or "\ufffd" in line or _OPTION.search(line):
        return False
    return all(_PROSE_TOKEN.fullmatch(token) for token in name.split()) and len(terms(line)) >= MIN_SENTENCE_TERMS


def sentences(text: str) -> list[str]:
    """Whole prose sentences and definition lines (``is_formula``) of a passage, of a readable length, in
    order."""
    found: list[str] = []
    for block in text_blocks(text):
        for part in _SENTENCE_SPLIT.split(block):
            sentence = part.strip(" -–—:;,")
            if MIN_SENTENCE_WORDS <= len(sentence.split()) <= MAX_SENTENCE_WORDS and (
                is_prose(sentence) or is_formula(sentence)
            ):
                found.append(sentence)
    return found


@dataclass(frozen=True)
class Passage:
    """The part of a text most relevant to a query: a whole sentence, or a window of unpunctuated text."""

    text: str
    overlap: int  # query terms it contains
    whole_sentence: bool


def best_passage(text: str, query: set[str]) -> Passage:
    """The sentence sharing the most terms with ``query`` (the earliest on a tie). When no sentence shares
    one (a transcript has no punctuation to split on), the WINDOW_WORDS-word window that shares the most: one
    opening just before a word of the query, so the passage reads on from it, marked with "…" where it cuts
    the text. An empty passage when nothing shares a term."""
    best = Passage("", 0, True)
    for sentence in sentences(text):
        overlap = len(terms(sentence) & query)
        if overlap > best.overlap:
            best = Passage(sentence, overlap, True)
    if best.overlap:
        return best
    for block in text_blocks(text):  # a window never runs from one list item or paragraph into the next
        words = block.split()
        last_start = max(len(words) - WINDOW_WORDS, 0)
        # A window opens up to _NAME_WORDS words before a query word: the span that finds a long name too.
        starts = (
            min(index, last_start)
            for index in range(len(words))
            if terms(" ".join(words[index : index + _NAME_WORDS])) & query
        )
        for start in dict.fromkeys(starts):
            window = words[start : start + WINDOW_WORDS]
            overlap = len(terms(" ".join(window)) & query)
            if overlap > best.overlap and is_prose(" ".join(window).rstrip("?")):
                opening = "…" if start > 0 else ""
                closing = "…" if start + WINDOW_WORDS < len(words) else ""
                best = Passage(f"{opening}{' '.join(window)}{closing}", overlap, False)
    return best


# Post-class tests: their stems and options are not teaching (most options are wrong on purpose).
TEST_DOC_TYPES = frozenset(POSTCLASS_DOC_TYPES - {"soln"})
_SOLN_EXPLANATION = re.compile(r"^_*explanation\s*[:.-]?\s*(.*?)_*$", re.IGNORECASE)
_SOLN_LIST_MARKER = re.compile(r"^[-*]\s+")
_SOLN_NUMBER = re.compile(r"^(?:\*\*)?\s*\d{1,2}[.)]\s+")
_SOLN_OPTION = re.compile(r"^(?:\*\*)?\s*\(?[a-h][.)]\s+")


def solution_text(text: str) -> str:
    """The teaching part of a post-class solution: its explanations and correct answers, without the wrong
    options it lists. An answer is an option in bold, or an option right after its question's number
    ("1. **d. Measured inflation ...** Mistakes ...", "1. b. False. Data does not ..."): it keeps its text,
    without the letter, and so does the explanation after it on a numbered line. Any other option is dropped."""
    kept: list[str] = []
    for raw in text.splitlines():
        line = _SOLN_LIST_MARKER.sub("", raw.strip())
        explanation = _SOLN_EXPLANATION.match(line)
        if explanation:
            kept.append(explanation.group(1))
            continue
        numbered = _SOLN_NUMBER.match(line)
        body = line[numbered.end() :] if numbered else line
        option = _SOLN_OPTION.match(body)
        if option is None:
            kept.append(body)
            continue
        bold = "**" in line[: len(line) - len(body) + option.end()]  # the bold opens before the letter
        if not (bold or numbered):
            continue  # an unmarked option: a wrong answer, never teaching
        marked, closed, after = body[option.end() :].partition("**")
        # After a bold answer, a numbered line goes on with its explanation; an option line, with the next option.
        kept.append(f"{marked} {after}" if numbered or not closed else marked)
    return "\n\n".join(kept)


def teaching_text(chunk: RetrievedChunk) -> str:
    """The text of an excerpt the tutor may teach from: none of a post-class test, the explanations and
    correct answers of a post-class solution, all of anything else."""
    if chunk.doc_type in TEST_DOC_TYPES:
        return ""
    if chunk.doc_type in POSTCLASS_DOC_TYPES:
        return solution_text(chunk.text)
    return chunk.text


def num(value: float, digits: int = 2) -> str:
    """A number with thousands separators and at most ``digits`` decimals, trailing zeros dropped."""
    text = f"{value:,.{digits}f}"
    if "." in text:
        text = text.rstrip("0").rstrip(".")
    return "0" if text in {"-0", ""} else text


def with_unit(value: float, unit: str) -> str:
    """A value with its unit: 8.35%, 1.17, $1,000, 1,268.36 $M, 5 years."""
    text = num(value)
    if unit == "%":
        return f"{text}%"
    if unit == "$":
        return f"-${text[1:]}" if text.startswith("-") else f"${text}"
    return f"{text} {unit}" if unit else text


def signed_delta(delta: float, unit: str) -> str:
    """A signed change: +25 pts for percent units, -0.71, +$112.86."""
    sign = "+" if delta > 0 else "-" if delta < 0 else "±"
    magnitude = num(abs(delta))
    if unit == "%":
        return f"{sign}{magnitude} pts"
    if unit == "$":
        return f"{sign}${magnitude}"
    return f"{sign}{magnitude}{' ' + unit if unit else ''}"


def keyword_in(text: str, keyword: str) -> bool:
    return re.search(rf"(?<![a-z0-9]){re.escape(keyword)}(?![a-z0-9])", text.lower()) is not None


def _glossary_suffix(text: str) -> str:
    """A plain "Terms" line defining each acronym used in ``text``, in order of first use, or ""."""
    lowered = text.lower()
    found: list[tuple[int, str]] = []
    for acronym, expansion in ACRONYMS.items():
        match = re.search(rf"(?<![A-Za-z]){re.escape(acronym)}(?![A-Za-z])", text)
        if match is not None and expansion.lower() not in lowered:
            found.append((match.start(), f"{acronym} = {expansion}"))
    if not found:
        return ""
    return f"*Terms:* {'; '.join(entry for _, entry in sorted(found))}."


def with_glossary(text: str) -> str:
    """``text`` plus a "Terms" line that defines each acronym it uses, in order of first use."""
    suffix = _glossary_suffix(text)
    return f"{text}\n\n{suffix}" if suffix else text


# ---------------------------------------------------------------------------------------------------
# Calculator presets: the formulas of web/src/lib/finance/calculators.ts, with teaching defaults
# ---------------------------------------------------------------------------------------------------

Inputs = Mapping[str, float]
Results = dict[str, float | None]


def annuity_factor(rate: float, years: float) -> float:
    """Present value of 1 a year for ``years`` years at ``rate`` (decimal). A zero rate gives ``years``."""
    if abs(rate) < 1e-12:
        return years
    return (1.0 - math.pow(1.0 + rate, -years)) / rate


def _finite(value: float) -> float | None:
    return value if math.isfinite(value) else None


def irr_percent(investment: float, cash_flow: float, life: float) -> float | None:
    """IRR in percent of an annuity project, by bisection on [-99%, 1000%]. None when it has no root there."""
    if (investment == 0 and cash_flow == 0) or life == 0:
        return None

    def npv_at(rate: float) -> float:
        return -investment + cash_flow * annuity_factor(rate, life)

    low, high = -0.99, 10.0
    f_low, f_high = npv_at(low), npv_at(high)
    if not (math.isfinite(f_low) and math.isfinite(f_high)) or f_low * f_high > 0:
        return None
    for _ in range(200):
        middle = (low + high) / 2
        f_middle = npv_at(middle)
        if f_low * f_middle <= 0:
            high = middle
        else:
            low, f_low = middle, f_middle
    return _finite((low + high) / 2 * 100)


def _wacc(i: Inputs) -> Results:
    cost_of_equity = i["riskFreeRate"] + i["beta"] * i["equityRiskPremium"]
    after_tax_debt = i["preTaxCostOfDebt"] * (1 - i["taxRate"] / 100)
    weight = i["debtRatio"] / 100
    return {
        "costOfEquity": _finite(cost_of_equity),
        "afterTaxCostOfDebt": _finite(after_tax_debt),
        "wacc": _finite((1 - weight) * cost_of_equity + weight * after_tax_debt),
    }


def _capm_beta(i: Inputs) -> Results:
    levered = i["unleveredBeta"] * (1 + (1 - i["taxRate"] / 100) * i["debtToEquity"] / 100)
    return {
        "leveredBeta": _finite(levered),
        "capmCostOfEquity": _finite(i["riskFreeRate"] + levered * i["equityRiskPremium"]),
    }


def _dcf_tv(i: Inputs) -> Results:
    growth, rate = i["terminalGrowth"] / 100, i["wacc"] / 100
    if not rate > growth:
        return {"terminalValue": None, "pvTerminalValue": None}
    terminal = i["finalYearFcf"] * (1 + growth) / (rate - growth)
    return {
        "terminalValue": _finite(terminal),
        "pvTerminalValue": _finite(terminal / (1 + rate) ** i["yearsToTerminal"]),
    }


def _npv_irr(i: Inputs) -> Results:
    npv = -i["initialInvestment"] + i["annualCashFlow"] * annuity_factor(i["discountRate"] / 100, i["projectLife"])
    return {"npv": _finite(npv), "irr": irr_percent(i["initialInvestment"], i["annualCashFlow"], i["projectLife"])}


def _debt_tradeoff(i: Inputs) -> Results:
    tax, cost = i["taxRate"] / 100, i["costOfDebt"] / 100
    levered = i["unleveredFirmValue"] + tax * i["debtAmount"]
    return {
        "annualTaxShield": _finite(tax * cost * i["debtAmount"]),
        "leveredFirmValue": _finite(levered),
        "debtToValue": None if levered == 0 else _finite(i["debtAmount"] / levered * 100),
    }


def _tvm_pv_fv(i: Inputs) -> Results:
    rate, growth, years, cash = i["discountRate"] / 100, i["growthRate"] / 100, i["years"], i["cashFlow"]
    return {
        "presentValue": _finite(cash / (1 + rate) ** years),
        "futureValue": _finite(cash * (1 + rate) ** years),
        "annuityPv": _finite(cash * annuity_factor(rate, years)),
        "perpetuityPv": _finite(cash / (rate - growth)) if rate > growth else None,
    }


def _bond_valuation(i: Inputs) -> Results:
    coupon = i["faceValue"] * i["couponRate"] / 100
    rate, years = i["yieldToMaturity"] / 100, i["yearsToMaturity"]
    price = coupon * annuity_factor(rate, years) + i["faceValue"] / (1 + rate) ** years
    return {
        "annualCoupon": _finite(coupon),
        "bondPrice": _finite(price),
        "currentYield": _finite(coupon / price * 100) if price > 0 else None,
    }


def _fcff_reinvestment(i: Inputs) -> Results:
    nopat = i["ebit"] * (1 - i["taxRate"] / 100)
    reinvestment = nopat * i["reinvestmentRate"] / 100
    return {
        "nopat": _finite(nopat),
        "reinvestment": _finite(reinvestment),
        "fcff": _finite(nopat - reinvestment),
        "expectedGrowth": _finite(i["reinvestmentRate"] / 100 * i["returnOnCapital"]),
    }


def _excess_return(i: Inputs) -> Results:
    cost = i["costOfCapital"]
    return {
        "excessReturn": _finite(i["returnOnCapital"] - cost),
        "returnMultiple": None if cost == 0 else _finite(i["returnOnCapital"] / cost),
    }


@dataclass(frozen=True)
class InputSpec:
    key: str
    symbol: str
    label: str
    value: float
    min: float
    max: float
    step: float
    unit: str
    description: str


@dataclass(frozen=True)
class OutputSpec:
    key: str
    label: str
    unit: str
    highlight: bool = False
    formula_key: str = ""  # the custom-grammar formula; a named preset uses ``key``


@dataclass(frozen=True)
class PresetSpec:
    """A calculator preset: inputs with teaching defaults, formulas, and the teaching text around them."""

    name: CalculatorPreset
    title: str
    short_label: str
    formula_latex: str
    inputs: tuple[InputSpec, ...]
    outputs: tuple[OutputSpec, ...]
    evaluate: Callable[[Inputs], Results]
    headline: str  # the output a quiz or numeric question asks for
    intuition: str
    question: str  # a numeric question about the headline output; {key} fields take the inputs
    hint: str
    explain: Callable[[Inputs, Results], str]
    mistakes: Callable[[Inputs], tuple[float, float, float]]  # three wrong headline answers
    # The sensitivity grid: rows input, rows, columns input, columns. Each holds its input's default.
    grid: tuple[str, tuple[float, ...], str, tuple[float, ...]]
    keywords: tuple[str, ...]

    @property
    def defaults(self) -> dict[str, float]:
        return {item.key: item.value for item in self.inputs}

    def input(self, key: str) -> InputSpec:
        return next(item for item in self.inputs if item.key == key)

    def results(self, overrides: Mapping[str, float] | None = None) -> Results:
        return self.evaluate({**self.defaults, **(overrides or {})})

    def output(self, key: str) -> OutputSpec:
        return next(item for item in self.outputs if item.key == key)

    @property
    def labels(self) -> dict[str, tuple[str, str]]:
        """Each input's and output's label and unit, by key."""
        values: list[InputSpec | OutputSpec] = [*self.inputs, *self.outputs]
        return {item.key: (item.label, item.unit) for item in values}

    def headline_value(self, overrides: Mapping[str, float] | None = None) -> float:
        value = self.results(overrides)[self.headline]
        if value is None:  # pragma: no cover - the defaults and question_inputs always compute
            raise ValueError(f"preset {self.name} has no headline value for these inputs")
        return round(value, 2)

    def numeric_question(self, overrides: Mapping[str, float] | None = None) -> str:
        return self.question.format(
            **{key: num(value) for key, value in {**self.defaults, **(overrides or {})}.items()}
        )

    def worked_example(self, overrides: Mapping[str, float] | None = None) -> str:
        return self.explain({**self.defaults, **(overrides or {})}, self.results(overrides))

    def question_inputs(self, seed: str) -> dict[str, float]:
        """Inputs for a numeric test question that a calculator at its defaults, or the sensitivity grid, does
        not already answer: the grid's two inputs each moved halfway to a neighbouring grid value (on the
        input's slider step), the direction of each chosen by ``seed``. Same seed, same inputs."""
        pick = _option_rotation(seed, 4)
        row_key, rows, column_key, columns = self.grid
        return {
            row_key: self._halfway(row_key, rows, lower=pick % 2 == 0),
            column_key: self._halfway(column_key, columns, lower=pick < 2),
        }

    def _halfway(self, key: str, grid: tuple[float, ...], *, lower: bool) -> float:
        item = self.input(key)
        index = grid.index(item.value)
        neighbour = grid[index - 1] if (lower and index > 0) or index == len(grid) - 1 else grid[index + 1]
        value = round(round((item.value + neighbour) / 2 / item.step) * item.step, 6)
        return min(max(value, item.min), item.max)


def _r(values: Results, key: str, digits: int = 2) -> str:
    value = values.get(key)
    return "n/a" if value is None else num(value, digits)


def _explain_wacc(i: Inputs, o: Results) -> str:
    return (
        f"Cost of equity = {num(i['riskFreeRate'])}% + {num(i['beta'])} × {num(i['equityRiskPremium'])}% = "
        f"{_r(o, 'costOfEquity')}%. After-tax cost of debt = {num(i['preTaxCostOfDebt'])}% × "
        f"(1 - {num(i['taxRate'])}%) = {_r(o, 'afterTaxCostOfDebt')}%. WACC = {num(100 - i['debtRatio'])}% × "
        f"{_r(o, 'costOfEquity')}% + {num(i['debtRatio'])}% × {_r(o, 'afterTaxCostOfDebt')}% = {_r(o, 'wacc')}%."
    )


def _explain_capm(i: Inputs, o: Results) -> str:
    return (
        f"Levered beta = {num(i['unleveredBeta'])} × (1 + (1 - {num(i['taxRate'])}%) × {num(i['debtToEquity'])}%) "
        f"= {_r(o, 'leveredBeta', 4)}. Cost of equity = {num(i['riskFreeRate'])}% + {_r(o, 'leveredBeta', 4)} × "
        f"{num(i['equityRiskPremium'])}% = {_r(o, 'capmCostOfEquity')}%."
    )


def _explain_dcf(i: Inputs, o: Results) -> str:
    return (
        f"Terminal value = {num(i['finalYearFcf'])} × (1 + {num(i['terminalGrowth'])}%) / ({num(i['wacc'])}% - "
        f"{num(i['terminalGrowth'])}%) = {_r(o, 'terminalValue')}. Present value = {_r(o, 'terminalValue')} / "
        f"(1 + {num(i['wacc'])}%)^{num(i['yearsToTerminal'])} = {_r(o, 'pvTerminalValue')}."
    )


def _explain_npv(i: Inputs, o: Results) -> str:
    factor = annuity_factor(i["discountRate"] / 100, i["projectLife"])
    return (
        f"Annuity factor at {num(i['discountRate'])}% for {num(i['projectLife'])} years = {num(factor, 4)}. "
        f"NPV = -{num(i['initialInvestment'])} + {num(i['annualCashFlow'])} × {num(factor, 4)} = {_r(o, 'npv')}. "
        f"IRR = {_r(o, 'irr')}%, the discount rate at which NPV is zero."
    )


def _explain_debt(i: Inputs, o: Results) -> str:
    return (
        f"Annual tax shield = {num(i['taxRate'])}% × {num(i['costOfDebt'])}% × {num(i['debtAmount'])} = "
        f"{_r(o, 'annualTaxShield')}. Levered firm value = {num(i['unleveredFirmValue'])} + {num(i['taxRate'])}% × "
        f"{num(i['debtAmount'])} = {_r(o, 'leveredFirmValue')}. Debt to value = {num(i['debtAmount'])} / "
        f"{_r(o, 'leveredFirmValue')} = {_r(o, 'debtToValue')}%."
    )


def _explain_tvm(i: Inputs, o: Results) -> str:
    factor = annuity_factor(i["discountRate"] / 100, i["years"])
    return (
        f"Present value = {num(i['cashFlow'])} / (1 + {num(i['discountRate'])}%)^{num(i['years'])} = "
        f"{_r(o, 'presentValue')}. Future value = {num(i['cashFlow'])} × (1 + {num(i['discountRate'])}%)^"
        f"{num(i['years'])} = {_r(o, 'futureValue')}. Annuity present value = {num(i['cashFlow'])} × "
        f"{num(factor, 4)} = {_r(o, 'annuityPv')}. Growing perpetuity = {num(i['cashFlow'])} / "
        f"({num(i['discountRate'])}% - {num(i['growthRate'])}%) = {_r(o, 'perpetuityPv')}."
    )


def _explain_bond(i: Inputs, o: Results) -> str:
    factor = annuity_factor(i["yieldToMaturity"] / 100, i["yearsToMaturity"])
    return (
        f"Annual coupon = {num(i['faceValue'])} × {num(i['couponRate'])}% = {_r(o, 'annualCoupon')}. "
        f"Price = {_r(o, 'annualCoupon')} × {num(factor, 4)} + {num(i['faceValue'])} / (1 + "
        f"{num(i['yieldToMaturity'])}%)^{num(i['yearsToMaturity'])} = {_r(o, 'bondPrice')}. "
        f"Current yield = {_r(o, 'annualCoupon')} / {_r(o, 'bondPrice')} = {_r(o, 'currentYield')}%."
    )


def _explain_fcff(i: Inputs, o: Results) -> str:
    return (
        f"NOPAT = {num(i['ebit'])} × (1 - {num(i['taxRate'])}%) = {_r(o, 'nopat')}. Reinvestment = "
        f"{num(i['reinvestmentRate'])}% × {_r(o, 'nopat')} = {_r(o, 'reinvestment')}. FCFF = {_r(o, 'nopat')} - "
        f"{_r(o, 'reinvestment')} = {_r(o, 'fcff')}. Expected growth = {num(i['reinvestmentRate'])}% × "
        f"{num(i['returnOnCapital'])}% = {_r(o, 'expectedGrowth')}%."
    )


def _explain_excess(i: Inputs, o: Results) -> str:
    return (
        f"Excess return = {num(i['returnOnCapital'])}% - {num(i['costOfCapital'])}% = {_r(o, 'excessReturn')} "
        f"percentage points; the firm earns {_r(o, 'returnMultiple')}× its cost of capital."
    )


def _pct(
    key: str, symbol: str, label: str, value: float, low: float, high: float, step: float, about: str
) -> InputSpec:
    return InputSpec(key, symbol, label, value, low, high, step, "%", about)


_RISK_FREE = _pct("riskFreeRate", "r_f", "Risk-free rate", 4.0, 0, 10, 0.1, "Yield on a default-free government bond.")
_ERP = _pct(
    "equityRiskPremium",
    "ERP",
    "Equity risk premium",
    5.0,
    2,
    10,
    0.1,
    "Extra return investors demand for holding average-risk equity instead of the risk-free asset.",
)
_TAX = _pct("taxRate", "t", "Marginal tax rate", 25, 0, 50, 1, "Tax rate on the last dollar of income.")

PRESETS: dict[str, PresetSpec] = {
    "wacc": PresetSpec(
        name="wacc",
        title="Weighted average cost of capital (WACC)",
        short_label="WACC",
        formula_latex=r"\mathrm{WACC} = \frac{E}{D+E}\,(r_f + \beta\,\mathrm{ERP}) + \frac{D}{D+E}\,k_d\,(1 - t)",
        inputs=(
            _RISK_FREE,
            InputSpec(
                "beta", r"\beta", "Equity beta", 1.2, 0.2, 3.0, 0.05, "", "Market risk of the equity; 1 is average."
            ),
            _ERP,
            _pct(
                "preTaxCostOfDebt",
                "k_d",
                "Pre-tax cost of debt",
                6.0,
                1,
                15,
                0.1,
                "Rate the firm pays to borrow long term: the risk-free rate plus a default spread.",
            ),
            _TAX,
            _pct("debtRatio", "D/(D+E)", "Debt ratio, D/(D+E)", 30, 0, 90, 1, "Share of debt in capital."),
        ),
        outputs=(
            OutputSpec("costOfEquity", "Cost of equity", "%"),
            OutputSpec("afterTaxCostOfDebt", "After-tax cost of debt", "%"),
            OutputSpec("wacc", "WACC", "%", highlight=True),
        ),
        evaluate=_wacc,
        headline="wacc",
        intuition=(
            "WACC is the blended return all of the firm's investors require, so it is the hurdle rate an "
            "average-risk project must beat to create value. Because interest is tax-deductible, debt is the "
            "cheaper source of capital, until more borrowing raises default risk and both costs climb."
        ),
        question=(
            "A firm has a risk-free rate of {riskFreeRate}%, an equity beta of {beta}, an equity risk premium of "
            "{equityRiskPremium}%, a pre-tax cost of debt of {preTaxCostOfDebt}%, a marginal tax rate of {taxRate}% "
            "and a debt ratio, D/(D+E), of {debtRatio}%. What is its weighted average cost of capital (WACC), "
            "in percent?"
        ),
        hint="Find the cost of equity with the CAPM and the after-tax cost of debt first, then weight them.",
        explain=_explain_wacc,
        mistakes=lambda i: (
            (1 - i["debtRatio"] / 100) * (i["riskFreeRate"] + i["beta"] * i["equityRiskPremium"])
            + i["debtRatio"] / 100 * i["preTaxCostOfDebt"],
            i["riskFreeRate"] + i["beta"] * i["equityRiskPremium"],
            i["debtRatio"] / 100 * (i["riskFreeRate"] + i["beta"] * i["equityRiskPremium"])
            + (1 - i["debtRatio"] / 100) * i["preTaxCostOfDebt"] * (1 - i["taxRate"] / 100),
        ),
        grid=("debtRatio", (10.0, 30.0, 50.0), "beta", (0.8, 1.2, 1.6)),
        keywords=("wacc", "cost of capital", "hurdle rate", "weighted average", "debt ratio"),
    ),
    "capm_beta": PresetSpec(
        name="capm_beta",
        title="Levered beta and the CAPM cost of equity",
        short_label="Cost of equity",
        formula_latex=r"\beta_L = \beta_U\left[1 + (1 - t)\frac{D}{E}\right], \qquad k_e = r_f + \beta_L\,\mathrm{ERP}",
        inputs=(
            _RISK_FREE,
            InputSpec(
                "unleveredBeta",
                r"\beta_U",
                "Unlevered beta",
                0.9,
                0.2,
                2.5,
                0.05,
                "",
                "Market risk of the business alone, with no debt.",
            ),
            _pct("debtToEquity", "D/E", "Debt to equity, D/E", 40, 0, 300, 5, "Debt as a share of equity value."),
            _TAX,
            _ERP,
        ),
        outputs=(
            OutputSpec("leveredBeta", "Levered beta", ""),
            OutputSpec("capmCostOfEquity", "Cost of equity (CAPM)", "%", highlight=True),
        ),
        evaluate=_capm_beta,
        headline="capmCostOfEquity",
        intuition=(
            "Borrowing makes the remaining equity riskier: the same business swings are spread over a smaller "
            "equity cushion, so the levered beta, and the return equity investors demand, rise with D/E."
        ),
        question=(
            "A firm's unlevered beta is {unleveredBeta}, its debt-to-equity ratio is {debtToEquity}%, its marginal "
            "tax rate is {taxRate}%, the risk-free rate is {riskFreeRate}% and the equity risk premium is "
            "{equityRiskPremium}%. Using the levered beta, what is its cost of equity, in percent?"
        ),
        hint="Relever the beta first, βL = βU × (1 + (1 - t) × D/E), then apply the CAPM.",
        explain=_explain_capm,
        mistakes=lambda i: (
            i["riskFreeRate"] + i["unleveredBeta"] * i["equityRiskPremium"],
            i["riskFreeRate"] + i["unleveredBeta"] * (1 + i["debtToEquity"] / 100) * i["equityRiskPremium"],
            i["unleveredBeta"] * (1 + (1 - i["taxRate"] / 100) * i["debtToEquity"] / 100) * i["equityRiskPremium"],
        ),
        grid=("debtToEquity", (0.0, 40.0, 80.0), "unleveredBeta", (0.7, 0.9, 1.1)),
        keywords=("beta", "capm", "levered", "unlevered", "levered beta", "unlevered beta", "cost of equity"),
    ),
    "dcf_tv": PresetSpec(
        name="dcf_tv",
        title="Terminal value and its present value",
        short_label="Terminal value",
        formula_latex=r"TV_n = \frac{FCF_n\,(1 + g)}{\mathrm{WACC} - g}, \qquad PV = \frac{TV_n}{(1 + \mathrm{WACC})^n}",
        inputs=(
            InputSpec(
                "finalYearFcf",
                "FCF_n",
                "Final-year free cash flow",
                100,
                0,
                1000,
                5,
                "$M",
                "Free cash flow in the last year of the explicit forecast.",
            ),
            _pct(
                "terminalGrowth",
                "g",
                "Stable growth rate",
                2.5,
                0,
                6,
                0.1,
                "Growth forever after the forecast; it cannot exceed the growth of the economy.",
            ),
            _pct("wacc", "WACC", "Cost of capital (WACC)", 8.0, 3, 15, 0.1, "Discount rate for the firm's cash flows."),
            InputSpec(
                "yearsToTerminal", "n", "Years to terminal year", 5, 1, 20, 1, "years", "Length of the forecast."
            ),
        ),
        outputs=(
            OutputSpec("terminalValue", "Terminal value", "$M"),
            OutputSpec("pvTerminalValue", "Present value of terminal value", "$M", highlight=True),
        ),
        evaluate=_dcf_tv,
        headline="pvTerminalValue",
        intuition=(
            "The terminal value capitalizes every cash flow after the forecast into one number, so it is often "
            "most of a DCF value, and it is very sensitive to the gap between the discount rate and stable growth."
        ),
        question=(
            "Free cash flow in the final forecast year (year {yearsToTerminal}) is ${finalYearFcf}M. It grows "
            "{terminalGrowth}% a year forever after, and the WACC is {wacc}%. What is the present value today of "
            "the terminal value, in $M?"
        ),
        hint="Grow the final-year cash flow one year, divide by (WACC - g), then discount back to today.",
        explain=_explain_dcf,
        mistakes=lambda i: (
            i["finalYearFcf"] * (1 + i["terminalGrowth"] / 100) / ((i["wacc"] - i["terminalGrowth"]) / 100),
            i["finalYearFcf"]
            / ((i["wacc"] - i["terminalGrowth"]) / 100)
            / (1 + i["wacc"] / 100) ** i["yearsToTerminal"],
            i["finalYearFcf"]
            * (1 + i["terminalGrowth"] / 100)
            / ((i["wacc"] - i["terminalGrowth"]) / 100)
            / (1 + i["wacc"] / 100) ** (i["yearsToTerminal"] + 1),
        ),
        grid=("wacc", (7.0, 8.0, 9.0), "terminalGrowth", (1.5, 2.5, 3.5)),
        keywords=("terminal value", "terminal", "gordon", "stable growth", "perpetual growth", "dcf"),
    ),
    "npv_irr": PresetSpec(
        name="npv_irr",
        title="Net present value and internal rate of return",
        short_label="NPV",
        formula_latex=r"NPV = -I_0 + CF \cdot \frac{1 - (1 + r)^{-n}}{r}, \qquad NPV(\mathrm{IRR}) = 0",
        inputs=(
            InputSpec("initialInvestment", "I_0", "Initial investment", 1000, 0, 10000, 50, "$", "Cash spent today."),
            InputSpec("annualCashFlow", "CF", "Annual cash flow", 300, 0, 3000, 10, "$", "Cash returned each year."),
            InputSpec("projectLife", "n", "Project life", 5, 1, 30, 1, "years", "Years of cash flows."),
            _pct("discountRate", "r", "Discount rate (hurdle rate)", 10, 0, 30, 0.5, "Return required on the project."),
        ),
        outputs=(
            OutputSpec("npv", "Net present value (NPV)", "$", highlight=True),
            OutputSpec("irr", "Internal rate of return (IRR)", "%"),
        ),
        evaluate=_npv_irr,
        headline="npv",
        intuition=(
            "NPV is the value a project adds today after paying for its capital; IRR is the discount rate at "
            "which that value is exactly zero, so a project with IRR above the hurdle rate has a positive NPV."
        ),
        question=(
            "A project costs ${initialInvestment} today and returns ${annualCashFlow} at the end of each of the "
            "next {projectLife} years. At a {discountRate}% discount rate, what is its net present value (NPV), "
            "in dollars?"
        ),
        hint="Discount the equal cash flows with the annuity factor, then subtract the initial investment.",
        explain=_explain_npv,
        mistakes=lambda i: (
            -i["initialInvestment"] + i["annualCashFlow"] * i["projectLife"],
            i["annualCashFlow"] * annuity_factor(i["discountRate"] / 100, i["projectLife"]),
            -i["initialInvestment"]
            + i["annualCashFlow"] * annuity_factor(i["discountRate"] / 100, i["projectLife"] - 1),
        ),
        grid=("discountRate", (8.0, 10.0, 12.0), "annualCashFlow", (250.0, 300.0, 350.0)),
        keywords=("npv", "irr", "net present value", "internal rate of return", "project"),
    ),
    "debt_tradeoff": PresetSpec(
        name="debt_tradeoff",
        title="Debt tax shield and levered firm value",
        short_label="Levered firm value",
        formula_latex=r"V_L = V_U + t\,D, \qquad \text{annual tax shield} = t\,k_d\,D",
        inputs=(
            InputSpec(
                "unleveredFirmValue",
                "V_U",
                "Unlevered firm value",
                1000,
                100,
                5000,
                50,
                "$M",
                "Value of the business with no debt.",
            ),
            InputSpec("debtAmount", "D", "Debt", 400, 0, 2000, 25, "$M", "Debt the firm carries."),
            _TAX,
            _pct("costOfDebt", "k_d", "Cost of debt", 6, 1, 15, 0.1, "Interest rate on the debt."),
        ),
        outputs=(
            OutputSpec("annualTaxShield", "Annual interest tax shield", "$M"),
            OutputSpec("leveredFirmValue", "Levered firm value", "$M", highlight=True),
            OutputSpec("debtToValue", "Debt to value", "%"),
        ),
        evaluate=_debt_tradeoff,
        headline="leveredFirmValue",
        intuition=(
            "Interest is tax-deductible, so every dollar of debt shelters income from tax and adds value; the "
            "trade-off is that more debt raises expected bankruptcy and agency costs, which eventually outweigh it."
        ),
        question=(
            "An unlevered firm is worth ${unleveredFirmValue}M. It borrows ${debtAmount}M at a {costOfDebt}% cost "
            "of debt and its marginal tax rate is {taxRate}%. With a permanent tax shield (V_L = V_U + t × D), "
            "what is the levered firm value, in $M?"
        ),
        hint="Add the present value of the permanent tax shield, t × D, to the unlevered value.",
        explain=_explain_debt,
        mistakes=lambda i: (
            i["unleveredFirmValue"],
            i["unleveredFirmValue"] + i["taxRate"] / 100 * i["costOfDebt"] / 100 * i["debtAmount"],
            i["unleveredFirmValue"] + i["debtAmount"],
        ),
        grid=("debtAmount", (200.0, 400.0, 600.0), "taxRate", (20.0, 25.0, 30.0)),
        keywords=("tax shield", "trade-off", "tradeoff", "optimal debt", "leverage", "distress", "bankruptcy"),
    ),
    "tvm_pv_fv": PresetSpec(
        name="tvm_pv_fv",
        title="Time value of money: present and future value",
        short_label="Present value",
        formula_latex=(
            r"PV = \frac{CF}{(1 + r)^n}, \quad FV = CF\,(1 + r)^n, \quad PV_{\text{growing perpetuity}} = \frac{CF}{r - g}"
        ),
        inputs=(
            InputSpec("cashFlow", "CF", "Cash flow", 100, 0, 10000, 10, "$", "The cash flow being moved in time."),
            _pct("discountRate", "r", "Discount rate", 8, 0, 20, 0.25, "Return available on comparable investments."),
            InputSpec("years", "n", "Years", 10, 1, 50, 1, "years", "Years between today and the cash flow."),
            _pct("growthRate", "g", "Growth rate", 2, 0, 10, 0.25, "Growth of a perpetuity's cash flow."),
        ),
        outputs=(
            OutputSpec("presentValue", "Present value", "$", highlight=True),
            OutputSpec("futureValue", "Future value", "$"),
            OutputSpec("annuityPv", "Annuity present value", "$"),
            OutputSpec("perpetuityPv", "Growing perpetuity value", "$"),
        ),
        evaluate=_tvm_pv_fv,
        headline="presentValue",
        intuition=(
            "A dollar today is worth more than a dollar later because it can be invested in the meantime; "
            "discounting converts future cash into today's dollars so cash flows at different dates can be compared."
        ),
        question="What is the present value of ${cashFlow} received {years} years from now, at a {discountRate}% "
        "discount rate, in dollars?",
        hint="Divide by (1 + r) once for every year between today and the cash flow.",
        explain=_explain_tvm,
        mistakes=lambda i: (
            i["cashFlow"] * (1 + i["discountRate"] / 100) ** i["years"],
            i["cashFlow"] / (1 + i["discountRate"] / 100 * i["years"]),
            i["cashFlow"] / (1 + i["discountRate"] / 100),
        ),
        grid=("discountRate", (6.0, 8.0, 10.0), "years", (5.0, 10.0, 15.0)),
        keywords=("time value", "present value", "future value", "discounting", "annuity", "perpetuity", "compound"),
    ),
    "bond_valuation": PresetSpec(
        name="bond_valuation",
        title="Bond price and current yield",
        short_label="Bond price",
        formula_latex=r"P = C \cdot \frac{1 - (1 + y)^{-n}}{y} + \frac{F}{(1 + y)^n}, \qquad C = c \cdot F",
        inputs=(
            InputSpec("faceValue", "F", "Face value", 1000, 100, 10000, 100, "$", "Amount repaid at maturity."),
            _pct("couponRate", "c", "Coupon rate", 5, 0, 15, 0.25, "Annual coupon as a share of face value."),
            _pct("yieldToMaturity", "y", "Yield to maturity", 6, 0.5, 20, 0.25, "Market rate on similar bonds."),
            InputSpec("yearsToMaturity", "n", "Years to maturity", 10, 1, 30, 1, "years", "Years until repayment."),
        ),
        outputs=(
            OutputSpec("annualCoupon", "Annual coupon", "$"),
            OutputSpec("bondPrice", "Bond price", "$", highlight=True),
            OutputSpec("currentYield", "Current yield", "%"),
        ),
        evaluate=_bond_valuation,
        headline="bondPrice",
        intuition=(
            "A bond's price is the present value of its coupons and face value, so when market yields rise above "
            "the coupon rate the price falls below face value, and the longer the bond, the bigger the move."
        ),
        question=(
            "A {yearsToMaturity}-year bond has a face value of ${faceValue} and pays a {couponRate}% annual coupon. "
            "If its yield to maturity is {yieldToMaturity}%, what is its price, in dollars?"
        ),
        hint="Price = present value of the coupons (an annuity) + present value of the face value.",
        explain=_explain_bond,
        mistakes=lambda i: (
            i["faceValue"],
            i["faceValue"] * i["couponRate"] / 100 * annuity_factor(i["yieldToMaturity"] / 100, i["yearsToMaturity"]),
            i["faceValue"] * i["couponRate"] / 100 * annuity_factor(i["yieldToMaturity"] / 100, i["yearsToMaturity"])
            + i["faceValue"],
        ),
        grid=("yieldToMaturity", (5.0, 6.0, 7.0), "yearsToMaturity", (5.0, 10.0, 20.0)),
        keywords=("bond", "coupon", "yield to maturity", "ytm", "duration"),
    ),
    "fcff_reinvestment": PresetSpec(
        name="fcff_reinvestment",
        title="Free cash flow to the firm and fundamental growth",
        short_label="Expected growth",
        formula_latex=r"FCFF = EBIT\,(1 - t) - \text{Reinvestment}, \qquad g = \text{Reinvestment rate} \times ROC",
        inputs=(
            InputSpec("ebit", "EBIT", "Operating income (EBIT)", 200, 0, 2000, 10, "$M", "Operating income."),
            _TAX,
            _pct("reinvestmentRate", "RR", "Reinvestment rate", 40, 0, 100, 1, "Share of NOPAT reinvested."),
            _pct("returnOnCapital", "ROC", "Return on capital", 12, 0, 40, 0.5, "After-tax return on capital."),
        ),
        outputs=(
            OutputSpec("nopat", "After-tax operating income (NOPAT)", "$M"),
            OutputSpec("reinvestment", "Reinvestment", "$M"),
            OutputSpec("fcff", "Free cash flow to the firm (FCFF)", "$M", highlight=True),
            OutputSpec("expectedGrowth", "Expected growth", "%"),
        ),
        evaluate=_fcff_reinvestment,
        headline="expectedGrowth",
        intuition=(
            "Growth is not free: expected growth equals the reinvestment rate times the return on capital, and "
            "every dollar reinvested is a dollar that does not reach investors as free cash flow."
        ),
        question=(
            "A firm reinvests {reinvestmentRate}% of its after-tax operating income and earns a {returnOnCapital}% "
            "return on capital. What is its expected growth rate in operating income, in percent?"
        ),
        hint="Fundamental growth = reinvestment rate × return on capital.",
        explain=_explain_fcff,
        mistakes=lambda i: (
            i["returnOnCapital"],
            i["reinvestmentRate"],
            (1 - i["reinvestmentRate"] / 100) * i["returnOnCapital"],
        ),
        grid=("reinvestmentRate", (20.0, 40.0, 60.0), "returnOnCapital", (8.0, 12.0, 16.0)),
        keywords=("fcff", "free cash flow", "reinvestment", "fundamental growth", "nopat"),
    ),
    "custom": PresetSpec(
        name="custom",
        title="Excess return: return on capital versus cost of capital",
        short_label="Excess return",
        formula_latex=r"\text{Excess return} = ROC - \text{cost of capital}",
        inputs=(
            _pct("returnOnCapital", "ROC", "Return on capital", 12, 0, 40, 0.5, "After-tax return on capital."),
            _pct("costOfCapital", "WACC", "Cost of capital", 8, 2, 20, 0.25, "Return investors require."),
        ),
        outputs=(
            OutputSpec(
                "excessReturn",
                "Excess return (ROC - cost of capital)",
                "%",
                highlight=True,
                formula_key="difference:returnOnCapital,costOfCapital",
            ),
            OutputSpec(
                "returnMultiple",
                "Return on capital ÷ cost of capital",
                "x",
                formula_key="ratio:returnOnCapital,costOfCapital",
            ),
        ),
        evaluate=_excess_return,
        headline="excessReturn",
        intuition=(
            "Growth creates value only when the return on capital beats the cost of capital; with a zero or "
            "negative excess return, growing faster adds nothing or destroys value."
        ),
        question=(
            "A firm earns a {returnOnCapital}% return on capital and has a {costOfCapital}% cost of capital. "
            "What is its excess return, in percentage points?"
        ),
        hint="Excess return = return on capital - cost of capital.",
        explain=_explain_excess,
        mistakes=lambda i: (
            i["returnOnCapital"] + i["costOfCapital"],
            i["returnOnCapital"] / i["costOfCapital"],
            i["costOfCapital"] - i["returnOnCapital"],
        ),
        grid=("returnOnCapital", (8.0, 12.0, 16.0), "costOfCapital", (6.0, 8.0, 10.0)),
        keywords=("excess return", "economic value added", "eva", "roic", "return on invested capital"),
    ),
}

HEADLINE_UNITS: dict[str, str] = {name: spec.output(spec.headline).unit for name, spec in PRESETS.items()}
# The finance the offline models teach: GENERIC_TERMS and every term of the presets' teaching text. A learner's
# message in these words ("Should a small business borrow money to grow?") is about finance, not about a
# subject outside the course.
FINANCE_TERMS = GENERIC_TERMS.union(
    *(
        terms(text)
        for spec in PRESETS.values()
        for text in (
            spec.title,
            spec.intuition,
            spec.hint,
            *spec.keywords,
            *(item.label for item in spec.inputs),
            *(item.description for item in spec.inputs),
            *(item.label for item in spec.outputs),
        )
    )
)
# Breaks ties between presets whose keywords a text matches equally: the more specific topics first, so
# "the project's beta" is a beta question and "operating leverage and beta" is not a tax-shield one.
PRESET_INFERENCE_ORDER: tuple[str, ...] = (
    "custom",
    "bond_valuation",
    "dcf_tv",
    "capm_beta",
    "npv_irr",
    "debt_tradeoff",
    "wacc",
    "fcff_reinvestment",
    "tvm_pv_fv",
)


def preset_score(text: str, spec: PresetSpec) -> int:
    """How strongly a text is about a preset: each keyword it contains scores its number of words, so a
    phrase ("cost of equity", "levered beta") outweighs a single word ("leverage")."""
    return sum(len(keyword.split()) for keyword in spec.keywords if keyword_in(text, keyword))


def infer_preset(text: str) -> CalculatorPreset | None:
    """The calculator preset a text is most about, from its keywords (ties go by PRESET_INFERENCE_ORDER), or
    None when it names none."""
    scores = [(preset_score(text, PRESETS[name]), -index, name) for index, name in enumerate(PRESET_INFERENCE_ORDER)]
    best, _, name = max(scores)
    return PRESETS[name].name if best > 0 else None


# ---------------------------------------------------------------------------------------------------
# Prompt parsing: the blocks rendered by ragbot.ai.deps, and the user prompt
# ---------------------------------------------------------------------------------------------------

_EXCERPTS_OPEN = re.compile(rf'<{EXCERPTS_TAG} count="(\d+)">\n')
_EXCERPT = re.compile(rf'<{EXCERPT_TAG} ((?:[a-z_]+="[^"]*" ?)+)>\n(.*?)\n</{EXCERPT_TAG}>', re.DOTALL)
_ATTRIBUTE = re.compile(r'([a-z_]+)="([^"]*)"')


def _before_excerpts(text: str) -> str:
    """``text`` up to its last excerpts block. The context renders every other block before the excerpts.
    No text inside a block can hold a block tag (``ragbot.ai.deps.neutralize`` breaks them), so the last
    opening tag is always the context's own."""
    openings = list(_EXCERPTS_OPEN.finditer(text))
    return text[: openings[-1].start()] if openings else text


def block(text: str, tag: str) -> str | None:
    """The body of the last ``<tag>`` block of ``text`` before the excerpts, or None. The rendered context
    comes after the static instructions, so the last block is the context's."""
    text = _before_excerpts(text)
    opening = f"<{tag}>\n"
    start = text.rfind(opening)
    if start < 0:
        return None
    body_start = start + len(opening)
    end = text.find(f"\n</{tag}>", body_start)
    if end < 0:
        return None
    return restore(text[body_start:end])


def json_block(text: str, tag: str) -> Any:
    """The JSON value of the last ``<tag>`` block, or None when it is missing or not JSON."""
    body = block(text, tag)
    if body is None:
        return None
    try:
        return json.loads(body)
    except json.JSONDecodeError:
        return None


def _int_or_none(raw: str | None) -> int | None:
    if raw is None:
        return None
    try:
        return int(raw)
    except ValueError:
        return None


def _source_kind(raw: str | None) -> SourceKind:
    for kind in SOURCE_KINDS:
        if raw == kind:
            return kind
    return "slide"


def parse_excerpts(text: str) -> list[RetrievedChunk]:
    """The numbered excerpts of the last excerpts block, as RetrievedChunks, in order."""
    openings = list(_EXCERPTS_OPEN.finditer(text))
    if not openings:
        return []
    start = openings[-1].end()
    end = text.find(f"\n</{EXCERPTS_TAG}>", start)
    body = text[start : end if end >= 0 else len(text)]
    chunks: list[RetrievedChunk] = []
    for match in _EXCERPT.finditer(body):
        fields = {name: html.unescape(value) for name, value in _ATTRIBUTE.findall(match.group(1))}
        chunks.append(
            RetrievedChunk(
                id=fields.get("chunk_id", ""),
                text=restore(match.group(2)),
                source_kind=_source_kind(fields.get("source_kind")),
                module=fields.get("module", ""),
                image_path=fields.get("image_path", ""),
                source=fields.get("source", ""),
                doc_type=fields.get("doc_type", ""),
                session=fields.get("session", ""),
                file=fields.get("file", ""),
                source_url=fields.get("source_url", ""),
                page_start=_int_or_none(fields.get("page_start")),
                page_end=_int_or_none(fields.get("page_end")),
                heading=fields.get("heading", ""),
                title=fields.get("title", ""),
                video_id=fields.get("video_id", ""),
                channel=fields.get("channel", ""),
                duration=fields.get("duration", ""),
                chunk_no=_int_or_none(fields.get("chunk_no")),
                chunk_count=_int_or_none(fields.get("chunk_count")),
                courses=fields.get("courses", ""),
                page=_int_or_none(fields.get("page")),
            )
        )
    return chunks


def _request_text(message: ModelRequest) -> str | None:
    """Combined ``UserPromptPart`` text of ``message``, or None when it carries no user prompt."""
    pieces: list[str] = []
    found = False
    for part in message.parts:
        if isinstance(part, UserPromptPart):
            found = True
            if isinstance(part.content, str):
                pieces.append(part.content)
            else:
                pieces.extend(item for item in part.content if isinstance(item, str))
    return " ".join(pieces).strip() if found else None


def _response_text(message: ModelResponse) -> str:
    """Plain text of a prior assistant ``ModelResponse``."""
    texts = [part.content for part in message.parts if isinstance(part, TextPart) and part.content]
    if texts:
        return "\n".join(texts).strip()
    for part in message.parts:
        if isinstance(part, ToolCallPart):
            answer = part.args_as_dict().get("answer_markdown")
            if isinstance(answer, str) and answer.strip():
                return answer.strip()
    return ""


def history_from_messages(messages: Sequence[ModelMessage]) -> tuple[dict[str, str], ...]:
    """Extract prior ``{"question", "answer"}`` turns from native Pydantic AI ``message_history`` ahead of the
    current turn's user prompt."""
    last_user_index = -1
    for index in range(len(messages) - 1, -1, -1):
        message = messages[index]
        if isinstance(message, ModelRequest) and _request_text(message) is not None:
            last_user_index = index
            break
    if last_user_index <= 0:
        return ()
    turns: list[dict[str, str]] = []
    pending_question: str | None = None
    for message in messages[:last_user_index]:
        if isinstance(message, ModelRequest):
            text = _request_text(message)
            if text is not None:
                pending_question = text
        elif isinstance(message, ModelResponse) and pending_question is not None:
            turns.append({"question": pending_question, "answer": _response_text(message)})
            pending_question = None
    return tuple(turns)


def user_prompt(messages: Sequence[ModelMessage]) -> str:
    """The text of the latest user prompt (a retry request carries none, so earlier requests are searched)."""
    for message in reversed(messages):
        if not isinstance(message, ModelRequest):
            continue
        for part in reversed(message.parts):
            if isinstance(part, UserPromptPart):
                if isinstance(part.content, str):
                    return part.content
                return " ".join(item for item in part.content if isinstance(item, str))
    return ""


def respond(info: AgentInfo, payload: Mapping[str, Any]) -> ModelResponse:
    """The structured output as the output tool call, or as JSON text when the agent takes text output."""
    if info.output_tools:
        return ModelResponse(parts=[ToolCallPart(info.output_tools[0].name, dict(payload))])
    return ModelResponse(parts=[TextPart(json.dumps(payload, ensure_ascii=False))])


# ---------------------------------------------------------------------------------------------------
# Relevance
# ---------------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class Ranked:
    number: int  # 1-based excerpt number
    chunk: RetrievedChunk
    overlap: int  # query terms its teaching text contains
    coverage: float  # overlap / query terms
    passage: Passage  # its passage most relevant to the query

    @property
    def quote(self) -> str:
        return self.passage.text


def rank_excerpts(excerpts: Sequence[RetrievedChunk], query: set[str]) -> list[Ranked]:
    """Excerpts by the query terms their teaching text (``teaching_text``) contains, most first; ties keep
    excerpt order. A post-class test has no teaching text, so it ranks last and is never quoted."""
    ranked = []
    for number, chunk in enumerate(excerpts, start=1):
        text = teaching_text(chunk)
        overlap = len(query & terms(text))
        coverage = overlap / len(query) if query else 0.0
        ranked.append(Ranked(number, chunk, overlap, coverage, best_passage(text, query)))
    return sorted(ranked, key=lambda item: (-item.overlap, item.number))


def _distinct_quotes(ranked: Sequence[Ranked], limit: int) -> list[Ranked]:
    """Up to ``limit`` excerpts whose best passage shares at least half as many query terms as the best
    passage (and at least one): the passage sharing the most first, one passage per excerpt, and no passage
    twice."""
    ordered = sorted(ranked, key=lambda item: (-item.passage.overlap, -item.overlap, item.number))
    floor = max(1, math.ceil(ordered[0].passage.overlap / 2)) if ordered else 1
    picked: list[Ranked] = []
    seen: set[str] = set()
    for item in ordered:
        if item.passage.overlap < floor or item.quote in seen:
            continue
        picked.append(item)
        seen.add(item.quote)
        if len(picked) == limit:
            break
    return picked


# ---------------------------------------------------------------------------------------------------
# Tutor
# ---------------------------------------------------------------------------------------------------

MIN_FOLLOW_UP_TERMS = 2  # a message with fewer content terms ("Why?", "And for debt?") may lean on earlier ones
# A lesson message is off-topic only when at least this many of its content terms are foreign to the lesson:
# one stray everyday word ("Why does that matter for a real company?") is not a subject outside the course.
MIN_OFF_TOPIC_TERMS = 2


@dataclass(frozen=True)
class TutorPrompt:
    message: str  # "" when the learner sent none
    lesson: Mapping[str, Any] | None
    interaction: Mapping[str, Any] | None
    history: tuple[Mapping[str, Any], ...]
    excerpts: tuple[RetrievedChunk, ...]
    adaptive: Mapping[str, Any] | None = None  # the adaptive context block: a confused learner's simpler widget


def parse_tutor_prompt(
    instructions: str,
    message: str,
    *,
    history: Sequence[Mapping[str, Any]] | None = None,
) -> TutorPrompt:
    lesson = json_block(instructions, LESSON_CONTEXT_TAG) if block(instructions, MODE_TAG) == LESSON_MODE else None
    interaction = json_block(instructions, WIDGET_INTERACTION_TAG)
    if history:
        parsed_history: tuple[Mapping[str, Any], ...] = tuple(turn for turn in history if isinstance(turn, Mapping))
    else:
        raw_history = json_block(instructions, HISTORY_TAG)
        parsed_history = (
            tuple(turn for turn in raw_history if isinstance(turn, dict)) if isinstance(raw_history, list) else ()
        )
    adaptive = json_block(instructions, ADAPTIVE_TAG)
    stripped = message.strip()
    return TutorPrompt(
        message="" if not stripped or is_default_lesson_prompt(stripped) else stripped,
        lesson=lesson if isinstance(lesson, dict) else None,
        interaction=interaction if isinstance(interaction, dict) else None,
        history=parsed_history,
        excerpts=tuple(parse_excerpts(instructions)),
        adaptive=adaptive if isinstance(adaptive, dict) else None,
    )


def tutor_turn(prompt: TutorPrompt) -> TutorTurnOutput:
    """The offline tutor's reply to one parsed prompt."""
    if prompt.lesson is not None:
        return _lesson_turn(prompt, prompt.lesson)
    return _free_form_turn(prompt)


def _refusal() -> TutorTurnOutput:
    return TutorTurnOutput(
        answer_markdown=REFUSAL,
        used_excerpt_numbers=[],
        is_refusal=True,
        key_takeaway="",
        next_action_hint=REFUSAL_HINT,
        ready_to_advance=False,
        recommended_widget=None,
    )


def _follow_up_queries(message: str, history: Sequence[Mapping[str, Any]]) -> list[set[str]]:
    """The term sets a free-form message is judged on, in order. A message is judged on its own content terms,
    so a follow-up on a new topic stands alone. Only a follow-up too thin to stand alone ("Why does that
    matter?", "And for debt?") goes on to borrow the terms of the earlier questions, newest first, back to the
    last one that stood alone: "Can you say more?" after "Why?" still reaches the topic asked before both."""
    own = content_terms(message)
    queries = [own] if own else []
    if len(own) >= MIN_FOLLOW_UP_TERMS:
        return queries
    borrowed = set(own)
    for turn in reversed(history):
        earlier = content_terms(str(turn.get("question", "")))
        if earlier - borrowed:
            borrowed |= earlier
            queries.append(set(borrowed))
        if len(earlier) >= MIN_FOLLOW_UP_TERMS:
            break
    return queries


_RATE_TERM_RE = re.compile(r"\b(?:wacc|discount\s+rate|cost\s+of\s+capital|hurdle\s+rate)\b", re.IGNORECASE)
_HIGHER_VALUE_RE = re.compile(
    r"\b(?:higher|raise|raising|increase|increasing)\b.*\b(?:worth\s+less|lower|reduce|shrink|drop|fall|change\s+the\s+value|value)\b"
    r"|\b(?:worth\s+less|lower\s+value|value\s+drop|value\s+fall)\b.*\b(?:higher|raise|increase)\b",
    re.IGNORECASE,
)


def _is_higher_discount_rate_question(message: str) -> bool:
    clean = " ".join((message or "").replace("’", "'").split())
    return bool(clean and _RATE_TERM_RE.search(clean) and _HIGHER_VALUE_RE.search(clean))


def _higher_discount_rate_paragraphs(message: str) -> list[str]:
    lower = (message or "").lower()
    target = (
        "the clinic valuation"
        if ("clinic" in lower or "figures i chose to share" in lower or "discount rate" in lower)
        else "your valuation"
    )
    return [
        "A higher discount rate (WACC) means investors require a larger annual return for risk, so each future dollar is worth less today.",
        "Compare the same **$100** future cash payment at two rates: in **Year 1**, $100 is worth **$91.74** at 9% versus **$90.09** at 11%. In **Year 5**, that same $100 drops from **$64.99** at 9% to **$59.35** at 11% — later cash shrinks most.",
        f"Because a business is worth the sum of its discounted future cash flows, raising WACC lowers value even when cash flows do not change. Return to **{target}** and compare the Base and +2 pts rows to see the same effect.",
    ]


def _higher_discount_rate_table(source_chunk_ids: Sequence[str]) -> Component:
    return {
        "component": "FinancialComparisonTable",
        "title": "Same $100 Future Cash Payment at Two Discount Rates",
        "subtitle": "A higher required return shrinks today's value — especially for cash arriving further out.",
        "columns": [
            {"key": "timing", "label": "When $100 arrives", "align": "left", "unit": ""},
            {"key": "rate9", "label": "At 9% WACC", "align": "right", "unit": "$"},
            {"key": "rate11", "label": "At 11% WACC", "align": "right", "unit": "$"},
            {"key": "change", "label": "Change", "align": "right", "unit": "$"},
        ],
        "rows": [
            {"timing": "Year 1 ($100)", "rate9": 91.74, "rate11": 90.09, "change": -1.65},
            {"timing": "Year 3 ($100)", "rate9": 77.22, "rate11": 73.12, "change": -4.10},
            {"timing": "Year 5 ($100)", "rate9": 64.99, "rate11": 59.35, "change": -5.65},
        ],
        "highlightColumn": "rate11",
        "footnote": "Illustrative math: $100 / (1 + r)^t at 9% vs 11%. Return to the clinic valuation to compare Base and +2 pts.",
        "sourceChunkIds": list(source_chunk_ids),
    }


def _free_form_turn(prompt: TutorPrompt) -> TutorTurnOutput:
    """Quotes the excerpts that answer the question (``_follow_up_queries``), or refuses."""
    if _is_higher_discount_rate_question(prompt.message) and prompt.excerpts:
        rate_query = terms("wacc discount rate cost of capital present value cash flow value")
        ranked = rank_excerpts(prompt.excerpts, rate_query)
        if ranked and ranked[0].overlap > 0:
            paragraphs = _higher_discount_rate_paragraphs(prompt.message)
            return TutorTurnOutput(
                answer_markdown="\n\n".join(paragraphs),
                used_excerpt_numbers=[ranked[0].number],
                is_refusal=False,
                key_takeaway="A higher discount rate makes the same future cash worth less today.",
                next_action_hint="Return to the clinic valuation and compare the Base and +2 pts rows.",
                ready_to_advance=False,
                recommended_widget="FinancialComparisonTable",
            )
    for query in _follow_up_queries(prompt.message, prompt.history):
        ranked = rank_excerpts(prompt.excerpts, query)
        if not ranked or ranked[0].coverage < TUTOR_MIN_COVERAGE:
            continue
        quoted = _distinct_quotes(ranked, MAX_QUOTED_EXCERPTS)
        if quoted:
            return _quoted_answer(prompt.message, quoted)
    return _refusal()


def _quoted_answer(message: str, quoted: Sequence[Ranked]) -> TutorTurnOutput:
    """A free-form answer: the quoted passages and nothing the excerpts do not say (only a lesson turn adds
    the lesson's own teaching, such as a preset's intuition)."""
    lines = ["Here is what the course material says:", ""]
    lines += [f"{index}. {item.quote}" for index, item in enumerate(quoted, start=1)]
    widget, matched = infer_widget(message)
    takeaway = next((item.quote for item in quoted if item.passage.whole_sentence), quoted[0].quote.strip("…"))
    return TutorTurnOutput(
        answer_markdown=with_glossary("\n".join(lines)),
        used_excerpt_numbers=sorted(item.number for item in quoted),
        is_refusal=False,
        key_takeaway=takeaway,
        next_action_hint="Open the lesson notes to read each passage in full, or ask a follow-up question.",
        ready_to_advance=False,
        recommended_widget=widget if matched else None,
    )


_LESSON_TEXT_FIELDS = (
    "course_slug",
    "lesson_title",
    "step_title",
    "learning_objective",
    "guided_experiment",
    "key_takeaway",
)


def _step_subject(lesson: Mapping[str, Any]) -> set[str]:
    """The terms that name what a lesson step is about: its lesson's title, its own title, and its calculator
    preset's keywords."""
    preset = lesson.get("calculator_preset")
    keywords = PRESETS[preset].keywords if isinstance(preset, str) and preset in PRESETS else ()
    return terms(" ".join([str(lesson.get("lesson_title", "")), str(lesson.get("step_title", "")), *keywords]))


def _off_topic(asked: str, lesson: Mapping[str, Any], excerpts: Sequence[RetrievedChunk]) -> bool:
    """Whether a learner's message is about something neither the lesson nor its excerpts cover. Only a clear
    case is: none of its content terms names the step's subject (``_step_subject``), at least MIN_OFF_TOPIC_TERMS
    of them appear in neither the lesson, its excerpts nor the finance the offline models teach
    (FINANCE_TERMS), and those are most of them. A message that names no subject ("Can you explain it more
    simply?", "I don't get it") stays with the step."""
    own = content_terms(asked)
    if not own or own & _step_subject(lesson):
        return False
    lesson_text = " ".join(str(lesson.get(field, "")) for field in _LESSON_TEXT_FIELDS)
    known = FINANCE_TERMS.union(terms(lesson_text), *(terms(teaching_text(chunk)) for chunk in excerpts))
    return len(own - known) >= MIN_OFF_TOPIC_TERMS and len(own & known) / len(own) < TUTOR_MIN_COVERAGE


# Unrushed teaching ceilings: let complex ideas take the words they need while keeping paragraphs easy to scan.
_LESSON_WORD_LIMITS: dict[str, int] = {
    "welcome_lesson": 340,
    "start_step": 340,
    "user_message": 260,
    "widget_interaction": 240,
    "still_confused": 260,
    "remediate": 260,
    "advance_step": 140,
}
_MAX_PARAGRAPH_WORDS = 82  # clean margin below the 95-word per-paragraph scan ceiling


def _words(text: str) -> int:
    return len(text.split())


def _trim_words(text: str, limit: int) -> str:
    """Keep ``text`` within ``limit`` words, preferring an earlier sentence break when clipping."""
    words = text.split()
    if len(words) <= limit:
        return " ".join(words)
    if limit <= 0:
        return ""
    clipped = words[:limit]
    for index in range(len(clipped) - 1, max(limit // 2, 4) - 1, -1):
        if clipped[index].endswith((".", "!", "?")):
            return " ".join(clipped[: index + 1])
    return " ".join(clipped).rstrip(",;:-–—") + "…"


def _add_quote(
    paragraphs: list[str],
    used: list[Ranked],
    item: Ranked,
    *,
    max_words: int,
    max_para: int = 44,
) -> bool:
    remaining = max_words - sum(_words(part) for part in paragraphs)
    if remaining < 12:
        return False
    clipped = _trim_words(item.quote, min(max_para, remaining))
    if not clipped:
        return False
    paragraphs.append(clipped)
    used.append(item)
    return True


def _finalize_lesson_prose(paragraphs: Sequence[str], *, max_words: int, step_id: str | None = None) -> str:
    """Join ``paragraphs`` within ``max_words`` and ``_MAX_PARAGRAPH_WORDS`` per paragraph, appending glossary
    definitions when they fit and contain no unintroduced terms for ``step_id``."""
    kept: list[str] = []
    for raw in paragraphs:
        paragraph = raw.strip()
        if not paragraph:
            continue
        if "\n" not in paragraph and _words(paragraph) > _MAX_PARAGRAPH_WORDS:
            paragraph = _trim_words(paragraph, _MAX_PARAGRAPH_WORDS)
        kept.append(paragraph)
    while len(kept) > 1 and sum(_words(part) for part in kept) > max_words:
        kept.pop()
    if kept and sum(_words(part) for part in kept) > max_words and "\n" not in kept[-1]:
        kept[-1] = _trim_words(kept[-1], max_words)
    body = "\n\n".join(kept)
    suffix = _glossary_suffix(body)
    forbidden = forbidden_pattern_for_step(step_id)
    if (
        suffix
        and (forbidden is None or forbidden.search(suffix) is None)
        and _words(body) + _words(suffix) <= max_words
    ):
        return f"{body}\n\n{suffix}"
    return body


def _paragraphs_from_lines(lines: Sequence[str]) -> list[str]:
    """Split a blank-line-separated list of lines into paragraph strings."""
    paragraphs: list[str] = []
    current: list[str] = []
    for line in lines:
        if line.strip():
            current.append(line)
        elif current:
            paragraphs.append("\n".join(current))
            current = []
    if current:
        paragraphs.append("\n".join(current))
    return paragraphs


def _lesson_turn(prompt: TutorPrompt, lesson: Mapping[str, Any]) -> TutorTurnOutput:
    step_id = str(lesson.get("step_id") or "")
    course_slug = str(lesson.get("course_slug") or "")
    is_rebuilt_acc = course_slug == "accounting" and step_id.startswith("acc-")
    title = str(lesson.get("step_title", "this step")).strip() or "this step"
    order, count = _int_or_none(str(lesson.get("step_order"))) or 1, _int_or_none(str(lesson.get("step_count"))) or 1
    objective = str(lesson.get("learning_objective", "")).strip()
    experiment = str(lesson.get("guided_experiment", "")).strip()
    takeaway = str(lesson.get("key_takeaway", "")).strip()
    action = str(lesson.get("action", "start_step"))
    preset = lesson.get("calculator_preset")
    spec = PRESETS[preset] if isinstance(preset, str) and preset in PRESETS else None
    asked = prompt.message if action == "user_message" else ""
    mis_tag = detect_misconception_tag(asked, prompt.interaction, lesson) if is_rebuilt_acc else None
    off_topic = bool(asked) and not mis_tag and _off_topic(asked, lesson, prompt.excerpts)
    query = terms(" ".join([title, objective, takeaway])) | (content_terms(asked) if asked and not off_topic else set())
    quoted = _distinct_quotes(rank_excerpts(prompt.excerpts, query), MAX_QUOTED_EXCERPTS)

    directive = adaptive_directive(prompt.adaptive)
    effective_action = "start_step" if action == "user_message" and not asked else action
    budget = _LESSON_WORD_LIMITS.get(effective_action, 340 if is_rebuilt_acc else 145)
    soft = max(60, budget - 16)
    paragraphs: list[str] = []
    used: list[Ranked] = []

    def add_filtered_quote(item: Ranked, *, max_para: int = 44) -> None:
        if not is_rebuilt_acc:
            _add_quote(paragraphs, used, item, max_words=soft, max_para=max_para)
            return
        safe_quote = filter_plain_sentences(item.quote, step_id)
        if not safe_quote or len(safe_quote.split()) < 6:
            return
        if sum(_words(part) for part in paragraphs) + _words(safe_quote) <= soft:
            paragraphs.append(_trim_words(safe_quote, max_para))
            used.append(item)

    if effective_action == "advance_step":
        lead = f"Nice work wrapping up {title}. {takeaway}" if takeaway else f"Nice work wrapping up {title}."
        paragraphs.append(_trim_words(lead, 48))
        if quoted:
            add_filtered_quote(quoted[0], max_para=30)
        titles = [str(item).strip() for item in lesson.get("step_titles") or () if str(item).strip()]
        if order < count:
            next_title = titles[order] if order < len(titles) else ""
            bridge = (
                f"Next up is {next_title}, which builds directly on this idea."
                if next_title
                else "Next up, we'll build directly on this idea."
            )
        else:
            bridge = "You've covered every concept in this lesson and are ready for the final check."
        paragraphs.append(bridge)
    elif prompt.interaction is not None:
        acc_lines = build_interaction_paragraphs(prompt.interaction, lesson) if is_rebuilt_acc else None
        if acc_lines is not None:
            paragraphs.extend(acc_lines)
        else:
            paragraphs.extend(
                _paragraphs_from_lines(
                    interaction_lines(prompt.interaction, preset if isinstance(preset, str) else None)
                )
            )
            if spec is not None and sum(_words(part) for part in paragraphs) + _words(spec.intuition) <= soft:
                paragraphs.append(spec.intuition)
        if quoted and not mis_tag:
            add_filtered_quote(quoted[0], max_para=32)
        elif (
            acc_lines is None
            and spec is None
            and takeaway
            and sum(_words(part) for part in paragraphs) + _words(takeaway) <= soft
        ):
            paragraphs.append(takeaway)
    elif directive is not None:
        if is_rebuilt_acc and prompt.adaptive is not None:
            paragraphs.extend(build_confusion_paragraphs(lesson, prompt.adaptive))
            diag_kind = str((prompt.adaptive.get("diagnosis") or {}).get("gap_kind") or "")
            suppress_quote = step_id == "acc-02-cash-vs-profit--s1" or diag_kind == "needs_diagnosis"
            if quoted and not suppress_quote:
                add_filtered_quote(quoted[0], max_para=32)
        else:
            analogy_round = _analogy_round(prompt.adaptive, directive)
            paragraphs.extend(_confusion_paragraphs(directive, analogy_round, action=effective_action))
            if quoted:
                _add_quote(paragraphs, used, quoted[0], max_words=soft, max_para=30)
            elif takeaway and sum(_words(part) for part in paragraphs) + _words(takeaway) <= soft:
                paragraphs.append(takeaway)
    elif effective_action == "user_message":
        if mis_tag:
            paragraphs.extend(
                misconception_paragraphs(mis_tag, str(lesson.get("world_context") or ""), step_id=step_id)
            )
            if quoted and step_id != "acc-02-cash-vs-profit--s1":
                add_filtered_quote(quoted[0], max_para=36)
        elif not is_rebuilt_acc and _is_higher_discount_rate_question(asked):
            paragraphs.extend(_higher_discount_rate_paragraphs(asked))
            if quoted:
                used.append(quoted[0])
            directive = AdaptiveWidgetDirective(
                widget="FinancialComparisonTable",
                calculator_preset=None,
                reason="A side-by-side table compares the same $100 future cash payment at two discount rates so the drop in today's value is clear.",
                simplification_angle="concrete_numbers",
                focus_concept="Higher discount rate and value",
            )
        elif off_topic:
            paragraphs.append(f"That's outside what this course covers, so let's stay focused on {title}.")
            if objective:
                paragraphs.append(_trim_words(objective, 36))
            if quoted:
                add_filtered_quote(quoted[0], max_para=34)
            elif takeaway:
                paragraphs.append(_trim_words(takeaway, 34))
        else:
            if quoted:
                add_filtered_quote(quoted[0], max_para=44)
                if len(quoted) >= 2:
                    add_filtered_quote(quoted[1], max_para=34)
            if not paragraphs:
                paragraphs.append(f"**Core idea:** {lesson.get('remember_line') or takeaway or objective or title}")
            if spec is not None and sum(_words(part) for part in paragraphs) + _words(spec.intuition) <= soft:
                paragraphs.append(spec.intuition)
            elif (
                takeaway
                and sum(_words(part) for part in paragraphs) < 95
                and sum(_words(part) for part in paragraphs) + _words(takeaway) <= soft
            ):
                paragraphs.append(takeaway)
    elif lesson.get("reviewed_example") and not lesson.get("warmup_questions"):
        paragraphs.append(str(lesson["reviewed_example"]))
        if quoted and step_id != "acc-02-cash-vs-profit--s1":
            add_filtered_quote(quoted[0], max_para=28)
    elif is_rebuilt_acc:
        paragraphs.extend(build_intro_paragraphs(lesson, action=effective_action))
        if quoted and not (effective_action == "welcome_lesson" and lesson.get("warmup_questions")):
            add_filtered_quote(quoted[0], max_para=40)
    else:  # Courses 2-7 legacy welcome_lesson or start_step
        if effective_action == "welcome_lesson":
            paragraphs.extend(_paragraphs_from_lines(welcome_lines(lesson)))
            if spec is not None:
                paragraphs.append(spec.intuition)
            elif objective:
                paragraphs.append(_trim_words(objective, 44))
        elif spec is not None:
            paragraphs.append(spec.intuition)
        else:
            lead = f"Let's look at {title}. {objective}" if objective else f"Let's look at {title}."
            paragraphs.append(_trim_words(lead, 48))
        invite = "Try the hands-on prompt in the visual alongside this explanation to see the idea in action."
        quote_ceiling = soft - (_words(invite) if experiment else 0)
        if quoted:
            _add_quote(paragraphs, used, quoted[0], max_words=quote_ceiling, max_para=44)
            if len(quoted) >= 2:
                _add_quote(paragraphs, used, quoted[1], max_words=quote_ceiling, max_para=36)
        elif takeaway and sum(_words(part) for part in paragraphs) + _words(takeaway) <= quote_ceiling:
            paragraphs.append(_trim_words(takeaway, 36))
        if experiment and sum(_words(part) for part in paragraphs) + _words(invite) <= soft:
            paragraphs.append(invite)

    ready = prompt.interaction is not None or action == "advance_step"
    if not ready:
        hint = VISUAL_HINT if experiment else EXPLORE_HINT
    elif order < count:
        hint = NEXT_STEP_HINT_TEMPLATE.format(next_order=order + 1, count=count)
    else:
        hint = MASTERY_HINT
    target = lesson.get("target_widget")
    return TutorTurnOutput(
        answer_markdown=_finalize_lesson_prose(
            paragraphs, max_words=budget, step_id=step_id if is_rebuilt_acc else None
        ),
        used_excerpt_numbers=sorted({item.number for item in used}),
        is_refusal=False,
        key_takeaway=takeaway,
        next_action_hint=hint,
        ready_to_advance=ready,
        recommended_widget=cast(WidgetName, target) if target in WIDGET_NAMES else None,
        confusion_detected=directive is not None,
        adaptive_widget=directive,
    )


def welcome_lines(lesson: Mapping[str, Any]) -> list[str]:
    """A warm one-sentence lesson opening without banner headings or a syllabus roadmap."""
    lesson_title = str(lesson.get("lesson_title") or "this lesson").strip()
    step_title = str(lesson.get("step_title") or "the first idea").strip()
    if lesson_title.lower() == step_title.lower():
        opening = f"Welcome — we'll explore {lesson_title} from scratch, one clear idea at a time."
    else:
        opening = f"Welcome — we'll explore {lesson_title} from scratch, starting with {step_title}."
    return [opening, ""]


# Everyday pictures for each way a simpler widget makes a concept clearer: the first on the learner's first pass
# through the simpler widgets, the next when the rotation comes round to a widget again (``_analogy_round``), so a
# repeated "I don't understand" never reads the same words twice.
_ANALOGIES: dict[SimplificationAngle, tuple[str, ...]] = {
    "analogy_map": (
        "Think of “{focus}” like running a small coffee shop: each piece of the idea is one part of the "
        "business (what you put in, what it costs, and what comes back), and we will connect the pieces one at a time.",
        "Think of “{focus}” like a food truck's day: what goes in (ingredients and fuel), what each sale costs, and "
        "what is left in the till at closing time. We will link those pieces one step at a time.",
    ),
    "formula_parts": (
        "Think of the formula behind “{focus}” as a lemonade-stand recipe: each input is one ingredient, "
        "and we will name every ingredient in plain words before we mix them.",
        "Think of the formula behind “{focus}” as a household budget: each input is one line of the budget, and we "
        "will read every line in plain words before we add them up.",
    ),
    "visual_distribution": (
        "Picture a lemonade stand's daily sales: most days land near the middle, and a few are "
        "unusually slow or busy. “{focus}” works the same way, so we will draw it as a picture of likely outcomes.",
        "Picture a market stall's weekly takings: most weeks look alike, and a rare one is surprisingly good or bad. "
        "“{focus}” has that same shape, so we will see where the usual weeks sit and how far the odd ones stray.",
    ),
    "growth_curve": (
        "Picture a coffee shop's savings jar: money left in it earns a little more each year, and that "
        "extra earns too. “{focus}” is that same idea, so we will watch it grow year by year.",
        "Picture a young fruit tree: the first years give little, then every year's growth builds on all the years "
        "before it. “{focus}” follows that pattern, so we will trace it one year at a time.",
    ),
    "concrete_numbers": (
        "Picture a coffee-shop owner comparing two price lists side by side: “{focus}” gets much "
        "easier with real numbers in front of you.",
        "Picture two market stalls with their price tags on show: once “{focus}” is written as actual numbers in "
        "two columns, the difference is plain to see.",
    ),
}


def adaptive_directive(adaptive: Mapping[str, Any] | None) -> AdaptiveWidgetDirective | None:
    """The simpler widget of a confused learner's adaptive context block, or None when the block is absent."""
    if not adaptive or not adaptive.get("confusion_detected"):
        return None
    try:
        return AdaptiveWidgetDirective.model_validate(adaptive.get("adaptive_widget"))
    except ValueError:
        return None


def adaptive_attempt(adaptive: Mapping[str, Any] | None) -> int:
    """Which try at a simpler visual this is on the step, from the adaptive context block's ``attempt``: 1 when the
    block is absent or carries no whole number of 1 or more."""
    value = adaptive.get("attempt") if adaptive else None
    return value if isinstance(value, int) and not isinstance(value, bool) and value >= 1 else 1


def _analogy_round(adaptive: Mapping[str, Any] | None, directive: AdaptiveWidgetDirective) -> int:
    """How many times the rotation of simpler widgets has come round, 0 on the first pass: one round per
    ``len(_ANALOGIES)`` attempts, and at least one once the directive's widget is among the block's
    ``shown_widgets`` (a widget is shown again only when every simpler one has been)."""
    rounds = (adaptive_attempt(adaptive) - 1) // len(_ANALOGIES)
    shown = adaptive.get("shown_widgets") if adaptive else None
    if isinstance(shown, (list, tuple)) and directive.widget in shown:
        rounds = max(rounds, 1)
    return rounds


def _confusion_paragraphs(
    directive: AdaptiveWidgetDirective, analogy_round: int = 0, *, action: str = "still_confused"
) -> list[str]:
    """Apple-Simple micro-beat for a confused learner: reassurance, fresh everyday analogy, and simpler visual."""
    pictures = _ANALOGIES[directive.simplification_angle]
    analogy = pictures[analogy_round % len(pictures)].format(focus=directive.focus_concept)
    if action == "remediate":
        opener = "Let's revisit this concept slowly from a fresh angle so the core intuition clicks."
    elif action == "user_message":
        opener = "No worries — let's step back and look at this from a simpler angle."
    else:
        opener = "No worries — this idea trips up a lot of people at first, so let's slow down and make it simple."
    return [opener, analogy, directive.reason]


def confusion_lines(directive: AdaptiveWidgetDirective, analogy_round: int = 0) -> list[str]:
    """Reassurance, an everyday analogy and the simpler visual, for a confused learner. ``analogy_round``
    (``_analogy_round``) picks the next everyday picture of the directive's angle each time the rotation wraps."""
    pictures = _ANALOGIES[directive.simplification_angle]
    analogy = pictures[analogy_round % len(pictures)]
    return [
        "No worries: this idea trips up a lot of people at first, so let's slow down and make it simple.",
        "",
        f"**Everyday analogy:** {analogy.format(focus=directive.focus_concept)}",
        "",
        f"**A simpler visual:** {directive.reason}",
        "",
    ]


def _humanize(key: str) -> str:
    """A label for a widget key: "debtCapacity" -> "Debt capacity", "npv" -> "NPV"."""
    words = re.sub(r"(?<=[a-z0-9])(?=[A-Z])", " ", key).split()
    if not words:
        return key
    return " ".join(word.upper() if word.upper() in ACRONYMS else word for word in " ".join(words).capitalize().split())


def _number(value: object) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        return None
    return float(value)


def _shown(value: object) -> str:
    """A category value as text: "mature_stable" -> "mature stable", True -> "yes"."""
    if isinstance(value, bool):
        return "yes" if value else "no"
    return str(value).replace("_", " ")


def magnitude(delta: float, unit: str) -> str:
    """The size of a change without its sign: 1.1 pts, $112.86, 0.3."""
    size = num(abs(delta))
    if unit == "%":
        return f"{size} pts"
    if unit == "$":
        return f"${size}"
    return f"{size} {unit}" if unit else size


def _join(parts: Sequence[str]) -> str:
    """ "a", "a and b", "a, b and c"."""
    return parts[0] if len(parts) == 1 else f"{', '.join(parts[:-1])} and {parts[-1]}"


@dataclass(frozen=True)
class Change:
    """One widget input or output: its value before (None when unknown) and after the learner's change. A
    value is a number, or a category such as a credit rating or a life-cycle stage."""

    key: str
    label: str
    unit: str
    before: object
    after: object

    @property
    def old(self) -> float | None:
        return _number(self.before)

    @property
    def new(self) -> float | None:
        return _number(self.after)

    @property
    def known(self) -> bool:
        """Both values are known, so the change can be compared."""
        return self.before is not None and self.after is not None

    @property
    def changed(self) -> bool:
        if self.old is not None and self.new is not None:
            return not math.isclose(self.old, self.new)
        return self.known and self.before != self.after

    def shown(self) -> str:
        return with_unit(self.new, self.unit) if self.new is not None else _shown(self.after)

    def line(self) -> str:
        if self.after is None:
            return f"- {self.label}: not computable for these inputs"
        if self.new is None:
            if self.changed:
                return f"- {self.label}: {_shown(self.before)} → {_shown(self.after)}"
            return f"- {self.label}: {_shown(self.after)}"
        if self.old is None:
            return f"- {self.label}: now {with_unit(self.new, self.unit)}"
        old, new = with_unit(self.old, self.unit), with_unit(self.new, self.unit)
        return f"- {self.label}: {old} → {new} ({signed_delta(self.new - self.old, self.unit)})"


def _in_short(inputs: Sequence[Change], tracked: Sequence[Change]) -> str | None:
    """One sentence tying the change in inputs to the change in each tracked output (a calculator's headline
    and highlighted outputs), naming the tracked outputs that held steady."""
    known = [item for item in tracked if item.old is not None and item.new is not None]
    if not known:
        return None
    moved = [item for item in known if item.changed]
    steady = [
        f"{item.label} stayed at {with_unit(cast(float, item.new), item.unit)}" for item in known if not item.changed
    ]
    if not moved:
        return f"**In short:** {'; '.join(steady)}."

    def effect(item: Change, *, span: bool) -> str:
        old, new = cast(float, item.old), cast(float, item.new)
        direction = "raised" if new > old else "lowered"
        size = magnitude(new - old, item.unit)
        if span:
            return (
                f"{direction} {item.label} from {with_unit(old, item.unit)} to {with_unit(new, item.unit)} (by {size})"
            )
        return f"{direction} {item.label} by {size}"

    causes = [item for item in inputs if item.changed]
    if len(causes) == 1 and causes[0].old is not None and causes[0].new is not None:
        cause = causes[0]
        old, new = with_unit(cast(float, cause.old), cause.unit), with_unit(cast(float, cause.new), cause.unit)
        sentence = f"moving {cause.label} from {old} to {new} {_join([effect(item, span=False) for item in moved])}"
    elif not any(item.known for item in inputs) and len(inputs) == 1 and inputs[0].new is not None:
        cause = inputs[0]  # the one input the widget reports, with no known baseline
        sentence = f"moving {cause.label} to {cause.shown()} {_join([effect(item, span=True) for item in moved])}"
    else:
        sentence = f"together, your changes {_join([effect(item, span=True) for item in moved])}"
    return f"**In short:** {'; '.join([sentence, *steady])}."


def _calculator_spec(inputs: Mapping[str, object]) -> PresetSpec | None:
    """The preset a ValuationCalculator event's inputs belong to: the one with exactly those inputs, else
    the first that has them all."""
    keys = set(inputs)
    if not keys:
        return None
    exact = [PRESETS[name] for name in PRESET_INFERENCE_ORDER if keys == set(PRESETS[name].defaults)]
    within = [PRESETS[name] for name in PRESET_INFERENCE_ORDER if keys <= set(PRESETS[name].defaults)]
    found = exact or within
    return found[0] if found else None


def _widget_labels() -> dict[str, tuple[str, str]]:
    """Labels and units of the values widgets report: every calculator preset's inputs and outputs, then the
    other widgets' values."""
    labels: dict[str, tuple[str, str]] = {}
    for spec in PRESETS.values():
        for key, label in spec.labels.items():
            labels.setdefault(key, label)
    labels.update(
        {
            "discountRate": ("Discount rate", "%"),
            "growthRate": ("Growth rate", "%"),
            "firmValue": ("Firm value", ""),
            "enterpriseValue": ("Enterprise value", ""),
            "equityValue": ("Equity value", ""),
            "creditRating": ("Credit rating", ""),
            "stage": ("Life-cycle stage", ""),
            "debtCapacity": ("Debt capacity", ""),
        }
    )
    return labels


WIDGET_LABELS = _widget_labels()


def interaction_lines(event: Mapping[str, Any], preset: str | None) -> list[str]:
    """The tutor's reaction to a widget interaction: each changed input and output as baseline → new (with the
    signed delta for a number), the unchanged ones in one line, and what the change did to the outputs that
    matter.

    A ValuationCalculator starts at its preset's default inputs, so those are the input baselines; its preset
    is the step's, or else the one its inputs belong to (a stand-in calculator). Output baselines are the
    event's ``baseline_outputs``. An input the widget also reports as an output is one line.
    """
    widget = str(event.get("widget_name", "interactive visual"))
    summary = str(event.get("summary", "")).strip() or "You updated the interactive visual."
    raw_inputs, raw_outputs, baselines = (_mapping(event.get(key)) for key in ("inputs", "outputs", "baseline_outputs"))
    spec: PresetSpec | None = None
    if widget == "ValuationCalculator":
        spec = PRESETS.get(preset or "") or _calculator_spec(raw_inputs)
    labels = dict(WIDGET_LABELS)
    input_baselines: Mapping[str, object] = {}
    if spec is not None:
        labels.update(spec.labels)
        input_baselines = spec.defaults

    def change(key: str, before: object, after: object) -> Change:
        label, unit = labels.get(key, (_humanize(key), ""))
        return Change(key, label, unit, before, after)

    inputs = [
        change(key, baselines.get(key, input_baselines.get(key)), raw_outputs.get(key, value))
        for key, value in raw_inputs.items()
    ]
    outputs = [change(key, baselines.get(key), value) for key, value in raw_outputs.items() if key not in raw_inputs]
    lines = [f"**What your experiment shows:** {summary}", ""]
    steady: list[str] = []
    for item in (*inputs, *outputs):
        if item.known and not item.changed:
            steady.append(f"{item.label} {item.shown()}")
        else:
            lines.append(item.line())
    if steady:
        lines.append(f"- Unchanged: {', '.join(steady)}")
    if spec is not None:
        keys = [spec.headline, *(item.key for item in spec.outputs if item.highlight and item.key != spec.headline)]
        tracked = [item for key in keys for item in outputs if item.key == key]
    else:
        tracked = outputs
    verdict = _in_short(inputs, tracked)
    if verdict:
        lines += ["", verdict]
    return lines


def _mapping(value: object) -> dict[str, object]:
    return {str(key): item for key, item in value.items()} if isinstance(value, dict) else {}


def tutor_function(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
    prompt = parse_tutor_prompt(
        info.instructions or "",
        user_prompt(messages),
        history=history_from_messages(messages) or None,
    )
    return respond(info, tutor_turn(prompt).model_dump(mode="json"))


RoleFunction = Callable[[list[ModelMessage], AgentInfo], ModelResponse]
RoleStreamFunction = Callable[[list[ModelMessage], AgentInfo], AsyncIterator[str | DeltaToolCalls]]


OFFLINE_STREAM_PIECE_CHARS = 48  # how much of a tool call's JSON arguments one streamed piece carries


def streamed(function: RoleFunction) -> RoleStreamFunction:
    """A stream function sending what ``function`` responds: its text in one piece, and each tool call as a live
    provider streams one: the call's name with no arguments yet, then its JSON arguments in pieces of
    OFFLINE_STREAM_PIECE_CHARS characters. The pieces are cut by length alone, so a JSON escape or a word can fall
    across two of them, as it does on the wire."""

    async def stream(messages: list[ModelMessage], info: AgentInfo) -> AsyncIterator[str | DeltaToolCalls]:
        for index, part in enumerate(function(messages, info).parts):
            if isinstance(part, ToolCallPart):
                arguments = part.args_as_json_str()
                yield {index: DeltaToolCall(part.tool_name, "", tool_call_id=part.tool_call_id)}
                for start in range(0, len(arguments), OFFLINE_STREAM_PIECE_CHARS):
                    yield {index: DeltaToolCall(json_args=arguments[start : start + OFFLINE_STREAM_PIECE_CHARS])}
            elif isinstance(part, TextPart):
                yield part.content

    return stream


# ---------------------------------------------------------------------------------------------------
# Widgets
# ---------------------------------------------------------------------------------------------------


@functools.cache
def _catalog_components() -> dict[str, Any]:
    components = json.loads(CATALOG_PATH.read_text(encoding="utf-8")).get("components", {})
    return components if isinstance(components, dict) else {}


def catalog_widgets() -> frozenset[str]:
    """The custom widgets the JSON catalog defines today."""
    return frozenset(name for name in WIDGET_NAMES if name in _catalog_components())


def catalog_presets() -> frozenset[str]:
    """The ValuationCalculator presets the JSON catalog accepts today (named ones need contract keys too)."""
    schema = _catalog_components().get("ValuationCalculator", {})
    enum = schema.get("properties", {}).get("preset", {}).get("enum", [])
    return frozenset(name for name in enum if name == "custom" or name in PRESET_INPUTS)


@dataclass(frozen=True)
class WidgetRequest:
    """What a widget is built from. ``key_takeaway`` is the lesson step's key idea when the caller has one (the
    course service's builder): a quiz whose excerpts hold no whole sentence to blank asks about it instead.
    ``corpus_root`` is the corpus root the excerpts were retrieved from: a slide viewer reads its deck of PNGs there
    (``a2ui_composer._slide_deck``). ``step_id`` and ``step_title`` identify the active lesson step for exact
    step-level widget fallbacks."""

    question: str
    answer: str
    excerpts: tuple[RetrievedChunk, ...]
    target_widget: str | None
    target_preset: str | None
    guided_experiment: str | None
    key_takeaway: str | None = None
    corpus_root: str | PathLike[str] | None = None  # where the excerpts' slide PNGs live; None: the default root
    step_id: str | None = None
    step_title: str | None = None
    world_context: str = ""
    diagnosis: Mapping[str, Any] | None = None
    warmup_questions: tuple[Any, ...] = ()

    @property
    def topic_text(self) -> str:
        return " ".join(
            part for part in (self.step_title or "", self.question, self.answer, self.guided_experiment or "") if part
        )


def parse_widget_prompt(instructions: str) -> WidgetRequest:
    adaptive = json_block(instructions, ADAPTIVE_TAG)
    adaptive_map = adaptive if isinstance(adaptive, dict) else {}
    raw_warmups = adaptive_map.get("warmup_questions")
    warmups = tuple(raw_warmups) if isinstance(raw_warmups, list) else ()
    diag = adaptive_map.get("diagnosis")
    world = str(adaptive_map.get("world_context") or "")
    return WidgetRequest(
        question=block(instructions, QUESTION_TAG) or "",
        answer=block(instructions, ANSWER_TAG) or "",
        excerpts=tuple(parse_excerpts(instructions)),
        target_widget=block(instructions, TARGET_WIDGET_TAG),
        target_preset=block(instructions, CALCULATOR_PRESET_TAG),
        guided_experiment=block(instructions, GUIDED_EXPERIMENT_TAG),
        step_id=block(instructions, STEP_ID_TAG),
        step_title=block(instructions, STEP_TITLE_TAG),
        world_context=world,
        diagnosis=diag if isinstance(diag, dict) else None,
        warmup_questions=warmups,
    )


Component = dict[str, Any]
WidgetBuilder = Callable[[WidgetRequest, str | None], Component | None]

# Keyword rules for a request without a target, in order; the first match wins.
_WIDGET_KEYWORDS: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("ConceptQuizCard", ("quiz", "test me", "check my understanding", "practice question")),
    ("CapitalStructureCurveChart", ("optimal debt ratio", "optimal capital structure", "optimal mix", "wacc curve")),
    ("CashFlowTimelineChart", ("time line", "timeline")),
    ("CorporateLifeCycleMap", ("life cycle", "lifecycle", "corporate life")),
    ("SensitivityMatrix", ("sensitivity", "what if", "scenario")),
    ("FinancialStatementBridge", ("income statement", "cash flow statement", "statement", "bridge", "ebit", "nopat")),
    ("FinancialComparisonTable", ("compare", "comparison", "versus", "vs")),
    ("FormulaBreakdownCard", ("formula", "equation", "calculate", "compute")),
)
_EVIDENCE_KEYWORDS: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("LectureVideoCard", ("video", "lecture", "watch")),
    ("SlideDeckViewer", ("slide", "diagram", "picture", "image")),
    ("SourceCitationCard", ("source", "cite", "citation", "reference")),
)

# The words of the rules above that ask for a kind of widget or evidence rather than name a topic: "Quiz me
# on the dividend policy" is about dividends. A widget's topic query leaves them out.
_REQUEST_PHRASES: tuple[str, ...] = (
    *dict(_WIDGET_KEYWORDS)["ConceptQuizCard"],
    *dict(_WIDGET_KEYWORDS)["FinancialComparisonTable"],
    *dict(_WIDGET_KEYWORDS)["FormulaBreakdownCard"],
    "what if",
    "scenario",
    *(keyword for _, keywords in _EVIDENCE_KEYWORDS for keyword in keywords),
)
_REQUEST_PHRASE = re.compile(
    rf"(?<![a-z0-9])(?:{'|'.join(sorted(map(re.escape, _REQUEST_PHRASES), key=len, reverse=True))})(?![a-z0-9])"
)


def topic_terms(text: str) -> set[str]:
    """The content terms of a request's topic, without the words that ask for a kind of widget."""
    return content_terms(_REQUEST_PHRASE.sub(" ", text.lower()))


# Targets no widget builder makes, and the closest widget (and preset) to use instead. A LessonAssessmentCard comes
# only from the course's test endpoint, which keeps its answer key and grades it; a widget surface quizzes with a
# ConceptQuizCard instead.
WIDGET_FALLBACKS: dict[str, tuple[str, str | None]] = {
    "LessonAssessmentCard": ("ConceptQuizCard", None),
}


def infer_widget(text: str) -> tuple[WidgetName, bool]:
    """The widget a text asks for, and whether a keyword decided it (else the excerpt panel). Explicit widget
    words win, then requests for a kind of evidence, then a calculator preset's keywords."""
    if _is_higher_discount_rate_question(text):
        return "FinancialComparisonTable", True
    for name, keywords in (*_WIDGET_KEYWORDS, *_EVIDENCE_KEYWORDS):
        if any(keyword_in(text, keyword) for keyword in keywords):
            return cast(WidgetName, name), True
    if infer_preset(text) is not None:
        return "ValuationCalculator", True
    return "ExcerptComparisonPanel", False


def resolve_widget(request: WidgetRequest) -> tuple[str, str | None, bool]:
    """The catalog widget (and preset) to build: the requested target when a builder can show it, its closest
    stand-in when not (WIDGET_FALLBACKS), else one inferred from the question and answer. The flag says the widget
    stands in for the requested one."""
    preset: str | None = request.target_preset if request.target_preset in CALCULATOR_PRESET_NAMES else None
    widget: str
    stand_in = False
    if request.target_widget in WIDGET_NAMES:
        widget = str(request.target_widget)
    else:  # the question decides first; the answer and the experiment only when it names nothing
        widget, matched = infer_widget(request.question)
        if not matched:
            widget = infer_widget(request.topic_text)[0]
        preset = preset or infer_preset(request.question) or infer_preset(request.topic_text)
    if widget not in catalog_widgets() or widget not in WIDGET_BUILDERS:
        widget, fallback_preset = WIDGET_FALLBACKS.get(widget, ("ExcerptComparisonPanel", None))
        preset = fallback_preset or preset
        stand_in = True
    if widget == "ValuationCalculator":
        preset = preset or infer_preset(request.topic_text) or "wacc"
        if preset not in catalog_presets():  # a preset the catalog's calculator rejects: its formula card shows it
            widget = "FormulaBreakdownCard"
            stand_in = True
    return widget, preset, stand_in


# The excerpts an evidence widget shows: a slide image, a lecture transcript, or any excerpt (None). An evidence
# widget none of the excerpts can feed cannot be built, so the excerpt panel stands in for it (``plan_widget``).
# "image" names the slide-PNG rule, not one source kind: a slide chunk a retriever linked to its PNG feeds a slide
# viewer exactly as an image chunk does (``shows_evidence``, EVIDENCE_SEARCH_KINDS).
EVIDENCE_KINDS: dict[str, SourceKind | None] = {
    "SlideDeckViewer": "image",
    "LectureVideoCard": "transcript",
    "SourceCitationCard": None,
    "ExcerptComparisonPanel": None,
    "ConceptQuizCard": None,
}


# The source kinds searched, in order, for the evidence a widget shows (``shows_evidence`` picks the chunk).
EVIDENCE_SEARCH_KINDS: dict[str, tuple[SourceKind, ...]] = {
    "SlideDeckViewer": ("slide", "image"),
    "LectureVideoCard": ("transcript",),
}


def shows_evidence(widget: str, chunk: RetrievedChunk) -> bool:
    """Whether ``widget`` can show ``chunk``: a slide or image chunk with its PNG for a slide viewer, a transcript
    for a lecture card, any chunk for the other widgets. The slide rule is ``a2ui_composer.slide_png_path``: a
    ``slide`` or ``image`` chunk whose ``image_path`` is non-empty and a path the asset route serves. A retriever
    links a slide chunk to its PNG only when the file is on disk, so without ``assets/`` no chunk passes and the
    slide viewer gives way to the excerpt panel (``plan_widget``)."""
    kind = EVIDENCE_KINDS.get(widget)
    if kind == "image":
        return has_slide_png(chunk)
    return kind is None or chunk.source_kind == kind


def evidence_available(
    widget: str,
    course_kinds: Collection[str],
    modules: Iterable[str] = (),
    *,
    corpus_root: str | PathLike[str] | None = None,
) -> bool:
    """Whether a course can feed ``widget`` at all: its corpus holds ``course_kinds`` (the source kinds of the
    course's corpus modules, ``modules``, under ``corpus_root``; None is the default corpus root). A widget that
    shows no evidence always can; a lecture card needs transcript chunks. A slide viewer needs slide PNGs on disk
    for at least one of ``modules`` (``a2ui_composer.slide_pngs_available``; no ``modules`` means any module), the
    PNGs a retriever links the course's slide chunks to, or image chunks in the corpus. Without ``assets/`` there
    is no PNG, and the committed corpus holds no image chunk: no course can then feed a slide viewer."""
    kind = EVIDENCE_KINDS.get(widget)
    if kind is None:
        return True
    if kind == "image":
        return "image" in course_kinds or slide_pngs_available(modules, corpus_root=corpus_root)
    return kind in course_kinds


def plan_widget(request: WidgetRequest) -> tuple[str, str | None, bool]:
    """The widget ``build_widget_surface`` shows for the request, its preset, and whether it stands in for the
    target: ``resolve_widget``'s choice, unless that is an evidence widget (EVIDENCE_KINDS) none of the excerpts
    can feed. Then the excerpt panel stands in for it, or the formula card when there is no excerpt at all. A
    stand-in never shows the step's guided experiment: the experiment is written for the target."""
    widget, preset, stand_in = resolve_widget(request)
    if widget in EVIDENCE_KINDS and not any(shows_evidence(widget, chunk) for chunk in request.excerpts):
        return ("ExcerptComparisonPanel" if request.excerpts else "FormulaBreakdownCard"), preset, True
    return widget, preset, stand_in


def _query(request: WidgetRequest, preset: str | None) -> set[str]:
    words = topic_terms(request.topic_text)
    if preset in PRESETS:
        words |= terms(" ".join(PRESETS[preset].keywords))
    return words


def relevant(ranked: Sequence[Ranked]) -> list[Ranked]:
    """The ranked excerpts that share at least half as many query terms as the best one (and at least one)."""
    if not ranked or ranked[0].overlap == 0:
        return []
    floor = max(1, math.ceil(ranked[0].overlap / 2))
    return [item for item in ranked if item.overlap >= floor]


def _cited_ids(request: WidgetRequest, preset: str | None) -> list[str]:
    """Up to MAX_CITED_EXCERPTS chunk ids of the excerpts most relevant to the widget's topic."""
    ranked = rank_excerpts(request.excerpts, _query(request, preset))
    return [item.chunk.id for item in relevant(ranked)][:MAX_CITED_EXCERPTS]


def _best_excerpt(request: WidgetRequest, preset: str | None, kinds: Sequence[str] = SOURCE_KINDS) -> Ranked | None:
    ranked = [
        item for item in rank_excerpts(request.excerpts, _query(request, preset)) if item.chunk.source_kind in kinds
    ]
    return ranked[0] if ranked else None


def _note(cited: Sequence[str]) -> str:
    return "Illustrative inputs — adjust any slider to see how the outputs respond."


def _preset_or_default(preset: str | None, default: str = "wacc") -> PresetSpec:
    return PRESETS[preset] if preset in PRESETS else PRESETS[default]


def _valuation_calculator(request: WidgetRequest, preset: str | None) -> Component | None:
    spec = _preset_or_default(preset)
    cited = _cited_ids(request, spec.name)
    return {
        "component": "ValuationCalculator",
        "preset": spec.name,
        "title": spec.title,
        "subtitle": spec.intuition,
        "formulaLatex": spec.formula_latex,
        "inputs": [
            {
                "key": item.key,
                "label": item.label,
                "value": item.value,
                "min": item.min,
                "max": item.max,
                "step": item.step,
                "unit": item.unit,
                "description": item.description,
            }
            for item in spec.inputs
        ],
        "outputs": [
            {
                "key": item.key,
                "label": item.label,
                "formulaKey": item.formula_key or item.key,
                "unit": item.unit,
                "highlight": item.highlight,
            }
            for item in spec.outputs
        ],
        "assumptionsNote": _note(cited),
        "sourceChunkIds": cited,
    }


def _formula_card(request: WidgetRequest, preset: str | None) -> Component | None:
    resolved_preset = preset if preset in PRESETS else infer_preset(_chart_text(request))
    if resolved_preset is None:
        domain_card = lookup_formula_card(
            step_id=request.step_id,
            text=_chart_text(request),
            step_title=request.step_title,
        )
        if domain_card is not None:
            domain_comp = domain_card.to_component(_cited_ids(request, None))
            return tailor_adaptive_component_for_world(
                domain_comp, world_context=request.world_context, step_id=request.step_id, diagnosis=request.diagnosis
            )
    spec = _preset_or_default(resolved_preset)
    comp: Component = {
        "component": "FormulaBreakdownCard",
        "title": spec.title,
        "latex": spec.formula_latex,
        "plainSummary": spec.intuition,
        "variables": [
            {
                "symbol": item.symbol,
                "name": item.label,
                "meaning": item.description,
                "unit": item.unit,
                "exampleValue": item.value,
            }
            for item in spec.inputs
        ],
        "workedExample": f"{spec.worked_example()} (Illustrative inputs.)",
        "sourceChunkIds": _cited_ids(request, spec.name),
    }
    return tailor_adaptive_component_for_world(
        comp, world_context=request.world_context, step_id=request.step_id, diagnosis=request.diagnosis
    )


def _sensitivity_matrix(request: WidgetRequest, preset: str | None) -> Component | None:
    spec = _preset_or_default(preset, default="dcf_tv")
    row_key, rows, column_key, columns = spec.grid
    cells: list[list[float]] = []
    for row in rows:
        line: list[float] = []
        for column in columns:
            value = spec.results({row_key: row, column_key: column})[spec.headline]
            line.append(round(value, 2) if value is not None else 0.0)
        cells.append(line)
    row_input = next(item for item in spec.inputs if item.key == row_key)
    column_input = next(item for item in spec.inputs if item.key == column_key)
    headline = spec.output(spec.headline)
    defaults = spec.defaults
    return {
        "component": "SensitivityMatrix",
        "title": f"{headline.label}: sensitivity to {row_input.label.lower()} and {column_input.label.lower()}",
        "subtitle": "Illustrative inputs; the highlighted cell is the base case.",
        "rowAxisLabel": row_input.label,
        "colAxisLabel": column_input.label,
        "rowValues": list(rows),
        "colValues": list(columns),
        "rowUnit": row_input.unit,
        "colUnit": column_input.unit,
        "metricLabel": headline.label,
        "metricUnit": headline.unit,
        "cells": cells,
        "baseRowIdx": rows.index(defaults[row_key]),
        "baseColIdx": columns.index(defaults[column_key]),
        "sourceChunkIds": _cited_ids(request, spec.name),
    }


def _comparison_table(request: WidgetRequest, preset: str | None) -> Component | None:
    if _is_higher_discount_rate_question(request.question):
        return _higher_discount_rate_table(_cited_ids(request, "wacc"))
    effective_preset = "fcff_reinvestment" if request.target_widget == "FinancialStatementBridge" else preset
    comp = comparison_table_component(
        source_chunk_ids=_cited_ids(request, effective_preset),
        step_id=request.step_id,
        text=_chart_text(request),
        step_title=request.step_title,
        preset=effective_preset,
    )
    return tailor_adaptive_component_for_world(
        comp, world_context=request.world_context, step_id=request.step_id, diagnosis=request.diagnosis
    )


# --- chart widgets: illustrative data, chosen by the step's words -------------------------------------------
# Each chart has a few teaching set-ups. The first whose keywords appear in the step's experiment, key takeaway or
# question is used; the last has no keywords and is the default. Its numbers are illustrative, and the widget says so.

ILLUSTRATIVE = "Illustrative practice figures."


def _chart_text(request: WidgetRequest) -> str:
    """The words that choose a chart's set-up: the step's title, experiment and key takeaway, then the question. The
    answer is left out: it quotes excerpts that name every kind of cash flow."""
    return " ".join(
        part for part in (request.step_title, request.guided_experiment, request.key_takeaway, request.question) if part
    )


def _picks[T](modes: Sequence[tuple[tuple[str, ...], T]], text: str) -> T:
    """The first mode with a keyword in ``text``; the last mode (no keywords) when none matches."""
    lowered = text.lower()
    for keywords, mode in modes:
        if any(keyword_in(lowered, keyword) for keyword in keywords):
            return mode
    return modes[-1][1]


@dataclass(frozen=True)
class TimelineSetup:
    title: str
    subtitle: str
    unit: str
    discount_rate: float
    terminal_growth: float
    initial_outflow: float
    cash_flows: tuple[float, ...]  # years 1..n
    terminal: bool  # the last year's cash flow also seeds a Gordon terminal value
    prompt: str


TIMELINE_SETUPS: tuple[tuple[tuple[str, ...], TimelineSetup], ...] = (
    (
        ("bond", "coupon", "treasury", "maturity"),
        TimelineSetup(
            "A bond as a time line of promised cash flows",
            "Annual $30 interest payments over a decade, ending with the $1,000 principal repayment at maturity.",
            "$",
            2.0,
            0.0,
            0.0,
            (30.0,) * 9 + (1030.0,),
            False,
            "Slide the discount rate from 2% to 4% and watch the bond's total present value fall below its face value.",
        ),
    ),
    (
        ("each of the next", "time line", "timeline", "annuity", "time value"),
        TimelineSetup(
            "Cash flows on a time line",
            "Four equal annual payouts converted into present-day value at your chosen hurdle rate.",
            "$",
            4.0,
            0.0,
            0.0,
            (100.0, 100.0, 100.0, 100.0),
            False,
            "Slide the discount rate from 4% to 12% and watch the year-4 present value shrink far more than year 1's.",
        ),
    ),
    (
        ("young", "negative", "start-up", "startup", "without profits", "losses"),
        TimelineSetup(
            "A young firm: losses first, value later",
            "Early cash flows are negative; most of the value sits in the later years and the terminal value.",
            "$M",
            10.0,
            2.5,
            0.0,
            (-120.0, -60.0, 20.0, 110.0, 200.0),
            True,
            "Raise the discount rate and watch the later cash flows and the terminal value lose far more value than "
            "the early losses.",
        ),
    ),
    (
        ("decline", "declining", "shrinking", "distress", "failure"),
        TimelineSetup(
            "A shrinking business",
            "Cash flows fall every year, and the terminal value assumes little or no growth.",
            "$M",
            9.0,
            2.0,
            0.0,
            (150.0, 140.0, 130.0, 120.0, 110.0),
            True,
            "Slide terminal growth toward 0% and raise the discount rate to see how a shrinking business loses value.",
        ),
    ),
    (
        ("project", "incremental", "theme park"),
        TimelineSetup(
            "A project's cash flows, net of its initial investment",
            "An initial outlay of $1,000, five years of cash flows, then a terminal value.",
            "$",
            8.0,
            1.0,
            1000.0,
            (150.0, 200.0, 250.0, 280.0, 300.0),
            True,
            "Slide the discount rate from 8% to 12% and watch the later cash flows and the terminal value shrink most.",
        ),
    ),
    (
        (),
        TimelineSetup(
            "Discounted cash flows of a firm",
            "Five years of free cash flow to the firm, then a terminal value growing forever.",
            "$M",
            8.0,
            1.0,
            0.0,
            (100.0, 106.0, 112.0, 118.0, 124.0),
            True,
            "Slide the discount rate from 8% to 12% and watch the distant years and the terminal value lose far more "
            "present value than year 1.",
        ),
    ),
)


def _cash_flow_timeline(request: WidgetRequest, preset: str | None) -> Component | None:
    setup = _picks(TIMELINE_SETUPS, _chart_text(request))
    periods: list[dict[str, Any]] = [
        {"year": year, "label": f"Year {year}", "cashFlow": cash} for year, cash in enumerate(setup.cash_flows, start=1)
    ]
    if setup.terminal:
        periods.append(
            {
                "year": len(setup.cash_flows),
                "label": "Terminal value",
                "cashFlow": setup.cash_flows[-1],
                "isTerminal": True,
            }
        )
    return {
        "component": "CashFlowTimelineChart",
        "title": setup.title,
        "subtitle": f"{setup.subtitle} {ILLUSTRATIVE}",
        "unit": setup.unit,
        "discountRate": setup.discount_rate,
        "terminalGrowth": setup.terminal_growth,
        "initialOutflow": setup.initial_outflow,
        "periods": periods,
        "experimentPrompt": setup.prompt,
        "sourceChunkIds": _cited_ids(request, preset or "dcf_tv"),
    }


# The cost-of-capital approach: unlevered beta 0.9, risk-free rate 4%, equity risk premium 5%, tax rate 25%, and a
# synthetic rating (with its pre-tax cost of debt) that falls as the debt ratio rises. Firm value is next year's
# free cash flow to the firm over (WACC - growth), so it peaks where the WACC bottoms out (30% here).
CAPITAL_STRUCTURE_CURVE: tuple[tuple[float, str, float], ...] = (
    (0, "AAA", 4.6),
    (10, "AAA", 4.6),
    (20, "AA", 5.0),
    (30, "A", 5.5),
    (40, "BBB", 6.5),
    (50, "BB", 8.0),
    (60, "B", 9.5),
    (70, "CCC", 12.0),
    (80, "CC", 14.0),
    (90, "D", 16.0),
)
CURVE_UNLEVERED_BETA, CURVE_RISK_FREE, CURVE_ERP, CURVE_TAX = 0.9, 4.0, 5.0, 25.0
CURVE_NEXT_FCFF, CURVE_GROWTH = 100.0, 3.0  # $M, %
CURVE_CURRENT_DEBT_RATIO = 10.0


def capital_structure_points() -> list[dict[str, Any]]:
    """The curve's points: each debt ratio's WACC, cost of equity, after-tax cost of debt, firm value and rating."""
    points: list[dict[str, Any]] = []
    for debt_ratio, rating, pre_tax in CAPITAL_STRUCTURE_CURVE:
        weight = debt_ratio / 100
        levered_beta = CURVE_UNLEVERED_BETA * (1 + (1 - CURVE_TAX / 100) * weight / (1 - weight))
        cost_of_equity = CURVE_RISK_FREE + levered_beta * CURVE_ERP
        after_tax = pre_tax * (1 - CURVE_TAX / 100)
        wacc = (1 - weight) * cost_of_equity + weight * after_tax
        points.append(
            {
                "debtRatio": debt_ratio,
                "wacc": round(wacc, 2),
                "costOfEquity": round(cost_of_equity, 2),
                "afterTaxCostOfDebt": round(after_tax, 2),
                "firmValue": round(CURVE_NEXT_FCFF / ((wacc - CURVE_GROWTH) / 100), 1),
                "creditRating": rating,
            }
        )
    return points


def _capital_structure_curve(request: WidgetRequest, preset: str | None) -> Component | None:
    points = capital_structure_points()
    return {
        "component": "CapitalStructureCurveChart",
        "title": "The optimal debt ratio: where the cost of capital bottoms out",
        "subtitle": "More debt swaps expensive equity for cheaper after-tax debt until default risk raises both. "
        f"Unlevered beta {CURVE_UNLEVERED_BETA}, risk-free rate {num(CURVE_RISK_FREE)}%, equity risk premium "
        f"{num(CURVE_ERP)}%, tax rate {num(CURVE_TAX)}%. {ILLUSTRATIVE}",
        "firmName": "Illustrative firm",
        "currentDebtRatio": CURVE_CURRENT_DEBT_RATIO,
        "unleveredValue": points[0]["firmValue"],
        "points": points,
        "experimentPrompt": "Drag the debt ratio from 0% to 90%, stop where the WACC curve bottoms out, and check "
        "that firm value peaks at the same debt ratio.",
        "sourceChunkIds": _cited_ids(request, preset or "wacc"),
    }


@dataclass(frozen=True)
class BridgeSetup:
    mode_label: str
    title: str
    unit: str
    steps: tuple[tuple[str, str, float, str, str], ...]  # id, label, amount, kind, explanation
    prompt: str


BRIDGE_SETUPS: tuple[tuple[tuple[str, ...], BridgeSetup], ...] = (
    (
        ("r&d", "research and development", "research asset", "capitalizing", "capitalize"),
        BridgeSetup(
            "Capitalizing R&D",
            "Operating income with R&D treated as an investment",
            "$M",
            (
                (
                    "reported",
                    "Reported operating income",
                    1000,
                    "start",
                    "Operating income as reported, after expensing all of this year's R&D.",
                ),
                (
                    "rd_addback",
                    "R&D add-back",
                    300,
                    "add",
                    "This year's R&D builds a research asset, so it is added back instead of expensed.",
                ),
                (
                    "rd_amortization",
                    "Amortization of past R&D",
                    170,
                    "subtract",
                    "The research asset built by past R&D wears out; its amortization replaces the R&D expense.",
                ),
                (
                    "adjusted",
                    "Adjusted operating income",
                    1130,
                    "total",
                    "Higher than reported whenever this year's R&D exceeds the amortization of past R&D.",
                ),
            ),
            "Click the R&D add-back and the amortization bars to see why capitalizing R&D raises operating income.",
        ),
    ),
    (
        ("invested capital", "book equity", "book value of equity", "lease debt"),
        BridgeSetup(
            "Balance sheet to invested capital",
            "From the balance sheet to invested capital",
            "$M",
            (
                (
                    "book_equity",
                    "Book value of equity",
                    600,
                    "start",
                    "What shareholders have put in and left in the firm, at book value.",
                ),
                (
                    "book_debt",
                    "Book value of debt",
                    300,
                    "add",
                    "Interest-bearing borrowing that funds the operating assets.",
                ),
                (
                    "lease_debt",
                    "Lease debt",
                    100,
                    "add",
                    "Lease commitments are contractual, like debt, so they count as capital.",
                ),
                (
                    "cash",
                    "Cash and marketable securities",
                    150,
                    "subtract",
                    "Cash is not invested in operations, so it comes out before measuring the return on capital.",
                ),
                (
                    "invested_capital",
                    "Invested capital",
                    850,
                    "total",
                    "The capital invested in the operating assets: book equity plus debt, minus cash.",
                ),
            ),
            "Click the equity, debt, lease debt and cash bars and see why cash comes out of invested capital.",
        ),
    ),
    (
        ("enterprise value", "ev/ebitda", "ev to ebitda", "market value of equity"),
        BridgeSetup(
            "Equity value to enterprise value",
            "From the market value of equity to enterprise value",
            "$M",
            (
                ("equity", "Market value of equity", 4000, "start", "Share price times shares outstanding."),
                (
                    "debt",
                    "Debt",
                    1500,
                    "add",
                    "Enterprise value counts every claim on the operating assets, so debt is added.",
                ),
                ("cash", "Cash", 500, "subtract", "Cash is not an operating asset, so it is netted out."),
                (
                    "enterprise_value",
                    "Enterprise value",
                    5000,
                    "total",
                    "The market's value of the operating assets: the numerator of EV/EBITDA.",
                ),
            ),
            "Click the debt bar and then the cash bar to see why enterprise value adds debt and nets out cash.",
        ),
    ),
    (
        ("value per share", "operating assets", "cross-holding", "minority interest", "employee option"),
        BridgeSetup(
            "Operating assets to value of equity",
            "From the value of operating assets to the value of equity",
            "$M",
            (
                (
                    "operating_assets",
                    "Value of operating assets",
                    5000,
                    "start",
                    "The present value of the expected free cash flows to the firm.",
                ),
                ("cash", "Cash", 400, "add", "Cash is not in the operating cash flows, so it is added on top."),
                ("cross_holdings", "Cross-holdings", 200, "add", "Stakes in other companies, valued separately."),
                ("debt", "Debt", 1500, "subtract", "Lenders are paid before shareholders."),
                (
                    "minority",
                    "Minority interests",
                    150,
                    "subtract",
                    "The share of consolidated subsidiaries that other investors own.",
                ),
                ("options", "Employee options", 100, "subtract", "Options outstanding claim part of the equity."),
                (
                    "equity",
                    "Value of equity",
                    3850,
                    "total",
                    "What is left for shareholders; divided by the shares outstanding, it is the value per share.",
                ),
            ),
            "Click each bar from the operating assets to the value of equity and say whether it adds or subtracts.",
        ),
    ),
    (
        ("fcfe", "free cash flow to equity", "potential dividend", "net debt issued", "net borrowing"),
        BridgeSetup(
            "Net income to free cash flow to equity",
            "From net income to free cash flow to equity (FCFE)",
            "$M",
            (
                ("net_income", "Net income", 1000, "start", "Earnings that belong to the equity investors."),
                ("depreciation", "Depreciation and amortization", 200, "add", "A non-cash charge, added back."),
                ("capex", "Capital expenditures", 350, "subtract", "Cash invested in long-lived assets."),
                (
                    "working_capital",
                    "Change in non-cash working capital",
                    50,
                    "subtract",
                    "Cash tied up in inventory and receivables, net of payables.",
                ),
                (
                    "net_debt",
                    "Net debt issued",
                    100,
                    "add",
                    "New borrowing minus repayments: cash that reaches the equity investors.",
                ),
                (
                    "fcfe",
                    "Free cash flow to equity (FCFE)",
                    900,
                    "total",
                    "What the firm could return to shareholders as dividends or buybacks.",
                ),
            ),
            "Click each bar from net income to FCFE and find the one that takes away the most cash.",
        ),
    ),
    (
        ("cash flow from operations", "operating cash flow", "accounts payable", "inventory", "add-back"),
        BridgeSetup(
            "Net income to cash flow from operations",
            "From net income to cash flow from operations",
            "$M",
            (
                ("net_income", "Net income", 500, "start", "Accrual earnings from the income statement."),
                ("depreciation", "Depreciation", 120, "add", "A non-cash expense, added back."),
                ("inventory", "Increase in inventory", 80, "subtract", "Cash spent on inventory not yet sold."),
                (
                    "receivables",
                    "Increase in accounts receivable",
                    40,
                    "subtract",
                    "Sales booked but not yet collected in cash.",
                ),
                ("payables", "Increase in accounts payable", 60, "add", "Bills not yet paid keep cash in the firm."),
                ("cfo", "Cash flow from operations", 560, "total", "The cash the operations actually generated."),
            ),
            "Click the depreciation add-back, then the inventory and payables bars, to see which tie up cash and "
            "which free it.",
        ),
    ),
    (
        ("net income", "revenues", "gross profit", "income statement", "accrual"),
        BridgeSetup(
            "Revenues to net income",
            "From revenues down to net income",
            "$M",
            (
                ("revenues", "Revenues", 1000, "start", "Sales for the year."),
                ("cogs", "Cost of goods sold", 600, "subtract", "The direct cost of what was sold."),
                ("gross_profit", "Gross profit", 400, "subtotal", "Revenues minus the cost of goods sold."),
                (
                    "sga",
                    "Selling, general and administrative expenses",
                    150,
                    "subtract",
                    "Operating costs not tied to the units sold.",
                ),
                (
                    "depreciation",
                    "Depreciation",
                    50,
                    "subtract",
                    "The accounting charge for wear on long-lived assets.",
                ),
                (
                    "operating_income",
                    "Operating income",
                    200,
                    "subtotal",
                    "What the operations earn before financing costs and taxes.",
                ),
                ("interest", "Interest expense", 40, "subtract", "A financing expense: the cost of the firm's debt."),
                ("taxes", "Taxes", 40, "subtract", "Taxes at 25% of the income left after interest."),
                ("net_income", "Net income", 120, "total", "Earnings for the equity investors after every expense."),
            ),
            "Click each bar from revenues down to net income and sort every deduction into an operating or a "
            "financing expense.",
        ),
    ),
    (
        ("free cash flow to the firm", "fcff", "nopat", "ebit"),
        BridgeSetup(
            "Revenue to free cash flow to the firm",
            "From revenue to free cash flow to the firm (FCFF)",
            "$M",
            (
                ("revenue", "Revenue", 1000, "start", "Sales for the year."),
                ("cogs", "Cost of goods sold", 600, "subtract", "The direct cost of what was sold."),
                ("opex", "Operating expenses", 200, "subtract", "Selling, general and administrative costs."),
                ("ebit", "Operating income (EBIT)", 200, "subtotal", "Revenue minus operating costs."),
                ("taxes", "Taxes on operating income (25%)", 50, "subtract", "EBIT times the marginal tax rate."),
                ("nopat", "After-tax operating income (NOPAT)", 150, "subtotal", "EBIT times (1 - tax rate)."),
                ("depreciation", "Depreciation and amortization", 40, "add", "A non-cash charge, added back."),
                ("capex", "Capital expenditures", 70, "subtract", "Investment in long-lived assets."),
                ("working_capital", "Change in working capital", 10, "subtract", "Cash tied up in operations."),
                (
                    "fcff",
                    "Free cash flow to the firm (FCFF)",
                    110,
                    "total",
                    "NOPAT + D&A - CapEx - change in working capital: the cash available to all investors.",
                ),
            ),
            "Click the capital expenditures, depreciation and working capital bars, then compare the reinvestment "
            "they add up to with NOPAT.",
        ),
    ),
    (
        ("incremental", "project", "after-tax operating income", "accounting earnings"),
        BridgeSetup(
            "Earnings to project cash flow",
            "From after-tax operating income to the project's cash flow",
            "$M",
            (
                (
                    "after_tax_income",
                    "After-tax operating income",
                    150,
                    "start",
                    "The project's operating income after taxes.",
                ),
                ("depreciation", "Depreciation", 60, "add", "A non-cash expense, added back."),
                ("capex", "Capital expenditures", 120, "subtract", "Cash invested in the project's assets."),
                (
                    "working_capital",
                    "Change in working capital",
                    30,
                    "subtract",
                    "Cash tied up in the project's inventory and receivables.",
                ),
                (
                    "cash_flow",
                    "Project cash flow",
                    60,
                    "total",
                    "The incremental cash the project generates: what its NPV discounts.",
                ),
            ),
            "Click each bar from after-tax operating income to the project cash flow and see how a profitable "
            "project can still consume cash.",
        ),
    ),
    (
        (),
        BridgeSetup(
            "Revenue to free cash flow to the firm",
            "From revenue to free cash flow to the firm (FCFF)",
            "$M",
            (
                ("revenue", "Revenue", 1000, "start", "Sales for the year."),
                ("cogs", "Cost of goods sold", 600, "subtract", "The direct cost of what was sold."),
                ("opex", "Operating expenses", 200, "subtract", "Selling, general and administrative costs."),
                ("ebit", "Operating income (EBIT)", 200, "subtotal", "Revenue minus operating costs."),
                ("taxes", "Taxes on operating income (25%)", 50, "subtract", "EBIT times the marginal tax rate."),
                ("nopat", "After-tax operating income (NOPAT)", 150, "subtotal", "EBIT times (1 - tax rate)."),
                ("depreciation", "Depreciation and amortization", 40, "add", "A non-cash charge, added back."),
                ("capex", "Capital expenditures", 70, "subtract", "Investment in long-lived assets."),
                ("working_capital", "Change in working capital", 10, "subtract", "Cash tied up in operations."),
                (
                    "fcff",
                    "Free cash flow to the firm (FCFF)",
                    110,
                    "total",
                    "NOPAT + D&A - CapEx - change in working capital: the cash available to all investors.",
                ),
            ),
            "Click the capital expenditures, depreciation and working capital bars, then compare the reinvestment "
            "they add up to with NOPAT.",
        ),
    ),
)


def _statement_bridge(request: WidgetRequest, preset: str | None) -> Component | None:
    from ragbot.course.guided_cases import CLINIC_INVOICE_STEP_ID
    from ragbot.course.guided_exercise import clinic_cash_bridge

    if request.step_id == CLINIC_INVOICE_STEP_ID:
        return clinic_cash_bridge(_cited_ids(request, preset))
    if request.step_id == "acc-03-income-statement--s4":
        return income_statement_bridge_component(
            world_context=request.world_context,
            cited_ids=_cited_ids(request, preset or "fcff_reinvestment"),
        )
    setup = _picks(BRIDGE_SETUPS, _chart_text(request))
    comp: Component = {
        "component": "FinancialStatementBridge",
        "title": setup.title,
        "subtitle": ILLUSTRATIVE,
        "unit": setup.unit,
        "modeLabel": setup.mode_label,
        "steps": [
            {"id": step_id, "label": label, "amount": amount, "kind": kind, "explanation": explanation}
            for step_id, label, amount, kind, explanation in setup.steps
        ],
        "experimentPrompt": setup.prompt,
        "sourceChunkIds": _cited_ids(request, preset or "fcff_reinvestment"),
    }
    return tailor_adaptive_component_for_world(
        comp, world_context=request.world_context, step_id=request.step_id, diagnosis=request.diagnosis
    )


LIFECYCLE_STAGES: tuple[str, ...] = (
    "startup",
    "young_growth",
    "high_growth",
    "mature_growth",
    "mature_stable",
    "decline",
)
STAGE_INSIGHTS: dict[str, tuple[str, str, str]] = {
    "startup": (
        "An idea looking for a business",
        "Little or no revenue and operating losses; the value rests on the story and the size of the market.",
        "Revenue: little or none",
    ),
    "young_growth": (
        "Revenues arrive, profits lag",
        "Revenues grow fast while the firm still loses money; it funds reinvestment with equity, not debt.",
        "Operating margin: negative",
    ),
    "high_growth": (
        "Growth with profits",
        "Revenue growth stays high and margins turn positive, but reinvestment still absorbs most cash flow.",
        "Revenue growth: high",
    ),
    "mature_growth": (
        "Growth slows, cash builds",
        "Growth moderates as the market matures; free cash flow turns positive and the firm can carry some debt.",
        "Free cash flow: turning positive",
    ),
    "mature_stable": (
        "The cash machine",
        "Low growth with large, stable cash flows; the firm can borrow more and return cash through dividends "
        "and buybacks.",
        "Cash returned: high",
    ),
    "decline": (
        "Shrinking gracefully",
        "Revenues and margins shrink; the value-maximizing path is to divest, pay down debt and return cash "
        "rather than chase growth.",
        "Revenue growth: negative",
    ),
}
_STAGE_KEYWORDS: dict[str, tuple[str, ...]] = {
    "startup": ("startup", "start-up", "idea"),
    "young_growth": ("young",),
    "high_growth": ("high growth",),
    "mature_growth": ("mature growth",),
    "mature_stable": ("mature", "stable", "cash cow"),
    "decline": ("decline", "declining", "dying"),
}
_FOCUS_KEYWORDS: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("dividend", ("dividend", "buyback", "payout", "return cash")),
    ("financing", ("debt", "financing", "leverage", "capital structure")),
    ("risk", ("risk", "beta")),
    ("assets", ("investment", "asset", "reinvest", "capex")),
    ("valuation", ("valuation", "value", "dcf")),
)


def _lifecycle_map(request: WidgetRequest, preset: str | None) -> Component | None:
    text = request.topic_text
    active = [stage for stage in LIFECYCLE_STAGES if any(keyword_in(text, word) for word in _STAGE_KEYWORDS[stage])]
    focus = next((name for name, words in _FOCUS_KEYWORDS if any(keyword_in(text, word) for word in words)), None)
    query = terms(text) | terms("corporate life cycle stage growth mature decline")
    ranked = rank_excerpts(request.excerpts, query)
    return {
        "component": "CorporateLifeCycleMap",
        "title": "The corporate life cycle",
        "activeStages": active or ["young_growth", "mature_stable"],
        "focusDimension": focus or "valuation",
        "stageInsights": [
            {"stage": stage, "headline": headline, "detail": detail, "keyMetric": metric}
            for stage, (headline, detail, metric) in STAGE_INSIGHTS.items()
        ],
        "sourceChunkIds": [item.chunk.id for item in ranked if item.overlap > 0][:MAX_CITED_EXCERPTS],
    }


def _option_rotation(seed: str, count: int) -> int:
    """A stable position for the correct option: the same seed always lands in the same place."""
    return sum(ord(character) for character in seed) % count


def _choices(correct: str, wrong: Sequence[str], seed: str) -> tuple[list[dict[str, str]], str]:
    """Options a, b, c... with the correct one at a stable position, and its id."""
    texts = [*wrong]
    position = _option_rotation(seed, len(texts) + 1)
    texts.insert(position, correct)
    options = [
        {"id": chr(ord("a") + index), "label": chr(ord("A") + index), "text": text} for index, text in enumerate(texts)
    ]
    return options, options[position]["id"]


_CLOZE_WORD = re.compile(r"[A-Za-z][A-Za-z-]{4,}")
_PLAIN_WORD = re.compile(r"[a-z]{2,}(?:-[a-z]{2,})?")  # lowercase, at most one hyphen: not a PDF artifact
MAX_CLOZE_LETTERS = 13
BLANK = "_____"


def _plain(word: str) -> bool:
    return len(word) <= MAX_CLOZE_LETTERS and _PLAIN_WORD.fullmatch(word) is not None


def cloze(sentence: str, avoid: set[str], within: set[str] | None = None) -> tuple[str, str] | None:
    """The sentence with one key word blanked, and that word: the longest content word (the earliest on a tie),
    preferring one the learner's question does not already give away. The word must be the sentence's only
    word with its term, so no other form of it ("liability", "Liabilities") shows the answer. With ``within``,
    only a word whose term is one of those can be the blank (the terms of the excerpt the question cites)."""
    tokens = Counter(term for word in _WORD.findall(sentence.lower()) for term in terms(word))
    words = [
        word
        for word in _CLOZE_WORD.findall(sentence)
        if word.lower() not in STOPWORDS
        and all(tokens[term] == 1 for term in terms(word))
        and (within is None or terms(word) <= within)
    ]
    plain = [word for word in words if _plain(word)]
    fresh = [word for word in plain if not terms(word) & avoid]
    pool = fresh or plain or words
    if not pool:
        return None
    answer = max(pool, key=len)  # max keeps the first of equal lengths
    blanked = re.sub(rf"(?<![A-Za-z]){re.escape(answer)}(?![A-Za-z])", BLANK, sentence, count=1)
    return blanked, answer


def _cloze_distractors(answer: str, sentence: str, others: Sequence[str], limit: int = 3) -> list[str]:
    """Words from other passages that are not in the sentence: wrong answers that read like real ones."""
    taken = terms(sentence) | terms(answer)
    found: list[str] = []
    for text in others:
        for word in sorted(_CLOZE_WORD.findall(clean_text(text)), key=len, reverse=True):
            lowered = word.lower()
            if not _plain(word) or lowered in STOPWORDS or terms(word) & taken or lowered in found:
                continue
            found.append(word)
            break
        if len(found) == limit:
            break
    return found


def _numeric_quiz(spec: PresetSpec) -> tuple[str, str, Difficulty, list[dict[str, str]], str, str]:
    unit = HEADLINE_UNITS[spec.name]
    correct = with_unit(spec.headline_value(), unit)
    wrong = list(dict.fromkeys(with_unit(round(value, 2), unit) for value in spec.mistakes(spec.defaults)))
    options, correct_id = _choices(correct, [text for text in wrong if text != correct], spec.name)
    return spec.numeric_question(), spec.short_label, "applied", options, correct_id, spec.worked_example()


def _sentence_cloze(ranked: Sequence[Ranked], avoid: set[str]) -> tuple[Ranked, str, str, list[str]] | None:
    """The first relevant whole sentence that makes a fill-in-the-blank: its excerpt, the blanked sentence, the
    answer and the wrong answers (words from the other excerpts)."""
    for anchor in ranked:
        if not (anchor.passage.whole_sentence and anchor.passage.overlap):
            continue
        made = cloze(anchor.quote, avoid)
        if made is None:
            continue
        blanked, answer = made
        others = [item.chunk.text for item in ranked if item is not anchor] + [anchor.chunk.text]
        wrong = _cloze_distractors(answer, anchor.quote, others)
        if wrong:
            return anchor, blanked, answer, wrong
    return None


def _takeaway_cloze(request: WidgetRequest, avoid: set[str]) -> tuple[Ranked, str, str, list[str]] | None:
    """A fill-in-the-blank on the lesson step's key takeaway (``request.key_takeaway``), for excerpts with no whole
    sentence to blank (unpunctuated lecture transcripts): its excerpt (the one sharing the most takeaway terms that
    contains a word to blank, so the excerpt grounds the answer; else the one sharing the most), the blanked
    takeaway, the answer and the wrong answers (words from the excerpts)."""
    takeaway = " ".join((request.key_takeaway or "").split())
    ranked = rank_excerpts(request.excerpts, terms(takeaway))
    if not takeaway or not ranked:
        return None
    anchor, made = ranked[0], None
    for item in ranked:
        made = cloze(takeaway, avoid, within=terms(teaching_text(item.chunk)))
        if made is not None:
            anchor = item
            break
    made = made or cloze(takeaway, avoid)
    if made is None:
        return None
    blanked, answer = made
    others = [item.chunk.text for item in ranked if item is not anchor] + [anchor.chunk.text]
    wrong = _cloze_distractors(answer, takeaway, others)
    return (anchor, blanked, answer, wrong) if wrong else None


def _concept_quiz(request: WidgetRequest, preset: str | None) -> Component | None:
    """A numeric question computed from a calculator preset, else a fill-in-the-blank on the most relevant
    sentence of the excerpts (its distractors are words from the other excerpts), else, when the excerpts have
    no whole sentence to blank, one on the lesson step's key takeaway (``_takeaway_cloze``)."""
    ranked = rank_excerpts(request.excerpts, _query(request, preset))
    if not ranked:
        return None
    anchor = ranked[0]
    if preset in PRESETS:
        question, topic, difficulty, options, correct_id, explanation = _numeric_quiz(PRESETS[preset])
    else:
        avoid = terms(request.question)
        made = _sentence_cloze(ranked, avoid)
        if made is not None:
            anchor, blanked, answer, wrong = made
            question = f"Complete the sentence from the course material: “{blanked}”"
            explanation = f"The course material says: “{anchor.quote}”"
        else:
            made = _takeaway_cloze(request, avoid)
            if made is None:
                return None
            anchor, blanked, answer, wrong = made
            question = f"Complete the key idea of this step: “{blanked}”"
            explanation = f"The key idea: “{' '.join((request.key_takeaway or '').split())}”"
        options, correct_id = _choices(answer, wrong, anchor.quote)
        topic = clean_text(anchor.chunk.heading) or anchor.chunk.title or "Course concept"
        difficulty = "foundational"
    return {
        "component": "ConceptQuizCard",
        "question": question,
        "topicLabel": topic,
        "difficulty": difficulty,
        "options": options,
        "correctOptionId": correct_id,
        "explanation": explanation,
        "sourceChunkId": anchor.chunk.id,
        "sourceUrl": anchor.chunk.source_url,
    }


def _excerpt_panel(request: WidgetRequest, preset: str | None) -> Component | None:
    ranked = rank_excerpts(request.excerpts, _query(request, preset))
    picked = relevant(ranked)[:MAX_QUOTED_EXCERPTS] or ranked[:MAX_QUOTED_EXCERPTS]
    if not picked:
        return None
    shown = set().union(*(terms(item.chunk.text) for item in picked))
    words = [word for word in re.findall(r"[A-Za-z][A-Za-z-]{3,}", request.question) if terms(word) & shown]
    return {
        "component": "ExcerptComparisonPanel",
        "title": "What the course material says",
        "items": [_excerpt_item(item.chunk) for item in picked],
        "highlightTerms": list(dict.fromkeys(word.lower() for word in words))[:5],
    }


def _source_citation(request: WidgetRequest, preset: str | None) -> Component | None:
    best = _best_excerpt(request, preset)
    return None if best is None else _citation_card(best.number, best.chunk, used=True)


def _lecture_video(request: WidgetRequest, preset: str | None) -> Component | None:
    best = _best_excerpt(request, preset, kinds=("transcript",))
    return None if best is None else _lecture_card(best.number, best.chunk)


def _slide_viewer(request: WidgetRequest, preset: str | None) -> Component | None:
    ranked = rank_excerpts(request.excerpts, _query(request, preset))
    images = [item for item in ranked if shows_evidence("SlideDeckViewer", item.chunk)]
    return None if not images else _slide_deck(images[0].number, images[0].chunk, corpus_root=request.corpus_root)


# --- the beginner-first visuals (SPEC 8): a concept map, a distribution and compound growth -----------------------


def _source_id(request: WidgetRequest, preset: str | None) -> str | None:
    """The excerpt a single-source widget cites: the most relevant one, else the first; None without excerpts."""
    cited = _cited_ids(request, preset)
    if cited:
        return cited[0]
    return request.excerpts[0].id if request.excerpts else None


def _concept_breakdown_map(request: WidgetRequest, preset: str | None) -> Component | None:
    source = _source_id(request, preset)
    if source is None:
        return None
    comp = concept_map_component(
        source_chunk_id=source,
        step_id=request.step_id,
        text=_chart_text(request),
        step_title=request.step_title,
    )
    return tailor_adaptive_component_for_world(
        comp, world_context=request.world_context, step_id=request.step_id, diagnosis=request.diagnosis
    )


def _financial_statement_viewer(request: WidgetRequest, preset: str | None) -> Component | None:
    return financial_statement_viewer_component(
        step_id=request.step_id,
        world_context=request.world_context,
        cited_ids=_cited_ids(request, preset),
    )


def _classify_sort_activity(request: WidgetRequest, preset: str | None) -> Component | None:
    return classify_sort_component(
        step_id=request.step_id,
        world_context=request.world_context,
        cited_ids=_cited_ids(request, preset),
    )


def _predict_check_card(request: WidgetRequest, preset: str | None) -> Component | None:
    return predict_check_component(
        step_id=request.step_id,
        step_title=request.step_title,
        world_context=request.world_context,
        diagnosis=request.diagnosis,
        warmup_questions=request.warmup_questions,
        source_chunk_id=_source_id(request, preset),
    )


@dataclass(frozen=True)
class DistributionSetup:
    title: str
    subtitle: str
    preset: str
    mean: float
    std_dev: float
    skewness: float
    unit: str
    highlight: str


DISTRIBUTION_SETUPS: tuple[tuple[tuple[str, ...], DistributionSetup], ...] = (
    (
        ("fat tail", "crash", "black swan", "kurtosis", "extreme"),
        DistributionSetup(
            "Annual stock returns, with fat tails",
            "Crashes happen far more often than a bell curve predicts.",
            "fat_tails",
            8.0,
            18.0,
            -0.3,
            "%",
            "A market crash",
        ),
    ),
    (
        ("default", "distress", "bankrupt", "survival", "truncat"),
        DistributionSetup(
            "Returns on a risky bond",
            "Most years pay the coupon; a few end in default.",
            "skewed_left",
            6.0,
            12.0,
            -1.2,
            "%",
            "Default or distress",
        ),
    ),
    (
        ("skew", "lottery", "venture", "start-up", "startup", "option", "young", "ipo", "upside"),
        DistributionSetup(
            "Payoffs on young growth companies",
            "Most lose money; a few win very big.",
            "skewed_right",
            10.0,
            40.0,
            1.2,
            "%",
            "The rare big winner",
        ),
    ),
    (
        ("active fund", "benchmark", "mutual fund", "index fund", "indexing"),
        DistributionSetup(
            "Active funds against their benchmark",
            "Yearly return above or below the index.",
            "normal",
            -1.0,
            4.0,
            0.0,
            "%",
            "Beating the index",
        ),
    ),
    (
        (),
        DistributionSetup(
            "Annual stock returns",
            "A bell curve around the average year.",
            "normal",
            8.0,
            20.0,
            0.0,
            "%",
            "A losing year",
        ),
    ),
)


def _distribution_chart(request: WidgetRequest, preset: str | None) -> Component | None:
    source = _source_id(request, preset)
    if source is None:
        return None
    setup = _picks(DISTRIBUTION_SETUPS, _chart_text(request))
    return {
        "component": "DistributionChart",
        "title": setup.title,
        "subtitle": setup.subtitle,
        "preset": setup.preset,
        "mean": setup.mean,
        "stdDev": setup.std_dev,
        "skewness": setup.skewness,
        "unit": setup.unit,
        "highlightLabel": setup.highlight,
        "assumptionsNote": ILLUSTRATIVE,
        "sourceChunkId": source,
    }


@dataclass(frozen=True)
class GrowthSetup:
    title: str
    subtitle: str
    mode: str
    principal: float
    rate: float
    years: int
    compare_rate: float | None


GROWTH_SETUPS: tuple[tuple[tuple[str, ...], GrowthSetup], ...] = (
    (
        ("present value", "discount", "dollar today", "worth today", "tomorrow"),
        GrowthSetup(
            "What $1,000 in ten years is worth today",
            "Discounting at 8% a year.",
            "present_value",
            1000.0,
            8.0,
            10,
            None,
        ),
    ),
    (
        ("market timing", "inflation", "real", "fisher", "geometric", "arithmetic", "compare", "index"),
        GrowthSetup(
            "$100 at 8% against $100 at 5%",
            "Twenty years of compounding at two rates.",
            "compare_rates",
            100.0,
            8.0,
            20,
            5.0,
        ),
    ),
    (
        (),
        GrowthSetup(
            "$100 compounding at 8% a year", "Twenty years of growth on growth.", "future_value", 100.0, 8.0, 20, None
        ),
    ),
)


def _compound_growth(request: WidgetRequest, preset: str | None) -> Component | None:
    source = _source_id(request, preset)
    if source is None:
        return None
    setup = _picks(GROWTH_SETUPS, _chart_text(request))
    component: Component = {
        "component": "CompoundGrowthVisualizer",
        "title": setup.title,
        "subtitle": setup.subtitle,
        "mode": setup.mode,
        "principal": setup.principal,
        "annualRatePct": setup.rate,
        "years": setup.years,
        "currency": "$",
        "assumptionsNote": ILLUSTRATIVE,
        "sourceChunkId": source,
    }
    if setup.compare_rate is not None:
        component["compareRatePct"] = setup.compare_rate
    return component


WIDGET_BUILDERS: dict[str, WidgetBuilder] = {
    "SourceCitationCard": _source_citation,
    "SlideDeckViewer": _slide_viewer,
    "LectureVideoCard": _lecture_video,
    "ExcerptComparisonPanel": _excerpt_panel,
    "ValuationCalculator": _valuation_calculator,
    "SensitivityMatrix": _sensitivity_matrix,
    "FinancialComparisonTable": _comparison_table,
    "ConceptQuizCard": _concept_quiz,
    "FormulaBreakdownCard": _formula_card,
    "CorporateLifeCycleMap": _lifecycle_map,
    "CashFlowTimelineChart": _cash_flow_timeline,
    "CapitalStructureCurveChart": _capital_structure_curve,
    "FinancialStatementBridge": _statement_bridge,
    "ConceptBreakdownMap": _concept_breakdown_map,
    "DistributionChart": _distribution_chart,
    "CompoundGrowthVisualizer": _compound_growth,
    "FinancialStatementViewer": _financial_statement_viewer,
    "ClassifySortActivity": _classify_sort_activity,
    "PredictCheckCard": _predict_check_card,
}


def build_widget_surface(
    request: WidgetRequest, *, corpus_root: str | PathLike[str] | None = None
) -> tuple[list[dict[str, Any]], list[str]]:
    """The widgets-surface messages and the widget used (``plan_widget``). A widget that needs evidence the prompt
    lacks (a video, a slide image, any excerpt) gives way to the excerpt panel, then to a formula card; so does a
    quiz with nothing to blank. ``corpus_root``, when given, is the request's (``WidgetRequest.corpus_root``): the
    corpus root a slide viewer reads its deck of PNGs from."""
    if corpus_root is not None:
        request = replace(request, corpus_root=corpus_root)
    widget, preset, stand_in = plan_widget(request)
    # The step's experiment is written for its target widget: a stand-in cannot run it, so it is not shown.
    experiment = None if stand_in else request.guided_experiment
    component = WIDGET_BUILDERS[widget](replace(request, guided_experiment=experiment), preset)
    if component is None:
        experiment = None
        widget, component = "ExcerptComparisonPanel", _excerpt_panel(request, preset)
    if component is None:
        widget, component = "FormulaBreakdownCard", _formula_card(request, preset)
    assert component is not None  # the formula card needs no evidence
    components: list[Component] = [{**component, "id": "root"}]
    return _surface_messages(WIDGETS_SURFACE_ID, components), [widget]


def widget_function(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
    surface, names = build_widget_surface(parse_widget_prompt(info.instructions or ""))
    return respond(info, {"messages": surface, "widget_names": names})


# ---------------------------------------------------------------------------------------------------
# Assessment
# ---------------------------------------------------------------------------------------------------

MIN_POSTCLASS_OVERLAP = 2  # meaningful terms a post-class question must share with the step it tests


def _step_terms(step: Mapping[str, Any]) -> set[str]:
    return terms(" ".join(str(step.get(key, "")) for key in ("title", "learning_objective", "key_takeaway")))


def _closest_step(steps: Sequence[Mapping[str, Any]], text: str) -> tuple[Mapping[str, Any], int]:
    """The lesson step a text is most about, and how many meaningful (not GENERIC_TERMS) terms they share;
    the earlier step on a tie."""
    wanted = terms(text) - GENERIC_TERMS
    scored = [(len((_step_terms(step) - GENERIC_TERMS) & wanted), -index) for index, step in enumerate(steps)]
    overlap, index = max(scored)
    return steps[-index], overlap


def _step_source(step: Mapping[str, Any], excerpts: Sequence[RetrievedChunk]) -> str:
    """The excerpt that best teaches a step: the one sharing the most of its terms. A post-class test only
    when nothing else came back."""
    ranked = rank_excerpts(excerpts, _step_terms(step))
    teaching = [item for item in ranked if item.chunk.doc_type not in TEST_DOC_TYPES]
    best = teaching or ranked
    return best[0].chunk.id if best else ""


def _assessment_option_list(options: Sequence[Mapping[str, str]]) -> list[AssessmentOption]:
    return [AssessmentOption(id=item["id"], label=item["label"], text=item["text"]) for item in options]


def _lower_first(text: str) -> str:
    """ "Debt ratio, D/(D+E)" -> "debt ratio, D/(D+E)"; an acronym such as "WACC" stays as it is."""
    return text[:1].lower() + text[1:] if text[1:2].islower() else text


def _usable_postclass(items: Sequence[Any]) -> list[Mapping[str, Any]]:
    """Post-class items with a prompt, at least two options, and a known correct option."""
    usable: list[Mapping[str, Any]] = []
    for item in items:
        if not isinstance(item, dict) or not str(item.get("prompt", "")).strip():
            continue
        options = [option for option in item.get("options", []) if isinstance(option, dict)]
        if len(options) >= 2 and item.get("correct_option_id") in {option.get("id") for option in options}:
            usable.append(item)
    return usable


def _related_postclass(
    items: Sequence[Any], steps: Sequence[Mapping[str, Any]]
) -> list[tuple[Mapping[str, Any], Mapping[str, Any]]]:
    """The usable post-class items that share at least MIN_POSTCLASS_OVERLAP meaningful terms with a lesson
    step, each with the step it tests: the most related first, ties in their given order. A post-class test
    covers several topics, so an item about none of the lesson's steps is left out."""
    scored: list[tuple[int, int, Mapping[str, Any], Mapping[str, Any]]] = []
    for index, item in enumerate(_usable_postclass(items)):
        options = " ".join(
            str(option.get("text", "")) for option in item.get("options", []) if isinstance(option, dict)
        )
        step, overlap = _closest_step(steps, f"{item.get('prompt', '')} {options}")
        if overlap >= MIN_POSTCLASS_OVERLAP:
            scored.append((-overlap, index, item, step))
    return [(item, step) for _, _, item, step in sorted(scored, key=lambda entry: (entry[0], entry[1]))]


def _gives_away(text: str, answer: str) -> bool:
    """Whether ``text`` states ``answer``: every content term of the answer is in it."""
    answer_terms = terms(answer)
    return bool(answer_terms) and answer_terms <= terms(text)


def _step_hint(lead: str, step: Mapping[str, Any], answer: str) -> str:
    """A hint that sends the learner back to a step: ``lead`` ("Revisit step 2, “Title”"), then the step's learning
    objective, unless the objective states ``answer`` (a blanked word, or the very option to pick): a hint points to
    the idea, never to the answer. The test response carries the hint (LessonAssessmentCard shows it)."""
    objective = " ".join(str(step.get("learning_objective", "")).split())
    return f"{lead}: {objective}" if objective and not _gives_away(objective, answer) else f"{lead}."


def _postclass_question(item: Mapping[str, Any], step: Mapping[str, Any]) -> AssessmentQuestion:
    options = [option for option in item.get("options", []) if isinstance(option, dict)]
    correct = next((option for option in options if option.get("id") == item["correct_option_id"]), {})
    solution = " ".join(str(item.get("solution_text", "")).split())
    session, number = item.get("session", ""), item.get("number", "")
    explanation = (
        solution[:600]
        if solution
        else f"The post-class solution for session {session}, question {number}, is option {item['correct_option_id']}."
    )
    return AssessmentQuestion(
        id="",
        kind="mcq",
        prompt=" ".join(str(item["prompt"]).split()),
        topic_label=str(step.get("title", "Post-class question")),
        difficulty="exam",
        options=[
            AssessmentOption(id=str(option["id"]), label=str(option["id"]).upper(), text=str(option.get("text", "")))
            for option in options
        ],
        correct_option_id=str(item["correct_option_id"]),
        hint=_step_hint(
            f"Think back to step {step.get('order')}, “{step.get('title')}”", step, str(correct.get("text", ""))
        ),
        explanation=explanation,
        remediation_step_id=str(step.get("id", "")),
        source_chunk_id=str(item.get("source_chunk_id", "")),
    )


def _numeric_question(step: Mapping[str, Any], spec: PresetSpec, source: str) -> AssessmentQuestion:
    """A numeric question at inputs the step's calculator does not start from (``question_inputs``), so the
    widget never shows the answer before the learner works it out."""
    inputs = spec.question_inputs(str(step.get("id", spec.name)))
    return AssessmentQuestion(
        id="",
        kind="numeric",
        prompt=spec.numeric_question(inputs),
        topic_label=str(step.get("title", spec.short_label)),
        difficulty="applied",
        expected_numeric=spec.headline_value(inputs),
        tolerance_pct=NUMERIC_TOLERANCE_PCT,
        expected_unit=HEADLINE_UNITS[spec.name],
        hint=spec.hint,
        explanation=spec.worked_example(inputs),
        remediation_step_id=str(step.get("id", "")),
        source_chunk_id=source,
    )


def _direction_question(step: Mapping[str, Any], spec: PresetSpec, source: str) -> AssessmentQuestion | None:
    """A case question on what moving one input does to the preset's headline output, computed exactly. Each
    distractor is wrong by the same formulas: it moves the output the other way, not at all, or twice as far."""
    key, steps_of_grid = spec.grid[0], spec.grid[1]
    moved = spec.input(key)
    new_value = next((value for value in steps_of_grid if value > moved.value), steps_of_grid[0])
    before, after = spec.headline_value(), spec.headline_value({key: new_value})
    delta = round(after - before, 2)
    if delta == 0:
        return None
    unit = HEADLINE_UNITS[spec.name]
    label = _lower_first(spec.output(spec.headline).label)
    goes, opposite = ("rises", "falls") if delta > 0 else ("falls", "rises")
    start = with_unit(before, unit)
    correct = f"It {goes} from {start} to {with_unit(after, unit)}."
    wrong = [
        f"It {opposite} from {start} to {with_unit(round(before - delta, 2), unit)}.",
        f"It stays at {start}.",
        f"It {goes} from {start} to {with_unit(round(before + 2 * delta, 2), unit)}.",
    ]
    options, correct_id = _choices(correct, wrong, f"{step.get('id')}direction")
    setting = ", ".join(f"{_lower_first(item.label)} {with_unit(item.value, item.unit)}" for item in spec.inputs)
    verb = "raises" if new_value > moved.value else "lowers"
    old_input, new_input = with_unit(moved.value, moved.unit), with_unit(new_value, moved.unit)
    return AssessmentQuestion(
        id="",
        kind="case_mcq",
        prompt=(
            f"Case: an analyst models the {_lower_first(spec.title)} with {setting}. She {verb} the "
            f"{_lower_first(moved.label)} from {old_input} to {new_input} and holds everything else fixed. "
            f"What happens to the {label}?"
        ),
        topic_label=str(step.get("title", spec.short_label)),
        difficulty="applied",
        options=_assessment_option_list(options),
        correct_option_id=correct_id,
        hint=f"Recompute the {label} with the new {_lower_first(moved.label)}, or make the change in the calculator.",
        explanation=(
            f"{spec.worked_example({key: new_value})} With the {_lower_first(moved.label)} at {old_input} the "
            f"{label} is {start}; at {new_input} it is {with_unit(after, unit)} ({signed_delta(delta, unit)})."
        ),
        remediation_step_id=str(step.get("id", "")),
        source_chunk_id=source,
    )


def _key_idea_question(
    step: Mapping[str, Any], steps: Sequence[Mapping[str, Any]], excerpts: Sequence[RetrievedChunk], source: str
) -> AssessmentQuestion | None:
    """A fill-in-the-blank on the step's key takeaway. The blank is a word the step's title does not give away;
    the wrong answers are words of the other steps and the excerpts, so only the step's own word completes the
    sentence as the course states it."""
    takeaway = str(step.get("key_takeaway", "")).strip()
    title = str(step.get("title", ""))
    made = cloze(takeaway, terms(title)) if takeaway else None
    if made is None:
        return None
    blanked, answer = made
    others = [str(other.get(field, "")) for field in ("key_takeaway", "learning_objective") for other in steps]
    wrong = _cloze_distractors(answer, takeaway, [*others, *(chunk.text for chunk in excerpts)])
    if not wrong:
        return None
    options, correct_id = _choices(answer, wrong, f"{step.get('id')}key")
    return AssessmentQuestion(
        id="",
        kind="mcq",
        prompt=f"Complete the key idea of “{title}”: “{blanked}”",
        topic_label=title,
        difficulty="foundational",
        options=_assessment_option_list(options),
        correct_option_id=correct_id,
        hint=_step_hint(f"Revisit step {step.get('order')}, “{title}”", step, answer),
        explanation=f"The key takeaway of step {step.get('order')}, “{title}”: {takeaway}",
        remediation_step_id=str(step.get("id", "")),
        source_chunk_id=source,
    )


def _matching_question(
    step: Mapping[str, Any],
    steps: Sequence[Mapping[str, Any]],
    *,
    field: str,
    kind: QuestionKind,
    difficulty: Difficulty,
    prompt: str,
    source: str,
) -> AssessmentQuestion | None:
    """A question whose answer is this step's ``field`` and whose distractors are the other steps'."""
    correct = str(step.get(field, "")).strip()
    wrong = list(dict.fromkeys(str(other.get(field, "")).strip() for other in steps if other is not step))
    wrong = [text for text in wrong if text and text != correct]
    if not correct or not wrong:
        return None
    options, correct_id = _choices(correct, wrong[:3], f"{step.get('id')}{field}")
    return AssessmentQuestion(
        id="",
        kind=kind,
        prompt=prompt,
        topic_label=str(step.get("title", "")),
        difficulty=difficulty,
        options=_assessment_option_list(options),
        correct_option_id=correct_id,
        hint=_step_hint(
            f"Each option comes from one step of this lesson. Revisit step {step.get('order')}, “{step.get('title')}”",
            step,
            correct,
        ),
        explanation=f"{correct} This is the point of step {step.get('order')}, “{step.get('title')}”.",
        remediation_step_id=str(step.get("id", "")),
        source_chunk_id=source,
    )


def build_assessment(
    lesson: Mapping[str, Any], items: Sequence[Any], excerpts: Sequence[RetrievedChunk]
) -> GeneratedAssessment:
    """4-5 questions. First one question per step: for a calculator step, a numeric one computed from its
    preset at inputs the calculator does not show; else a fill-in-the-blank on the step's key takeaway (or,
    when that cannot be made, on its objective). Room is left for at least one real post-class question when
    the course has one about a step; then up to POSTCLASS_QUOTA post-class questions, the most related first;
    then case questions on what moving a calculator input does, then objective questions, to fill the count."""
    steps = [step for step in lesson.get("steps", []) if isinstance(step, dict)]
    blueprint = lesson.get("assessment", {}) if isinstance(lesson.get("assessment"), dict) else {}
    requested = int(blueprint.get("question_count", MIN_ASSESSMENT_QUESTIONS))
    count = min(max(requested, MIN_ASSESSMENT_QUESTIONS), MAX_ASSESSMENT_QUESTIONS)
    teaching = [chunk for chunk in excerpts if chunk.doc_type not in TEST_DOC_TYPES]
    fallback_source = (teaching or list(excerpts))[0].id if excerpts else ""

    primary: list[AssessmentQuestion] = []
    cases: list[AssessmentQuestion] = []
    objectives: list[AssessmentQuestion] = []
    for step in steps:
        source = _step_source(step, excerpts) or fallback_source
        preset = step.get("calculator_preset")
        spec = PRESETS.get(preset) if isinstance(preset, str) else None
        objective = _matching_question(
            step,
            steps,
            field="learning_objective",
            kind="mcq",
            difficulty="foundational",
            prompt=f"What should you be able to do after the concept “{step.get('title')}”?",
            source=source,
        )
        if spec is not None:
            primary.append(_numeric_question(step, spec, source))
            case = _direction_question(step, spec, source)
            cases += [case] if case is not None else []
            objectives += [objective] if objective is not None else []
            continue
        key_idea = _key_idea_question(step, steps, teaching, source)
        first = key_idea or objective
        if first is not None:
            primary.append(first)
        if key_idea is not None and objective is not None:
            objectives.append(objective)

    related = _related_postclass(items, steps) if steps else []
    postclass = [_postclass_question(item, step) for item, step in related[:POSTCLASS_QUOTA]]
    chosen = primary[: count - (1 if postclass else 0)]
    chosen += postclass[: count - len(chosen)]
    chosen += [*cases, *objectives][: count - len(chosen)]
    questions = [question.model_copy(update={"id": f"q{index}"}) for index, question in enumerate(chosen, start=1)]
    return GeneratedAssessment(
        lesson_id=str(lesson.get("id", "")),
        title=str(blueprint.get("title", "") or f"{lesson.get('title', 'Lesson')} mastery test"),
        pass_threshold=float(blueprint.get("pass_threshold", 0.75)),
        questions=questions[:MAX_ASSESSMENT_QUESTIONS],
    )


def assessment_function(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
    instructions = info.instructions or ""
    lesson = json_block(instructions, LESSON_TAG)
    items = json_block(instructions, POSTCLASS_TAG)
    assessment = build_assessment(
        lesson if isinstance(lesson, dict) else {},
        items if isinstance(items, list) else [],
        parse_excerpts(instructions),
    )
    return respond(info, assessment.model_dump(mode="json", exclude={"assessment_id"}))


# ---------------------------------------------------------------------------------------------------
# Grounding judge
# ---------------------------------------------------------------------------------------------------


def judge_verdict(answer: str, excerpts: Sequence[RetrievedChunk]) -> GroundingVerdict:
    if answer.strip() == REFUSAL:
        return GroundingVerdict(grounded=True, reason="A refusal makes no factual claim, so it is grounded.")
    claimed = terms(answer)
    if not claimed:
        return GroundingVerdict(grounded=False, reason="The answer has no content to check against the excerpts.")
    if not excerpts:
        return GroundingVerdict(grounded=False, reason="No excerpts were given, so no claim can be supported.")
    supported = set().union(*(terms(chunk.text) for chunk in excerpts))
    matched = len(claimed & supported)
    share = matched / len(claimed)
    return GroundingVerdict(
        grounded=share >= JUDGE_MIN_TERM_OVERLAP,
        reason=(
            f"{matched} of {len(claimed)} content terms of the answer appear in the excerpts ({share:.0%}; "
            f"grounded needs {JUDGE_MIN_TERM_OVERLAP:.0%})."
        ),
    )


def judge_function(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
    instructions = info.instructions or ""
    verdict = judge_verdict(block(instructions, ANSWER_TAG) or "", parse_excerpts(instructions))
    return respond(info, verdict.model_dump(mode="json"))


# ---------------------------------------------------------------------------------------------------
# Registry
# ---------------------------------------------------------------------------------------------------

ROLE_FUNCTIONS: dict[str, RoleFunction] = {
    "tutor": tutor_function,
    "widget": widget_function,
    "assessment": assessment_function,
    "judge": judge_function,
}


class OfflineModelRegistry:
    """One deterministic FunctionModel per agent role, which can also stream (``streamed``). The models hold no
    state, so one registry serves every thread."""

    def __init__(self) -> None:
        self._models: dict[str, FunctionModel] = {
            role: FunctionModel(
                function, stream_function=streamed(function), model_name=f"{OFFLINE_MODEL_PREFIX}-{role}"
            )
            for role, function in ROLE_FUNCTIONS.items()
        }

    def model(self, role: ModelRole) -> FunctionModel:
        return self._models[role]


@functools.cache
def default_registry() -> OfflineModelRegistry:
    return OfflineModelRegistry()


def offline_model(role: ModelRole) -> FunctionModel:
    """The offline FunctionModel for ``role``."""
    return default_registry().model(role)


__all__ = [
    "EVIDENCE_KINDS",
    "EVIDENCE_SEARCH_KINDS",
    "EXPLORE_HINT",
    "JUDGE_MIN_TERM_OVERLAP",
    "MASTERY_HINT",
    "NEXT_STEP_HINT_TEMPLATE",
    "PRESETS",
    "TUTOR_MIN_COVERAGE",
    "VISUAL_HINT",
    "WIDGET_BUILDERS",
    "WIDGET_FALLBACKS",
    "OfflineModelRegistry",
    "WidgetRequest",
    "adaptive_attempt",
    "adaptive_directive",
    "build_assessment",
    "build_widget_surface",
    "default_registry",
    "evidence_available",
    "history_from_messages",
    "judge_verdict",
    "offline_model",
    "parse_excerpts",
    "plan_widget",
    "resolve_widget",
    "shows_evidence",
    "streamed",
    "tutor_turn",
    "welcome_lines",
]
