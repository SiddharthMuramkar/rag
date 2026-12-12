"""Logfire tracing for ``ask()``, ``ingest()``, the Pydantic AI agents and the course flow.

- ``configure_logfire`` runs once, in the CLI entry point, before any span is opened.
  With no Logfire credential in the environment, or in offline mode, it sets
  ``send_to_logfire=False``, so nothing leaves the machine. With a credential in live mode it
  sets ``send_to_logfire=True`` and the SDK reads the credential from the environment itself.
  Console output is off, so ``ragbot ask`` prints the answer and nothing else.
- It also instruments every Pydantic AI agent (``logfire.instrument_pydantic_ai()``), once per
  process: agent runs, model requests and tool calls become spans under the same scrubbing.
- The course span helpers return the standard attribute dict for each course span, so every
  caller names the attributes the same way.
"""

from __future__ import annotations

from typing import Any, Literal

import logfire
from logfire import ScrubbingOptions, ScrubMatch

from ragbot.config import LITHOSAI_MODEL, VERCEL_DEFAULT_MODEL, Settings

# Corpus Chunk IDs are not secrets, but the default scrubber redacts any value that contains
# a word such as 'session' or 'auth'. A slide named Session2A.md would reach Logfire as
# "[Scrubbed due to 'Session']". Only the attributes (and the JSON keys inside agent outputs)
# that carry Chunk, lesson or step IDs are exempt. Everything else keeps the default redaction.
CHUNK_ID_ATTRIBUTES = frozenset(
    {
        # retrieval spans
        "dense_ids",
        "sparse_ids",
        "fused_ids",
        "input_ids",
        "reranked_ids",
        # agent outputs and course records (snake_case)
        "chunk_id",
        "source_chunk_id",
        "source_chunk_ids",
        "lesson_id",
        "step_id",
        # A2UI widget props in the widget agent's output (camelCase)
        "chunkId",
        "sourceChunkId",
        "sourceChunkIds",
        # course span attributes (SPEC 3.5)
        "lesson.id",
        "step.id",
        # course and pedagogy span attributes (v2 SPEC 3.4)
        "course.slug",
        "pedagogy.action",
        "pedagogy.adapted_widget",
        "adaptive.widget",
        "adaptive.angle",
    }
)

# Set once ``logfire.instrument_pydantic_ai()`` has run in this process. A test may reset it.
_pydantic_ai_instrumented = False


def configure_logfire(settings: Settings) -> None:
    logfire.configure(
        send_to_logfire=settings.logfire_token_present and not settings.offline,
        console=False,
        service_name="ragbot",
        scrubbing=scrubbing_policy(),
    )
    instrument_pydantic_ai()


def instrument_pydantic_ai() -> bool:
    """Instrument every Pydantic AI agent, once per process. True when this call did it.

    The instrumentation reads Logfire's tracer provider through a proxy, so a later
    ``logfire.configure`` (a test's ``capfire``, say) still receives the agent spans.
    """
    global _pydantic_ai_instrumented
    if _pydantic_ai_instrumented:
        return False
    logfire.instrument_pydantic_ai()
    _pydantic_ai_instrumented = True
    return True


def scrubbing_policy() -> ScrubbingOptions:
    return ScrubbingOptions(callback=_keep_chunk_ids)


def _keep_chunk_ids(match: ScrubMatch) -> Any:
    """Return the value unchanged for Chunk ID attributes, None (redact) for everything else."""
    if any(part in CHUNK_ID_ATTRIBUTES for part in match.path):
        return match.value
    return None


# List rates per 1M tokens across LithosAI and Vercel AI Gateway models. Cost is an estimate for
# the trace, not an invoice.
MODEL_RATES_PER_MILLION_USD: dict[str, dict[str, float]] = {
    LITHOSAI_MODEL: {"input": 0.15, "cached_input": 0.003, "output": 0.60},
    VERCEL_DEFAULT_MODEL: {"input": 0.15, "cached_input": 0.003, "output": 0.60},
    "google/gemini-2.5-flash": {"input": 0.30, "cached_input": 0.03, "output": 2.50},
    "google/gemini-2.5-flash-lite": {"input": 0.10, "cached_input": 0.01, "output": 0.40},
    "openai/gpt-5-mini": {"input": 0.25, "cached_input": 0.025, "output": 2.00},
    "anthropic/claude-haiku-4.5": {"input": 1.00, "cached_input": 0.10, "output": 5.00},
}
LITHOSAI_RATES_PER_MILLION_USD: dict[str, dict[str, float]] = MODEL_RATES_PER_MILLION_USD


