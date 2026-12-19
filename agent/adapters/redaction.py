"""Redaction and truncation helpers for upstream LLM provider exception telemetry."""

from __future__ import annotations

import re

_REDACT_PATTERNS: tuple[tuple[re.Pattern[str], str], ...] = (
    # Authorization / Bearer headers or tokens
    (re.compile(r"(?i)(\bauthorization\s*[:=]\s*(?:bearer\s+)?|\bbearer\s+)[^\s,;'\"}\]]+"), r"\1[REDACTED]"),
    # Common provider API key prefixes (OpenAI, Anthropic, Pinecone, Stripe/Clerk, GitHub, Google)
    (
        re.compile(
            r"\b(?:sk-ant-[A-Za-z0-9_-]{4,}|sk-[A-Za-z0-9_-]{4,}|pcsk_[A-Za-z0-9_-]{4,}"
            r"|(?:pk|sk)_(?:live|test)_[A-Za-z0-9_-]{4,}|gh[po]_[A-Za-z0-9_]{4,}|AIza[A-Za-z0-9_-]{12,})\b"
        ),
        "[REDACTED]",
    ),
    # Header / query / JSON secret key-value pairs
    (
        re.compile(
            r"(?i)(\b(?:x-api-key|api[_-]?key|access[_-]?token|refresh[_-]?token"
            r"|client[_-]?secret|auth[_-]?token|token|secret|password|passwd)\b\s*[:=]\s*[\"']?)[^\s,;'\"&}\]]+"
        ),
        r"\1[REDACTED]",
    ),
    # Embedded URL credentials (scheme://user:pass@host)
    (re.compile(r"([a-zA-Z][a-zA-Z0-9+.-]*://[^/\s:@]+:)[^@\s/]+(@)"), r"\1[REDACTED]\2"),
)


def redact_provider_error(raw: str, *, max_chars: int = 1000) -> str:
    """Scrub secrets/tokens from upstream provider error strings and bound telemetry length."""
    cleaned = raw.replace("\r", " ").strip()
    for pattern, repl in _REDACT_PATTERNS:
        cleaned = pattern.sub(repl, cleaned)
    limit = max(16, int(max_chars))
    if len(cleaned) > limit:
        return cleaned[: limit - 3] + "..."
    return cleaned
