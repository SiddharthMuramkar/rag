import type { WidgetMount } from "@/generated/domain";

/**
 * Merges persisted per-widget control states from LessonProgress.widget_states back into a
 * WidgetMount's props without adding unknown keys that would violate strict Zod prop schemas.
 */
export function hydrateMountWithSavedState(
  mount: WidgetMount,
  widgetStates: Record<string, Record<string, unknown>>,
): WidgetMount {
  const saved = widgetStates[mount.widget];
  if (!saved || typeof saved !== "object") {
    return mount;
  }

  const nextProps: Record<string, unknown> = { ...mount.props };
  for (const [key, val] of Object.entries(saved)) {
    if (key === "_last_snapshot") continue;
    if (key in nextProps && val !== undefined) {
      nextProps[key] = val;
    }
  }

  if (mount.widget === "StatementExplorer") {
    const snap = saved._last_snapshot;
    if (snap && typeof snap === "object") {
      const rec = snap as Record<string, unknown>;
      if (typeof rec.company_id === "string" && "initial_company_id" in nextProps) {
        nextProps.initial_company_id = rec.company_id;
      }
      if (typeof rec.statement_id === "string" && "initial_statement_id" in nextProps) {
        nextProps.initial_statement_id = rec.statement_id;
      }
      if (
        (typeof rec.selected_row_key === "string" || rec.selected_row_key === null) &&
        "initial_row_key" in nextProps
      ) {
        nextProps.initial_row_key = rec.selected_row_key;
      }
    }
  }

  return { ...mount, props: nextProps };
}
