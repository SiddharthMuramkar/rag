// AUTO-GENERATED from Python Pydantic models via scripts/generate_ts_types.py.
// Do not edit by hand — run `uv run python scripts/generate_ts_types.py` instead.

import { z } from "zod";

export type VisualMode = "lesson" | "lab" | "assessment";

export type SemanticTone = "neutral" | "positive" | "negative" | "warning" | "info";

export type ChartMode = "grouped" | "waterfall" | "diverging" | "timeline" | "line_curve";

export type ControlKind = "slider" | "toggle" | "segmented" | "preset";

export type EquationOperator = "=" | "+" | "-" | "x" | "/";

export type TermSign = "+" | "-";

export type VisualPrimitiveName = "VisualStage" | "MetricStrip" | "EquationBar" | "ComparisonTable" | "ChartSeries" | "ConceptSorter" | "ControlGroup" | "Callout" | "FlowDiagram" | "DecisionPrompt";

export type VisualScalar = string | number | boolean | null;

export type DataModelValue = VisualScalar | VisualScalar[];

export const VISUAL_PRIMITIVE_NAMES: readonly VisualPrimitiveName[] = ["VisualStage", "MetricStrip", "EquationBar", "ComparisonTable", "ChartSeries", "ConceptSorter", "ControlGroup", "Callout", "FlowDiagram", "DecisionPrompt"] as const;

/** An A2UI v1.0 RFC 6901 @path binding addressing /inputs/*, /computed/*, or /annotations/*. */
export interface DataBinding {
  "@path": string;
}

/** A read-only @path binding restricted strictly to server-computed /computed/* financial figures. */
export interface ComputedBinding {
  "@path": string;
}

/** A learner-editable @path binding restricted strictly to /inputs/* control paths. */
export interface InputBinding {
  "@path": string;
}

/** A Tutor-owned @path binding restricted strictly to /annotations/* callouts, highlights, and reveals. */
export interface AnnotationBinding {
  "@path": string;
}

/** One strictly typed RFC 6901 JSON Pointer entry written into a Visual surface data model. */
export interface DataModelEntry {
  path: string;
  value: string | number | boolean | Array<string | number | boolean | null> | null;
}

/** One deterministic headline KPI cell bound strictly to /computed/* data-model paths. */
export interface MetricItem {
  label: string;
  value: ComputedBinding;
  delta: ComputedBinding | null;
  unit: string | null;
  tone: "neutral" | "positive" | "negative" | "warning" | "info";
}

/** One signed right-hand-side term inside an EquationBar bound strictly to /computed/*. */
export interface EquationTerm {
  label: string;
  value: ComputedBinding;
  sign: "+" | "-";
}

/** One deterministic comparison or filing table row with /computed/* cell bindings and optional tagging. */
export interface TableRowSpec {
  row_id: string;
  label: string;
  cells: ComputedBinding[];
  taggable: boolean;
  highlight: AnnotationBinding | null;
}

/** A visual cross-statement link connecting two rows inside a ComparisonTable. */
export interface FlowLinkSpec {
  from_row_id: string;
  to_row_id: string;
  label: string | null;
}

/** One plotted series datum bound strictly to a /computed/* numeric path. */
export interface ChartPointSpec {
  label: string;
  value: ComputedBinding;
  series: string | null;
}

/** One sortable line-item card whose learner-selected bucket binds to /inputs/*. */
export interface SorterCardSpec {
  card_id: string;
  label: string;
  binding: InputBinding;
}

/** One slider, toggle, segmented switch, or preset selector bound strictly to an /inputs/* path. */
export interface VisualControl {
  control_id: string;
  control_kind: "slider" | "toggle" | "segmented" | "preset";
  label: string;
  binding: InputBinding;
  min_value: number | null;
  max_value: number | null;
  step: number | null;
  unit: string | null;
  options: string[];
}

/** One node in a 2 to 5 node FlowDiagram optionally bound to a /computed/* metric. */
export interface FlowNodeSpec {
  node_id: string;
  label: string;
  value: ComputedBinding | null;
}

/** One directed causal link between two FlowDiagram nodes. */
export interface FlowEdgeSpec {
  from_node_id: string;
  to_node_id: string;
  label: string | null;
}

/** Root-only calm focal frame arranging a bounded list of child visual blocks for a Lesson or Lab. */
export interface VisualStage {
  component: "VisualStage";
  id: string;
  title: string;
  subtitle: string | null;
  mode: "lesson" | "lab" | "assessment";
  children: string[];
}

