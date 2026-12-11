# Milestone Progress Tracker (`course-v2`)

Integration branch: `course-v2` (all milestone PRs target `course-v2`; `main` remains frozen until post-`V2-M9` human review).
Source of truth: [SPEC.md](./SPEC.md) §10.

## Diversified v2 Milestones (7 Unified Courses · 45 Lessons · Pydantic AI 2.80 · 17 A2UI Widgets)

| Milestone | Title | Branch | Agent Budget | Status | PR | Merge SHA | Verified (`./scripts/verify.sh`) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| V2-M0 | Launchpad: `course-v2` + WorkOS baseline, v2 `SPEC.md`, `CLAUDE.md`, 5-job CI, Vercel lock | `course-v2` | — | `done` | — | `abea723` | yes |
| V2-M1 | Pydantic AI 2.80 Capabilities, Adaptive Confusion Engine & Token Streaming | `v2-m1-pydantic-ai-capabilities` | 1 agent, 0 worktrees | `done` | #31 | `973b861` | yes |
| V2-M2 | Unified Multi-Modal RAG (7 Course Scopes + 2,772 Slide PNG Linker + Vision Cache) | `v2-m2-multimodal-unified-rag` | 1 agent, 0 worktrees | `done` | #32 | `5f5a556` | yes |
| V2-M3 | WorkOS HMAC Identity Bridge, Dual `ProgressStore` (SQLite/Postgres) & 1→7 Unlock FSM | `v2-m3-user-progress-store` | 1 agent, 0 worktrees | `done` | #33 | `650c78d` | yes |
| V2-M4 | Adaptive Course API, Auto-Welcome (`welcome_lesson`), Confusion Widget Swap & `answer_delta` SSE | `v2-m4-adaptive-course-api` | 1 agent, 0 worktrees | `done` | #34 | `2d46815` | yes |
| V2-M5 | Canonical 7-Course, 45-Lesson Beginner Curriculum (Backend + Web Sync + Retrieval Proof) | `v2-m5-seven-course-curriculum` | Lead + 2 worktrees | `done` | #35 | `0a55aba` | yes |
| V2-M6 | A2UI v1.0 17-Widget Expansion (3 New Pure-SVG Widgets) & Real PNG `SlideDeckViewer` | `v2-m6-a2ui-17-widgets` | Lead + 3 worktrees | `done` | #36 | `e67bdfc` | yes |
| V2-M7 | Course-First Beginner Studio UI (7-Class Journey Map, Auto-Welcome, Confusion Breakout) | `v2-m7-course-first-studio-ui` | Lead + 2 worktrees | `done` | #37 | `ef6d6d6` | yes |
| V2-M8 | Full Playwright Offline E2E Journey Audit, Live Dry Verification & README | `v2-m8-e2e-journey-audit` | 1 agent, 0 worktrees | `done` | #38 | `3efee35` | yes |
| V2-M9 | Final Hardening (`>= 82%` Coverage, 17-Widget Contrast/A11y Audit & Release Sign-Off) | `v2-m9-final-hardening` | 1 agent, 0 worktrees | `done` | #39 | `638ba68` | yes |

## Post-M9 Deep Audit & Fine-Tuning

One PR per audit, into `course-v2`. Each runs a read-only audit wave first, then implementation workers in isolated
git worktrees with disjoint file ownership, then one `./scripts/verify.sh` by the lead.

| Audit | Title | Branch | Agent Budget | Status | PR | Merge SHA | Verified (`./scripts/verify.sh`) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| V2-A1 | Deep Swarm Audit, Live-Path Hardening & 17-Widget UX Polish (HMAC on every route, durable grading, persisted assessments, incremental streaming, slide PNGs, multi-click adaptation, WCAG 1.4.11, E2E) | `v2-a1-deep-audit-hardening` | Lead + 4 read-only auditors + 4 worktree workers | `done` | — | — | yes |

## Update Rule

Each milestone PR updates its own row on its feature branch before merge (`Status` -> `done`, `Verified` -> `yes`, plus `PR` once opened if desired; the following milestone PR fills in the previous row's squash `Merge SHA`). Never push directly to `course-v2` or `main`: every milestone change reaches `course-v2` through a PR squash-merged after all 5 CI checks pass.

---

<details>
<summary>Archive: Completed v1 Milestones (`oneit` → `main` via PR #27)</summary>

| Milestone | Title | Branch | Status | PR | Merge SHA | Verified |
| --- | --- | --- | --- | --- | --- | --- |
| M0 | Launchpad: SPEC, CLAUDE, CI, Vercel lock, offline guard | `oneit` | `done` | — | initial | yes |
| M1 | Pydantic AI Core, Provider Factory & Logfire Instrumentation | `m1-pydantic-ai-core` | `done` | — | `18a42e2` | yes |
| M2 | Retriever Protocol & Zero-Key `LocalCorpusRetriever` | `m2-local-retriever` | `done` | — | `9d0db59` | yes |
| M3 | Canonical 13-Course Curriculum Graph, Post-Class Bank & Lesson FSM | `m3-course-curriculum-fsm` | `done` | — | `9c7eed6` | yes |
| M4 | Flow-State Course HTTP/SSE API, Assessment Engine & Action Bridge | `m4-course-api-sse` | `done` | #21 | `2f0c23b` | yes |
| M5 | A2UI v1.0 Catalog Expansion (14 Widgets, 8 Presets) & Contract Sync Gates | `m5-a2ui-catalog-sync` | `done` | #23 | `3a47915` | yes |
| M6 | Colorful Design System, Upgraded 10 Widgets & 4 New Pure-SVG Widgets | `m6-colorful-widgets` | `done` | #24 | `8ab0c3e` | yes |
| M7 | Flow-State Lesson Studio Frontend, Progress Persistence & Exam UX | `m7-flow-studio-ui` | `done` | #25 | `56f7855` | yes |
| M8 | Playwright Offline E2E Suite, Hardening & Production Readiness Audit | `m8-e2e-audit` | `done` | #26 | merged (#27) | yes |

</details>
