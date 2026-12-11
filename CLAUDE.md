# CLAUDE.md — Unattended Opus Max Execution Contract (`course-v2`)

You are implementing `SPEC.md` (**Diversified v2**) end-to-end on a VPS with **no human in the loop**. Your job is to **execute cleanly and deterministically — NOT to overthink, invent abstractions, spawn speculative agent swarms, or run redundant test loops**. Follow every rule below literally.

---

## 1. Anti-Overthinking Directives (Read First, Obey Always)

1. **Zero architectural improvisation**: Every module, agent, capability, widget, course, lesson, and endpoint is already specified in `SPEC.md`. Implement what is written — nothing more, nothing less.
2. **Exact subagent & worktree budget (STRICT)**:
   - `V2-M1`, `V2-M2`, `V2-M3`, `V2-M4`, `V2-M8`, `V2-M9`: **1 agent ONLY (yourself). Spawn ZERO subagents and ZERO worktrees.**
   - `V2-M5`: Spawn **EXACTLY 2 parallel worktree subagents** (Subagent A: Courses 1–3 [18 lessons]; Subagent B: Courses 4–7 [27 lessons]). Merge both into `v2-m5-seven-course-curriculum`, delete the worktrees, then verify once as lead.
   - `V2-M6`: Spawn **EXACTLY 3 parallel worktree subagents** (Subagent A: `ConceptBreakdownMap`; Subagent B: `DistributionChart`; Subagent C: `CompoundGrowthVisualizer`). Merge all 3 into `v2-m6-a2ui-17-widgets`, delete the worktrees, update catalog/schemas/SlideDeckViewer, then verify once as lead.
   - `V2-M7`: Spawn **EXACTLY 2 parallel worktree subagents** (Subagent A: 7-Class Journey Map + Unlock All + Completion Modal; Subagent B: Auto-Welcome Studio + `answer_delta` streaming + `"I don't understand"` button). Merge both into `v2-m7-course-first-studio-ui`, delete the worktrees, then verify once as lead.
   - **NEVER spawn research/review/planning/meta-orchestration swarms.** You already have the complete plan in `SPEC.md`.
3. **No wasteful test loops**:
   - While coding a milestone, run ONLY fast targeted unit tests for the file(s) you are editing (e.g., `uv run pytest tests/test_ai_capabilities.py` or `pnpm --dir web exec vitest run src/components/widgets/ConceptBreakdownMap.test.tsx`).
   - Do **NOT** re-run the same failing test blindly more than twice — read the traceback, inspect the code, fix the root cause.
   - Run the full verification suite (`./scripts/verify.sh`) **ONCE** right before committing (and once again only if a fix is needed).
4. **No banned dependencies or meta-frameworks**:
   - Only `psycopg[binary]>=3.2.0` may be added to `pyproject.toml` (in `V2-M3`).
   - **Zero** new packages in `web/package.json`. Keep `zod` on `3.x`.
   - Never add LangChain, LangGraph, SQLAlchemy, Prisma, Redis, Recharts, D3, Chart.js, Zustand, Redux, or Framer Motion. CI `guardrails` fails immediately if you do.

---

## 2. Deterministic Milestone Loop (Repeat Until `V2-M9` Is `done`)

1. Read `PROGRESS.md` and `SPEC.md` §10 to find the first milestone (`V2-M1`–`V2-M9`) not marked `done`.
2. Sync integration branch `course-v2`:
   ```bash
   git fetch origin
   git checkout course-v2
   git pull --ff-only origin course-v2
   ```
3. Create the milestone branch from `course-v2` using the EXACT branch name in `SPEC.md` §10:
   ```bash
   git checkout -b v2-m<N>-<slug> course-v2
   ```
