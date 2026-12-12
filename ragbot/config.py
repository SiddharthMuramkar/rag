"""Configuration: provider keys, index naming, the monthly embed-token budget, and the run mode.

Keys come from the git-ignored ``.env`` at the repo root, or from the process
environment. ``Settings.from_env`` takes an explicit mapping so tests never
depend on the real environment.

Offline mode (``RAGBOT_OFFLINE=1``) runs on deterministic local models and needs no
provider key, so ``require_keys`` lets it through. Live-only operations (ingest) ask
for the strict check with ``require_keys(settings, allow_offline=False)``.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

REPO_ROOT = Path(__file__).resolve().parents[1]
ENV_FILE = REPO_ROOT / ".env"

PINECONE_KEY = "PINECONE_API_KEY"
LITHOSAI_KEY = "LITHOSAI_API_KEY"
REQUIRED_KEYS = (PINECONE_KEY, LITHOSAI_KEY)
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
# Optional APNs credentials for background iOS Live Activity / alert pushes. Secrets are never in a repr.
APNS_KEY_ID_ENV = "APNS_KEY_ID"
APNS_TEAM_ID_ENV = "APNS_TEAM_ID"
APNS_PRIVATE_KEY_ENV = "APNS_PRIVATE_KEY"
APNS_BUNDLE_ID_ENV = "APNS_BUNDLE_ID"
DEFAULT_APNS_BUNDLE_ID = "com.diversified.app"
# Optional 32-byte/passphrase key for encrypting stored OAuth refresh tokens at rest. Never in a repr.
OAUTH_TOKEN_ENCRYPTION_KEY_ENV = "OAUTH_TOKEN_ENCRYPTION_KEY"
# Optional base URL (e.g. Vercel Blob / R2) for slide PNG fallback when local assets/ is excluded from deploy.
ASSETS_BASE_URL_ENV = "RAGBOT_ASSETS_BASE_URL"


class MissingKeyError(RuntimeError):
    """A required provider key is absent. The message names every missing key."""


@dataclass(frozen=True)
class Settings:
    pinecone_api_key: str | None = None
    lithosai_api_key: str | None = None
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
    apns_key_id: str | None = None  # APNS_KEY_ID: Apple Push Notification service 10-char key id
    apns_team_id: str | None = None  # APNS_TEAM_ID: Apple Developer Team ID
    apns_private_key: str | None = field(default=None, repr=False)  # APNS_PRIVATE_KEY: PKCS#8 .p8 PEM
    apns_bundle_id: str = DEFAULT_APNS_BUNDLE_ID  # APNS_BUNDLE_ID: iOS app bundle identifier
    oauth_token_encryption_key: str | None = field(
        default=None, repr=False
    )  # OAUTH_TOKEN_ENCRYPTION_KEY: encrypts stored Apple refresh tokens at rest
    assets_base_url: str | None = None  # RAGBOT_ASSETS_BASE_URL: optional CDN/object-storage fallback for slide PNGs

    @property
    def is_offline(self) -> bool:
        return self.offline

    def __post_init__(self) -> None:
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
            apns_key_id=_clean(env.get(APNS_KEY_ID_ENV)),
            apns_team_id=_clean(env.get(APNS_TEAM_ID_ENV)),
            apns_private_key=_clean(env.get(APNS_PRIVATE_KEY_ENV)),
            apns_bundle_id=_clean(env.get(APNS_BUNDLE_ID_ENV)) or DEFAULT_APNS_BUNDLE_ID,
            oauth_token_encryption_key=_clean(env.get(OAUTH_TOKEN_ENCRYPTION_KEY_ENV)),
            assets_base_url=_clean_base_url(env.get(ASSETS_BASE_URL_ENV)),
        )


def require_keys(settings: Settings, *, allow_offline: bool = True) -> None:
    """Raise MissingKeyError naming each required key that is unset.

    Offline mode needs no key, so it passes, unless ``allow_offline`` is False: a live-only operation
    such as ingest asks for the strict check, which holds in either mode.
    """
    if settings.offline and allow_offline:
        return
    present = {PINECONE_KEY: settings.pinecone_api_key, LITHOSAI_KEY: settings.lithosai_api_key}
    missing = [name for name in REQUIRED_KEYS if not present[name]]
    if missing:
        raise MissingKeyError(f"Missing {' and '.join(missing)}. Set it in {ENV_FILE} or the environment, then re-run.")


def load_env_file(path: Path = ENV_FILE) -> None:
    """Load the git-ignored .env into os.environ. Existing variables win."""
    if path.exists():
        load_dotenv(path, override=False)


def _clean(value: str | None) -> str | None:
    if value is None:
        return None
    value = value.strip()
    return value or None


def _clean_base_url(value: str | None) -> str | None:
    cleaned = _clean(value)
    if cleaned is None:
        return None
    stripped = cleaned.rstrip("/")
    return stripped or None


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
