"""The post-class question bank (ragbot.course.postclass_loader): the real corpus and synthetic edge cases."""

from __future__ import annotations

import hashlib
import json
import re
from collections import Counter
from pathlib import Path

import pytest

from ragbot.config import REPO_ROOT
from ragbot.course.models import PostClassQuestionItem
from ragbot.course.postclass_loader import (
    CHUNKS_FILE,
    clear_postclass_cache,
    has_postclass,
    items_for_course,
    load_postclass_items,
    session_key,
    sessions_for_course,
)
from ragbot.filters import MODULE_MAP

POSTCLASS_COURSES = (
    "accounting",
    "statistics",
    "foundations-of-finance",
    "corporate-finance-online",
    "valuation-online",
    "investment-philosophies",
)


@pytest.fixture(scope="module")
def items() -> tuple[PostClassQuestionItem, ...]:
    return load_postclass_items()


@pytest.fixture(scope="module")
def by_id(items: tuple[PostClassQuestionItem, ...]) -> dict[str, PostClassQuestionItem]:
    return {item.id: item for item in items}


def _options(item: PostClassQuestionItem) -> dict[str, str]:
    return {option.id: option.text for option in item.options}


# --- the committed corpus ------------------------------------------------------------------------------------


# The committed corpus, as the module docstring states it; the answered count per course catches a rule that
# silently drops (or invents) the keys of one course.
ANSWERED_PER_COURSE = {
    "accounting": 27,
    "statistics": 18,
    "foundations-of-finance": 47,
    "corporate-finance-online": 152,
    "valuation-online": 112,
    "investment-philosophies": 203,
}


def test_the_corpus_yields_a_large_typed_bank(items: tuple[PostClassQuestionItem, ...]) -> None:
    assert len({item.id for item in items}) == len(items)
    counts = Counter(item.course_slug for item in items)
    assert set(counts) == set(POSTCLASS_COURSES)
    assert all(counts[slug] >= 40 for slug in POSTCLASS_COURSES)
    with_options = [item for item in items if item.options]
    answered = [item for item in items if item.correct_option_id]
    assert (len(items), len(with_options), len(answered)) == (680, 626, 559)
    assert Counter(item.course_slug for item in answered) == ANSWERED_PER_COURSE
    for item in items:
        assert item.id == f"{item.course_slug}:{item.session}:{item.number}"
        assert item.prompt and "**" not in item.prompt
        if item.correct_option_id is not None:
            assert item.correct_option_id in _options(item)
        for text in (item.prompt, item.solution_text, *_options(item).values()):
            assert "\u00ad" not in text and "\u2010" not in text, item.id  # PDF hyphens are normalized


def test_every_chunk_reference_exists(items: tuple[PostClassQuestionItem, ...]) -> None:
    ids = set()
    with (REPO_ROOT / CHUNKS_FILE).open(encoding="utf-8") as handle:
        for line in handle:
            ids.add(json.loads(line)["id"])
    for item in items:
        assert item.source_chunk_id in ids
        assert item.solution_chunk_id is None or item.solution_chunk_id in ids
        assert "/postclass/" in item.source_chunk_id


# The whole bank's fingerprint: any change to any item (a key, an option's text, a chunk id) fails here, even one the
# counts and pins below cannot see. When a loader change is intended, dump the bank before and after it (one
# ``item.model_dump(mode="json")`` per line), review the diff item by item, then record the new fingerprint.
BANK_SHA256 = "f465ef065d0648b7e29cb4d8ccb79946b3cdaa0f1a9c1771d0ee08b215e29343"


def test_the_bank_is_the_reviewed_one(items: tuple[PostClassQuestionItem, ...]) -> None:
    dump = json.dumps([item.model_dump(mode="json") for item in items], sort_keys=True)
    assert hashlib.sha256(dump.encode("utf-8")).hexdigest() == BANK_SHA256


def test_picture_text_never_enters_an_item(by_id: dict[str, PostClassQuestionItem]) -> None:
    prompt = by_id["statistics:4A:1"].prompt  # the chart's OCR text sits between picture-text comments
    assert prompt.startswith("The following is a histogram of investment-grade corporate bond annual returns")
    assert "Normal Q-Q Plot" not in prompt and "-0.05 To 0" not in prompt


