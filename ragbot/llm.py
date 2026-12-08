"""The one place a LithosAI client is built. Every client is traced: ask(), the slide image
describer and the eval grounding judge all come from here."""

from __future__ import annotations

from openai import OpenAI

from ragbot.config import LITHOSAI_BASE_URL
from ragbot.observability import instrument_llm


def lithosai_client(api_key: str | None) -> OpenAI:
    """An OpenAI-compatible client for LithosAI. Each request it makes is a span."""
    return instrument_llm(OpenAI(api_key=api_key, base_url=LITHOSAI_BASE_URL))
