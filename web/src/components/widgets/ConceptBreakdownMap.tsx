import { useId, useRef, useState, type KeyboardEvent } from "react";
import { ArrowDown, ArrowRight, Lightbulb, X } from "lucide-react";
import {
  CONCEPT_NODE_ROLES,
  type ConceptBreakdownMapProps,
  type ConceptMapEdge,
  type ConceptMapNode,
  type ConceptNodeRole,
} from "@/lib/a2ui/schemas";
import { triggerHaptic } from "@/lib/ios/haptics";
import {
  useWidgetInteraction,
  WidgetInteractionBar,
  type InteractionReport,
} from "@/components/studio/WidgetInteractionBar";
import { ChartScroller } from "./charts";
import { WIDGET_GUIDES } from "./guides";
import {
  ACCENT_CLASS,
  cn,
  finColor,
  KatexFormula,
  sectionLabelClass,
  WidgetCard,
  WidgetHeading,
  type FinAccent,
  type WidgetActionHandler,
} from "./shared";

type Props = ConceptBreakdownMapProps & { onAction?: WidgetActionHandler };

const GUIDE = WIDGET_GUIDES.ConceptBreakdownMap;

/** The SPEC 8.1 card colors: emerald inputs, amber drivers, indigo outputs, rose pitfalls. */
export const ROLE_ACCENT: Record<ConceptNodeRole, FinAccent> = {
  input: "cash",
  driver: "debt",
  output: "equity",
  pitfall: "risk",
};

export const ROLE_LABEL: Record<ConceptNodeRole, string> = {
  input: "Input",
  driver: "Driver",
  output: "Output",
  pitfall: "Pitfall",
};

/** How the tutor report names a card's role ("a driver"). */
const ROLE_NOUN: Record<ConceptNodeRole, string> = {
  input: "an input",
  driver: "a driver",
  output: "an output",
  pitfall: "a pitfall",
};

// The SPEC's bounds (3 to 5 cards, 2 to 6 arrows): anything past them is dropped.
const MAX_CARDS = 5;
const MAX_LINKS = 6;

/** An arrow between two cards. */
export type ConceptLink = { from: ConceptMapNode; to: ConceptMapNode; relationship: string };

/**
 * The cards and arrows the map draws: the first card of each id (at most five; a blank label falls back to the
 * id, an unknown role to a driver), then each arrow between two different known cards (at most six, the first
 * of each pair). Anything else is dropped rather than drawn wrong.
 */
export function conceptMapModel(
  nodes: readonly ConceptMapNode[],
  edges: readonly ConceptMapEdge[],
): { nodes: ConceptMapNode[]; links: ConceptLink[] } {
  const byId = new Map<string, ConceptMapNode>();
  for (const node of nodes) {
    if (byId.size >= MAX_CARDS) break;
    if (byId.has(node.id)) continue;
    byId.set(node.id, {
      ...node,
      label: node.label.trim() || node.id.trim() || "Untitled card",
      role: CONCEPT_NODE_ROLES.includes(node.role) ? node.role : "driver",
    });
  }
  const pairs = new Set<string>();
  const links: ConceptLink[] = [];
  for (const edge of edges) {
    if (links.length >= MAX_LINKS) break;
    const from = byId.get(edge.from);
    const to = byId.get(edge.to);
    const pair = JSON.stringify([edge.from, edge.to]);
    if (!from || !to || from === to || pairs.has(pair)) continue;
    pairs.add(pair);
    links.push({ from, to, relationship: edge.relationship.trim() });
  }
  return { nodes: [...byId.values()], links };
}

// ---------------------------------------------------------------------------
// Layout (SVG user units of the SPEC's viewBox)
// ---------------------------------------------------------------------------

/** A rectangle in viewBox units. */
export type Box = { x: number; y: number; width: number; height: number };
/** A card and where the map draws it. */
export type CardBox = Box & { node: ConceptMapNode };

const WIDTH = 720;
const HEIGHT = 260;
/** 1:1 viewBox scale on @md:+ so SVG card labels and 12px edge pills stay crisp without downscaling. */
const MAP_MIN_WIDTH = 720;
const PAD_X = 8;
const PAD_Y = 10;
const CARD_WIDTH = 148;
const CARD_HEIGHT = 58;
const ROW_GAP = 14; // the least space between cards stacked in one layer
const MAX_ROW_GAP = 28; // the most, room enough for an arrow to pass between them
const LANE_GAP = 28; // between the flow and the pitfall lane
const LANE_SPACING = 12; // between pitfalls side by side
// Card heights from which a card shows its role tag and a second line of its label.
const TAG_MIN_HEIGHT = 38;
const TWO_LINES_MIN_HEIGHT = 52;

/** The flow's layers, left to right; pitfalls sit in a lane underneath it. */
const FLOW_ROLES: readonly ConceptNodeRole[] = ["input", "driver", "output"];

/** Dynamic viewBox height so stacked node cards always remain >= 56px tall with full 2-line labels. */
export function mapHeight(nodes: readonly ConceptMapNode[]): number {
  const maxStack = Math.max(
    0,
    ...FLOW_ROLES.map((role) => nodes.filter((node) => node.role === role).length),
  );
  const hasPitfalls = nodes.some((node) => node.role === "pitfall");
  const flowNeeded =
    maxStack > 0 ? maxStack * CARD_HEIGHT + Math.max(0, maxStack - 1) * ROW_GAP : 0;
  const laneNeeded = hasPitfalls ? (maxStack > 0 ? LANE_GAP : 0) + CARD_HEIGHT : 0;
  return Math.max(HEIGHT, flowNeeded + laneNeeded + 2 * PAD_Y);
}

/** The centers of `count` items `width` wide: one in the middle, two at the quarters, more edge to edge. */
function spreadCenters(count: number, width: number): number[] {
  if (count <= 0) return [];
  if (count === 1) return [WIDTH / 2];
  if (count === 2) return [WIDTH / 4, (3 * WIDTH) / 4];
  const first = PAD_X + width / 2;
  const step = (WIDTH - 2 * PAD_X - width) / (count - 1);
  return Array.from({ length: count }, (_, index) => first + step * index);
}

/**
 * The layered layout: inputs, drivers and outputs in columns from left to right (each column centered
 * vertically, cards in the order given, spaced so an arrow can pass between them), pitfalls side by side in a
 * lane along the bottom. Expands canvas height dynamically so stacked cards never shrink below 56px.
 */