def test_items_are_ordered_and_deterministic(items: tuple[PostClassQuestionItem, ...]) -> None:
    order = list(MODULE_MAP)
    keys = [order.index(item.course_slug) for item in items]
    assert keys == sorted(keys)
    clear_postclass_cache()
    again = load_postclass_items()
    assert [item.model_dump() for item in again] == [item.model_dump() for item in items]
    assert load_postclass_items() is again  # cached per corpus root


def test_statistics_session_1_question_2(by_id: dict[str, PostClassQuestionItem]) -> None:
    item = by_id["statistics:1:2"]
    assert item.prompt == (
        "Statistics is defined as the data science. Which of the following best captures the end game in statistics?"
    )
    assert _options(item) == {
        "a": "To calculate averages, probabilities, and other statistical measures",
        "b": "To convert raw data into information that can be used in analysis and decision making",
        "c": "To make human beings behave rationally",
        "d": "To replace qualitative and intuitive analysis with quantitative analysis",
        "e": "To ensure precision",
    }
    assert item.correct_option_id == "b"
    assert item.source_chunk_id == "02-Statistics-101/postclass/session1test.md#0000"
    assert item.solution_chunk_id == "02-Statistics-101/postclass/session1soln.md#0000"
    assert item.solution_text.startswith("b. To convert raw data into information")


def test_investment_philosophies_bold_answer(by_id: dict[str, PostClassQuestionItem]) -> None:
    item = by_id["investment-philosophies:2N:1"]
    assert item.correct_option_id == "d"
    assert (
        _options(item)["d"]
        == "You should seek out opportunity, but only if it outweighs the danger that it exposes you to."
    )
    assert item.source_chunk_id == "06-Investment-Philosophies/postclass/session2Ntest.md#0000"
    assert item.solution_chunk_id == "06-Investment-Philosophies/postclass/session2Nsoln.md#0000"
    assert item.solution_text.startswith("Investing requires trade off.")
    assert "Explanation" not in item.solution_text


def test_answers_in_the_test_files_and_glued_answers(by_id: dict[str, PostClassQuestionItem]) -> None:
    item = by_id["corporate-finance-online:22:1"]  # "# **Session 22: Post class answers**" in the test file
    assert item.correct_option_id == "d"
    assert item.solution_chunk_id == "04-Corporate-Finance-Online/postclass/session22test.md#0001"
    assert by_id["valuation-online:18:5"].correct_option_id == "b"  # "- a. $" broken off before "236.7 b. ..."
    assert _options(by_id["valuation-online:18:5"])["b"] == "$ 946.8"
    assert by_id["foundations-of-finance:9:1"].correct_option_id == "d"  # answers after restated questions
    assert by_id["foundations-of-finance:6:3"].solution_text.startswith("b. $75.34 million.")  # glued "3. **b."


def test_source_typos_never_become_answers(by_id: dict[str, PostClassQuestionItem]) -> None:
    # "2. d. None of the above" where "None of the above" is option e.
    assert by_id["statistics:2:2"].correct_option_id is None
    assert _options(by_id["statistics:2:2"])["e"] == "None of the above"
    # "a. 12.2%" where option a is "8.2%" (and e is "12.2%").
    assert by_id["corporate-finance-online:11:1"].correct_option_id is None
    # "c. & d." names two options.
    assert by_id["valuation-online:2:2"].correct_option_id is None


def test_a_key_on_an_option_another_option_repeats_is_no_answer(
    items: tuple[PostClassQuestionItem, ...], by_id: dict[str, PostClassQuestionItem]
) -> None:
    # The same Viaconda question in two courses lists "3.33%" as both a and c and keys a: grading compares option
    # ids, so a learner who picked c would be marked wrong.
    for item_id in ("valuation-online:8:3", "corporate-finance-online:31:2"):
        item = by_id[item_id]
        assert _options(item)["a"] == _options(item)["c"] == "3.33%"
        assert item.solution_text.startswith("a. 3.33%.")
        assert item.correct_option_id is None
    assert by_id["valuation-online:17:5"].correct_option_id == "c"  # its twin options (a and d) are not the key
    for item in items:  # nowhere in the bank: a key's text is its own option's alone (case and spacing aside)
        if item.correct_option_id is not None:
            texts = {option.id: "".join(option.text.split()).casefold() for option in item.options}
            assert list(texts.values()).count(texts[item.correct_option_id]) == 1, item.id


