#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

# Serialize heavy verification runs across macOS (lockf) and Linux VPS (flock).
if [ "${RAGBOT_VERIFY_LOCKED:-0}" != "1" ]; then
  export RAGBOT_VERIFY_LOCKED=1
  if command -v lockf >/dev/null 2>&1; then
    exec lockf -k /tmp/ragbot-heavy.lock "$0" "$@"
  elif command -v flock >/dev/null 2>&1; then
    exec flock /tmp/ragbot-heavy.lock "$0" "$@"
  fi
fi

# Enforce zero live API spend during verification (empty values also block load_dotenv(override=False)).
export RAGBOT_OFFLINE=1
export LITHOSAI_API_KEY=""
export PINECONE_API_KEY=""
export LOGFIRE_TOKEN=""
export LOGFIRE_API_KEY=""
export WORKOS_CLIENT_ID=""
export WORKOS_COOKIE_PASSWORD=""
export WORKOS_API_KEY=""
export NEXT_PUBLIC_WORKOS_REDIRECT_URI=""
export NODE_OPTIONS="--max-old-space-size=4096"

echo "==> [1/4] Guardrails (Vercel config, secrets, A2UI catalog)"
python3 - <<'PY'
import json
import subprocess
from pathlib import Path

cfg = json.loads(Path("vercel.json").read_text(encoding="utf-8"))
services = cfg.get("services")
assert isinstance(services, dict) and "web" in services and "backend" in services, (
    "vercel.json must define web and backend services"
)

files = subprocess.check_output(["git", "ls-files"], text=True).splitlines()
bad = [
    f for f in files
    if (f == ".env" or f.endswith("/.env") or ".env." in f)
    and not f.endswith(".env.example")
]
assert not bad, f"Tracked .env files forbidden: {bad}"
print("OK: vercel.json config and secret hygiene verified")
PY

uv run python - <<'PY'
import json
from pathlib import Path
from ragbot.a2ui_composer import _catalog_configs

raw = json.loads(Path("catalog/damodaran_catalog.json").read_text(encoding="utf-8"))
assert isinstance(raw, dict) and raw.get("components"), "Invalid damodaran_catalog.json"
_catalog_configs()
print(f"OK: A2UI catalog loaded ({len(raw['components'])} components)")
PY

echo "==> [2/4] Python (ruff, mypy, pytest >=80% coverage)"
uv run ruff check ragbot tests
uv run ruff format --check ragbot tests
uv run mypy ragbot
uv run pytest -q -m "not live" --cov=ragbot --cov-report=term-missing --cov-fail-under=80

echo "==> [3/4] Web (typecheck, lint, vitest, next build)"
if [ ! -d web/node_modules ]; then
  pnpm --dir web install --frozen-lockfile
fi
pnpm --dir web typecheck
pnpm --dir web lint
pnpm --dir web exec vitest run --maxWorkers=2
pnpm --dir web build

echo "==> [4/4] Offline HTTP smoke check"
SMOKE_PORT="${RAGBOT_SMOKE_PORT:-18000}"
uv run ragbot serve --host 127.0.0.1 --port "$SMOKE_PORT" >/tmp/ragbot-verify-server.log 2>&1 &
SERVER_PID=$!
cleanup() {
  kill "$SERVER_PID" 2>/dev/null || true
  wait "$SERVER_PID" 2>/dev/null || true
}
trap cleanup EXIT

SMOKE_PORT="$SMOKE_PORT" uv run python - <<'PY'
import os
import time
import httpx

port = os.environ["SMOKE_PORT"]
base = f"http://127.0.0.1:{port}"
for _ in range(40):
    try:
        res = httpx.get(f"{base}/health", timeout=2.0)
        if res.status_code == 200:
            break
    except Exception:
        time.sleep(0.25)
else:
    raise SystemExit("Offline backend failed to start cleanly")

health = res.json()
assert health["status"] == "ok", health
assert health["keys_configured"] == {"pinecone": False, "lithosai": False}, health

facets = httpx.get(f"{base}/api/corpus/facets", timeout=5.0)
assert facets.status_code == 200, facets.text
data = facets.json()
assert len(data["modules"]) == 13, len(data["modules"])
assert sum(m["total_chunks"] for m in data["modules"]) > 0

catalog = httpx.get(f"{base}/api/course/catalog", timeout=5.0)
if catalog.status_code != 404:
    assert catalog.status_code == 200, catalog.text
    assert len(catalog.json()["courses"]) == 13

print("OK: offline HTTP smoke check passed")
PY

cleanup
trap - EXIT

if [ -f web/playwright.config.ts ] && [ "${SKIP_E2E:-0}" != "1" ]; then
  echo "==> [Bonus] Running Playwright offline E2E suite"
  pnpm --dir web test:e2e
fi

echo "==> ALL CHECKS PASSED"
