import { createElement } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { DataModelValue, VisualEnvelope, VisualSurfaceSnapshot } from "@/generated/visuals";
import { VISUAL_CATALOG_ID } from "./catalog";
import {
  createClass1LocalCalculator,
  flattenComputedEntries,
  inputsRecordToParams,
} from "./financeSync";
import {
  formatVisualValue,
  isAnnotationPath,
  isComputedPath,
  isInputPath,
  isValidDataModelPath,
  resolveAnnotation,
  resolveComputed,
  resolveInput,
  resolvePointer,
} from "./pointer";
import {
  applyLocalInputChange,
  applyVisualEnvelope,
  createInitialSurfaceState,
  snapshotToSurfaceState,
} from "./reducer";
import { VisualRenderer } from "./VisualRenderer";

const POLLUTION_KEYS = ["polluted", "p0_injected", "isAdmin", "role"] as const;

function assertPrototypeClean(): void {
  const probe: Record<string, unknown> = {};
  const proto = Object.prototype as Record<string, unknown>;
  for (const key of POLLUTION_KEYS) {
    expect(probe[key]).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(proto, key)).toBe(false);
  }
}

function scrubPrototype(): void {
  const proto = Object.prototype as Record<string, unknown>;
  for (const key of POLLUTION_KEYS) {
    if (Object.prototype.hasOwnProperty.call(proto, key)) {
      delete proto[key];
    }
  }
}

function buildDeeplyNestedObject(depth: number, leaf: unknown = 1): Record<string, unknown> {
  let current: unknown = leaf;
  for (let i = 0; i < depth; i += 1) {
    current = { level: current };
  }
  return current as Record<string, unknown>;
}

afterEach(() => {
  scrubPrototype();
  assertPrototypeClean();
});

