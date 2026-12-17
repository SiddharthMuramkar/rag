#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

# Serialize heavy verification runs across macOS (lockf) and Linux VPS (flock).
if [ "${RAGBOT_VERIFY_LOCKED:-0}" != "1" ]; then
  export RAGBOT_VERIFY_LOCKED=1
  if command -v lockf >/dev/null 2>&1; then
    exec lockf -k /tmp/heavy.lock "$0" "$@"
  elif command -v flock >/dev/null 2>&1; then
    exec flock /tmp/heavy.lock "$0" "$@"
  fi
fi

# Enforce zero live API spend during verification (empty values also block load_dotenv(override=False)).
export RAGBOT_OFFLINE=1
export LITHOSAI_API_KEY=""
export PINECONE_API_KEY=""
export AI_GATEWAY_API_KEY=""
export VERCEL_AI_GATEWAY_API_KEY=""
export VERCEL_OIDC_TOKEN=""
export AI_GATEWAY_BASE_URL=""
export RAGBOT_PROVIDER=""
export RAGBOT_ANSWER_MODEL=""
export RAGBOT_TUTOR_MODEL=""
export RAGBOT_WIDGET_MODEL=""
export RAGBOT_ASSESSMENT_MODEL=""
export RAGBOT_JUDGE_MODEL=""
export RAGBOT_FALLBACK_MODELS=""
export RAGBOT_PARALLEL_WIDGETS=""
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

echo "==> [1/5] Guardrails & Pydantic AI 2.80 Framework Check"
CURRENT_BRANCH="$CURRENT_BRANCH" uv run python scripts/check_guardrails.py --with-framework

echo "==> [2/5] Framework, Pedagogy & A2UI Gate (19 test suites)"
FRAMEWORK_TESTS=(
  tests/test_ai_agents.py
  tests/test_observability.py
  tests/test_offline_guard.py
  tests/test_live_mode_dry.py
  tests/test_a2ui_composer.py
  tests/test_contract_sync.py
  tests/test_ai_capabilities.py
  tests/test_slide_linker.py
  tests/test_progress_store.py
  tests/test_adaptive_course_api.py
  tests/test_seven_course_curriculum.py
  tests/test_streaming_and_confusion.py
  tests/test_provider_routing.py
  tests/test_widget_fallbacks.py
  tests/test_widget_schema_and_dedup.py
  tests/test_retrieval_scoping_and_scrubbing.py
  tests/test_pedagogy_invariants.py
  tests/test_async_sse_streaming.py
  tests/test_offline_golden_eval.py
)
uv run pytest -q -m "not live" "${FRAMEWORK_TESTS[@]}"

echo "==> [3/5] Python Quality (ruff, mypy, offline golden eval, full pytest >= 85% coverage)"
uv run ruff check app.py ragbot tests scripts
uv run ruff format --check app.py ragbot tests scripts
uv run mypy app.py ragbot
uv run ragbot eval --min-recall 0.80 --min-grounded 1.0 --max-errors 0 --out eval/offline-summary.json
uv run pytest -q -m "not live" --cov=ragbot --cov-report=term-missing --cov-fail-under=85

echo "==> [4/5] Web Quality (typecheck, lint, vitest coverage, next build)"
if [ ! -d web/node_modules ]; then
  pnpm --dir web install --frozen-lockfile
fi
pnpm --dir web typecheck
pnpm --dir web lint
pnpm --dir web test:coverage --maxWorkers=2
pnpm --dir web build

echo "==> [5/5] Backend HTTP Smoke (Phase A Offline + Restart, Phase B Live HMAC) & Playwright E2E"
uv run python scripts/smoke_backend.py --log-file /tmp/ragbot-verify-server.log

if [ -f web/playwright.config.ts ] && [ "${SKIP_E2E:-0}" != "1" ]; then
  echo "==> [5/5b] Running Playwright offline E2E suite"
  pnpm --dir web test:e2e
fi

echo "==> ALL 5 CHECK STAGES PASSED"
