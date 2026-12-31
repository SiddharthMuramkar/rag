"""The classroom tutor: one Pydantic AI agent, two small tools, and a check that repairs replies instead of retrying."""

from __future__ import annotations

from pydantic_ai import Agent, ModelRetry, NativeOutput, RunContext

from classroom.context import list_passages
from classroom.deps import ClassroomDeps
from classroom.maths import CALCULATOR_HELP, work_out_sum
from classroom.models import RoutineTutorOutput, TutorAnswer
from classroom.repair import repair_answer

classroom_tutor: Agent[ClassroomDeps, RoutineTutorOutput] = Agent(
    model=None,
    name="classroom_tutor",
    deps_type=ClassroomDeps,
    output_type=NativeOutput(RoutineTutorOutput, strict=True),
    retries=1,
)


@classroom_tutor.instructions
def _instructions(ctx: RunContext[ClassroomDeps]) -> str:
    return ctx.deps.instructions


@classroom_tutor.tool(strict=True)
def look_up(ctx: RunContext[ClassroomDeps], question: str) -> str:
    """Search the professor's lectures. Rarely needed: the best passages are already in the turn."""
    found = ctx.deps.search(question)
    ctx.deps.passages.update({p.source.chunk_id: p for p in found})
    if not found:
        return "The lectures have nothing on this. Say so if it matters, and don't guess."
    return list_passages(found)


@classroom_tutor.tool_plain(strict=True, description=CALCULATOR_HELP)
def work_out(sum: str) -> str:
    """Work out one sum exactly."""
    return work_out_sum(sum)


@classroom_tutor.output_validator
def _repair(ctx: RunContext[ClassroomDeps], answer: RoutineTutorOutput) -> RoutineTutorOutput:
    if ctx.partial_output:
        return answer
    facts = ctx.deps.facts
    repaired = repair_answer(
        TutorAnswer(
            moves=answer.moves,
            say=answer.say,
            picture=answer.picture,
            next_questions=answer.next_questions,
            cited_chunk_ids=answer.cited_chunk_ids,
        ),
        scene=facts.step.scene,
        limit=facts.route.word_limit,
        asked=facts.message,
        pictures=[picture.ref for picture in facts.pictures],
        passages=ctx.deps.passages,
    )
    if not repaired.say:
        raise ModelRetry("`say` had no words in it. Answer the learner in 2 to 4 short sentences.")
    return RoutineTutorOutput(
        moves=repaired.moves,
        say=repaired.say,
        picture=repaired.picture,
        next_questions=repaired.next_questions,
        cited_chunk_ids=repaired.cited_chunk_ids,
    )