describe("Security P0: VisualRenderer & applyVisualEnvelope adversarial fail-closed invariants", () => {
  it("fails closed on __proto__, constructor, and prototype JSON-parsed snapshot payloads with zero pollution", () => {
    const adversarialSnapshots = [
      JSON.parse(
        '{"__proto__":{"polluted":true},"surface_id":"surf.proto_1","catalog_id":"diversified.v2","mode":"lesson","title":"Proto","components":[{"component":"VisualStage","id":"stage.root","title":"Proto","subtitle":null,"mode":"lesson","children":["kpi.1"]},{"component":"MetricStrip","id":"kpi.1","items":[{"label":"Cash","value":{"@path":"/computed/cash"},"delta":null,"unit":"$","tone":"info"}]}],"data_model":[{"path":"/computed/cash","value":100}]}',
      ),
      JSON.parse(
        '{"constructor":{"prototype":{"polluted":true}},"surface_id":"surf.ctor_1","catalog_id":"diversified.v2","mode":"lesson","title":"Ctor","components":[{"component":"VisualStage","id":"stage.root","title":"Ctor","subtitle":null,"mode":"lesson","children":["kpi.1"]}],"data_model":[]}',
      ),
      JSON.parse(
        '{"prototype":{"polluted":true},"surface_id":"surf.prototype_1","catalog_id":"diversified.v2","mode":"lesson","title":"Prototype","components":[{"component":"VisualStage","id":"stage.root","title":"Prototype","subtitle":null,"mode":"lesson","children":["kpi.1"]}],"data_model":[]}',
      ),
      // Extra __proto__ nested inside a component object
      JSON.parse(
        '{"surface_id":"surf.comp_proto","catalog_id":"diversified.v2","mode":"lesson","title":"Nested","components":[{"__proto__":{"polluted":true},"component":"VisualStage","id":"stage.root","title":"Nested","subtitle":null,"mode":"lesson","children":["note.1"]},{"component":"Callout","id":"note.1","tone":"info","title":null,"body":"Safe"}],"data_model":[]}',
      ),
    ];

    for (const raw of adversarialSnapshots) {
      const state = snapshotToSurfaceState(raw);
      expect(state.errors.length).toBeGreaterThan(0);

      const { unmount } = render(
        createElement(VisualRenderer, {
          snapshot: raw as unknown as VisualSurfaceSnapshot,
        }),
      );
      const alert = screen.getByRole("alert");
      expect(alert).toHaveAttribute("data-visual-error", "VALIDATION_FAILED");
      unmount();
      assertPrototypeClean();
    }
  });

  it("rejects adversarial applyVisualEnvelope payloads (__proto__, constructor, prototype, NaN) fail-closed and formats Infinity safely", () => {
    const badEnvelopes: unknown[] = [
      JSON.parse(
        '{"__proto__":{"polluted":true},"kind":"createSurface","surface_id":"surf.env_1","catalog_id":"diversified.v2","mode":"lesson","title":"Bad"}',
      ),
      JSON.parse(
        '{"constructor":{"prototype":{"polluted":true}},"kind":"deleteSurface","surface_id":"surf.env_1"}',
      ),
      JSON.parse(
        '{"kind":"updateDataModel","surface_id":"surf.env_1","entries":[{"__proto__":{"polluted":true},"path":"/computed/x","value":1}]}',
      ),
      {
        kind: "updateDataModel",
        surface_id: "surf.env_1",
        entries: [{ path: "/computed/nan", value: Number.NaN }],
      },
    ];

    for (const rawEnv of badEnvelopes) {
      const next = applyVisualEnvelope(createInitialSurfaceState(), rawEnv);
      expect(next.errors.length).toBeGreaterThan(0);
      assertPrototypeClean();
    }

    // Even if an Infinity value bypasses JSON transport in-memory, VisualRenderer never leaks "Infinity"
    const infState = applyVisualEnvelope(
      applyVisualEnvelope(
        applyVisualEnvelope(createInitialSurfaceState(), {
          kind: "createSurface",
          surface_id: "surf.inf_1",
          catalog_id: VISUAL_CATALOG_ID,
          mode: "lesson",
          title: "Infinity Guard",
        }),
        {
          kind: "updateComponents",
          surface_id: "surf.inf_1",
          components: [
            {
              component: "VisualStage",
              id: "stage.root",
              title: "Infinity Guard",
              subtitle: null,
              mode: "lesson",
              children: ["kpi.inf"],
            },
            {
              component: "MetricStrip",
              id: "kpi.inf",
              items: [
                {
                  label: "Ratio",
                  value: { "@path": "/computed/ratio" },
                  delta: null,
                  unit: "x",
                  tone: "info",
                },
              ],
            },
          ],
        },
      ),
      {
        kind: "updateDataModel",
        surface_id: "surf.inf_1",
        entries: [{ path: "/computed/ratio", value: Number.POSITIVE_INFINITY }],
      },
    );
    expect(formatVisualValue(infState.dataModel.get("/computed/ratio"), "x")).toBe("—");

    const { unmount } = render(
      createElement(VisualRenderer, {
        envelopes: [badEnvelopes[0] as VisualEnvelope],
      }),
    );
    expect(screen.getByRole("alert")).toHaveAttribute("data-visual-error", "VALIDATION_FAILED");
    unmount();
    assertPrototypeClean();
  });

  it("fails closed on deeply nested objects and oversized component/children arrays without crashing or polluting", () => {
    const deepObj = buildDeeplyNestedObject(120, { polluted: true });

    const deepSnapshot = {
      surface_id: "surf.deep_1",
      catalog_id: VISUAL_CATALOG_ID,
      mode: "lesson",
      title: "Deep",
      components: [
        {
          component: "VisualStage",
          id: "stage.root",
          title: "Deep",
          subtitle: null,
          mode: "lesson",
          children: ["kpi.1"],
        },
        {
          component: "MetricStrip",
          id: "kpi.1",
          items: [
            {
              label: "Cash",
              value: { "@path": "/computed/cash" },
              delta: null,
              unit: "$",
              tone: "info",
            },
          ],
        },
      ],
      data_model: [{ path: "/computed/cash", value: deepObj }],
    };

    const deepState = snapshotToSurfaceState(deepSnapshot);
    expect(deepState.errors.length).toBeGreaterThan(0);

    // Oversized VisualStage children (500 > max 6) and MetricStrip items (1000 > max 4)
    const oversizedChildren = Array.from({ length: 500 }, (_, i) => `kpi.${i}`);
    const oversizedItems = Array.from({ length: 1000 }, (_, i) => ({
      label: `Metric ${i}`,
      value: { "@path": `/computed/m_${i}` },
      delta: null,
      unit: "$",
      tone: "info",
    }));

    const oversizedSnapshot = {
      surface_id: "surf.oversized_1",
      catalog_id: VISUAL_CATALOG_ID,
      mode: "lesson",
      title: "Oversized",
      components: [
        {
          component: "VisualStage",
          id: "stage.root",
          title: "Oversized",
          subtitle: null,
          mode: "lesson",
          children: oversizedChildren,
        },
        {
          component: "MetricStrip",
          id: "kpi.0",
          items: oversizedItems,
        },
      ],
      data_model: [],
    };

    const oversizedState = snapshotToSurfaceState(oversizedSnapshot);
    expect(oversizedState.errors.length).toBeGreaterThan(0);

    const { unmount } = render(
      createElement(VisualRenderer, {
        snapshot: oversizedSnapshot as unknown as VisualSurfaceSnapshot,
      }),
    );
    expect(screen.getByRole("alert")).toHaveAttribute("data-visual-error", "VALIDATION_FAILED");
    unmount();
    assertPrototypeClean();
  });

  it("ignores local input writes outside /inputs/* and never pollutes Object.prototype", () => {
    const base = createInitialSurfaceState();
    const attempts = [
      "/computed/__proto__/polluted",
      "/annotations/__proto__/polluted",
      "/__proto__/polluted",
      "__proto__",
      "constructor/prototype/polluted",
    ];
    for (const badPath of attempts) {
      const next = applyLocalInputChange(base, badPath, "p0_injected");
      expect(next).toBe(base);
    }
    assertPrototypeClean();
  });
});

