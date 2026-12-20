import {
  validateVisualAction,
  validateVisualEnvelope,
  validateVisualSurfaceSnapshot,
  type DataModelEntry,
  type DataModelValue,
  type VisualAction,
  type VisualComponent,
  type VisualMode,
  type VisualSurfaceSnapshot,
} from "@/generated/visuals";
import {
  VISUAL_CATALOG_ID,
  validateSurfaceComponents,
  validateSurfaceSnapshotStructure,
} from "./catalog";
import { isAnnotationPath, isComputedPath, isInputPath, isValidDataModelPath } from "./pointer";

export interface VisualSurfaceState {
  readonly surfaceId: string | null;
  readonly catalogId: string;
  readonly mode: VisualMode;
  readonly title: string;
  readonly rootId: string | null;
  readonly components: ReadonlyMap<string, VisualComponent>;
  readonly dataModel: ReadonlyMap<string, DataModelValue>;
  readonly dirtyInputs: ReadonlySet<string>;
  readonly deleted: boolean;
  readonly errors: readonly string[];
}

export function createInitialSurfaceState(): VisualSurfaceState {
  return {
    surfaceId: null,
    catalogId: VISUAL_CATALOG_ID,
    mode: "lesson",
    title: "",
    rootId: null,
    components: new Map(),
    dataModel: new Map(),
    dirtyInputs: new Set(),
    deleted: false,
    errors: [],
  };
}

/** Validate and apply one A2UI v1.0 wire envelope (`createSurface` | `updateComponents` | `updateDataModel` | `deleteSurface`). */
export function applyVisualEnvelope(
  state: VisualSurfaceState,
  rawEnvelope: unknown,
): VisualSurfaceState {
  const parsed = validateVisualEnvelope(rawEnvelope);
  if (!parsed.ok) {
    return { ...state, errors: parsed.errors };
  }

  const envelope = parsed.data;

  switch (envelope.kind) {
    case "createSurface": {
      const catalogErrors =
        envelope.catalog_id !== VISUAL_CATALOG_ID
          ? [`surface catalog_id "${envelope.catalog_id}" must match "${VISUAL_CATALOG_ID}"`]
          : [];
      return {
        surfaceId: envelope.surface_id,
        catalogId: envelope.catalog_id,
        mode: envelope.mode,
        title: envelope.title,
        rootId: null,
        components: new Map(),
        dataModel: new Map(),
        dirtyInputs: new Set(),
        deleted: false,
        errors: catalogErrors,
      };
    }

    case "deleteSurface":
      if (state.surfaceId !== null && state.surfaceId !== envelope.surface_id) {
        return state;
      }
      return {
        ...createInitialSurfaceState(),
        surfaceId: envelope.surface_id,
        deleted: true,
      };

    case "updateComponents": {
      if (state.surfaceId !== null && state.surfaceId !== envelope.surface_id) {
        return state;
      }
      if (state.catalogId !== VISUAL_CATALOG_ID) {
        return {
          ...state,
          errors:
            state.errors.length > 0
              ? state.errors
              : [`surface catalog_id "${state.catalogId}" must match "${VISUAL_CATALOG_ID}"`],
        };
      }
      const nextComponents = new Map(state.components);
      for (const comp of envelope.components) {
        nextComponents.set(comp.id, comp);
      }

      const componentList = Array.from(nextComponents.values());
      const hasStage = componentList.some((c) => c.component === "VisualStage");
      if (hasStage) {
        const structure = validateSurfaceComponents(componentList, state.mode);
        if (!structure.ok) {
          return { ...state, errors: structure.errors };
        }
        return {
          ...state,
          surfaceId: state.surfaceId ?? envelope.surface_id,
          rootId: structure.root.id,
          components: nextComponents,
          deleted: false,
          errors: [],
        };
      }

      return {
        ...state,
        surfaceId: state.surfaceId ?? envelope.surface_id,
        components: nextComponents,
        deleted: false,
        errors: [],
      };
    }

    case "updateDataModel": {
      if (state.surfaceId !== null && state.surfaceId !== envelope.surface_id) {
        return state;
      }
      const nextData = new Map(state.dataModel);
      for (const entry of envelope.entries) {
        if (!isValidDataModelPath(entry.path)) {
          return {
            ...state,
            errors: [`Invalid or forbidden data_model path "${entry.path}".`],
          };
        }
        if (entry.value === null) {
          nextData.delete(entry.path);
        } else {
          nextData.set(entry.path, entry.value);
        }
      }
      return {
        ...state,
        surfaceId: state.surfaceId ?? envelope.surface_id,
        dataModel: nextData,
        deleted: false,
        errors: state.errors,
      };
    }
  }
}

