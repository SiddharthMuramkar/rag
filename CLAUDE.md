# Diversified — Maintainer & Agent Rules

1. **Authoritative architecture**: Build strictly by phase (Phase 0 → Phase 7). Do not start Phase N+1 until Phase N is verified.
2. **Hard boundaries (tested by `tests/test_boundaries.py`)**:
   - `core/domain/` imports ONLY Python stdlib + `pydantic`. Zero framework, DB, provider, or web imports.
   - `core/finance/` imports ONLY Python stdlib. Every numeric calculation runs in Python or a widget — never inside an LLM prompt.
   - `pinecone` is imported ONLY in `retrieval/adapters/pinecone_store.py`.
   - Provider SDKs (`openai`, `anthropic`, `pydantic_ai.providers`, `pydantic_ai.models`) appear ONLY in `agent/adapters/` or `retrieval/adapters/`.
   - Assessment runtime (`assessment/runtime.py`, `assessment/sampler.py`, `assessment/grader.py`, `assessment/remediation.py`, `api/assessment.py`) NEVER imports `agent` or `retrieval`.
   - No core-path `.py` file exceeds 300 lines (`<= 300` enforced by `tests/test_boundaries.py`).
   - Every active package ships with a plain-language `ARCHITECTURE.md`.
3. **Next.js 16 rule**: `web/next.config.ts` sets `cacheComponents: true`. Never export `runtime` or `dynamic` from App Router files.
4. **Heavy verification**: Always run full verification through `./scripts/verify.sh` (automatically serialized via `lockf`/`flock` with zero live API spend).
5. **Anti-requirements**: No streaks, badges, points, leaderboards, or countdown timers anywhere. No silent fallbacks or placeholder `foo`/`bar` data.
