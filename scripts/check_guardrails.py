#!/usr/bin/env python3
"""Single source of truth for repository, dependency, catalog, and framework guardrails.

Used by both ``scripts/verify.sh`` and ``.github/workflows/ci.yml`` so local verification and CI
enforce identical invariants with zero duplicated inline scripts.

Checks:
  1. ``vercel.json`` services layout (``web`` and ``backend`` with ``app:app``).
  2. Zero tracked ``.env*`` files (except ``.env.example``).
  3. Strict Python dependency allowlist & banlist in ``pyproject.toml``.
  4. Strict Web dependency banlist & ``zod 3.x`` pin in ``web/package.json``.
  5. Next.js 16 ``cacheComponents`` compliance (no ``runtime``/``dynamic`` segment exports).
  6. Static CSS accessibility media queries in ``web/src/app/globals.css`` (read-only) and
     deep-navy (``#05101c``) dark theme lock with legacy warm-olive ban.
  7. ``PROGRESS.md`` ``V2-M0``..``V2-M9`` milestone table integrity.
  8. ``catalog/damodaran_catalog.json`` loads cleanly via ``a2ui-agent-sdk``.
  9. (``--with-framework``) Pydantic AI >= 2.80, default ``LITHOSAI_MODEL`` invariant, deferred
     ``model is None`` binding across all 5 agents, zero-socket dry wiring of ``VercelProvider``
     + ``OpenAICompatibleProvider`` + ``FallbackModel``, and Logfire ``CHUNK_ID_ATTRIBUTES``.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import socket
import subprocess
import sys
import tomllib
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

ALLOWED_PY_DEPS: frozenset[str] = frozenset(
    {
        "pinecone",
        "openai",
        "logfire",
        "python-dotenv",
        "fastapi",
        "uvicorn",
        "pydantic",
        "a2ui-agent-sdk",
        "pydantic-ai-slim",
        "psycopg",
    }
)

BANNED_PY_DEPS: frozenset[str] = frozenset(
    {
        "langchain",
        "langchain-core",
        "langgraph",
        "llama-index",
        "crewai",
        "autogen",
        "sqlalchemy",
        "sqlmodel",
        "alembic",
        "redis",
        "celery",
        "dramatiq",
        "django",
    }
)

BANNED_WEB_DEPS: frozenset[str] = frozenset(
    {
        "recharts",
        "chart.js",
        "react-chartjs-2",
        "d3",
        "plotly.js",
        "echarts",
        "apexcharts",
        "victory",
        "zustand",
        "redux",
        "@reduxjs/toolkit",
        "mobx",
        "jotai",
        "recoil",
        "framer-motion",
        "prisma",
        "@prisma/client",
        "drizzle-orm",
    }
)

MIN_PYDANTIC_AI_VERSION: tuple[int, int] = (2, 80)

LEGACY_OLIVE_ANCHORS: tuple[str, ...] = (
    "#10120f",
    "#191b18",
    "#1e211d",
    "rgb(32 36 31",
    "rgb(24 27 23",
)


def check_vercel_services(root: Path) -> None:
    """Guardrail 1: vercel.json defines web and backend services with app:app entrypoint."""
    cfg = json.loads((root / "vercel.json").read_text(encoding="utf-8"))
    services = cfg.get("services")
    assert isinstance(services, dict) and "web" in services and "backend" in services, (
        "vercel.json must define web and backend services"
    )
    backend = services["backend"]
    assert isinstance(backend, dict) and backend.get("entrypoint") == "app:app", (
        f"vercel.json backend service must point at entrypoint 'app:app', got {backend!r}"
    )
    assert (root / "app.py").is_file(), "Missing Vercel backend entrypoint app.py at repo root"


def check_no_tracked_env_files(root: Path) -> None:
    """Guardrail 2: zero tracked .env* files (except .env.example)."""
    files = subprocess.check_output(["git", "ls-files"], cwd=root, text=True).splitlines()
    bad_env = [
        f for f in files if (f == ".env" or f.endswith("/.env") or ".env." in f) and not f.endswith(".env.example")
    ]
    assert not bad_env, f"Tracked .env files forbidden: {bad_env}"


def check_python_dependencies(root: Path) -> int:
    """Guardrail 3: strict Python dependency allowlist & banlist."""
    py = tomllib.loads((root / "pyproject.toml").read_text(encoding="utf-8"))
    py_deps = py.get("project", {}).get("dependencies", [])
    py_names = {re.split(r"[<>=!~;\[\s]", d.strip(), maxsplit=1)[0].lower() for d in py_deps}
    banned_found = sorted(py_names & BANNED_PY_DEPS)
    assert not banned_found, f"Banned Python dependencies found: {banned_found}"
    extra_py = sorted(py_names - ALLOWED_PY_DEPS)
    assert not extra_py, f"Unlisted Python dependencies (SPEC §1.3): {extra_py}"
    return len(py_names)


def check_web_dependencies(root: Path) -> str:
    """Guardrail 4: strict Web dependency banlist & zod 3.x pin."""
    pkg = json.loads((root / "web" / "package.json").read_text(encoding="utf-8"))
    web_deps = {**pkg.get("dependencies", {}), **pkg.get("devDependencies", {})}
    bad_web = sorted(set(web_deps) & BANNED_WEB_DEPS)
    assert not bad_web, f"Banned web dependencies found: {bad_web}"
    zod_ver = str(pkg.get("dependencies", {}).get("zod", ""))
    assert re.match(r"^[~^]?3\.", zod_ver), f"web/package.json zod must stay on 3.x, got {zod_ver!r}"
    return zod_ver


def check_nextjs_cache_components(root: Path) -> None:
    """Guardrail 5: Next.js 16 cacheComponents forbids runtime/dynamic segment exports."""
    bad_next: list[str] = []
    for path in sorted((root / "web" / "src" / "app").rglob("*.ts*")):
        if ".test." in path.name:
            continue
        text = path.read_text(encoding="utf-8")
        if re.search(r"^\s*export\s+const\s+(runtime|dynamic)\s*=", text, re.MULTILINE):
            bad_next.append(str(path.relative_to(root)))
    assert not bad_next, f"Next.js 16 cacheComponents forbids runtime/dynamic exports in: {bad_next}"


def check_css_accessibility(root: Path) -> None:
    """Guardrail 6: read-only verification of reduced-motion, reduced-transparency, and high-contrast CSS fallbacks."""
    globals_css = (root / "web" / "src" / "app" / "globals.css").read_text(encoding="utf-8")
    assert "@media (prefers-reduced-motion: reduce)" in globals_css, (
        "web/src/app/globals.css must define @media (prefers-reduced-motion: reduce)"
    )
    assert "@media (prefers-reduced-transparency: reduce)" in globals_css, (
        "web/src/app/globals.css must define @media (prefers-reduced-transparency: reduce)"
    )
    assert "@media (prefers-contrast: more)" in globals_css, (
        "web/src/app/globals.css must define @media (prefers-contrast: more)"
    )


def check_dark_theme_navy_lock(root: Path) -> None:
    """Guardrail 6b: deep-navy (#05101c) dark theme anchor lock & legacy warm-olive ban."""
    theme_script = (root / "web" / "src" / "components" / "theme" / "themeScript.ts").read_text(encoding="utf-8")
    assert re.search(r'THEME_COLOR_DARK\s*=\s*"#05101c"', theme_script, re.IGNORECASE), (
        'web/src/components/theme/themeScript.ts must define THEME_COLOR_DARK = "#05101c"'
    )

    globals_css = (root / "web" / "src" / "app" / "globals.css").read_text(encoding="utf-8")
    dark_selector = 'html[data-theme="dark"] {'
    start = globals_css.find(dark_selector)
    assert start >= 0, f"web/src/app/globals.css missing {dark_selector!r} block"
    end = globals_css.find("}", start)
    assert end > start, f"web/src/app/globals.css malformed {dark_selector!r} block"
    dark_block = globals_css[start:end]
    assert re.search(r"--paper:\s*#05101c\s*;", dark_block, re.IGNORECASE), (
        'web/src/app/globals.css html[data-theme="dark"] must define --paper: #05101c;'
    )

    for rel_path in (
        Path("web/src/app/globals.css"),
        Path("web/src/app/rex-fusion.css"),
        Path("web/src/components/theme/themeScript.ts"),
    ):
        text_lower = (root / rel_path).read_text(encoding="utf-8").lower()
        found = [token for token in LEGACY_OLIVE_ANCHORS if token in text_lower]
        assert not found, f"Legacy warm-olive dark anchors forbidden in {rel_path}: {found}"


def check_progress_milestones(root: Path) -> None:
    """Guardrail 7: PROGRESS.md preserves rows V2-M0 through V2-M9."""
    progress_text = (root / "PROGRESS.md").read_text(encoding="utf-8")
    for idx in range(10):
        milestone = f"V2-M{idx}"
        assert f"| {milestone} |" in progress_text, f"PROGRESS.md missing row for {milestone}"


def check_a2ui_catalog(root: Path) -> int:
    """Guardrail 8: catalog/damodaran_catalog.json loads cleanly via a2ui-agent-sdk."""
    from ragbot.a2ui_composer import _catalog_configs

    raw = json.loads((root / "catalog" / "damodaran_catalog.json").read_text(encoding="utf-8"))
    assert isinstance(raw, dict) and raw.get("components"), "Invalid catalog/damodaran_catalog.json"
    _catalog_configs()
    return len(raw["components"])


@contextmanager
def _block_sockets() -> Iterator[None]:
    """Fail immediately if live model wiring tries to open a socket or resolve DNS."""

    def _refuse(*_args: Any, **_kwargs: Any) -> Any:
        raise AssertionError("Dry framework wiring must not open a network socket or resolve DNS")

    orig_connect = socket.socket.connect
    orig_connect_ex = socket.socket.connect_ex
    orig_create_connection = socket.create_connection
    orig_getaddrinfo = socket.getaddrinfo
    socket.socket.connect = _refuse  # type: ignore[method-assign]
    socket.socket.connect_ex = _refuse  # type: ignore[method-assign]
    socket.create_connection = _refuse
    socket.getaddrinfo = _refuse
    try:
        yield
    finally:
        socket.socket.connect = orig_connect  # type: ignore[method-assign]
        socket.socket.connect_ex = orig_connect_ex  # type: ignore[method-assign]
        socket.create_connection = orig_create_connection
        socket.getaddrinfo = orig_getaddrinfo


def _parse_version_pair(version_str: str) -> tuple[int, int]:
    nums = [int(part) for part in re.findall(r"\d+", version_str)]
    assert len(nums) >= 2, f"Unable to parse pydantic_ai version {version_str!r}"
    return (nums[0], nums[1])


def check_framework() -> str:
    """Guardrail 9: Pydantic AI >= 2.80, 5 deferred agents, zero-socket provider dry wiring, Logfire."""
    import pydantic_ai
    from pydantic_ai import Agent
    from pydantic_ai.capabilities import AbstractCapability, Hooks
    from pydantic_ai.models.fallback import FallbackModel
    from pydantic_ai.models.function import FunctionModel
    from pydantic_ai.models.openai import OpenAIChatModel
    from pydantic_ai.models.test import TestModel
    from pydantic_ai.providers.openai_compatible import OpenAICompatibleProvider
    from pydantic_ai.providers.vercel import VercelProvider

    from ragbot.ai.agents import (
        a2ui_widget_composer_agent,
        eval_grounding_judge_agent,
        finance_tutor_agent,
        lesson_assessment_agent,
    )
    from ragbot.ai.provider import LITHOSAI_PROVIDER_NAME, VERCEL_PROVIDER_NAME, build_model
    from ragbot.config import LITHOSAI_MODEL, VERCEL_DEFAULT_MODEL, Settings
    from ragbot.eval_pedagogy import pedagogy_judge_agent
    from ragbot.observability import CHUNK_ID_ATTRIBUTES, configure_logfire

    # Reference imported framework symbols so missing APIs fail immediately.
    for symbol in (AbstractCapability, Hooks, FunctionModel, TestModel):
        assert symbol is not None

    version_str = pydantic_ai.__version__
    assert _parse_version_pair(version_str) >= MIN_PYDANTIC_AI_VERSION, (
        f"pydantic_ai must be >= {MIN_PYDANTIC_AI_VERSION[0]}.{MIN_PYDANTIC_AI_VERSION[1]}, got {version_str!r}"
    )

    assert Settings().answer_model == "deepseek-ai/DeepSeek-V4.1-Flash" == LITHOSAI_MODEL
    assert Settings.from_env({}).answer_model == LITHOSAI_MODEL

    all_agents: tuple[tuple[str, Agent[Any, Any]], ...] = (
        ("finance_tutor_agent", finance_tutor_agent),
        ("a2ui_widget_composer_agent", a2ui_widget_composer_agent),
        ("lesson_assessment_agent", lesson_assessment_agent),
        ("eval_grounding_judge_agent", eval_grounding_judge_agent),
        ("pedagogy_judge_agent", pedagogy_judge_agent),
    )
    assert len(all_agents) == 5
    for label, agent in all_agents:
        assert isinstance(agent, Agent), f"{label} must be a pydantic_ai.Agent"
        assert agent.model is None, f"{label} ({agent.name}) must defer live model binding until runtime"

    with _block_sockets():
        vercel_settings = Settings.from_env({"AI_GATEWAY_API_KEY": "vg-guardrail-dry"})
        vercel_model = build_model(vercel_settings, role="tutor")
        assert isinstance(vercel_model, OpenAIChatModel), type(vercel_model)
        assert isinstance(vercel_model._provider, VercelProvider), type(vercel_model._provider)
        assert vercel_model._provider.name == VERCEL_PROVIDER_NAME
        assert vercel_model.model_name == VERCEL_DEFAULT_MODEL

        lithosai_settings = Settings.from_env({"LITHOSAI_API_KEY": "li-guardrail-dry"})
        lithosai_model = build_model(lithosai_settings, role="tutor")
        assert isinstance(lithosai_model, OpenAIChatModel), type(lithosai_model)
        assert isinstance(lithosai_model._provider, OpenAICompatibleProvider), type(lithosai_model._provider)
        assert lithosai_model._provider.name == LITHOSAI_PROVIDER_NAME
        assert lithosai_model.model_name == LITHOSAI_MODEL

        fallback_settings = Settings.from_env(
            {
                "AI_GATEWAY_API_KEY": "vg-guardrail-dry",
                "RAGBOT_FALLBACK_MODELS": "google/gemini-2.5-flash,openai/gpt-5-mini",
            }
        )
        fallback_model = build_model(fallback_settings, role="tutor")
        assert isinstance(fallback_model, FallbackModel), type(fallback_model)
        assert [m.model_name for m in fallback_model.models] == [
            VERCEL_DEFAULT_MODEL,
            "google/gemini-2.5-flash",
            "openai/gpt-5-mini",
        ]

    configure_logfire(Settings(offline=True))
    for attr in ("chunk_id", "lesson.id", "step.id", "source_chunk_ids", "sourceChunkIds"):
        assert attr in CHUNK_ID_ATTRIBUTES, f"CHUNK_ID_ATTRIBUTES missing {attr!r}"

    return version_str


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Verify repo, dependency, catalog, and framework guardrails.")
    parser.add_argument(
        "--with-framework",
        action="store_true",
        help="Also verify Pydantic AI >= 2.80, all 5 deferred agents, dry provider wiring, and Logfire.",
    )
    args = parser.parse_args(argv)

    branch = os.environ.get("CURRENT_BRANCH") or os.environ.get("TARGET_BRANCH") or "detached"

    check_vercel_services(REPO_ROOT)
    check_no_tracked_env_files(REPO_ROOT)
    py_count = check_python_dependencies(REPO_ROOT)
    zod_ver = check_web_dependencies(REPO_ROOT)
    check_nextjs_cache_components(REPO_ROOT)
    check_css_accessibility(REPO_ROOT)
    check_dark_theme_navy_lock(REPO_ROOT)
    check_progress_milestones(REPO_ROOT)
    component_count = check_a2ui_catalog(REPO_ROOT)

    print(
        f"OK: static & catalog guardrails passed "
        f"(branch={branch}, py_deps={py_count}, zod={zod_ver}, a2ui_components={component_count})"
    )

    if args.with_framework:
        version_str = check_framework()
        print(
            f"OK: framework guardrail passed "
            f"(pydantic_ai={version_str}, 5 deferred agents, Vercel+LithosAI+FallbackModel dry wiring, Logfire)"
        )

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
