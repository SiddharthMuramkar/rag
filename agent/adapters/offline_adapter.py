"""Deterministic Pydantic AI FunctionModel executing real tools for zero-key dev and tests (§5.4, §6.3)."""

from __future__ import annotations

import json
from collections.abc import AsyncIterator
from typing import Any

from pydantic import BaseModel
from pydantic_ai.messages import ModelMessage, ModelResponse, TextPart, ToolCallPart, ToolReturnPart
from pydantic_ai.models.function import AgentInfo, DeltaToolCall, DeltaToolCalls, FunctionModel

from agent.adapters.offline_composer import compose_offline_turn
from agent.adapters.offline_v3 import build_offline_v3_tutor_model
from agent.formatting import resolve_widget_unit_scale
from agent.tutor import TutorDeps
from core.domain import TutorReply
from widgets.schemas.valuation_model import default_valuation_presets

_KO_FCFF_PARAMS: dict[str, Any] = {
    "base_revenue": 37266.0,
    "revenue_growth_yr1_5_pct": 5.5,
    "target_operating_margin_pct": 28.0,
    "tax_rate_pct": 25.0,
    "sales_to_capital_ratio": 1.6,
    "wacc_pct": 6.49,
    "terminal_growth_pct": 2.75,
    "terminal_roic_pct": 12.0,
    "excess_cash": 11175.0,
    "debt": 42763.0,
    "shares_outstanding": 4314.0,
    "current_market_price": 55.35,
    "unit_scale": "$ in millions",
}

_FINANCE_DEMO_BY_CONCEPT: dict[str, tuple[str, dict[str, Any]]] = {
    "concept.discounting_compounding": (
        "present_value",
        {"future_cash_flow": 120000.0, "discount_rate_pct": 8.5, "years": 10.0},
    ),
    "concept.bond_basics": (
        "price_bond",
        {"face_value": 1000.0, "coupon_rate_pct": 4.5, "maturity_years": 10, "yield_pct": 6.0},
    ),
    "concept.risk_free_rate": (
        "clean_risk_free_rate",
        {"government_bond_yield_pct": 11.5, "sovereign_default_spread_pct": 2.65},
    ),
    "concept.cost_of_equity": (
        "cost_of_equity",
        {"risk_free_rate_pct": 4.25, "beta": 0.62, "equity_risk_premium_pct": 4.33},
    ),
    "concept.wacc": (
        "wacc",
        {
            "risk_free_rate_pct": 4.25,
            "beta": 0.62,
            "equity_risk_premium_pct": 4.33,
            "pre_tax_cost_of_debt_pct": 5.2,
            "tax_rate_pct": 21.0,
            "debt_weight_pct": 15.0,
        },
    ),
    "concept.fcff_reinvestment": (
        "cash_flow_waterfall",
        {
            "revenue": 37266.0,
            "operating_margin_pct": 27.06,
            "tax_rate_pct": 25.0,
            "da_pct_of_revenue": 3.66,
            "capex_pct_of_revenue": 5.51,
            "wc_change_pct_of_revenue": 0.98,
            "unit_scale": "$ in millions",
        },
    ),
    "concept.terminal_value_gordon": ("fcff_valuation", _KO_FCFF_PARAMS),
    "concept.operating_to_equity_bridge": ("fcff_valuation", _KO_FCFF_PARAMS),
    "concept.sensitivity_and_value_drivers": ("fcff_tornado", _KO_FCFF_PARAMS),
}

_FCFF_KEYS = {k for k in _KO_FCFF_PARAMS if k != "unit_scale"}


def _find_valuation_preset(mount_props: dict[str, Any] | None, preset_id: str) -> dict[str, Any] | None:
    if mount_props and isinstance(mount_props.get("presets"), list):
        for preset in mount_props["presets"]:
            if isinstance(preset, dict) and preset.get("preset_id") == preset_id:
                return preset
    for default_preset in default_valuation_presets():
        if default_preset.preset_id == preset_id:
            return default_preset.model_dump(mode="json")
    return None


def _overlay_fcff_source(target: dict[str, Any], source: dict[str, Any]) -> None:
    for key, val in source.items():
        if key in _FCFF_KEYS and isinstance(val, (int, float)) and not isinstance(val, bool):
            target[key] = float(val)
    if isinstance(source.get("share_unit_label"), str) and source["share_unit_label"].strip():
        target["share_unit_label"] = source["share_unit_label"].strip()


def _resolve_finance_tool_call(deps: TutorDeps) -> tuple[str, dict[str, Any]] | None:
    if deps.active_concept_id == "concept.capstone_business_valuation" or deps.session.is_capstone:
        merged = dict(_KO_FCFF_PARAMS)
        mount_props: dict[str, Any] | None = None
        for mount in (*deps.beat.widgets, *deps.previous_step_mounts):
            if mount.widget == "ValuationModel":
                mount_props = mount.props
                _overlay_fcff_source(merged, mount.props)
                break
        saved = deps.widget_states.get("ValuationModel", {})
        if isinstance(saved, dict):
            switched_preset = saved.get("preset_id")
            if isinstance(switched_preset, str) and switched_preset.strip():
                matched_preset = _find_valuation_preset(mount_props, switched_preset.strip())
                if matched_preset is not None:
                    _overlay_fcff_source(merged, matched_preset)
            _overlay_fcff_source(merged, saved)
        merged["unit_scale"] = resolve_widget_unit_scale(
            "ValuationModel",
            widget_state=saved if isinstance(saved, dict) else None,
            mounts=(*deps.beat.widgets, *deps.previous_step_mounts),
        )
        if "sensitivity" in deps.beat.beat_id:
            return ("fcff_tornado", merged)
        return ("fcff_valuation", merged)
    return _FINANCE_DEMO_BY_CONCEPT.get(deps.active_concept_id)


