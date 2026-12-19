"""Deterministic offline FunctionModel for Patient Tutor v3 (v2_ladder, zero live API spend, #95)."""

from __future__ import annotations

import json
from collections.abc import AsyncIterator
from typing import Any

from pydantic import BaseModel
from pydantic_ai.messages import ModelMessage, ModelResponse, TextPart, ToolCallPart, ToolReturnPart
from pydantic_ai.models.function import AgentInfo, DeltaToolCall, DeltaToolCalls, FunctionModel

from agent.adapters.excerpt_cleaning import clean_excerpt
from agent.ladder_state import get_rung
from agent.tutor_types import TutorDeps
from core.domain import GoalEvidenceUpdate, Paragraph, TutorReply
from core.loader import LESSON_STARTER_MACROS

__all__ = ["build_offline_v3_tutor_model"]

_TANGENT_HINTS = (
    "wacc",
    "discount rate",
    "cost of equity",
    "beta",
    "terminal value",
    "valuing a company",
    "dcf",
    "multiples",
    "bond yield",
    "quick preview",
)


def _extract_returns(messages: list[ModelMessage]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for msg in messages:
        for part in msg.parts:
            if isinstance(part, ToolReturnPart):
                content = part.content
                if isinstance(content, BaseModel):
                    content = content.model_dump(mode="json")
                elif isinstance(content, str):
                    try:
                        content = json.loads(content)
                    except json.JSONDecodeError:
                        pass
                out[part.tool_name] = content
    return out


def _is_tangent_question(deps: TutorDeps) -> bool:
    if deps.user_action != "message" or not deps.user_message.strip():
        return False
    lower = deps.user_message.lower()
    return any(hint in lower for hint in _TANGENT_HINTS)


def _plan_v3_offline_round(deps: TutorDeps, messages: list[ModelMessage]) -> tuple[list[ToolCallPart], dict[str, Any]]:
    returns = _extract_returns(messages)
    if returns:
        return [], returns
    calls: list[ToolCallPart] = []
    if _is_tangent_question(deps):
        calls.append(
            ToolCallPart(
                tool_name="retrieve_source",
                args={"request": {"text": deps.user_message.strip(), "preview_only": True, "k": 2}},
            )
        )
    elif deps.active_visual_snapshot is None and deps.lesson is not None and deps.lesson.rungs:
        rung = get_rung(deps.lesson, deps.active_rung)
        if rung.starter_macro in LESSON_STARTER_MACROS:
            calls.append(ToolCallPart(tool_name="show_scene", args={"request": {"macro": rung.starter_macro}}))
    return calls, returns


def _cited_ids(deps: TutorDeps, returns: dict[str, Any]) -> list[str]:
    ids: list[str] = []
    ret = returns.get("retrieve_source")
    if isinstance(ret, dict):
        for ref in ret.get("source_refs", []):
            if isinstance(ref, dict) and ref.get("chunk_id"):
                ids.append(str(ref["chunk_id"]))
    if not ids and deps.prefetched is not None:
        ids.extend(ref.chunk_id for ref in deps.prefetched.retrieve_result.source_refs[:2])
    return list(dict.fromkeys(ids))


def _proposed_goal_updates(deps: TutorDeps) -> list[GoalEvidenceUpdate]:
    if deps.lesson is None or not deps.lesson.learning_goals:
        return []
    if deps.user_action not in ("message", "answer_check") or not deps.user_message.strip():
        return []
    matching = [g for g in deps.lesson.learning_goals if g.concept_id == deps.active_concept_id]
    target = matching[0] if matching else deps.lesson.learning_goals[0]
    return [
        GoalEvidenceUpdate(
            goal_id=target.goal_id,
            status="verified",
            evidence_note=f"Learner addressed {target.statement} in their own words.",
        )
    ]


def _compose_v3_reply(deps: TutorDeps, returns: dict[str, Any]) -> TutorReply:
    concept = deps.concept_graph.get(deps.active_concept_id)
    rung = get_rung(deps.lesson, deps.active_rung) if deps.lesson is not None and deps.lesson.rungs else None
    cited = _cited_ids(deps, returns)
    paragraphs: list[Paragraph] = []

    if deps.needs_reassembly and deps.reassembly_statement:
        paragraphs.append(Paragraph(text=deps.reassembly_statement, terms=[concept.concept_id]))

    if "retrieve_source" in returns and _is_tangent_question(deps):
        ret = returns["retrieve_source"]
        hits = ret.get("hits", []) if isinstance(ret, dict) else []
        snippet = clean_excerpt(str(hits[0].get("text", ""))) if hits and isinstance(hits[0], dict) else ""
        preview = snippet or "That topic comes up later in the course once we build the full valuation toolkit."
        ret_point = str(ret.get("return_point") or f"{deps.session.title} · Step {deps.active_rung}")
        paragraphs.append(Paragraph(text=f"Here is a brief preview from a later lesson: {preview}", terms=[]))
        paragraphs.append(
            Paragraph(
                text=f"Whenever you're ready, we can jump right back to {ret_point} and finish {concept.name}.",
                terms=[concept.concept_id],
            )
        )
        return TutorReply(say=paragraphs, cited_chunk_ids=cited, advance_suggestion=False)

    if deps.ladder_phase == "wrap_up":
        closing = (
            "You've reached the end of this lesson. Take the short test whenever you feel ready, "
            "or revisit any earlier step first."
            if deps.session.has_test
            else "You've reached the end of this lesson and can move on to the next lesson whenever you're ready."
        )
        paragraphs.append(Paragraph(text=closing, terms=[concept.concept_id]))
        return TutorReply(say=paragraphs, cited_chunk_ids=cited, advance_suggestion=False)

    if deps.ladder_phase == "practice" and deps.active_practice is not None:
        if deps.check_passed is True:
            paragraphs.append(Paragraph(text="Nice work on that practice check. Let's try one more fresh scenario."))
        elif deps.check_passed is False:
            paragraphs.append(Paragraph(text="Good attempt — let's look closely at what moves first and try another."))
        paragraphs.append(Paragraph(text=deps.active_practice.prompt, terms=[deps.active_practice.concept_id]))
        return TutorReply(
            say=paragraphs,
            cited_chunk_ids=cited,
            advance_suggestion=False,
            goal_evidence_updates=_proposed_goal_updates(deps),
        )

    title = rung.title if rung is not None else concept.name
    summary = rung.summary if rung is not None else concept.plain_definition
    question = rung.guiding_question if rung is not None else f"How would you explain {concept.name} in plain words?"
    paragraphs.append(Paragraph(text=f"{title}: {summary}", terms=[concept.concept_id]))
    if deps.use_deep_tutor or deps.ladder_command == "dig_deeper":
        paragraphs.append(
            Paragraph(
                text=(
                    f"Going one layer deeper on {concept.name}: {concept.plain_definition} "
                    "Explore the picture beside the chat to see how each number changes the outcome."
                ),
                terms=[concept.concept_id],
            )
        )
    paragraphs.append(Paragraph(text=question, terms=[concept.concept_id]))
    return TutorReply(
        say=paragraphs,
        cited_chunk_ids=cited,
        advance_suggestion=(deps.user_action == "message"),
        goal_evidence_updates=_proposed_goal_updates(deps),
    )


def build_offline_v3_tutor_model(deps: TutorDeps) -> FunctionModel:
    """Create a deterministic FunctionModel exercising Tutor v3 strict tools and streaming."""

    def _model_fn(messages: list[ModelMessage], _info: AgentInfo) -> ModelResponse:
        calls, returns = _plan_v3_offline_round(deps, messages)
        if calls:
            return ModelResponse(parts=calls)
        return ModelResponse(parts=[TextPart(content=_compose_v3_reply(deps, returns).model_dump_json())])

    async def _stream_fn(messages: list[ModelMessage], _info: AgentInfo) -> AsyncIterator[str | DeltaToolCalls]:
        calls, returns = _plan_v3_offline_round(deps, messages)
        if calls:
            yield {
                idx: DeltaToolCall(name=call.tool_name, json_args=call.args_as_json_str())
                for idx, call in enumerate(calls)
            }
            return
        raw = _compose_v3_reply(deps, returns).model_dump_json()
        step = max(24, len(raw) // 4)
        for start in range(0, len(raw), step):
            yield raw[start : start + step]

    return FunctionModel(_model_fn, stream_function=_stream_fn)
