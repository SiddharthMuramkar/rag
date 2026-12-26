import { describe, expect, it } from "vitest";
import type { Blank } from "@/components/value/asking";
import { answerTo } from "@/components/value/asking";
import { plainly } from "@/components/value/pictures";
import { COMPANY_QUESTIONS, WORKBOOK as W, type CompanyQuestionId } from "@/copy/workbook";
import { evaluateFcffModel, type FcffInputs } from "@/lib/finance/fcffValuator";
import { STARTING_COMPANIES } from "@/lib/finance/startingCompanies";
import { readScene, takeaway } from "@/lib/scene/state";
import { rangeOf, rangePicture, splitPicture, tenYearsPicture, type Worked } from "./pictures";
import { asSpreadsheet, fileNameFor } from "./saved";
import { atAverage, GROUPS, industryFor } from "./settings";
import { likeEachOther, writingFor } from "./writing";

const [almarai, software, household, blank] = STARTING_COMPANIES.map((c) => c.inputs);
const worked = (company: FcffInputs): Worked => ({ company, output: evaluateFcffModel(company), writing: writingFor(company.currencySymbol) });
const SETTINGS = GROUPS.flatMap((g) => g.settings);
const setting = (id: CompanyQuestionId) => SETTINGS.find((q) => q.id === id)!;
const said = (id: CompanyQuestionId, c: FcffInputs) => answerTo(setting(id), c, writingFor(c.currencySymbol), W.years as never);

describe("what the full version asks", () => {
  it("has words for every setting, and a setting for every word", () => {
    expect(SETTINGS.map((q) => q.id).sort()).toEqual(Object.keys(COMPANY_QUESTIONS).sort());
  });

  it("puts every number where it reads it from, and touches nothing else", () => {
    const blanks = SETTINGS.flatMap((q) => q.blanks ?? []) as Array<Blank<FcffInputs>>;
    expect(blanks.length).toBeGreaterThan(30);
    for (const b of blanks) {
      const target = Math.min(Math.max(b.get(software) + 1, b.min), b.max);
      const next = b.set(software, target);
      expect(b.get(next), b.id).toBeCloseTo(target);
      for (const other of blanks) if (other.id !== b.id) expect(other.get(next), `${b.id} moved ${other.id}`).toBe(other.get(software));
    }
  });

  it("asks only what matters after another answer", () => {
    const shown = (c: FcffInputs) => SETTINGS.filter((q) => q.shown?.(c) ?? true).map((q) => q.id);
    expect(shown(almarai)).toContain("returnNow");
    expect(shown(almarai)).not.toContain("debtHow");
    expect(shown(household)).toEqual(expect.arrayContaining(["debtHow", "kind", "loanYears", "swing"]));
    expect(shown(household)).not.toEqual(expect.arrayContaining(["returnNow"]));
    expect(shown(household)).not.toContain("failShare");
    expect(shown({ ...household, overrides: { ...household.overrides, failureProbability: 0.1 } })).toEqual(expect.arrayContaining(["failWorth", "failShare"]));
  });

  it("says each answer in a few words, with the usual one named as usual", () => {
    expect(said("revenue", almarai)).toBe("SAR 21,765.4 million");
    expect(said("price", almarai)).toBe("SAR 72.28");
    expect(said("how", household)).toBe("7.38%, worked out");
    expect(said("growthLast", household)).toBe("4.3%, as usual");
    expect(said("returnLater", household)).toBe("8.53%, as usual");
    expect(said("newMoney", { ...household, overrides: { ...household.overrides, overrideTerminalWacc: true, terminalWacc: 0.09 } })).toBe("9%, as usual");
    expect(said("staff", software)).toBe("11.5 million");
    expect(said("marginYear", software)).toBe("Year 6");
  });

  it("can borrow its industry's averages", () => {
    const next = atAverage(blank);
    expect(next.cagr2To5).toBe(industryFor(blank).revGrowth);
    expect(next.targetMargin).toBe(industryFor(blank).operatingMargin);
    expect(next.revenues).toBe(blank.revenues);
  });
});

