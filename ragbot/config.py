"""Configuration: provider keys, index naming, and the monthly embed-token budget.

Keys come from the git-ignored ``.env`` at the repo root, or from the process
environment. ``Settings.from_env`` takes an explicit mapping so tests never
depend on the real environment.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

REPO_ROOT = Path(__file__).resolve().parents[1]
ENV_FILE = REPO_ROOT / ".env"

PINECONE_KEY = "PINECONE_API_KEY"
LITHOSAI_KEY = "LITHOSAI_API_KEY"
REQUIRED_KEYS = (PINECONE_KEY, LITHOSAI_KEY)

BUDGET_ENV = "RAGBOT_MONTHLY_EMBED_TOKEN_BUDGET"
DEFAULT_MONTHLY_EMBED_TOKEN_BUDGET = 10_000_000  # owner-approved paid spend ceiling per model

INDEX_NAME = "ragbot-course"
NAMESPACE = "course"
CLOUD = "aws"
REGION = "us-east-1"

LITHOSAI_BASE_URL = "https://api.lithosai.cloud/v1"
LITHOSAI_MODEL = "deepseek-ai/DeepSeek-V4.1-Flash"
IMAGE_CACHE_PATH = REPO_ROOT / ".ragbot-cache" / "image-descriptions.jsonl"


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

    @classmethod
    def from_env(cls, env: Mapping[str, str]) -> Settings:
        return cls(
            pinecone_api_key=_clean(env.get(PINECONE_KEY)),
            lithosai_api_key=_clean(env.get(LITHOSAI_KEY)),
            monthly_embed_token_budget=_budget(env.get(BUDGET_ENV)),
        )


def require_keys(settings: Settings) -> None:
    """Raise MissingKeyError naming each required key that is unset."""
    present = {PINECONE_KEY: settings.pinecone_api_key, LITHOSAI_KEY: settings.lithosai_api_key}
    missing = [name for name in REQUIRED_KEYS if not present[name]]
    if missing:
        raise MissingKeyError(
            f"Missing {' and '.join(missing)}. Set it in {ENV_FILE} or the environment, then re-run."
        )


def load_env_file(path: Path = ENV_FILE) -> None:
    """Load the git-ignored .env into os.environ. Existing variables win."""
    if path.exists():
        load_dotenv(path, override=False)


def _clean(value: str | None) -> str | None:
    if value is None:
        return None
    value = value.strip()
    return value or None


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
