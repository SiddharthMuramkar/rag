"""Configuration: provider keys, index naming, the monthly embed-token budget, and the run mode.

Keys come from git-ignored ``.env.local`` and ``.env`` at the repo root, or from the process
environment (``os.environ > .env.local > .env``). ``Settings.from_env`` takes an explicit mapping
so tests never depend on the real environment.

Offline mode (``RAGBOT_OFFLINE=1``) runs on deterministic local models and needs no
provider key, so ``require_keys`` lets it through. Live-only operations (ingest) ask
for the strict check with ``require_keys(settings, allow_offline=False)``.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal, cast, get_args

from dotenv import load_dotenv

REPO_ROOT = Path(__file__).resolve().parents[1]
ENV_FILE = REPO_ROOT / ".env"
ENV_LOCAL_FILE = REPO_ROOT / ".env.local"

PINECONE_KEY = "PINECONE_API_KEY"
LITHOSAI_KEY = "LITHOSAI_API_KEY"
REQUIRED_KEYS = (PINECONE_KEY, LITHOSAI_KEY)
AI_GATEWAY_KEY = "AI_GATEWAY_API_KEY"
VERCEL_AI_GATEWAY_KEY = "VERCEL_AI_GATEWAY_API_KEY"
VERCEL_OIDC_TOKEN_KEY = "VERCEL_OIDC_TOKEN"
AI_GATEWAY_KEY_ENVS = (AI_GATEWAY_KEY, VERCEL_AI_GATEWAY_KEY, VERCEL_OIDC_TOKEN_KEY)
VERCEL_AI_GATEWAY_BASE_URL = "https://ai-gateway.vercel.sh/v1"
AI_GATEWAY_BASE_URL_ENV = "AI_GATEWAY_BASE_URL"
VERCEL_DEFAULT_MODEL = "deepseek/deepseek-v4.1-flash"

PROVIDER_ENV = "RAGBOT_PROVIDER"
ProviderChoice = Literal["auto", "vercel", "lithosai"]
LiveProvider = Literal["vercel", "lithosai"]
PROVIDER_CHOICES: tuple[ProviderChoice, ...] = get_args(ProviderChoice)

TUTOR_MODEL_ENV = "RAGBOT_TUTOR_MODEL"
WIDGET_MODEL_ENV = "RAGBOT_WIDGET_MODEL"
ASSESSMENT_MODEL_ENV = "RAGBOT_ASSESSMENT_MODEL"
JUDGE_MODEL_ENV = "RAGBOT_JUDGE_MODEL"
FALLBACK_MODELS_ENV = "RAGBOT_FALLBACK_MODELS"
PARALLEL_WIDGETS_ENV = "RAGBOT_PARALLEL_WIDGETS"

# Either variable is a Logfire credential the SDK would send with. Only presence is recorded.
LOGFIRE_CREDENTIAL_ENVS = ("LOGFIRE_TOKEN", "LOGFIRE_API_KEY")

BUDGET_ENV = "RAGBOT_MONTHLY_EMBED_TOKEN_BUDGET"
DEFAULT_MONTHLY_EMBED_TOKEN_BUDGET = 10_000_000  # owner-approved paid spend ceiling per model

# The LithosAI model. It answers questions, describes slide images, and judges eval answers unless
# RAGBOT_ANSWER_MODEL names another. The one place this string is written.
LITHOSAI_MODEL = "deepseek-ai/DeepSeek-V4.1-Flash"
ANSWER_MODEL_ENV = "RAGBOT_ANSWER_MODEL"
DEFAULT_ANSWER_MODEL = LITHOSAI_MODEL
CANDIDATES_ENV = "RAGBOT_CANDIDATES"
DEFAULT_CANDIDATES = 50  # hybrid candidates kept after fusion
TOP_N_ENV = "RAGBOT_TOP_N"
DEFAULT_TOP_N = 8  # fused candidates passed to generation
LITHOSAI_BASE_URL = "https://api.lithosai.cloud/v1"
RERANK_MODEL = "bge-reranker-v2-m3"  # hosted by Pinecone; one call per question
MAX_RERANK_DOCUMENTS = 100  # bge-reranker-v2-m3 accepts at most 100 documents per request

INDEX_NAME = "ragbot-course"
NAMESPACE = "course"
CLOUD = "aws"
REGION = "us-east-1"

IMAGE_CACHE_PATH = REPO_ROOT / ".ragbot-cache" / "image-descriptions.jsonl"

# Offline mode: deterministic local models and retrieval, no provider key and no network call.
OFFLINE_ENV = "RAGBOT_OFFLINE"
TRUTHY_VALUES = frozenset({"1", "true", "yes", "on"})  # compared case-insensitively, after stripping
# Optional SQLite file for course progress. Unset or blank: the API is stateless.
STATE_DB_ENV = "RAGBOT_STATE_DB"
# Optional Postgres database for course progress (live only; it wins over RAGBOT_STATE_DB). Never in a repr.
DATABASE_URL_ENV = "DATABASE_URL"
# The secret the Next.js BFF signs X-Learner-Id with (HMAC-SHA256). Set live, FastAPI trusts only signed ids.
BFF_HMAC_SECRET_ENV = "RAGBOT_BFF_HMAC_SECRET"


class MissingKeyError(RuntimeError):
    """A required provider key is absent. The message names every missing key."""


@dataclass(frozen=True)
class Settings:
    pinecone_api_key: str | None = field(default=None, repr=False)
    lithosai_api_key: str | None = field(default=None, repr=False)
    index_name: str = INDEX_NAME
    namespace: str = NAMESPACE
    cloud: str = CLOUD
    region: str = REGION
    monthly_embed_token_budget: int = DEFAULT_MONTHLY_EMBED_TOKEN_BUDGET
    answer_model: str = DEFAULT_ANSWER_MODEL
    candidates: int = DEFAULT_CANDIDATES
    top_n: int = DEFAULT_TOP_N
    logfire_token_present: bool = False  # True when a Logfire credential is set. The value is never kept.
    offline: bool = False  # RAGBOT_OFFLINE: deterministic offline models; no provider key is needed
    state_db_path: Path | None = None  # RAGBOT_STATE_DB: SQLite file for course progress; None is stateless
    database_url: str | None = field(default=None, repr=False)  # DATABASE_URL: Postgres course progress (live)
    bff_hmac_secret: str | None = field(default=None, repr=False)  # RAGBOT_BFF_HMAC_SECRET: signs X-Learner-Id
    ai_gateway_api_key: str | None = field(default=None, repr=False)
    ai_gateway_base_url: str = VERCEL_AI_GATEWAY_BASE_URL
    provider: ProviderChoice = "auto"
    tutor_model: str | None = None
    widget_model: str | None = None
    assessment_model: str | None = None
    judge_model: str | None = None
    fallback_models: tuple[str, ...] = ()
    parallel_widgets: bool = False

    @property
    def is_offline(self) -> bool:
        return self.offline

    def model_for_role(self, role: str) -> str:
        """Resolved live model name for an agent role.

        Role-specific overrides take precedence over ``answer_model``. When routing through Vercel
        AI Gateway, the default LithosAI DeepSeek identifier is translated to ``VERCEL_DEFAULT_MODEL``.
        """
        override = {
            "tutor": self.tutor_model,
            "widget": self.widget_model,
            "assessment": self.assessment_model,
            "judge": self.judge_model,
        }.get(role)
        chosen = override or self.answer_model
        if resolve_provider(self) == "vercel" and chosen == LITHOSAI_MODEL:
            return VERCEL_DEFAULT_MODEL
        return chosen

    def __post_init__(self) -> None:
        if self.provider not in PROVIDER_CHOICES:
            raise ValueError(f"{PROVIDER_ENV} must be one of {', '.join(PROVIDER_CHOICES)}, got {self.provider!r}")
        if self.top_n > self.candidates:
            raise ValueError(f"{TOP_N_ENV} ({self.top_n}) cannot exceed {CANDIDATES_ENV} ({self.candidates})")
        if self.candidates > MAX_RERANK_DOCUMENTS:
            raise ValueError(
                f"{CANDIDATES_ENV} ({self.candidates}) cannot exceed {MAX_RERANK_DOCUMENTS}, "
                "the reranker's per-request document limit"
            )

    @classmethod
    def from_env(cls, env: Mapping[str, str]) -> Settings:
        return cls(
            pinecone_api_key=_clean(env.get(PINECONE_KEY)),
            lithosai_api_key=_clean(env.get(LITHOSAI_KEY)),
            monthly_embed_token_budget=_budget(env.get(BUDGET_ENV)),
            answer_model=_clean(env.get(ANSWER_MODEL_ENV)) or DEFAULT_ANSWER_MODEL,
            candidates=_positive_int(CANDIDATES_ENV, env.get(CANDIDATES_ENV), DEFAULT_CANDIDATES),
            top_n=_positive_int(TOP_N_ENV, env.get(TOP_N_ENV), DEFAULT_TOP_N),
            logfire_token_present=any(_clean(env.get(name)) for name in LOGFIRE_CREDENTIAL_ENVS),
            offline=_truthy(env.get(OFFLINE_ENV)),
            state_db_path=_optional_path(env.get(STATE_DB_ENV)),
            database_url=_clean(env.get(DATABASE_URL_ENV)),
            bff_hmac_secret=_clean(env.get(BFF_HMAC_SECRET_ENV)),
            ai_gateway_api_key=_first_clean(env, AI_GATEWAY_KEY_ENVS),
            ai_gateway_base_url=_clean(env.get(AI_GATEWAY_BASE_URL_ENV)) or VERCEL_AI_GATEWAY_BASE_URL,
            provider=_provider(env.get(PROVIDER_ENV)),
            tutor_model=_clean(env.get(TUTOR_MODEL_ENV)),
            widget_model=_clean(env.get(WIDGET_MODEL_ENV)),
            assessment_model=_clean(env.get(ASSESSMENT_MODEL_ENV)),
            judge_model=_clean(env.get(JUDGE_MODEL_ENV)),
            fallback_models=_model_list(env.get(FALLBACK_MODELS_ENV)),
            parallel_widgets=_truthy(env.get(PARALLEL_WIDGETS_ENV)),
        )


def resolve_provider(settings: Settings) -> LiveProvider:
    """Resolve the active live LLM provider.

    In ``auto`` mode, Vercel AI Gateway wins whenever an AI Gateway credential is present (so a local
    ``.env.local`` ``AI_GATEWAY_API_KEY`` overrides ``.env`` ``LITHOSAI_API_KEY``); otherwise LithosAI.
    """
    if settings.provider == "vercel":
        return "vercel"
    if settings.provider == "lithosai":
        return "lithosai"
    return "vercel" if settings.ai_gateway_api_key else "lithosai"


def provider_label(settings: Settings) -> str:
    """Human-readable label for the active live LLM provider."""
    return "Vercel AI Gateway" if resolve_provider(settings) == "vercel" else "LithosAI"


def require_keys(settings: Settings, *, allow_offline: bool = True) -> None:
    """Raise MissingKeyError naming each required key that is unset.

    Offline mode needs no key, so it passes, unless ``allow_offline`` is False: a live-only operation
    such as ingest asks for the strict check, which holds in either mode.
    """
    if settings.offline and allow_offline:
        return

    missing: list[str] = []
    if not settings.pinecone_api_key:
        missing.append(PINECONE_KEY)

    auto_llm_missing = False
    if settings.provider == "vercel":
        if not settings.ai_gateway_api_key:
            missing.append(AI_GATEWAY_KEY)
    elif settings.provider == "lithosai":
        if not settings.lithosai_api_key:
            missing.append(LITHOSAI_KEY)
    else:
        if not (settings.ai_gateway_api_key or settings.lithosai_api_key):
            missing.append(LITHOSAI_KEY)
            auto_llm_missing = True

    if missing:
        alt_note = f" (or {AI_GATEWAY_KEY})" if auto_llm_missing else ""
        raise MissingKeyError(
            f"Missing {' and '.join(missing)}{alt_note}. Set it in {ENV_FILE} or the environment, then re-run."
        )


def load_env_file(path: Path = ENV_FILE, *, local_path: Path | None = None) -> None:
    """Load git-ignored ``.env.local`` then ``.env`` into ``os.environ``.

    Precedence: ``os.environ > .env.local > .env``.
    """
    local = local_path if local_path is not None else path.with_name(f"{path.name}.local")
    if local.exists():
        load_dotenv(local, override=False)
    if path.exists():
        load_dotenv(path, override=False)


def _clean(value: str | None) -> str | None:
    if value is None:
        return None
    value = value.strip()
    return value or None


def _first_clean(env: Mapping[str, str], names: Sequence[str]) -> str | None:
    for name in names:
        cleaned = _clean(env.get(name))
        if cleaned is not None:
            return cleaned
    return None


def _provider(raw: str | None) -> ProviderChoice:
    cleaned = _clean(raw)
    if cleaned is None:
        return "auto"
    lowered = cleaned.lower()
    if lowered not in PROVIDER_CHOICES:
        raise ValueError(f"{PROVIDER_ENV} must be one of {', '.join(PROVIDER_CHOICES)}, got {raw!r}")
    return cast(ProviderChoice, lowered)


def _model_list(raw: str | None) -> tuple[str, ...]:
    cleaned = _clean(raw)
    if cleaned is None:
        return ()
    seen: set[str] = set()
    models: list[str] = []
    for item in cleaned.split(","):
        name = item.strip()
        if name and name not in seen:
            seen.add(name)
            models.append(name)
    return tuple(models)


def _truthy(raw: str | None) -> bool:
    """True for 1, true, yes or on in any case, ignoring surrounding whitespace. Anything else is False."""
    return raw is not None and raw.strip().lower() in TRUTHY_VALUES


def _optional_path(raw: str | None) -> Path | None:
    """A path from the environment, with ``~`` expanded. Unset or blank is None."""
    cleaned = _clean(raw)
    return Path(cleaned).expanduser() if cleaned else None


def _positive_int(env_name: str, raw: str | None, default: int) -> int:
    if raw is None or not raw.strip():
        return default
    try:
        value = int(raw)
    except ValueError as exc:
        raise ValueError(f"{env_name} must be a positive integer, got {raw!r}") from exc
    if value <= 0:
        raise ValueError(f"{env_name} must be positive, got {value}")
    return value


def _budget(raw: str | None) -> int:
    if raw is None or not raw.strip():
        return DEFAULT_MONTHLY_EMBED_TOKEN_BUDGET
    try:
        budget = int(raw)
    except ValueError as exc:
        raise ValueError(f"{BUDGET_ENV} must be an integer token count, got {raw!r}") from exc
    if budget <= 0:
        raise ValueError(f"{BUDGET_ENV} must be positive, got {budget}")
    return budget
