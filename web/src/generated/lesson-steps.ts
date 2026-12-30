// AUTO-GENERATED from Python Pydantic models via scripts/generate_ts_types.py.
// Do not edit by hand — run `uv run python scripts/generate_ts_types.py` instead.

// These describe the published lesson files, where every default is already filled in. A field that may be
// null can also be left out of a file, so test those for truth rather than comparing with null.

import type { SourceRef } from "./domain";

export type StepNumber = 1 | 2 | 3;

export type ToneRule = "blue" | "green" | "red" | "amber" | "violet" | "slate" | "auto";

export type Tone = "blue" | "green" | "red" | "amber" | "violet" | "slate";

export type FormulaDisplayFmt = "$" | "$1" | "$2" | "+$" | "+$1" | "$big" | "$m" | "$b" | "%" | "%1" | "+%" | "+%1" | "n" | "n1" | "n2" | "x1" | "x2" | "yr";

export type SceneControl = SliderControl | SwitchControl | PickControl;

export type SceneView = BarsView | BridgeView | TowersView | CurveView | TimelineView | ScatterView | HillView | DotsView | PeopleView | FlowView | SortView | CardsView | TreeView | GaugeView | ReceiptView | MapView;

export type SceneKind = SceneView["kind"];

/** One axis of a chart. */
export interface Axis {
  label: string;
  lo: string;
  hi: string;
  fmt: string;
}

/** One labelled bar. */
export interface Bar {
  label: string;
  value: string;
  tone: ToneRule;
  note: string | null;
}

/** A heading shared by a few neighbouring bars, such as "If it rains". */
export interface BarGroup {
  label: string;
  count: number;
}

/** A reference line drawn across bars or a curve. */
export interface RefLine {
  value: string;
  label: string;
}

/** Side-by-side bars for comparing a few amounts. */
export interface BarsView {
  kind: "bars";
  items: Bar[];
  fmt: string;
  line: RefLine | null;
  groups: BarGroup[];
}

/** One final outcome of a branch. */
export interface Twig {
  label: string;
  chance: string;
  value: string;
  tone: Tone;
}

/** One fork in the road; it either ends in a value or splits again. */
export interface Branch {
  label: string;
  chance: string | null;
  value: string | null;
  tone: Tone;
  twigs: Twig[];
}

/** One step up or down on the way from the first amount to the last. `auto` is green for up and red for down. */
export interface BridgeMove {
  label: string;
  value: string;
  tone: ToneRule;
}

/** A walk from a starting amount to an ending amount: where did the money go? */
export interface BridgeView {
  kind: "bridge";
  start: BridgeMove;
  moves: BridgeMove[];
  end_label: string;
  fmt: string;
}

/** One option in a side-by-side comparison. */
export interface CompareCard {
  title: string;
  big: string | null;
  lines: string[];
  tone: Tone;
  icon: string | null;
  win: string | null;
}

/** Two to four options side by side; the winning one lights up. */
export interface CardsView {
  kind: "cards";
  cards: CompareCard[];
}

/** Many points generated from a formula of i. */
export interface Cloud {
  count: number;
  x: string;
  y: string;
}

/** A highlighted point riding on one of the lines, in that line's colour unless it has its own. */
export interface CurveDot {
  x: string;
  line: number;
  label: string;
  tone: Tone | null;
}

/** One line, written as a formula of x. */
export interface CurveLine {
  label: string;
  y: string;
  tone: Tone;
  dashed: boolean;
  fill: boolean;
}

/** A shaded stretch of an axis, usually with a name. */
export interface Zone {
  lo: string;
  hi: string;
  label: string;
  tone: Tone;
}

/** Smooth lines over a horizontal axis with an optional draggable dot. */
export interface CurveView {
  kind: "curve";
  x: Axis;
  y: Axis;
  lines: CurveLine[];
  dots: CurveDot[];
  zones: Zone[];
  line: RefLine | null;
  drag: string | null;
}

/** Each dot is one possible outcome, stacked where it lands. */
export interface DotsView {
  kind: "dots";
  count: number;
  value: string;
  axis: Axis;
  split: string;
  low_label: string;
  high_label: string;
  low_tone: Tone;
  high_tone: Tone;
}