# investment-philosophies keys from a restated (bold) answer whose test options hold no single match for the bold
# option (none, or several a word apart), so the item is the solution's own version keyed by its bold option; each
# key agrees with its explanation. A laxer option match, or taking the first of several, would move these keys to
# wrong letters ("34:1" would become "The cash holdings of mutual funds should be unchanged").
@pytest.mark.parametrize(
    ("number", "key"),
    [
        ("16:3", "d"),
        ("34:1", "c"),
        ("41N:4", "d"),
        ("4N:3", "d"),
        ("5:4", "f"),
        ("6:1", "f"),
        ("7:5", "b"),
        ("24:4", "d"),
    ],
)
def test_restated_answers_without_a_single_test_match_keep_the_solutions_key(
    by_id: dict[str, PostClassQuestionItem], number: str, key: str
) -> None:
    item = by_id[f"investment-philosophies:{number}"]
    assert item.correct_option_id == key
    assert "/postclass/session" in item.source_chunk_id and "soln.md#" in item.source_chunk_id


@pytest.mark.parametrize(
    ("item_id", "lettered", "restated"),
    [
        ("corporate-finance-online:8:2", "b", "a"),  # "b. About 1.08% better than expected" (b is "-1.80% worse")
        ("valuation-online:21:5", "c", "b"),  # "c. High gold prices with high volatility" (c is "Low ... low")
        ("valuation-online:22:2", "d", "e"),  # the bold words are option e's, word for word
        ("foundations-of-finance:11:3", "c", "d"),  # "c. When you expect inflation to be high ..." is option d
        ("corporate-finance-online:33:1", "d", "e"),  # "d. The company has a bad track record" (d is "good")
        ("valuation-online:11:1", "d", "e"),  # the same question in the valuation course
        ("corporate-finance-online:35:5", "d", "c"),  # "d. ... but only if it is safer" (d is "riskier")
        ("corporate-finance-online:23:2", "b", "a"),  # restates "fixed" (a) while its explanation says floating (b)
    ],
)
def test_a_letter_whose_words_say_another_option_is_no_answer(
    by_id: dict[str, PostClassQuestionItem], item_id: str, lettered: str, restated: str
) -> None:
    item = by_id[item_id]
    assert item.correct_option_id is None
    assert {lettered, restated} <= set(_options(item))


def test_a_letter_whose_number_is_another_options_is_no_answer(by_id: dict[str, PostClassQuestionItem]) -> None:
    # "b. $11/share" where option b is "$10.40/share" (and c is "$11.00/share", which the solution computes).
    assert _options(by_id["valuation-online:12:4"])["b"] == "$10.40/share"
    assert by_id["valuation-online:12:4"].correct_option_id is None
    # "d. 6.6%" where option d is "6.36%".
    assert by_id["corporate-finance-online:13:3"].correct_option_id is None
    assert by_id["valuation-online:6:4"].correct_option_id is None


def test_the_parsing_rules_that_keep_real_answers(by_id: dict[str, PostClassQuestionItem]) -> None:
    # chunk overlaps are read once: the options of a question that crosses a chunk boundary
    assert len(by_id["accounting:4:5"].options) == 5 and by_id["accounting:4:5"].correct_option_id == "b"
    # option markers stand alone, so a "d." or "e." inside a word or abbreviation splits nothing
    assert by_id["corporate-finance-online:2:1"].correct_option_id == "d"
    assert by_id["investment-philosophies:12:1"].correct_option_id == "e"
    # a restated question answers the test question it restates, not the one of its (shifted) number
    assert by_id["investment-philosophies:38N:5"].correct_option_id == "c"
    assert "investment-philosophies:38N:6" not in by_id
    # a solution that letters its options on across questions (2N: q4 is f-j, q5 is k-o)
    assert by_id["investment-philosophies:2N:4"].correct_option_id == "d"
    assert _options(by_id["investment-philosophies:2N:4"])["d"] == "Interest rates increase unexpectedly"
    assert by_id["investment-philosophies:2N:5"].correct_option_id == "b"
    assert by_id["investment-philosophies:2N:5"].solution_text.startswith("While (a) is partial comfort")


