"""What has to be true before the exam may start. Every refusal is one plain line, and none of them shows a value."""

from __future__ import annotations

import os
from collections.abc import Mapping, MutableMapping
from pathlib import Path

from dotenv import dotenv_values

from retrieval.adapters.factory import resolve_index_path
from retrieval.local import local_index_exists

COMMAND = "uv run python -m eval.tutor_exam"
PROJECT = Path(__file__).resolve().parents[2]
ENV_FILES = (PROJECT / ".env", PROJECT / ".env.local")
# The names the hosting services publish the live database under, the one the app reads first.
DATABASE_NAMES = (
    "DATABASE_URL",
    "DATABASE_URL_UNPOOLED",
    "POSTGRES_URL",
    "POSTGRES_URL_NON_POOLING",
    "POSTGRES_PRISMA_URL",
)
# What may be read from an .env file: who plays the tutor, their keys, and the lecture search. Never a database.
_FROM_FILES = (
    "LITHOS",
    "MOONSHOTAI_",
    "OPENAI_API_KEY",
    "AI_GATEWAY_",
    "VERCEL_AI_GATEWAY_",
    "RAGBOT_PROVIDER",
    "TUTOR_",
    "FALLBACK_MODEL",
    "PINECONE_",
    "DIVERSIFIED_VECTOR_STORE",
    "DIVERSIFIED_EMBEDDINGS",
    "DIVERSIFIED_SPARSE_EMBEDDINGS",
    "DIVERSIFIED_RERANKER",
    "DIVERSIFIED_LLM_REWRITE",
)
_MONITORING = ("LOGFIRE_TOKEN", "LOGFIRE_API_KEY")
_ON = frozenset({"1", "true", "yes"})


class CantStart(RuntimeError):
    """The exam can't start. The message says what to do about it."""


def prepare(env: MutableMapping[str, str], *, rehearsal: bool) -> None:
    """Check this computer and set the exam's own process up. Changes nothing outside it."""
    refuse_live_places(env)
    for name in _MONITORING:
        env.pop(name, None)  # made-up learners don't belong in the project's monitoring
    if rehearsal:
        env["RAGBOT_OFFLINE"] = "1"
        return
    if env.get("RAGBOT_OFFLINE", "").strip().lower() in _ON:
        raise CantStart(
            "RAGBOT_OFFLINE is on, so there's no live tutor to test. Turn it off, or add --rehearse to practice."
        )
    read_env_files(env, ENV_FILES)
    env.setdefault("RAGBOT_PROVIDER", "lithosai")  # without it the app quietly answers with its offline stand-in
    refuse_missing_index(env)


def refuse_live_places(env: Mapping[str, str]) -> None:
    """Never run on a deployed copy, and never next to a live database. A temporary one in its place is fine."""
    if env.get("VERCEL_ENV", "").strip() in ("production", "preview"):
        raise CantStart("VERCEL_ENV says this is a deployed copy. Run the exam on your own computer.")
    if _is_file_database(env.get("DATABASE_URL", "")):
        return  # overridden with a file, the way scripts/smoke_backend.py does it
    for name in DATABASE_NAMES:
        value = env.get(name, "").strip()
        if value and not _is_file_database(value):
            raise CantStart(
                f"{name} names a live database, and the exam never runs next to one. "
                f"Start it with a temporary one instead: DATABASE_URL=sqlite:////tmp/exam.db {COMMAND}"
            )


def _is_file_database(value: str) -> bool:
    return value.strip().lower().startswith("sqlite:")


def read_env_files(env: MutableMapping[str, str], files: tuple[Path, ...]) -> None:
    """Fill in names that aren't set yet from the project's .env files, as its README says to keep them."""
    for path in files:
        for name, value in dotenv_values(path).items() if path.is_file() else ():
            if value and name.startswith(_FROM_FILES) and not env.get(name, "").strip():
                env[name] = value


def refuse_missing_index(env: Mapping[str, str]) -> None:
    """Without the lecture index the tutor would be tested with no lectures, which isn't how learners meet it."""
    hosted = env.get("DIVERSIFIED_VECTOR_STORE", "").strip().lower() == "pinecone"
    if not hosted and not local_index_exists(resolve_index_path()):
        raise CantStart(
            "The lecture index isn't on this computer yet. "
            "Make it once with: RAGBOT_OFFLINE=1 uv run python -m retrieval.cli build-index"
        )


def refuse_missing_keys(needed: Mapping[str, str], env: Mapping[str, str] = os.environ) -> None:
    """`needed` maps the name of a key to what it's for."""
    lines = [
        f"{name} is missing. It's the key for {job}. Put it in the .env file in the project folder."
        for name, job in needed.items()
        if not env.get(name, "").strip()
    ]
    if lines:
        raise CantStart("\n".join(lines))
