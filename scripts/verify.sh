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
export DATABASE_URL=""
export RAGBOT_BFF_HMAC_SECRET=""
export NODE_OPTIONS="--max-old-space-size=4096"

CURRENT_BRANCH="$(git branch --show-current 2>/dev/null || true)"

echo "==> [1/5] Guardrails (Vercel lock, secrets, allowlist, Next.js 16, A2UI catalog)"
CURRENT_BRANCH="$CURRENT_BRANCH" python3 - <<'PY'
import json
import os
import re
import subprocess
import tomllib
from pathlib import Path

branch = os.environ.get("CURRENT_BRANCH", "")

cfg = json.loads(Path("vercel.json").read_text(encoding="utf-8"))
services = cfg.get("services")
assert isinstance(services, dict) and "web" in services and "backend" in services, (
    "vercel.json must define web and backend services"
)
if branch == "course-v2" or branch.startswith("v2-m"):
    git_cfg = cfg.get("git") or {}
    assert git_cfg.get("deploymentEnabled") is False, (
        "vercel.json must keep git.deploymentEnabled=false on course-v2 / v2-m* branches"
    )

files = subprocess.check_output(["git", "ls-files"], text=True).splitlines()
bad_env = [
    f for f in files
    if (f == ".env" or f.endswith("/.env") or ".env." in f)
    and not f.endswith(".env.example")
]
assert not bad_env, f"Tracked .env files forbidden: {bad_env}"

py = tomllib.loads(Path("pyproject.toml").read_text(encoding="utf-8"))
py_deps = py.get("project", {}).get("dependencies", [])
py_names = {re.split(r"[<>=!~;\[\s]", d.strip(), maxsplit=1)[0].lower() for d in py_deps}
allowed_py = {
    "pinecone", "openai", "logfire", "python-dotenv", "fastapi",
    "uvicorn", "pydantic", "a2ui-agent-sdk", "pydantic-ai-slim", "psycopg",
}
banned_py = {
    "langchain", "langchain-core", "langgraph", "llama-index", "crewai",
    "autogen", "sqlalchemy", "sqlmodel", "alembic", "redis", "celery", "dramatiq", "django",
}
assert not (py_names & banned_py), f"Banned Python dependencies found: {sorted(py_names & banned_py)}"
extra_py = py_names - allowed_py
assert not extra_py, f"Unlisted Python dependencies (SPEC §1.3): {sorted(extra_py)}"

pkg = json.loads(Path("web/package.json").read_text(encoding="utf-8"))
web_deps = {**pkg.get("dependencies", {}), **pkg.get("devDependencies", {})}
banned_web = {
    "recharts", "chart.js", "react-chartjs-2", "d3", "plotly.js", "echarts",
    "apexcharts", "victory", "zustand", "redux", "@reduxjs/toolkit", "mobx",
    "jotai", "recoil", "framer-motion", "prisma", "@prisma/client", "drizzle-orm",
}
bad_web = set(web_deps) & banned_web
assert not bad_web, f"Banned web dependencies found: {sorted(bad_web)}"
zod_ver = str(pkg.get("dependencies", {}).get("zod", ""))
assert re.match(r"^[~^]?3\.", zod_ver), f"web/package.json zod must stay on 3.x, got {zod_ver!r}"

bad_next = []
for p in Path("web/src/app").rglob("*.ts*"):
    if ".test." in p.name:
        continue
    text = p.read_text(encoding="utf-8")
    if re.search(r"^\s*export\s+const\s+(runtime|dynamic)\s*=", text, re.MULTILINE):
        bad_next.append(str(p))
assert not bad_next, f"Next.js 16 cacheComponents forbids runtime/dynamic exports in: {bad_next}"

progress_text = Path("PROGRESS.md").read_text(encoding="utf-8")
for m in [f"V2-M{i}" for i in range(10)]:
    assert f"| {m} |" in progress_text, f"PROGRESS.md missing row for {m}"

print(f"OK: guardrails passed (branch={branch or 'detached'}, py_deps={len(py_names)}, zod={zod_ver})")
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

echo "==> [2/5] Pydantic AI 2.80 & Logfire Framework Gate"
uv run python - <<'PY'
import pydantic_ai
from pydantic_ai.capabilities import AbstractCapability, Hooks
from ragbot.ai.agents import (
    a2ui_widget_composer_agent,
    eval_grounding_judge_agent,
    finance_tutor_agent,
    lesson_assessment_agent,
)
from ragbot.config import LITHOSAI_MODEL, Settings
from ragbot.observability import CHUNK_ID_ATTRIBUTES, configure_logfire