export function layoutConceptMap(
  nodes: readonly ConceptMapNode[],
  height = mapHeight(nodes),
): CardBox[] {
  const columns = FLOW_ROLES.map((role) => nodes.filter((node) => node.role === role)).filter(
    (column) => column.length > 0,
  );
  const pitfalls = nodes.filter((node) => node.role === "pitfall");
  const laneY = columns.length > 0 ? height - PAD_Y - CARD_HEIGHT : (height - CARD_HEIGHT) / 2;
  const flowHeight = (pitfalls.length > 0 ? laneY - LANE_GAP : height - PAD_Y) - PAD_Y;
  const cards: CardBox[] = [];
  const columnX = spreadCenters(columns.length, CARD_WIDTH);
  columns.forEach((column, index) => {
    const count = column.length;
    const cardH = Math.min(CARD_HEIGHT, (flowHeight - (count - 1) * ROW_GAP) / count);
    const gap = count > 1 ? Math.min(MAX_ROW_GAP, (flowHeight - count * cardH) / (count - 1)) : 0;
    const top = PAD_Y + (flowHeight - count * cardH - (count - 1) * gap) / 2;
    column.forEach((node, row) => {
      cards.push({ node, x: columnX[index] - CARD_WIDTH / 2, y: top + row * (cardH + gap), width: CARD_WIDTH, height: cardH });
    });
  });
  const laneWidth = Math.min(
    CARD_WIDTH,
    (WIDTH - 2 * PAD_X - Math.max(0, pitfalls.length - 1) * LANE_SPACING) / Math.max(1, pitfalls.length),
  );
  const laneX = spreadCenters(pitfalls.length, laneWidth);
  pitfalls.forEach((node, index) => {
    cards.push({ node, x: laneX[index] - laneWidth / 2, y: laneY, width: laneWidth, height: CARD_HEIGHT });
  });
  return cards;
}

// ---------------------------------------------------------------------------
// Arrows
// ---------------------------------------------------------------------------

type Point = readonly [number, number];
type Side = "left" | "right" | "top" | "bottom";

/** An arrow's drawing: its line, its arrowhead and points along its line from its start to its tip. */
export type EdgeRoute = { path: string; head: string; samples: Point[] };

/**
 * How an arrow runs: a "curve" is an S-curve between facing sides, an "elbow" leaves one card's top or bottom and
 * turns into the other card's side (or the reverse), and a "bracket" leaves and enters the same side of both cards
 * along a corridor outside them (`corridor` is its x, or its y for a top or bottom bracket).
 */
type Plan = {
  from: CardBox;
  to: CardBox;
  fromSide: Side;
  toSide: Side;
  shape: "curve" | "elbow" | "bracket";
  corridor: number;
};

/** A drawn plan: its route, whether it is too cramped to read, and the points its line runs through. */
type Drawn = { route: EdgeRoute; cramped: boolean; waypoints: Point[] };

const CLEARANCE = 8; // the space an arrow keeps from a card it passes
const SIDE_GAP = 40; // cards closer than this side by side link through their top and bottom instead
const ARROW_LENGTH = 8;
const ARROW_HALF_WIDTH = 4.5;
const MIN_RUN = 16; // an S-bend that moves less than this along its way is too cramped to read
const BRACKET_GAP = 24; // how far a bracket stands off the cards it joins
const LAST_LEG = 22; // the shortest last leg of an elbow or a bracket: room for its corner and its head
const CORNER = 8; // the radius of elbow and bracket corners
const SHARED_SIDE_COST = 40; // how much longer an elbow or a bracket may run to keep off a side other arrows use
const CORRIDOR_STEP = 10; // how far a bracket moves out to run beside another one rather than along it
const SAMPLE_STEP = 4; // the spacing of the points sampled along straight legs

const OUTWARD: Record<Side, Point> = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };
const OPPOSITE: Record<Side, Side> = { left: "right", right: "left", top: "bottom", bottom: "top" };

const round = (value: number) => Math.round(value * 100) / 100;
const at = (point: Point) => point.map(round).join(",");
const center = (box: Box): Point => [box.x + box.width / 2, box.y + box.height / 2];
const distance = (p: Point, q: Point) => Math.hypot(q[0] - p[0], q[1] - p[1]);
/** Whether a side runs along x (a card's top and bottom do). */
const runsAlongX = (side: Side) => side === "top" || side === "bottom";

function unit(p: Point, q: Point): Point {
  const length = distance(p, q) || 1;
  return [(q[0] - p[0]) / length, (q[1] - p[1]) / length];
}

/** The point at `position` along a card's side (an x on its top or bottom, a y on its left or right). */
function sidePoint(box: Box, side: Side, position: number): Point {
  if (side === "left") return [box.x, position];
  if (side === "right") return [box.x + box.width, position];
  return [position, side === "top" ? box.y : box.y + box.height];
}

const middleOf = (box: Box, side: Side) => sidePoint(box, side, center(box)[runsAlongX(side) ? 0 : 1]);

/** The sides of `a` and `b` that face each other: left and right for cards side by side, else top and bottom. */
function facingSides(a: Box, b: Box): [Side, Side] {
  const sideGap = Math.max(b.x - (a.x + a.width), a.x - (b.x + b.width));
  const stackGap = Math.max(b.y - (a.y + a.height), a.y - (b.y + b.height));
  if (sideGap >= SIDE_GAP || sideGap >= stackGap) {
    return center(b)[0] >= center(a)[0] ? ["right", "left"] : ["left", "right"];
  }
  return center(b)[1] >= center(a)[1] ? ["bottom", "top"] : ["top", "bottom"];
}

/**
 * Every arrow's drawing. An arrow runs between the sides of its cards that face each other as an S-curve, which
 * detours through the free gap nearest its line wherever a card stands in its way. Where an S-bend would have no
 * room (into a card stacked right above another, say), the arrow takes the shortest elbow or bracket that keeps
 * clear of every card instead, preferring sides no other arrow uses. Arrows that share a side spread out along
 * it, ordered like the places their lines head for, so they neither meet nor cross there.
 */
function canvasHeightOf(boxes: readonly Box[]): number {
  return Math.max(HEIGHT, ...boxes.map((box) => Math.ceil(box.y + box.height + PAD_Y)));
}

