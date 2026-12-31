"""Sibling breakdown tutor agent emitting BreakdownTutorOutput with Layer 5 repair and graceful fallback."""

from __future__ import annotations

from pydantic_ai import Agent, NativeOutput, RunContext

from classroom.breakdown_repair import validate_and_repair_breakdown
from classroom.context import list_passages
from classroom.deps import ClassroomDeps
from classroom.maths import CALCULATOR_HELP, work_out_sum
from core.domain.scene_breakdown import BreakdownTutorOutput

breakdown_tutor: Agent[ClassroomDeps, BreakdownTutorOutput] = Agent(
    model=None,
    name="breakdown_tutor",
    deps_type=ClassroomDeps,
    output_type=NativeOutput(BreakdownTutorOutput, strict=True),
    retries=1,
)


@breakdown_tutor.instructions
def _instructions(ctx: RunContext[ClassroomDeps]) -> str:
    return ctx.deps.instructions


@breakdown_tutor.tool(strict=True)
def look_up(ctx: RunContext[ClassroomDeps], question: str) -> str:
    """Search the professor's lectures when the current page lacks a needed fact."""
    found = ctx.deps.search(question)
    ctx.deps.passages.update({p.source.chunk_id: p for p in found})
    if not found:
        return "The lectures have nothing on this. Say so if it matters, and don't guess."
    return list_passages(found)


@breakdown_tutor.tool(strict=True, description=CALCULATOR_HELP)
def work_out(ctx: RunContext[ClassroomDeps], sum: str) -> str:
    """Work out one sum exactly and record the result for Layer 4 grounding."""
    result = work_out_sum(sum)
    ctx.deps.record_worked_output(result)
    return result


@breakdown_tutor.output_validator
def _validate_and_repair(ctx: RunContext[ClassroomDeps], answer: BreakdownTutorOutput) -> BreakdownTutorOutput:
    if ctx.partial_output:
        return answer
    return validate_and_repair_breakdown(answer, deps=ctx.deps, retry=ctx.retry)