def test_a_restated_question_worded_differently_keeps_its_own_version(by_id: dict[str, PostClassQuestionItem]) -> None:
    item = by_id["investment-philosophies:38N:2"]  # the test asks "most agree with", the solution "not agree with"
    assert item.prompt.endswith("Which of the following statements about this correlation would you not agree with?")
    assert item.correct_option_id == "b"
    assert _options(item)["b"].endswith("will increase the expected return on your portfolio.")
    assert (
        item.source_chunk_id == item.solution_chunk_id == "06-Investment-Philosophies/postclass/session38Nsoln.md#0000"
    )


def test_option_text_survives_signs_breaks_and_glued_first_options(by_id: dict[str, PostClassQuestionItem]) -> None:
    assert _options(by_id["foundations-of-finance:9:2"])["a"] == "-$10"  # "- a. - $10": a sign, not a bullet
    ending = "went up by {} than 20% during the year"
    options = _options(by_id["valuation-online:4:3"])  # "- 20% during the year" carries on b and on c
    assert options["b"].endswith(ending.format("less")) and options["c"].endswith(ending.format("more"))
    item = by_id["corporate-finance-online:5:1"]  # "... for a company is a. The government bond rate ..."
    assert item.prompt.endswith("computing the hurdle rate for a company is")
    assert sorted(_options(item)) == ["a", "b", "c", "d", "e"]
    assert _options(item)["a"] == "The government bond rate in the country in which the company is incorporated"


def test_an_unanswered_question_keeps_what_it_asks(by_id: dict[str, PostClassQuestionItem]) -> None:
    item = by_id["corporate-finance-online:4:2"]  # the lines after the options are its three questions
    assert item.correct_option_id is None
    assert "If your objective were to minimize risk, which investment would you take?" in item.prompt
    assert item.prompt.endswith("Which of these investments would you never take?")
    assert by_id["corporate-finance-online:25:5"].prompt.endswith(
        "Is an increase in dividends always a positive signal?\nExplain."
    )
    keyed = by_id["statistics:1:2"]  # a keyed question keeps only its stem
    assert "\n" not in keyed.prompt


def test_true_false_answers_stated_as_text(by_id: dict[str, PostClassQuestionItem]) -> None:
    item = by_id["statistics:3:5"]
    assert _options(item) == {"a": "True", "b": "False"}
    assert item.correct_option_id == "b"
    assert item.solution_text.startswith("False.")


def test_sub_questions_are_folded_into_the_prompt(by_id: dict[str, PostClassQuestionItem]) -> None:
    item = by_id["statistics:5:1"]
    assert item.options == () and item.correct_option_id is None
    assert "a. What do they share in common?" in item.prompt


def test_a_glued_question_number_starts_its_own_question(by_id: dict[str, PostClassQuestionItem]) -> None:
    assert by_id["accounting:6A:3"].prompt == "Compute the turnover ratios (asset and capital) for Navistar."
    assert by_id["accounting:6A:4"].prompt.startswith("Compute the")


def test_answer_numbers_behind_table_or_underline_markup_start_their_answers(
    by_id: dict[str, PostClassQuestionItem],
) -> None:
    # "|3. Using the excel functions ...|" opens a table row and "# <u>5. ...</u>" is underlined: each starts its
    # own answer instead of running on inside the previous one.
    three = by_id["statistics:3A:3"]
    assert three.solution_text.startswith("Using the excel functions on t|he dividend")
    assert three.solution_chunk_id == "02-Statistics-101/postclass/session3Asoln.md#0000"
    assert "dividend" not in by_id["statistics:3A:2"].solution_text
    five = by_id["statistics:5B:5"]
    assert five.solution_text.startswith("Using the regression, I estimate predicted PEG ratios for companies:")
    assert five.solution_chunk_id == "02-Statistics-101/postclass/session5Bsoln.md#0001"
    assert "PEG" not in by_id["statistics:5B:4"].solution_text
    assert by_id["statistics:6A:5"].solution_text.startswith("Expected value of company:")
    assert by_id["statistics:6A:5"].solution_chunk_id == "02-Statistics-101/postclass/session6Asoln.md#0001"
    assert by_id["statistics:6A:4"].solution_text == "Decision Tree"


