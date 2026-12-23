# Adopt A2UI v1.0 wire semantics in a thin native React 19 renderer

Diversified v2 adopts A2UI v1.0 wire semantics (`createSurface`, `updateComponents`, `updateDataModel`, `deleteSurface`, `action`, RFC 6901 `@path` bindings, and `allowedParents`/`allowedChildren` composition caps) implemented in a thin (~250 LOC) pure React 19 + Tailwind 4 + Zod 3 renderer backed by Pydantic v2 → TypeScript codegen (`scripts/generate_ts_types.py`), while keeping `@a2ui/react`, `@a2ui/web_core`, `@a2ui/markdown-it`, and `a2ui-agent-sdk` banned in `scripts/check_guardrails.py`. Every numeric display binds strictly to server-owned `/computed/*` paths calculated deterministically by `core/finance/` (and parity-tested local TS mirrors for 60 fps sliders), never LLM arithmetic.

## Considered Options

- **Official `@a2ui/react@0.17.1` + `@a2ui/web_core@0.18.0` + `a2ui-agent-sdk@0.14.1`**: Rejected because the published React renderer ships zero `"use client"` directives, calls `React.useSyncExternalStore` at 7 sites without `getServerSnapshot` (crashing React 19 SSR under Next.js 16 `cacheComponents: true`), wraps components in `<a2ui-react-*>` Custom Elements / Lit Shadow DOM (breaking Tailwind 4 direct-child utilities and Liquid Glass tokens), already bumped `main` to `zod ^4.6.6` (colliding with Diversified's `zod 3.x` pin), and pulls `1.43 MB` unminified JS + duplicate `markdown-it`/`dompurify` + 6 extra PyPI dependencies.
- **Keep v1 fixed `WidgetMount` architecture**: Rejected because monolithic bespoke widgets (~200 KB TSX across 15 Lesson components) cannot be composed or patched incrementally turn-by-turn along the **Abstraction Ladder**, and untyped `WidgetMount.props: dict[str, Any]` is silently stripped to `{}` by `OpenAIJsonSchemaTransformer(strict=True)`.

## Consequences

- Zero new npm or PyPI dependencies; all existing repository guardrails (`scripts/check_guardrails.py`, `zod 3.x`, zero chart/state libraries) remain intact.
- Native React 19 rendering works cleanly with Next.js 16 `cacheComponents: true`, `<Activity mode="hidden">` route preservation, Tailwind 4 Liquid Glass tokens, and `<Abbrev />` auto-expansion.
- Because the wire envelope and `@path` semantics match A2UI v1.0, Diversified can still adopt a future GA `@a2ui/react` or native mobile renderer without rewriting the **Tutor** protocol if multi-platform or external A2A agents are ever needed.
- The team owns ~250 LOC of JSON Pointer resolution, surface state reduction, and primitive catalog dispatch in exchange for full SSR, styling, and schema control.

## Amendment (December 2026): version 3 of the lessons

Lessons no longer use this. A lesson's picture is now written in the lesson's own file and drawn by `web/src/components/scene/`, and the server works out the same numbers with `core/scene/`. The tutor points at a picture or moves its control. It never builds one.

What still stands: the ban on `@a2ui/*`, on `a2ui-agent-sdk` and on chart and state libraries, and the rule that a model never works out a number the learner sees. The renderer and its server half are gone: the practice labs now use the lessons' own pictures too.