def instrument_llm(client: Any) -> Any:
    """Wrap one OpenAI-compatible client so each request is a span. Returns the same client."""
    logfire.instrument_openai(client)
    return client


def estimate_cost_usd(model: str, *, input_tokens: int, cached_input_tokens: int, output_tokens: int) -> float | None:
    """Estimated USD for one call, or None when the model's rates are not in the table."""
    rates = MODEL_RATES_PER_MILLION_USD.get(model)
    if rates is None:
        return None
    uncached_input = max(0, input_tokens - cached_input_tokens)
    spend = (
        uncached_input * rates["input"] + cached_input_tokens * rates["cached_input"] + output_tokens * rates["output"]
    )
    return spend / 1_000_000


# ---------------------------------------------------------------------------------------------------
# Course spans (SPEC 3.5): one name and one attribute set per span, used by the course service
# ---------------------------------------------------------------------------------------------------

BackendMode = Literal["offline", "live"]

COURSE_TURN_SPAN = "course.turn"
COURSE_ASSESSMENT_GENERATE_SPAN = "course.assessment.generate"
COURSE_ASSESSMENT_GRADE_SPAN = "course.assessment.grade"
ADAPTIVE_WIDGET_SPAN = "course.adaptive_widget"
COURSE_JOURNEY_SPAN = "course.journey"


def backend_mode(settings: Settings) -> BackendMode:
    """The backend mode a span reports: offline (deterministic local models) or live."""
    return "offline" if settings.offline else "live"


def course_turn_attributes(
    *,
    course_slug: str,
    lesson_id: str,
    step_id: str,
    action: str,
    mode: BackendMode,
    has_widget_interaction: bool,
) -> dict[str, str | bool]:
    """The attributes of one ``course.turn`` span."""
    return {
        "course.slug": course_slug,
        "lesson.id": lesson_id,
        "step.id": step_id,
        "turn.action": action,
        "backend.mode": mode,
        "has_widget_interaction": has_widget_interaction,
    }


def assessment_generate_attributes(
    *,
    course_slug: str,
    lesson_id: str,
    question_count: int,
    postclass_sourced_count: int,
    mode: BackendMode,
) -> dict[str, str | int]:
    """The attributes of one ``course.assessment.generate`` span."""
    return {
        "course.slug": course_slug,
        "lesson.id": lesson_id,
        "question_count": question_count,
        "postclass_sourced_count": postclass_sourced_count,
        "backend.mode": mode,
    }


def assessment_grade_attributes(
    *,
    course_slug: str,
    lesson_id: str,
    score: float,
    passed: bool,
    remediation_step_count: int,
) -> dict[str, str | float | bool | int]:
    """The attributes of one ``course.assessment.grade`` span."""
    return {
        "course.slug": course_slug,
        "lesson.id": lesson_id,
        "assessment.score": score,
        "assessment.passed": passed,
        "remediation_step_count": remediation_step_count,
    }


def adaptive_widget_attributes(
    *,
    course_slug: str,
    lesson_id: str,
    step_id: str,
    previous_widget: str,
    adapted_widget: str,
    trigger: str,
    angle: str,
) -> dict[str, str]:
    """The attributes of one ``course.adaptive_widget`` span: the simpler widget a confused learner got instead of
    the step's own, what showed the confusion, and how the new widget simplifies. Never the learner's words."""
    return {
        "course.slug": course_slug,
        "lesson.id": lesson_id,
        "step.id": step_id,
        "adaptive.previous_widget": previous_widget,
        "adaptive.widget": adapted_widget,
        "adaptive.trigger": trigger,
        "adaptive.angle": angle,
    }