def test_an_instruction_glued_onto_the_last_option_is_a_follow_up(by_id: dict[str, PostClassQuestionItem]) -> None:
    # "- b. No Explain.": the instruction is the question's, never part of an answer choice
    levered = by_id["corporate-finance-online:20:3"]
    assert (_options(levered)["b"], levered.correct_option_id) == ("No", "b")
    buyback = by_id["corporate-finance-online:25:7"]
    assert (_options(buyback)["c"], buyback.correct_option_id) == ("Decrease.", "c")
    assert _options(by_id["valuation-online:21:3"])["c"] == "Increase the value of the patent"
    futures = by_id["investment-philosophies:27:3"]  # the solution's own version of the question
    assert _options(futures)["e"].endswith("(1 - Riskless rate – Dividend Yield)") and futures.correct_option_id == "b"
    # an item without an answer keeps the instruction as the last line of its prompt
    treasury = by_id["valuation-online:13:4"]
    assert _options(treasury)["b"] == "The treasury stock approach"
    assert treasury.prompt.endswith("per share using\nExplain the difference.")
    assert _options(by_id["corporate-finance-online:17:6"])["c"] == "The cost of capital will go down"
    assert by_id["corporate-finance-online:17:6"].prompt.endswith("\nCan you provide proof?")
    # only the last option: an earlier one that asks a question keeps its "Explain."
    assert _options(by_id["statistics:6A:1"])["b"].endswith("follows a random walk? Explain.")
    # without the instruction the test's option d reads exactly as the solution's bold d, so the test version wins
    timing = by_id["investment-philosophies:34:4"]
    assert _options(timing)["d"] == "The timing calls tend to be very short term and far too frequent."
    assert timing.correct_option_id == "d"
    assert timing.source_chunk_id == "06-Investment-Philosophies/postclass/session34test.md#0000"
    assert timing.solution_chunk_id == "06-Investment-Philosophies/postclass/session34soln.md#0001"


def test_course_lookups() -> None:
    statistics = items_for_course("statistics")
    assert {item.course_slug for item in statistics} == {"statistics"}
    assert items_for_course("02-Statistics-101") == statistics  # a raw module name resolves
    sessions = sessions_for_course("statistics")
    assert sessions[:4] == ("1", "2", "2A", "3")
    chosen = items_for_course("statistics", sessions=["2a", "1", "2A", "99"])
    assert [item.session for item in chosen] == sorted(
        (item.session for item in chosen), key=lambda key: ["2A", "1"].index(key)
    )
    assert {item.session for item in chosen} == {"2A", "1"}
    assert [item.number for item in chosen if item.session == "1"] == sorted(
        item.number for item in chosen if item.session == "1"
    )
    assert items_for_course("statistics", sessions=[]) == ()
    assert has_postclass("investment-philosophies") is True
    assert has_postclass("corporate-life-cycle") is False
    assert sessions_for_course("corporate-life-cycle") == ()
    with pytest.raises(ValueError):
        items_for_course("no-such-course")


@pytest.mark.parametrize(
    ("name", "key"),
    [
        ("session2Atest.md", "2A"),
        ("session1soln.md", "1"),
        ("session10.md", "10"),
        ("session19A.md", "19A"),
        ("Session38NTest.md", "38N"),
        ("notes.md", None),
        ("session.md", None),
    ],
)
def test_session_key(name: str, key: str | None) -> None:
    assert session_key(name) == key


# --- synthetic corpora ---------------------------------------------------------------------------------------


def _corpus(tmp_path: Path, rows: list[object]) -> Path:
    path = tmp_path / CHUNKS_FILE
    path.parent.mkdir(parents=True, exist_ok=True)
    lines = [row if isinstance(row, str) else json.dumps(row) for row in rows]
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return tmp_path


def _row(module: str, file_name: str, chunk: int, doc_type: str, text: str) -> dict[str, object]:
    return {"id": f"{module}/postclass/{file_name}#{chunk:04d}", "text": text, "module": module, "doc_type": doc_type}


STATS = "02-Statistics-101"
INVPHIL = "06-Investment-Philosophies"

STATS_TEST = """# **Session 7: Post class test**

1. Which measure is bounded between -1 and 1? a. Covariance b. Correlation c. Variance

2. Which rate should you use for a U.S. company, e.g. one in dollars?
- a. 3%
- b. 4%

3. Diversification lowers firm-specific risk.
- a. True
- b. False

4. Which of these are small
- a. companies with low market caps
- b. firms with few
- analysts

5. An open question about the regression residuals."""

