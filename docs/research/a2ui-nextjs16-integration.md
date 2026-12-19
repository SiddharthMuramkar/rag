# Research: A2UI Protocol (v1.0) & Next.js 16 React Integration

- **Issue**: [#67](https://github.com/SiddharthMuramkar/rag/issues/67) (Parent map: [#66](https://github.com/SiddharthMuramkar/rag/issues/66); informs [#72](https://github.com/SiddharthMuramkar/rag/issues/72))
- **Date**: 2026-12-19
- **Status**: Complete (primary-source audit)
- **Target Stack**: Next.js `16.5.1` (`cacheComponents: true`, `partialPrefetching: true`), React `19.3.1`, Tailwind CSS `4.3.3`, Zod `3.25.x`, FastAPI + Pydantic v2 + Pydantic AI (`web/package.json`, `web/next.config.ts`, `pyproject.toml`)

---

## 1. Executive Summary & Recommendation for #72

**A2UI v1.0** (`a2ui-project/a2ui`, spec updated Dec 15, 2026) is a genuinely well-designed declarative UI protocol: its separation of flat adjacency-list component structure (`updateComponents`) from reactive state (`updateDataModel`), RFC 6901 JSON Pointer bindings (`@path`), composition constraints (`allowedParents` / `allowedChildren`), server-side macro expansion (`@macro`), and LLM-free RPC (`callAgentFunction`) align cleanly with Diversified's deterministic-math requirement and left-pane **Visual** architecture.

**However, adopting the official `@a2ui/react@0.17.1` + `@a2ui/web_core@0.18.0` + `a2ui-agent-sdk@0.14.1` runtime packages directly into Diversified today carries severe integration and maintenance costs:**

1. **Next.js 16 `cacheComponents: true` + React 19 SSR hazards**: Published `@a2ui/react@0.17.1` ships **zero `"use client"` directives** and calls native `React.useSyncExternalStore(subscribe, getSnapshot)` at 7 call sites **without a 3rd `getServerSnapshot` argument**, which throws during React 19 SSR if a surface renders before client hydration. Its `<a2ui-react-*>` Custom Elements + `createPortal` bridge also adds DOM/Shadow DOM friction with Tailwind 4 direct-child selectors (`space-y-*`, `divide-y-*`) and Next.js 16 `<Activity mode="hidden">` route preservation.
2. **Imminent Zod v4 breaking change vs. Diversified guardrails**: While published `@a2ui/react@0.17.1` / `@a2ui/web_core@0.18.0` still use `zod: ^3.25.76`, `a2ui-project/a2ui` `main` has **already bumped both packages to `zod: ^4.6.6`** (`dependencies` and `peerDependencies`). Diversified's `scripts/check_guardrails.py` explicitly pins `zod` to `3.x` and explicitly banlists `@a2ui/react`, `@a2ui/web_core`, `@a2ui/markdown-it`, and `a2ui-agent-sdk` (removed during the `aef8372` rebuild).
3. **Heavy transitive footprint & pre-1.0 SDK churn**: `@a2ui/web_core@0.18.0` pulls `lit`, `@lit/context`, `@preact/signals-core`, `zod-to-json-schema`, and `validate-color` (`1.43 MB` unminified runtime JS; `11.53 MB` unpacked with sourcemaps/tests); `@a2ui/react@0.17.1` adds `markdown-it` + `dompurify` (duplicating Diversified's existing `react-markdown` + `katex` stack); Python `a2ui-agent-sdk@0.14.1` pulls `antlr4-python3-runtime`, `babel`, `jsonschema`, `referencing`, `regex`, and `pyyaml`. All packages remain `0.x` with frequent breaking minor releases.
4. **No alternative React A2UI package is production-ready for v1.0 + Zod 3**: `@copilotkit/a2ui-renderer@1.93.0` pins older `@a2ui/web_core@0.15.0` and couples to `@copilotkit/shared` + `marked`; Vercel's `@json-render/react@0.24.0` requires `zod ^4.0.0` and only documents a manual v0.8 adapter; community React renderers remain on deprecated v0.8.

**Recommended path for [#72](https://github.com/SiddharthMuramkar/rag/issues/72)**: **Adopt A2UI v1.0's protocol semantics — not its 0.x npm/PyPI SDKs.** Implement a **wire-compatible A2UI v1.0 subset** (`createSurface`, `updateComponents`, `updateDataModel`, `deleteSurface`, `action`) in a thin, pure React 19 + Tailwind 4 + Zod 3 renderer (~250–300 lines) driven by a small, curated beginner **Visual** primitive catalog (validated in Pydantic v2 and code-generated to TypeScript via existing `scripts/generate_ts_types.py`). Enforce zero LLM arithmetic structurally via server-projected `dataModel` paths (`/computed/*`) populated solely by `core/finance/` plus local 60 fps TS calculators (with optional `callAgentFunction`-style REST RPC for heavy models). This gives Diversified 100% of A2UI's architectural benefits, zero Lit/Shadow DOM/Zod-4/SSR baggage, and an easy drop-in upgrade path to official `@a2ui/react` if Diversified ever expands to native mobile or third-party A2A agents.

---

## 2. Current A2UI Specification (v1.0)

Primary sources: [A2UI v1.0 Protocol Specification (`specification/v1_0/docs/a2ui_protocol.md`)](https://github.com/a2ui-project/a2ui/blob/main/specification/v1_0/docs/a2ui_protocol.md), [v1.0 Evolution Guide](https://a2ui.org/specification/v1.0-evolution-guide/), [Messages](https://a2ui.org/concepts/messages/), [Catalogs](https://a2ui.org/concepts/catalogs/), [Data Binding](https://a2ui.org/concepts/data-binding/), [Actions & Functions](https://a2ui.org/concepts/actions-and-functions/), [Inference Formats](https://a2ui.org/concepts/inference-formats/), and [Macros Guide](https://a2ui.org/guides/macros/).

### 2.1 Versioning & Governance
- **Repository**: [`github.com/a2ui-project/a2ui`](https://github.com/a2ui-project/a2ui) (Apache-2.0, maintained by Google / A2UI Project; docs at [`https://a2ui.org`](https://a2ui.org)).
- **Spec status**: **v1.0** is current (Created June 8, 2026; Last Updated December 15, 2026). **v0.9 / v0.9.1** are previous transitional versions; **v0.8** (`beginRendering`, `surfaceUpdate`, `dataModelUpdate`, `literalString` wrappers) is deprecated.
- **Wire encoding & transport**: Stream of JSON objects with MIME type `application/a2ui+json` (commonly newline-delimited JSONL). Transport-agnostic — runs over SSE, HTTP POST, WebSockets, A2A, AG-UI, or MCP — requiring only ordered delivery and message framing. Every envelope carries `"version": "1.0"` and **exactly one** top-level message key.

### 2.2 Complete Message Set (6 Agent → Renderer, 4 Renderer → Agent)

| Direction | Message Key | Purpose & v1.0 Semantics |
| :--- | :--- | :--- |
| Agent → Renderer | `createSurface` | Creates a UI container (`surfaceId`), optional default `catalogId`, optional `sendDataModel: boolean`, and (new in v1.0) optional inline `components` + `dataModel` for single-message UI instantiation (`dataModel` applies before `components`). Implicitly creates the reserved `Surface` root container (`child: "root"`). `theme` was removed in v1.0. |
| Agent → Renderer | `updateComponents` | Upserts a flat adjacency list of `components[]` into `surfaceId` (full component replacement per `id`, including `@metadata`). Exactly one component must have `id: "root"`. |
| Agent → Renderer | `updateDataModel` | Upserts data at RFC 6901 JSON Pointer `path` (default `"/"`) with required `value`. Setting `value: null` explicitly **deletes** the key in v1.0. Decouples numeric/data updates from layout updates. |
| Agent → Renderer | `deleteSurface` | Unmounts `surfaceId` and frees the ID for reuse (unknown ID is a no-op). |
| Agent → Renderer | `callRendererFunction` *(v1.0)* | Server-initiated RPC invoking a renderer catalog function (`allowedCallers: "agentOnly" \| "rendererOrAgent"`), correlated by `functionCallId`. |
| Agent → Renderer | `agentFunctionResponse` *(v1.0)* | Returns `{ value }` or `{ error }` for a renderer-initiated `callAgentFunction`. |
| Renderer → Agent | `action` | User interaction event (`name`, `surfaceId`, `sourceComponentId`, optional `catalogId`, `timestamp`, optional resolved `userMessage`, resolved `context`, optional `metadata`). Starts an agent turn. |
| Renderer → Agent | `callAgentFunction` *(v1.0)* | Renderer-initiated RPC to an agent/server function **without starting an LLM turn** (`surfaceId`, `functionCallId`, `callFunction` with `@call`/`catalogId`/`args`). Any `@call` not implemented locally falls back to `callAgentFunction`. |
| Renderer → Agent | `rendererFunctionResponse` *(v1.0)* | Returns `{ value }` or `{ error }` for `callRendererFunction`. |
| Renderer → Agent | `error` | Machine-readable validation/runtime failure codes: `VALIDATION_FAILED`, `UNALLOWED_PARENT`, `UNALLOWED_CHILD`, `INTEGRITY_ERROR`, `CATALOG_NOT_FOUND`, `EXPRESSION_ERROR`, `INVALID_FUNCTION_CALL`, `UNKNOWN_FUNCTION`, `RECURSION_LIMIT_EXCEEDED`, `INVALID_RESERVED_KEY`. |

### 2.3 The v1.0 `@` Reserved Namespace, Component Model & Catalog Schema
To avoid collisions with user-defined component properties, v1.0 puts all protocol directives and component envelope mixins under the `@` sigil:
- **Dynamic expressions**:
  - Data binding: `{"@path": "/model/outputs/wacc"}` (RFC 6901 JSON Pointer).
  - Function call: `{"@call": "formatCurrency", "catalogId": "...", "args": {...}}`.
  - List iteration index (system function): `{"@call": "@index", "args": {"offset": 1}}`.
- **Component envelope mixins**: `id` and `component` remain unprefixed; optional protocol mixins are `@catalogId`, `@accessibility` (`label`, `description`, `live`, `hidden`), `@metadata` (`extensions`), and `@checks` (`CheckRule[]` returning `ValidationResult` `{ valid, code, message, severity }` or coerced `boolean`).
- **Strict identifier rules (UAX #31)**: All `ComponentId`, component type names, function names, and property/argument names MUST match `^[\p{XID_Start}_][\p{XID_Continue}]*$` — hyphens (`dcf-card`), spaces, and leading digits (`1st_row`) are rejected. Note: stock Python `re` / standard `jsonschema` lacks `\p{XID_Start}`; the spec notes validators must use Ajv (JS) or Python's `regex` package.
- **Mixable catalogs & strict resolution**: A single surface can mix components from multiple catalogs negotiated via `rendererCapabilities.supportedCatalogIds`. Resolution checks explicit component `@catalogId` → surface default `createSurface.catalogId` → error (no implicit fallback).
- **Catalog JSON Schema constraints** (`Draft 2020-12`):
  - Only 11 top-level keys permitted (`$schema`, `$id`, `protocolVersion`, `title`, `description`, `catalogId`, `instructions`, `metadata`, `components`, `functions`, `$defs`).
  - Components MUST be flat `type: "object"` definitions under `components` with `"component": { "const": "<Name>" }` (no root `oneOf`/`anyOf`/`allOf`).
  - External `$ref` targets are restricted strictly to `common_types.json#/$defs/{ComponentId, Child, ChildList, DynamicString, DynamicNumber, DynamicBoolean, DynamicStringList, DynamicValue, AccessibilityAttributes, CheckRule, Checkable, Action, DataBinding, FunctionCall}`.
  - **Composition guardrails**: Every component definition can declare `allowedParents: string[]` (including reserved `"Surface"` for root-only layouts) and `allowedChildren: string[]`. Runtime violations emit `UNALLOWED_PARENT` / `UNALLOWED_CHILD`.
  - **Basic Catalog** (`catalogs/basic/v1/catalog.json`): Ships 18 generic primitives — Layout (`Row`, `Column`, `List`, `Card`, `Tabs`, `Modal`, `Divider`), Display/Media (`Text`, `Image`, `Icon`, `Video`, `AudioPlayer`), Inputs (`Button`, `TextField`, `CheckBox`, `ChoicePicker`, `Slider`, `DateTimeInput`) — plus 14 utility/validation functions (`formatString`, `formatNumber`, `formatCurrency`, `formatDate`, `pluralize`, `required`, `regex`, `length`, `numeric`, `email`, `openUrl`, `and`, `or`, `not`).

### 2.4 Data Model, Scoping & Two-Way Binding
- **Root vs. Collection Scope**: Leading `/` paths resolve from the surface data model root; non-leading paths inside a `ChildList` template (`{ path: "/rows", componentId: "row_tpl" }`) resolve relative to `/rows/<index>/...`.
- **Two-way binding is strictly local**: Inputs (`Slider`, `TextField`, `ChoicePicker`, `CheckBox`, `DateTimeInput`) immediately mutate the local surface `dataModel` at their bound `@path` and reactively update any bound display components — **triggering zero network calls**.
- **Synchronization (`sendDataModel`)**: When `createSurface.sendDataModel: true`, the renderer attaches the surface's full `dataModel` (`renderer_data_model.json`) as transport metadata only when an outbound `action` or user message is sent, and exclusively to the owning agent.

### 2.5 Streaming Update Lifecycle, Express DSL & Server Macros
- **Adjacency-list progressive rendering**: The renderer buffers incoming `updateComponents` items in a `Map<ComponentId, Component>` in any arrival order. Nothing mounts until `id: "root"` arrives; thereafter the tree renders progressively, tolerating temporarily missing child IDs and `undefined` data paths (gracefully empty/loading until `updateDataModel` arrives).
- **Incremental patching across turns**: Because `updateComponents` upserts by `id` and `updateDataModel` patches individual JSON Pointers, a Tutor turn can update a single highlighted row, annotation, or calculated output without re-sending the entire **Visual** tree.
- **Express DSL (`<a2ui>...</a2ui>`)** (compiled server-side by Python `a2ui-agent-sdk` / TS `@a2ui/agent` into v1.0 wire JSON): Official A2UI `core_v1_0` benchmarks on `gemini-3.8-flash` ([Inference Formats](https://a2ui.org/concepts/inference-formats/)) report **-45.4% median input tokens** (`6,000` vs `10,980`) and **-63.2% to -67.3% median output code tokens** (`260–297` vs `794–807`, ~2.7–3.1x smaller) at identical Pass@1 (`98.1%`) compared to Direct JSON (`<a2ui-json>`).
- **Server-side Macros (`@macro` + `MacroExpander`)** ([Macros Guide](https://a2ui.org/guides/macros/), Python-only today in `a2ui-agent-sdk`): Python functions decorated with `@macro` expose high-level domain components to the LLM and expand deterministically on the server into client catalog components. Setting `passthrough_components=[]` hides raw Basic Catalog primitives from the LLM entirely — a powerful pattern directly applicable to Diversified's deterministic **Visual** contract.

---

## 3. React/TypeScript Renderer Ecosystem & Next.js 16 / React 19 Compatibility

### 3.1 Renderer Landscape Comparison (Verified from npm Registry & Tarballs, Dec 2026)

| Package & Version | A2UI Spec | React 19 Peer | Zod Version | `"use client"` in Bundle? | Rendering Mechanism | Assessment for Diversified |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`@a2ui/react@0.17.1`** + **`@a2ui/web_core@0.18.0`** *(Official)* | v0.8, v0.9, v0.9.1, **v1.0** | `^17 \|\| ^18 \|\| ^19` | `^3.25.76` published; **`^4.6.6` on `main`** | **No** (0 hits in `index.js` & `chunk-PEOFACEO.js`) | Hybrid: `<a2ui-react-*>` Custom Elements + `createPortal`; Basic Catalog uses **Lit** Shadow DOM | Most spec-complete, but heavy deps (`lit`, `markdown-it`), SSR `getServerSnapshot` bug, Tailwind/Shadow DOM friction, imminent Zod 4 break, currently banned in `scripts/check_guardrails.py`. |
| **`@copilotkit/a2ui-renderer@1.93.0`** | v0.9, **v1.0** (`basicCatalogV1`) | `^18 \|\| ^19` | `^3.25.75` | **No** (0 hits across `.mjs`) | Native React Basic Catalog components (no Lit/Shadow DOM) | Cleaner React DOM than `@a2ui/react`, but hard-pins stale `@a2ui/web_core@0.15.0`, pulls `@copilotkit/shared@1.93.0` + `marked@12.0.2`, lacks `"use client"`. |
| **`@json-render/react@0.24.0`** + **`@json-render/core@0.24.0`** *(Vercel Labs)* | Manual DIY **v0.8** adapter only ([docs](https://github.com/vercel-labs/json-render/blob/main/apps/web/content/docs/a2ui.mdx)) | `^18 \|\| ^19` | **`^4.0.0` (`^4.3.6`)** | N/A (not A2UI v1.0) | Pure React JSON-tree renderer | Good inspiration for Zod-backed catalogs, but incompatible with Diversified's `zod 3.x` pin and not an A2UI v1.0 renderer. |
| **`@openuidev/a2ui@0.5.0`** *(Thesys)* | Non-standard (OpenUI Lang) | `^18.3.1 \|\| ^19` | `^3.25.0 \|\| ^4.0.0` | N/A | OpenUI Lang runtime | Experimental; not wire-compatible with standard A2UI v1.0 catalogs/messages. |
| **Community React renderers** (`@a2ui-sdk/react`, `@zhama/a2ui`, `jem-computer/A2UI-react`) | **v0.8** (deprecated) | Varies | Varies | Varies | Mixed | Listed on deprecated v0.8 in [A2UI Ecosystem Renderers](https://a2ui.org/ecosystem/renderers/); unsuitable for greenfield v1.0 work. |
| **`@a2ui/lit@0.17.1`** *(Official)* | v0.8–v1.0 | N/A (Lit) | `^3.25.76` | N/A | Lit Web Components | Redundant in a React 19 + Tailwind 4 app. |

### 3.2 Deep Dive: `@a2ui/react@0.17.1` Under Next.js 16 (`cacheComponents: true`) & React 19.3.1

Diversified runs Next.js `16.5.1` with `cacheComponents: true` and `partialPrefetching: true` (`web/next.config.ts`), React `19.3.1`, Tailwind CSS `4.3.3` via `@tailwindcss/turbopack`, and Zod `^3.25.76` (`web/package.json`). Inspecting the published `@a2ui/react@0.17.1` tarball (`package/chunk-PEOFACEO.js`, 902 lines) and Next.js 16's official [`cacheComponents` documentation](https://nextjs.org/docs/app/api-reference/config/next-config-js/cacheComponents) surfaces **six concrete integration realities**:

1. **Missing `"use client"` directive (Server Component import crash)**:
   Neither `package/index.js` nor `package/chunk-PEOFACEO.js` contains `"use client"`. Importing `@a2ui/react` directly from a Next.js App Router Server Component fails compilation. It must sit strictly behind a `"use client"` boundary (matching `web/src/app/learn/[sessionId]/page.tsx`, which already renders `<Suspense>` around a client shell).
2. **React 19 SSR crash via missing `getServerSnapshot` in `useSyncExternalStore`**:
   In `package/chunk-PEOFACEO.js` (lines 259–261), `@a2ui/react@0.17.1` selects native `React.useSyncExternalStore` whenever available (true on React 19.3.1), bypassing its fallback shim:
   ```js
   var nativeUseSyncExternalStore = React.useSyncExternalStore;
   var useSyncExternalStore = nativeUseSyncExternalStore ?? useSyncExternalStoreCompat;
   ```
   All 7 call sites (`L374`, `L488`, `L548`, `L666`, `L748`, `L816`, `L832`) pass only 2 arguments: `useSyncExternalStore(subscribe, getSnapshot)` — **omitting the 3rd `getServerSnapshot` parameter**. Under React 19 SSR (which Next.js 16 invokes on Client Components during prerendering / PPR shells), rendering `<A2uiSurface>` on the server throws *"Missing getServerSnapshot, which is required for server-rendered content"*. While module import itself is SSR-safe since `0.16.1` (`typeof HTMLElement === "undefined"` guard at `L112`) and Lit loading is lazy since `0.17.1` (PR `#4502`), `<A2uiSurface>` itself **cannot SSR-render** without a client-mount gate (`mounted` state or `next/dynamic(..., { ssr: false })` inside a Client Component).
3. **Next.js 16 `<Activity mode="hidden">` route preservation**:
   Per Next.js 16's [`cacheComponents` docs](https://nextjs.org/docs/app/api-reference/config/next-config-js/cacheComponents), Next.js preserves recently visited routes using React's `<Activity mode="hidden">`, which keeps DOM and React state mounted while cleaning up `useEffect`s on hide and re-running them on restore. Diversified already had to engineer explicit `<Activity>` cleanup in `web/src/components/lesson/useLessonSession.ts:264-285`. With `@a2ui/react`, an imperative `MessageProcessor` / `SurfaceModel` held in React state survives `<Activity>` hiding, while `useEffect`-bound portal subscriptions and any in-flight `callAgentFunction` RPCs tear down and re-attach — requiring explicit `AbortController` cleanup and careful reconciliation so hidden routes do not retain stale portals or duplicate RPCs.
4. **Custom Element hosts (`<a2ui-react-*>`) + Shadow DOM vs. Tailwind 4**:
   Every React component registered with `@a2ui/react` renders inside an `<a2ui-react-<name>>` custom element (`display: contents`), with children portaled via `createPortal` (`L376`, `L667`). The Basic Catalog renders Lit W3C Custom Elements with Shadow DOM. This breaks Tailwind CSS direct-child utilities (`space-y-*`, `divide-y-*`, `[&>*]:...`) across host boundaries and blocks Tailwind utility classes from piercing Shadow DOM inside Basic Catalog components — conflicting directly with Diversified's Liquid Glass CSS tokens in `web/src/app/globals.css`.
5. **Imminent Zod v4 conflict with `scripts/check_guardrails.py`**:
   `a2ui-project/a2ui` `main` (`typescript/renderers/react/package.json` and `typescript/core/web_core/package.json`) has already bumped `zod` to `^4.6.6`. Diversified's Guardrail #4 (`scripts/check_guardrails.py`) enforces `zod` on `3.x` (`web/package.json`: `"zod": "^3.25.76"`). Adopting `@a2ui/react@0.17.1` locks Diversified to an already-superseded `0.17.x` line unless the entire codebase migrates to Zod 4.
6. **Existing repository guardrails & prior A2UI removal**:
   `scripts/check_guardrails.py` (lines 48–80) explicitly places `a2ui-agent-sdk` in `BANNED_PY_DEPS` and `@a2ui/react`, `@a2ui/web_core`, `@a2ui/markdown-it` in `BANNED_WEB_DEPS` (after commit `aef8372` replaced an earlier A2UI prototype with the typed Pydantic/Zod `WidgetMount` contract in `widgets/registry.py` and `web/src/components/widgets/WidgetRenderer.tsx`). Re-introducing those packages would require a deliberate ADR reversing Guardrails #3 and #4. Additionally, `@a2ui/react` requires `markdown-it` + `dompurify` in `dependencies` even though `MarkdownComponentContext` lets an app substitute Diversified's existing `react-markdown` + `katex` renderer.

---

## 4. Enforcing Deterministic Financial Math (`core/finance/`) with Zero LLM Arithmetic

Diversified's non-negotiable invariant (`AGENTS.md` rule 2; `tests/test_boundaries.py`; `core/finance/ARCHITECTURE.md`) states:
> `core/finance/` imports ONLY Python stdlib. Every numeric calculation runs in Python or a Visual calculator — **never inside an LLM prompt**.

Whether Diversified uses A2UI v1.0 directly or a wire-compatible native subset, A2UI's architecture naturally supports a **3-layer deterministic math contract** that lets the **Tutor** dynamically compose simple, beginner-friendly left-pane **Visuals** without ever performing arithmetic:

### Layer 1: Server-Projected `dataModel` (Authoritative Python `core/finance/`)
Because A2UI separates layout (`updateComponents`) from state (`updateDataModel`), the LLM never emits derived numbers:
1. During a **Tutor** turn (`agent/tutor_stream.py`), the LLM invokes a deterministic finance tool (`agent/finance_tool.py` → `core/finance/*.py`, e.g., `present_value`, `price_bond`, `compute_wacc`, `compute_cash_flow_waterfall`, `compute_fcff_model`, `compute_fcff_tornado`) — or invokes a server-side **Visual macro/builder** — supplying only **plain-English narrative/labels** and **inputs or company scenario IDs**.
2. Python computes every derived figure in `core/finance/` and writes the verified payload into a server-owned namespace in the surface's `dataModel`:
   - `/inputs/*` — editable assumptions (e.g., `discountRatePct`, `operatingMarginPct`, `years`)
   - `/computed/*` — **read-only** server-calculated outputs (e.g., `presentValue`, `waccPct`, `enterpriseValue`, `valuePerShare`, `waterfallSteps[]`)
   - `/annotations/*` — Tutor-authored plain-English callouts, step titles, and highlighted driver IDs
3. Visual components bind numeric displays exclusively via `{"@path": "/computed/..."}`. Even if the LLM attempts to write a raw number into a computed display slot, schema validation rejects it.

```mermaid
flowchart LR
    LLM["Tutor LLM<br/>(Prose + Visual Intent + Inputs Only)"] -->|"tool_compute_finance / macro"| PY["core/finance/*.py<br/>(Stdlib-Only Deterministic Math)"]
    PY -->|"verified numbers"| DM["updateDataModel<br/>/inputs/* + /computed/*"]
    LLM -->|"curated beginner Visual primitives"| COMP["updateComponents<br/>(bound via @path to /computed/*)"]
    DM --> SSE["Existing SSE BFF Stream<br/>(ack / delta / visual_patch / final)"]
    COMP --> SSE
    SSE --> UI["Left-Pane Visual Renderer<br/>(Pure React 19 + Tailwind 4)"]
    UI -->|"Slider drag (60fps)"| LOCAL["Local TS Math Mirror<br/>(web/src/lib/financeMath.ts)"]
    LOCAL -->|"Updates /inputs + /computed locally"| UI
    UI -->|"On Tutor turn / commit action"| AGENT["action + sendDataModel<br/>(Syncs Learner state to Tutor)"]
```

### Layer 2: Interactive Controls Without LLM Round-Trips (60fps Local TS vs. v1.0 `callAgentFunction`)
When a **Learner** drags a slider or toggles an assumption inside a left-pane **Visual**, two A2UI-aligned execution paths guarantee zero LLM calls and deterministic math:

| Interactive Math Path | How It Works | Latency | Source of Truth | Best Fit in Diversified |
| :--- | :--- | :--- | :--- | :--- |
| **A. Local Deterministic TS Calculators** *(Recommended for sliders)* | Custom interactive **Visual** primitives (or local catalog functions) run Diversified's existing mirrored stdlib-equivalent TS math (`web/src/lib/financeMath.ts`, `valuationMath.ts`, `finance/calculators.ts`), updating `/inputs/*` and `/computed/*` synchronously in the local surface `dataModel`. Verified against Python `core/finance/` by cross-language parity tests. | **0 ms (60 fps)** | Python `core/finance/` + parity-tested TS mirror | Continuous sliders (discount rate, WACC, bond yield, DCF growth/margin, cash flow waterfall). Matches current `useLessonSession.ts` event snapshot model. |
| **B. A2UI v1.0 `callAgentFunction` RPC** *(No LLM turn)* | Control triggers `callAgentFunction` (`POST /api/bff/api/finance/compute`), FastAPI executes `core/finance/` directly and returns `agentFunctionResponse` → updates `/computed/*`. Spec supports pending state and in-flight deduplication. | **~30–120 ms** (needs 150 ms debounce) | Single source of truth in Python `core/finance/` | Complex/bespoke **Real-World Lab** computations, multi-stage Damodaran tables, or live company data recalculations where mirroring math in TS is not worth maintaining. |

### Layer 3: Schema-Level Anti-Hallucination & Simplicity Enforcement
To prevent both hallucinated math and overwhelming multi-chart UI sprawl (honoring Diversified's beginner-first **Abstraction Ladder**):
- **Disallow computed numeric literals in output primitives**: In the Visual catalog schema, output fields (`MetricTile.value`, `WaterfallBar.amount`, `ComparisonRow.value`) accept **only** `DataBinding` (`{"@path": "/computed/..."}`) — not `DynamicNumber` literals — or are produced deterministically by server-side **Visual** builders (`@macro` equivalent) where the LLM only selects the primitive, inputs, and short plain-English highlight copy.
- **Structural complexity caps**: Use A2UI's `allowedParents` / `allowedChildren` rules plus Pydantic validators (e.g., max 1 active primary **Visual** surface per left pane, max 3 interactive sliders per beginner **Visual**, `additionalProperties: false`) so the **Tutor** can compose clean, bite-sized **Visuals** (concept cards, step-by-step cash flow waterfalls, before/after comparison cards, single-slider intuition builders, labeled financial statement sorters) while structurally unable to generate dense Wall Street dashboards.
- **Zero leakage into Mastery Test**: Keep the **Visual** / A2UI transport strictly inside the **Lesson** surface (`agent/` + `web/src/components/lesson/`), preserving `tests/test_boundaries.py`'s hard isolation of `assessment/` and `/test/[assessmentId]`.
- **Clean fit with Diversified's existing SSE stream**: `agent/tutor_stream.py` already streams `ack`, `delta` (paragraphs), `error`, and `final` SSE frames over the signed BFF (`web/src/lib/bff.ts`). Adding optional `visual` SSE frames carrying A2UI v1.0 messages (`createSurface` / `updateComponents` / `updateDataModel`) enables progressive left-pane **Visual** updates mid-turn while preserving idempotent `client_turn_id` persistence on `final`.

---

## 5. Limitations, Bundle/Latency Trade-Offs & Hybrid Architecture Options

### 5.1 Measured Dependency & Footprint Audit (Primary Registry Data)

| Artifact | Unpacked Size | Actual Production Runtime JS / Key Transitive Dependencies | Hidden Costs |
| :--- | :--- | :--- | :--- |
| `@a2ui/web_core@0.18.0` | `11.53 MB` (`1,199` files; `5.88 MB` `.map`, `1.67 MB` `.test.js`, `1.47 MB` `.ts`/`.d.ts`, `772 KB` JSON schemas) | **`1.43 MB`** raw unminified JS (`v0.8`: 123 KB, `v0.9`: 102 KB, `v1.0`: 64 KB, Basic Catalog: 279 KB, shared processor/resolver/validator/RPC: ~860 KB) + `lit@^3.3.3`, `@lit/context`, `@preact/signals-core`, `zod-to-json-schema`, `validate-color` | Ships tests & sourcemaps in npm tarball; pulls Lit + Preact Signals into a pure React 19 app; `main` already on `zod@^4.6.6`. |
| `@a2ui/react@0.17.1` | `966 KB` | **`~30 KB`** raw JS (`chunk-PEOFACEO.js`) + `@a2ui/markdown-it@^0.2.6` (`markdown-it@^14.2.0`, `dompurify@^3.4.17`) + `@a2ui/web_core@^0.18.0` | Duplicate Markdown stack (`react-markdown` + `katex` already in `web/package.json`); 0 `"use client"` directives; 7 `useSyncExternalStore` calls missing `getServerSnapshot`; `0.x` breaking churn (`0.15`→`0.16`→`0.17`). |
| `a2ui-agent-sdk@0.14.1` + `a2ui-core@0.9.0` (PyPI) | Python packages | `antlr4-python3-runtime`, `babel`, `jsonschema>=4.26`, `referencing`, `regex`, `pyyaml`, `pydantic>=2.11` | Currently banned in `scripts/check_guardrails.py` (`BANNED_PY_DEPS`); adds 6 new Python dependencies to a tightly allowlisted 9-dep backend (`ALLOWED_PY_DEPS`). |
| **Thin Native A2UI-v1-Subset Renderer** *(Custom)* | `0` external deps | **~8–12 KB** unminified TS/React (~250–300 LOC) using existing React 19, Zod 3, Tailwind 4, `react-markdown`, `katex`, and `scripts/generate_ts_types.py` | Team owns ~250 LOC of JSON Pointer resolver, surface reducer, and catalog dispatch (trivial compared to wrapping `@a2ui/react`'s SSR/Shadow DOM/Zod-4 workarounds). |

### 5.2 Latency & Token Trade-Offs
- **Raw A2UI JSON is verbose**: Full Basic Catalog JSON schemas add ~`11,000` input prompt tokens and `~800` output tokens per surface ([A2UI Inference Formats benchmarks](https://a2ui.org/concepts/inference-formats/)). That directly hurts **Tutor** time-to-first-token and per-turn inference cost.
- **Why Express DSL or Constrained Macros matter**: A2UI's Express DSL cuts prompt tokens by ~45% and output UI tokens by ~63–67% (`~260–297` tokens). A small curated beginner **Visual** catalog (e.g., 6–10 composable primitives + server-side `core/finance/` builders) achieves **even lower** prompt/output token overhead (~80–250 output tokens via Pydantic AI structured output or tool calls) without needing ANTLR4 at runtime.
- **Hydration & First-Paint Latency**: Because `@a2ui/react` cannot SSR-render `<A2uiSurface>`, any pre-hydrated or cached initial **Visual** would pay a client-only mount waterfall. A native React 19 renderer supports `getServerSnapshot` cleanly and works seamlessly inside Next.js 16 `cacheComponents: true` + `<Activity>`.

### 5.3 Concrete Architecture Comparison for Ticket #72

| Dimension | Option 1: Full `@a2ui/react` + Basic Catalog + `a2ui-agent-sdk` | Option 2: `@a2ui/react` Custom-Only Catalog (No Basic Catalog) | Option 3 *(Recommended)*: A2UI v1.0 Wire-Compatible Thin Native React 19 Renderer + Curated Primitive Kit |
| :--- | :--- | :--- | :--- |
| **Beginner Visual Simplicity** | Risky — Basic Catalog lets LLM invent arbitrary multi-column forms/modals unless restricted | Good — LLM only sees Diversified's custom Visual catalog | **Best** — Strict Pydantic-validated beginner primitive kit + `allowedParents`/`allowedChildren` + visual caps |
| **Deterministic Math (`core/finance/`)** | Requires custom macros + custom numeric controls | Strong (server `dataModel` + custom interactive components) | **Strongest** — Server `/computed/*` projection + zero-latency local TS calculators + optional REST RPC |
| **Next.js 16 (`cacheComponents: true`) & React 19** | Poor — no `"use client"`, missing `getServerSnapshot`, Shadow DOM vs Tailwind 4 | Fair — avoids Lit runtime (`#4502`), still lacks `"use client"` & `getServerSnapshot`, still wraps in `<a2ui-react-*>` | **Native** — Pure React 19, SSR/`<Activity>` safe, zero Shadow DOM, full Tailwind 4 / Liquid Glass styling |
| **Repo Guardrails (`scripts/check_guardrails.py`)** | Breaks Guardrails #3 & #4 (bans 4 packages, Zod 4 break on `main`) | Breaks Guardrail #4 (bans `@a2ui/react`/`web_core`, Zod 4 break on `main`) | **Zero guardrail violations** — 0 new npm or PyPI packages; keeps `zod 3.x` and `ALLOWED_PY_DEPS` intact |
| **Future A2UI Interop / Multi-Platform** | Native | Native | **Wire-compatible** — Same v1.0 `createSurface` / `updateComponents` / `updateDataModel` / `action` envelope allows swapping in `@a2ui/react` post-v1.0 GA if native mobile or external A2A agents are ever needed |

Notably, this conclusion matches **A2UI's own official adoption guidance** (bundled in the A2UI skill / docs):
> *React-only app that just needs chat plus tool results rendered as your own components → an LLM toolkit is fine on its own; A2UI becomes essential as the UI layer once you need multiple platforms (Flutter/Swift/Web) or untrusted remote agents.*

Diversified is currently a single-frontend Next.js 16 web application with a single trusted first-party **Tutor** backend. Adopting **A2UI v1.0's wire design and data-model contract** without taking on its unstable `0.x` Web Components SDK gives Diversified dynamic, composable, deterministic **Visuals** today while keeping the door wide open to official A2UI SDKs later.

---

## 6. Top Implications for Ticket #72 (`Decide A2UI Visual architecture, component kit, and deterministic math contract`)

1. **Adopt A2UI v1.0's protocol pattern, not `@a2ui/react` / `a2ui-agent-sdk`**: Implement a thin (~250 LOC) pure-React-19 A2UI-v1.0-subset renderer (`createSurface`, `updateComponents`, `updateDataModel`, `deleteSurface`, `action`, RFC 6901 `@path` resolution) backed by Pydantic v2 schemas code-generated to Zod 3/TS via `scripts/generate_ts_types.py`. Avoid lifting `scripts/check_guardrails.py`'s A2UI banlist or forcing a premature Zod 4 migration.
2. **Design a small, composable beginner **Visual** primitive kit (not the 18-component generic Basic Catalog and not 16 monolithic fixed widgets)**: Pair ~6–10 calm, Tailwind-4/Liquid-Glass primitives (e.g., `VisualFrame`, `ConceptCard`, `StepFlow` / `Waterfall`, `ComparisonGrid`, `InteractiveSlider`, `StatementSorter`, `MetricCallout`, `FormulaWalkthrough`) with strict `allowedParents`/`allowedChildren` nesting caps so the **Tutor** can dynamically compose and incrementally patch simple left-pane **Visuals** across turns without overwhelming beginners.
3. **Lock down deterministic math via a split `/inputs/*` vs. `/computed/*` `dataModel` contract**: Never allow the LLM to emit computed numbers into result display props. Every numeric output is populated exclusively by Python `core/finance/` on turn creation/update (and mirrored synchronously in parity-tested `web/src/lib/financeMath.ts` for 60fps sliders, with a `callAgentFunction`-style non-LLM FastAPI endpoint for heavy **Real-World Lab** models).

---

## 7. Primary Sources & References

### Official A2UI Specification & Repository
- A2UI v1.0 Protocol Specification (Last Updated Dec 15, 2026): https://github.com/a2ui-project/a2ui/blob/main/specification/v1_0/docs/a2ui_protocol.md
- A2UI Repository (`a2ui-project/a2ui`): https://github.com/a2ui-project/a2ui
- A2UI Documentation Index (`llms.txt`): https://a2ui.org/llms.txt
- A2UI v1.0 Evolution Guide: https://a2ui.org/specification/v1.0-evolution-guide/
- A2UI Concepts — Overview, Messages, Catalogs, Data Binding, Actions & Functions, Inference Formats, SDKs:
  - https://a2ui.org/concepts/overview/
  - https://a2ui.org/concepts/messages/
  - https://a2ui.org/concepts/catalogs/
  - https://a2ui.org/concepts/data-binding/
  - https://a2ui.org/concepts/actions-and-functions/
  - https://a2ui.org/concepts/inference-formats/
  - https://a2ui.org/concepts/sdks/
- A2UI Server-Side Macros Guide: https://a2ui.org/guides/macros/
- A2UI Ecosystem Renderers: https://a2ui.org/ecosystem/renderers/
- A2UI `@a2ui/react` & `@a2ui/web_core` `main` manifests (showing `zod: ^4.6.6`):
  - https://github.com/a2ui-project/a2ui/blob/main/typescript/renderers/react/package.json
  - https://github.com/a2ui-project/a2ui/blob/main/typescript/core/web_core/package.json

### Published Package Registries (Audited Dec 19, 2026)
- npm: `@a2ui/react@0.17.1`, `@a2ui/web_core@0.18.0`, `@a2ui/markdown-it@0.2.6`, `@a2ui/agent@0.4.0`, `@a2ui/lit@0.17.1`, `@copilotkit/a2ui-renderer@1.93.0`, `@json-render/react@0.24.0`, `@json-render/core@0.24.0`, `@openuidev/a2ui@0.5.0` (verified directly via `https://registry.npmjs.org/<pkg>/latest` and tarball inspection)
- PyPI: `a2ui-agent-sdk@0.14.1`, `a2ui-core@0.9.0` (verified via `https://pypi.org/pypi/<pkg>/json`)
- Vercel Labs `json-render` A2UI integration guide (v0.8): https://github.com/vercel-labs/json-render/blob/main/apps/web/content/docs/a2ui.mdx

### Next.js 16 Official Documentation
- Next.js `cacheComponents` & `<Activity>` Route Preservation (Updated Oct 12, 2026): https://nextjs.org/docs/app/api-reference/config/next-config-js/cacheComponents

### Repository Primary Files Audited
- `web/next.config.ts` (`cacheComponents: true`, `partialPrefetching: true`, `@tailwindcss/turbopack`)
- `web/package.json` (`next: 16.5.1`, `react: 19.3.1`, `zod: ^3.25.76`, `react-markdown: ^10.1.0`, `katex: ^0.19.1`, `tailwindcss: 4.3.3`)
- `pyproject.toml` (`fastapi>=0.166.0`, `pydantic>=2`, `pydantic-ai-slim[logfire,openai]>=1.0.0`)
- `scripts/check_guardrails.py` (Guardrails 1–9, `ALLOWED_PY_DEPS`, `BANNED_PY_DEPS`, `BANNED_WEB_DEPS`, `zod 3.x` pin)
- `tests/test_boundaries.py` (hard import boundaries, 300-line ceiling, Pydantic→TS codegen check, assessment isolation)
- `core/domain/curriculum.py`, `core/domain/widgets.py` (`TutorTurn`, `WidgetMount`, `WidgetEvent`)
- `core/finance/ARCHITECTURE.md`, `agent/finance_tool.py` (`tool_compute_finance`)
- `agent/tutor_stream.py` (`ack`/`delta`/`error`/`final` SSE turn streaming)
- `widgets/registry.py`, `web/src/components/widgets/WidgetRenderer.tsx`, `web/src/components/lesson/VisualPane.tsx`, `web/src/components/lesson/useLessonSession.ts` (including `<Activity>` cleanup at lines 264–285), `web/src/app/learn/[sessionId]/page.tsx`, `web/src/lib/financeMath.ts`
- `GLOSSARY.md` (canonical domain vocabulary)
