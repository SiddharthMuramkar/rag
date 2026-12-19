import type { DevVisualMacroPreview } from "@/generated/api";
import type { DataModelValue, VisualSurfaceSnapshot } from "@/generated/visuals";

const INPUTS_PREFIX = "/inputs/";

/**
 * Extract a clean `params` object strictly whitelisted to `preview.default_params`
 * so `POST /api/dev/visuals/macros/{name}/preview` updates server-built surfaces cleanly.
 */
export function buildMacroPreviewParams(
  preview: DevVisualMacroPreview,
  updatedSnapshot: VisualSurfaceSnapshot | null,
  changedPath?: string,
): Record<string, unknown> {
  const params: Record<string, unknown> = { ...preview.default_params };
  if (!updatedSnapshot) return params;

  const allowedKeys = new Set(Object.keys(preview.default_params));
  const inputByPath = new Map<string, DataModelValue>();

  for (const entry of updatedSnapshot.data_model) {
    if (!entry.path.startsWith(INPUTS_PREFIX)) continue;
    inputByPath.set(entry.path, entry.value);
    const key = entry.path.slice(INPUTS_PREFIX.length);
    if (allowedKeys.has(key)) {
      params[key] = entry.value;
    }
  }

  // ConceptSorter macros (statement_sorter) store card buckets in `assignments`.
  if (allowedKeys.has("assignments")) {
    if (changedPath === "/inputs/preset") {
      params.assignments = {};
    } else {
      const assignments: Record<string, string> = {};
      for (const comp of preview.snapshot.components) {
        if (comp.component !== "ConceptSorter") continue;
        for (const card of comp.cards) {
          const val = inputByPath.get(card.binding["@path"]);
          if (typeof val === "string" && val.trim().length > 0) {
            assignments[card.card_id] = val;
          }
        }
      }
      params.assignments = assignments;
    }
  }

  // Changing a lab scenario preset resets revenue_shock_pct to null so the server applies the preset shock.
  if (
    changedPath === "/inputs/scenario_preset" &&
    allowedKeys.has("revenue_shock_pct") &&
    preview.default_params.revenue_shock_pct === null
  ) {
    params.revenue_shock_pct = null;
  }

  // Switching companies on accounting_cleanup resets cost_of_debt_pct to the new company's default.
  if (
    changedPath === "/inputs/company" &&
    allowedKeys.has("cost_of_debt_pct") &&
    preview.default_params.cost_of_debt_pct === null
  ) {
    params.cost_of_debt_pct = null;
  }

  return params;
}

/** Parse FastAPI HTTP / 422 structured error payloads from `/api/dev/visuals/macros*`. */
export async function readMacroApiError(
  response: Response,
  fallbackContext: string,
): Promise<string> {
  try {
    const payload = (await response.json()) as {
      detail?:
        | string
        | { message?: unknown; issues?: unknown; error?: unknown }
        | Array<{ msg?: unknown }>;
      message?: unknown;
    };
    if (typeof payload.message === "string" && payload.message.trim()) {
      return payload.message;
    }
    if (typeof payload.detail === "string" && payload.detail.trim()) {
      return payload.detail;
    }
    if (Array.isArray(payload.detail)) {
      const msgs = payload.detail
        .map((item) => (typeof item?.msg === "string" ? item.msg : ""))
        .filter(Boolean);
      if (msgs.length > 0) return msgs.join("; ");
    } else if (payload.detail && typeof payload.detail === "object") {
      const issues = Array.isArray(payload.detail.issues)
        ? payload.detail.issues.filter((i): i is string => typeof i === "string")
        : [];
      if (issues.length > 0) return issues.join("; ");
      if (typeof payload.detail.message === "string" && payload.detail.message.trim()) {
        return payload.detail.message;
      }
    }
  } catch {
    // Fall back to HTTP status string.
  }
  return `${fallbackContext} returned HTTP ${response.status}.`;
}