describe("what a share might be worth", () => {
  const range = (c: FcffInputs) => rangeOf(worked(c))!;
  const drawn = (c: FcffInputs) => { const w = worked(c); return rangePicture(w, range(c)); };
  const sentence = (c: FcffInputs) => { const s = drawn(c); return plainly(takeaway(s, readScene(s))); };

  it("is a range around their guesses, with today's price beside it and no verdict", () => {
    for (const { inputs } of STARTING_COMPANIES) {
      const { low, middle, high } = range(inputs);
      expect(low).toBeLessThan(middle);
      expect(high).toBeGreaterThan(middle);
      expect(middle).toBeCloseTo(evaluateFcffModel(inputs).estimatedValuePerShare);
      expect(sentence(inputs)).not.toMatch(/undervalued|overvalued|cheap|expensive|buy/i);
    }
    expect(sentence(household)).toMatch(/^Somewhere between \$\d+ and \$\d+ a share, on these guesses\. Today it sells for \$92\.$/);
  });

  it("leaves the price to the sentence when a line for it would flatten the bars", () => {
    expect(drawn(household).view).toMatchObject({ line: { value: "92" } });
    expect(drawn(almarai).view).toMatchObject({
      line: null,
      fmt: "n1",
      items: [
        expect.objectContaining({ label: "If you're too careful" }),
        expect.objectContaining({ label: "On your guesses" }),
        expect.objectContaining({ label: "If you're too hopeful" }),
      ],
    });
    expect(sentence(almarai)).toContain("Today it sells for SAR 72.28.");
    expect(sentence({ ...almarai, currentStockPrice: 0 })).not.toContain("Today");
  });

  it("says so when there's nothing left, and has no range when there's no answer", () => {
    expect(sentence({ ...almarai, cash: 0, crossHoldings: 0 })).toMatch(/^On these guesses it owes more than it's worth/);
    expect(rangeOf(worked({ ...almarai, overrides: { ...almarai.overrides, overrideTerminalGrowth: true, terminalGrowth: 0.2 } }))).toBeNull();
  });
});

describe("the other pictures", () => {
  it("walk from the business to its shareholders, and add up", () => {
    const scene = splitPicture(worked(almarai));
    const r = readScene(scene);
    if (scene.view.kind !== "bridge") throw new Error("not a bridge");
    const end = scene.view.moves.reduce((sum, m) => sum + r.num(m.value), r.num(scene.view.start.value));
    expect(end).toBeCloseTo(evaluateFcffModel(almarai).valueOfCommonEquity, 0);
    expect(scene.title).toContain("in millions of SAR");
    expect(plainly(takeaway(scene, r))).toBe("The business is worth about SAR 38 billion. Take off what isn't theirs, add what it holds, and about SAR 31 billion is left for its shareholders.");
    expect(splitPicture(worked(household)).title).not.toContain("millions");
  });

  it("show one bar for a company with nothing to take off or add", () => {
    const plain = { ...almarai, bookDebt: 0, minorityInterests: 0, cash: 0, crossHoldings: 0 };
    expect(evaluateFcffModel(plain).options.totalOptionValue).toBe(0);
    expect(splitPicture(worked(plain)).view).toMatchObject({ kind: "bars", items: [{ tone: "blue" }] });
  });

  it("show ten years of cash", () => {
    const scene = tenYearsPicture(worked(software));
    const r = readScene(scene);
    if (scene.view.kind !== "timeline") throw new Error("not a timeline");
    const { value } = scene.view;
    const years = evaluateFcffModel(software).projections;
    for (const y of years) expect(r.num(value, { i: y.year })).toBeCloseTo(y.fcff * 1e6, -1);
    expect(plainly(takeaway(scene, r))).toMatch(/^It goes from \$190 million in year 1 to \$3.4 billion in year 10\. About 66 cents of every dollar of value/);
  });
});

describe("the file to keep", () => {
  it("opens as a spreadsheet, with every year in it", () => {
    const rows = asSpreadsheet(worked({ ...almarai, companyName: 'Milk, "Butter" & Co' })).split("\n");
    expect(rows[0]).toBe('Company,"Milk, ""Butter"" & Co"');
    expect(rows).toContain('"A share, on these guesses",7.19');
    const head = rows.findIndex((r) => r.startsWith("Year,"));
    expect(rows.slice(head + 1, head + 12).map((r) => r.split(",")[0])).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "After that"]);
    expect(rows).toContain("Left for its shareholders,31015.53");
  });

  it("has a name taken from the company's", () => {
    expect([fileNameFor("Northstar Cloud"), fileNameFor("  "), fileNameFor("Café São Paulo!")]).toEqual(["northstar-cloud.csv", "company.csv", "café-são-paulo.csv"]);
  });
});

it("numbers in one table are all as exact as each other", () => {
  expect([5.02, 8, 11.3].map(likeEachOther(7.2))).toEqual(["5.0", "8.0", "11.3"]);
  expect([93.4, 100.8, -3].map(likeEachOther(100))).toEqual(["93", "101", "−3"]);
});