describe("Security P0: pointer.ts prototype-safe lookups and namespace boundaries", () => {
  it("never leaks Object.prototype or Array.prototype properties through resolvePointer", () => {
    const dataModel = new Map<string, DataModelValue>([
      ["/computed/series", [10, 20, 30]],
      ["/computed/cash", 500],
      ["/inputs/revenue", 1000],
      ["/annotations/note", "Healthy cash conversion"],
    ]);

    expect(resolvePointer(dataModel, "/computed/__proto__")).toBeUndefined();
    expect(resolvePointer(dataModel, "/computed/constructor")).toBeUndefined();
    expect(resolvePointer(dataModel, "/computed/prototype")).toBeUndefined();
    expect(resolvePointer(dataModel, "/computed/toString")).toBeUndefined();
    expect(resolvePointer(dataModel, "/computed/series/__proto__")).toBeUndefined();
    expect(resolvePointer(dataModel, "/computed/series/constructor")).toBeUndefined();
    expect(resolvePointer(dataModel, "/computed/series/push")).toBeUndefined();
    expect(resolvePointer(dataModel, "/computed/series/-1")).toBeUndefined();
    expect(resolvePointer(dataModel, "/computed/series/999999")).toBeUndefined();

    // Namespace separation cannot be bypassed
    expect(resolveComputed(dataModel, { "@path": "/inputs/revenue" })).toBeUndefined();
    expect(resolveInput(dataModel, { "@path": "/computed/cash" })).toBeUndefined();
    expect(resolveAnnotation(dataModel, { "@path": "/computed/cash" })).toBeUndefined();

    // Dot-dot traversal never resolves across namespaces (Map exact-key lookup)
    expect(resolvePointer(dataModel, "/computed/../../inputs/revenue")).toBeUndefined();
    expect(resolveComputed(dataModel, { "@path": "/computed/../../inputs/revenue" })).toBeUndefined();

    // Non-RFC-6901 / escape-attempt paths rejected
    expect(isValidDataModelPath("/__proto__/polluted")).toBe(false);
    expect(isValidDataModelPath("/constructor/prototype")).toBe(false);
    expect(isComputedPath("/inputs/revenue")).toBe(false);
    expect(isInputPath("/inputs/a b")).toBe(false);
    expect(isAnnotationPath("/annotations/x?y=1")).toBe(false);

    // Non-finite numbers format safely to em-dash
    expect(formatVisualValue(Number.NaN, "$")).toBe("—");
    expect(formatVisualValue(Number.POSITIVE_INFINITY, "%")).toBe("—");
    expect(formatVisualValue(Number.NEGATIVE_INFINITY, "x")).toBe("—");
    assertPrototypeClean();
  });
});