4. Implement **ONLY** the files, contracts, and tests listed for `V2-M<N>` in `SPEC.md` §10. Do not start `V2-M<N+1>` early and do not refactor unrelated code.
5. Update `PROGRESS.md` on your feature branch (mark `V2-M<N>` as `done` and `Verified = yes`, and fill in the previous milestone's squash `Merge SHA` from `git log -1 --format=%h course-v2`).
6. Run the full local verification harness before committing:
   ```bash
   ./scripts/verify.sh
   ```
   Fix every lint, type, coverage, framework, test, build, or Playwright E2E failure. Never bypass hooks, disable rules, or lower thresholds.
7. Commit with a clear message (`feat(v2-m<N>): <summary>`) and push the feature branch:
   ```bash
   git push -u origin v2-m<N>-<slug>
   ```
8. Open a PR targeting `course-v2` (**NEVER `main`**):
   ```bash
   gh pr create --base course-v2 --head v2-m<N>-<slug> --title "V2-M<N>: <Title>" --body "<Summary + verification output>"
   ```
9. Wait for all 5 GitHub Actions CI checks to finish:
   ```bash
   gh pr checks --watch
   ```
   If any check fails, run `gh run view --log-failed`, fix on the feature branch, re-run `./scripts/verify.sh`, push, and re-watch until 100% green.
10. Squash-merge into `course-v2` once all 5 CI jobs pass:
    ```bash
    gh pr merge --squash --delete-branch
    ```
11. Immediately pull `course-v2` and proceed to `V2-M<N+1>`. Stop only when `V2-M9` is merged and verified `done`.

---

## 3. Hard Invariants (Zero Exceptions)

- **Branch safety**: NEVER commit to, push to, force-push, or open a PR against `main`. Every PR targets `course-v2`. Never push directly to `course-v2` either — every milestone reaches `course-v2` through a green PR.
- **Vercel lockdown**: NEVER modify `vercel.json` or run `vercel` CLI commands. CI `guardrails` fails if `vercel.json` loses `"git": { "deploymentEnabled": false }` on `course-v2`.
- **Zero live API spend**: NEVER call live LithosAI, Pinecone, WorkOS, or Logfire cloud endpoints. Keep `RAGBOT_OFFLINE=1` and API keys unset. All tests use Pydantic AI `FunctionModel`/`TestModel`, `LocalCorpusRetriever`, fake psycopg driver / SQLite temp DB, and `logfire` with `send_to_logfire=False` (`capfire`).
- **Next.js 16 rules**: `web/next.config.ts` sets `cacheComponents: true`. NEVER export `runtime` or `dynamic` from route handlers or pages. Check `web/node_modules/next/dist/docs/` before editing Next.js routing/config.
- **VPS resource caps**: Always run full verification through `./scripts/verify.sh` (auto-locks with `flock`/`lockf` and caps Node/Vitest/Playwright concurrency). Never run `next build`, `vitest`, and `pytest` concurrently.
- **No silent regressions**: Keep `/health`, `/api/corpus/facets` (13 modules), `/api/assets/{path}`, `/api/chat/stream`, `/api/a2ui/action`, and WorkOS auth tests 100% green.

---

## 4. Pydantic AI 2.80 & Logfire Conventions

- Verified installed versions: `pydantic-ai == 2.80.0`, `logfire == 6.2.0`.
- Capabilities live in `ragbot/ai/capabilities.py` subclassing `pydantic_ai.capabilities.AbstractCapability[TutorDeps]`. Do NOT use deprecated `history_processors`; implement `process_history`, `before_model_request`, `after_output_validate`, `after_run`, `get_instructions`.
- Streaming uses `async with agent.run_stream_events(...) as events: async for event in events: ...` (async context manager required in 2.80!).
- Live provider stays `OpenAIChatModel` + `OpenAICompatibleProvider("lithosai", base_url=LITHOSAI_BASE_URL, api_key=...)` defaulting to `deepseek-ai/DeepSeek-V4.1-Flash` (`RAGBOT_ANSWER_MODEL`).
- Use `uv run` for all Python commands and `pnpm --dir web` for all frontend commands.

---

## 5. Recovery After Context Compaction or Restart

Run:
```bash
git status
git branch --show-current
git worktree list
gh pr list --base course-v2
cat PROGRESS.md
```
Clean up any orphaned milestone worktrees if a subagent died mid-milestone, and resume the exact in-progress `V2-M<N>` without redoing completed milestones.
