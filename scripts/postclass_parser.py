"""The real post-class question bank (SPEC 4.2): a deterministic parser over the committed post-class documents.

Source
  The rows of ``prepared/chunks.jsonl`` whose doc_type is one of ASSESSMENT_DOC_TYPES ("test", "soln",
  "postclass"). A row's file is its id before "#"; a file's chunks are read in chunk order (the number after "#").
  Its module is resolved to the canonical MODULE_MAP slug. A row is skipped, never fatal, when the line is not a
  JSON object, its id or text is not a string, its module is unknown, or its file name is not a session file.

Session key (ARCHITECTURE §7b)
  From the file name, SESSION_FILE: session2Atest.md -> "2A", session1soln.md -> "1", session10.md -> "10",
  session19A.md -> "19A". The raw ``session`` values ("1t", "2s", "10s") are not used. Test and solution files
  pair by (course slug, key). Lookups compare keys case-insensitively.

Text normalization (per chunk)
  Picture-text blocks and HTML comments are dropped; soft hyphens go and the PDF hyphen pair "-\\u00ad\\u2010"
  becomes "-". Paragraphs are separated by blank lines. Inside a paragraph every line break and whitespace run
  becomes one space (several documents have one word per line), except that a table row ("|...") keeps its own
  line and a line that starts a list item at its first column ("- ...", "2. ...", "b. ...") starts a paragraph.
  Consecutive chunks of a file overlap by whole paragraphs: the longest run of paragraphs that ends one chunk and
  starts the next is kept once, at the chunk where it first appears.

Sections
  A file is questions up to its first heading that names solutions or answers ("# **Session 10: Post class test
  solutions**", "(Solutions)", "_Solution_", "# **Session 22: Post class answers**"), then solutions: the
  corporate-finance-online tests and the valuation-online post-class documents carry their own answers, and a soln
  file may restate its questions before that heading. Without such a heading a soln file is all solutions and any
  other file all questions. A group's test file is read before its soln file, and the first version of a numbered
  question or answer wins.

Questions and options
  A question starts at a paragraph "N." (optionally bulleted, bold, underlined or a heading, or the first cell of a
  table row: "# <u>5. ...</u>", "|3. ...|") whose number follows the previous question's (a gap of up to
  MAX_NUMBER_GAP is allowed, so a missing number does not swallow the rest; a smaller number is ordinary text, such
  as a numbered list inside an answer, or a table's data row). A next number glued onto a block's first
  paragraph is split off: in questions after a sentence end ("... for Navistar. 4. Compute ..."), in solutions
  before an answer letter ("... = $20.14 million 5. **b or c.** ..."). Options are lettered a.-h. (a solution's
  restated question may letter on past h, RESTATED_OPTION_LETTERS): a paragraph that starts with a letter ("- a.
  ...", "c. 1.21", "- **b. False**", "# **d. ...**"), or a marker glued onto the line before: "... decision making
  c. To make ..." or "... the fund? a. 9.52%". The first option may be glued onto a stem that does not end a
  sentence ("... for a company is a. The government bond rate ...") only when the next paragraph starts option b.
  Only the NEXT letter is looked for inside a line, and a marker must stand alone (whitespace before it, whitespace
  or "**" after it), so "e.g.", "i.e." and "U.S." never split. An unlettered paragraph after the options continues
  the last option when it starts in lower case ("- businesses"), the option breaks off ("- a. $" then "236.7 b. $
  946.8 c. ..."), or the next option follows it ("- b. ... went up by less than", "- 20% during the year", "- c.
  ..."); any other is a follow-up line of the question ("Explain.", "Bonus: ..."), and so is an instruction glued
  onto the last option's line ("- b. No Explain.", "- c. ... will go down Can you provide proof?"). A follow-up
  line is part of the prompt of an item without an answer, and left out of a multiple-choice item's. A "-" that
  opens an option's text before an amount is its sign ("- a. - $10"), not a bullet. Sub-questions: when at least
  half of a question's lettered parts are questions themselves ("a. What ...? b. How ...?"), they are folded into
  the prompt and the item has no options and no answer.

Answers (never invented: ``correct_option_id`` is set only when the solution states exactly one option)
  - Letter style: "N. x. ...", "N. **x. ...**", "**N. x. ...**". Not an answer: two letters ("c. & d.",
    "a. 11.75% or d. 10.5%"), "a, b and e are ...", or lettered sub-answers ("3. a. ... b. ...").
  - Text style: no letter, but the opening sentence is one option's whole text ("6. False. While ...").
  - Restated style (investment-philosophies solutions): the question and its options again, the correct option in
    bold, then "_Explanation: ..._". A restated question answers the test question whose prompt it restates
    (PROMPT_MATCH), normally the one of its number. When the two prompts are the same words, the answer is the
    test option with the bold option's words (or, failing that, about the same words: OPTION_MATCH, one option
    only). When the prompts are worded differently (one word can flip a question: "would you most agree with?"
    restated as "would you not agree with?"), the test's options hold no such option, or no test question has its
    prompt, the item is the solution's own version of the question (its prompt, options and bold answer), which
    then replaces the test question of its number.
  - Cross-checks for the letter style, from the source's typos: the text after the letter must not restate a
    DIFFERENT option, either by its words ("2. d. None of the above." where "None of the above" is option e) or
    more closely, in order, than the letter's own option ("b. About 1.08% better than expected" where that is
    option a and b is "About -1.80% worse than expected"); and a number it opens with must be the letter's
    option's number up to rounding ("a. 12.2%" where option a is "8.2%"). On a conflict, or a letter that is not
    one of the question's options, the answer is left unset.
  - A stated answer whose option another option repeats word for word is left unset, in every style: grading
    compares option ids, so the twin would be marked wrong (valuation-online 8 and corporate-finance-online 31 list
    "3.33%" as both a and c and key a).
  ``solution_text`` is the solution's prose (a restated question's explanation, without its label);
  ``solution_chunk_id`` the chunk holding the answer (the bold option of a restated question). Item ids are
  f"{slug}:{key}:{number}".

Cache
  ``load_postclass_items`` parses once per resolved corpus root (``functools.lru_cache``); ``clear_postclass_cache``
  drops it. The committed corpus yields 680 items (626 with options, 559 of them with a stated answer).
"""

from __future__ import annotations

