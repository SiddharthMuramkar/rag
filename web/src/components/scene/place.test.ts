// Labels must never sit on the line they describe, on a dot, on each other, or outside the picture; axes must print true numbers.

import { describe, expect, it } from "vitest";
import { formatValue } from "@/lib/scene/text";
import { finest, ticks } from "./kit";
import { around, besideLine, overlap, pieces, placeAlong, placeLabel, placeLabels, rowsFor, trace, type Box, type Point } from "./place";

const AREA: Box = { x: 50, y: 10, w: 280, h: 200 };
const inside = (b: Box) => b.x >= AREA.x - 1 && b.x + b.w <= AREA.x + AREA.w + 1 && b.y >= AREA.y - 14 && b.y + b.h <= AREA.y + AREA.h + 14;
const crossed = (b: Box, line: readonly Point[]) => line.filter(([x, y]) => x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h).length;
const lineOf = (y: (share: number) => number): Point[] => Array.from({ length: 81 }, (_, i) => [50 + i * 3.5, y(i / 80)] as const);

describe("where a dot's label goes", () => {
  it("stays clear of the curve on both sides, in a dip and on a hilltop", () => {
    for (const curve of [lineOf((t) => 160 - (2 * t - 1) ** 2 * 90), lineOf((t) => 60 + (2 * t - 1) ** 2 * 90)]) {
      const [x, y] = curve[40];
      const box = placeLabel("9.4% a year", x, y, { area: AREA, lines: [curve] });
      expect(crossed(box, curve)).toBe(0);
      expect(inside(box)).toBe(true);
    }
  });
  it("keeps off a steep line it stands next to", () => {
    const steep = lineOf((t) => 200 - t * 700).filter(([, y]) => y > 12);
    const [x, y] = steep[10];
    expect(crossed(placeLabel("Now", x, y, { area: AREA, lines: [steep] }), steep)).toBe(0);
  });
  it("stays in the picture when the dot is on an edge", () => {
    for (const [x, y] of [[50, 12], [330, 12], [50, 208], [330, 208]]) expect(inside(placeLabel("Worth $4,500 today", x, y, { area: AREA }))).toBe(true);
  });
  it("looks further away when everything close by is taken, and stays in the picture", () => {
    const crowd = [around(180, 110, 180, 90)];
    const box = placeLabel("Worst: $12", 180, 110, { area: AREA, taken: crowd });
    expect(overlap(box, crowd[0])).toBe(0);
    expect(inside(box)).toBe(true);
  });
  it("names several dots one after the other, and each name goes along with its dot", () => {
    const spots: Point[] = [[120, 100], [130, 104], [140, 100]];
    const still = placeLabels(spots.map((at) => ({ label: "A shop", at, now: at })), { area: AREA, taken: spots.map(([x, y]) => around(x, y, 22, 22)) });
    const boxes = still.map((t) => around(t.x, t.y, t.wide, 26));
    boxes.forEach((box, i) => boxes.slice(i + 1).forEach((other) => expect(overlap(box, other)).toBe(0)));
    const [moving] = placeLabels([{ label: "A shop", at: spots[0], now: [90, 80] }], { area: AREA, taken: [] });
    const [there] = placeLabels([{ label: "A shop", at: spots[0], now: spots[0] }], { area: AREA, taken: [] });
    expect([moving.x - there.x, moving.y - there.y]).toEqual([-30, -20]);
  });
  it("moves away from a label that is already there, and from another dot", () => {
    const first = placeLabel("Your clinic", 180, 100, { area: AREA });
    const dot = around(186, 72, 22, 22);
    const second = placeLabel("Your friend's clinic", 186, 104, { area: AREA, taken: [first, dot] });
    expect(overlap(first, second)).toBe(0);
    expect(overlap(dot, second)).toBe(0);
  });
  it("avoids spots whose inset leader line would cross an existing label right at the LEAD threshold", () => {
    // Dot at (269, 72.4); zone label spans y=39..55 right above it. A pill at y=13..39 sits 33.4px
    // from the dot by outer edge (< LEAD=34) but 34.4px by Leader's inset box (> LEAD=34), so
    // placing the pill above the zone label would draw a leader straight through the zone text.
    const area: Box = { x: 40, y: 13, w: 280, h: 170 };
    const zone: Box = { x: 225, y: 39, w: 84, h: 16 };
    const box = placeLabel("Exxon Mobil", 269, 72.4, { area, taken: [zone], words: [zone] });
    expect(overlap(box, zone)).toBe(0);
    // Must not sit above the zone label with its leader line crossing through `zone`.
    expect(box.y + box.h).toBeGreaterThan(zone.y);
  });
  it("penalizes crossing transparent words (40) more strongly than taken boxes (5)", () => {
    // Walls block left/right corridors so the pill must sit either above (y<=50, crossing top) or below (y>=140, crossing bottom).
    const area: Box = { x: 40, y: 10, w: 240, h: 180 };
    const leftWall: Box = { x: 40, y: 10, w: 90, h: 180 };
    const rightWall: Box = { x: 190, y: 10, w: 90, h: 180 };
    const topBox: Box = { x: 120, y: 50, w: 80, h: 14 };
    const bottomBox: Box = { x: 120, y: 126, w: 80, h: 14 };
    const base = [leftWall, rightWall, topBox, bottomBox];
    expect(placeLabel("Go", 160, 95, { area, taken: base, words: [topBox] }).y).toBeGreaterThanOrEqual(139);
    const flipped = placeLabel("Go", 160, 95, { area, taken: base, words: [bottomBox] });
    expect(flipped.y + flipped.h).toBeLessThanOrEqual(51);
  });
});

