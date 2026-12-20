"""5-call-site LithosAI model routing configuration resolved strictly from explicit env vars (§6.1)."""

from __future__ import annotations

import os
from dataclasses import dataclass
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

from core.domain.retrieval import ReasoningEffort

CallSite = Literal["tutor", "tutor_deep", "check_grading", "rubric_grading", "item_generation"]
ProviderKind = Literal["offline", "openai", "vercel_gateway", "lithos", "moonshotai"]

LITHOS_FLASH_ULTRA = "deepseek-ai/DeepSeek-V4.1-Flash-ultra"
LITHOS_FLASH_FAST = "deepseek-ai/DeepSeek-V4.1-Flash-fast"
LITHOS_FLASH_STD = "deepseek-ai/DeepSeek-V4.1-Flash"
LITHOS_KIMI_PRO_ULTRA = "moonshotai/Kimi-K3.1-Pro-ultra"
DEFAULT_LITHOS_BASE_URL = "https://api.lithosai.cloud/v1"
DEFAULT_MOONSHOT_BASE_URL = "https://api.moonshot.ai/v1"
DEFAULT_GATEWAY_BASE_URL = "https://ai-gateway.vercel.sh/v1"
_VALID_EFFORTS: frozenset[str] = frozenset({"none", "low", "medium", "high", "max"})


class ModelSiteConfig(BaseModel):
    """Configuration for a single model call-site."""

    model_config = ConfigDict(extra="forbid")

    provider: ProviderKind
    model_id: str = Field(min_length=1)
    temperature: float | None = Field(default=None, ge=0.0, le=2.0)
    base_url: str | None = None
    api_key_env: str | None = None
    max_tokens: int | None = Field(default=None, ge=16)
    timeout_s: float = Field(default=30.0, gt=0.0)
    reasoning_effort: ReasoningEffort | None = None


def _env_first(names: tuple[str, ...]) -> str:
    for name in names:
        raw = os.getenv(name, "").strip()
        if raw:
            return raw
    return ""


def _read_effort(prefixes: tuple[str, ...], default: ReasoningEffort | None) -> ReasoningEffort | None:
    raw = _env_first(tuple(f"{p}_REASONING_EFFORT" for p in prefixes)).lower()
    return raw if raw in _VALID_EFFORTS else default  # type: ignore[return-value]


def _lithos_site(model_id: str, **kw: Any) -> ModelSiteConfig:
    has_primary = bool(os.getenv("LITHOSAI_API_KEY"))
    key_env = "LITHOSAI_API_KEY" if has_primary or not os.getenv("LITHOS_API_KEY") else "LITHOS_API_KEY"
    base_url = os.getenv("LITHOSAI_BASE_URL") or os.getenv("LITHOS_BASE_URL") or DEFAULT_LITHOS_BASE_URL
    return ModelSiteConfig(
        provider="lithos",
        model_id=model_id,
        base_url=base_url,
        api_key_env=key_env,
        **kw,
    )


def _moonshot_site(model_id: str, **kw: Any) -> ModelSiteConfig:
    base_url = os.getenv("MOONSHOTAI_BASE_URL") or DEFAULT_MOONSHOT_BASE_URL
    return ModelSiteConfig(
        provider="moonshotai",
        model_id=model_id,
        base_url=base_url,
        api_key_env="MOONSHOTAI_API_KEY",
        **kw,
    )


def _gateway_site(model_id: str, **kw: Any) -> ModelSiteConfig:
    key_env = "VERCEL_AI_GATEWAY_API_KEY" if os.getenv("VERCEL_AI_GATEWAY_API_KEY") else "AI_GATEWAY_API_KEY"
    base_url = os.getenv("VERCEL_AI_GATEWAY_BASE_URL") or DEFAULT_GATEWAY_BASE_URL
    return ModelSiteConfig(
        provider="vercel_gateway",
        model_id=model_id,
        base_url=base_url,
        api_key_env=key_env,
        **kw,
    )


