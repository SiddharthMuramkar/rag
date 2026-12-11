#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "==> Diversified v2 VPS Preflight Check"

# 1. Branch check
BRANCH="$(git branch --show-current 2>/dev/null || true)"
if [ "$BRANCH" = "main" ]; then
  echo "FAIL: Currently on 'main'. Checkout 'course-v2' before running Claude Code!"
  exit 1
fi
if [ "$BRANCH" != "course-v2" ] && [[ "$BRANCH" != v2-m* ]]; then
  echo "WARN: Current branch is '$BRANCH' (expected 'course-v2' or 'v2-m*')."
else
  echo "OK: Branch is '$BRANCH'"
fi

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
  echo "WARN: 'gh auth status' not authenticated — run 'gh auth login' on VPS before unattended PR loop"
fi

# 4. Launchpad files & Vercel lock
for req in SPEC.md CLAUDE.md PROGRESS.md vercel.json .github/workflows/ci.yml .github/workflows/live-eval.yml scripts/verify.sh; do
  if [ ! -f "$req" ]; then
    echo "FAIL: Missing launchpad file '$req'"
    exit 1
  fi
done
python3 - <<'PY'
import json
from pathlib import Path
cfg = json.loads(Path("vercel.json").read_text(encoding="utf-8"))
assert (cfg.get("git") or {}).get("deploymentEnabled") is False, "vercel.json must be deploy-locked on course-v2"
print("OK: Launchpad files present & vercel.json deploy-locked")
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
echo "    Suggested VPS kickoff command:"
echo '    RAGBOT_OFFLINE=1 claude "Implement @SPEC.md following CLAUDE.md strictly from the first pending milestone in PROGRESS.md through V2-M9"'