import functools
import json
import re
from collections.abc import Iterable, Iterator, Sequence
from dataclasses import dataclass, field
from difflib import SequenceMatcher
from os import PathLike
from pathlib import Path
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, ValidationError

REPO_ROOT = Path(__file__).resolve().parent.parent
ASSESSMENT_DOC_TYPES: frozenset[str] = frozenset({"test", "soln", "postclass"})

MODULE_MAP: dict[str, tuple[str, ...]] = {
    "accounting": ("01-Accounting-101", "02_accounting"),
    "statistics": ("02-Statistics-101", "03_statistics"),
    "foundations-of-finance": ("03-Foundations-of-Finance", "01_foundations_of_finance"),
    "corporate-finance-online": ("04-Corporate-Finance-Online", "05_corporate_finance_online"),
    "valuation-online": ("05-Valuation-Online", "06_valuation_online"),
    "investment-philosophies": (
        "06-Investment-Philosophies",
        "07_investment_philosophies_2025",
        "08_investment_philosophies_older",
    ),
    "corporate-life-cycle": ("07-Corporate-Life-Cycle", "04_corporate_life_cycle"),
}
_CANONICAL_BY_RAW = {raw: name for name, raws in MODULE_MAP.items() for raw in raws}


def resolve_module(name: str) -> str:
    if name in MODULE_MAP:
        return name
    if name in _CANONICAL_BY_RAW:
        return _CANONICAL_BY_RAW[name]
    raise ValueError(f"unknown module {name!r}")


