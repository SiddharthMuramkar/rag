import type {
  VisualComponent,
  VisualMode,
  VisualPrimitiveName,
  VisualStage,
  VisualSurfaceSnapshot,
} from "@/generated/visuals";
import { isComputedPath, isValidDataModelPath } from "./pointer";

export const VISUAL_CATALOG_ID = "diversified.v2";

export interface PrimitiveRule {
  readonly name: VisualPrimitiveName;
  readonly isRoot: boolean;
  readonly allowedParents: readonly VisualPrimitiveName[];
  readonly allowedChildren: readonly VisualPrimitiveName[];
  readonly summary: string;
}

export interface CognitiveCap {
  readonly mode: VisualMode;
  readonly maxStageBlocks: number;
  readonly maxControls: number;
  readonly recommendedControls: number;
}

const CHILD_PRIMITIVES: readonly VisualPrimitiveName[] = [
  "MetricStrip",
  "EquationBar",
  "ComparisonTable",
  "ChartSeries",
  "ConceptSorter",
  "ControlGroup",
  "Callout",
  "FlowDiagram",
  "DecisionPrompt",
];

export const PRIMITIVE_RULES: Readonly<Record<VisualPrimitiveName, PrimitiveRule>> = {
  VisualStage: {
    name: "VisualStage",
    isRoot: true,
    allowedParents: [],
    allowedChildren: CHILD_PRIMITIVES,
    summary: "Root-only focal frame arranging child blocks for one Lesson, Lab, or static Test exhibit.",
  },
  MetricStrip: {
    name: "MetricStrip",
    isRoot: false,
    allowedParents: ["VisualStage"],
    allowedChildren: [],
    summary: "Compact row of 1 to 4 deterministic KPI tiles bound to /computed/*.",
  },
  EquationBar: {
    name: "EquationBar",
    isRoot: false,
    allowedParents: ["VisualStage"],
    allowedChildren: [],
    summary: "Accounting or valuation identity bar comparing deterministic left and right terms.",
  },
  ComparisonTable: {
    name: "ComparisonTable",
    isRoot: false,
    allowedParents: ["VisualStage"],
    allowedChildren: [],
    summary: "Comparison or interactive SEC filing table with /computed/* cells and optional cross-row flow links.",
  },
  ChartSeries: {
    name: "ChartSeries",
    isRoot: false,
    allowedParents: ["VisualStage"],
    allowedChildren: [],
    summary: "Pure SVG chart primitive supporting grouped, waterfall, diverging, timeline, and line-curve modes.",
  },
  ConceptSorter: {
    name: "ConceptSorter",
    isRoot: false,
    allowedParents: ["VisualStage"],
    allowedChildren: [],
    summary: "Interactive classification board assigning line items into named statement or concept buckets.",
  },
  ControlGroup: {
    name: "ControlGroup",
    isRoot: false,
    allowedParents: ["VisualStage"],
    allowedChildren: [],
    summary: "Bounded cluster of sliders, toggles, segmented switches, or presets writing to /inputs/*.",
  },
  Callout: {
    name: "Callout",
    isRoot: false,
    allowedParents: ["VisualStage"],
    allowedChildren: [],
    summary: "Concise semantic callout bound to static copy or a Tutor /annotations/* pointer.",
  },
  FlowDiagram: {
    name: "FlowDiagram",
    isRoot: false,
    allowedParents: ["VisualStage"],
    allowedChildren: [],
    summary: "2 to 5 node causal diagram linking operational events to accounting or cash-flow outputs.",
  },
  DecisionPrompt: {
    name: "DecisionPrompt",
    isRoot: false,
    allowedParents: ["VisualStage"],
    allowedChildren: [],
    summary: "Real-World Lab verdict commitment prompt pinning 2 to 3 /computed/* evidence pills and a falsifier.",
  },
};

export const COGNITIVE_CAPS: Readonly<Record<VisualMode, CognitiveCap>> = {
  lesson: { mode: "lesson", maxStageBlocks: 4, maxControls: 3, recommendedControls: 2 },
  lab: { mode: "lab", maxStageBlocks: 6, maxControls: 6, recommendedControls: 4 },
  assessment: { mode: "assessment", maxStageBlocks: 4, maxControls: 3, recommendedControls: 2 },
};