/** A compact horizontal strip of 1 to 4 deterministic KPI tiles inside a VisualStage. */
export interface MetricStrip {
  component: "MetricStrip";
  id: string;
  items: MetricItem[];
}

/** A visual accounting or valuation identity bar displaying deterministic left and right sides. */
export interface EquationBar {
  component: "EquationBar";
  id: string;
  left_label: string;
  left_value: ComputedBinding;
  operator: "=" | "+" | "-" | "x" | "/";
  right_terms: EquationTerm[];
  balanced: ComputedBinding | null;
}

/** A side-by-side comparison or interactive SEC filing table whose numeric cells bind strictly to /computed/*. */
export interface ComparisonTable {
  component: "ComparisonTable";
  id: string;
  title: string | null;
  columns: string[];
  rows: TableRowSpec[];
  flow_links: FlowLinkSpec[];
}

/** A pure SVG chart primitive supporting grouped, waterfall, diverging, timeline, and line-curve modes. */
export interface ChartSeries {
  component: "ChartSeries";
  id: string;
  title: string | null;
  chart_mode: "grouped" | "waterfall" | "diverging" | "timeline" | "line_curve";
  points: ChartPointSpec[];
}

/** An interactive classification board letting a Learner assign line items into named buckets. */
export interface ConceptSorter {
  component: "ConceptSorter";
  id: string;
  prompt: string;
  buckets: string[];
  cards: SorterCardSpec[];
}

/** A bounded cluster of Learner controls updating local /inputs/* state with zero per-tick LLM calls. */
export interface ControlGroup {
  component: "ControlGroup";
  id: string;
  title: string | null;
  controls: VisualControl[];
}

/** A concise semantic callout displaying static copy or a Tutor /annotations/* pointer. */
export interface Callout {
  component: "Callout";
  id: string;
  tone: "neutral" | "positive" | "negative" | "warning" | "info";
  title: string | null;
  body: string | AnnotationBinding;
}

/** A concise 2 to 5 node causal diagram illustrating money, accounting, or cash-flow links. */
export interface FlowDiagram {
  component: "FlowDiagram";
  id: string;
  nodes: FlowNodeSpec[];
  edges: FlowEdgeSpec[];
}

/** A Real-World Lab commitment prompt pairing a verdict, 2 to 3 /computed/* evidence pills, and a falsifier. */
export interface DecisionPrompt {
  component: "DecisionPrompt";
  id: string;
  prompt: string;
  verdict_options: string[];
  verdict_binding: InputBinding;
  evidence_paths: ComputedBinding[];
  falsifier_binding: InputBinding;
  action_name: string;
}

export type VisualComponent = VisualStage | MetricStrip | EquationBar | ComparisonTable | ChartSeries | ConceptSorter | ControlGroup | Callout | FlowDiagram | DecisionPrompt;

/** A2UI v1.0 wire message initializing a named Visual surface with its catalog and layout mode. */
export interface CreateSurface {
  kind: "createSurface";
  surface_id: string;
  catalog_id: string;
  mode: "lesson" | "lab" | "assessment";
  title: string;
}

/** A2UI v1.0 wire message delivering a flat list of typed primitive components for a Visual surface. */
export interface UpdateComponents {
  kind: "updateComponents";
  surface_id: string;
  components: Array<VisualStage | MetricStrip | EquationBar | ComparisonTable | ChartSeries | ConceptSorter | ControlGroup | Callout | FlowDiagram | DecisionPrompt>;
}

/** A2UI v1.0 wire message patching /inputs/*, /computed/*, or /annotations/* data-model entries. */
export interface UpdateDataModel {
  kind: "updateDataModel";
  surface_id: string;
  entries: DataModelEntry[];
}

/** A2UI v1.0 wire message retiring an active Visual surface cleanly. */
export interface DeleteSurface {
  kind: "deleteSurface";
  surface_id: string;
}

/** A2UI v1.0 client-to-server action payload carrying changed /inputs/* deltas and optional full data model. */
export interface VisualAction {
  kind: "action";
  surface_id: string;
  component_id: string;
  action_name: string;
  changed_inputs: DataModelEntry[];
  send_data_model: boolean;
}

/** Serializable complete snapshot of one Visual surface used for checkpoint hydration and visual history. */
export interface VisualSurfaceSnapshot {
  surface_id: string;
  catalog_id: string;
  mode: "lesson" | "lab" | "assessment";
  title: string;
  components: Array<VisualStage | MetricStrip | EquationBar | ComparisonTable | ChartSeries | ConceptSorter | ControlGroup | Callout | FlowDiagram | DecisionPrompt>;
  data_model: DataModelEntry[];
}

