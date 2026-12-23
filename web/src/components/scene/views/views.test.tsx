// What a learner has to be able to trust in every picture: sizes are true, words can be read, and nothing covers them.

import { fireEvent, render } from "@testing-library/react";
import type { ComponentType } from "react";
import { describe, expect, it } from "vitest";
import type { BarsView, BridgeView, CardsView, CurveView, FlowView, GaugeView, HillView, PeopleView, ReceiptView, Scene, SortView, TimelineView, TowersView } from "@/generated/lesson-steps";
import { readScene } from "@/lib/scene/state";
import type { ViewProps } from "../kit";
import { linesOf, longestWord, textWidth } from "../measure";
import { around, overlap, pillWidth, type Box } from "../place";
import { BarsPic } from "./bars";
import { BridgePic, TimelinePic } from "./blocks";
import { CardsPic, ReceiptPic } from "./cards";
import { CurvePic } from "./charts";
import { FlowPic } from "./flow";
import { GaugePic } from "./paths";
import { PeoplePic } from "./people";
import { SortPic } from "./sort";
import { HillPic } from "./spread";
import { TowersPic } from "./towers";

const PHONE = { w: 330, h: 242 };
const LAPTOP = { w: 560, h: 340 };

/** Draw one picture on its own at a given size. */
function draw<V>(Pic: ComponentType<ViewProps<V>>, view: V, { w, h } = LAPTOP): HTMLElement {
  const r = readScene({ controls: [], values: [], view } as unknown as Scene);
  return render(<Pic view={view} r={r} w={w} h={h} onSet={() => undefined} />).container;
}

const all = (root: Element, what: string): HTMLElement[] => [...root.querySelectorAll<HTMLElement>(what)];
const px = (el: HTMLElement, side: "left" | "top" | "width" | "height"): number => parseFloat(el.style[side]) || 0;
const place = (el: HTMLElement): Box => ({ x: px(el, "left"), y: px(el, "top"), w: px(el, "width"), h: px(el, "height") });
/** Text a sighted reader sees, leaving out `.sr-only` notes added for screen readers. */
const seenText = (el: Element): string =>
  [...el.childNodes]
    .map((node) => (node.nodeType === 3 ? (node.textContent ?? "") : node.nodeType === 1 && !(node as Element).classList.contains("sr-only") ? seenText(node as Element) : ""))
    .join("");
/** Where the letters of a centered label are: less than the room the label has, and without the air above and below them. */
const words = (el: HTMLElement, size: number): Box => {
  const wide = textWidth(seenText(el), size, 600) - 2;
  return { x: px(el, "left") + (px(el, "width") - wide) / 2, y: px(el, "top") + size * 0.2, w: wide, h: size * 0.75 };
};
/** Where a pill is. One with little room folds its words into two or three short lines. */
const pill = (el: HTMLElement): Box => {
  const [text, folded] = [seenText(el), parseFloat(el.style.maxWidth)];
  return folded ? around(px(el, "left"), px(el, "top"), folded, linesOf(text, folded - 20, 13, 620) * 15.6 + 8) : around(px(el, "left"), px(el, "top"), pillWidth(text) - 4, 24);
};