def parse_prefixed_site(raw: str, *, limits: dict[str, Any], default_model: str) -> ModelSiteConfig | None:
    """Parse an explicit `<provider>:<model_id>` string into a ModelSiteConfig."""
    if ":" not in raw:
        return None
    prefix, model_id = raw.split(":", 1)
    p, m = prefix.strip().lower(), model_id.strip()
    if p == "offline":
        return ModelSiteConfig(provider="offline", model_id=m or f"offline/{default_model}", temperature=0.0, **limits)
    if p in ("lithos", "lithosai"):
        return _lithos_site(m or default_model, **limits)
    if p in ("moonshotai", "moonshot"):
        return _moonshot_site(m or default_model, **limits)
    if p == "openai":
        return ModelSiteConfig(provider="openai", model_id=m or default_model, api_key_env="OPENAI_API_KEY", **limits)
    if p == "vercel_gateway":
        return _gateway_site(m or default_model, **limits)
    return None


@dataclass(frozen=True)
class _SiteSpec:
    model_envs: tuple[str, ...]
    prefixes: tuple[str, ...]
    lithos_model: str
    offline_id: str
    max_tokens: int
    timeout_s: float
    effort: ReasoningEffort


_SITE_SPECS: dict[CallSite, _SiteSpec] = {
    "tutor": _SiteSpec(
        ("TUTOR_MODEL",), ("TUTOR",), LITHOS_FLASH_ULTRA, "offline/diversified-tutor-v2", 1600, 25.0, "none"
    ),
    "tutor_deep": _SiteSpec(
        ("TUTOR_DEEP_MODEL",),
        ("TUTOR_DEEP",),
        LITHOS_FLASH_ULTRA,
        "offline/diversified-tutor-deep-v2",
        4096,
        45.0,
        "low",
    ),
    "check_grading": _SiteSpec(
        ("CHECK_GRADING_MODEL", "GRADING_MODEL"),
        ("CHECK_GRADING", "GRADING"),
        LITHOS_FLASH_ULTRA,
        "offline/check-grader-v1",
        300,
        15.0,
        "none",
    ),
    "rubric_grading": _SiteSpec(
        ("RUBRIC_GRADING_MODEL", "GRADING_MODEL"),
        ("RUBRIC_GRADING", "GRADING"),
        LITHOS_FLASH_ULTRA,
        "offline/rubric-grader-v1",
        4096,
        45.0,
        "low",
    ),
    "item_generation": _SiteSpec(
        ("ITEM_GEN_MODEL",), ("ITEM_GEN",), LITHOS_KIMI_PRO_ULTRA, "offline/item-gen-v1", 6000, 90.0, "low"
    ),
}


def _resolve_site(spec: _SiteSpec) -> ModelSiteConfig:
    """Resolve one call-site config from explicit env config only (zero implicit API-key sniffing)."""
    raw_max = _env_first(tuple(f"{p}_MAX_TOKENS" for p in spec.prefixes))
    raw_timeout = _env_first(tuple(f"{p}_TIMEOUT_S" for p in spec.prefixes))
    limits: dict[str, Any] = {
        "max_tokens": int(raw_max) if raw_max else spec.max_tokens,
        "timeout_s": float(raw_timeout) if raw_timeout else spec.timeout_s,
        "reasoning_effort": _read_effort(spec.prefixes, spec.effort),
    }
    if os.getenv("RAGBOT_OFFLINE", "").strip().lower() in {"1", "true", "yes"}:
        return ModelSiteConfig(provider="offline", model_id=spec.offline_id, temperature=0.0, **limits)

    raw = _env_first(spec.model_envs)
    if raw:
        parsed = parse_prefixed_site(raw, limits=limits, default_model=spec.lithos_model)
        if parsed is not None:
            return parsed
        if ":" in raw:
            raise ValueError(f"{spec.model_envs[0]}={raw!r} has an unknown provider prefix.")

    provider = os.getenv("RAGBOT_PROVIDER", "").strip().lower()
    if provider in ("lithos", "lithosai"):
        return _lithos_site(raw or spec.lithos_model, **limits)
    if provider in ("moonshotai", "moonshot"):
        return _moonshot_site(raw or "kimi-k3-thinking", **limits)
    if provider == "openai":
        return ModelSiteConfig(provider="openai", model_id=raw or "gpt-4o-mini", api_key_env="OPENAI_API_KEY", **limits)
    if provider == "vercel_gateway":
        return _gateway_site(raw or "openai/gpt-4o-mini", **limits)
    if provider and provider != "offline":
        raise ValueError(f"Unsupported RAGBOT_PROVIDER={provider!r}.")
    if raw:
        raise ValueError(f"{spec.model_envs[0]}={raw!r} requires an explicit provider prefix or valid RAGBOT_PROVIDER.")
    return ModelSiteConfig(provider="offline", model_id=spec.offline_id, temperature=0.0, **limits)


