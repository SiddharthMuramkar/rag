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
import {
  computeBalanceSheet,
  computeCashFlowStatement,
  computeIncomeStatement,
  computeSimplePnl,
  roundHalfToEven,
} from "@/lib/finance/class1Math";

export const MAX_VISUAL_HISTORY = 5;

const INPUTS_PREFIX = "/inputs/";

const QUARTER_REVENUES = [30000, 35000, 40000, 45000] as const;
const QUARTER_OPEX = [12000, 14000, 16000, 18000] as const;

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

function readNum(
  inputs: Readonly<Record<string, DataModelValue>>,
  dataModel: ReadonlyMap<string, DataModelValue>,
  path: string,
  fallback: number,
): number {
  const raw = inputs[path] ?? dataModel.get(path);
  if (typeof raw === "number" && Number.isFinite(raw) && raw >= 0) return raw;
  return fallback;
}

function readBool(
  inputs: Readonly<Record<string, DataModelValue>>,
  dataModel: ReadonlyMap<string, DataModelValue>,
  path: string,
  fallback: boolean,
): boolean {
  const raw = inputs[path] ?? dataModel.get(path);
  return typeof raw === "boolean" ? raw : fallback;
}

/** 60 fps local browser mirror of `visuals/builders/clinic.py`. */
const computeClinicSurfaceLocal: LocalVisualCalculator = (inputs, dataModel) => {
  try {
    const startingCash = readNum(inputs, dataModel, "/inputs/starting_cash", 100000);
    const bankLoan = readNum(inputs, dataModel, "/inputs/bank_loan", 0);
    const cashSales = readNum(inputs, dataModel, "/inputs/cash_sales", 10000);
    const billedInvoice = readNum(inputs, dataModel, "/inputs/billed_invoice", 20000);
    const variableCosts = readNum(inputs, dataModel, "/inputs/variable_costs", 0);
    const operatingExpenses = readNum(inputs, dataModel, "/inputs/operating_expenses", 12000);
    const equipmentPurchase = readNum(inputs, dataModel, "/inputs/equipment_purchase", 15000);
    const collectInvoice = readBool(inputs, dataModel, "/inputs/collect_invoice", false);

    const pnl = computeSimplePnl({
      revenue: cashSales + billedInvoice,
      variable_costs: variableCosts,
      fixed_costs: operatingExpenses,
      tax_rate: 0,
    });
    const accountsReceivable = collectInvoice ? 0 : billedInvoice;
    const cf = computeCashFlowStatement({
      net_income: pnl.net_profit,
      delta_ncwc: accountsReceivable,
      capex: equipmentPurchase,
      debt_issued: bankLoan,
    });
    const endingCash = roundHalfToEven(startingCash + cf.change_in_cash, 2);
    const bs = computeBalanceSheet({
      cash: endingCash,
      accounts_receivable: accountsReceivable,
      ppe_net: equipmentPurchase,
      long_term_debt: bankLoan,
      book_equity: roundHalfToEven(startingCash + pnl.net_profit, 2),
    });

    return [
      { path: "/computed/revenue", value: pnl.revenue },
      { path: "/computed/contribution_margin", value: pnl.contribution_margin },
      { path: "/computed/breakeven_revenue", value: pnl.breakeven_revenue ?? 0 },
      { path: "/computed/net_income", value: pnl.net_profit },
      { path: "/computed/accounts_receivable", value: bs.accounts_receivable },
      { path: "/computed/operating_cash_flow", value: cf.operating_cash_flow },
      { path: "/computed/ending_cash", value: endingCash },
      { path: "/computed/total_assets", value: bs.total_assets },
      { path: "/computed/total_liabilities", value: bs.total_liabilities },
      { path: "/computed/book_equity", value: bs.book_equity },
      { path: "/computed/bs_balanced", value: bs.balances },
    ];
  } catch {
    return null;
  }
};

/** 60 fps local browser mirror of `visuals/builders/accrual.py`. */
const computeAccrualSurfaceLocal: LocalVisualCalculator = (inputs, dataModel) => {
  try {
    const upfrontEquipment = readNum(inputs, dataModel, "/inputs/upfront_equipment", 15000);
    const rawLag = inputs["/inputs/collection_lag_quarters"] ?? dataModel.get("/inputs/collection_lag_quarters");
    const lag = rawLag === 0 || rawLag === "0" ? 0 : 1;
    const quarterlyDep = upfrontEquipment / 4;
    let priorAr = 0;
    const niList: number[] = [];
    const fcfList: number[] = [];

    for (let i = 0; i < QUARTER_REVENUES.length; i += 1) {
      const rev = QUARTER_REVENUES[i]!;
      const opex = QUARTER_OPEX[i]!;
      const endingAr = lag === 1 && i < 3 ? rev * 0.5 : 0;
      const deltaAr = endingAr - priorAr;
      priorAr = endingAr;
      const capex = i === 0 ? upfrontEquipment : 0;

      const pnl = computeIncomeStatement({
        revenue: rev,
        cogs: 0,
        sga: opex,
        depreciation: quarterlyDep,
        tax_rate: 0,
      });
      const cf = computeCashFlowStatement({
        net_income: pnl.net_income,
        depreciation: quarterlyDep,
        delta_ncwc: deltaAr,
        capex,
      });
      niList.push(pnl.net_income);
      fcfList.push(cf.free_cash_flow);
    }

    const cumNi = roundHalfToEven(niList.reduce((acc, v) => acc + v, 0), 2);
    const cumFcf = roundHalfToEven(fcfList.reduce((acc, v) => acc + v, 0), 2);

    return [
      { path: "/computed/q1_net_income", value: niList[0]! },
      { path: "/computed/q2_net_income", value: niList[1]! },
      { path: "/computed/q3_net_income", value: niList[2]! },
      { path: "/computed/q4_net_income", value: niList[3]! },
      { path: "/computed/q1_fcf", value: fcfList[0]! },
      { path: "/computed/q2_fcf", value: fcfList[1]! },
      { path: "/computed/q3_fcf", value: fcfList[2]! },
      { path: "/computed/q4_fcf", value: fcfList[3]! },
      { path: "/computed/cum_net_income", value: cumNi },
      { path: "/computed/cum_fcf", value: cumFcf },
    ];
  } catch {
    return null;
  }
};

/** Resolve 60 fps local math & optional remote finance fallback for any active v2 surface. */
export function resolveSurfaceMathSync(snapshot: VisualSurfaceSnapshot | null): {
  localCalculator?: LocalVisualCalculator;
  remoteCompute?: RemoteComputeConfig;
} {
  if (!snapshot) return {};
  if (snapshot.surface_id === "surf.clinic_scenario") {
    return { localCalculator: computeClinicSurfaceLocal };
  }
  if (snapshot.surface_id === "surf.accrual_vs_cash") {
    return { localCalculator: computeAccrualSurfaceLocal };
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