describe("bars", () => {
  const bars = (names: string[], values: number[], line?: number): BarsView => ({
    kind: "bars", fmt: "$", groups: [], items: names.map((label, i) => ({ label, note: null, value: String(values[i]), tone: "blue" })),
    line: line === undefined ? null : { value: String(line), label: "What you need" },
  });

  it("lie down when a name has no room under its bar", () => {
    expect(all(draw(BarsPic, bars(["Rent", "Pay"], [5, 9]), PHONE), ".sc-side")).toHaveLength(0);
    expect(all(draw(BarsPic, bars(["Infrastructure bonds", "Shares", "Company bonds", "Savings account"], [5, 9, 4, 1]), PHONE), ".sc-side")).toHaveLength(4);
  });

  it("keep their line and its name off every amount, wherever the line is", () => {
    for (const size of [PHONE, LAPTOP]) for (let line = 5; line <= 125; line += 5) {
      const root = draw(BarsPic, bars(["Rent", "Pay", "Tax", "Food"], [100, 64, 82, 30], line), size);
      const amounts = all(root, ".sc-value").map((el) => words(el, parseFloat(el.style.fontSize)));
      expect(amounts).toHaveLength(4);
      for (const amount of amounts) {
        expect(overlap(pill(root.querySelector(".sc-pill")!), amount)).toBe(0);
        for (const dash of all(root, ".sc-dash")) expect(overlap({ ...place(dash), h: 2 }, amount)).toBe(0);
      }
      expect(all(root, ".sc-dash").length).toBeGreaterThan(0);
    }
  });

  it("show where every bar ends: the line's name never lies over the top or a corner of one, and its stem comes down between them", () => {
    const stems = [{ w: 280, h: 242 }, PHONE, LAPTOP].flatMap((size) => Array.from({ length: 25 }, (_, k) => (k + 1) * 5).map((line) => {
      const root = draw(BarsPic, bars(["Rent", "Pay", "Tax", "Food"], [100, 64, 82, 30], line), size);
      const name = pill(root.querySelector(".sc-pill")!);
      const stem = root.querySelector<HTMLElement>(".sc-stem");
      // Without a stem, a name high above its line would look like the name of the bar under it.
      if (px(all(root, ".sc-dash")[0], "top") - (name.y + name.h) > 16) expect(stem).not.toBeNull();
      for (const bar of all(root, ".sc-block").map(place)) {
        expect(overlap(name, { ...bar, h: 3 })).toBe(0);
        const across = overlap(name, bar) > 0;
        if (across) expect([name.x < bar.x, name.x + name.w > bar.x + bar.w]).toEqual([true, true]);
        if (stem) expect(overlap(place(stem), bar)).toBe(0);
      }
      return stem;
    }));
    expect(stems.some(Boolean)).toBe(true);
  });
});

describe("towers", () => {
  const tower = (label: string, ...parts: Array<[string, number]>) => ({ label, parts: parts.map(([name, value]) => ({ label: name, value: String(value), tone: "blue" as const })) });
  const two = (balance: boolean): TowersView => ({ kind: "towers", fmt: "$", show_total: true, balance, towers: [tower("What it owns", ["Building", 100], ["Cash", 50]), tower("Who paid", ["Bank", 75], ["Owners", 75])] });
  const heights = (root: Element) => all(root, ".sc-part").map((el) => px(el, "height") + 3);

  it("are exactly to scale: twice as much is twice as tall, and the same is the same", () => {
    for (const size of [PHONE, LAPTOP]) {
      const [building, cash, bank, owners] = heights(draw(TowersPic, two(false), size));
      expect(building / cash).toBeCloseTo(2);
      expect(bank).toBeCloseTo(owners);
      expect(building + cash).toBeCloseTo(bank + owners);
    }
  });

  it("say they are equal only where the lesson is about two sides of one thing", () => {
    expect(draw(TowersPic, two(false)).querySelector(".sc-equals")).toBeNull();
    expect(draw(TowersPic, two(true)).querySelector(".sc-equals")).not.toBeNull();
  });

  it("name every part and its amount, under the tower when the part is too thin for words", () => {
    const root = draw(TowersPic, { ...two(false), towers: [tower("The price", ["Bread", 900], ["The bag", 4]), tower("Another shop", ["Bread", 904])] }, PHONE);
    expect(root.querySelector(".sc-key")).toHaveTextContent("The bag $4");
    expect(root.querySelector(".sc-key")).not.toHaveTextContent("Bread");
    expect(all(root, ".sc-part")[0]).toHaveTextContent("Bread");
    expect(all(root, ".sc-part")[1]).toHaveTextContent("");
  });
});

