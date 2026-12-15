#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "==> Diversified v2 Preflight Check"

# 1. Branch check
BRANCH="$(git branch --show-current 2>/dev/null || true)"
if [ "$BRANCH" = "main" ]; then
  echo "FAIL: Currently on 'main'. Checkout a feature branch before running automated edits!"
  exit 1
fi
echo "OK: Branch is '${BRANCH:-detached}'"

# 2. Required CLI tools
for tool in git python3 uv node pnpm gh; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    echo "FAIL: Missing required tool '$tool'"
    exit 1
  fi
done
echo "OK: Required tools present (git, python3, uv, node, pnpm, gh)"

# 3. GitHub CLI auth status (non-fatal warning if local offline dry-run)
if gh auth status >/dev/null 2>&1; then
  echo "OK: GitHub CLI authenticated"
else
  echo "WARN: 'gh auth status' not authenticated — run 'gh auth login' before unattended PR loop"
fi

# 4. Launchpad files, Vercel services, CSS accessibility & deep-navy dark theme guardrails
for req in SPEC.md CLAUDE.md PROGRESS.md vercel.json .github/workflows/ci.yml .github/workflows/live-eval.yml scripts/verify.sh web/src/app/globals.css web/src/app/rex-fusion.css web/src/components/theme/themeScript.ts; do
  if [ ! -f "$req" ]; then
    echo "FAIL: Missing launchpad file '$req'"
    exit 1
  fi
done
python3 - <<'PY'
import json
import re
from pathlib import Path

cfg = json.loads(Path("vercel.json").read_text(encoding="utf-8"))
services = cfg.get("services")
assert isinstance(services, dict) and "web" in services and "backend" in services, (
    "vercel.json must define web and backend services"
)

globals_css = Path("web/src/app/globals.css").read_text(encoding="utf-8")
assert "@media (prefers-reduced-motion: reduce)" in globals_css, (
    "web/src/app/globals.css must define @media (prefers-reduced-motion: reduce)"
)
assert "@media (prefers-reduced-transparency: reduce)" in globals_css, (
    "web/src/app/globals.css must define @media (prefers-reduced-transparency: reduce)"
)
assert "@media (prefers-contrast: more)" in globals_css, (
    "web/src/app/globals.css must define @media (prefers-contrast: more)"
)


def check_dark_theme_navy_lock() -> None:
    theme_script = Path("web/src/components/theme/themeScript.ts").read_text(encoding="utf-8")
    assert re.search(r'THEME_COLOR_DARK\s*=\s*"#05101c"', theme_script, re.IGNORECASE), (
        'web/src/components/theme/themeScript.ts must define THEME_COLOR_DARK = "#05101c"'
    )

    dark_selector = 'html[data-theme="dark"] {'
    start = globals_css.find(dark_selector)
    assert start >= 0, f"web/src/app/globals.css missing {dark_selector!r} block"
    end = globals_css.find("}", start)
    assert end > start, f"web/src/app/globals.css malformed {dark_selector!r} block"
    dark_block = globals_css[start:end]
    assert re.search(r"--paper:\s*#05101c\s*;", dark_block, re.IGNORECASE), (
        'web/src/app/globals.css html[data-theme="dark"] must define --paper: #05101c;'
    )

    legacy_olive_anchors = (
        "#10120f",
        "#191b18",
        "#1e211d",
        "rgb(32 36 31",
        "rgb(24 27 23",
    )
    for rel_path in (
        "web/src/app/globals.css",
        "web/src/app/rex-fusion.css",
        "web/src/components/theme/themeScript.ts",
    ):
        text_lower = Path(rel_path).read_text(encoding="utf-8").lower()
        found = [token for token in legacy_olive_anchors if token in text_lower]
        assert not found, f"Legacy warm-olive dark anchors forbidden in {rel_path}: {found}"


check_dark_theme_navy_lock()
print("OK: Launchpad files, vercel.json services, CSS accessibility & deep-navy lock guardrails verified")
PY

# 5. Committed RAG corpus & optional local slide PNGs
for corpus_file in prepared/chunks.jsonl prepared/transcripts/chunks.jsonl prepared/manifest.jsonl; do
  if [ ! -f "$corpus_file" ]; then
    echo "FAIL: Missing corpus file '$corpus_file'"
    exit 1
  fi
done
if [ -d assets ]; then
  PNG_COUNT="$(find assets -name '*.png' 2>/dev/null | wc -l | tr -d ' ')"
  echo "OK: Corpus verified (chunks + transcripts + manifest + $PNG_COUNT local slide PNGs)"
else
  echo "OK: Corpus verified (chunks + transcripts + manifest; optional git-ignored assets/ not mounted locally)"
fi

# 6. Python & Web environments
uv run python -c "import pydantic_ai, logfire, fastapi, a2ui; print(f'OK: Python env ready (pydantic_ai={pydantic_ai.__version__}, logfire={logfire.__version__})')"
if [ ! -d web/node_modules ]; then
  echo "WARN: web/node_modules not installed yet — run 'pnpm --dir web install --frozen-lockfile'"
else
  echo "OK: web/node_modules present"
fi

# 7. Next milestone reminder
NEXT_MILESTONE="$(awk -F'|' '/^\| V2-M[1-9] \|/ && $6 ~ /pending/ {gsub(/^ +| +$/, "", $2); print $2; exit}' PROGRESS.md || true)"
echo ""
echo "==> Preflight PASSED"
echo "    Next pending milestone: ${NEXT_MILESTONE:-ALL DONE}"