def _resolve_fallback_model() -> ModelSiteConfig | None:
    if os.getenv("RAGBOT_OFFLINE", "").strip().lower() in {"1", "true", "yes"}:
        return None
    raw = os.getenv("FALLBACK_MODEL", "").strip()
    if not raw:
        return None
    parsed = parse_prefixed_site(raw, limits={"timeout_s": 30.0}, default_model="gpt-4o-mini")
    if parsed is not None:
        return parsed
    raise ValueError(
        f"FALLBACK_MODEL={raw!r} must include an explicit provider prefix "
        "(e.g. 'openai:gpt-4o-mini', 'vercel_gateway:openai/gpt-4o-mini', 'moonshotai:kimi-k3-thinking')."
    )


class ModelRoutingConfig(BaseModel):
    """5-call-site model routing matrix (tutor, tutor_deep, check_grading, rubric_grading, item_generation)."""

    model_config = ConfigDict(extra="forbid")

    tutor: ModelSiteConfig
    tutor_deep: ModelSiteConfig
    check_grading: ModelSiteConfig
    rubric_grading: ModelSiteConfig
    item_generation: ModelSiteConfig
    fallback_model: ModelSiteConfig | None = None

    def all_sites(self) -> tuple[ModelSiteConfig, ...]:
        return (self.tutor, self.tutor_deep, self.check_grading, self.rubric_grading, self.item_generation)

    @classmethod
    def from_env(cls) -> ModelRoutingConfig:
        cfg = cls(
            tutor=_resolve_site(_SITE_SPECS["tutor"]),
            tutor_deep=_resolve_site(_SITE_SPECS["tutor_deep"]),
            check_grading=_resolve_site(_SITE_SPECS["check_grading"]),
            rubric_grading=_resolve_site(_SITE_SPECS["rubric_grading"]),
            item_generation=_resolve_site(_SITE_SPECS["item_generation"]),
            fallback_model=_resolve_fallback_model(),
        )
        production = os.getenv("VERCEL_ENV", "").strip() == "production"
        allow_offline = os.getenv("DIVERSIFIED_ALLOW_OFFLINE_DEFAULTS", "").strip() == "1"
        if production and not allow_offline and any(site.provider == "offline" for site in cfg.all_sites()):
            raise RuntimeError(
                "Production refuses to boot with offline model defaults. "
                "Configure RAGBOT_PROVIDER=lithosai or explicit provider:model env vars and API keys."
            )
        return cfg

    @classmethod
    def offline_defaults(cls) -> ModelRoutingConfig:
        return cls(
            tutor=ModelSiteConfig(provider="offline", model_id="offline/diversified-tutor-v2", temperature=0.0),
            tutor_deep=ModelSiteConfig(
                provider="offline", model_id="offline/diversified-tutor-deep-v2", temperature=0.0
            ),
            check_grading=ModelSiteConfig(provider="offline", model_id="offline/check-grader-v1", temperature=0.0),
            rubric_grading=ModelSiteConfig(provider="offline", model_id="offline/rubric-grader-v1", temperature=0.0),
            item_generation=ModelSiteConfig(provider="offline", model_id="offline/item-gen-v1", temperature=0.0),
        )

    def for_site(self, call_site: CallSite) -> ModelSiteConfig:
        return getattr(self, call_site)
