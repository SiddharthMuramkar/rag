"""Conditional <= 600ms DeepSeek-V4.1-Flash-ultra query expander via stdlib urllib (zero provider SDKs)."""

from __future__ import annotations

import json
import logging
import os
import re
import urllib.request
from collections.abc import Callable
from typing import Any

_LOGGER = logging.getLogger(__name__)

DEFAULT_REWRITE_MODEL = "deepseek-ai/DeepSeek-V4.1-Flash-ultra"
DEFAULT_LITHOS_BASE_URL = "https://api.lithosai.cloud/v1"
DEFAULT_REWRITE_TIMEOUT_S = 0.6

_SYSTEM_PROMPT = (
    "You expand beginner finance, accounting, statistics, corporate finance, and valuation questions "
    "into 5-10 concise Damodaran course search keywords. "
    "Return ONLY space-separated keywords (no prose, no bullets, no quotes). "
    "If the question is NOT about finance, accounting, business, economics, statistics, or investing "
    "(e.g. medicine, cooking, software engineering, sports), reply ONLY with: OUT_OF_CORPUS"
)

_CLEAN_RE = re.compile(r"[^a-zA-Z0-9&/\-\s]+")


class LithosQueryRewriter:
    """Fast stdlib HTTP query expander calling LithosAI DeepSeek-V4.1-Flash-ultra (reasoning_effort='none')."""

    def __init__(
        self,
        *,
        api_key: str | None = None,
        base_url: str | None = None,
        model: str | None = None,
        timeout_s: float = DEFAULT_REWRITE_TIMEOUT_S,
        opener: Callable[[urllib.request.Request, float], Any] | None = None,
    ) -> None:
        self._api_key = (os.getenv("LITHOSAI_API_KEY", "") if api_key is None else api_key).strip()
        resolved_base = (base_url or os.getenv("LITHOSAI_BASE_URL") or DEFAULT_LITHOS_BASE_URL).strip().rstrip("/")
        self._endpoint = f"{resolved_base}/chat/completions"
        self._model = (model or os.getenv("DIVERSIFIED_REWRITE_MODEL") or DEFAULT_REWRITE_MODEL).strip()
        self._timeout_s = min(max(0.05, float(timeout_s)), DEFAULT_REWRITE_TIMEOUT_S)
        self._opener = opener or (lambda req, timeout: urllib.request.urlopen(req, timeout=timeout))

    @property
    def model_id(self) -> str:
        return f"lithos:{self._model}"

    @property
    def timeout_s(self) -> float:
        return self._timeout_s

    def __call__(self, query: str) -> str | None:
        raw = query.strip()
        if not raw or not self._api_key or os.getenv("RAGBOT_OFFLINE", "").strip() == "1":
            return None

        payload = {
            "model": self._model,
            "reasoning_effort": "none",
            "temperature": 0,
            "max_tokens": 48,
            "messages": [
                {"role": "system", "content": _SYSTEM_PROMPT},
                {"role": "user", "content": raw},
            ],
        }
        req = urllib.request.Request(
            self._endpoint,
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Authorization": f"Bearer {self._api_key}",
                "Content-Type": "application/json",
            },
            method="POST",
        )
        try:
            with self._opener(req, self._timeout_s) as resp:
                data = json.loads(resp.read().decode("utf-8"))
        except Exception:
            _LOGGER.debug("Conditional LLM query rewrite skipped after timeout/error", exc_info=True)
            return None

        choices = data.get("choices") if isinstance(data, dict) else None
        if not choices or not isinstance(choices, list):
            return None
        message = choices[0].get("message") if isinstance(choices[0], dict) else None
        content = str(message.get("content", "") if isinstance(message, dict) else "").strip()
        if not content or "OUT_OF_CORPUS" in content.upper():
            return None
        cleaned = " ".join(_CLEAN_RE.sub(" ", content).split())
        return cleaned or None


def build_llm_rewriter(*, timeout_s: float = DEFAULT_REWRITE_TIMEOUT_S) -> LithosQueryRewriter | None:
    """Return a configured LithosQueryRewriter when online and LITHOSAI_API_KEY is set, else None."""
    if os.getenv("RAGBOT_OFFLINE", "").strip() == "1":
        return None
    if os.getenv("DIVERSIFIED_LLM_REWRITE", "1").strip().lower() in {"0", "false", "off", "no"}:
        return None
    api_key = os.getenv("LITHOSAI_API_KEY", "").strip()
    if not api_key:
        return None
    return LithosQueryRewriter(api_key=api_key, timeout_s=timeout_s)
