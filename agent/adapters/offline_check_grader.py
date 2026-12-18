"""Offline deterministic check grader stub for zero-key dev/tests (live mode uses real grading LLM, B2)."""

from __future__ import annotations

import re

from pydantic_ai.messages import ModelMessage, ModelResponse, ToolCallPart
from pydantic_ai.models.function import AgentInfo, FunctionModel

from agent.check_grader import CheckGraderDeps, CheckGradeResult

_REFUSAL_PHRASES = (
    "no clue",
    "no idea",
    "idk",
    "i don't know",
    "i dont know",
    "not sure",
    "skip",
    "pass",
    "blank",
    "?",
)

_NEGATION_PATTERNS = (
    r"\bnever\b",
    r"\bnot\b",
    r"\bowns?\s+nothing\b",
    r"\bnothing\s+funded\b",
    r"\bdoesn't\s+equal\b",
    r"\bdoes\s+not\s+equal\b",
    r"\bnot\s+the\s+language\b",
    r"\bopposite\b",
)

_RELATION_WORDS = frozenset(
    {
        "is",
        "are",
        "was",
        "were",
        "be",
        "been",
        "equal",
        "equals",
        "match",
        "matches",
        "tell",
        "tells",
        "show",
        "shows",
        "mean",
        "means",
        "wants",
        "want",
        "understand",
        "read",
        "judge",
        "worth",
        "paid",
        "funded",
        "belongs",
        "belong",
        "blends",
        "blend",
        "combines",
        "combine",
        "gives",
        "give",
        "measures",
        "measure",
        "tracks",
        "track",
        "records",
        "record",
        "made",
        "earn",
        "earns",
        "earned",
        "owe",
        "owes",
        "own",
        "owns",
        "has",
        "have",
        "plus",
        "minus",
        "lowers",
        "lower",
        "raises",
        "raise",
        "increases",
        "decreases",
        "adds",
        "added",
        "gets",
        "get",
        "reduces",
        "captures",
        "reflects",
        "explains",
        "compares",
        "separates",
        "links",
        "flows",
        "turns",
        "converts",
        "uses",
        "takes",
        "requires",
        "depends",
        "because",
        "when",
        "that",
        "what",
        "how",
    }
)

_SYNONYM_GROUPS: tuple[frozenset[str], ...] = (
    frozenset({"assets", "asset", "own", "owns", "has", "resources"}),
    frozenset({"liabilities", "liability", "owe", "owes", "loans", "loan", "debt", "borrowed"}),
    frozenset({"equity", "owners", "owner", "yours", "shareholders", "stockholders", "stake", "belongs"}),
    frozenset({"accounting", "statements", "statement", "numbers", "books", "financial", "ledger", "language"}),
    frozenset({"business", "company", "firm", "shop", "enterprise", "worth", "value", "valuation", "finance"}),
    frozenset({"income", "profit", "profits", "made", "money", "revenue", "earnings", "cash"}),
    frozenset({"equal", "equals", "match", "matches", "balance", "balances", "identity", "sides"}),
    frozenset({"wacc", "cost", "capital", "blends", "weighted", "average", "after", "tax", "debt", "equity"}),
)

_STOP = frozenset(
    {
        "the",
        "and",
        "for",
        "that",
        "this",
        "with",
        "from",
        "into",
        "your",
        "what",
        "when",
        "where",
        "why",
        "how",
        "a",
        "an",
        "of",
        "to",
        "in",
        "on",
        "it",
        "at",
        "by",
        "or",
        "as",
        "so",
        "do",
        "is",
        "are",
        "was",
        "were",
        "be",
        "been",
        "he",
        "she",
        "we",
        "you",
        "can",
        "just",
        "about",
        "actually",
        "always",
        "really",
        "very",
    }
)


def _content_words(text: str) -> set[str]:
    return {tok for tok in re.findall(r"[a-z0-9]+", text.lower()) if len(tok) >= 2 and tok not in _STOP}


def _expand_concepts(words: set[str]) -> set[str]:
    expanded = set(words)
    for idx, group in enumerate(_SYNONYM_GROUPS):
        if words & group:
            expanded.add(f"__syn_{idx}")
    return expanded


def _grade_offline(deps: CheckGraderDeps) -> CheckGradeResult:
    raw = deps.learner_answer.strip()
    low = raw.lower()
    if not raw or low in _REFUSAL_PHRASES or any(p == low for p in _REFUSAL_PHRASES):
        return CheckGradeResult(passed=False, reason="The answer did not explain the core idea yet.")

    if low == deps.check.expected_idea.strip().lower():
        return CheckGradeResult(passed=True, reason="Matched the core idea accurately.")

    expected_low = f"{deps.check.expected_idea} {deps.concept.plain_definition}".lower()
    for pat in _NEGATION_PATTERNS:
        if re.search(pat, low) and not re.search(pat, expected_low):
            return CheckGradeResult(
                passed=False,
                reason="The answer contradicts the concept with a negation.",
            )

    tokens_all = set(re.findall(r"[a-z0-9]+", low))
    has_relation = ("=" in raw) or bool(tokens_all & _RELATION_WORDS)
    if not has_relation:
        return CheckGradeResult(
            passed=False,
            reason="The answer listed isolated words without stating how they relate.",
        )

    ans_words = _content_words(raw)
    if len(ans_words) < 2:
        return CheckGradeResult(
            passed=False,
            reason="The answer was too brief to demonstrate the core idea.",
        )

    ref_text = f"{deps.check.expected_idea} {deps.concept.name} {deps.concept.plain_definition}"
    ref_expanded = _expand_concepts(_content_words(ref_text))
    ans_expanded = _expand_concepts(ans_words)
    overlap = ans_expanded & ref_expanded
    syn_hits = [tok for tok in overlap if tok.startswith("__syn_")]
    if len(overlap) >= 2 and (len(syn_hits) >= 2 or len(ans_words & _content_words(ref_text)) >= 2):
        return CheckGradeResult(
            passed=True,
            reason="Captured the core relationship accurately in plain English.",
        )
    return CheckGradeResult(
        passed=False,
        reason=f"Missed the core idea: {deps.check.expected_idea}",
    )


def build_offline_check_grader_model(deps: CheckGraderDeps) -> FunctionModel:
    """Create a deterministic offline FunctionModel for free-text in-lesson check grading."""

    def _model_fn(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
        _ = messages
        out_tool = info.output_tools[0].name
        grade = _grade_offline(deps)
        return ModelResponse(parts=[ToolCallPart(tool_name=out_tool, args=grade.model_dump(mode="json"))])

    return FunctionModel(_model_fn)
