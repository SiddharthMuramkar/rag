import {
  createFinanceOperationSync,
  type FinanceOperationName,
  type LocalVisualCalculator,
  type RemoteComputeConfig,
} from "@/components/visuals";
import {
  validateVisualSurfaceSnapshot,
  type DataModelEntry,
  type DataModelValue,
  type VisualAction,
  type VisualSurfaceSnapshot,
} from "@/generated/visuals";
import { CLASS1_MACRO_CALCULATORS } from "./class1MacroCalculators";

export const MAX_VISUAL_HISTORY = 5;

const INPUTS_PREFIX = "/inputs/";

const KNOWN_FINANCE_OPERATIONS: ReadonlySet<FinanceOperationName> = new Set<FinanceOperationName>([
  "simple_pnl",
  "revenue_stress",
  "income_statement",
  "balance_sheet",
  "cash_flow_statement",
  "rd_capitalization",
  "lease_capitalization",
  "accounting_ratios",
  "lab1_1_cash_check",
  "lab1_2_stress_test",
  "lab1_2_screen",
  "present_value",
  "future_value",
  "price_bond",
  "clean_risk_free_rate",
  "cost_of_equity",
  "wacc",
  "cash_flow_waterfall",
  "fcff_valuation",
  "fcff_tornado",
  "multiples",
]);

export interface ParsedVisualState {
  activeSurface: VisualSurfaceSnapshot | null;
  history: VisualSurfaceSnapshot[];
}

export interface TurnVisualContext {
  surface_id: string;
  send_data_model: true;
  changed_inputs: DataModelEntry[];
  data_model?: DataModelEntry[];
  action?: VisualAction;
}

/** Decode validated active Visual snapshot & history from LessonProgress.visual_state. */
export function parsePersistedVisualState(
  raw: Record<string, unknown> | null | undefined,
): ParsedVisualState {
  if (!raw || typeof raw !== "object") {
    return { activeSurface: null, history: [] };
  }

  let activeSurface: VisualSurfaceSnapshot | null = null;
  const candidate = raw.active_surface ?? raw.snapshot;
  if (candidate && typeof candidate === "object") {
    const validated = validateVisualSurfaceSnapshot(candidate);
    if (validated.ok) {
      activeSurface = validated.data;
    }
  }

  const history: VisualSurfaceSnapshot[] = [];
  if (Array.isArray(raw.history)) {
    for (const item of raw.history) {
      if (!item || typeof item !== "object") continue;
      const validated = validateVisualSurfaceSnapshot(item);
      if (validated.ok) {
        history.push(validated.data);
      }
    }
  }

  return {
    activeSurface,
    history: history.slice(-MAX_VISUAL_HISTORY),
  };
}

export function snapshotSignature(snapshot: VisualSurfaceSnapshot): string {
  return JSON.stringify({
    id: snapshot.surface_id,
    title: snapshot.title,
    components: snapshot.components,
    data_model: snapshot.data_model,
  });
}

/** Append a replaced surface to capped visual history without consecutive duplicates. */
export function pushVisualHistory(
  history: readonly VisualSurfaceSnapshot[],
  previous: VisualSurfaceSnapshot | null,
  incoming: VisualSurfaceSnapshot,
): VisualSurfaceSnapshot[] {
  if (!previous) return [...history].slice(-MAX_VISUAL_HISTORY);
  if (snapshotSignature(previous) === snapshotSignature(incoming)) {
    return [...history].slice(-MAX_VISUAL_HISTORY);
  }
  const next = [...history];
  const last = next[next.length - 1];
  if (!last || snapshotSignature(last) !== snapshotSignature(previous)) {
    next.push(previous);
  }
  return next.slice(-MAX_VISUAL_HISTORY);
}

export function extractInputMap(
  snapshot: VisualSurfaceSnapshot | null,
): Record<string, DataModelValue> {
  const out: Record<string, DataModelValue> = {};
  if (!snapshot) return out;
  for (const entry of snapshot.data_model) {
    if (entry.path.startsWith(INPUTS_PREFIX)) {
      out[entry.path] = entry.value;
    }
  }
  return out;
}

function valuesEqual(a: DataModelValue | undefined, b: DataModelValue | undefined): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, idx) => item === b[idx]);
  }
  return false;
}

/** Compute ordered changed `/inputs/*` entries relative to the last Tutor turn baseline. */
export function diffInputEntries(
  baseline: Readonly<Record<string, DataModelValue>>,
  current: Readonly<Record<string, DataModelValue>>,
): DataModelEntry[] {
  const deltas: DataModelEntry[] = [];
  for (const [path, value] of Object.entries(current)) {
    if (!path.startsWith(INPUTS_PREFIX)) continue;
    if (!valuesEqual(baseline[path], value)) {
      deltas.push({ path, value });
    }
  }
  return deltas;
}

/** Resolve 60 fps local math & optional remote finance fallback for any active v2 surface. */
export function resolveSurfaceMathSync(snapshot: VisualSurfaceSnapshot | null): {
  localCalculator?: LocalVisualCalculator;
  remoteCompute?: RemoteComputeConfig;
} {
  if (!snapshot) return {};
  const macroCalc = CLASS1_MACRO_CALCULATORS[snapshot.surface_id];
  if (macroCalc) {
    return { localCalculator: macroCalc };
  }

  const annotatedOp = snapshot.data_model.find(
    (entry) => entry.path === "/annotations/finance_operation",
  )?.value;
  if (
    typeof annotatedOp === "string" &&
    KNOWN_FINANCE_OPERATIONS.has(annotatedOp as FinanceOperationName)
  ) {
    return createFinanceOperationSync({
      operation: annotatedOp as FinanceOperationName,
    });
  }

  return {};
}

/** Turn a visual action click into a plain-English learner message without leaking raw IDs. */
export function formatVisualActionMessage(action: VisualAction): string {
  const verdict = action.changed_inputs.find((entry) => entry.path.includes("verdict"))?.value;
  const falsifier = action.changed_inputs.find((entry) => entry.path.includes("falsifier"))?.value;
  if (typeof verdict === "string" && verdict.trim()) {
    if (typeof falsifier === "string" && falsifier.trim()) {
      return `My call is "${verdict.trim()}". What would change my mind: ${falsifier.trim()}`;
    }
    return `My call is "${verdict.trim()}".`;
  }
  return "I updated the visual and want to check my answer.";
}