export type VisualEnvelope = CreateSurface | UpdateComponents | UpdateDataModel | DeleteSurface;

export const DataBindingSchema = z.object({
  "@path": z.string().regex(new RegExp("^/(?:inputs|computed|annotations)/[A-Za-z0-9_~.-]+(?:/[A-Za-z0-9_~.-]+)*$")),
}).strict();

export const ComputedBindingSchema = z.object({
  "@path": z.string().regex(new RegExp("^/computed/[A-Za-z0-9_~.-]+(?:/[A-Za-z0-9_~.-]+)*$")),
}).strict();

export const InputBindingSchema = z.object({
  "@path": z.string().regex(new RegExp("^/inputs/[A-Za-z0-9_~.-]+(?:/[A-Za-z0-9_~.-]+)*$")),
}).strict();

export const AnnotationBindingSchema = z.object({
  "@path": z.string().regex(new RegExp("^/annotations/[A-Za-z0-9_~.-]+(?:/[A-Za-z0-9_~.-]+)*$")),
}).strict();

export const DataModelEntrySchema = z.object({
  path: z.string().regex(new RegExp("^/(?:inputs|computed|annotations)/[A-Za-z0-9_~.-]+(?:/[A-Za-z0-9_~.-]+)*$")),
  value: z.union([z.string(), z.number().int(), z.number(), z.boolean(), z.array(z.union([z.string(), z.number().int(), z.number(), z.boolean(), z.null()])), z.null()]),
}).strict();

export const MetricItemSchema = z.object({
  label: z.string().min(1),
  value: ComputedBindingSchema,
  delta: ComputedBindingSchema.nullable().default(null),
  unit: z.string().nullable().default(null),
  tone: z.enum(["neutral", "positive", "negative", "warning", "info"]).default("neutral"),
}).strict();

export const EquationTermSchema = z.object({
  label: z.string().min(1),
  value: ComputedBindingSchema,
  sign: z.enum(["+", "-"]).default("+"),
}).strict();

export const TableRowSpecSchema = z.object({
  row_id: z.string().regex(new RegExp("^[a-z0-9][a-z0-9._-]{1,127}$")),
  label: z.string().min(1),
  cells: z.array(ComputedBindingSchema).min(1),
  taggable: z.boolean().default(false),
  highlight: AnnotationBindingSchema.nullable().default(null),
}).strict();

export const FlowLinkSpecSchema = z.object({
  from_row_id: z.string().regex(new RegExp("^[a-z0-9][a-z0-9._-]{1,127}$")),
  to_row_id: z.string().regex(new RegExp("^[a-z0-9][a-z0-9._-]{1,127}$")),
  label: z.string().nullable().default(null),
}).strict();

export const ChartPointSpecSchema = z.object({
  label: z.string().min(1),
  value: ComputedBindingSchema,
  series: z.string().nullable().default(null),
}).strict();

export const SorterCardSpecSchema = z.object({
  card_id: z.string().regex(new RegExp("^[a-z0-9][a-z0-9._-]{1,127}$")),
  label: z.string().min(1),
  binding: InputBindingSchema,
}).strict();

export const VisualControlSchema = z.object({
  control_id: z.string().regex(new RegExp("^[a-z0-9][a-z0-9._-]{1,127}$")),
  control_kind: z.enum(["slider", "toggle", "segmented", "preset"]),
  label: z.string().min(1),
  binding: InputBindingSchema,
  min_value: z.number().nullable().default(null),
  max_value: z.number().nullable().default(null),
  step: z.number().nullable().default(null),
  unit: z.string().nullable().default(null),
  options: z.array(z.string()).default([]),
}).strict();

export const FlowNodeSpecSchema = z.object({
  node_id: z.string().regex(new RegExp("^[a-z0-9][a-z0-9._-]{1,127}$")),
  label: z.string().min(1),
  value: ComputedBindingSchema.nullable().default(null),
}).strict();

export const FlowEdgeSpecSchema = z.object({
  from_node_id: z.string().regex(new RegExp("^[a-z0-9][a-z0-9._-]{1,127}$")),
  to_node_id: z.string().regex(new RegExp("^[a-z0-9][a-z0-9._-]{1,127}$")),
  label: z.string().nullable().default(null),
}).strict();

