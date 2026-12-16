"""Deterministic offline Pydantic AI FunctionModels for isolated rubric grading and pre-test item generation (§5.4)."""

from __future__ import annotations

import re
from typing import Any
from uuid import uuid4

from pydantic_ai.messages import ModelMessage, ModelResponse, ToolCallPart
from pydantic_ai.models.function import AgentInfo, FunctionModel

_STOPWORDS = frozenset(
    {
        "about",
        "after",
        "against",
        "because",
        "below",
        "between",
        "cannot",
        "could",
        "directly",
        "explain",
        "explains",
        "from",
        "have",
        "identifies",
        "into",
        "mainly",
        "must",
        "only",
        "points",
        "shows",
        "that",
        "their",
        "there",
        "these",
        "this",
        "those",
        "using",
        "what",
        "when",
        "where",
        "which",
        "while",
        "with",
        "would",
    }
)


def _content_tokens(text: str) -> set[str]:
    words = re.findall(r"[a-z0-9]+", text.lower())
    return {w for w in words if len(w) >= 4 and w not in _STOPWORDS}


def build_offline_grader_model(deps: Any) -> FunctionModel:
    """Deterministic rubric grader executing inside Pydantic AI without touching any external provider SDK."""

    def _model_fn(_messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
        item = deps.item
        response_text = str(deps.response_text)
        resp_tokens = _content_tokens(response_text)
        resp_lower = response_text.lower()

        scores: list[dict[str, Any]] = []
        met_count = 0
        for crit in item.rubric:
            crit_tokens = _content_tokens(crit.description)
            matched = sorted(tok for tok in crit_tokens if tok in resp_tokens or tok[:5] in resp_lower)
            ratio = len(matched) / max(1, len(crit_tokens))
            if len(matched) >= 3 or ratio >= 0.25:
                pts = crit.max_points
                met_count += 1
                shown = ", ".join(matched[:4])
                just = f"Met criterion ({pts}/{crit.max_points}): response addressed {shown}."
            elif len(matched) >= 1:
                pts = max(1, crit.max_points // 2)
                shown = ", ".join(matched[:3])
                just = f"Partial credit ({pts}/{crit.max_points}): touched on {shown}, but did not fully explain: {crit.description}"
            else:
                pts = 0
                just = f"Missed criterion (0/{crit.max_points}): did not address — {crit.description}"
            scores.append(
                {
                    "criterion_id": crit.criterion_id,
                    "points_awarded": pts,
                    "max_points": crit.max_points,
                    "justification": just,
                }
            )

        total_awarded = sum(s["points_awarded"] for s in scores)
        total_max = sum(s["max_points"] for s in scores)
        if met_count == len(item.rubric):
            summary = f"Strong interpretation ({total_awarded}/{total_max} pts): addressed all {len(item.rubric)} rubric criteria."
        elif total_awarded > 0:
            summary = (
                f"Incomplete interpretation ({total_awarded}/{total_max} pts): tighten the missing criterion detail."
            )
        else:
            summary = f"Did not meet rubric ({total_awarded}/{total_max} pts): answer missed the financial mechanism in the excerpt."

        output_tool = info.output_tools[0].name
        payload = {"criterion_scores": scores, "justification": summary}
        return ModelResponse(parts=[ToolCallPart(tool_name=output_tool, args=payload)])

    return FunctionModel(_model_fn)


def build_offline_item_gen_model(deps: Any) -> FunctionModel:
    """Deterministic pre-test item generator grounded in retrieved Damodaran excerpts (always reviewed=False)."""

    def _model_fn(_messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
        objective = deps.objective
        concepts = deps.concepts
        hits = deps.hits
        count = int(deps.requested_count)
        primary = concepts[0]
        secondary = concepts[1] if len(concepts) > 1 else concepts[0]

        source_refs = [
            {
                "chunk_id": h.chunk.chunk_id,
                "source_id": h.chunk.source_id,
                "source_kind": h.chunk.source_kind,
                "locator": h.chunk.locator,
                "title": f"{h.chunk.source_kind.title()} · {h.chunk.locator}",
            }
            for h in hits[:2]
        ]
        excerpt = hits[0].chunk.text.strip()[:260] if hits else f"{primary.name}: {primary.plain_definition}"
        locator = hits[0].chunk.locator if hits else objective.objective_id

        items: list[dict[str, Any]] = []
        for idx in range(count):
            uid = uuid4().hex[:8]
            if idx % 2 == 0:
                items.append(
                    {
                        "item_id": f"item.gen_mc_{uid}",
                        "item_type": "multiple_choice",
                        "objective_id": objective.objective_id,
                        "concept_ids": list(objective.concept_ids),
                        "prompt": (
                            f"Grounded in {locator}: Which statement accurately applies {primary.name} "
                            f"to achieve this competency — {objective.description}?"
                        ),
                        "options": [
                            {"option_id": "opt_a", "label": primary.plain_definition},
                            {
                                "option_id": "opt_b",
                                "label": f"Ignore {primary.name} and rely solely on historical book numbers regardless of cash flows.",
                            },
                            {
                                "option_id": "opt_c",
                                "label": f"Replace {primary.name} with an arbitrary flat percentage so every business looks identical.",
                            },
                        ],
                        "correct_option_id": "opt_a",
                        "distractors": [
                            {
                                "option_id": "opt_b",
                                "label": f"Ignore {primary.name} and rely solely on historical book numbers regardless of cash flows.",
                                "misconception": f"Substituting backward-looking accounting conventions for {primary.name}.",
                                "remediation_concept_id": primary.concept_id,
                                "remediation_beat_id": None,
                            },
                            {
                                "option_id": "opt_c",
                                "label": f"Replace {primary.name} with an arbitrary flat percentage so every business looks identical.",
                                "misconception": f"Ignoring how {secondary.name} differentiates risk and cash flows across businesses.",
                                "remediation_concept_id": secondary.concept_id,
                                "remediation_beat_id": None,
                            },
                        ],
                        "source_refs": source_refs,
                        "reviewed": False,
                        "active": True,
                    }
                )
            else:
                items.append(
                    {
                        "item_id": f"item.gen_int_{uid}",
                        "item_type": "interpretation",
                        "objective_id": objective.objective_id,
                        "concept_ids": list(objective.concept_ids),
                        "prompt": (
                            f"Read the Damodaran curriculum excerpt below ({locator}) and explain in plain language "
                            f"how {primary.name} drives a practical financial decision."
                        ),
                        "artifact_excerpt": f"[{locator}] {excerpt}",
                        "rubric": [
                            {
                                "criterion_id": "crit_mechanism",
                                "description": f"Explains {primary.name} accurately: {primary.plain_definition}",
                                "max_points": 2,
                            },
                            {
                                "criterion_id": "crit_application",
                                "description": f"Connects {secondary.name} to the objective: {objective.description}",
                                "max_points": 2,
                            },
                        ],
                        "remediation_concept_id": primary.concept_id,
                        "source_refs": source_refs,
                        "reviewed": False,
                        "active": True,
                    }
                )

        output_tool = info.output_tools[0].name
        return ModelResponse(parts=[ToolCallPart(tool_name=output_tool, args={"items": items})])

    return FunctionModel(_model_fn)
