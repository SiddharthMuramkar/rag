# Milestone Progress Tracker (`oneit`)

Integration branch: `oneit` (all milestone PRs target `oneit`; `main` remains frozen until final human review).
Source of truth: [SPEC.md](./SPEC.md) §8.

| Milestone | Title | Branch | Status | PR | Merge SHA | Verified (`./scripts/verify.sh`) |
| --- | --- | --- | --- | --- | --- | --- |
| M0 | Launchpad: SPEC, CLAUDE, CI, Vercel lock, offline guard | `oneit` | `done` | — | initial | yes |
| M1 | Pydantic AI Core, Provider Factory & Logfire Instrumentation | `m1-pydantic-ai-core` | `done` | local (remote unavailable) | `18a42e2` | yes |
| M2 | Retriever Protocol & Zero-Key `LocalCorpusRetriever` | `m2-local-retriever` | `done` | local (remote unavailable) | `9d0db59` | yes |
| M3 | Canonical 13-Course Curriculum Graph, Post-Class Bank & Lesson FSM | `m3-course-curriculum-fsm` | `done` | local (remote unavailable) | `9c7eed6` | yes |
| M4 | Flow-State Course HTTP/SSE API, Assessment Engine & Action Bridge | `m4-course-api-sse` | `pending` | — | — | — |
| M5 | A2UI v1.0 Catalog Expansion (14 Widgets, 8 Presets) & Contract Sync Gates | `m5-a2ui-catalog-sync` | `pending` | — | — | — |
| M6 | Colorful Design System, Upgraded 10 Widgets & 4 New Pure-SVG Widgets | `m6-colorful-widgets` | `pending` | — | — | — |
| M7 | Flow-State Lesson Studio Frontend, Progress Persistence & Exam UX | `m7-flow-studio-ui` | `pending` | — | — | — |
| M8 | Playwright Offline E2E Suite, Hardening & Production Readiness Audit | `m8-e2e-audit` | `pending` | — | — | — |

## Update Rule

After each milestone PR is squash-merged into `oneit`, update the row above (`Status` -> `done`, fill `PR`, `Merge SHA`, `Verified`), commit on `oneit`, and push `origin/oneit`.
