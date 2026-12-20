import { describe, expect, it } from "vitest";
import {
  VISUAL_PRIMITIVE_NAMES,
  isVisualPrimitiveName,
  validateVisualAction,
  validateVisualEnvelope,
  validateVisualSurfaceSnapshot,
} from "@/generated/visuals";

describe("generated A2UI v1.0 visual contracts (Zod 3)", () => {
  it("exposes exactly the 10 closed-catalog primitives", () => {
    expect(VISUAL_PRIMITIVE_NAMES).toEqual([
      "VisualStage",
      "MetricStrip",
      "EquationBar",
      "ComparisonTable",
      "ChartSeries",
      "ConceptSorter",
      "ControlGroup",
      "Callout",
      "FlowDiagram",
      "DecisionPrompt",
    ]);
    expect(isVisualPrimitiveName("MetricStrip")).toBe(true);
    expect(isVisualPrimitiveName("UnknownChart")).toBe(false);
  });

  it("accepts valid createSurface, updateComponents, updateDataModel, deleteSurface, snapshot, and action payloads", () => {
    const createRes = validateVisualEnvelope({
      kind: "createSurface",
      surface_id: "surf.lesson_1_01",
      title: "Balance Sheet Identity",
    });
    expect(createRes.ok).toBe(true);
    if (createRes.ok && createRes.data.kind === "createSurface") {
      expect(createRes.data.catalog_id).toBe("diversified.v2");
      expect(createRes.data.mode).toBe("lesson");
    }

    const updateCompRes = validateVisualEnvelope({
      kind: "updateComponents",
      surface_id: "surf.lesson_1_01",
      components: [
        {
          component: "VisualStage",
          id: "stage.root",
          title: "Balance Sheet Identity",
          mode: "lesson",
          children: ["eq.identity", "ctrl.debt", "note.tip"],
        },
        {
          component: "EquationBar",
          id: "eq.identity",
          left_label: "Assets",
          left_value: { "@path": "/computed/assets" },
          right_terms: [
            { label: "Liabilities", value: { "@path": "/computed/liabilities" } },
            { label: "Equity", value: { "@path": "/computed/equity" } },
          ],
          balanced: { "@path": "/computed/is_balanced" },
        },
        {
          component: "ControlGroup",
          id: "ctrl.debt",
          controls: [
            {
              control_id: "debt_slider",
              control_kind: "slider",
              label: "New Debt",
              binding: { "@path": "/inputs/new_debt" },
              min_value: 0,
              max_value: 100,
              step: 5,
            },
          ],
        },
        {
          component: "Callout",
          id: "note.tip",
          tone: "info",
          body: { "@path": "/annotations/tutor_note" },
        },
      ],
    });
    expect(updateCompRes.ok).toBe(true);

    const updateDataRes = validateVisualEnvelope({
      kind: "updateDataModel",
      surface_id: "surf.lesson_1_01",
      entries: [
        { path: "/inputs/new_debt", value: 25 },
        { path: "/computed/assets", value: 125 },
        { path: "/computed/is_balanced", value: true },
        { path: "/annotations/tutor_note", value: "Both sides rise by 25." },
      ],
    });
    expect(updateDataRes.ok).toBe(true);

    const deleteRes = validateVisualEnvelope({
      kind: "deleteSurface",
      surface_id: "surf.lesson_1_01",
    });
    expect(deleteRes.ok).toBe(true);

    const snapRes = validateVisualSurfaceSnapshot({
      surface_id: "surf.lesson_1_01",
      title: "Balance Sheet Identity",
      components: [
        {
          component: "VisualStage",
          id: "stage.root",
          title: "Balance Sheet Identity",
          children: ["kpi.main"],
        },
        {
          component: "MetricStrip",
          id: "kpi.main",
          items: [{ label: "Assets", value: { "@path": "/computed/assets" } }],
        },
      ],
      data_model: [{ path: "/computed/assets", value: 125 }],
    });
    expect(snapRes.ok).toBe(true);

    const actionRes = validateVisualAction({
      kind: "action",
      surface_id: "surf.lesson_1_01",
      component_id: "ctrl.debt",
      action_name: "update_inputs",
      changed_inputs: [{ path: "/inputs/new_debt", value: 40 }],
    });
    expect(actionRes.ok).toBe(true);
  });

  it("rejects raw numbers, cross-namespace bindings, missing discriminators, and extra keys", () => {
    const rawNumberMetric = validateVisualEnvelope({
      kind: "updateComponents",
      surface_id: "surf.lesson_1_01",
      components: [
        {
          component: "MetricStrip",
          id: "kpi.bad",
          items: [{ label: "Assets", value: 125 }],
        },
      ],
    });
    expect(rawNumberMetric.ok).toBe(false);

    const inputOnComputed = validateVisualEnvelope({
      kind: "updateComponents",
      surface_id: "surf.lesson_1_01",
      components: [
        {
          component: "MetricStrip",
          id: "kpi.bad",
          items: [{ label: "Assets", value: { "@path": "/inputs/assets" } }],
        },
      ],
    });
    expect(inputOnComputed.ok).toBe(false);

    const computedOnInput = validateVisualEnvelope({
      kind: "updateComponents",
      surface_id: "surf.lesson_1_01",
      components: [
        {
          component: "ControlGroup",
          id: "ctrl.bad",
          controls: [
            {
              control_id: "bad_slider",
              control_kind: "slider",
              label: "Bad",
              binding: { "@path": "/computed/wacc" },
            },
          ],
        },
      ],
    });
    expect(computedOnInput.ok).toBe(false);

    const missingDiscriminator = validateVisualEnvelope({
      surface_id: "surf.lesson_1_01",
      title: "Missing kind",
    });
    expect(missingDiscriminator.ok).toBe(false);

    const extraField = validateVisualEnvelope({
      kind: "deleteSurface",
      surface_id: "surf.lesson_1_01",
      unexpected_key: true,
    });
    expect(extraField.ok).toBe(false);
  });
});