export function routeConceptMap(
  cards: readonly CardBox[],
  links: readonly ConceptLink[],
  canvasHeight = canvasHeightOf(cards),
): { link: ConceptLink; route: EdgeRoute }[] {
  const entries = links.flatMap((link) => {
    const from = cards.find((card) => card.node.id === link.from.id);
    const to = cards.find((card) => card.node.id === link.to.id);
    if (!from || !to) return [];
    const [fromSide, toSide] = facingSides(from, to);
    const plan: Plan = { from, to, fromSide, toSide, shape: "curve", corridor: 0 };
    return [{ link, plan }];
  });
  const othersOf = (plan: Plan) => cards.filter((card) => card !== plan.from && card !== plan.to);
  const drawAtMiddles = (plan: Plan) =>
    drawPlan(plan, middleOf(plan.from, plan.fromSide), middleOf(plan.to, plan.toSide), othersOf(plan), canvasHeight);
  /** How many other arrows end on a card's side. */
  const usage = (card: CardBox, side: Side, skip: number) =>
    entries.reduce(
      (count, { plan }, index) =>
        index === skip
          ? count
          : count + Number(plan.from === card && plan.fromSide === side) + Number(plan.to === card && plan.toSide === side),
      0,
    );

  const brackets: Plan[] = [];
  entries.forEach((entry, index) => {
    const direct = drawAtMiddles(entry.plan);
    if (!direct.cramped && !blocked(direct.route.samples, entry.plan, othersOf(entry.plan), canvasHeight)) return;
    let best: { plan: Plan; cost: number } | null = null;
    for (const candidate of alternatives(entry.plan)) {
      const plan = candidate.shape === "bracket" ? besideBrackets(candidate, brackets) : candidate;
      const drawn = drawAtMiddles(plan);
      if (drawn.cramped || blocked(drawn.route.samples, plan, othersOf(plan), canvasHeight)) continue;
      const shared = usage(plan.from, plan.fromSide, index) + usage(plan.to, plan.toSide, index);
      const cost = lineLength(drawn.route.samples) + SHARED_SIDE_COST * shared;
      if (!best || cost < best.cost) best = { plan, cost };
    }
    if (!best) return;
    entry.plan = best.plan;
    if (best.plan.shape === "bracket") brackets.push(best.plan);
  });

  // Spread the ends that share a side along it, ordered like the places their lines head for: the first gap an
  // S-curve detours through, else the card at the other end.
  const ports = entries.map(({ plan }) => ({
    from: middleOf(plan.from, plan.fromSide),
    to: middleOf(plan.to, plan.toSide),
  }));
  const sides = new Map<string, { index: number; end: "from" | "to"; order: number }[]>();
  entries.forEach(({ plan }, index) => {
    const { waypoints } = drawAtMiddles(plan);
    for (const end of ["from", "to"] as const) {
      const side = end === "from" ? plan.fromSide : plan.toSide;
      const next = end === "from" ? waypoints[1] : waypoints[waypoints.length - 2];
      const far = plan.shape === "curve" ? next : center(end === "from" ? plan.to : plan.from);
      const key = JSON.stringify([plan[end].node.id, side]);
      sides.set(key, [...(sides.get(key) ?? []), { index, end, order: far[runsAlongX(side) ? 0 : 1] }]);
    }
  });
  for (const ends of sides.values()) {
    ends.sort((p, q) => p.order - q.order || p.index - q.index);
    ends.forEach(({ index, end }, rank) => {
      const { plan } = entries[index];
      const card = plan[end];
      const side = end === "from" ? plan.fromSide : plan.toSide;
      const [low, length] = runsAlongX(side) ? [card.x, card.width] : [card.y, card.height];
      ports[index][end] = sidePoint(card, side, low + (length * (rank + 1)) / (ends.length + 1));
    });
  }

  return entries.map(({ link, plan }, index) => {
    const spread = drawPlan(plan, ports[index].from, ports[index].to, othersOf(plan), canvasHeight);
    // An elbow or a bracket with no room between its spread-out ends keeps the middles it was planned on.
    const route = plan.shape !== "curve" && spread.cramped ? drawAtMiddles(plan).route : spread.route;
    return { link, route };
  });
}

/** The stretch of its corridor a bracket runs along: on the line `at`, from `low` to `high`. */
function corridorSpan(plan: Plan): { acrossX: boolean; at: number; low: number; high: number } {
  const acrossX = runsAlongX(plan.fromSide);
  const [p, q] = [center(plan.from)[acrossX ? 0 : 1], center(plan.to)[acrossX ? 0 : 1]];
  return { acrossX, at: plan.corridor, low: Math.min(p, q), high: Math.max(p, q) };
}

/** A bracket moved out from the cards, a step at a time, until it no longer runs along another one. */
function besideBrackets(plan: Plan, brackets: readonly Plan[]): Plan {
  const outward = plan.fromSide === "left" || plan.fromSide === "top" ? -1 : 1;
  const mine = corridorSpan(plan);
  let corridor = plan.corridor;
  const runsAlong = (other: Plan) => {
    const theirs = corridorSpan(other);
    return (
      theirs.acrossX === mine.acrossX &&
      Math.abs(theirs.at - corridor) < CORRIDOR_STEP &&
      theirs.low < mine.high &&
      mine.low < theirs.high
    );
  };
  for (let step = 0; step <= brackets.length && brackets.some(runsAlong); step++) corridor += outward * CORRIDOR_STEP;
  return { ...plan, corridor };
}

/** The elbows and brackets an arrow could take instead of its S-curve. */
function alternatives(plan: Plan): Plan[] {
  const { from: a, to: b } = plan;
  const vertical: Side = center(b)[1] < center(a)[1] ? "top" : "bottom";
  const horizontal: Side = center(b)[0] < center(a)[0] ? "left" : "right";
  return [
    { ...plan, shape: "elbow", fromSide: vertical, toSide: OPPOSITE[horizontal] },
    { ...plan, shape: "elbow", fromSide: horizontal, toSide: OPPOSITE[vertical] },
    { ...plan, shape: "bracket", fromSide: "left", toSide: "left", corridor: Math.min(a.x, b.x) - BRACKET_GAP },
    {
      ...plan,
      shape: "bracket",
      fromSide: "right",
      toSide: "right",
      corridor: Math.max(a.x + a.width, b.x + b.width) + BRACKET_GAP,
    },
    { ...plan, shape: "bracket", fromSide: "top", toSide: "top", corridor: Math.min(a.y, b.y) - BRACKET_GAP },
    {
      ...plan,
      shape: "bracket",
      fromSide: "bottom",
      toSide: "bottom",
      corridor: Math.max(a.y + a.height, b.y + b.height) + BRACKET_GAP,
    },
  ];
}

/**
 * A plan drawn from `start` to `tip`, two points on its cards' sides, with the points its line runs through;
 * `cramped` when it has no room there.
 */
function drawPlan(
  plan: Plan,
  start: Point,
  tip: Point,
  others: readonly Box[],
  canvasHeight: number,
): Drawn {
  const { shape, fromSide, toSide, corridor } = plan;
  if (shape === "curve") return curveRoute(start, tip, fromSide, others, canvasHeight);
  let corners: Point[];
  if (shape === "elbow") corners = [start, runsAlongX(fromSide) ? [start[0], tip[1]] : [tip[0], start[1]], tip];
  else if (runsAlongX(fromSide)) corners = [start, [start[0], corridor], [tip[0], corridor], tip];
  else corners = [start, [corridor, start[1]], [corridor, tip[1]], tip];
  // The first leg must leave through its side and the last enter through its side, each long enough to turn.
  const first = unit(corners[0], corners[1]);
  const last = unit(corners[corners.length - 2], tip);
  const fits =
    first[0] === OUTWARD[fromSide][0] &&
    first[1] === OUTWARD[fromSide][1] &&
    distance(corners[0], corners[1]) >= CORNER + 2 &&
    last[0] === -OUTWARD[toSide][0] &&
    last[1] === -OUTWARD[toSide][1] &&
    distance(corners[corners.length - 2], tip) >= LAST_LEG;
  return { route: orthogonalRoute(corners), cramped: !fits, waypoints: corners };
}

