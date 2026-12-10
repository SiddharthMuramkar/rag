# Milestone Progress Tracker (`oneit`)

Integration branch: `oneit` (all milestone PRs target `oneit`; `main` remains frozen until final human review).
Source of truth: [SPEC.md](./SPEC.md) §8.

| Milestone | Title | Branch | Status | PR | Merge SHA | Verified (`./scripts/verify.sh`) |
| --- | --- | --- | --- | --- | --- | --- |
| M0 | Launchpad: SPEC, CLAUDE, CI, Vercel lock, offline guard | `oneit` | `done` | — | initial | yes |
| M1 | Pydantic AI Core, Provider Factory & Logfire Instrumentation | `m1-pydantic-ai-core` | `done` | — (pushed to `oneit` directly) | `18a42e2` | yes |
| M2 | Retriever Protocol & Zero-Key `LocalCorpusRetriever` | `m2-local-retriever` | `done` | — (pushed to `oneit` directly) | `9d0db59` | yes |
| M3 | Canonical 13-Course Curriculum Graph, Post-Class Bank & Lesson FSM | `m3-course-curriculum-fsm` | `done` | — (pushed to `oneit` directly) | `9c7eed6` | yes |
| M4 | Flow-State Course HTTP/SSE API, Assessment Engine & Action Bridge | `m4-course-api-sse` | `done` | #21 | `2f0c23b` | yes |
| M5 | A2UI v1.0 Catalog Expansion (14 Widgets, 8 Presets) & Contract Sync Gates | `m5-a2ui-catalog-sync` | `done` | #23 | `3a47915` | yes |
| M6 | Colorful Design System, Upgraded 10 Widgets & 4 New Pure-SVG Widgets | `m6-colorful-widgets` | `done` | #24 | `8ab0c3e` | yes |
| M7 | Flow-State Lesson Studio Frontend, Progress Persistence & Exam UX | `m7-flow-studio-ui` | `done` | #25 | `56f7855` | yes |
| M8 | Playwright Offline E2E Suite, Hardening & Production Readiness Audit | `m8-e2e-audit` | `done` | #26 | — (the squash commit on `oneit` titled `M8: …`; no later milestone PR records it) | yes |

## Update Rule

Each milestone PR updates its own row before it is merged (`Status` -> `done`, `PR`, `Verified`). The squash-merge SHA exists only after GitHub merges the PR, so the next milestone's PR fills in the previous row's `Merge SHA`. Never push directly to `oneit` or `main`: every change reaches `oneit` through a PR merged after CI passes.