export const INITIAL_MACRO_NAMES = [
  "clinic_scenario",
  "three_statements",
  "accrual_vs_cash",
  "statement_sorter",
  "accounting_cleanup",
  "ratio_stress",
  "lab_workspace",
] as const;

export type InitialMacroName = (typeof INITIAL_MACRO_NAMES)[number];

/** Collect every `/computed/*` @path referenced by a primitive's output slots. */
export function collectComputedPaths(component: VisualComponent): string[] {
  switch (component.component) {
    case "VisualStage":
    case "ConceptSorter":
    case "ControlGroup":
    case "Callout":
      return [];
    case "MetricStrip":
      return component.items.flatMap((item) =>
        item.delta ? [item.value["@path"], item.delta["@path"]] : [item.value["@path"]],
      );
    case "EquationBar": {
      const paths = [
        component.left_value["@path"],
        ...component.right_terms.map((t) => t.value["@path"]),
      ];
      if (component.balanced) paths.push(component.balanced["@path"]);
      return paths;
    }
    case "ComparisonTable":
      return component.rows.flatMap((row) => row.cells.map((cell) => cell["@path"]));
    case "ChartSeries":
      return component.points.map((pt) => pt.value["@path"]);
    case "FlowDiagram":
      return component.nodes
        .filter((node) => node.value !== null)
        .map((node) => node.value!["@path"]);
    case "DecisionPrompt":
      return component.evidence_paths.map((ev) => ev["@path"]);
  }
}

function validateComponentInternals(component: VisualComponent, issues: string[]): void {
  for (const path of collectComputedPaths(component)) {
    if (!isComputedPath(path)) {
      issues.push(
        `component "${component.id}" binds non-computed output path "${path}" (must start with /computed/)`,
      );
    }
  }

  if (component.component === "ComparisonTable") {
    const expectedCells = component.columns.length - 1;
    const rowIds = new Set(component.rows.map((r) => r.row_id));
    for (const row of component.rows) {
      if (row.cells.length !== expectedCells) {
        issues.push(
          `ComparisonTable "${component.id}" row "${row.row_id}" has ${row.cells.length} cells (expected ${expectedCells} for ${component.columns.length} columns)`,
        );
      }
    }
    for (const link of component.flow_links) {
      if (!rowIds.has(link.from_row_id) || !rowIds.has(link.to_row_id)) {
        issues.push(
          `ComparisonTable "${component.id}" flow_link references unknown row "${link.from_row_id}" -> "${link.to_row_id}"`,
        );
      } else if (link.from_row_id === link.to_row_id) {
        issues.push(
          `ComparisonTable "${component.id}" flow_link self-loop on "${link.from_row_id}"`,
        );
      }
    }
  } else if (component.component === "FlowDiagram") {
    const nodeIds = new Set(component.nodes.map((n) => n.node_id));
    for (const edge of component.edges) {
      if (!nodeIds.has(edge.from_node_id) || !nodeIds.has(edge.to_node_id)) {
        issues.push(
          `FlowDiagram "${component.id}" edge references unknown node "${edge.from_node_id}" -> "${edge.to_node_id}"`,
        );
      }
    }
  }
}

export type StructureValidationResult =
  | { ok: true; root: VisualStage }
  | { ok: false; errors: string[] };

