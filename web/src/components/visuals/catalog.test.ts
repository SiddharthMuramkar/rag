import { describe, expect, it } from "vitest";
import type { VisualComponent, VisualSurfaceSnapshot } from "@/generated/visuals";
import {
  COGNITIVE_CAPS,
  INITIAL_MACRO_NAMES,
  PRIMITIVE_RULES,
  VISUAL_CATALOG_ID,
  collectComputedPaths,
  validateSurfaceComponents,
  validateSurfaceSnapshotStructure,
} from "./catalog";

describe("visual catalog rules and structural validator", () => {
  it("matches the 10-primitive composition rules, cognitive caps, and 7 macro names", () => {
    expect(VISUAL_CATALOG_ID).toBe("diversified.v2");
    expect(Object.keys(PRIMITIVE_RULES)).toHaveLength(10);
    expect(PRIMITIVE_RULES.VisualStage.isRoot).toBe(true);
    expect(PRIMITIVE_RULES.VisualStage.allowedParents).toEqual([]);
    expect(PRIMITIVE_RULES.VisualStage.allowedChildren).toHaveLength(9);
    expect(PRIMITIVE_RULES.MetricStrip.allowedParents).toEqual(["VisualStage"]);
    expect(PRIMITIVE_RULES.MetricStrip.allowedChildren).toEqual([]);

    expect(COGNITIVE_CAPS.lesson).toEqual({
      mode: "lesson",
      maxStageBlocks: 4,
      maxControls: 3,
      recommendedControls: 2,
    });
    expect(COGNITIVE_CAPS.lab.maxStageBlocks).toBe(6);
    expect(COGNITIVE_CAPS.lab.maxControls).toBe(6);
    expect(INITIAL_MACRO_NAMES).toHaveLength(7);
  });

  it("enforces exactly one VisualStage root and rejects nested VisualStage or orphan components", () => {
    const nestedStage: VisualComponent[] = [
      {
        component: "VisualStage",
        id: "stage.root",
        title: "Outer",
        subtitle: null,
        mode: "lesson",
        children: ["stage.inner"],
      },
      {
        component: "VisualStage",
        id: "stage.inner",
        title: "Inner",
        subtitle: null,
        mode: "lesson",
        children: ["kpi.one"],
      },
      {
        component: "MetricStrip",
        id: "kpi.one",
        items: [{ label: "Cash", value: { "@path": "/computed/cash" }, delta: null, unit: "$", tone: "positive" }],
      },
    ];
    const nestedResult = validateSurfaceComponents(nestedStage);
    expect(nestedResult.ok).toBe(false);

    const orphanComponents: VisualComponent[] = [
      {
        component: "VisualStage",
        id: "stage.root",
        title: "Root",
        subtitle: null,
        mode: "lesson",
        children: ["kpi.one"],
      },
      {
        component: "MetricStrip",
        id: "kpi.one",
        items: [{ label: "Cash", value: { "@path": "/computed/cash" }, delta: null, unit: "$", tone: "positive" }],
      },
      {
        component: "Callout",
        id: "note.orphan",
        tone: "info",
        title: null,
        body: "Unreferenced note",
      },
    ];
    const orphanResult = validateSurfaceComponents(orphanComponents);
    expect(orphanResult.ok).toBe(false);
    if (!orphanResult.ok) {
      expect(orphanResult.errors.some((err) => err.includes("orphan"))).toBe(true);
    }
  });

  it("enforces lesson cognitive caps (max 4 stage blocks, max 3 controls) while allowing lab caps (6)", () => {
    const fiveBlocksLesson: VisualComponent[] = [
      {
        component: "VisualStage",
        id: "stage.root",
        title: "Too Busy Lesson",
        subtitle: null,
        mode: "lesson",
        children: ["n.a", "n.b", "n.c", "n.d", "n.e"],
      },
      ...(["n.a", "n.b", "n.c", "n.d", "n.e"] as const).map((id) => ({
        component: "Callout" as const,
        id,
        tone: "info" as const,
        title: null,
        body: "Note",
      })),
    ];
    const lessonCapFail = validateSurfaceComponents(fiveBlocksLesson, "lesson");
    expect(lessonCapFail.ok).toBe(false);
    if (!lessonCapFail.ok) {
      expect(lessonCapFail.errors.some((e) => e.includes("at most 4"))).toBe(true);
    }

    const labOk = validateSurfaceComponents(
      fiveBlocksLesson.map((c) =>
        c.component === "VisualStage" ? { ...c, mode: "lab" as const } : c,
      ),
      "lab",
    );
    expect(labOk.ok).toBe(true);

    const fourControlsLesson: VisualComponent[] = [
      {
        component: "VisualStage",
        id: "stage.root",
        title: "Too Many Controls",
        subtitle: null,
        mode: "lesson",
        children: ["ctrl.main"],
      },
      {
        component: "ControlGroup",
        id: "ctrl.main",
        title: null,
        controls: [1, 2, 3, 4].map((i) => ({
          control_id: `c_${i}`,
          control_kind: "toggle" as const,
          label: `Toggle ${i}`,
          binding: { "@path": `/inputs/t_${i}` },
          min_value: null,
          max_value: null,
          step: null,
          unit: null,
          options: [],
        })),
      },
    ];
    const controlCapFail = validateSurfaceComponents(fourControlsLesson, "lesson");
    expect(controlCapFail.ok).toBe(false);
    if (!controlCapFail.ok) {
      expect(controlCapFail.errors.some((e) => e.includes("at most 3 controls"))).toBe(true);
    }
  });

  it("validates ComparisonTable cell counts / flow links, FlowDiagram edges, and /computed/* snapshot coverage", () => {
    const badTableAndFlow: VisualComponent[] = [
      {
        component: "VisualStage",
        id: "stage.root",
        title: "Filing Check",
        subtitle: null,
        mode: "lesson",
        children: ["tbl.filing", "flow.cash"],
      },
      {
        component: "ComparisonTable",
        id: "tbl.filing",
        title: "Statements",
        columns: ["Line Item", "Company A", "Company B"],
        rows: [
          {
            row_id: "rev",
            label: "Revenue",
            cells: [{ "@path": "/computed/rev_a" }], // expected 2 cells!
            taggable: true,
            highlight: null,
          },
        ],
        flow_links: [{ from_row_id: "rev", to_row_id: "missing_row", label: "Links" }],
      },
      {
        component: "FlowDiagram",
        id: "flow.cash",
        nodes: [
          { node_id: "n1", label: "Visit", value: null },
          { node_id: "n2", label: "Cash", value: { "@path": "/computed/cash" } },
        ],
        edges: [{ from_node_id: "n1", to_node_id: "n99", label: null }],
      },
    ];
    const badRes = validateSurfaceComponents(badTableAndFlow);
    expect(badRes.ok).toBe(false);
    if (!badRes.ok) {
      expect(badRes.errors.length).toBe(3);
    }

    const validSnap: VisualSurfaceSnapshot = {
      surface_id: "surf.clinic_1_00",
      catalog_id: "diversified.v2",
      mode: "lesson",
      title: "Clinic Snapshot",
      components: [
        {
          component: "VisualStage",
          id: "stage.root",
          title: "Clinic Snapshot",
          subtitle: null,
          mode: "lesson",
          children: ["kpi.main"],
        },
        {
          component: "MetricStrip",
          id: "kpi.main",
          items: [
            {
              label: "Cash",
              value: { "@path": "/computed/cash" },
              delta: { "@path": "/computed/cash_delta" },
              unit: "$",
              tone: "positive",
            },
          ],
        },
      ],
      data_model: [{ path: "/computed/cash", value: 200 }],
    };

    expect(collectComputedPaths(validSnap.components[1])).toEqual([
      "/computed/cash",
      "/computed/cash_delta",
    ]);

    const missingPathRes = validateSurfaceSnapshotStructure(validSnap, {
      requireBoundPaths: true,
    });
    expect(missingPathRes.ok).toBe(false);
    if (!missingPathRes.ok) {
      expect(missingPathRes.errors[0]).toContain("/computed/cash_delta");
    }

    const relaxedRes = validateSurfaceSnapshotStructure(validSnap, {
      requireBoundPaths: false,
    });
    expect(relaxedRes.ok).toBe(true);
  });

  it("enforces VISUAL_CATALOG_ID, missing Callout annotation bindings, and ComparisonTable flow_link self-loops", () => {
    const wrongCatalog: VisualSurfaceSnapshot = {
      surface_id: "surf.catalog_check",
      catalog_id: "other.v1",
      mode: "lesson",
      title: "Wrong Catalog",
      components: [
        {
          component: "VisualStage",
          id: "stage.root",
          title: "Wrong Catalog",
          subtitle: null,
          mode: "lesson",
          children: ["note.ann"],
        },
        {
          component: "Callout",
          id: "note.ann",
          tone: "info",
          title: "Hint",
          body: { "@path": "/annotations/missing_hint" },
        },
      ],
      data_model: [],
    };
    const snapRes = validateSurfaceSnapshotStructure(wrongCatalog, { requireBoundPaths: true });
    expect(snapRes.ok).toBe(false);
    if (!snapRes.ok) {
      expect(snapRes.errors.some((e) => e.includes("catalog_id"))).toBe(true);
      expect(snapRes.errors.some((e) => e.includes("/annotations/missing_hint"))).toBe(true);
    }

    const selfLoopTable: VisualComponent[] = [
      {
        component: "VisualStage",
        id: "stage.root",
        title: "Self Loop",
        subtitle: null,
        mode: "lesson",
        children: ["tbl.loop"],
      },
      {
        component: "ComparisonTable",
        id: "tbl.loop",
        title: "Filing",
        columns: ["Line", "FY25"],
        rows: [
          {
            row_id: "row.rev",
            label: "Revenue",
            cells: [{ "@path": "/computed/rev" }],
            taggable: false,
            highlight: null,
          },
        ],
        flow_links: [{ from_row_id: "row.rev", to_row_id: "row.rev", label: "Loop" }],
      },
    ];
    const loopRes = validateSurfaceComponents(selfLoopTable);
    expect(loopRes.ok).toBe(false);
    if (!loopRes.ok) {
      expect(loopRes.errors.some((e) => e.includes("self-loop"))).toBe(true);
    }
  });
});