/** A straight line through a scatter. */
export interface FitLine {
  slope: string;
  base: string;
  label: string | null;
  misses: boolean;
}

/** Money or something else moving between two nodes. */
export interface FlowArrow {
  start: string;
  end: string;
  label: string;
  tone: Tone;
  on: string | null;
}

/** Someone or something money passes through. */
export interface FlowNode {
  id: string;
  label: string;
  icon: string;
  big: string | null;
  tone: Tone;
}

/** Who gives what to whom. */
export interface FlowView {
  kind: "flow";
  nodes: FlowNode[];
  arrows: FlowArrow[];
}

/** Live expression binding a StepFormula card pill to the current Lesson Widget state. */
export interface StepSceneSync {
  expr: string;
  fmt: FormulaDisplayFmt;
  label: string;
}

/** Deterministic Python finance function and optional live-widget sync for one formula. */
export interface FormulaCalcBinding {
  finance_module: string;
  finance_fn: string;
  canonical_expr: string;
  display_fmt: FormulaDisplayFmt;
  step_sync: StepSceneSync | null;
}

/** One named variable explained inside an earned StepFormula card. */
export interface FormulaVariable {
  symbol: string;
  meaning: string;
  unit_hint: string | null;
}

/** A labelled tick on a gauge. */
export interface GaugeMark {
  value: string;
  label: string;
}

/** A needle on a line that runs through named zones. */
export interface GaugeView {
  kind: "gauge";
  value: string;
  label: string;
  lo: string;
  hi: string;
  fmt: string;
  zones: Zone[];
  marks: GaugeMark[];
}

/** One bell curve. */
export interface Hill {
  mean: string;
  sd: string;
  label: string | null;
  tone: Tone;
}

/** Bell curves showing where outcomes bunch up, with an optional shaded stretch. */
export interface HillView {
  kind: "hill";
  axis: Axis;
  hills: Hill[];
  shade: Zone | null;
  marks: RefLine[];
}

/** The stretch of the original lecture where Prof. Damodaran explains this idea. */
export interface StepClip {
  video_id: string;
  start: number;
  end: number;
  title: string;
}

/** Something else from the same lecture, for anyone who wants more. Never needed for the test. */
export interface LessonExtra {
  title: string;
  text: string;
  clip: StepClip | null;
}

/** A slider the learner drags to change one number in the picture, in even steps or through a few chosen stops. */
export interface SliderControl {
  type: "slider";
  id: string;
  label: string;
  min: number;
  max: number;
  step: number;
  start: number;
  fmt: string;
  stops: number[] | null;
}

/** An on/off switch that changes the story in the picture. */
export interface SwitchControl {
  type: "switch";
  id: string;
  label: string;
  start: boolean;
}

/** One choice inside a pick control. */
export interface PickOption {
  value: string;
  label: string;
}

/** A short row of named choices, one of which is always selected. */
export interface PickControl {
  type: "pick";
  id: string;
  label: string;
  options: PickOption[];
  start: string;
}

/** A named number (or word) worked out from the controls and any earlier values. */
export interface SceneValue {
  id: string;
  formula: string;
}

/** One block inside a tower. */
export interface Part {
  label: string;
  value: string;
  tone: Tone;
}

/** A stack of blocks under one heading. */
export interface Tower {
  label: string;
  parts: Part[];
}

/** One to four stacks of blocks drawn to the same scale. */
export interface TowersView {
  kind: "towers";
  towers: Tower[];
  fmt: string;
  show_total: boolean;
  balance: boolean;
}

/** Money arriving or leaving over time; with a rate, faded tops show what waiting costs. */
export interface TimelineView {
  kind: "timeline";
  count: string;
  first: number;
  value: string;
  rate: string | null;
  tone: ToneRule;
  fmt: string;
  unit: string;
  total_label: string | null;
}

/** One plotted point. */
export interface Spot {
  x: string;
  y: string;
  label: string | null;
  tone: Tone;
}

/** Dots on two axes, with an optional straight line through them. */
export interface ScatterView {
  kind: "scatter";
  x: Axis;
  y: Axis;
  spots: Spot[];
  cloud: Cloud | null;
  fit: FitLine | null;
}

/** A coloured share of the crowd. */
export interface PeopleGroup {
  label: string;
  count: string;
  tone: Tone;
}

