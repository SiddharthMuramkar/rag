"""Loads the AI libraries when they are first needed, always in the same order.

They take over a second to import, so the app starts without them. Python reports an import deadlock when
one thread is loading `pydantic_ai` while another starts with one of its parts, such as `pydantic_ai.messages`,
and one of the two requests fails. Code that imports a user of these libraries late calls this first.
"""

from __future__ import annotations

from importlib import import_module


def load_ai_libraries() -> None:
    """Import Pydantic AI as a whole, then our adapter with the provider SDK. Free once they are loaded."""
    import_module("pydantic_ai")
    import_module("agent.adapters.pydantic_ai_adapter")
