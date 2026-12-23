"""Opt-in Logfire telemetry wiring for FastAPI and Pydantic AI."""

from __future__ import annotations

import logging
import os
import sys
from collections.abc import Awaitable, Callable
from typing import Any

from fastapi import FastAPI, Request, Response

_LOGGER = logging.getLogger(__name__)
_SCRUB_PATTERNS = (
    "x-learner-id",
    "x-learner-sig",
    "x-billing-signature",
    "authorization",
    "cookie",
    "email",
    "hmac",
    "workos",
)
_CONFIGURED_SIGNATURE: tuple[str, str] | None = None
_PYDANTIC_AI_INSTRUMENTED: bool | None = None


def _resolve_logfire_token() -> str:
    return (os.getenv("LOGFIRE_TOKEN") or os.getenv("LOGFIRE_API_KEY") or "").strip()


def _should_capture_content() -> bool:
    return os.getenv("LOGFIRE_CAPTURE_CONTENT", "").strip().lower() in {"1", "true", "yes"}


def __getattr__(name: str) -> Any:
    """Offer `telemetry.logfire` without importing Logfire at startup when no token is configured."""
    if name == "logfire":
        import logfire

        return logfire
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")


def _reset_telemetry_state_for_tests() -> None:
    global _CONFIGURED_SIGNATURE, _PYDANTIC_AI_INSTRUMENTED
    _CONFIGURED_SIGNATURE = None
    _PYDANTIC_AI_INSTRUMENTED = None


def trace_model_calls() -> None:
    """Instrument Pydantic AI once a token is configured. Runs when the AI libraries load, not at startup."""
    global _PYDANTIC_AI_INSTRUMENTED
    include_content = _should_capture_content()
    if not _resolve_logfire_token() or _PYDANTIC_AI_INSTRUMENTED == include_content:
        return
    import logfire

    try:
        logfire.instrument_pydantic_ai(include_content=include_content)
        _PYDANTIC_AI_INSTRUMENTED = include_content
    except Exception:
        _LOGGER.exception("Failed to instrument Pydantic AI; continuing without model traces")


def configure_telemetry(app: FastAPI) -> bool:
    """Configure Logfire when a token is present; without one, not even the library is loaded here."""
    global _CONFIGURED_SIGNATURE

    token = _resolve_logfire_token()
    if not token:
        return False
    import logfire

    environment = (os.getenv("VERCEL_ENV") or os.getenv("LOGFIRE_ENVIRONMENT") or "development").strip()
    signature = (token, environment)
    try:
        if _CONFIGURED_SIGNATURE != signature:
            logfire.configure(
                token=token,
                send_to_logfire="if-token-present",
                console=False,
                inspect_arguments=False,
                service_name="diversified-api",
                environment=environment,
                scrubbing=logfire.ScrubbingOptions(extra_patterns=_SCRUB_PATTERNS),
            )
            _CONFIGURED_SIGNATURE = signature
    except Exception:
        _LOGGER.exception("Failed to initialize Logfire telemetry; continuing without remote tracing")
        return False
    if "pydantic_ai" in sys.modules:
        trace_model_calls()

    @app.middleware("http")
    async def _logfire_http_span(
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        with logfire.span("HTTP {method}", method=request.method) as span:
            try:
                response = await call_next(request)
            except Exception:
                route_obj = request.scope.get("route")
                span.set_attribute("http.route", getattr(route_obj, "path", request.url.path))
                span.set_attribute("http.status_code", 500)
                raise
            route_obj = request.scope.get("route")
            span.set_attribute("http.route", getattr(route_obj, "path", request.url.path))
            span.set_attribute("http.status_code", response.status_code)
            return response

    return True