# Chunk 1 repeats the last two paragraphs of chunk 0: read once, question 5 is asked once and then goes on.
STATS_TEST_CONTINUED = """- analysts

5. An open question about the regression residuals.

Explain your answer.

6. Which rate is the riskfree rate for a long-term valuation?
- a. A one-year rate
- b. A five-year rate
- c. A seven-year rate
- d. The long-run rate, i.e. the rate on a ten-year bond

7. Which measure is scaled by both standard deviations?
- a. Covariance
- b. Correlation
- c. Variance"""

STATS_SOLN = """# **Session 7: Post class test solutions**

1. b. Correlation. It is bounded between minus one and plus one.

2. **a. 4%.** Use the dollar riskfree rate.

3. True. Diversification removes firm-specific risk.

4. **b. Firms with few analysts.**

6. d. The long-run rate, i.e. the rate on a ten-year bond.

7. a. Correlation, which is scaled by both standard deviations."""

INVPHIL_TEST = """1. What does beta measure?
- a. Total risk
- b. Market risk relative to the average stock
- c. Liquidity

2. Which strategy is contrarian?
- a. Buying losers
- b. Buying winners

4. Which index fund tracks its index best?
- a. A full replication fund
- b. A sampled fund

5. Which symbol marks a currency?
- a. $
- b. %"""

INVPHIL_SOLN = """_Solutions_

1. What does beta measure?
- a. Total risk
- **b. Market risk relative to the average stock**
- c. Liquidity

_Explanation: Beta measures the risk that diversification cannot remove._

2. Which strategy is contrarian?
- a. Buying losers
- b. Buying winners

_Explanation: Either can be, depending on your beliefs._

3. Which option is bold twice?
- **a. This one**
- **b. That one**

4. A different question about hedge fund fees?
- a. Yes
- b. No

_Explanation: It depends on the fund._

5. Which symbol marks a currency?
- **a. $**
- b. %"""


@pytest.fixture
def synthetic(tmp_path: Path) -> Path:
    rows: list[object] = [
        _row(STATS, "session7test.md", 0, "test", STATS_TEST),
        _row(STATS, "session7test.md", 1, "test", STATS_TEST_CONTINUED),  # overlaps chunk 0 by two paragraphs
        _row(STATS, "session7soln.md", 0, "soln", STATS_SOLN),
        _row(INVPHIL, "session3test.md", 0, "test", INVPHIL_TEST),
        _row(INVPHIL, "session3soln.md", 0, "soln", INVPHIL_SOLN),
    ]
    root = _corpus(tmp_path, rows)
    yield root
    clear_postclass_cache()


def test_synthetic_inline_options_text_answers_and_cross_checks(synthetic: Path) -> None:
    stats = {item.number: item for item in items_for_course("statistics", corpus_root=synthetic)}
    assert sorted(stats) == [1, 2, 3, 4, 5, 6, 7]
    assert stats[1].prompt == "Which measure is bounded between -1 and 1?"
    assert _options(stats[1]) == {"a": "Covariance", "b": "Correlation", "c": "Variance"}
    assert stats[1].correct_option_id == "b"
    assert stats[1].source_chunk_id == f"{STATS}/postclass/session7test.md#0000"
    assert stats[1].solution_chunk_id == f"{STATS}/postclass/session7soln.md#0000"
    assert _options(stats[2]) == {"a": "3%", "b": "4%"}  # "U.S." and "e.g." are not option markers
    assert stats[2].correct_option_id is None  # "a. 4%" contradicts option a
    assert stats[3].correct_option_id == "a"  # "True." is option a's whole text
    assert _options(stats[4]) == {"a": "companies with low market caps", "b": "firms with few analysts"}
    assert stats[4].correct_option_id == "b"
    assert stats[5].options == () and stats[5].solution_text == "" and stats[5].solution_chunk_id is None
    assert stats[5].prompt == "An open question about the regression residuals.\nExplain your answer."  # overlap once
    assert stats[5].source_chunk_id == f"{STATS}/postclass/session7test.md#0000"
    assert stats[6].source_chunk_id == f"{STATS}/postclass/session7test.md#0001"
    assert sorted(_options(stats[6])) == ["a", "b", "c", "d"]  # "i.e." does not start an option e
    assert _options(stats[6])["d"] == "The long-run rate, i.e. the rate on a ten-year bond"
    assert stats[6].correct_option_id == "d"
    assert stats[7].correct_option_id is None  # "a. Correlation, ..." where Correlation is option b