describe("a bridge", () => {
  const bridge = (...moves: number[]): BridgeView => ({ kind: "bridge", fmt: "$", start: { label: "Before", value: "500", tone: "blue" }, moves: moves.map((m, i) => ({ label: `Move ${i + 1}`, value: String(m), tone: "auto" })), end_label: "After" });

  it("shows a move of nothing as nothing: no sign, and neither a gain nor a loss", () => {
    const [none, gain] = [0, 40].map((m) => all(draw(BridgePic, bridge(m, 60)), ".sc-value")[1]);
    expect(none.textContent).toBe("$0");
    expect(none.parentElement).toHaveClass("t-slate");
    expect(gain.textContent).toBe("+$40");
    expect(gain.parentElement).toHaveClass("t-green");
  });

  it("keeps its lying bars clear of the amounts beside them on the narrowest phone", () => {
    const w = 280;
    const root = draw(BridgePic, { ...bridge(-428000, -172000), start: { label: "Before", value: "900000", tone: "blue" } }, { w, h: 242 });
    const [bars, amounts] = [all(root, ".sc-block"), all(root, ".sc-value")];
    const pixels = (css: string) => { const [, share, less] = /([\d.]+)% [-+] ([\d.]+)px/.exec(css)!.map(Number); return (share / 100) * w - less; };
    expect(amounts.map((a) => a.textContent)).toEqual(["$900,000", "−$428,000", "−$172,000", "$300,000"]);
    bars.forEach((bar, i) => expect(pixels(bar.style.left) + pixels(bar.style.width)).toBeLessThan(w - textWidth(amounts[i].textContent!, 14.5, 660) - 4));
  });

  it("keeps its first and last bar when nothing moves at all", () => {
    for (const size of [PHONE, LAPTOP]) {
      const blocks = all(draw(BridgePic, bridge(0, 0), size), ".sc-block");
      expect(px(blocks[0], "height")).toBeGreaterThan(20);
      expect(px(blocks[3], "height")).toBeGreaterThan(20);
    }
  });
});

describe("a timeline", () => {
  it("names its tallest amount first when there isn't room for them all", () => {
    const view: TimelineView = { kind: "timeline", fmt: "$", unit: "Year", first: 1, count: "20", value: "if(i==9,98765,1000*i)", rate: null, total_label: null, tone: "blue" };
    const said = all(draw(TimelinePic, view, PHONE), ".sc-value").map((el) => el.textContent);
    expect(said.length).toBeLessThan(20);
    expect(said).toContain("$98,765");
  });
});

describe("a receipt", () => {
  it("takes a minus sign and red only for money that comes off", () => {
    const view: ReceiptView = { kind: "receipt", fmt: "$", heading: "The shop", lines: [{ label: "Sales", term: null, value: "90", role: "plus" }, { label: "Rent", term: null, value: "30", role: "minus" }, { label: "Interest", term: null, value: "0", role: "minus" }, { label: "Left over", term: null, value: "60", role: "total" }] };
    const amounts = all(draw(ReceiptPic, view), ".sc-paper-line > :last-child");
    expect(amounts.map((el) => el.textContent)).toEqual(["$90", "−$30", "$0", "$60"]);
    expect(amounts.map((el) => el.dataset.off)).toEqual(["false", "true", "false", "false"]);
  });
});

