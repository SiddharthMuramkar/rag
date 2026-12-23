"""The only place that imports an AI provider's library."""

from core.lazy_exports import lazy_exports

__getattr__, __all__ = lazy_exports(
    __name__, globals(), {"agent.adapters.pydantic_ai_adapter": "PydanticAIModelAdapter"}
)
