import { describe, expect, it } from "vitest";
import type { QuestionId } from "@/copy/value";
import { CLINIC_VALUATION_INPUTS as CLINIC, evaluateGuidedValuation } from "@/lib/finance/guidedValuation";
import { readScene, takeaway } from "@/lib/scene/state";
import { moneyIn } from "./money";
import { pictureFor, plainly, type Shown } from "./pictures";
import { STEPS, type Inputs } from "./questions";
import { addedUp, asText, yearLines } from "./sums";

const EVERY = STEPS.flatMap((s) => s.questions.map((q) => q.id));
const shown = (change: Partial<Inputs> = {}, answered: readonly QuestionId[] = EVERY): Shown => {
  const inputs = { ...CLINIC, ...change };
  return { inputs, result: evaluateGuidedValuation(inputs), money: moneyIn(inputs.currency), answered };
};
/** The picture the way the page draws it: every label with its number, then the sentence. */
function drawn(step: number, s: Shown) {
  const scene = pictureFor(step, s);
  if (!scene) return null;
  const r = readScene(scene);
  const { view } = scene;
  const parts = view.kind === "bridge" ? [view.start, ...view.moves].map((m) => [m.label, r.num(m.value)])
    : view.kind === "bars" ? view.items.map((b) => [b.label, r.num(b.value)])
    : view.kind === "timeline" ? [1, 2, 3].map((i) => [`${view.unit} ${i}`, r.num(view.value, { i })]) : [];
  return { parts, said: plainly(takeaway(scene, r)) };
}

describe("the four pictures of the clinic", () => {
  it("show where a year of sales goes", () => {
    expect(drawn(0, shown())).toEqual({
      parts: [["Sales", 600000], ["Running costs", -428000], ["Tax", -40000], ["New equipment", -32000], ["Tied up", -10000]],
      said: "Out of $600,000 in sales, $90,000 is left at the end of the year.",
    });
  });
  it("show the cash left over in each of three years", () => {
    expect(drawn(1, shown())).toEqual({ parts: [["Year 1", 90000], ["Year 2", 96000], ["Year 3", 102000]], said: "On these guesses, the cash left over grows from $90,000 to $102,000 in year 3." });
  });
  it("show what people want back", () => {
    expect(drawn(2, shown())).toEqual({ parts: [["The bank, after tax", 0.045], ["Its owners", 0.12], ["Both together", 0.108]], said: "About 16% of what it's worth is owed to the bank, so together they want 10.8% a year. The riskier it looks, the more they want." });
    expect(drawn(2, shown({ debt: 0 }))).toEqual({ parts: [["Its owners", 0.12]], said: "It owes nothing, so it's what the owners want: 12% a year. The riskier it looks, the more they want." });
    expect(drawn(2, shown({ debt: 9000 }))?.said).toBe("It owes more than it's worth. Together, they'd still want 8.3% a year. The riskier it looks, the more they want.");
  });
  it("show a range, as rounded as it's said", () => {
    expect(drawn(3, shown())).toEqual({
      parts: [["If people want 11.8%", 950000], ["If people want 10.8%", 1100000], ["If people want 9.8%", 1300000]],
      said: "Somewhere between $950,000 and $1.3 million, on these guesses. Change a guess and the whole range moves.",
    });
  });
});

describe("a picture of somebody's own business", () => {
  it("grows with their answers, and takes nothing off before they've said so", () => {
    expect(drawn(0, shown({}, ["place", "sales"]))).toEqual({ parts: [["Sales", 600000]], said: "Out of $600,000 in sales, $600,000 is left so far." });
    expect(drawn(0, shown({}, ["place", "sales", "costs"]))?.said).toBe("Out of $600,000 in sales, $172,000 is left so far.");
    expect(drawn(0, shown({ revenue: 0 }))).toBeNull();
  });
  it("draws the sales alone while nothing comes off them, because steps of nothing have no height", () => {
    const free = { operatingExpenses: 0, taxRate: 0, equipmentSpending: 0, workingCapitalIncrease: 0 };
    for (const s of [shown({}, ["place", "sales"]), shown(free)]) expect(pictureFor(0, s)?.view.kind).toBe("bars");
    expect(drawn(0, shown(free))?.said).toBe("Out of $600,000 in sales, $600,000 is left at the end of the year.");
    expect(pictureFor(0, shown({}, ["place", "sales", "costs"]))?.view.kind).toBe("bridge");
  });
  it("leaves out what's nothing, and adds a one-time cost only if it comes back every year", () => {
    expect(drawn(0, shown({ workingCapitalIncrease: 0 }))?.parts.map(([label]) => label)).not.toContain("Tied up");
    expect(drawn(0, shown({ includeUnusualExpense: true }))?.parts[2]).toEqual(["One-time cost", -15000]);
  });
  it("says so plainly when there isn't enough", () => {
    expect(drawn(0, shown({ operatingExpenses: 700 }))?.said).toBe("At the end of the year it's $142,000 short. Somebody has to put that in.");
    expect(drawn(3, shown({ debt: 9000 }))?.said).toBe("On these guesses it owes more than it's worth, so nothing is left for its owners.");
    expect(drawn(3, shown({ debt: 1700 }))?.said).toBe("Somewhere between nothing and $610,000, on these guesses. What it owes takes the rest.");
    expect(drawn(3, shown({ laterYears: [{ ...CLINIC.laterYears[0], margin: -20 }, { ...CLINIC.laterYears[1], margin: -20 }] }))?.said).toBe("On these guesses it uses up more cash than it makes, so there's nothing here to pay for yet.");
  });
  it("has no range when it would grow faster forever than people want back", () => {
    expect(drawn(3, shown({ stableGrowth: 12 }))).toBeNull();
    // At the lowest return only, growth has caught up. The other two still have an answer.
    expect(drawn(3, shown({ stableGrowth: 11.5 }))?.parts).toHaveLength(2);
  });
});

describe("the sums underneath", () => {
  it("add up, line by line", () => {
    const s = shown();
    const lines = yearLines(s.result);
    const of = (label: string) => lines.find((l) => l.label === label)!.amounts;
    for (const n of [0, 1, 2]) {
      expect(of("Sales")[n] + of("Running costs")[n] + of("Wear and tear")[n]).toBeCloseTo(of("Profit before tax")[n]);
      expect(of("Profit before tax")[n] + of("Tax")[n] + of("Wear and tear, added back")[n] + of("New equipment")[n] + of("Extra money tied up")[n]).toBeCloseTo(of("Cash left over")[n]);
    }
    expect(of("Running costs")).toEqual([-428000, -449000, -470000].map((c) => expect.closeTo(c)));
    const [first, later, whole, spare, owes, owners] = addedUp(s).map((l) => l.amounts[0]);
    expect(first + later).toBeCloseTo(whole);
    expect(whole + spare + owes).toBeCloseTo(owners);
  });
  it("go into a file anybody can read", () => {
    const text = asText(shown());
    expect(text).toContain("What it's worth to its owners today: Somewhere between $950,000 and $1.3 million, on these guesses.");
    expect(text).toContain("Sales in a year: $600,000\nRunning costs: $428,000");
    expect(text).toContain("One-time cost: $15,000, left out");
    expect(text).toContain("Cash left over: $90,000, $96,000, $102,000");
    expect(text).toContain("If people want 10.8% a year: $1.1 million");
    expect(text).not.toMatch(/\*\*|undefined|NaN/);
  });
});