def test_synthetic_restated_bold_answers(synthetic: Path) -> None:
    invphil = {item.number: item for item in items_for_course("investment-philosophies", corpus_root=synthetic)}
    assert invphil[1].correct_option_id == "b"
    assert invphil[1].solution_text == "Beta measures the risk that diversification cannot remove."
    assert invphil[1].source_chunk_id == f"{INVPHIL}/postclass/session3test.md#0000"
    assert invphil[1].solution_chunk_id == f"{INVPHIL}/postclass/session3soln.md#0000"
    assert invphil[2].correct_option_id is None  # explained, but no option is marked
    assert invphil[2].solution_text == "Either can be, depending on your beliefs."
    assert invphil[3].correct_option_id is None  # two bold options: no single answer
    assert invphil[3].source_chunk_id == f"{INVPHIL}/postclass/session3soln.md#0000"  # only the solution has it
    assert invphil[4].prompt == "Which index fund tracks its index best?"  # the solution's 4 is another question
    assert invphil[4].solution_text == "" and invphil[4].solution_chunk_id is None
    assert invphil[5].correct_option_id == "a"  # "$" matches "$" though neither has a word
    assert sessions_for_course("investment-philosophies", corpus_root=synthetic) == ("3",)


TWINS_TEST = """1. Which return did the fund earn?
- a. 5%
- b. 6%
- c. 5 %

2. How did the stock move?
- a. -20%
- b. +20%

3. Did the bond price fall?
- a. Yes
- b. No Explain why."""

TWINS_SOLN = """1. a. 5%. The fund earned five percent.

2. b. +20%. The stock rose by a fifth.

3. b. No. The yield fell, so the price rose."""


def test_synthetic_twin_options_signs_and_glued_follow_ups(tmp_path: Path) -> None:
    rows: list[object] = [
        _row(STATS, "session8test.md", 0, "test", TWINS_TEST),
        _row(STATS, "session8soln.md", 0, "soln", TWINS_SOLN),
    ]
    root = _corpus(tmp_path, rows)
    try:
        stats = {item.number: item for item in items_for_course("statistics", corpus_root=root)}
        assert _options(stats[1]) == {"a": "5%", "b": "6%", "c": "5 %"}
        assert stats[1].correct_option_id is None  # "5%" and "5 %" read the same: no single option is the answer
        assert _options(stats[2]) == {"a": "-20%", "b": "+20%"}
        assert stats[2].correct_option_id == "b"  # a sign makes another option
        assert _options(stats[3]) == {"a": "Yes", "b": "No"}
        assert (stats[3].prompt, stats[3].correct_option_id) == ("Did the bond price fall?", "b")
    finally:
        clear_postclass_cache()


def test_malformed_rows_and_text_never_raise(tmp_path: Path) -> None:
    rows: list[object] = [
        "",
        "not json at all",
        json.dumps({"id": "   ", "text": "1. x", "module": STATS, "doc_type": "test"}),
        json.dumps(
            {"id": f"{STATS}/postclass/session1test.md#0009", "text": "1. x", "module": None, "doc_type": "test"}
        ),
        "[1, 2, 3]",
        json.dumps({"id": 5, "text": "1. x", "module": STATS, "doc_type": "test"}),
        _row(STATS, "notes.md", 0, "test", "1. Not a session file? a. x b. y"),
        _row("99-Unknown-Module", "session1test.md", 0, "test", "1. Unknown module? a. x b. y"),
        {
            "id": f"{STATS}/postclass/session1test.md#0000",
            "text": "1. Slides are not tests",
            "module": STATS,
            "doc_type": "slides",
        },
        _row(STATS, "session1test.md", 0, "test", "1. 2. 3. a. b. ** __ <!-- --> # ## - * \u00ad\u2010 |"),
        _row(STATS, "session1test.md", 1, "test", "**\n\n_\n\n1.\n\n- a.\n\n- **b.\n\n12. jumps\n\n"),
        _row(STATS, "session2test.md", 0, "test", "Untitled text with no numbers at all"),
        _row(STATS, "session2soln.md", 0, "soln", "1. **z. not a letter** _Explanation:_"),
        _row(STATS, "session3soln.md", 0, "soln", "1. a. An answer with no question"),
    ]
    root = _corpus(tmp_path, rows)
    try:
        items = load_postclass_items(root)
        assert all(item.course_slug == "statistics" for item in items)
        assert all(item.correct_option_id is None for item in items)
        assert {item.session for item in items} <= {"1", "2"}
    finally:
        clear_postclass_cache()