export const VisualStageSchema = z.object({
  component: z.literal("VisualStage"),
  id: z.string().regex(new RegExp("^[a-z][a-z0-9._-]{1,63}$")),
  title: z.string().min(1),
  subtitle: z.string().nullable().default(null),
  mode: z.enum(["lesson", "lab", "assessment"]).default("lesson"),
  children: z.array(z.string().regex(new RegExp("^[a-z][a-z0-9._-]{1,63}$"))).min(1).max(6),
}).strict();

export const MetricStripSchema = z.object({
  component: z.literal("MetricStrip"),
  id: z.string().regex(new RegExp("^[a-z][a-z0-9._-]{1,63}$")),
  items: z.array(MetricItemSchema).min(1).max(4),
}).strict();

export const EquationBarSchema = z.object({
  component: z.literal("EquationBar"),
  id: z.string().regex(new RegExp("^[a-z][a-z0-9._-]{1,63}$")),
  left_label: z.string().min(1),
  left_value: ComputedBindingSchema,
  operator: z.enum(["=", "+", "-", "x", "/"]).default("="),
  right_terms: z.array(EquationTermSchema).min(1).max(4),
  balanced: ComputedBindingSchema.nullable().default(null),
}).strict();

export const ComparisonTableSchema = z.object({
  component: z.literal("ComparisonTable"),
  id: z.string().regex(new RegExp("^[a-z][a-z0-9._-]{1,63}$")),
  title: z.string().nullable().default(null),
  columns: z.array(z.string()).min(2),
  rows: z.array(TableRowSpecSchema).min(1),
  flow_links: z.array(FlowLinkSpecSchema).default([]),
}).strict();

export const ChartSeriesSchema = z.object({
  component: z.literal("ChartSeries"),
  id: z.string().regex(new RegExp("^[a-z][a-z0-9._-]{1,63}$")),
  title: z.string().nullable().default(null),
  chart_mode: z.enum(["grouped", "waterfall", "diverging", "timeline", "line_curve"]),
  points: z.array(ChartPointSpecSchema).min(1),
}).strict();

export const ConceptSorterSchema = z.object({
  component: z.literal("ConceptSorter"),
  id: z.string().regex(new RegExp("^[a-z][a-z0-9._-]{1,63}$")),
  prompt: z.string().min(1),
  buckets: z.array(z.string()).min(2),
  cards: z.array(SorterCardSpecSchema).min(1),
}).strict();

export const ControlGroupSchema = z.object({
  component: z.literal("ControlGroup"),
  id: z.string().regex(new RegExp("^[a-z][a-z0-9._-]{1,63}$")),
  title: z.string().nullable().default(null),
  controls: z.array(VisualControlSchema).min(1).max(6),
}).strict();

export const CalloutSchema = z.object({
  component: z.literal("Callout"),
  id: z.string().regex(new RegExp("^[a-z][a-z0-9._-]{1,63}$")),
  tone: z.enum(["neutral", "positive", "negative", "warning", "info"]).default("info"),
  title: z.string().nullable().default(null),
  body: z.union([z.string(), AnnotationBindingSchema]),
}).strict();

export const FlowDiagramSchema = z.object({
  component: z.literal("FlowDiagram"),
  id: z.string().regex(new RegExp("^[a-z][a-z0-9._-]{1,63}$")),
  nodes: z.array(FlowNodeSpecSchema).min(2).max(5),
  edges: z.array(FlowEdgeSpecSchema).default([]),
}).strict();

export const DecisionPromptSchema = z.object({
  component: z.literal("DecisionPrompt"),
  id: z.string().regex(new RegExp("^[a-z][a-z0-9._-]{1,63}$")),
  prompt: z.string().min(1),
  verdict_options: z.array(z.string()).min(2),
  verdict_binding: InputBindingSchema,
  evidence_paths: z.array(ComputedBindingSchema).min(2).max(3),
  falsifier_binding: InputBindingSchema,
  action_name: z.string().min(1).default("commit_decision"),
}).strict();

export const CreateSurfaceSchema = z.object({
  kind: z.literal("createSurface"),
  surface_id: z.string().regex(new RegExp("^surf\\.[a-z0-9][a-z0-9._-]{1,95}$")),
  catalog_id: z.string().min(1).default("diversified.v2"),
  mode: z.enum(["lesson", "lab", "assessment"]).default("lesson"),
  title: z.string().min(1),
}).strict();