describe("the name of a line", () => {
  it("touches the line nowhere, whichever way the line runs", () => {
    for (const [from, to] of [[[50, 200], [330, 20]], [[50, 40], [330, 190]], [[50, 90], [330, 90]], [[90, 10], [90, 200]]] as const) {
      const drawn = Array.from({ length: 101 }, (_, k): Point => [from[0] + ((to[0] - from[0]) * k) / 100, from[1] + ((to[1] - from[1]) * k) / 100]);
      for (const box of besideLine(100, 26, from, to, [0.2, 0.5, 0.8])) expect(crossed(box, drawn)).toBe(0);
    }
  });
  it("goes where it hides no dot", () => {
    const crowd = Array.from({ length: 12 }, (_, k) => around(200 + k * 11, 74, 12, 12));
    const box = placeAlong("The usual price", [50, 90], [330, 90], { area: AREA, taken: crowd });
    expect(crowd.every((dot) => overlap(dot, box) === 0)).toBe(true);
    expect(inside(box)).toBe(true);
  });
});

describe("a line as points", () => {
  it("has them close together everywhere, from its first point to its last", () => {
    const points = trace([[0, 0], [1, 0], [2, 0], [3, 90], [60, 90]]);
    expect([points[0], points[points.length - 1]]).toEqual([[0, 0], [60, 90]]);
    points.slice(1).forEach(([x, y], i) => expect(Math.hypot(x - points[i][0], y - points[i][1])).toBeLessThanOrEqual(4.01));
  });
});

describe("a line that would run through words", () => {
  const word = (x: number, y: number, w: number, h: number): Box => ({ x, y, w, h });
  it("stops before each of them and goes on after it", () => {
    const words = [word(60, 40, 10, 16), word(20, 44, 10, 16)];
    expect(pieces(0, 100, 50, words)).toEqual([[0, 15], [35, 55], [75, 100]]);
    expect(pieces(0, 100, 90, words)).toEqual([[0, 100]]);
    expect(pieces(0, 100, 50, [word(-5, 40, 45, 16), word(30, 40, 65, 16)])).toEqual([]);
  });
  it("does the same when it stands upright", () => {
    expect(pieces(0, 100, 25, [word(20, 40, 30, 16)], true)).toEqual([[0, 35], [61, 100]]);
    expect(pieces(0, 100, 60, [word(20, 40, 30, 16)], true)).toEqual([[0, 100]]);
  });
});

describe("names along a scale", () => {
  it("drop a row only when they would touch", () => {
    expect(rowsFor([[0, 50], [55, 90], [80, 120], [118, 150], [0, 150]])).toEqual([0, 0, 1, 0, 2]);
  });
});

describe("numbers along an axis", () => {
  it.each([["n", 0, 7], ["$", 0, 13], ["yr", 1, 9], ["%", 0.06, 0.14], ["%", 0, 0.8], ["%1", 0.02, 0.031], ["x", 0, 4], ["$big", 0, 7.3e9]])("%s from %f to %f prints each step truly and once", (fmt, lo, hi) => {
    const marks = ticks(lo, hi, 4, finest(fmt));
    expect(marks.length).toBeGreaterThanOrEqual(2);
    const said = marks.map((m) => formatValue(m, fmt));
    expect(new Set(said).size).toBe(marks.length);
    const steps = said.map((s) => Number(s.replace(/[^\d.]/g, "")));
    const gaps = steps.slice(1).map((s, i) => Number((s - steps[i]).toFixed(6)));
    expect(new Set(gaps).size).toBe(1);
  });
});