/**
 * An S-curve from `start` to `tip` that leaves and enters along x (along y from a top or bottom side: the same
 * routing on transposed coordinates). Wherever a card stands in its way it detours through the free gap nearest
 * its line; it is `cramped` when a bend has too little room to read.
 */
function curveRoute(
  start: Point,
  tip: Point,
  fromSide: Side,
  others: readonly Box[],
  canvasHeight: number,
): Drawn {
  const transposed = runsAlongX(fromSide);
  const flip = (point: Point): Point => (transposed ? [point[1], point[0]] : point);
  const boxes = transposed ? others.map(transpose) : others;
  const span = transposed ? WIDTH : canvasHeight;
  const direction = OUTWARD[fromSide][transposed ? 1 : 0];
  const from = flip(start);
  const end: Point = [flip(tip)[0] - direction * ARROW_LENGTH, flip(tip)[1]];
  // Waypoints stay in travel order between the start and the arrowhead.
  const along = (x: number, previous: number) =>
    direction > 0 ? Math.min(Math.max(x, previous), end[0]) : Math.max(Math.min(x, previous), end[0]);

  const direct = curvePoints(from, end);
  const points: Point[] = [from];
  for (const [low, high] of spansBetween(boxes, from[0], end[0], direction)) {
    const inSpan = boxes.filter((box) => box.x < high && box.x + box.width > low);
    const hit = direct.some(
      ([x, y]) => x >= low && x <= high && inSpan.some((box) => contains(box, x, y, CLEARANCE / 2)),
    );
    if (!hit) continue;
    const share = end[0] === from[0] ? 0.5 : ((low + high) / 2 - from[0]) / (end[0] - from[0]);
    const y = freeLine(inSpan, from[1] + (end[1] - from[1]) * share, span);
    const enter = along(direction > 0 ? low - CLEARANCE : high + CLEARANCE, points[points.length - 1][0]);
    const leave = along(direction > 0 ? high + CLEARANCE : low - CLEARANCE, enter);
    points.push([enter, y], [leave, y]);
  }
  points.push(end);

  let path = `M${at(flip(from))}`;
  const samples: Point[] = [flip(from)];
  let cramped = false;
  for (let index = 1; index < points.length; index++) {
    const [x0, y0] = points[index - 1];
    const [x1, y1] = points[index];
    const middle = (x0 + x1) / 2;
    path += `C${at(flip([middle, y0]))} ${at(flip([middle, y1]))} ${at(flip([x1, y1]))}`;
    samples.push(...curvePoints(points[index - 1], points[index]).slice(1).map(flip));
    const run = Math.abs(x1 - x0);
    const rise = Math.abs(y1 - y0);
    if (rise > 2 && run < Math.min(MIN_RUN, rise)) cramped = true;
  }
  return { route: { path, head: arrowHead(tip, flip([direction, 0])), samples }, cramped, waypoints: points.map(flip) };
}

/** A line through `corners` with its turns rounded off, ending in an arrowhead at the last corner. */
function orthogonalRoute(corners: readonly Point[]): EdgeRoute {
  const tip = corners[corners.length - 1];
  const toward = unit(corners[corners.length - 2], tip);
  const points: Point[] = [
    ...corners.slice(0, -1),
    [tip[0] - toward[0] * ARROW_LENGTH, tip[1] - toward[1] * ARROW_LENGTH],
  ];
  let path = `M${at(points[0])}`;
  const samples: Point[] = [points[0]];
  let cursor = points[0];
  for (let index = 1; index < points.length - 1; index++) {
    const [before, corner, after] = [points[index - 1], points[index], points[index + 1]];
    const radius = Math.min(CORNER, distance(before, corner) / 2, distance(corner, after) / 2);
    const into = unit(before, corner);
    const out = unit(corner, after);
    const enter: Point = [corner[0] - into[0] * radius, corner[1] - into[1] * radius];
    const leave: Point = [corner[0] + out[0] * radius, corner[1] + out[1] * radius];
    path += `L${at(enter)}Q${at(corner)} ${at(leave)}`;
    samples.push(...straight(cursor, enter), ...bend(enter, corner, leave));
    cursor = leave;
  }
  const end = points[points.length - 1];
  path += `L${at(end)}`;
  samples.push(...straight(cursor, end));
  return { path, head: arrowHead(tip, toward), samples };
}

/** The arrowhead touching `tip`, pointing along the unit vector `toward`. */
function arrowHead(tip: Point, toward: Point): string {
  const base: Point = [tip[0] - toward[0] * ARROW_LENGTH, tip[1] - toward[1] * ARROW_LENGTH];
  const side: Point = [-toward[1] * ARROW_HALF_WIDTH, toward[0] * ARROW_HALF_WIDTH];
  const corners: Point[] = [tip, [base[0] + side[0], base[1] + side[1]], [base[0] - side[0], base[1] - side[1]]];
  return corners.map(at).join(" ");
}

/** Whether a line passes too close to a card it does not join, cuts through one it joins, or leaves the map. */
function blocked(samples: readonly Point[], plan: Plan, others: readonly Box[], canvasHeight: number): boolean {
  return samples.some(
    ([x, y]) =>
      x < 1 ||
      y < 1 ||
      x > WIDTH - 1 ||
      y > canvasHeight - 1 ||
      others.some((box) => contains(box, x, y, CLEARANCE / 2)) ||
      contains(plan.from, x, y, -1) ||
      contains(plan.to, x, y, -1),
  );
}

const lineLength = (samples: readonly Point[]) =>
  samples.slice(1).reduce((total, point, index) => total + distance(samples[index], point), 0);

function transpose(box: Box): Box {
  return { x: box.y, y: box.x, width: box.height, height: box.width };
}

/** Points along the S-curve from p to q (both included) that leaves and enters along x. */
function curvePoints(p: Point, q: Point, steps = 24): Point[] {
  const middle = (p[0] + q[0]) / 2;
  return Array.from({ length: steps + 1 }, (_, index): Point => {
    const t = index / steps;
    const u = 1 - t;
    return [
      u * u * u * p[0] + 3 * u * t * middle + t * t * t * q[0],
      p[1] * (u * u * u + 3 * u * u * t) + q[1] * (3 * u * t * t + t * t * t),
    ];
  });
}

/** Points every few units along the straight leg from p (left out) to q. */
function straight(p: Point, q: Point): Point[] {
  const steps = Math.max(1, Math.ceil(distance(p, q) / SAMPLE_STEP));
  return Array.from({ length: steps }, (_, index): Point => {
    const t = (index + 1) / steps;
    return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  });
}

/** Points along the rounded turn from p (left out) round `corner` to q. */
function bend(p: Point, corner: Point, q: Point, steps = 4): Point[] {
  return Array.from({ length: steps }, (_, index): Point => {
    const t = (index + 1) / steps;
    const u = 1 - t;
    return [
      u * u * p[0] + 2 * u * t * corner[0] + t * t * q[0],
      u * u * p[1] + 2 * u * t * corner[1] + t * t * q[1],
    ];
  });
}

