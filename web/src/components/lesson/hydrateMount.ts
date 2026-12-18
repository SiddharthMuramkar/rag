import type { WidgetMount } from "@/generated/domain";

const CONTROL_TO_PROP_MAP: Record<string, Record<string, string>> = {
  ClinicInvoice: {
    payment_timing: "initial_paid",
  },
  AccrualVsCash: {
    step_period: "initial_period_index",
  },
  RiskFreePicker: {
    country_select: "initial_country",
  },
  CountryRiskMap: {
    country_select: "initial_country",
    revenue_exposure_pct: "initial_revenue_exposure_pct",
  },
  SensitivityTornado: {
    select_driver: "selected_driver",
  },
  MultiplesComparator: {
    metric_toggle: "initial_metric",
    target_ticker: "initial_target_ticker",
  },
  RatioDrilldown: {
    company_select: "initial_company_id",
    ratio_select: "initial_ratio_key",
    numerator_stress_pct: "initial_stress_pct",
  },
  ConceptMap: {
    select_concept: "selected_concept_id",
    toggle_cross_track_only: "highlight_cross_track_only",
  },
};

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

  if (mount.widget === "ValuationModel" && typeof saved.preset_id === "string" && Array.isArray(nextProps.presets)) {
    const matched = nextProps.presets.find(
      (entry): entry is Record<string, unknown> =>
        Boolean(entry) && typeof entry === "object" && (entry as Record<string, unknown>).preset_id === saved.preset_id,
    );
    if (matched) {
      if ("active_preset_id" in nextProps) {
        nextProps.active_preset_id = matched.preset_id;
      }
      for (const [key, val] of Object.entries(matched)) {
        if (key !== "preset_id" && key in nextProps && val !== undefined) {
          nextProps[key] = val;
        }
      }
    }
  }

  const controlMap = CONTROL_TO_PROP_MAP[mount.widget];
  for (const [key, val] of Object.entries(saved)) {
    if (key === "_last_snapshot" || key === "preset_id") continue;
    const targetKey = controlMap?.[key] ?? key;
    if (targetKey in nextProps && val !== undefined) {
      nextProps[targetKey] = val;
    }
  }

  if (mount.widget === "StatementSorter") {
    const savedPlacements = saved.initial_placements;
    if (savedPlacements && typeof savedPlacements === "object" && !Array.isArray(savedPlacements)) {
      const cleaned: Record<string, string> = {};
      for (const [itemId, bucketId] of Object.entries(savedPlacements as Record<string, unknown>)) {
        if (typeof bucketId === "string") {
          cleaned[itemId] = bucketId;
        }
      }
      nextProps.initial_placements = cleaned;
    } else if (typeof saved.place_item === "string" && saved.place_item.includes(":")) {
      const splitIdx = saved.place_item.indexOf(":");
      const itemId = saved.place_item.slice(0, splitIdx);
      const bucketId = saved.place_item.slice(splitIdx + 1);
      const existing =
        nextProps.initial_placements && typeof nextProps.initial_placements === "object"
          ? { ...(nextProps.initial_placements as Record<string, string>) }
          : {};
      existing[itemId] = bucketId;
      nextProps.initial_placements = existing;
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
