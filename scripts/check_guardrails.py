#!/usr/bin/env python3
"""Single source of truth for Diversified repository, dependency, and framework guardrails.

Used by both ``scripts/verify.sh`` and ``.github/workflows/ci.yml`` so local verification and CI
enforce identical invariants with zero duplicated inline scripts.

Checks:
  1. ``vercel.json`` services layout (``web`` and ``backend`` with ``app:app``).
  2. Zero tracked ``.env*`` files (except ``.env.example``).
  3. Strict Python dependency allowlist & banlist in ``pyproject.toml``.
  4. Strict Web dependency banlist & ``zod 3.x`` pin in ``web/package.json``.
  5. Next.js 16 ``cacheComponents`` compliance (no ``runtime``/``dynamic`` segment exports).
  6. Static CSS accessibility media queries in ``web/src/app/globals.css``.
  7. Pydantic -> TypeScript generated domain types are synchronized.
"""

import json
import os
import re
import subprocess
import sys
import tomllib
from pathlib import Path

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
        "pydantic-ai-slim",
        "psycopg",
    }
)

BANNED_PY_DEPS: frozenset[str] = frozenset(
    {
        "a2ui-agent-sdk",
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
        "@a2ui/markdown-it",
        "@a2ui/react",
        "@a2ui/web_core",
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
    assert not extra_py, f"Unlisted Python dependencies: {extra_py}"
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
    """Guardrail 6: read-only verification of reduced-motion and reduced-transparency CSS fallbacks."""
    globals_css = (root / "web" / "src" / "app" / "globals.css").read_text(encoding="utf-8")
    assert "@media (prefers-reduced-motion: reduce)" in globals_css, (
        "web/src/app/globals.css must define @media (prefers-reduced-motion: reduce)"
    )
    assert "@media (prefers-reduced-transparency: reduce)" in globals_css, (
        "web/src/app/globals.css must define @media (prefers-reduced-transparency: reduce)"
    )


def check_generated_ts_types(root: Path) -> None:
    """Guardrail 7: Pydantic -> TypeScript contract file is up to date."""
    res = subprocess.run(
        [sys.executable, str(root / "scripts" / "generate_ts_types.py"), "--check"],
        cwd=root,
        capture_output=True,
        text=True,
        check=False,
    )
    assert res.returncode == 0, f"Generated TypeScript types are stale:\n{res.stdout}\n{res.stderr}"


def main() -> int:
    branch = os.environ.get("CURRENT_BRANCH") or os.environ.get("TARGET_BRANCH") or "detached"

    check_vercel_services(REPO_ROOT)
    check_no_tracked_env_files(REPO_ROOT)
    py_count = check_python_dependencies(REPO_ROOT)
    zod_ver = check_web_dependencies(REPO_ROOT)
    check_nextjs_cache_components(REPO_ROOT)
    check_css_accessibility(REPO_ROOT)
    check_generated_ts_types(REPO_ROOT)

    print(f"OK: Diversified guardrails passed (branch={branch}, py_deps={py_count}, zod={zod_ver}, ts_types=synced)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
