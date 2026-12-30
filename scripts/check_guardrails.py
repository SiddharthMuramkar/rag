#!/usr/bin/env python3
"""Single source of truth for Diversified repository, dependency, and framework guardrails.

Used by both ``scripts/verify.sh`` and ``.github/workflows/ci.yml`` so local verification and CI
enforce identical invariants with zero duplicated inline scripts.

Checks:
  1. ``vercel.json`` services layout (``web`` and ``backend`` with ``app:app``).
  2. Zero tracked ``.env*`` files (except ``.env.example``).
  3. Strict Python dependency allowlist & banlist in ``pyproject.toml``.
  4. Strict Web dependency banlist in ``web/package.json``.
  5. Next.js 16 ``cacheComponents`` compliance (no ``runtime``/``dynamic`` segment exports).
  6. Static CSS accessibility media queries in ``web/src/app/globals.css``.
  7. Pydantic -> TypeScript generated domain types are synchronized.
  8. Learner-facing ``web/src`` code never links to the maintainer-only ``/dev`` pages.
  9. Learner-facing ``web/src`` copy never says "Studio" (the retired product name).
 10. Zero YouTube embeds, clip URLs, or legacy clip components remain in runtime ``web/src`` or repo.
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

WEB_CODE_SUFFIXES: frozenset[str] = frozenset({".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"})
JSX_SUFFIXES: frozenset[str] = frozenset({".tsx", ".jsx"})
# Maintainer-only tool surfaces under web/src. They may link to each other.
DEV_SURFACE_DIRS: tuple[str, ...] = ("app/dev", "components/dev")
# web/src files (relative paths) that must name /dev, each with the reason it is allowed.
DEV_PATH_ALLOWLIST: dict[str, str] = {
    "proxy.ts": "Routing gate: it 404s /dev pages for everyone but maintainers, so it has to match the path.",
    "proxy.test.ts": "Routing test: it asserts the proxy matcher keeps /dev pages behind the maintainer gate.",
}
DEV_LINK_RE = re.compile(r"""href=\{?\s*["'`]/dev\b|["'`]/dev/""")
STUDIO_RE = re.compile(r"\bStudio\b")
YOUTUBE_OR_CLIP_RE = re.compile(
    r"youtube-nocookie|youtu\.be|youtube\.com"
    r"|\b(?:StepClip|ClipFrame|ClipButton|AlsoInThisLecture|clipBack|clipElsewhere|openClip|closeClip|forgetClip)\b"
    r"|(?:\bstep|\bturn)\.clip\b"
)
REMOVED_CLIP_FILES: tuple[str, ...] = (
    "classroom/clips.py",
    "content/lectures/passage_times.json",
    "web/src/components/player/Clip.tsx",
)
# One left-to-right pass over JS/TS source: comments and string literals, leftmost match wins, so a "//"
# inside a string is not a comment. "//" right after ":" is a URL scheme (https://), not a comment.
_JS_TOKEN_RE = re.compile(
    r"""(?P<comment>(?<![:\w])//[^\n]*|/\*.*?\*/)
      |(?P<string>"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`)""",
    re.S | re.X,
)
_MODULE_SPECIFIER_RE = re.compile(r"(?:\bfrom|\bimport\s*\(?|\brequire\s*\()\s*$")
# JSX text: after a tag's ">" (not "=>" or ">=") up to the next "<" or "{", or after "}" up to the next "<".
_JSX_TEXT_RE = re.compile(r"(?<![=>])>(?!=)(?P<a>[^<>{}]*)(?=[<{])|\}(?P<b>[^<>{}]*)(?=<)")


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


def check_web_dependencies(root: Path) -> int:
    """Guardrail 4: strict Web dependency banlist."""
    pkg = json.loads((root / "web" / "package.json").read_text(encoding="utf-8"))
    web_deps = {**pkg.get("dependencies", {}), **pkg.get("devDependencies", {})}
    bad_web = sorted(set(web_deps) & BANNED_WEB_DEPS)
    assert not bad_web, f"Banned web dependencies found: {bad_web}"
    return len(pkg.get("dependencies", {}))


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


def _web_src_code_files(root: Path) -> list[tuple[str, Path]]:
    """(path relative to web/src in POSIX form, absolute path) for every JS/TS source file."""
    src = root / "web" / "src"
    return [
        (path.relative_to(src).as_posix(), path)
        for path in sorted(src.rglob("*"))
        if path.suffix in WEB_CODE_SUFFIXES and path.is_file() and "node_modules" not in path.parts
    ]


def _is_dev_surface(rel: str) -> bool:
    return any(rel.startswith(f"{d}/") for d in DEV_SURFACE_DIRS)


def _is_test_or_generated(rel: str) -> bool:
    name = rel.rsplit("/", 1)[-1]
    parts = rel.split("/")
    return ".test." in name or ".spec." in name or "__tests__" in parts or rel.startswith(("test/", "generated/"))


def _line_of(text: str, offset: int) -> int:
    return text.count("\n", 0, offset) + 1


def check_no_learner_dev_links(root: Path) -> int:
    """Guardrail 8: only the dev tools themselves (and allowlisted routing) may name the /dev pages."""
    violations: list[str] = []
    checked = 0
    for rel, path in _web_src_code_files(root):
        if _is_dev_surface(rel) or rel in DEV_PATH_ALLOWLIST:
            continue
        checked += 1
        for lineno, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
            if DEV_LINK_RE.search(line):
                violations.append(f"web/src/{rel}:{lineno}: {line.strip()}")
    assert not violations, "Learner-facing code must not link to the maintainer-only /dev pages:\n" + "\n".join(
        violations
    )
    return checked


def find_studio_copy(text: str, *, jsx: bool) -> list[int]:
    """Line numbers where "Studio" is a whole, capitalized word in a string literal or (if ``jsx``) JSX text.

    Comments, module specifiers, and identifiers such as ``StudioDeviceIcon`` never match. The scan is
    lexical, not a parser: comments and strings are blanked (same length) before JSX text is located.
    """
    hits: list[int] = []
    blanked = list(text)
    for match in _JS_TOKEN_RE.finditer(text):
        start, end = match.span()
        if match.group("string") is not None:
            inner = match.group("string")[1:-1]
            prefix = text[max(0, start - 40) : start]
            if not _MODULE_SPECIFIER_RE.search(prefix):
                hits.extend(_line_of(text, start + 1 + m.start()) for m in STUDIO_RE.finditer(inner))
            start, end = start + 1, end - 1
        for i in range(start, end):
            if blanked[i] != "\n":
                blanked[i] = " "
    if jsx:
        code = "".join(blanked)
        for match in _JSX_TEXT_RE.finditer(code):
            group = "a" if match.group("a") is not None else "b"
            seg_start = match.start(group)
            hits.extend(_line_of(text, seg_start + m.start()) for m in STUDIO_RE.finditer(match.group(group)))
    return sorted(set(hits))


def check_no_studio_copy(root: Path) -> int:
    """Guardrail 9: learner-visible copy never says "Studio" (dev tools, tests, and generated code excluded)."""
    violations: list[str] = []
    checked = 0
    for rel, path in _web_src_code_files(root):
        if _is_dev_surface(rel) or _is_test_or_generated(rel):
            continue
        checked += 1
        text = path.read_text(encoding="utf-8")
        lines = text.split("\n")
        for lineno in find_studio_copy(text, jsx=path.suffix in JSX_SUFFIXES):
            violations.append(f"web/src/{rel}:{lineno}: {lines[lineno - 1].strip()}")
    assert not violations, 'Learner-visible copy must not say "Studio" (retired name):\n' + "\n".join(violations)
    return checked


def check_no_youtube_in_web(root: Path) -> int:
    """Guardrail 10: zero YouTube URLs, embeds, or legacy clip components remain in runtime web/src or repo."""
    present = [rel for rel in REMOVED_CLIP_FILES if (root / rel).exists()]
    assert not present, f"Removed YouTube/clip files must stay deleted: {present}"
    violations: list[str] = []
    checked = 0
    for rel, path in _web_src_code_files(root):
        if _is_dev_surface(rel) or _is_test_or_generated(rel):
            continue
        checked += 1
        for lineno, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
            if YOUTUBE_OR_CLIP_RE.search(line):
                violations.append(f"web/src/{rel}:{lineno}: {line.strip()}")
    assert not violations, "Runtime web/src must not reference YouTube embeds or removed clip symbols:\n" + "\n".join(
        violations
    )
    return checked


def main() -> int:
    branch = os.environ.get("CURRENT_BRANCH") or os.environ.get("TARGET_BRANCH") or "detached"

    check_vercel_services(REPO_ROOT)
    check_no_tracked_env_files(REPO_ROOT)
    py_count = check_python_dependencies(REPO_ROOT)
    web_count = check_web_dependencies(REPO_ROOT)
    check_nextjs_cache_components(REPO_ROOT)
    check_css_accessibility(REPO_ROOT)
    check_generated_ts_types(REPO_ROOT)
    dev_link_files = check_no_learner_dev_links(REPO_ROOT)
    studio_files = check_no_studio_copy(REPO_ROOT)
    youtube_files = check_no_youtube_in_web(REPO_ROOT)

    print(
        f"OK: Diversified guardrails passed (branch={branch}, py_deps={py_count}, web_deps={web_count}, ts_types=synced, "
        f"dev_links=0/{dev_link_files} files, studio_copy=0/{studio_files} files, youtube=0/{youtube_files} files)"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