describe("a curve", () => {
  const pointsOf = (root: Element) => [...root.querySelector("path.sc-line")!.getAttribute("d")!.matchAll(/([\d.]+) ([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
  const under = (b: Box, points: number[][]) => points.filter(([x, y]) => x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h);
  const hill = (at: number, tone: "red" | null = null): CurveView => ({
    kind: "curve", x: { label: "Price", lo: "0", hi: "10", fmt: "$" }, y: { label: "Profit", lo: "0", hi: "100", fmt: "$" },
    lines: [{ label: "Profit", y: "95-(x-5)^2*3.6", tone: "blue", dashed: false, fill: true }], dots: [{ x: String(at), line: 0, label: "You make {95-(x-5)^2*3.6|$}".replaceAll("x", String(at)), tone }], line: null, zones: [], drag: null,
  });

  it("is never covered by its dot's label, from one end to the other", () => {
    for (const size of [PHONE, LAPTOP]) for (let at = 0; at <= 10; at += 0.5) {
      const root = draw(CurvePic, hill(at), size);
      const label = pill(root.querySelector(".sc-pill")!);
      expect(under(label, pointsOf(root))).toEqual([]);
      expect(label.x).toBeGreaterThanOrEqual(0);
      expect(label.x + label.w).toBeLessThanOrEqual(size.w);
    }
  });

  it("names its zones clear of every line, the dot, its label and each other", () => {
    const zones = [["Losing money", 0, 5], ["Making money", 5, 10]].map(([label, lo, hi]) => ({ label: String(label), lo: String(lo), hi: String(hi), tone: "green" as const }));
    // With a top of 108, the line at $100 crosses the plot just where the names stand.
    for (const size of [PHONE, LAPTOP]) for (const top of ["108", "120"]) for (let at = 0; at <= 10; at += 0.5) {
      const root = draw(CurvePic, { ...hill(at), y: { label: "Profit", lo: "0", hi: top, fmt: "$" }, zones }, size);
      const names = all(root, ".sc-zone-name").map((el) => words(el, 13));
      const dot = root.querySelector("circle[r='8.5']")!;
      expect(names).toHaveLength(2);
      expect(overlap(names[0], names[1])).toBe(0);
      for (const name of names) {
        expect(under(name, pointsOf(root))).toEqual([]);
        expect(overlap(name, around(Number(dot.getAttribute("cx")), Number(dot.getAttribute("cy")), 14, 14))).toBe(0);
        expect(overlap(name, pill(root.querySelector(".sc-pill")!))).toBe(0);
        for (const line of root.querySelectorAll("line")) {
          const [x1, x2, y1, y2] = ["x1", "x2", "y1", "y2"].map((side) => Number(line.getAttribute(side)));
          expect(overlap(name, { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1) + 1, h: Math.abs(y2 - y1) + 1 })).toBe(0);
        }
      }
    }
  });

  it("gives a dot its own color when it has one, and its line's when it hasn't", () => {
    expect(draw(CurvePic, hill(3)).querySelector(".sc-pill")).toHaveClass("t-blue");
    expect(draw(CurvePic, hill(3, "red")).querySelector(".sc-pill")).toHaveClass("t-red");
  });

  it("uses a dashed stroke when two lines share a chart, and marks axis numbers translate='no'", () => {
    const twoLines: CurveView = {
      ...hill(3),
      dots: [],
      lines: [
        { label: "Yours", y: "40+x*4", tone: "blue", dashed: false, fill: false },
        { label: "Average", y: "30+x*2", tone: "green", dashed: false, fill: false },
      ],
    };
    const root = draw(CurvePic, twoLines, LAPTOP);
    const dashes = all(root, "path.sc-line").map((el) => el.getAttribute("stroke-dasharray"));
    expect(dashes).toHaveLength(2);
    expect(dashes.filter(Boolean)).toHaveLength(1);
    const axisSvg = root.querySelector("svg[translate='no']");
    expect(axisSvg).not.toBeNull();
    expect(axisSvg!.querySelectorAll(".sc-tick").length).toBeGreaterThan(0);
  });
});

describe("hills and gauges", () => {
  it("gives a second hill a dashed stroke and marks axis numbers translate='no'", () => {
    const view: HillView = {
      kind: "hill",
      axis: { label: "Return", lo: "-20", hi: "40", fmt: "%" },
      hills: [
        { label: "One share", mean: "10", sd: "12", tone: "blue" },
        { label: "Twenty shares", mean: "10", sd: "5", tone: "green" },
      ],
      shade: null,
      marks: [],
    };
    const root = draw(HillPic, view, LAPTOP);
    const dashes = all(root, "path.sc-line").map((el) => el.getAttribute("stroke-dasharray"));
    expect(dashes).toEqual([null, "12 10"]);
    const axisSvg = root.querySelector("svg[translate='no']");
    expect(axisSvg).not.toBeNull();
    expect(axisSvg!.querySelectorAll(".sc-tick").length).toBeGreaterThan(0);
  });

  it("places a gauge's label before its amount in reading order", () => {
    const view: GaugeView = {
      kind: "gauge",
      label: "Price you pay",
      value: "42",
      fmt: "$",
      lo: "0",
      hi: "100",
      zones: [
        { label: "Cheap", lo: "0", hi: "35", tone: "green" },
        { label: "Fair", lo: "35", hi: "70", tone: "blue" },
        { label: "Pricey", lo: "70", hi: "100", tone: "red" },
      ],
      marks: [],
    };
    const root = draw(GaugePic, view, LAPTOP);
    const reading = root.querySelector(".sc-reading")!.textContent!;
    expect(reading.indexOf("Price you pay")).toBeGreaterThanOrEqual(0);
    expect(reading.indexOf("Price you pay")).toBeLessThan(reading.indexOf("$42"));
  });
});

describe("a crowd", () => {
  it("draws every one of its people once, inside the picture", () => {
    for (const total of [7, 12, 53, 100, 200]) for (const { w, h } of [PHONE, LAPTOP]) {
      const view: PeopleView = { kind: "people", icon: "person", total, groups: [{ label: "went home early after the long meeting", count: "3", tone: "red" }, { label: "stayed", count: "2", tone: "green" }] };
      const figures = all(draw(PeoplePic, view, { w, h }), ".sc-figure");
      expect(figures).toHaveLength(total);
      expect(figures.filter((f) => f.classList.contains("t-red"))).toHaveLength(3);
      const spots = figures.map((f) => /translate\(([\d.-]+) ([\d.-]+)\) scale\(([\d.]+)\)/.exec(f.getAttribute("transform")!)!.slice(1).map(Number));
      for (const [x, y, scale] of spots) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x + 24 * scale).toBeLessThanOrEqual(w);
        expect(y + 24 * scale).toBeLessThanOrEqual(h);
      }
      expect(new Set(spots.map(String)).size).toBe(total);
    }
  });
});

describe("who gives what to whom", () => {
  const node = (id: string, label: string) => ({ id, label, icon: "person" as const, big: null, tone: "blue" as const });
  const arrow = (start: string, end: string, label: string) => ({ start, end, label, tone: "green" as const, on: null });
  const flow: FlowView = { kind: "flow", nodes: [node("a", "You"), node("b", "The bank"), node("c", "The shop")], arrows: [arrow("a", "b", "$10,000 loan"), arrow("b", "a", "$800 back"), arrow("b", "c", "if over $100K"), arrow("c", "b", "$900 a year")] };

  it("keeps what is on every arrow off the cards and off the other arrows' words", () => {
    for (const size of [{ w: 330, h: 304 }, LAPTOP]) {
      const root = draw(FlowPic, flow, size);
      const cards = all(root, ".sc-node").map(place);
      const labels = all(root, ".sc-pill").map(pill);
      expect(labels).toHaveLength(4);
      labels.forEach((label, i) => {
        for (const other of [...cards, ...labels.slice(i + 1)]) expect(overlap(label, other)).toBeLessThan(4);
      });
      expect(all(root, ".sc-pill .sr-only").map((el) => el.textContent)).toEqual([
        ", from You to The bank",
        ", from The bank to You",
        ", from The bank to The shop",
        ", from The shop to The bank",
      ]);
    }
  });
});

describe("cards", () => {
  it("stand two by two when there are four and there is room, and lie in rows on a phone", () => {
    const view: CardsView = { kind: "cards", cards: ["Rent it", "Buy it", "Share it", "Wait"].map((title) => ({ title, big: "$400", lines: ["a month"], icon: "house", tone: "blue", win: null })) };
    const columns = (size: typeof PHONE) => draw(CardsPic, view, size).querySelector<HTMLElement>(".sc-cards")!.style.gridTemplateColumns;
    expect(columns(LAPTOP)).toContain("repeat(2");
    expect(columns({ w: 330, h: 360 })).toContain("repeat(1");
  });
});

describe("sorting", () => {
  const places = ["Fair to use", "Only a rumor", "Inside information"];
  const view: SortView = {
    kind: "sort", buckets: places.map((label, i) => ({ id: `p${i}`, label, hint: "a short hint", tone: "blue" })),
    cards: Array.from({ length: 6 }, (_, i) => ({ text: `Card number ${i + 1}, with a few words on it`, bucket: `p${i % 3}`, why: "Because it says so." })),
  };

  it("fits every place's name on the narrowest phone, keeps hints while sorting, moves focus to the next card, and lists every card at the end", () => {
    const root = draw(SortPic, view, { w: 278, h: 420 });
    const column = (278 - 16) / 3;
    for (const name of all(root, ".sc-places b")) expect(longestWord(name.textContent!, parseFloat(name.style.fontSize), 660)).toBeLessThanOrEqual(column - 14);
    for (const [i, card] of view.cards.entries()) {
      fireEvent.click(all(root, ".sc-places > button")[Number(card.bucket[1])]);
      expect(root).toHaveTextContent("Because it says so.");
      // Hint stays visible on every bucket even on a narrow phone after cards are placed.
      expect(all(root, ".sc-places > button > small")).toHaveLength(3);
      // Focus moves to the Next button so disabling the buckets never drops focus to body.
      const nextBtn = root.querySelector<HTMLButtonElement>(".sc-next")!;
      expect(document.activeElement).toBe(nextBtn);
      fireEvent.click(nextBtn);
      if (i + 1 < view.cards.length) {
        const nextCard = root.querySelector(".sc-sort-card > b")!;
        expect(document.activeElement).toBe(nextCard);
        expect(nextCard).toHaveTextContent(view.cards[i + 1].text);
      } else {
        expect(document.activeElement).toBe(root.querySelector(".sc-places"));
      }
    }
    for (const card of view.cards) expect(root).toHaveTextContent(card.text);
  });
});
