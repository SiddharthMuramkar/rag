"""Provider-isolated model adapters implementing ModelPort (§5.4)."""

from agent.adapters.offline_adapter import build_offline_tutor_model
from agent.adapters.pydantic_ai_adapter import PydanticAIModelAdapter

__all__ = ["PydanticAIModelAdapter", "build_offline_tutor_model"]
