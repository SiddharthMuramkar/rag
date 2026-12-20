"""Isolated rubric grading adapter invoking ModelPort(call_site='rubric_grading') with Item + Rubric + Response only (§4.2, §6.1)."""

from __future__ import annotations

from pathlib import Path

from pydantic import BaseModel, ConfigDict, Field
from pydantic_ai import Agent

from agent.ports import ModelPort
from assessment.ports import RubricGradeOutput
from core.domain import InterpretationItem, SessionId

GRADER_PROMPT_VERSION = "grader_v1"
_PROMPT_PATH = Path(__file__).resolve().parent.parent / "prompts" / f"{GRADER_PROMPT_VERSION}.md"


def load_grader_prompt() -> str:
    """Read the versioned rubric-grading system prompt from disk."""
    return _PROMPT_PATH.read_text(encoding="utf-8").strip()


class RubricGradingDeps(BaseModel):
    """Strict isolation envelope: grading sees ONLY the Item, its rubric, and the learner's Response (§4.2)."""

    model_config = ConfigDict(extra="forbid")

    item: InterpretationItem
    response_text: str = Field(min_length=1)


_GRADER_AGENT: Agent[RubricGradingDeps, RubricGradeOutput] = Agent(
    output_type=RubricGradeOutput,
    deps_type=RubricGradingDeps,
    system_prompt=load_grader_prompt(),
)


def _format_grading_prompt(item: InterpretationItem, response_text: str) -> str:
    rubric_lines = "\n".join(f"- {c.criterion_id} (max {c.max_points} pts): {c.description}" for c in item.rubric)
    return (
        f"Question:\n{item.prompt}\n\n"
        f"Filing / Data Excerpt:\n{item.artifact_excerpt}\n\n"
        f"Rubric Criteria:\n{rubric_lines}\n\n"
        f"Learner Response:\n{response_text}\n\n"
        "Return structured criterion_scores covering every criterion_id plus a one-line overall justification."
    )


class ModelRubricGrader:
    """Implements RubricGraderPort via ModelPort(call_site='rubric_grading') with full SQL model_calls logging."""

    def __init__(self, model_port: ModelPort) -> None:
        self._model_port = model_port

    def grade_interpretation(
        self,
        *,
        item: InterpretationItem,
        response_text: str,
        session_id: SessionId | None = None,
    ) -> RubricGradeOutput:
        deps = RubricGradingDeps(item=item, response_text=response_text)
        result = self._model_port.run_structured(
            agent=_GRADER_AGENT,
            user_prompt=_format_grading_prompt(item, response_text),
            deps=deps,
            call_site="rubric_grading",
            prompt_version=GRADER_PROMPT_VERSION,
            session_id=session_id,
        )
        return result.output