/** Hydrate a full `VisualSurfaceSnapshot` through Zod 3 + structural + `/computed/*` coverage validation. */
export function snapshotToSurfaceState(
  rawSnapshot: unknown,
  options: { requireBoundPaths?: boolean } = {},
): VisualSurfaceState {
  const parsed = validateVisualSurfaceSnapshot(rawSnapshot);
  if (!parsed.ok) {
    return { ...createInitialSurfaceState(), errors: parsed.errors };
  }

  const snapshot = parsed.data;
  const structure = validateSurfaceSnapshotStructure(snapshot, options);
  if (!structure.ok) {
    return {
      ...createInitialSurfaceState(),
      surfaceId: snapshot.surface_id,
      catalogId: snapshot.catalog_id,
      mode: snapshot.mode,
      title: snapshot.title,
      errors: structure.errors,
    };
  }

  const components = new Map<string, VisualComponent>();
  for (const comp of snapshot.components) {
    components.set(comp.id, comp);
  }

  const dataModel = new Map<string, DataModelValue>();
  for (const entry of snapshot.data_model) {
    dataModel.set(entry.path, entry.value);
  }

  return {
    surfaceId: snapshot.surface_id,
    catalogId: snapshot.catalog_id,
    mode: snapshot.mode,
    title: snapshot.title,
    rootId: structure.root.id,
    components,
    dataModel,
    dirtyInputs: new Set(),
    deleted: false,
    errors: [],
  };
}

/** Serialize live surface state back into a checkpointable `VisualSurfaceSnapshot`. */
export function surfaceStateToSnapshot(state: VisualSurfaceState): VisualSurfaceSnapshot | null {
  if (!state.surfaceId || state.deleted || state.components.size === 0) return null;
  const dataModelEntries: DataModelEntry[] = Array.from(state.dataModel.entries()).map(
    ([path, value]) => ({ path, value }),
  );
  return {
    surface_id: state.surfaceId,
    catalog_id: state.catalogId,
    mode: state.mode,
    title: state.title,
    components: Array.from(state.components.values()),
    data_model: dataModelEntries,
  };
}

/** Update a learner-owned `/inputs/*` path locally; writes outside `/inputs/*` are ignored. */
export function applyLocalInputChange(
  state: VisualSurfaceState,
  path: string,
  value: DataModelValue,
): VisualSurfaceState {
  if (!isInputPath(path)) return state;
  const nextData = new Map(state.dataModel);
  nextData.set(path, value);
  const nextDirty = new Set(state.dirtyInputs);
  nextDirty.add(path);
  return { ...state, dataModel: nextData, dirtyInputs: nextDirty };
}

/** Apply deterministic `/computed/*` and `/annotations/*` entries returned by a local mirror or server RPC. */
export function applyComputedEntries(
  state: VisualSurfaceState,
  entries: readonly DataModelEntry[],
): VisualSurfaceState {
  if (entries.length === 0) return state;
  const nextData = new Map(state.dataModel);
  let changed = false;
  for (const entry of entries) {
    if (!isComputedPath(entry.path) && !isAnnotationPath(entry.path)) continue;
    nextData.set(entry.path, entry.value);
    changed = true;
  }
  return changed ? { ...state, dataModel: nextData } : state;
}

/** Extract all current `/inputs/*` entries as a plain key-value map for local/remote calculators. */
export function extractInputsRecord(
  dataModel: ReadonlyMap<string, DataModelValue>,
): Record<string, DataModelValue> {
  const inputs: Record<string, DataModelValue> = {};
  for (const [path, value] of dataModel.entries()) {
    if (isInputPath(path)) {
      inputs[path] = value;
    }
  }
  return inputs;
}

/** Build and Zod-validate an A2UI v1.0 `action` payload carrying changed `/inputs/*` deltas. */
export function buildVisualAction(
  state: VisualSurfaceState,
  params: {
    componentId: string;
    actionName: string;
    sendDataModel?: boolean;
  },
): { ok: true; action: VisualAction } | { ok: false; errors: string[] } {
  if (!state.surfaceId) {
    return { ok: false, errors: ["Cannot emit visual action before surface is initialized."] };
  }
  if (state.mode === "assessment") {
    return { ok: false, errors: ["Interactive visual actions are disabled in assessment mode."] };
  }
  const changedInputs: DataModelEntry[] = [];
  for (const path of state.dirtyInputs) {
    if (isInputPath(path) && state.dataModel.has(path)) {
      changedInputs.push({ path, value: state.dataModel.get(path)! });
    }
  }
  const raw = {
    kind: "action" as const,
    surface_id: state.surfaceId,
    component_id: params.componentId,
    action_name: params.actionName,
    changed_inputs: changedInputs,
    send_data_model: params.sendDataModel ?? true,
  };
  const validated = validateVisualAction(raw);
  return validated.ok ? { ok: true, action: validated.data } : { ok: false, errors: validated.errors };
}