def _extract_tool_returns(messages: list[ModelMessage]) -> dict[str, Any]:
    results: dict[str, Any] = {}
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
                results[part.tool_name] = content
    return results


def _plan_offline_round(deps: TutorDeps, messages: list[ModelMessage]) -> tuple[list[ToolCallPart], dict[str, Any]]:
    raw_returns = _extract_tool_returns(messages)
    returns = dict(raw_returns)
    if deps.prefetched is not None:
        returns.setdefault("retrieve_source", deps.prefetched.retrieve_result.model_dump(mode="json"))
        returns.setdefault("read_widget_state", deps.prefetched.widget_summary.model_dump(mode="json"))
        if not raw_returns:
            prefetch_calls: list[ToolCallPart] = []
            if deps.recommended_widget:
                prefetch_calls.append(ToolCallPart(tool_name="mount_widget", args={"widget": deps.recommended_widget}))
            finance_call = _resolve_finance_tool_call(deps)
            if finance_call is not None:
                op, params = finance_call
                prefetch_calls.append(
                    ToolCallPart(tool_name="compute_finance", args={"operation": op, "params": params})
                )
            if prefetch_calls:
                return prefetch_calls, returns
        return [], returns

    if raw_returns:
        return [], returns

    concept = deps.concept_graph.get(deps.active_concept_id)
    query_text = (
        deps.user_message.strip()
        if deps.user_action == "message" and deps.user_message.strip()
        else f"{deps.session.title} {deps.beat.title} {concept.name}"
    )
    retrieve_args: dict[str, Any] = {"text": query_text, "max_difficulty": deps.max_difficulty, "k": 3}
    if deps.active_remediation is not None:
        retrieve_args["concepts"] = [deps.active_concept_id]
    else:
        retrieve_args["session_ids"] = [deps.session.session_id]

    calls: list[ToolCallPart] = [
        ToolCallPart(tool_name="retrieve_source", args=retrieve_args),
        ToolCallPart(tool_name="read_widget_state", args={}),
    ]
    if deps.recommended_widget:
        calls.append(ToolCallPart(tool_name="mount_widget", args={"widget": deps.recommended_widget}))
    finance_call = _resolve_finance_tool_call(deps)
    if finance_call is not None:
        op, params = finance_call
        calls.append(ToolCallPart(tool_name="compute_finance", args={"operation": op, "params": params}))
    if deps.user_action in ("start", "continue", "jump_beat"):
        calls.append(
            ToolCallPart(
                tool_name="record_evidence",
                args={
                    "concept_id": deps.active_concept_id,
                    "kind": "lesson_ack",
                    "target_level": "introduced",
                    "source_id": deps.beat.beat_id,
                    "summary": f"Introduced {concept.name} in the step “{deps.beat.title}”.",
                },
            )
        )
    elif deps.check_passed is True and deps.demonstrated_concept_id:
        demo_ids: list[str] = [deps.demonstrated_concept_id]
        if (
            deps.active_remediation is None
            and deps.beat.check is not None
            and deps.beat.check.concept_id not in demo_ids
        ):
            demo_ids.append(deps.beat.check.concept_id)
        if deps.active_remediation is None and deps.beat.concept_id not in demo_ids:
            demo_ids.append(deps.beat.concept_id)
        for cid in demo_ids:
            demo = deps.concept_graph.get(cid)
            calls.append(
                ToolCallPart(
                    tool_name="record_evidence",
                    args={
                        "concept_id": demo.concept_id,
                        "kind": "beat_check",
                        "target_level": "working",
                        "source_id": deps.beat.beat_id,
                        "summary": f"Showed {demo.name} with a correct answer in the step “{deps.beat.title}”.",
                    },
                )
            )
    return calls, returns


def _compose_offline_reply(deps: TutorDeps, returns: dict[str, Any]) -> TutorReply:
    turn = compose_offline_turn(deps, returns)
    return TutorReply(
        say=turn.say,
        cited_chunk_ids=list(dict.fromkeys(ref.chunk_id for ref in turn.cited)),
        advance_suggestion=turn.advance,
    )


def build_offline_tutor_model(deps: TutorDeps) -> FunctionModel:
    """Create a deterministic FunctionModel exercising real tools and native event streaming."""
    if deps.pedagogy_version == "v2_ladder":
        return build_offline_v3_tutor_model(deps)

    def _model_fn(messages: list[ModelMessage], _info: AgentInfo) -> ModelResponse:
        calls, returns = _plan_offline_round(deps, messages)
        if calls:
            return ModelResponse(parts=calls)
        reply = _compose_offline_reply(deps, returns)
        return ModelResponse(parts=[TextPart(content=reply.model_dump_json())])

    async def _stream_fn(messages: list[ModelMessage], _info: AgentInfo) -> AsyncIterator[str | DeltaToolCalls]:
        calls, returns = _plan_offline_round(deps, messages)
        if calls:
            yield {
                idx: DeltaToolCall(name=call.tool_name, json_args=call.args_as_json_str())
                for idx, call in enumerate(calls)
            }
            return
        raw = _compose_offline_reply(deps, returns).model_dump_json()
        step = max(24, len(raw) // 4)
        for start in range(0, len(raw), step):
            yield raw[start : start + step]

    return FunctionModel(_model_fn, stream_function=_stream_fn)