describe("Security P0: financeSync.ts prototype-pollution, depth & oversized array invariants", () => {
  it("flattenComputedEntries handles __proto__/constructor keys, deep nesting, and oversized scalar arrays without polluting", () => {
    const payload = JSON.parse(
      '{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"prototype":{"polluted":true},"ebit":420}',
    ) as Record<string, unknown>;

    const entries = flattenComputedEntries(payload);
    expect(entries.some((e) => e.path === "/computed/ebit" && e.value === 420)).toBe(true);
    assertPrototypeClean();

    // Deeply nested object (120 levels) does not crash or pollute
    const deep = buildDeeplyNestedObject(120, 99);
    const deepEntries = flattenComputedEntries(deep);
    expect(deepEntries.length).toBeGreaterThanOrEqual(0);
    assertPrototypeClean();

    // Oversized scalar array (5,000 elements) stays bounded and never pollutes
    const bigArray = Array.from({ length: 5000 }, (_, i) => i);
    const arrEntries = flattenComputedEntries({ series: bigArray });
    expect(arrEntries).toHaveLength(1);
    expect(Array.isArray(arrEntries[0].value)).toBe(true);
    assertPrototypeClean();
  });

  it("inputsRecordToParams does not pollute Object.prototype via constructor/prototype path or baseParams spread", () => {
    const baseParams = JSON.parse('{"__proto__":{"polluted":true},"revenue":1000}') as Record<string, unknown>;
    inputsRecordToParams(
      {
        "/inputs/constructor/prototype/polluted": "p0_injected",
        "/inputs/prototype/polluted": "p0_injected",
      },
      baseParams,
    );
    assertPrototypeClean();
  });

  // -------------------------------------------------------------------------
  // UNFIXED P0 BUGS ON CURRENT HEAD (owned by Wave-1 Security Hardening 5998a5bc):
  // `web/src/components/visuals/financeSync.ts:inputsRecordToParams` walks
  // `cursor = cursor["__proto__"]` -> `Object.prototype` and assigns the final
  // segment directly onto `Object.prototype`!
  //
  // Marked `it.fails` so the exact P0 vulnerability is proven on current HEAD
  // while keeping `vitest run` green right now. Upgrade `it.fails` -> `it`
  // immediately once `5998a5bc` lands its prototype-pollution guard.
  // -------------------------------------------------------------------------

  it.fails(
    "[UNFIXED P0 pending 5998a5bc] inputsRecordToParams blocks /inputs/__proto__/* and /inputs/nested/__proto__/* prototype pollution",
    () => {
      try {
        inputsRecordToParams({
          "/inputs/__proto__/polluted": "p0_injected",
          "/inputs/nested/__proto__/isAdmin": true,
        });
        assertPrototypeClean();
      } finally {
        scrubPrototype();
      }
    },
  );

  it.fails(
    "[UNFIXED P0 pending 5998a5bc] VisualRenderer + createClass1LocalCalculator blocks /inputs/__proto__/polluted end-to-end",
    () => {
      try {
        const localCalculator = createClass1LocalCalculator("simple_pnl", {
          baseParams: { variable_costs: 30000, fixed_costs: 20000 },
        });
        const poisonedSnapshot: VisualSurfaceSnapshot = {
          surface_id: "surf.p0_e2e_proto",
          catalog_id: VISUAL_CATALOG_ID,
          mode: "lesson",
          title: "Simple P&L",
          components: [
            {
              component: "VisualStage",
              id: "stage.root",
              title: "Simple P&L",
              subtitle: null,
              mode: "lesson",
              children: ["kpi.1", "ctrl.1"],
            },
            {
              component: "MetricStrip",
              id: "kpi.1",
              items: [
                {
                  label: "Operating Profit",
                  value: { "@path": "/computed/operating_profit" },
                  delta: null,
                  unit: "$",
                  tone: "positive",
                },
              ],
            },
            {
              component: "ControlGroup",
              id: "ctrl.1",
              title: null,
              controls: [
                {
                  control_id: "rev",
                  control_kind: "slider",
                  label: "Revenue",
                  binding: { "@path": "/inputs/revenue" },
                  min_value: 50000,
                  max_value: 150000,
                  step: 10000,
                  unit: "$",
                  options: [],
                },
              ],
            },
          ],
          data_model: [
            { path: "/inputs/revenue", value: 80000 },
            { path: "/inputs/__proto__/polluted", value: "p0_injected" },
            { path: "/computed/operating_profit", value: 30000 },
          ],
        };

        const { unmount } = render(
          createElement(VisualRenderer, {
            snapshot: poisonedSnapshot,
            localCalculator,
          }),
        );
        fireEvent.change(screen.getByLabelText("Revenue"), {
          target: { value: "90000" },
        });
        unmount();
        assertPrototypeClean();
      } finally {
        scrubPrototype();
      }
    },
  );
});