export const UpdateComponentsSchema = z.object({
  kind: z.literal("updateComponents"),
  surface_id: z.string().regex(new RegExp("^surf\\.[a-z0-9][a-z0-9._-]{1,95}$")),
  components: z.array(z.discriminatedUnion("component", [VisualStageSchema, MetricStripSchema, EquationBarSchema, ComparisonTableSchema, ChartSeriesSchema, ConceptSorterSchema, ControlGroupSchema, CalloutSchema, FlowDiagramSchema, DecisionPromptSchema])).min(1).max(64),
}).strict();

export const UpdateDataModelSchema = z.object({
  kind: z.literal("updateDataModel"),
  surface_id: z.string().regex(new RegExp("^surf\\.[a-z0-9][a-z0-9._-]{1,95}$")),
  entries: z.array(DataModelEntrySchema).min(1).max(256),
}).strict();

export const DeleteSurfaceSchema = z.object({
  kind: z.literal("deleteSurface"),
  surface_id: z.string().regex(new RegExp("^surf\\.[a-z0-9][a-z0-9._-]{1,95}$")),
}).strict();

export const VisualComponentSchema: z.ZodType<VisualComponent, z.ZodTypeDef, unknown> = z.discriminatedUnion("component", [VisualStageSchema, MetricStripSchema, EquationBarSchema, ComparisonTableSchema, ChartSeriesSchema, ConceptSorterSchema, ControlGroupSchema, CalloutSchema, FlowDiagramSchema, DecisionPromptSchema]);

export const VisualEnvelopeSchema: z.ZodType<VisualEnvelope, z.ZodTypeDef, unknown> = z.discriminatedUnion("kind", [CreateSurfaceSchema, UpdateComponentsSchema, UpdateDataModelSchema, DeleteSurfaceSchema]);

export const VisualActionSchema: z.ZodType<VisualAction, z.ZodTypeDef, unknown> = z.object({
  kind: z.literal("action"),
  surface_id: z.string().regex(new RegExp("^surf\\.[a-z0-9][a-z0-9._-]{1,95}$")),
  component_id: z.string().regex(new RegExp("^[a-z][a-z0-9._-]{1,63}$")),
  action_name: z.string().min(1),
  changed_inputs: z.array(DataModelEntrySchema).max(64).default([]),
  send_data_model: z.boolean().default(true),
}).strict();

export const VisualSurfaceSnapshotSchema: z.ZodType<VisualSurfaceSnapshot, z.ZodTypeDef, unknown> = z.object({
  surface_id: z.string().regex(new RegExp("^surf\\.[a-z0-9][a-z0-9._-]{1,95}$")),
  catalog_id: z.string().min(1).default("diversified.v2"),
  mode: z.enum(["lesson", "lab", "assessment"]).default("lesson"),
  title: z.string().min(1),
  components: z.array(z.discriminatedUnion("component", [VisualStageSchema, MetricStripSchema, EquationBarSchema, ComparisonTableSchema, ChartSeriesSchema, ConceptSorterSchema, ControlGroupSchema, CalloutSchema, FlowDiagramSchema, DecisionPromptSchema])).min(1).max(64),
  data_model: z.array(DataModelEntrySchema).max(256).default([]),
}).strict();

export function isVisualPrimitiveName(name: string): name is VisualPrimitiveName {
  return (VISUAL_PRIMITIVE_NAMES as readonly string[]).includes(name);
}

function formatZodErrors(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const path = issue.path.length > 0 ? issue.path.join(".") : "<root>";
    return `${path}: ${issue.message}`;
  });
}

export function validateVisualEnvelope(
  raw: unknown,
): { ok: true; data: VisualEnvelope } | { ok: false; errors: string[] } {
  const result = VisualEnvelopeSchema.safeParse(raw);
  return result.success ? { ok: true, data: result.data } : { ok: false, errors: formatZodErrors(result.error) };
}

export function validateVisualSurfaceSnapshot(
  raw: unknown,
): { ok: true; data: VisualSurfaceSnapshot } | { ok: false; errors: string[] } {
  const result = VisualSurfaceSnapshotSchema.safeParse(raw);
  return result.success ? { ok: true, data: result.data } : { ok: false, errors: formatZodErrors(result.error) };
}

export function validateVisualAction(
  raw: unknown,
): { ok: true; data: VisualAction } | { ok: false; errors: string[] } {
  const result = VisualActionSchema.safeParse(raw);
  return result.success ? { ok: true, data: result.data } : { ok: false, errors: formatZodErrors(result.error) };
}
