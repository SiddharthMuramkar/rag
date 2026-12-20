import type { FinanceComputeRequest } from "@/generated/api";
import type { DataModelEntry, DataModelValue, VisualScalar } from "@/generated/visuals";
import {
  computeLocalClass1Finance,
  isClass1LocalOperation,
  type Class1LocalOperation,
} from "@/lib/finance/class1Math";
import {
  FORBIDDEN_POINTER_SEGMENTS,
  hasForbiddenPointerSegment,
  isComputedPath,
  parseJsonPointer,
} from "./pointer";
import type { LocalVisualCalculator, RemoteComputeConfig } from "./useVisualMathSync";

export type FinanceOperationName = FinanceComputeRequest["operation"];

function isVisualScalar(value: unknown): value is VisualScalar {
  return (
    value === null ||
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  );
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function deepCloneSafe(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => deepCloneSafe(item));
  }
  if (isPlainObject(value)) {
    return deepCloneSafeRecord(value);
  }
  return value;
}

function deepCloneSafeRecord(
  source: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  const clone: Record<string, unknown> = {};
  for (const key of Object.keys(source)) {
    if (FORBIDDEN_POINTER_SEGMENTS.has(key)) continue;
    clone[key] = deepCloneSafe(source[key]);
  }
  return clone;
}

/**
 * Flatten a deterministic calculation result dict into valid RFC 6901 `/computed/*`
 * `DataModelEntry[]` matching `visuals/calculators.py:flatten_computed_entries` 1-to-1.
 */
export function flattenComputedEntries(
  payload: Readonly<Record<string, unknown>>,
  prefix = "/computed",
): DataModelEntry[] {
  const base = prefix.replace(/\/+$/, "");
  const entries: DataModelEntry[] = [];

  const walk = (path: string, value: unknown): void => {
    if (isVisualScalar(value)) {
      if (isComputedPath(path)) {
        entries.push({ path, value });
      }
      return;
    }
    if (Array.isArray(value)) {
      if (value.every(isVisualScalar)) {
        if (isComputedPath(path)) {
          entries.push({ path, value: [...value] });
        }
      } else {
        value.forEach((item, idx) => {
          walk(`${path}/${idx}`, item);
        });
      }
      return;
    }
    if (value && typeof value === "object") {
      for (const [key, sub] of Object.entries(value as Record<string, unknown>)) {
        if (FORBIDDEN_POINTER_SEGMENTS.has(key)) continue;
        walk(`${path}/${key}`, sub);
      }
    }
  };

  for (const [key, val] of Object.entries(payload)) {
    if (FORBIDDEN_POINTER_SEGMENTS.has(key)) continue;
    walk(`${base}/${key}`, val);
  }
  return entries;
}

/**
 * Convert A2UI `/inputs/*` entries into a clean `params` object for local mirrors
 * and `POST /api/finance/compute`, overlaying learner inputs on top of static `baseParams`.
 */
export function inputsRecordToParams(
  inputs: Readonly<Record<string, DataModelValue>>,
  baseParams?: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  const out: Record<string, unknown> = baseParams ? deepCloneSafeRecord(baseParams) : {};
  for (const [path, value] of Object.entries(inputs)) {
    let tokens: string[];
    try {
      tokens = parseJsonPointer(path);
    } catch {
      continue;
    }
    if (tokens.length < 2 || tokens[0] !== "inputs") continue;
    const segments = tokens.slice(1);
    if (hasForbiddenPointerSegment(segments)) continue;
    const clonedValue = Array.isArray(value) ? [...value] : value;
    if (segments.length === 1) {
      out[segments[0]] = clonedValue;
      continue;
    }
    let cursor: Record<string, unknown> = out;
    for (let i = 0; i < segments.length - 1; i += 1) {
      const seg = segments[i];
      const existing = Object.prototype.hasOwnProperty.call(cursor, seg)
        ? cursor[seg]
        : undefined;
      if (!isPlainObject(existing)) {
        cursor[seg] = {};
      }
      cursor = cursor[seg] as Record<string, unknown>;
    }
    cursor[segments[segments.length - 1]] = clonedValue;
  }
  return out;
}

export interface Class1LocalCalculatorOptions {
  baseParams?: Readonly<Record<string, unknown>>;
  prefix?: string;
  mapParams?: (
    params: Record<string, unknown>,
    inputs: Readonly<Record<string, DataModelValue>>,
    dataModel: ReadonlyMap<string, DataModelValue>,
  ) => Record<string, unknown>;
}

/**
 * Wrap any parity-tested `web/src/lib/finance/class1Math.ts` operation as a synchronous
 * 0 ms `LocalVisualCalculator` emitting `/computed/*` entries.
 */
export function createClass1LocalCalculator(
  operation: Class1LocalOperation,
  options: Class1LocalCalculatorOptions = {},
): LocalVisualCalculator {
  const prefix = options.prefix ?? "/computed";
  return (inputs, dataModel) => {
    const merged = inputsRecordToParams(inputs, options.baseParams);
    const params = options.mapParams ? options.mapParams(merged, inputs, dataModel) : merged;
    try {
      const result = computeLocalClass1Finance(operation, params);
      return flattenComputedEntries(result, prefix);
    } catch {
      return null;
    }
  };
}

export interface FinanceOperationSyncOptions {
  operation: FinanceOperationName;
  baseParams?: Readonly<Record<string, unknown>>;
  unitScale?: string | null;
  endpoint?: string;
  debounceMs?: number;
  prefix?: string;
  /** Skip browser-side mirror and always route through debounced POST /api/finance/compute. */
  forceRemote?: boolean;
  mapParams?: (
    params: Record<string, unknown>,
    inputs: Readonly<Record<string, DataModelValue>>,
  ) => Record<string, unknown>;
}

/**
 * Build ready-to-spread `{ localCalculator, remoteCompute }` props for `<VisualRenderer>`:
 * - Class 1 & Lab operations run synchronously at 60 fps in browser via `class1Math.ts`
 *   (zero network calls on slider drag), with `POST /api/bff/api/finance/compute` fallback.
 * - Classes 2–7 operations route through debounced (~150 ms) `POST /api/bff/api/finance/compute`
 *   matching the strict `FinanceComputeRequest` / `FinanceComputeResponse` wire contract.
 */
export function createFinanceOperationSync(options: FinanceOperationSyncOptions): {
  localCalculator?: LocalVisualCalculator;
  remoteCompute: RemoteComputeConfig;
} {
  const {
    operation,
    baseParams,
    unitScale = null,
    endpoint,
    debounceMs,
    prefix = "/computed",
    forceRemote = false,
    mapParams,
  } = options;

  const localCalculator =
    !forceRemote && isClass1LocalOperation(operation)
      ? createClass1LocalCalculator(operation, {
          baseParams,
          prefix,
          mapParams: mapParams
            ? (params, inputs) => mapParams(params, inputs)
            : undefined,
        })
      : undefined;

  const remoteCompute: RemoteComputeConfig = {
    operation,
    baseParams: baseParams ? deepCloneSafeRecord(baseParams) : undefined,
    unitScale,
    endpoint,
    debounceMs,
    mapParams,
  };

  return { localCalculator, remoteCompute };
}
