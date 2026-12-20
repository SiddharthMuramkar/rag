import { describe, expect, it } from "vitest";
import {
  applyComputedEntries,
  applyLocalInputChange,
  applyVisualEnvelope,
  buildVisualAction,
  createInitialSurfaceState,
  snapshotToSurfaceState,
  surfaceStateToSnapshot,
} from "./reducer";

describe("A2UI v1.0 wire message reducer", () => {
  it("reduces createSurface -> updateComponents -> updateDataModel -> deleteSurface progressively", () => {
    let state = createInitialSurfaceState();

    state = applyVisualEnvelope(state, {
      kind: "createSurface",
      surface_id: "surf.clinic_1_00",
      catalog_id: "diversified.v2",
      mode: "lesson",
      title: "Clinic Invoice Timing",
    });
    expect(state.errors).toEqual([]);
    expect(state.surfaceId).toBe("surf.clinic_1_00");
    expect(state.mode).toBe("lesson");

    state = applyVisualEnvelope(state, {
      kind: "updateComponents",
      surface_id: "surf.clinic_1_00",
      components: [
        {
          component: "VisualStage",
          id: "stage.root",
          title: "Clinic Invoice Timing",
          subtitle: "Revenue vs cash collected",
          mode: "lesson",
          children: ["kpi.main", "note.tip"],
        },
        {
          component: "MetricStrip",
          id: "kpi.main",
          items: [
            {
              label: "Cash",
              value: { "@path": "/computed/cash" },
              delta: null,
              unit: "$",
              tone: "positive",
            },
          ],
        },
        {
          component: "Callout",
          id: "note.tip",
          tone: "info",
          title: null,
          body: { "@path": "/annotations/tip" },
        },
      ],
    });
    expect(state.errors).toEqual([]);
    expect(state.rootId).toBe("stage.root");
    expect(state.components.size).toBe(3);

    state = applyVisualEnvelope(state, {
      kind: "updateDataModel",
      surface_id: "surf.clinic_1_00",
      entries: [
        { path: "/inputs/collected", value: false },
        { path: "/computed/cash", value: 0 },
        { path: "/annotations/tip", value: "Service delivered, payment still pending." },
      ],
    });
    expect(state.dataModel.get("/computed/cash")).toBe(0);
    expect(state.dataModel.get("/annotations/tip")).toBe(
      "Service delivered, payment still pending.",
    );

    // Setting value: null deletes the key per A2UI v1.0 semantics
    state = applyVisualEnvelope(state, {
      kind: "updateDataModel",
      surface_id: "surf.clinic_1_00",
      entries: [
        { path: "/computed/cash", value: 150 },
        { path: "/annotations/tip", value: null },
      ],
    });
    expect(state.dataModel.get("/computed/cash")).toBe(150);
    expect(state.dataModel.has("/annotations/tip")).toBe(false);

    // Unknown surfaceId deleteSurface is a no-op
    const unchanged = applyVisualEnvelope(state, {
      kind: "deleteSurface",
      surface_id: "surf.other_surface",
    });
    expect(unchanged.deleted).toBe(false);
    expect(unchanged.components.size).toBe(3);

    // Matching deleteSurface clears the surface cleanly
    state = applyVisualEnvelope(state, {
      kind: "deleteSurface",
      surface_id: "surf.clinic_1_00",
    });
    expect(state.deleted).toBe(true);
    expect(state.components.size).toBe(0);
    expect(state.dataModel.size).toBe(0);
  });

  it("rejects Zod-invalid envelopes (e.g. raw numeric literals) and structural violations", () => {
    let state = createInitialSurfaceState();
    state = applyVisualEnvelope(state, {
      kind: "createSurface",
      surface_id: "surf.bad_num",
      title: "Bad Surface",
    });

    const badNumState = applyVisualEnvelope(state, {
      kind: "updateComponents",
      surface_id: "surf.bad_num",
      components: [
        {
          component: "MetricStrip",
          id: "kpi.bad",
          items: [{ label: "Cash", value: 500 }],
        },
      ],
    });
    expect(badNumState.errors.length).toBeGreaterThan(0);
    expect(badNumState.components.size).toBe(0);

    // Structural violation: lesson stage with 5 children (> 4 cap)
    const capViolation = applyVisualEnvelope(state, {
      kind: "updateComponents",
      surface_id: "surf.bad_num",
      components: [
        {
          component: "VisualStage",
          id: "stage.root",
          title: "Busy",
          mode: "lesson",
          children: ["c.a", "c.b", "c.c", "c.d", "c.e"],
        },
        ...(["c.a", "c.b", "c.c", "c.d", "c.e"] as const).map((id) => ({
          component: "Callout",
          id,
          tone: "info",
          body: "Note",
        })),
      ],
    });
    expect(capViolation.errors.some((err) => err.includes("at most 4"))).toBe(true);
  });

  it("enforces /inputs/*-only local changes, /computed/*-only computed updates, and builds validated VisualAction", () => {
    let state = snapshotToSurfaceState({
      surface_id: "surf.lab_1_1",
      catalog_id: "diversified.v2",
      mode: "lab",
      title: "Cash Flow Check",
      components: [
        {
          component: "VisualStage",
          id: "stage.root",
          title: "Cash Flow Check",
          subtitle: null,
          mode: "lab",
          children: ["ctrl.main", "kpi.main"],
        },
        {
          component: "ControlGroup",
          id: "ctrl.main",
          title: null,
          controls: [
            {
              control_id: "shock",
              control_kind: "slider",
              label: "Revenue Change",
              binding: { "@path": "/inputs/revenue_shock_pct" },
              min_value: -30,
              max_value: 0,
              step: 5,
              unit: "%",
              options: [],
            },
          ],
        },
        {
          component: "MetricStrip",
          id: "kpi.main",
          items: [
            {
              label: "Operating Profit",
              value: { "@path": "/computed/ebit" },
              delta: null,
              unit: "$M",
              tone: "info",
            },
          ],
        },
      ],
      data_model: [
        { path: "/inputs/revenue_shock_pct", value: 0 },
        { path: "/computed/ebit", value: 500 },
      ],
    });

    expect(state.errors).toEqual([]);

    // Ignoring illegal write to /computed/* from local input handler
    const ignored = applyLocalInputChange(state, "/computed/ebit", 999);
    expect(ignored.dataModel.get("/computed/ebit")).toBe(500);

    // Legal /inputs/* write marks dirty
    state = applyLocalInputChange(state, "/inputs/revenue_shock_pct", -20);
    expect(state.dataModel.get("/inputs/revenue_shock_pct")).toBe(-20);
    expect(state.dirtyInputs.has("/inputs/revenue_shock_pct")).toBe(true);

    // Legal /computed/* and /annotations/* update; /inputs/* and forbidden paths ignored
    state = applyComputedEntries(state, [
      { path: "/computed/ebit", value: 320 },
      { path: "/annotations/status_note", value: "Updated live" },
      { path: "/inputs/illegal_overwrite", value: 99 }, // ignored!
      { path: "/annotations/__proto__/polluted", value: "bad" }, // ignored!
    ]);
    expect(state.dataModel.get("/computed/ebit")).toBe(320);
    expect(state.dataModel.get("/annotations/status_note")).toBe("Updated live");
    expect(state.dataModel.has("/inputs/illegal_overwrite")).toBe(false);
    expect(state.dataModel.has("/annotations/__proto__/polluted")).toBe(false);

    // Validated VisualAction carries changed_inputs
    const actionRes = buildVisualAction(state, {
      componentId: "ctrl.main",
      actionName: "commit_decision",
      sendDataModel: true,
    });
    expect(actionRes.ok).toBe(true);
    if (actionRes.ok) {
      expect(actionRes.action).toEqual({
        kind: "action",
        surface_id: "surf.lab_1_1",
        component_id: "ctrl.main",
        action_name: "commit_decision",
        changed_inputs: [{ path: "/inputs/revenue_shock_pct", value: -20 }],
        send_data_model: true,
      });
    }

    // Round-trip back to snapshot cleanly
    const roundTrip = surfaceStateToSnapshot(state);
    expect(roundTrip?.surface_id).toBe("surf.lab_1_1");
    expect(roundTrip?.data_model).toContainEqual({ path: "/computed/ebit", value: 320 });
  });
});
