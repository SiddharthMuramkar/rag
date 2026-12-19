export { VisualRenderer, type VisualRendererProps } from "./VisualRenderer";
export { VisualErrorCard, type VisualErrorCardProps } from "./VisualErrorCard";
export { PlainAbbrev, PlainText, type PlainAbbrevProps, type PlainTextProps } from "./PlainText";
export {
  VISUAL_CATALOG_ID,
  COGNITIVE_CAPS,
  INITIAL_MACRO_NAMES,
  PRIMITIVE_RULES,
  collectComputedPaths,
  validateSurfaceComponents,
  validateSurfaceSnapshotStructure,
  type InitialMacroName,
  type PrimitiveRule,
  type StructureValidationResult,
} from "./catalog";
export {
  parseJsonPointer,
  encodeJsonPointer,
  isComputedPath,
  isInputPath,
  isAnnotationPath,
  isValidDataModelPath,
  resolvePointer,
  resolveComputed,
  resolveInput,
  resolveAnnotation,
  asFiniteNumber,
  formatVisualValue,
} from "./pointer";
export {
  createInitialSurfaceState,
  applyVisualEnvelope,
  snapshotToSurfaceState,
  surfaceStateToSnapshot,
  applyLocalInputChange,
  applyComputedEntries,
  extractInputsRecord,
  buildVisualAction,
  type VisualSurfaceState,
} from "./reducer";
export {
  useVisualMathSync,
  registerLocalVisualCalculator,
  getLocalVisualCalculator,
  clearLocalVisualCalculators,
  DEFAULT_FINANCE_COMPUTE_ENDPOINT,
  DEFAULT_COMPUTE_DEBOUNCE_MS,
  type LocalVisualCalculator,
  type RemoteComputeConfig,
  type UseVisualMathSyncOptions,
  type UseVisualMathSyncResult,
} from "./useVisualMathSync";
export {
  flattenComputedEntries,
  inputsRecordToParams,
  createClass1LocalCalculator,
  createFinanceOperationSync,
  type FinanceOperationName,
  type Class1LocalCalculatorOptions,
  type FinanceOperationSyncOptions,
} from "./financeSync";
export type { PrimitiveRenderContext } from "./types";