function contains(box: Box, x: number, y: number, margin: number): boolean {
  return (
    x > box.x - margin &&
    x < box.x + box.width + margin &&
    y > box.y - margin &&
    y < box.y + box.height + margin
  );
}

/** The x-spans the boxes take between two x positions, overlapping or close ones merged, in travel order. */
function spansBetween(boxes: readonly Box[], from: number, to: number, direction: number): [number, number][] {
  const low = Math.min(from, to);
  const high = Math.max(from, to);
  const spans = boxes
    .filter((box) => box.x < high && box.x + box.width > low)
    .map((box): [number, number] => [Math.max(box.x, low), Math.min(box.x + box.width, high)])
    .sort((p, q) => p[0] - q[0]);
  const merged: [number, number][] = [];
  for (const [first, last] of spans) {
    const previous = merged[merged.length - 1];
    if (previous && first <= previous[1] + 2 * CLEARANCE) previous[1] = Math.max(previous[1], last);
    else merged.push([first, last]);
  }
  return direction > 0 ? merged : merged.reverse();
}

/** The y nearest `ideal` that keeps CLEARANCE from every box, inside the map (`ideal` itself when none does). */
function freeLine(boxes: readonly Box[], ideal: number, span: number): number {
  const blockedSpans = boxes
    .map((box): [number, number] => [box.y - CLEARANCE, box.y + box.height + CLEARANCE])
    .sort((p, q) => p[0] - q[0]);
  let best = ideal;
  let bestDistance = Number.POSITIVE_INFINITY;
  const consider = (low: number, high: number) => {
    if (high < low) return;
    const y = Math.min(Math.max(ideal, low), high);
    if (Math.abs(y - ideal) < bestDistance) {
      best = y;
      bestDistance = Math.abs(y - ideal);
    }
  };
  let cursor = 2;
  for (const [top, bottom] of blockedSpans) {
    consider(cursor, top);
    cursor = Math.max(cursor, bottom);
  }
  consider(cursor, span - 2);
  return best;
}

// ---------------------------------------------------------------------------
// Relationship labels
// ---------------------------------------------------------------------------

const LABEL_MAX_CHARS = 20;
const LABEL_CHAR_WIDTH = 7.4;
const LABEL_HEIGHT = 20;
const LABEL_GAP = 3; // the least space between a pill and a card or another pill

/** The text a relationship pill shows: longer text is cut short with an ellipsis (the detail strip has it whole). */
function pillText(text: string): string {
  return text.length > LABEL_MAX_CHARS ? `${text.slice(0, LABEL_MAX_CHARS - 1).trimEnd()}…` : text;
}

const pillWidth = (shown: string) => shown.length * LABEL_CHAR_WIDTH + 16;

function overlaps(a: Box, b: Box, gap: number): boolean {
  return (
    a.x < b.x + b.width + gap && b.x < a.x + a.width + gap && a.y < b.y + b.height + gap && b.y < a.y + a.height + gap
  );
}

/**
 * Where each relationship pill goes: over a point of its arrow's line, as near the line's middle as it fits
 * without covering a card or an earlier pill (at the line's middle, inside the map, when it fits nowhere).
 */
export function placeLabels(
  lines: readonly { samples: readonly Point[]; width: number }[],
  cards: readonly Box[],
  canvasHeight = canvasHeightOf(cards),
): Box[] {
  const placed: Box[] = [];
  for (const { samples, width } of lines) {
    const fit = (x: number, y: number): Box => ({
      x: Math.min(Math.max(x, 2), WIDTH - 2 - width),
      y: Math.min(Math.max(y, 2), canvasHeight - 2 - LABEL_HEIGHT),
      width,
      height: LABEL_HEIGHT,
    });
    // The pill may slide along x or y off center, as long as its line still runs through it.
    const shifts = [0, -4, 4]
      .flatMap((dy) => [0, -1, 1, -2, 2].map((step): Point => [step * (width / 4 - 3), dy]))
      .sort((p, q) => Math.abs(p[0]) + 2 * Math.abs(p[1]) - (Math.abs(q[0]) + 2 * Math.abs(q[1])));
    const reach = [0];
    samples.slice(1).forEach((point, index) => reach.push(reach[index] + distance(samples[index], point)));
    const middle = reach[reach.length - 1] / 2;
    const nearMiddleFirst = samples
      .map((point, index) => ({ point, off: Math.abs(reach[index] - middle) }))
      .sort((p, q) => p.off - q.off)
      .map(({ point }) => point);
    let chosen: Box | null = null;
    for (const [px, py] of nearMiddleFirst) {
      for (const [dx, dy] of shifts) {
        const box = fit(px - width / 2 + dx, py - LABEL_HEIGHT / 2 + dy);
        const onLine = px >= box.x + 6 && px <= box.x + width - 6 && py >= box.y + 3 && py <= box.y + LABEL_HEIGHT - 3;
        if (onLine && ![...cards, ...placed].some((other) => overlaps(box, other, LABEL_GAP))) {
          chosen = box;
          break;
        }
      }
      if (chosen) break;
    }
    const [mx, my] = nearMiddleFirst[0] ?? [WIDTH / 2, canvasHeight / 2];
    placed.push(chosen ?? fit(mx - width / 2, my - LABEL_HEIGHT / 2));
  }
  return placed;
}

// ---------------------------------------------------------------------------
// Words: the SVG's accessible name and the tutor report
// ---------------------------------------------------------------------------

const withRelationship = (label: string, relationship: string) =>
  relationship ? `${label} (${relationship})` : label;

/** The map in words, for the SVG's accessible name: every card with its role, then every arrow. */
export function mapDescription(
  concept: string,
  nodes: readonly ConceptMapNode[],
  links: readonly ConceptLink[],
): string {
  const subject = concept ? `Concept map of ${concept}` : "Concept map";
  if (nodes.length === 0) return `${subject}: no cards.`;
  const cards = nodes.map((node) => `${node.label} (${ROLE_LABEL[node.role].toLowerCase()})`).join(", ");
  const arrows = links
    .map((link) => `${link.from.label} leads to ${withRelationship(link.to.label, link.relationship)}`)
    .join("; ");
  return `${subject}, ${nodes.length} card${nodes.length === 1 ? "" : "s"}: ${cards}.${arrows ? ` Arrows: ${arrows}.` : ""}`;
}

/** One sentence for the tutor: the selected card, its role and what its arrows connect it to. */
export function selectionSummary(
  node: ConceptMapNode,
  outgoing: readonly ConceptLink[],
  incoming: readonly ConceptLink[],
  concept: string,
): string {
  const where = concept ? ` in the ${concept} map` : "";
  const ties = [
    outgoing.length
      ? `leads to ${outgoing.map((link) => withRelationship(link.to.label, link.relationship)).join(", ")}`
      : "",
    incoming.length
      ? `comes from ${incoming.map((link) => withRelationship(link.from.label, link.relationship)).join(", ")}`
      : "",
  ].filter(Boolean);
  const tail = ties.length ? `: it ${ties.join(" and ")}` : ": no arrows connect it yet";
  return `You selected ${node.label}, ${ROLE_NOUN[node.role]}${where}${tail}.`;
}

