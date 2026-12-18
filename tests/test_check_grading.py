"""Regression tests for Step 3 (B2): authored MCQ + model-graded free-text checks across all 13 Appendix probes."""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from agent.adapters.pydantic_ai_adapter import PydanticAIModelAdapter
from agent.check_grader import CHECK_GRADER_PROMPT_PATH, grade_check_answer, load_check_grader_prompt
from agent.checks import evaluate_choice_answer, find_expected_choice
from agent.ports import ModelRoutingConfig
from core.domain import CheckQuestion
from core.loader import load_curriculum

PREVIEW_CHECK = CheckQuestion(
    prompt="In your own words, what is the central question Prof. Damodaran tackles in 'Introduction to sessions'?",
    concept_id="concept.accounting_identity",
    expected_idea="The Accounting Identity: Roadmap of Damodaran's Accounting 101 class and why accounting is the language of finance.",
    choices=None,
)

IDENTITY_CHECK = CheckQuestion(
    prompt="How does the accounting identity work?",
    concept_id="concept.accounting_identity",
    expected_idea="Everything a business owns (assets) was funded either by borrowing (liabilities) or by owners (equity), so Assets always equal Liabilities plus Equity.",
    choices=None,
)

APPENDIX_PROBES: list[tuple[str, CheckQuestion, str, bool]] = [
    (
        "preview_plain_statements",
        PREVIEW_CHECK,
        "What do the financial statements actually tell me about a business?",
        True,
    ),
    (
        "preview_own_owe_made",
        PREVIEW_CHECK,
        "He wants just enough accounting to understand a business: what it owns, what it owes and how much money it made.",
        True,
    ),
    (
        "preview_read_numbers_worth",
        PREVIEW_CHECK,
        "How to read a company's numbers so you can judge what the business is worth.",
        True,
    ),
    (
        "preview_accounting_equation_paraphrase",
        PREVIEW_CHECK,
        "What a company owns always equals what it owes plus what belongs to the owners.",
        True,
    ),
    (
        "preview_language_of_finance",
        PREVIEW_CHECK,
        "accounting is the language of finance",
        True,
    ),
    (
        "preview_stopword_salad",
        PREVIEW_CHECK,
        "of is class",
        False,
    ),
    (
        "preview_negated_opposite",
        PREVIEW_CHECK,
        "Accounting is not the language of finance and the identity is a class of 101 roadmap",
        False,
    ),
    (
        "preview_no_clue",
        PREVIEW_CHECK,
        "no clue",
        False,
    ),
    (
        "identity_loans_or_owners",
        IDENTITY_CHECK,
        "Whatever a company has was paid for with loans or with the owners' own money, so the two sides match.",
        True,
    ),
    (
        "identity_own_owe_yours",
        IDENTITY_CHECK,
        "What you own = what you owe + what's yours.",
        True,
    ),
    (
        "identity_textbook_exact",
        IDENTITY_CHECK,
        "Assets equal liabilities plus equity.",
        True,
    ),
    (
        "identity_negated_opposite",
        IDENTITY_CHECK,
        "Assets never equal liabilities plus equity, a business owns nothing funded by owners.",
        False,
    ),
    (
        "identity_keyword_salad",
        IDENTITY_CHECK,
        "business assets equity owners",
        False,
    ),
]


def test_check_grader_prompt_exists_on_disk() -> None:
    assert CHECK_GRADER_PROMPT_PATH.is_file()
    assert len(load_check_grader_prompt()) > 100


def test_check_question_validates_authored_correct_choice() -> None:
    cq = CheckQuestion(
        prompt="Which statement shows what a business owns and owes today?",
        concept_id="concept.balance_sheet",
        expected_idea="The balance sheet is a snapshot of assets, liabilities, and equity at one point in time.",
        choices=["Balance sheet", "Income statement", "Cash flow statement"],
        correct_choice="Balance sheet",
    )
    assert find_expected_choice(cq) == "Balance sheet"
    assert evaluate_choice_answer(cq, "Balance sheet") is True
    assert evaluate_choice_answer(cq, "Income statement") is False

    with pytest.raises(ValidationError):
        CheckQuestion(
            prompt="Bad choice key",
            concept_id="concept.balance_sheet",
            expected_idea="Assets equal liabilities plus equity.",
            choices=["Option A", "Option B"],
            correct_choice="Option C",
        )

    with pytest.raises(ValidationError):
        CheckQuestion(
            prompt="Missing correct choice",
            concept_id="concept.balance_sheet",
            expected_idea="Not one of the choices verbatim",
            choices=["Option A", "Option B"],
        )


@pytest.mark.parametrize("case_id,check,answer,expected_pass", APPENDIX_PROBES, ids=[p[0] for p in APPENDIX_PROBES])
def test_appendix_13_regression_probes(
    case_id: str,
    check: CheckQuestion,
    answer: str,
    expected_pass: bool,
) -> None:
    """Every one of the 13 Appendix probes grades accurately without word-overlap heuristics."""
    _ = case_id
    catalog = load_curriculum()
    concept = catalog.concept_graph.get(check.concept_id)
    port = PydanticAIModelAdapter(config=ModelRoutingConfig.offline_defaults())
    result = grade_check_answer(
        check=check,
        concept=concept,
        learner_answer=answer,
        model_port=port,
    )
    assert result.passed is expected_pass
    assert result.reason.strip()