class PostClassOption(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    id: str = Field(min_length=1)
    text: str = Field(min_length=1)


class PostClassQuestionItem(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    id: str = Field(min_length=1)
    course_slug: str = Field(min_length=1)
    session: str = Field(min_length=1)
    number: int = Field(ge=1)
    prompt: str = Field(min_length=1)
    options: tuple[PostClassOption, ...] = ()
    correct_option_id: str | None = None
    solution_text: str = ""
    source_chunk_id: str = Field(min_length=1)
    solution_chunk_id: str | None = None


# The post-class bank of each of the seven unified courses (v2 SPEC 4.1): the MODULE_MAP slugs whose post-class
# documents it draws on. Of the corporate finance and valuation offerings, only the online courses publish post-class
# tests, so a unified course's items are exactly its online course's.
COURSE_POSTCLASS_MODULES: dict[str, tuple[str, ...]] = {
    "accounting": ("accounting",),
    "statistics": ("statistics",),
    "foundations-of-finance": ("foundations-of-finance",),
    "corporate-finance": ("corporate-finance-online",),
    "valuation": ("valuation-online",),
    "investment-philosophies": ("investment-philosophies",),
    "corporate-life-cycle": ("corporate-life-cycle",),
}

CHUNKS_FILE = Path("prepared") / "chunks.jsonl"
SESSION_FILE = re.compile(r"^session(?P<key>[0-9]+[A-Za-z]?)(?:test|soln)?\.md$", re.IGNORECASE)
SOLUTION_DOC_TYPE = "soln"
OPTION_LETTERS = "abcdefgh"
# A solution that restates its questions may letter their options on across questions (investment-philosophies
# 2N: question 4 is f-j, question 5 k-o); the bold option is then found in the test's options by its text.
RESTATED_OPTION_LETTERS = "abcdefghijklmnopqrstuvwxyz"
MAX_NUMBER_GAP = 3  # a question number may skip at most two numbers ("4." then "6.")
PROMPT_MATCH = 0.8  # token similarity at which a restated question is the test question
OPTION_MATCH = 0.8  # word similarity at which a restated (bold) option is a test option
RESTATED_OPTION = 0.8  # share of an option's words that make solution text a restatement of that option
WEAK_RESTATEMENT = 0.5  # below this the answer letter's own option is not what the solution restates

# --- text normalization ----------------------------------------------------------------------------------------

_PICTURE_TEXT = re.compile(
    r"<!--\s*Start of picture text\s*-->.*?<!--\s*End of picture text\s*-->", re.DOTALL | re.IGNORECASE
)
_HTML_COMMENT = re.compile(r"<!--.*?-->", re.DOTALL)
_SOFT_HYPHEN = "\u00ad"
_PDF_HYPHEN = re.compile(f"-?{_SOFT_HYPHEN}*\u2010")  # "-", soft hyphens, then U+2010 HYPHEN: one "-"
_PARAGRAPH_BREAK = re.compile(r"\n[ \t]*\n")
_LIST_ITEM = re.compile(r"(?:[-*•]|\d{1,2}\.|[a-h]\.)\s+\S")  # at column 0: "- a. ...", "2. ...", "b. ..."

# --- structure -------------------------------------------------------------------------------------------------

# "1. ...", "- 5. ...", "**4. d. ...**", "# **5.**", "# <u>5. ...</u>", "|3. ...|" (a table's first cell): the
# number, and whether bold opens before it.
_QUESTION_START = re.compile(
    r"^(?:\|\s*)?(?:[-*]\s+)?(?:#+\s*)?(?:<[a-z]+>\s*)*(?P<bold>\*\*)?\s*(?:<[a-z]+>\s*)*"
    r"(?P<number>\d{1,2})\.(?:\*\*)?(?=\s|$)"
)
# "- a. ...", "c. 1.21", "- **b. False**", "# **d. ...**": the letter, and whether bold opens before it.
_OPTION_START = re.compile(r"^(?:[-•]\s*|\*\s+|#+\s*)*(?P<bold>\*\*)?\s*(?P<letter>[a-z])\.(?=\s|\*\*|$)")
_UNPUNCTUATED_FIRST_OPTION = re.compile(r"(?<=\s)(?P<bold>\*\*)?a\.(?=\s+\S)")  # "... is a. The government ..."
# The question's follow-up glued onto its last option's line: "- b. No Explain.", "... go down Can you provide proof?"
_GLUED_FOLLOW_UP = re.compile(
    r"(?<=\S)\s+(?P<follow_up>(?:Explain(?: why| the difference)?|Can you provide proof)[.?]?)\s*$"
)
_LEADING_SIGN = re.compile(r"^([+-])\s+(?=[$€£¥]?\s*\d)")  # "- $10", "+ $10" as an option's text: a signed amount
_DOUBLED_CURRENCY = re.compile(r"([$€£¥])\s+(?=[$€£¥])")  # "$ $25": the currency sign printed twice
_SOURCE_TYPOS = {"Whey the company": "When the company"}  # misprints of the source PDFs, in option text
_DANGLING_END = re.compile(r"\s*[,;]\s*$")  # a stem the source broke off: "... will use for Vortex,"
_QUESTION_WORD = re.compile(r"^(?:what|which|how|why|when|where|who|whom|whose)\b", re.IGNORECASE)
_ANSWER_LETTER = re.compile(r"^(?P<bold>\*\*)?\s*(?P<letter>[a-h])\.(?=\s|\*\*|$)")
_SECOND_LETTER = re.compile(r"(?:&|\band\b|\bor\b|,)\s*(?:\*\*)?\s*[a-h]\.(?=\s|\*\*|$)")
_SOLUTION_WORD = re.compile(r"\b(?:solutions?|answers?)\b", re.IGNORECASE)
_EXPLANATION = re.compile(r"(?<![a-z])explanations?\s*:\s*", re.IGNORECASE)  # also "_Explanation:"
_TF_EXPLANATION = re.compile(r"^(?:true|false)\s*:\s*", re.IGNORECASE)  # "_False: There have been..."
_SENTENCE_END = re.compile(r"(?<=[.!?:])\s+(?=[A-Z0-9(&$])")
_MAX_HEADING_LENGTH = 100

# --- plain text ------------------------------------------------------------------------------------------------

_SUPERSCRIPT = re.compile(r"<sup>(.*?)</sup>", re.IGNORECASE | re.DOTALL)
_TAG = re.compile(r"</?[a-zA-Z][^>]*>")
_EMPHASIS_UNDERSCORE = re.compile(r"(?<!\w)_+(?=\S)|(?<=\S)_+(?!\w)")
_LEADING_MARKUP = re.compile(r"^(?:[-*•]\s+|#+\s*)+")
_SPACE_BEFORE_PUNCTUATION = re.compile(r"\s+([.,;:!?])")
_WORD = re.compile(r"\d+(?:[.,]\d+)*|[a-z0-9]+")  # "12.2" is one word, not "12" and "2"
_LEADING_NUMBER = re.compile(r"^(?:[$€£¥]\s*)?(?P<number>-?\d[\d,]*(?:\.\d+)?)")
_STOPWORDS = frozenset(
    "a an and are as at be been by for from has have if in into is it its of on or than that the their then this "
    "to was were which will with would".split()
)


@dataclass(frozen=True)
class _Para:
    """One normalized paragraph and the chunk it first appears in."""

    text: str
    chunk_id: str


@dataclass
class _Option:
    letter: str
    text: str
    bold: bool
    chunk_id: str


@dataclass
class _Block:
    """One numbered question or solution: its first paragraph's text after the number, and the rest."""

    number: int
    header: str
    bold: bool  # bold opened before the number ("**4. d. ...**")
    chunk_id: str
    paras: list[_Para] = field(default_factory=list)


@dataclass
class _Question:
    number: int
    prompt_lines: list[str]
    options: list[_Option]
    trailing: list[_Para]
    chunk_id: str


@dataclass
class _Answer:
    """What a solution says about question ``number``: a letter (or none), its prose, and where it is."""

    number: int
    letter: str | None
    lead: str  # the words after the letter (the cross-check), the bold option's text, or an open answer's opening
    text: str
    chunk_id: str
    restated: _Question | None = None  # the question as the solution restates it (investment-philosophies)
    open: bool = False  # no letter: the answer may still be an option's whole text ("6. False. While ...")


@dataclass
class _File:
    source: str
    slug: str
    key: str
    doc_type: str
    chunks: list[tuple[int, str, str]] = field(default_factory=list)  # (chunk number, chunk id, text)


# ---------------------------------------------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------------------------------------------


def load_postclass_items(corpus_root: str | PathLike[str] = REPO_ROOT) -> tuple[PostClassQuestionItem, ...]:
    """Every post-class item under ``corpus_root``, in MODULE_MAP order, then session, then question number.

    Parsed once per resolved root and cached. A missing chunk file yields no items.
    """
    return _load_cached(Path(corpus_root).resolve())


def clear_postclass_cache() -> None:
    """Forget every parsed corpus, so the next load re-reads the chunk file."""
    _load_cached.cache_clear()


def items_for_course(
    slug: str, sessions: Iterable[str] | None = None, corpus_root: str | PathLike[str] = REPO_ROOT
) -> tuple[PostClassQuestionItem, ...]:
    """The items of one course (a unified course slug, a canonical slug or a raw module name), optionally of some
    sessions only. A unified slug (COURSE_POSTCLASS_MODULES) has the items of its post-class modules.

    With ``sessions``, items follow the order of the given keys (case-insensitive; repeats and unknown keys add
    nothing), each session's items by question number. Raises ValueError for an unknown module.
    """
    modules = _postclass_modules(slug)
    items = [item for item in load_postclass_items(corpus_root) if item.course_slug in modules]
    if sessions is None:
        return tuple(items)
    wanted = list(dict.fromkeys(key.strip().upper() for key in sessions))
    rank = {key: index for index, key in enumerate(wanted)}
    chosen = [item for item in items if item.session.upper() in rank]
    return tuple(sorted(chosen, key=lambda item: (rank[item.session.upper()], item.number)))


def _postclass_modules(slug: str) -> tuple[str, ...]:
    """The canonical slugs whose items a course has: a unified course's post-class modules, else the one module the
    slug resolves to. Raises ValueError for an unknown slug."""
    if slug not in MODULE_MAP and slug in COURSE_POSTCLASS_MODULES:
        return COURSE_POSTCLASS_MODULES[slug]
    return (resolve_module(slug),)


def sessions_for_course(slug: str, corpus_root: str | PathLike[str] = REPO_ROOT) -> tuple[str, ...]:
    """The session keys that have at least one item for this course, in session order."""
    return tuple(dict.fromkeys(item.session for item in items_for_course(slug, corpus_root=corpus_root)))


def has_postclass(slug: str, corpus_root: str | PathLike[str] = REPO_ROOT) -> bool:
    """Whether the course has any post-class item (corporate-life-cycle and the transcript-only courses do not)."""
    return bool(items_for_course(slug, corpus_root=corpus_root))


def session_key(file_name: str) -> str | None:
    """The canonical session key of a post-class file name, or None when it is not a session file."""
    match = SESSION_FILE.match(file_name)
    return match.group("key") if match else None


# ---------------------------------------------------------------------------------------------------------------
# Loading
# ---------------------------------------------------------------------------------------------------------------


@functools.lru_cache(maxsize=4)
def _load_cached(corpus_root: Path) -> tuple[PostClassQuestionItem, ...]:
    files = _post_class_files(_read_rows(corpus_root / CHUNKS_FILE))
    groups: dict[tuple[str, str], list[_File]] = {}
    for post_class_file in files:
        groups.setdefault((post_class_file.slug, post_class_file.key.upper()), []).append(post_class_file)
    items: list[PostClassQuestionItem] = []
    for group in groups.values():
        items.extend(_group_items(group))
    slug_order = {slug: index for index, slug in enumerate(MODULE_MAP)}
    return tuple(sorted(items, key=lambda item: (slug_order[item.course_slug], _key_order(item.session), item.number)))


def _read_rows(path: Path) -> Iterator[dict[str, Any]]:
    """Each JSON object in the file, one line at a time. A missing file or an unparsable line yields nothing."""
    if not path.is_file():
        return
    with path.open(encoding="utf-8", errors="replace") as handle:
        for line in handle:
            if not line.strip():
                continue
            try:
                row = json.loads(line)
            except ValueError:
                continue
            if isinstance(row, dict):
                yield row


def _post_class_files(rows: Iterable[dict[str, Any]]) -> list[_File]:
    """The post-class session files among ``rows``, in first-seen order, each with its chunks in chunk order."""
    files: dict[str, _File] = {}
    for position, row in enumerate(rows):
        chunk_id, text, module, doc_type = row.get("id"), row.get("text"), row.get("module"), row.get("doc_type")
        if doc_type not in ASSESSMENT_DOC_TYPES or not isinstance(chunk_id, str) or not isinstance(text, str):
            continue
        if not isinstance(module, str) or not chunk_id.strip():
            continue
        try:
            slug = resolve_module(module)
        except ValueError:
            continue
        source, _, suffix = chunk_id.partition("#")
        key = session_key(source.rsplit("/", 1)[-1])
        if key is None:
            continue
        found = files.get(source)
        if found is None:
            found = files[source] = _File(source=source, slug=slug, key=key, doc_type=str(doc_type))
        number = int(suffix) if suffix.isdigit() else position
        found.chunks.append((number, chunk_id, text))
    for post_class_file in files.values():
        post_class_file.chunks.sort(key=lambda chunk: chunk[0])
    return list(files.values())


def _key_order(key: str) -> tuple[int, str]:
    """Natural session order: 2 < 2A < 2B < 10."""
    digits = re.match(r"\d+", key)
    return (int(digits.group(0)) if digits else 0, key[digits.end() if digits else 0 :].upper())


# ---------------------------------------------------------------------------------------------------------------
# Normalization
# ---------------------------------------------------------------------------------------------------------------


def _paragraphs(text: str) -> list[str]:
    """The normalized, non-empty paragraphs of one chunk's text."""
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = _PICTURE_TEXT.sub("\n\n", text)
    text = _HTML_COMMENT.sub(" ", text)
    text = _PDF_HYPHEN.sub("-", text).replace(_SOFT_HYPHEN, "")
    paragraphs: list[str] = []
    for block in _PARAGRAPH_BREAK.split(text):
        lines: list[str] = []
        for raw in block.split("\n"):
            line = " ".join(raw.split())
            if not line:
                continue
            if lines and _LIST_ITEM.match(raw) and not lines[-1].startswith("|"):
                paragraphs.append("\n".join(lines))  # a list item on the next line is a paragraph of its own
                lines = []
            new_row = raw.startswith("|") or bool(lines and lines[-1].startswith("|") and not raw[:1].isspace())
            if lines and not new_row:
                lines[-1] = f"{lines[-1]} {line}"
            else:
                lines.append(line)
        if lines:
            paragraphs.append("\n".join(lines))
    return paragraphs


def _document(post_class_file: _File) -> list[_Para]:
    """The file's paragraphs in order, each overlap between consecutive chunks kept once."""
    paras: list[_Para] = []
    previous: list[str] = []
    for _, chunk_id, text in post_class_file.chunks:
        current = _paragraphs(text)
        overlap = next(
            (size for size in range(min(len(previous), len(current)), 0, -1) if previous[-size:] == current[:size]),
            0,
        )
        paras.extend(_Para(paragraph, chunk_id) for paragraph in current[overlap:])
        previous = current
    return paras


def _plain(text: str) -> str:
    """Markdown and HTML markup removed: bold, emphasis underscores, tags (a superscript becomes ^x), bullets."""
    text = _SUPERSCRIPT.sub(lambda match: f"^{match.group(1).strip()}", text)
    text = _TAG.sub(" ", text).replace("**", "")
    text = _EMPHASIS_UNDERSCORE.sub("", text)
    lines = [" ".join(_LEADING_MARKUP.sub("", line).split()) for line in text.split("\n")]
    return "\n".join(_SPACE_BEFORE_PUNCTUATION.sub(r"\1", line) for line in lines if line)


def _tokens(text: str) -> list[str]:
    return [word for word in _WORD.findall(_plain(text).lower()) if word not in _STOPWORDS]


# ---------------------------------------------------------------------------------------------------------------
# Sections and blocks
# ---------------------------------------------------------------------------------------------------------------


def _is_solution_heading(text: str) -> bool:
    if text[:1] not in "#*_" or _QUESTION_START.match(text):
        return False
    plain = _plain(text)
    return len(plain) <= _MAX_HEADING_LENGTH and bool(_SOLUTION_WORD.search(plain))


def _sections(post_class_file: _File, paras: list[_Para]) -> tuple[list[_Para], list[_Para]]:
    """(question paragraphs, solution paragraphs), split at the first heading that names solutions or answers.

    Without such a heading a soln file is all solutions and any other file all questions. A soln file may restate
    its questions before the heading (foundations-of-finance session 9); the test file's version of a question wins.
    """
    for index, para in enumerate(paras):
        if _is_solution_heading(para.text):
            return paras[:index], paras[index + 1 :]
    if post_class_file.doc_type == SOLUTION_DOC_TYPE:
        return [], paras
    return paras, []


def _is_table_para(text: str) -> bool:
    return text.lstrip().startswith("|") and "|---|" in text


def _is_section_heading(text: str) -> bool:
    stripped = text.lstrip()
    if not stripped or _QUESTION_START.match(text):
        return False
    return (stripped.startswith("#") or stripped.startswith("_")) and len(_plain(text)) <= _MAX_HEADING_LENGTH


def _blocks(paras: Sequence[_Para], *, solutions: bool) -> list[_Block]:
    """The numbered blocks of a section, keeping shared pre-question tables and preventing mid-file
    section headings/tables from gluing onto the preceding question.

    A block whose first paragraph holds the next number glued on is split there: in a question section after a
    sentence end and before a capital ("... for Navistar. 4. Compute ..."), in a solution section before an answer
    letter ("... = $20.14 million 5. **b or c.** ...", "... or 67.77% 3. **b. $75.34 million.** ...").
    """
    blocks: list[_Block] = []
    queue = list(paras)
    shared_context: list[_Para] = []
    pending_context: list[_Para] = []
    index = 0
    while index < len(queue):
        para = queue[index]
        index += 1
        match = _QUESTION_START.match(para.text)
        number = int(match.group("number")) if match else 0
        current = blocks[-1].number if blocks else 0
        if match is None or not (current < number <= current + MAX_NUMBER_GAP or (not blocks and number >= 1)):
            if not blocks:
                if _is_table_para(para.text) or (
                    _is_section_heading(para.text) and index < len(queue) and _is_table_para(queue[index].text)
                ):
                    pending_context.append(para)
                continue
            # Mid-file section header + table before the next question belongs to the following group, not blocks[-1].
            if (
                not solutions
                and _is_section_heading(para.text)
                and index < len(queue)
                and _is_table_para(queue[index].text)
            ):
                pending_context = [para]
                continue
            if pending_context and _is_table_para(para.text):
                pending_context.append(para)
                continue
            if (
                solutions
                and _is_table_para(para.text)
                and index < len(queue)
                and _QUESTION_START.match(queue[index].text)
            ):
                pending_context = [para]
                continue
            blocks[-1].paras.append(para)
            continue
        if pending_context:
            shared_context = list(pending_context)
            pending_context = []
        header = para.text[match.end() :].strip()
        if solutions:
            glued = re.search(rf"\s(?:\*\*)?{number + 1}\.\s+(?=(?:\*\*)?[a-h](?:\.|\s+or\b))", header)
        else:
            glued = re.search(rf"(?<=[.?!)])\s+{number + 1}\.\s+(?=[A-Z])", header)
        if glued:
            queue.insert(index, _Para(header[glued.start() :].strip(), para.chunk_id))
            header = header[: glued.start()].strip()
        block = _Block(number, header, match.group("bold") is not None, para.chunk_id)
        if shared_context and not solutions:
            block.paras.extend(shared_context)
        blocks.append(block)
    return blocks


# ---------------------------------------------------------------------------------------------------------------
# Questions and options
# ---------------------------------------------------------------------------------------------------------------


def _inline_marker(text: str, letter: str, *, after_sentence: bool) -> re.Match[str] | None:
    """The marker of option ``letter`` inside a line: standing alone, optionally bold. In a question's own text
    (``after_sentence``) it must follow the end of a sentence ("... the fund? a. 9.52%")."""
    before = r"(?<=[.?!:)])\s+" if after_sentence else r"(?<=\s)"
    return re.search(rf"{before}(?P<bold>\*\*)?{letter}\.(?=\s|\*\*|$)", text)


def _next_letter(letter: str, letters: str = OPTION_LETTERS) -> str | None:
    position = letters.find(letter)
    return letters[position + 1] if 0 <= position < len(letters) - 1 else None


def _option_start(text: str, letters: str) -> re.Match[str] | None:
    """The option marker that starts ``text`` ("- a. ...", "- **b. False**"), when its letter is one of ``letters``."""
    match = _OPTION_START.match(text)
    return match if match is not None and match.group("letter") in letters else None


def _split_options(text: str, first: str, bold: bool, chunk_id: str, letters: str = OPTION_LETTERS) -> list[_Option]:
    """Option ``first`` whose text is ``text``, plus the options glued onto it ("0.75 b. 0.80 c. 0.85")."""
    options: list[_Option] = []
    letter: str | None = first
    while letter is not None:
        following = _next_letter(letter, letters)
        marker = _inline_marker(text, following, after_sentence=False) if following else None
        body = text[: marker.start()] if marker else text
        options.append(_Option(letter, body.strip(), bold or body.lstrip().startswith("**"), chunk_id))
        if marker is None:
            break
        text, bold, letter = text[marker.end() :], marker.group("bold") is not None, following
    return options


def _question(block: _Block, letters: str = OPTION_LETTERS) -> _Question:
    """A block read as a question: its prompt lines, its options (lettered from ``letters``), and the paragraphs that
    follow the options."""
    prompt_lines: list[str] = []
    options: list[_Option] = []
    trailing: list[_Para] = []
    paras = [_Para(block.header, block.chunk_id), *block.paras]
    for index, para in enumerate(paras):
        expected = _next_letter(options[-1].letter, letters) if options else "a"
        match = _option_start(para.text, letters) if index else None
        if match and expected is not None and match.group("letter") >= expected:
            letter = match.group("letter")
            text = para.text[match.end() :]
            options.extend(_split_options(text, letter, match.group("bold") is not None, para.chunk_id, letters))
        elif not options:
            glued = _inline_marker(para.text, "a", after_sentence=True)  # "... the fund? a. 9.52%"
            if glued is None and index + 1 < len(paras) and _starts_with_letter(paras[index + 1].text, "b"):
                glued = _last_unpunctuated_marker(para.text)  # "... for a company is a. The government bond rate"
            if glued:
                bold = glued.group("bold") is not None
                options = _split_options(para.text[glued.end() :], "a", bold, para.chunk_id, letters)
            prompt_lines.append(para.text[: glued.start()] if glued else para.text)
        elif (
            not trailing
            and match is None
            and (
                _continues(options[-1], para.text)
                or (expected is not None and _next_option(paras[index + 1 :], letters) == expected)
            )
        ):
            last = options.pop()
            text = f"{last.text} {_LEADING_MARKUP.sub('', para.text)}"
            options.extend(_split_options(text, last.letter, last.bold, last.chunk_id, letters))
        else:
            trailing.append(para)
    instruction = _GLUED_FOLLOW_UP.search(options[-1].text) if options else None
    if instruction:  # "- b. No Explain.": the question's follow-up line, not part of option b
        last = options[-1]
        options[-1] = _Option(last.letter, last.text[: instruction.start()], last.bold, last.chunk_id)
        trailing.insert(0, _Para(instruction.group("follow_up"), last.chunk_id))
    lines = [line.strip() for line in prompt_lines if line.strip()]
    return _Question(block.number, lines, options, trailing, block.chunk_id)


def _last_unpunctuated_marker(text: str) -> re.Match[str] | None:
    """The last standalone "a." in a line that has more text after it: the first option glued onto a stem that does
    not end a sentence. Only looked for when the next paragraph starts option b."""
    found = list(_UNPUNCTUATED_FIRST_OPTION.finditer(text))
    return found[-1] if found else None


def _next_option(paras: Sequence[_Para], letters: str) -> str | None:
    """The letter of the first paragraph in ``paras`` that starts an option, or None."""
    for para in paras:
        match = _option_start(para.text, letters)
        if match:
            return match.group("letter")
    return None


def _continues(option: _Option, text: str) -> bool:
    """Whether an unlettered paragraph after the options carries on the last one: it starts in lower case
    ("- businesses"), or the option breaks off ("- a. $" then "236.7 b. $ 946.8 c. ..."). ``_question`` also
    joins a paragraph the next option follows: options go on after it, so it cannot be a follow-up line of the
    question ("- b. ... went up by less than", "- 20% during the year", "- c. ...")."""
    tail = _plain(option.text)
    return _plain(text)[:1].islower() or not tail or tail[-1] in "$€£(-,"


def _option_text(option: _Option) -> str:
    """The option's text. For a bold option, the bold words without what follows them when that is a short remark
    ("**No.** Explain.") or a new sentence ("**c. ... decrease** _How would you check ...? Explanation: ..._"). A
    "-" before an amount is its sign, not a bullet ("- a. - $10" against "- b. + $10")."""
    text = option.text.strip()
    if option.bold:
        inner, closed, rest = text.lstrip("*").partition("**")
        remark = _plain(rest)
        if closed and (len(remark.split()) <= 1 or remark[:1].isupper() or _EXPLANATION.search(remark)):
            text = inner
    cleaned = _DOUBLED_CURRENCY.sub("", _plain(_LEADING_SIGN.sub(r"\1", text.strip())))
    for misprint, correction in _SOURCE_TYPOS.items():
        cleaned = cleaned.replace(misprint, correction)
    return cleaned


def _is_sub_question(text: str) -> bool:
    return _plain(text).rstrip(" )").endswith("?")


def _folded(question: _Question) -> _Question:
    """The question with its lettered sub-questions folded into the prompt (no options)."""
    lines = question.prompt_lines + [f"{option.letter}. {_plain(option.text)}" for option in question.options]
    return _Question(question.number, lines, [], question.trailing, question.chunk_id)


def _looks_like_sub_questions(question: _Question) -> bool:
    asked = sum(_is_sub_question(option.text) for option in question.options)
    return bool(question.options) and 2 * asked >= len(question.options)


# ---------------------------------------------------------------------------------------------------------------
# Answers
# ---------------------------------------------------------------------------------------------------------------


def _lead(text: str, bold: bool) -> str:
    """The words right after an answer letter: up to the closing bold, else the first sentence."""
    if bold:
        return text.lstrip("* ").split("**", 1)[0]
    return _SENTENCE_END.split(text.strip(), maxsplit=1)[0]


def _answer(block: _Block) -> _Answer:
    """A block of a solution section read as the answer to question ``block.number``."""
    rest_text = "\n".join(_plain(para.text) for para in block.paras)
    match = _ANSWER_LETTER.match(block.header)
    if match:
        after = block.header[match.end() :]
        bold = block.bold or match.group("bold") is not None
        lead = _lead(after, bold)
        letter: str | None = match.group("letter")
        sub_parts = (
            letter == "a"
            and not bold
            and (
                _inline_marker(after, "b", after_sentence=True) is not None
                or any(_starts_with_letter(para.text, "b") for para in block.paras)
            )
        )
        if _SECOND_LETTER.search(lead) or sub_parts:
            letter = None
        text = "\n".join(part for part in (_plain(block.header), rest_text) if part)
        return _Answer(block.number, letter, _plain(lead), text, block.chunk_id)
    question = _question(block, RESTATED_OPTION_LETTERS)
    explained = any(
        _EXPLANATION.search(para.text) or _TF_EXPLANATION.match(_plain(para.text)) for para in question.trailing
    )
    bold_options = [option for option in question.options if option.bold]
    if question.options and (bold_options or explained):
        letter = bold_options[0].letter if len(bold_options) == 1 else None
        chunk_id = bold_options[0].chunk_id if len(bold_options) == 1 else block.chunk_id
        lead = _option_text(bold_options[0]) if len(bold_options) == 1 else ""
        explained_in = [_Para(option.text, option.chunk_id) for option in bold_options[-1:]] + question.trailing
        return _Answer(block.number, letter, lead, _explanation(explained_in), chunk_id, restated=question)
    text = "\n".join(part for part in (_plain(block.header), rest_text) if part)
    opening = _SENTENCE_END.split(text.split("\n", 1)[0], maxsplit=1)[0]
    return _Answer(block.number, None, opening, text, block.chunk_id, open=True)


def _starts_with_letter(text: str, letter: str) -> bool:
    match = _OPTION_START.match(text)
    return match is not None and match.group("letter") == letter


def _explanation(trailing: Sequence[_Para]) -> str:
    """The explanation of a restated question: from its "Explanation:" (or "True:"/"False:") label on."""
    parts: list[str] = []
    for para in trailing:
        text = _plain(para.text)
        if not parts:
            found = _EXPLANATION.search(text)
            if found is not None:
                text = text[found.end() :]
            elif _TF_EXPLANATION.match(text):
                pass
            else:
                continue
        parts.append(text)
    return "\n".join(part for part in parts if part)


def _restatement(option: str, lead: Sequence[str]) -> float:
    """How fully ``lead`` (an answer's words) restates ``option``: the share of the option's words it holds. A
    one-word option counts only as the lead's first word ("False. ..." restates "False"; "Maybe (probably no)"
    does not restate "No")."""
    words = set(_tokens(option))
    if len(words) == 1:
        return 1.0 if set(lead[:1]) == words else 0.0
    return len(words & set(lead)) / len(words) if words else 0.0


def _answer_letter(answer: _Answer | None, options: Sequence[PostClassOption]) -> str | None:
    """The option the solution states, or None (no solution, no single option, or a contradiction)."""
    if answer is None:
        return None
    if answer.open:
        return _named_option(answer.lead, options)
    if answer.letter is None or answer.letter not in {option.id for option in options}:
        return None
    lead = _tokens(answer.lead)
    scores = {option.id: _restatement(option.text, lead) for option in options}
    own = scores.pop(answer.letter)
    if scores and max(scores.values()) >= RESTATED_OPTION and own < WEAK_RESTATEMENT:
        return None
    own_text = next(option.text for option in options if option.id == answer.letter)
    others = [option.text for option in options if option.id != answer.letter]
    if _restates_another(answer.lead, own_text, others):
        return None
    if not _same_number(own_text, answer.lead):  # "a. 12.2%" where option a is "8.2%"
        return None
    return answer.letter


def _restates_another(lead: str, own: str, others: Sequence[str]) -> bool:
    """Whether the words after the answer letter say another option, in order, more closely than the letter's own
    option does. Options often differ by one word or a swapped pair (better/worse, safer/riskier, will/will not), so
    a shared bag of words is not enough: "b. About 1.08% better than expected" restates option a, not option b
    ("About -1.80% worse than expected")."""
    own_similarity = _similarity(lead, own)
    return any(
        similarity >= RESTATED_OPTION and similarity > own_similarity
        for similarity in (_similarity(lead, other) for other in others)
    )


def _same_number(option: str, lead: str) -> bool:
    """False only when both texts open with a number and the two differ by more than rounding (1%). A number like
    "1.045" may also be read with "." as a thousands separator ("c. $1.045" for the option "$1045")."""
    first, second = _LEADING_NUMBER.match(_plain(option)), _LEADING_NUMBER.match(_plain(lead))
    if first is None or second is None:
        return True
    return any(
        abs(a - b) <= 0.01 * max(abs(a), abs(b))
        for a in _readings(first.group("number"))
        for b in _readings(second.group("number"))
    )


def _readings(number: str) -> set[float]:
    values = {float(number.replace(",", ""))}
    if re.fullmatch(r"-?\d{1,3}(?:\.\d{3})+", number):
        values.add(float(number.replace(".", "")))
    return values


def _named_option(opening: str, options: Sequence[PostClassOption]) -> str | None:
    """The one option whose whole text is the answer's opening sentence ("False." names the option "False")."""
    wanted = _comparable(opening)
    named = [option.id for option in options if _comparable(option.text) == wanted]
    return named[0] if wanted and len(named) == 1 else None


def _matching_option(text: str, options: Sequence[PostClassOption]) -> str | None:
    """The one option that says what ``text`` (a restated question's bold option) says: the one with the same
    words, else the one in about the same words (options that differ in a word or two match neither way)."""
    wanted = _comparable(text)
    found = [option.id for option in options if wanted and _comparable(option.text) == wanted]
    if len(found) != 1:
        found = [option.id for option in options if _similarity(text, option.text) >= OPTION_MATCH]
    return found[0] if len(found) == 1 else None


def _comparable(text: str) -> str:
    return " ".join(_WORD.findall(_plain(text).lower()))


def _stem(word: str) -> str:
    """A crude plural stem, enough for a reworded option ("buys companies" against "buy a company")."""
    if len(word) > 4 and word.endswith("ies"):
        return f"{word[:-3]}y"
    if len(word) > 3 and word.endswith("s") and not word.endswith("ss"):
        return word[:-1]
    return word


def _similarity(first: str, second: str) -> float:
    """Word-sequence similarity (0..1) of two texts, stopwords and plural endings aside."""
    a, b = [_stem(word) for word in _tokens(first)], [_stem(word) for word in _tokens(second)]
    if not a or not b:  # no content words ("$", "?"): only the same text matches
        same = _plain(first).strip(" .").lower() == _plain(second).strip(" .").lower()
        return 1.0 if a == b and same and _plain(first).strip(" .") else 0.0
    return SequenceMatcher(None, a, b, autojunk=False).ratio()


def _same_prompt(first: Sequence[str], second: Sequence[str]) -> bool:
    """Whether two prompts ask about the same thing (PROMPT_MATCH): enough to pair a restated question with its
    test question, not to carry its answer over (see ``_same_wording``)."""
    a, b = " ".join(first), " ".join(second)
    return bool(_tokens(a) and _tokens(b)) and _similarity(a, b) >= PROMPT_MATCH


def _same_wording(first: Sequence[str], second: Sequence[str]) -> bool:
    """Whether two prompts are the same words in the same order (markup, case and punctuation aside)."""
    return _comparable(" ".join(first)) == _comparable(" ".join(second))


# ---------------------------------------------------------------------------------------------------------------
# Items
# ---------------------------------------------------------------------------------------------------------------


def _group_items(files: Sequence[_File]) -> list[PostClassQuestionItem]:
    """The items of one (course, session) group: its questions, each with the answer its solutions give."""
    first = files[0]
    questions: dict[int, _Question] = {}
    answers: dict[int, _Answer] = {}
    ordered = sorted(files, key=lambda post_class_file: post_class_file.doc_type == SOLUTION_DOC_TYPE)
    for post_class_file in ordered:
        question_paras, solution_paras = _sections(post_class_file, _document(post_class_file))
        for block in _blocks(question_paras, solutions=False):
            questions.setdefault(block.number, _question(block))
        for block in _blocks(solution_paras, solutions=True):
            answers.setdefault(block.number, _answer(block))
    answers = _paired(questions, answers)
    items: list[PostClassQuestionItem] = []
    for number in sorted(set(questions) | set(answers)):
        item = _item(first.slug, first.key, number, questions.get(number), answers.get(number))
        if item is not None:
            items.append(item)
    return items


def _paired(questions: dict[int, _Question], answers: dict[int, _Answer]) -> dict[int, _Answer]:
    """The answers keyed by the question they answer. A restated question that is not the test question of its
    number answers the one test question whose prompt it restates (the source skips or shifts a few numbers:
    investment-philosophies 38N numbers its fifth solution "6."); an answer that would land on a question already
    answered there is dropped."""
    paired: dict[int, _Answer] = {}
    moved: list[tuple[int, _Answer]] = []
    for number, answer in answers.items():
        restated, question = answer.restated, questions.get(number)
        if restated is None or (question is not None and _same_prompt(question.prompt_lines, restated.prompt_lines)):
            paired[number] = answer
            continue
        found = [n for n, other in questions.items() if _same_prompt(other.prompt_lines, restated.prompt_lines)]
        moved.append((found[0], answer) if len(found) == 1 else (number, answer))
    for number, answer in sorted(moved, key=lambda pair: pair[1].number == pair[0]):  # re-keyed answers first
        paired.setdefault(number, answer)
    return paired


def _item(
    slug: str, key: str, number: int, question: _Question | None, answer: _Answer | None
) -> PostClassQuestionItem | None:
    """The item for question ``number``, or None when there is no question text to show.

    A restated question (investment-philosophies solutions) answers the test's question of its number when the two
    prompts agree; the answer is then the test option that says what the bold option says (the two versions may
    word or order their options differently). When the test's options hold no such option, or the prompts differ
    and only the solution has an answer, the item is the solution's own version of the question.
    """
    restated = answer.restated if answer is not None else None
    if question is not None and _looks_like_sub_questions(question):
        return _build(slug, key, number, question, answer, None)  # "a. What ...? b. How ...?" has no single answer
    if answer is not None and restated is not None:
        own_version = _build(slug, key, number, restated, answer, _answer_letter(answer, _options(restated.options)))
        if question is not None and _same_prompt(question.prompt_lines, restated.prompt_lines):
            if answer.letter is None:
                return _build(slug, key, number, question, answer, None)
            if not _same_wording(question.prompt_lines, restated.prompt_lines):
                return own_version  # one word can flip the question ("most agree" restated as "not agree")
            letter = _matching_option(answer.lead, _options(question.options))
            return _build(slug, key, number, question, answer, letter) if letter is not None else own_version
        if question is None or answer.letter is not None:
            return own_version
        return _build(slug, key, number, question, None, None)
    if question is None:
        return None
    return _build(slug, key, number, question, answer, _answer_letter(answer, _options(question.options)))


def _build(
    slug: str, key: str, number: int, question: _Question, answer: _Answer | None, letter: str | None
) -> PostClassQuestionItem | None:
    """The item. A question without an answer keeps the lines after its options in its prompt: they are what it
    asks ("If your objective were to minimize risk, which investment would you take?", "Explain.", "Bonus: ...").
    A keyed question, a multiple-choice item, leaves them out, and so does a solution's own version of a question,
    whose later lines are its explanation. A key whose option another option repeats is dropped (``_repeated``);
    a keyed item shows each distractor once (``_distinct``), and no prompt ends on a dangling comma
    (``_closed_stem``)."""
    options = _options(question.options)
    if letter is not None and _repeated(letter, options):
        letter = None
    follow_up = letter is None and (answer is None or question is not answer.restated)
    if letter is None and _looks_like_sub_questions(question):
        question, options = _folded(question), ()
    lines = [*question.prompt_lines, *(para.text for para in question.trailing)] if follow_up else question.prompt_lines
    prompt = _closed_stem("\n".join(line for line in (_plain(line) for line in lines) if line))
    if letter is not None:
        options = _distinct(options)
    try:
        return PostClassQuestionItem(
            id=f"{slug}:{key}:{number}",
            course_slug=slug,
            session=key,
            number=number,
            prompt=prompt,
            options=options,
            correct_option_id=letter,
            solution_text=answer.text if answer is not None else "",
            source_chunk_id=question.chunk_id,
            solution_chunk_id=answer.chunk_id if answer is not None else None,
        )
    except ValidationError:
        return None


def _options(options: Sequence[_Option]) -> tuple[PostClassOption, ...]:
    """The valid options: non-empty text, each letter once (the first)."""
    kept: dict[str, PostClassOption] = {}
    for option in options:
        text = _option_text(option)
        if text and option.letter not in kept:
            kept[option.letter] = PostClassOption(id=option.letter, text=text)
    return tuple(kept.values())


def _repeated(letter: str, options: Sequence[PostClassOption]) -> bool:
    """Whether another option reads exactly like option ``letter`` (case and spacing aside). Grading compares
    option ids, so a key on one of two identical options ("a. 3.33%" and "c. 3.33%") would mark the twin wrong.
    The whole text is compared, signs and operators included ("-20%" is not "+20%")."""
    keyed = [_same_text(option.text) for option in options if option.id == letter]
    return bool(keyed) and any(option.id != letter and _same_text(option.text) == keyed[0] for option in options)


def _distinct(options: Sequence[PostClassOption]) -> tuple[PostClassOption, ...]:
    """The options without a later twin of an earlier one (``_same_text``): "a" and "d" reading alike would show the
    learner one distractor twice. The letters are kept, so the key stays valid; the keyed option itself has no twin
    here (``_repeated`` drops such a key)."""
    kept: dict[str, PostClassOption] = {}
    for option in options:
        kept.setdefault(_same_text(option.text), option)
    return tuple(kept.values())


def _closed_stem(prompt: str) -> str:
    """``prompt`` without the comma or semicolon its source broke off on ("... will use for Vortex,"), closed with
    the "?" its last sentence asks for when that sentence opens with a question word. A stem that ends in a word is
    a sentence its options complete, and stays as it is."""
    if not _DANGLING_END.search(prompt):
        return prompt
    stem = _DANGLING_END.sub("", prompt)
    return f"{stem}?" if _QUESTION_WORD.match(_SENTENCE_END.split(stem)[-1]) else stem


def _same_text(text: str) -> str:
    return "".join(text.split()).casefold()  # "5 %" reads as "5%", "$ 946.8" as "$946.8"


__all__ = [
    "CHUNKS_FILE",
    "COURSE_POSTCLASS_MODULES",
    "SESSION_FILE",
    "clear_postclass_cache",
    "has_postclass",
    "items_for_course",
    "load_postclass_items",
    "session_key",
    "sessions_for_course",
]