/** Validate A2UI component tree composition: root uniqueness, parent/child rules, cognitive caps, and references. */
export function validateSurfaceComponents(
  components: readonly VisualComponent[],
  expectedMode?: VisualMode,
): StructureValidationResult {
  const issues: string[] = [];
  const byId = new Map<string, VisualComponent>();
  const roots: VisualStage[] = [];

  for (const comp of components) {
    if (byId.has(comp.id)) {
      issues.push(`duplicate component id "${comp.id}"`);
    }
    byId.set(comp.id, comp);
    if (comp.component === "VisualStage") {
      roots.push(comp);
    }
  }

  if (roots.length !== 1) {
    issues.push(`surface must contain exactly one VisualStage root (found ${roots.length})`);
    return { ok: false, errors: issues };
  }

  const root = roots[0];
  const effectiveMode = expectedMode ?? root.mode;
  if (expectedMode && root.mode !== expectedMode) {
    issues.push(`VisualStage mode "${root.mode}" does not match expected mode "${expectedMode}"`);
  }

  const cap = COGNITIVE_CAPS[effectiveMode];
  const stageRule = PRIMITIVE_RULES.VisualStage;

  if (root.children.length > cap.maxStageBlocks) {
    issues.push(
      `${effectiveMode} VisualStage "${root.id}" allows at most ${cap.maxStageBlocks} child blocks (got ${root.children.length})`,
    );
  }

  const seenChildren = new Set<string>();
  let controlCount = 0;

  for (const childId of root.children) {
    if (seenChildren.has(childId)) {
      issues.push(`VisualStage "${root.id}" lists duplicate child "${childId}"`);
      continue;
    }
    seenChildren.add(childId);

    const child = byId.get(childId);
    if (!child) {
      issues.push(`VisualStage "${root.id}" references unknown child "${childId}"`);
      continue;
    }

    const childRule = PRIMITIVE_RULES[child.component];
    if (
      !stageRule.allowedChildren.includes(child.component) ||
      !childRule.allowedParents.includes("VisualStage")
    ) {
      issues.push(
        `UNALLOWED_CHILD: VisualStage "${root.id}" cannot contain "${child.component}"`,
      );
    }

    if (child.component === "ControlGroup") {
      controlCount += child.controls.length;
    }

    validateComponentInternals(child, issues);
  }

  for (const [compId, comp] of byId.entries()) {
    if (comp !== root && !seenChildren.has(compId)) {
      issues.push(`orphan component "${compId}" is not referenced by VisualStage "${root.id}"`);
    }
  }

  if (controlCount > cap.maxControls) {
    issues.push(
      `${effectiveMode} surface allows at most ${cap.maxControls} controls (got ${controlCount})`,
    );
  }

  return issues.length > 0 ? { ok: false, errors: issues } : { ok: true, root };
}

/** Validate a full VisualSurfaceSnapshot including unique data-model paths and optional /computed/* coverage. */
export function validateSurfaceSnapshotStructure(
  snapshot: VisualSurfaceSnapshot,
  options: { requireBoundPaths?: boolean } = {},
): StructureValidationResult {
  const { requireBoundPaths = true } = options;
  const treeResult = validateSurfaceComponents(snapshot.components, snapshot.mode);
  if (!treeResult.ok) return treeResult;

  const issues: string[] = [];
  if (snapshot.catalog_id !== VISUAL_CATALOG_ID) {
    issues.push(
      `snapshot catalog_id "${snapshot.catalog_id}" must match "${VISUAL_CATALOG_ID}"`,
    );
  }
  const presentPaths = new Set<string>();
  for (const entry of snapshot.data_model) {
    if (!isValidDataModelPath(entry.path)) {
      issues.push(`invalid or forbidden data_model path "${entry.path}"`);
      continue;
    }
    if (presentPaths.has(entry.path)) {
      issues.push(`duplicate data_model path "${entry.path}"`);
    }
    presentPaths.add(entry.path);
  }

  if (requireBoundPaths) {
    for (const comp of snapshot.components) {
      for (const boundPath of collectComputedPaths(comp)) {
        if (!presentPaths.has(boundPath)) {
          issues.push(
            `component "${comp.id}" binds missing computed path "${boundPath}"`,
          );
        }
      }
      if (
        comp.component === "Callout" &&
        typeof comp.body !== "string" &&
        !presentPaths.has(comp.body["@path"])
      ) {
        issues.push(
          `Callout "${comp.id}" binds missing annotation path "${comp.body["@path"]}"`,
        );
      }
    }
  }

  return issues.length > 0 ? { ok: false, errors: issues } : treeResult;
}
