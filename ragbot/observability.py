"""Logfire tracing for ``ask()`` and ``ingest()``.

- ``configure_logfire`` runs once, in the CLI entry point, before any span is opened.
  With no Logfire credential in the environment it sets ``send_to_logfire=False``,
  so nothing leaves the machine. With a credential it sets ``send_to_logfire=True``
  and the SDK reads the credential from the environment itself. Console output is
  off, so ``ragbot ask`` prints the answer and nothing else.
"""

from __future__ import annotations

from typing import Any

import logfire
from logfire import ScrubbingOptions, ScrubMatch

from ragbot.config import Settings

# Corpus Chunk IDs are not secrets, but the default scrubber redacts any value that contains
# a word such as 'session' or 'auth'. A slide named Session2A.md would reach Logfire as
# "[Scrubbed due to 'Session']". Only the attributes that carry Chunk IDs are exempt.
# Everything else keeps the default redaction.
CHUNK_ID_ATTRIBUTES = frozenset(
    {"dense_ids", "sparse_ids", "fused_ids", "input_ids", "reranked_ids", "chunk_id"}
)


def configure_logfire(settings: Settings) -> None:
    logfire.configure(
        send_to_logfire=settings.logfire_token_present,
        console=False,
        service_name="ragbot",
        scrubbing=scrubbing_policy(),
    )


def scrubbing_policy() -> ScrubbingOptions:
    return ScrubbingOptions(callback=_keep_chunk_ids)


def _keep_chunk_ids(match: ScrubMatch) -> Any:
    """Return the value unchanged for Chunk ID attributes, None (redact) for everything else."""
    if any(part in CHUNK_ID_ATTRIBUTES for part in match.path):
        return match.value
    return None


# LithosAI list rates per 1M tokens, from https://www.lithosai.com/pricing (DeepSeek V4.1 Flash,
# "Base" tier). The plain model ID is assumed to bill at this tier; the docs name the tier only
# for the -fast and -ultra IDs. Cost is an estimate for the trace, not an invoice.
LITHOSAI_RATES_PER_MILLION_USD: dict[str, dict[str, float]] = {
    "deepseek-ai/DeepSeek-V4.1-Flash": {"input": 0.15, "cached_input": 0.003, "output": 0.60},
}


def instrument_llm(client: Any) -> Any:
    """Wrap one OpenAI-compatible client so each request is a span. Returns the same client."""
    logfire.instrument_openai(client)
    return client


def estimate_cost_usd(
    model: str, *, input_tokens: int, cached_input_tokens: int, output_tokens: int
) -> float | None:
    """Estimated USD for one call, or None when the model's rates are not in the table."""
    rates = LITHOSAI_RATES_PER_MILLION_USD.get(model)
    if rates is None:
        return None
    uncached_input = input_tokens - cached_input_tokens
    spend = (
        uncached_input * rates["input"]
        + cached_input_tokens * rates["cached_input"]
        + output_tokens * rates["output"]
    )
    return spend / 1_000_000
