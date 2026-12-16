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

echo "==> [1/4] Guardrails & Pydantic -> TypeScript Contract Sync"
CURRENT_BRANCH="$CURRENT_BRANCH" uv run python scripts/check_guardrails.py

echo "==> [2/4] Python Quality (ruff, mypy, ingestion + eval, pytest coverage)"
PY_TARGETS=(app.py core persistence retrieval widgets agent assessment mastery api)
uv run ruff check "${PY_TARGETS[@]}" scripts tests
uv run ruff format --check "${PY_TARGETS[@]}" scripts tests
uv run mypy "${PY_TARGETS[@]}"
uv run python -m retrieval.cli ingest
uv run python -m retrieval.cli eval
uv run pytest -q -m "not live" --cov=core --cov=persistence --cov=retrieval --cov=widgets --cov=agent --cov=assessment --cov=mastery --cov=api --cov-report=term-missing --cov-fail-under=85

echo "==> [3/4] Web Quality (typecheck, lint, vitest coverage, next build)"
if [ ! -d web/node_modules ]; then
  pnpm --dir web install --frozen-lockfile
fi
pnpm --dir web typecheck
pnpm --dir web lint
pnpm --dir web test:coverage --maxWorkers=2
pnpm --dir web build

echo "==> [4/4] Backend HTTP Smoke"
uv run python scripts/smoke_backend.py --log-file /tmp/diversified-verify-server.log

echo "==> ALL 4 VERIFICATION STAGES PASSED"
