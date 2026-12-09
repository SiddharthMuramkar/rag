"""The Pydantic AI layer: four agents, their typed deps and outputs, the provider factory, and the
deterministic offline models.

Import the submodules directly, for example ``from ragbot.ai.agents import finance_tutor_agent``. This
package imports nothing on its own, so importing it never needs an API key and never builds a model.
"""

__all__ = ["agents", "deps", "offline_models", "provider", "schemas"]