/** A crowd of 100 (or fewer) with some of them coloured in. */
export interface PeopleView {
  kind: "people";
  total: number;
  groups: PeopleGroup[];
  icon: "person" | "coin" | "shop" | "dot";
}

/** One place a card can go. */
export interface SortBucket {
  id: string;
  label: string;
  hint: string | null;
  tone: Tone;
}

/** One card to place, with the reason it belongs where it does. */
export interface SortCard {
  text: string;
  bucket: string;
  why: string;
}

/** Tap a card, then tap where it belongs; every placement explains itself. */
export interface SortView {
  kind: "sort";
  buckets: SortBucket[];
  cards: SortCard[];
}

/** A decision or chance tree that ends in one weighted-average number. */
export interface TreeView {
  kind: "tree";
  root: string;
  branches: Branch[];
  fmt: string;
}

/** One line on the receipt. */
export interface ReceiptLine {
  label: string;
  value: string;
  role: "plus" | "minus" | "total" | "sub";
  term: string | null;
}

/** An itemised receipt that adds up to one answer. */
export interface ReceiptView {
  kind: "receipt";
  heading: string;
  lines: ReceiptLine[];
  fmt: string;
}

/** One direction on a two-way map. */
export interface MapAxis {
  label: string;
  low: string;
  high: string;
}

/** One thing placed on a two-way map; x and y run from 0 to 1. */
export interface MapPoint {
  label: string;
  x: string;
  y: string;
  tone: Tone;
}

/** A two-by-two map with named corners. */
export interface MapView {
  kind: "map";
  x: MapAxis;
  y: MapAxis;
  corners: string[];
  points: MapPoint[];
}

/** One takeaway sentence; the first rule whose condition holds is shown under the picture. */
export interface SayRule {
  when: string | null;
  text: string;
}

/** One thing to try in the picture, and the condition that tells us it happened. */
export interface SceneTask {
  text: string;
  done: string;
}

/** One complete lesson picture: a title, at most two controls, formulas, a view and a live takeaway. */
export interface Scene {
  title: string;
  controls: SceneControl[];
  values: SceneValue[];
  view: SceneView;
  say: SayRule[];
  task: SceneTask | null;
}

/** One answer a learner can tap, with the reply they see straight away. */
export interface StepChoice {
  text: string;
  reply: string;
  correct: boolean;
}

/** One question about the idea just shown; exactly one answer is right. */
export interface StepQuestion {
  prompt: string;
  choices: StepChoice[];
}

/** One earned formula card attached to a Lesson Step and gathered into the learner's Formula Vault. */
export interface StepFormula {
  id: string;
  symbol: string;
  plain_name: string;
  expression_display: string;
  secondary_display: string | null;
  variables: FormulaVariable[];
  plain_intuition: string;
  when_to_use: string;
  common_trap: string;
  introduced_abbreviations: string[];
  confusable_with: string[];
  concept_id: string;
  calc_binding: FormulaCalcBinding;
  default_ticker: string | null;
  reveal_mode: "inline" | "collapsed_until_answered";
}

/** One idea, one picture and one question. */
export interface LessonStep {
  step: StepNumber;
  title: string;
  concept_ids: string[];
  opening: string[];
  simpler: string;
  scene: Scene;
  question: StepQuestion;
  goal: string;
  notes: string;
  clip: StepClip | null;
  sources: SourceRef[];
  formula: StepFormula | null;
  formula_refs: string[];
}

/** Identifies the audited real-company filing or exhibit behind a short-test scenario. */
export interface RealScenarioRef {
  company_name: string;
  ticker: string | null;
  dataset: "core8_10k" | "damodaran_statements" | "damodaran_slides" | "damodaran_market";
  fiscal_period: string;
}

/** One short-test question about a step's idea, in a situation the lesson did not use. */
export interface TestQuestion {
  prompt: string;
  choices: StepChoice[];
  step: StepNumber;
  his_own: boolean;
  scenario: RealScenarioRef | null;
}

/** The complete authored lesson for one session: three steps, optional extras and a short test. */
export interface StepLesson {
  session_id: string;
  steps: LessonStep[];
  more: LessonExtra[];
  test: TestQuestion[];
}
