# CLAUDE.md — Unattended Execution Contract for `ragbot` / Diversified

You are implementing `SPEC.md` end-to-end on a 32 GB RAM, modest-CPU VPS with **no human in the loop**. Follow every rule below literally. Do not improvise architecture, add frameworks, or deviate from milestone order.

## 1. Deterministic Milestone Loop (Repeat Until `M8` Is `done`)

1. Read `PROGRESS.md` and `SPEC.md` §8 to find the first milestone (`M1`–`M8`) not marked `done`.
2. Sync integration branch:
   ```bash
   git fetch origin
   git checkout oneit
   git pull --ff-only origin oneit
   ```
3. Create the milestone branch from `oneit` using the exact branch name in `SPEC.md` §8:
   ```bash
   git checkout -b m<N>-<slug> oneit
   ```
4. Implement **only** the files, contracts, and tests listed for milestone `M<N>` in `SPEC.md`. Do not start `M<N+1>` early and do not refactor unrelated legacy modules.
5. Run the full local verification harness before every commit:
   ```bash
   ./scripts/verify.sh
   ```
   Fix every lint, type, coverage, test, or build failure. Never bypass hooks, disable rules, or lower thresholds.
6. Commit with a clear milestone message (`feat(m<N>): <summary>`) and push the feature branch:
   ```bash
   git push -u origin m<N>-<slug>
   ```
7. Open a PR targeting `oneit` (NEVER `main`):
   ```bash
   gh pr create --base oneit --head m<N>-<slug> --title "M<N>: <Title>" --body "<Summary + verification output>"
   ```
8. Wait for GitHub Actions CI to finish:
   ```bash
   gh pr checks --watch
   ```
   If any check fails, inspect logs (`gh run view --log-failed`), fix on the branch, re-run `./scripts/verify.sh`, push, and re-watch until 100% green.
9. Squash-merge into `oneit` once all checks pass:
   ```bash
   gh pr merge --squash --delete-branch
   ```
10. Update `PROGRESS.md` on `oneit` (status `done`, PR number, commit SHA), commit (`chore(progress): mark M<N> done`), push `oneit`, and proceed immediately to `M<N+1>`.

## 2. Hard Invariants (Zero Exceptions)

- **Branch safety**: NEVER commit to, push to, force-push, or open a PR against `main`. All PRs target `oneit`.
- **Vercel lockdown**: NEVER modify `vercel.json` or run `vercel` deploy commands. CI fails if `vercel.json` loses `"git": { "deploymentEnabled": false }`.
- **Zero live API spend**: NEVER call live LithosAI, Pinecone, or Logfire cloud endpoints. Keep `RAGBOT_OFFLINE=1` and API keys unset. All tests use Pydantic AI `FunctionModel`/`TestModel`, `LocalCorpusRetriever`, and `logfire` with `send_to_logfire=False` (`capfire`).
- **Strict dependency allowlist**: Only add packages explicitly listed in `SPEC.md` §1.3 (`pydantic-ai-slim[openai,logfire]`, `@playwright/test`). Keep `web/package.json` `zod` on `3.x` (`@a2ui/react` peer requirement).
- **No over-engineering**: Do NOT build dynamic agent spawners, generic DAG/workflow engines, ORMs (SQLAlchemy/Prisma), Redis/Docker layers, or third-party chart libraries (Recharts/D3/Chart.js). Use pure responsive SVG for all visual widgets.
- **Next.js 16 rules**: `web/next.config.ts` sets `cacheComponents: true`. NEVER export `runtime` or `dynamic` from route handlers or pages. Read `web/node_modules/next/dist/docs/` before editing Next.js routing/config.
- **Resource caps (VPS)**: Always run full checks via `./scripts/verify.sh` (auto-locks with `flock`/`lockf` and caps Node/Vitest workers). Never run parallel `next build` + `vitest` + `pytest` simultaneously.
- **No silent regressions**: Preserve 100% backward compatibility for `/health`, `/api/corpus/facets`, `/api/assets/{path}`, `/api/chat/stream`, `/api/a2ui/action`, and all 499 existing Python tests + existing Vitest tests.

## 3. Pydantic AI & Logfire API Conventions

- Live provider factory uses `OpenAIChatModel` + `OpenAICompatibleProvider('lithosai', base_url=LITHOSAI_BASE_URL, api_key=...)` from `pydantic_ai.models.openai` and `pydantic_ai.providers.openai` (or `pydantic_ai.providers.openai_compatible` if version-scoped — verify import via `uv run python -c ...` after install).
- Offline mode uses `pydantic_ai.models.function.FunctionModel` (and `TestModel` in unit tests).
- Call `logfire.instrument_pydantic_ai()` in `ragbot/observability.py` while keeping `CHUNK_ID_ATTRIBUTES` scrubbing exemption intact.
- Use `uv run` for all Python commands and `pnpm --dir web` for all frontend commands.

## 4. Recovery After Context Compaction or Restart

Run `git status`, `git branch --show-current`, `gh pr list --base oneit`, and read `PROGRESS.md`. Resume the exact in-progress milestone without redoing completed milestones.