assert Settings().answer_model == "deepseek-ai/DeepSeek-V4.1-Flash" == LITHOSAI_MODEL
for agent in (
    finance_tutor_agent,
    a2ui_widget_composer_agent,
    lesson_assessment_agent,
    eval_grounding_judge_agent,
):
    assert agent.model is None, f"{agent.name} must defer live model binding until runtime"
configure_logfire(Settings(offline=True))
assert "chunk_id" in CHUNK_ID_ATTRIBUTES and "lesson.id" in CHUNK_ID_ATTRIBUTES
print(f"OK: pydantic_ai={pydantic_ai.__version__} agents & Logfire verified")
PY

FRAMEWORK_TESTS=(
  tests/test_ai_agents.py
  tests/test_observability.py
  tests/test_offline_guard.py
  tests/test_live_mode_dry.py
  tests/test_a2ui_composer.py
  tests/test_contract_sync.py
)
for extra in \
  tests/test_ai_capabilities.py \
  tests/test_slide_linker.py \
  tests/test_progress_store.py \
  tests/test_adaptive_course_api.py \
  tests/test_seven_course_curriculum.py; do
  if [ -f "$extra" ]; then
    FRAMEWORK_TESTS+=("$extra")
  fi
done
uv run pytest -q -m "not live" "${FRAMEWORK_TESTS[@]}"

echo "==> [3/5] Python Quality (ruff, mypy, full pytest coverage)"
uv run ruff check ragbot tests
uv run ruff format --check ragbot tests
uv run mypy ragbot
COV_FLOOR=80
if grep -Eq '^\| V2-M9 \|.*\| `done` \|' PROGRESS.md; then
  COV_FLOOR=82
fi
echo "Enforcing Python coverage >= ${COV_FLOOR}%"
uv run pytest -q -m "not live" --cov=ragbot --cov-report=term-missing --cov-fail-under="$COV_FLOOR"

echo "==> [4/5] Web Quality (typecheck, lint, vitest, next build)"
if [ ! -d web/node_modules ]; then
  pnpm --dir web install --frozen-lockfile
fi
pnpm --dir web typecheck
pnpm --dir web lint
pnpm --dir web exec vitest run --maxWorkers=2
pnpm --dir web build

echo "==> [5/5] Offline HTTP Smoke, SQLite Persistence & Playwright E2E"
SMOKE_PORT="${RAGBOT_SMOKE_PORT:-18000}"
TMP_STATE_DB="$(mktemp /tmp/ragbot-verify-state-XXXXXX.db)"
export RAGBOT_STATE_DB="$TMP_STATE_DB"
uv run ragbot serve --host 127.0.0.1 --port "$SMOKE_PORT" >/tmp/ragbot-verify-server.log 2>&1 &
SERVER_PID=$!
cleanup() {
  kill "$SERVER_PID" 2>/dev/null || true
  wait "$SERVER_PID" 2>/dev/null || true
  rm -f "$TMP_STATE_DB"
}
trap cleanup EXIT

SMOKE_PORT="$SMOKE_PORT" uv run python - <<'PY'
import os
import re
import time
from pathlib import Path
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

progress_md = Path("PROGRESS.md").read_text(encoding="utf-8")
m5_done = bool(re.search(r"^\| V2-M5 \|.*\| `done` \|", progress_md, re.MULTILINE))

catalog = httpx.get(f"{base}/api/course/catalog", timeout=5.0)
assert catalog.status_code == 200, catalog.text
cat_json = catalog.json()
course_count = len(cat_json["courses"])
if m5_done:
    assert course_count == 7, f"Post-V2-M5 must serve 7 courses, got {course_count}"
    assert cat_json.get("total_lessons") == 45, cat_json.get("total_lessons")
else:
    assert course_count in (7, 13), course_count

get_prog = httpx.get(f"{base}/api/course/progress", params={"learner_id": "verify-smoke"}, timeout=5.0)
assert get_prog.status_code == 200 and get_prog.json()["persisted"] is True, get_prog.text
post_prog = httpx.post(
    f"{base}/api/course/progress",
    json={"learner_id": "verify-smoke", "state": get_prog.json()["state"]},
    timeout=5.0,
)
assert post_prog.status_code == 200 and post_prog.json()["persisted"] is True, post_prog.text

journey = httpx.get(f"{base}/api/course/journey", timeout=5.0)
if journey.status_code != 404:
    assert journey.status_code == 200 and "journey" in journey.json(), journey.text

print(f"OK: offline HTTP smoke & SQLite persistence passed ({course_count} courses)")
PY

cleanup
trap - EXIT
unset RAGBOT_STATE_DB

if [ -f web/playwright.config.ts ] && [ "${SKIP_E2E:-0}" != "1" ]; then
  echo "==> [5/5b] Running Playwright offline E2E suite"
  pnpm --dir web test:e2e
fi

echo "==> ALL 5 CHECK STAGES PASSED"
