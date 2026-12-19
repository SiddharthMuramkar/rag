"""Dedicated check grading: deterministic authored MCQ + lightweight model-graded free text (B2)."""

from __future__ import annotations

from pathlib import Path

from pydantic import BaseModel, ConfigDict, Field
from pydantic_ai import Agent, RunContext

from agent.checks import evaluate_choice_answer, find_expected_choice
from agent.ports import ModelPort
from core.domain import CheckQuestion, Concept, SessionId

CHECK_GRADER_PROMPT_VERSION = "check_grader_v1"
CHECK_GRADER_PROMPT_PATH = Path(__file__).resolve().parent / "prompts" / f"{CHECK_GRADER_PROMPT_VERSION}.md"


def load_check_grader_prompt() -> str:
    """Load the versioned in-lesson check grader system prompt from disk."""
    return CHECK_GRADER_PROMPT_PATH.read_text(encoding="utf-8").strip()


class CheckGradeResult(BaseModel):
    """Structured outcome of grading one learner comprehension check answer."""

    model_config = ConfigDict(extra="forbid")

    passed: bool
    reason: str = Field(min_length=1)


class CheckGraderDeps(BaseModel):
    """Inputs supplied to the free-text check grader agent."""

    model_config = ConfigDict(arbitrary_types_allowed=True)

    check: CheckQuestion
    concept: Concept
    learner_answer: str


check_grader_agent: Agent[CheckGraderDeps, CheckGradeResult] = Agent(
    model=None,
    name="diversified_check_grader",
    deps_type=CheckGraderDeps,
    output_type=CheckGradeResult,
    retries=1,
)


@check_grader_agent.instructions
def _build_check_grader_instructions(ctx: RunContext[CheckGraderDeps]) -> str:
    deps = ctx.deps
    return "\n\n".join(
        [
            load_check_grader_prompt(),
            (
                f"## Check Details\n"
                f"Concept: {deps.concept.name} — {deps.concept.plain_definition}\n"
                f"Question: {deps.check.prompt}\n"
                f"Expected core idea: {deps.check.expected_idea}\n"
                f"Learner answer: {deps.learner_answer!r}"
            ),
        ]
    )


def grade_check_answer(
    *,
    check: CheckQuestion,
    concept: Concept,
    learner_answer: str,
    selected_choice: str | None = None,
    model_port: ModelPort,
    session_id: SessionId | None = None,
) -> CheckGradeResult:
    """Grade MCQ deterministically against correct_choice and free-text answers via check_grader_agent (B2)."""
    cleaned = (selected_choice or learner_answer).strip()
    if not cleaned:
        return CheckGradeResult(passed=False, reason="No answer was provided.")

    choice_result = evaluate_choice_answer(check, cleaned)
    if choice_result is not None:
        if choice_result:
            return CheckGradeResult(passed=True, reason="Matched the correct choice directly.")
        expected = find_expected_choice(check)
        if expected:
            return CheckGradeResult(
                passed=False,
                reason=f"Selected an incorrect choice; the core idea is: {expected}",
            )
        return CheckGradeResult(passed=False, reason="Selected an incorrect choice.")

    deps = CheckGraderDeps(check=check, concept=concept, learner_answer=cleaned)
    result = model_port.run_structured(
        agent=check_grader_agent,
        user_prompt=f"Grade this learner answer: {cleaned!r}",
        deps=deps,
        call_site="check_grading",
        prompt_version=CHECK_GRADER_PROMPT_VERSION,
        session_id=session_id,
    )
    return result.output