// ---------------------------------------------------------------------------
// The widget
// ---------------------------------------------------------------------------

const percent = (value: number, total: number) => `${Math.round((value / total) * 100_000) / 1000}%`;

/** Detects LaTeX commands or subscripts/superscripts so formulaSnippet can render via KaTeX. */
function looksLikeLatex(snippet: string): boolean {
  return /\\[a-zA-Z]+|[A-Za-z0-9][_^](?:\{[^}]+\}|[A-Za-z0-9])/.test(snippet);
}

/**
 * A concept broken into 3 to 5 colored cards (inputs, drivers, the output, pitfalls) linked by cause-and-effect
 * arrows, with an everyday analogy (pure SVG). Each card is a real toggle button laid over its SVG shape:
 * selecting one highlights its arrows, explains it in plain English below the map and, in a lesson, lets the
 * learner share the selection with the tutor.
 */
export function ConceptBreakdownMap({
  title,
  centralConcept,
  plainEnglishAnalogy,
  nodes,
  edges,
  tryThisPrompt,
  onAction,
}: Props) {
  const idBase = useId();
  const detailId = `${idBase}-detail`;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const cardButtons = useRef(new Map<string, HTMLButtonElement>());

  const model = conceptMapModel(nodes, edges);
  const svgHeight = mapHeight(model.nodes);
  const cards = layoutConceptMap(model.nodes, svgHeight);
  const selected = cards.find((card) => card.node.id === selectedId) ?? null;
  const concept = centralConcept.trim();
  const analogy = plainEnglishAnalogy.trim();
  const accent = selected ? ROLE_ACCENT[selected.node.role] : GUIDE.accent;

  const isLinked = (link: ConceptLink) =>
    selected !== null && (link.from.id === selected.node.id || link.to.id === selected.node.id);
  const outgoing = model.links.filter((link) => isLinked(link) && link.from.id === selected?.node.id);
  const incoming = model.links.filter((link) => isLinked(link) && link.to.id === selected?.node.id);
  const neighbors = new Set([...outgoing.map((link) => link.to.id), ...incoming.map((link) => link.from.id)]);
  const arrows = routeConceptMap(cards, model.links, svgHeight).map(({ link, route }) => ({
    link,
    route,
    linked: isLinked(link),
    key: JSON.stringify([link.from.id, link.to.id]),
  }));
  const labelled = arrows.filter((arrow) => arrow.linked && arrow.link.relationship);
  const pills = placeLabels(
    labelled.map(({ route, link }) => ({ samples: route.samples, width: pillWidth(pillText(link.relationship)) })),
    cards,
    svgHeight,
  );

  const toggle = (id: string) => {
    triggerHaptic("selection");
    setSelectedId((current) => (current === id ? null : id));
  };
  const clear = (restoreFocus = true) => {
    if (selected === null) return;
    triggerHaptic("selection");
    setSelectedId(null);
    // The button turns disabled, so focus goes back to the card it cleared.
    if (restoreFocus) cardButtons.current.get(selected.node.id)?.focus();
  };
  const onCardKeyDown = (event: KeyboardEvent<HTMLButtonElement>, id: string) => {
    if (event.key === "Enter" || event.key === " ") {
      // Toggled here, with the browser's own click cancelled, so one key press toggles exactly once.
      event.preventDefault();
      if (!event.repeat) toggle(id);
    } else if (event.key === "Escape" && selected !== null) {
      event.preventDefault();
      setSelectedId(null);
    }
  };

  const formula = selected?.node.formulaSnippet?.trim() ?? "";
  const report: InteractionReport | null = selected
    ? {
        widget: "ConceptBreakdownMap",
        interactionType: "stage_select",
        summary: selectionSummary(selected.node, outgoing, incoming, concept),
        inputs: { nodeId: selected.node.id, role: selected.node.role },
        outputs: {
          label: selected.node.label,
          explanation: selected.node.plainExplanation,
          formulaSnippet: formula || null,
          leadsTo: outgoing.map((link) => link.to.label).join(", ") || null,
          comesFrom: incoming.map((link) => link.from.label).join(", ") || null,
        },
      }
    : null;
  const interaction = useWidgetInteraction(report, onAction);

  const flowGroups = FLOW_ROLES.map((role) => ({
    role,
    title: role === "input" ? "Inputs" : role === "driver" ? "Drivers" : "Output",
    cards: cards.filter((card) => card.node.role === role),
  })).filter((group) => group.cards.length > 0);
  const pitfallCards = cards.filter((card) => card.node.role === "pitfall");

  const drawArrow = ({ route, linked, key, link }: (typeof arrows)[number]) => {
    const color = linked ? finColor(accent) : selected ? "var(--line)" : "var(--muted)";
    return (
      <g key={key} data-from={link.from.id} data-to={link.to.id} data-highlighted={linked ? "true" : undefined}>
        <path d={route.path} fill="none" stroke={color} strokeWidth={linked ? 2.5 : 1.6} strokeLinecap="round" />
        <polygon points={route.head} fill={color} />
      </g>
    );
  };

  const renderPortraitCard = (card: CardBox) => {
    const { id, role, label } = card.node;
    const isSelected = selected === card;
    const roleAccent = ROLE_ACCENT[role];
    const cardOutgoing = model.links.filter((link) => link.from.id === id);
    const cardIncoming = model.links.filter((link) => link.to.id === id);
    const cardFormula = card.node.formulaSnippet?.trim() ?? "";
    const inlineDetailId = `${idBase}-inline-${id}`;
    return (
      <div key={`m-${id}`} className="flex flex-col gap-1.5">
        <button
          type="button"
          data-mobile-node={id}
          aria-expanded={isSelected}
          aria-controls={isSelected ? inlineDetailId : undefined}
          aria-label={`${label}, ${ROLE_LABEL[role].toLowerCase()} card`}
          onClick={() => toggle(id)}
          className={cn(
            "fin-option-card flex min-h-[48px] flex-col items-start gap-1.5 px-3.5 py-2.5 text-left",
            ACCENT_CLASS[roleAccent].soft,
            role === "pitfall" && "border-dashed",
            isSelected && "ring-2 ring-offset-1 ring-offset-[var(--paper)]",
          )}
          style={isSelected ? { ["--tw-ring-color" as string]: finColor(roleAccent) } : undefined}
        >
          <span
            className={cn(
              "font-mono text-[10.5px] font-semibold uppercase leading-none tracking-[0.08em]",
              ACCENT_CLASS[roleAccent].text,
            )}
          >
            {ROLE_LABEL[role]}
          </span>
          <span className="w-full break-words text-[14px] font-semibold leading-snug text-[var(--ink)]">
            {label}
          </span>
          {cardOutgoing.length > 0 ? (
            <span className="flex flex-wrap gap-1.5 pt-0.5">
              {cardOutgoing.map((link) => (
                <span
                  key={`${id}->${link.to.id}`}
                  className="fin-pill-glass inline-flex items-center gap-1 border border-[var(--rule)] bg-[var(--paper)] px-2 py-0.5 text-[11px] text-[var(--ink-2)]"
                >
                  <ArrowRight aria-hidden className="size-3 shrink-0 text-[var(--muted)]" />
                  <span>{link.relationship ? `${link.relationship} → ` : ""}{link.to.label}</span>
                </span>
              ))}
            </span>
          ) : null}
        </button>
        {isSelected ? (
          <div
            id={inlineDetailId}
            data-inline-detail={id}
            className={cn("flex flex-col gap-2 rounded-[12px] border px-3.5 py-3", ACCENT_CLASS[roleAccent].soft)}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className={cn(sectionLabelClass(), ACCENT_CLASS[roleAccent].text)}>{ROLE_LABEL[role]}</span>
                <p className="break-words text-[14.5px] font-semibold leading-snug text-[var(--ink)]">{label}</p>
              </div>
              <button
                type="button"
                aria-label="Close card details"
                onClick={() => clear(false)}
                className="lg-btn-icon inline-flex size-11 shrink-0 items-center justify-center"
              >
                <X aria-hidden className="size-4" />
              </button>
            </div>
            {card.node.plainExplanation.trim() ? (
              <p className="break-words text-[13.5px] leading-relaxed text-[var(--ink-2)]">
                {card.node.plainExplanation}
              </p>
            ) : null}
            {cardFormula ? (
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className={sectionLabelClass()}>Formula</span>
                <div className="min-w-0 max-w-full overflow-x-auto overscroll-x-contain">
                  {looksLikeLatex(cardFormula) ? (
                    <span className="inline-block max-w-full rounded-[6px] border border-[var(--rule)] bg-[var(--paper)] px-2 py-1 text-[13px] text-[var(--ink)]">
                      <KatexFormula latex={cardFormula.replace(/^\$+|\$+$/g, "").trim()} displayMode={false} />
                    </span>
                  ) : (
                    <code className="inline-block max-w-full break-words rounded-[6px] border border-[var(--rule)] bg-[var(--paper)] px-2 py-1 font-mono text-[12.5px] text-[var(--ink)]">
                      {cardFormula}
                    </code>
                  )}
                </div>
              </div>
            ) : null}
            {cardOutgoing.length + cardIncoming.length > 0 ? (
              <ul aria-label="Card connections" className="flex flex-col gap-1 border-t border-[var(--rule)] pt-2">
                {cardOutgoing.map((link) => (
                  <li key={`m-to-${link.to.id}`} className="text-[13px] leading-snug text-[var(--ink-2)]">
                    Leads to <span className="font-semibold text-[var(--ink)]">{link.to.label}</span>
                    {link.relationship ? `: ${link.relationship}` : null}
                  </li>
                ))}
                {cardIncoming.map((link) => (
                  <li key={`m-from-${link.from.id}`} className="text-[13px] leading-snug text-[var(--ink-2)]">
                    Comes from <span className="font-semibold text-[var(--ink)]">{link.from.label}</span>
                    {link.relationship ? `: ${link.relationship}` : null}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <WidgetCard
      name="ConceptBreakdownMap"
      accent={GUIDE.accent}
      howToRead={GUIDE.howToRead}
      experimentPrompt={tryThisPrompt?.trim() || GUIDE.experimentPrompt}
      heading={<WidgetHeading title={title} subtitle={concept || undefined} accent={GUIDE.accent} />}
    >
      {analogy ? (
        <div
          data-testid="concept-analogy"
          className={cn("flex items-start gap-2.5 rounded-[12px] border px-3.5 py-3", ACCENT_CLASS[GUIDE.accent].soft)}
        >
          <Lightbulb
            aria-hidden
            className="mt-0.5 size-4 shrink-0"
            style={{ color: finColor(GUIDE.accent, "ink") }}
          />
          <div className="flex min-w-0 flex-col gap-1">
            <span className={cn(sectionLabelClass(), ACCENT_CLASS[GUIDE.accent].text)}>In everyday terms</span>
            <p className="break-words text-[14px] leading-relaxed text-[var(--ink)]">{analogy}</p>
          </div>
        </div>
      ) : null}

      <div className="min-w-0">
        {cards.length === 0 ? (
          <p className="text-[14px] text-[var(--muted)]">No concept cards to map.</p>
        ) : (
          <>
            {/* Zero-CLS portrait layout (< @md): role-grouped Inputs -> Drivers -> Output + Pitfalls with inline accordion detail. */}
            <div
              role="region"
              aria-label="Concept breakdown"
              data-layout="portrait-groups"
              className="flex flex-col gap-3 @md:hidden"
            >
              {flowGroups.map((group, groupIndex) => (
                <div key={group.role} className="flex flex-col gap-2">
                  <span className={cn(sectionLabelClass(), ACCENT_CLASS[ROLE_ACCENT[group.role]].text)}>
                    {group.title}
                  </span>
                  <div className="flex flex-col gap-2">{group.cards.map(renderPortraitCard)}</div>
                  {groupIndex < flowGroups.length - 1 ? (
                    <ArrowDown aria-hidden className="mx-auto mt-0.5 size-4 text-[var(--muted)]" />
                  ) : null}
                </div>
              ))}
              {pitfallCards.length > 0 ? (
                <div className="flex flex-col gap-2 border-t border-dashed border-fin-risk-border pt-3">
                  <span className={cn(sectionLabelClass(), ACCENT_CLASS.risk.text)}>Watch out for (Pitfalls)</span>
                  <div className="flex flex-col gap-2">{pitfallCards.map(renderPortraitCard)}</div>
                </div>
              ) : null}
              {!selected ? (
                <p className="text-[12.5px] leading-relaxed text-[var(--muted)]">
                  Tap any card to see what it means in plain English and how it connects.
                </p>
              ) : null}
            </div>

            {/* Wide diagram layout (@md:+): 1:1 720px SVG map with accessible button overlays and bottom detail strip. */}
            <div className="hidden @md:block">
              <ChartScroller minWidth={MAP_MIN_WIDTH}>
                <svg
                  role="img"
                  aria-label={mapDescription(
                    concept,
                    cards.map((card) => card.node),
                    model.links,
                  )}
                  viewBox={`0 0 ${WIDTH} ${svgHeight}`}
                  className="block h-auto w-full"
                  data-chart="concept-map"
                >
                  {arrows.filter((arrow) => !arrow.linked).map(drawArrow)}
                  {cards.map((card) => {
                    const { id, role } = card.node;
                    const dimmed = selected !== null && selected !== card && !neighbors.has(id);
                    return (
                      <rect
                        key={id}
                        data-card={id}
                        data-role={role}
                        x={round(card.x)}
                        y={round(card.y)}
                        width={round(card.width)}
                        height={round(card.height)}
                        rx="10"
                        fill={finColor(ROLE_ACCENT[role], "bg")}
                        stroke={finColor(ROLE_ACCENT[role])}
                        strokeWidth={selected === card ? 3 : 1.5}
                        strokeDasharray={role === "pitfall" ? "6 4" : undefined}
                        opacity={dimmed ? 0.45 : 1}
                        className="transition-opacity duration-[160ms]"
                      />
                    );
                  })}
                  {arrows.filter((arrow) => arrow.linked).map(drawArrow)}
                  {labelled.map((arrow, index) => (
                    <EdgeLabel key={arrow.key} box={pills[index]} text={arrow.link.relationship} accent={accent} />
                  ))}
                </svg>
                {/* The cards' text and controls: real buttons laid exactly over their SVG shapes. */}
                <div role="group" aria-label="Concept cards" className="pointer-events-none absolute inset-0">
                  {cards.map((card) => {
                    const { id, role, label } = card.node;
                    const isSelected = selected === card;
                    return (
                      <button
                        key={id}
                        ref={(element) => {
                          if (!element) return;
                          cardButtons.current.set(id, element);
                          return () => {
                            cardButtons.current.delete(id);
                          };
                        }}
                        type="button"
                        data-node={id}
                        aria-pressed={isSelected}
                        aria-controls={detailId}
                        aria-label={`${label} (${ROLE_LABEL[role].toLowerCase()})`}
                        onClick={() => toggle(id)}
                        onKeyDown={(event) => onCardKeyDown(event, id)}
                        // An unrelated card fades its SVG shape only: faded text would fall below 4.5:1.
                        className="pointer-events-auto absolute flex flex-col items-start justify-center gap-0.5 overflow-hidden rounded-[10px] px-2.5 py-1 text-left transition-shadow duration-[160ms] [@media(hover:hover)]:hover:shadow-sm [@media(hover:hover)]:hover:ring-1 [@media(hover:hover)]:hover:ring-[var(--line-strong)]"
                        style={{
                          left: percent(card.x, WIDTH),
                          top: percent(card.y, svgHeight),
                          width: percent(card.width, WIDTH),
                          height: percent(card.height, svgHeight),
                        }}
                      >
                        {card.height >= TAG_MIN_HEIGHT ? (
                          <span
                            className={cn(
                              "font-mono text-[10px] font-semibold uppercase leading-none tracking-[0.08em]",
                              ACCENT_CLASS[ROLE_ACCENT[role]].text,
                            )}
                          >
                            {ROLE_LABEL[role]}
                          </span>
                        ) : null}
                        <span
                          className={cn(
                            "w-full break-words text-[12.5px] font-semibold leading-[1.18] text-[var(--ink)]",
                            card.height >= TWO_LINES_MIN_HEIGHT ? "line-clamp-2" : "line-clamp-1",
                          )}
                        >
                          {label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </ChartScroller>
            </div>
          </>
        )}
      </div>

      <div id={detailId} aria-live="polite" data-testid="concept-detail" className="hidden @md:block">
        {selected ? (
          <div
            data-detail={selected.node.id}
            className={cn("flex flex-col gap-2 rounded-[12px] border px-3.5 py-3", ACCENT_CLASS[accent].soft)}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className={cn(sectionLabelClass(), ACCENT_CLASS[accent].text)}>
                  {ROLE_LABEL[selected.node.role]}
                </span>
                <p className="break-words text-[15px] font-semibold leading-snug text-[var(--ink)]">
                  {selected.node.label}
                </p>
              </div>
              <button
                type="button"
                aria-label="Clear selection"
                onClick={() => clear(true)}
                className="lg-btn-icon inline-flex size-11 shrink-0 items-center justify-center"
              >
                <X aria-hidden className="size-4" />
              </button>
            </div>
            {selected.node.plainExplanation.trim() ? (
              <p className="break-words text-[13.5px] leading-relaxed text-[var(--ink-2)]">
                {selected.node.plainExplanation}
              </p>
            ) : null}
            {formula ? (
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className={sectionLabelClass()}>Formula</span>
                <div className="min-w-0 max-w-full overflow-x-auto overscroll-x-contain">
                  {looksLikeLatex(formula) ? (
                    <span
                      data-formula-snippet=""
                      className="inline-block max-w-full rounded-[6px] border border-[var(--rule)] bg-[var(--paper)] px-2 py-0.5 text-[13px] text-[var(--ink)]"
                    >
                      <KatexFormula latex={formula.replace(/^\$+|\$+$/g, "").trim()} displayMode={false} />
                    </span>
                  ) : (
                    <code
                      data-formula-snippet=""
                      className="inline-block max-w-full break-words rounded-[6px] border border-[var(--rule)] bg-[var(--paper)] px-2 py-0.5 font-mono text-[12.5px] text-[var(--ink)]"
                    >
                      {formula}
                    </code>
                  )}
                </div>
              </div>
            ) : null}
            {outgoing.length + incoming.length > 0 ? (
              <ul aria-label="Connections" className="flex flex-col gap-1 border-t border-[var(--rule)] pt-2">
                {outgoing.map((link) => (
                  <li key={`to-${link.to.id}`} className="text-[13px] leading-snug text-[var(--ink-2)]">
                    Leads to <span className="font-semibold text-[var(--ink)]">{link.to.label}</span>
                    {link.relationship ? `: ${link.relationship}` : null}
                  </li>
                ))}
                {incoming.map((link) => (
                  <li key={`from-${link.from.id}`} className="text-[13px] leading-snug text-[var(--ink-2)]">
                    Comes from <span className="font-semibold text-[var(--ink)]">{link.from.label}</span>
                    {link.relationship ? `: ${link.relationship}` : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-[var(--muted)]">No arrows connect this card yet.</p>
            )}
          </div>
        ) : (
          <p className="text-[12.5px] leading-relaxed text-[var(--muted)]">
            Select a card to see what it means in plain English and how it connects to the others.
          </p>
        )}
      </div>

      <WidgetInteractionBar interaction={interaction} accent={accent} />
    </WidgetCard>
  );
}

/** A highlighted arrow's relationship pill, in the box placeLabels found for it. */
function EdgeLabel({ box, text, accent }: { box: Box; text: string; accent: FinAccent }) {
  const shown = pillText(text);
  return (
    <g data-edge-label="">
      {shown === text ? null : <title>{text}</title>}
      <rect
        x={round(box.x)}
        y={round(box.y)}
        width={round(box.width)}
        height={box.height}
        rx={box.height / 2}
        fill="var(--paper)"
        stroke={finColor(accent)}
        strokeWidth="1"
      />
      <text
        x={round(box.x + box.width / 2)}
        y={round(box.y + box.height / 2)}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize="12"
        fontWeight="600"
        fill={finColor(accent, "ink")}
      >
        {shown}
      </text>
    </g>
  );
}