def test_a_missing_chunk_file_yields_no_items(tmp_path: Path) -> None:
    try:
        assert load_postclass_items(tmp_path) == ()
        assert has_postclass("statistics", corpus_root=tmp_path) is False
    finally:
        clear_postclass_cache()


# --- V2-A1 cleanups: twin distractors, signed amounts, a misprint and a stem the source broke off ----------------


def _item(items: tuple[PostClassQuestionItem, ...], item_id: str) -> PostClassQuestionItem:
    [found] = [item for item in items if item.id == item_id]
    return found


def _reads_as(text: str) -> str:
    return "".join(text.split()).casefold()


def test_a_keyed_item_shows_each_distractor_once(items: tuple[PostClassQuestionItem, ...]) -> None:
    twin = _item(items, "valuation-online:17:5")  # the source prints option a again as option d

    assert [option.id for option in twin.options] == ["a", "b", "c"] and twin.correct_option_id == "c"
    signed = _item(items, "corporate-finance-online:31:5")
    assert {"-20%", "+20%"} <= {option.text for option in signed.options}  # a sign apart is not a twin
    for item in items:
        if item.correct_option_id is not None:
            texts = [_reads_as(option.text) for option in item.options]
            assert len(set(texts)) == len(texts), item.id
            assert item.correct_option_id in {option.id for option in item.options}, item.id


def test_signed_amounts_doubled_currency_signs_and_a_misprint_are_cleaned(
    items: tuple[PostClassQuestionItem, ...],
) -> None:
    payoff = _item(items, "foundations-of-finance:9:2")

    assert [option.text for option in payoff.options] == ["-$10", "+$10", "+$20", "$25", "None of the above"]
    assert payoff.correct_option_id == "b"
    for item_id in ("corporate-finance-online:35:4", "valuation-online:15:5"):
        assert _item(items, item_id).options[2].text == "When the company is safe"
    doubled = [item.id for item in items for option in item.options if re.search(r"[$€£¥]\s+[$€£¥]", option.text)]
    assert doubled == []


def test_no_prompt_ends_on_a_dangling_comma(items: tuple[PostClassQuestionItem, ...]) -> None:
    broken_off = _item(items, "corporate-finance-online:7:4")  # the source stops at "... for Vortex,"

    assert broken_off.prompt.endswith("What is the equity risk premium that you will use for Vortex?")
    assert broken_off.correct_option_id == "d" and len(broken_off.options) == 5
    assert [item.id for item in items if item.prompt.rstrip().endswith((",", ";"))] == []


def test_a_stem_broken_off_mid_sentence_is_closed_and_twins_are_dropped(tmp_path: Path) -> None:
    def row(doc: str, doc_type: str, text: str) -> dict:
        return {
            "source_kind": "slides",
            "id": f"01-Accounting-101/postclass/{doc}.md#0000",
            "text": text,
            "module": "01-Accounting-101",
            "doc_type": doc_type,
            "file": f"{doc}.md",
        }

    test = (
        "1. A firm repays a loan. Which line falls,\n\n- a. Sales\n\n- b. Debt\n\n- c. sales\n\n"
        "2. If the firm then borrows;\n\n- a. + $5\n\n- b. $ $7\n\n"
    )
    path = tmp_path / CHUNKS_FILE
    path.parent.mkdir(parents=True)
    rows = [row("session1test", "test", test), row("session1soln", "soln", "1. b. Debt falls.\n\n2. a. It rises.\n")]
    path.write_text("".join(json.dumps(item) + "\n" for item in rows), encoding="utf-8")

    first, second = items_for_course("accounting", ("1",), tmp_path)

    assert first.prompt == "A firm repays a loan. Which line falls?"  # a question word: the "?" it asks for
    assert [option.text for option in first.options] == ["Sales", "Debt"] and first.correct_option_id == "b"
    assert second.prompt == "If the firm then borrows"  # a sentence its options complete: only the mark goes
    assert [option.text for option in second.options] == ["+$5", "$7"]
