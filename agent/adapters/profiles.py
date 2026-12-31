"""Provider OpenAIModelProfiles and LithosAI strict JSON Schema transformer."""

from __future__ import annotations

from typing import Any

from pydantic_ai.profiles.openai import OpenAIJsonSchemaTransformer, OpenAIModelProfile


class _LithosJsonSchemaTransformer(OpenAIJsonSchemaTransformer):
    """LithosAI strict-grammar transformer rewriting Draft-2020-12 `const` -> `enum` and stripping unsupported bounds."""

    _STRIP_KEYS = frozenset({"minItems", "maxItems", "pattern"})

    def transform(self, schema: dict[str, Any]) -> dict[str, Any]:
        out = super().transform(schema)
        if "const" in out:
            val = out.pop("const")
            if "type" not in out:
                if isinstance(val, bool):
                    out["type"] = "boolean"
                elif isinstance(val, int):
                    out["type"] = "integer"
                elif isinstance(val, float):
                    out["type"] = "number"
                else:
                    out["type"] = "string"
            out["enum"] = [val]
        for key in self._STRIP_KEYS:
            out.pop(key, None)
        return out


def lithos_model_profile(*, use_lithos_transformer: bool = False) -> OpenAIModelProfile:
    """OpenAIModelProfile calibrated for LithosAI cumulative SSE usage, reasoning_content, and strict JSON."""
    transformer = _LithosJsonSchemaTransformer if use_lithos_transformer else OpenAIJsonSchemaTransformer
    return OpenAIModelProfile(
        openai_chat_streaming_repeats_usage_totals=True,
        openai_chat_thinking_field="reasoning_content",
        openai_chat_send_back_thinking_parts="field",
        supports_json_schema_output=True,
        supports_json_object_output=True,
        supports_forced_tool_choice=True,
        supports_thinking=True,
        openai_supports_reasoning=True,
        openai_supports_reasoning_effort_none=True,
        openai_chat_supports_max_reasoning_effort=True,
        json_schema_transformer=transformer,
    )


def moonshot_model_profile() -> OpenAIModelProfile:
    """OpenAIModelProfile override for first-party MoonshotAI Kimi strict JSON and tool calling."""
    return OpenAIModelProfile(
        openai_chat_thinking_field="reasoning_content",
        openai_chat_send_back_thinking_parts="field",
        supports_json_schema_output=True,
        supports_json_object_output=True,
        supports_forced_tool_choice=True,
        supports_thinking=True,
        openai_supports_reasoning=True,
        openai_chat_supports_max_reasoning_effort=True,
        json_schema_transformer=OpenAIJsonSchemaTransformer,
    )
