#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

# Serialize heavy verification runs across macOS (lockf) and Linux (flock).
if [ "${DIVERSIFIED_VERIFY_LOCKED:-0}" != "1" ]; then
  export DIVERSIFIED_VERIFY_LOCKED=1
  if command -v lockf >/dev/null 2>&1; then
    exec lockf -k /tmp/heavy.lock "$0" "$@"
  elif command -v flock >/dev/null 2>&1; then
    exec flock /tmp/heavy.lock "$0" "$@"
  fi
fi

# Enforce zero live API spend during verification.
export RAGBOT_OFFLINE=1
export LITHOSAI_API_KEY=""
export LITHOSAI_BASE_URL=""
export PINECONE_API_KEY=""
export OPENAI_API_KEY=""
export ANTHROPIC_API_KEY=""
export AI_GATEWAY_API_KEY=""
export VERCEL_AI_GATEWAY_API_KEY=""
export VERCEL_OIDC_TOKEN=""
export LOGFIRE_TOKEN=""
export LOGFIRE_API_KEY=""
export WORKOS_CLIENT_ID=""
export WORKOS_COOKIE_PASSWORD=""
export WORKOS_API_KEY=""
export NEXT_PUBLIC_WORKOS_REDIRECT_URI=""
export DATABASE_URL=""
export RAGBOT_BFF_HMAC_SECRET=""
export NODE_OPTIONS="--max-old-space-size=4096"

CURRENT_BRANCH="$(git branch --show-current 2>/dev/null || true)"

echo "==> [1/5] Guardrails, Pydantic -> TypeScript Contract Sync & Lessons"
CURRENT_BRANCH="$CURRENT_BRANCH" uv run python scripts/check_guardrails.py
uv run python scripts/publish_lessons.py --check
uv run python scripts/publish_labs.py --check

echo "==> [2/5] Python Quality (ruff, mypy, ingestion + eval, pytest coverage)"
PY_TARGETS=(app.py core persistence retrieval agent classroom labs assessment mastery api)
uv run ruff check "${PY_TARGETS[@]}" scripts tests
uv run ruff format --check "${PY_TARGETS[@]}" scripts tests
uv run mypy "${PY_TARGETS[@]}"
uv run python -m retrieval.cli ingest
uv run python -m retrieval.cli eval
uv run python -m retrieval.cli eval-beginner
uv run pytest -q --cov=core --cov=persistence --cov=retrieval --cov=agent --cov=classroom --cov=labs --cov=assessment --cov=mastery --cov=api --cov-report=term-missing --cov-fail-under=85

echo "==> [3/5] Web Quality (typecheck, lint, vitest coverage, next build)"
if [ ! -d web/node_modules ]; then
  pnpm --dir web install --frozen-lockfile
fi
pnpm --dir web typecheck
pnpm --dir web lint
pnpm --dir web test:coverage --maxWorkers=2
pnpm --dir web build

echo "==> [3b/5] Picture Sweep (all 489 Lesson Widgets, Light + Dark text & graphics)"
pnpm --dir web test:pictures

echo "==> [4/5] Backend HTTP Smoke"
uv run python scripts/smoke_backend.py --log-file /tmp/diversified-verify-server.log

# Uses the stage 3 build (web/.next) and the stage 2 index (data/pipeline/05_index.jsonl). Runs inside the
# lock this script already holds, so it must not call lockf/flock again. SKIP_E2E=1 skips it.
echo "==> [5/5] Browser E2E (Playwright, offline)"
E2E_SKIP_REASON=""
if [ "${SKIP_E2E:-0}" = "1" ]; then
  E2E_SKIP_REASON="SKIP_E2E=1 is set"
elif [ ! -f web/playwright.config.ts ]; then
  E2E_SKIP_REASON="web/playwright.config.ts not found"
fi
if [ -n "$E2E_SKIP_REASON" ]; then
  echo "SKIPPED stage 5: ${E2E_SKIP_REASON}; the Playwright browser suite did not run."
else
  pnpm --dir web test:e2e
fi

if [ -n "$E2E_SKIP_REASON" ]; then
  echo "==> VERIFICATION STAGES 1-4 PASSED; STAGE 5 (BROWSER E2E) SKIPPED: ${E2E_SKIP_REASON}"
else
  echo "==> ALL 5 VERIFICATION STAGES PASSED"
fi
