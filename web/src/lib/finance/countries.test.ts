import { describe, expect, it } from "vitest";
import { COUNTRIES, findCountry, inWords } from "./countries";
import { COUNTRY_BENCHMARKS } from "./damodaranData";

/** Where his table spells a name differently. */
const HIS: Record<string, string> = { "Trinidad and Tobago": "Trinidad &' Tobago", "North Macedonia": "Macedonia", "Democratic Republic of Congo": "Congo (Democratic Republic of)" };

describe("what's usual in a country", () => {
  it.each(COUNTRIES)("$name has Prof. Damodaran's numbers and a real currency", ({ name, currency, extra, tax, inflation }) => {
    const his = COUNTRY_BENCHMARKS.find((c) => c.name === (HIS[name] ?? name));
    expect(his).toBeDefined();
    expect(extra).toBeCloseTo(his!.crp * 100, 1);
    expect(tax).toBeCloseTo(his!.corporateTaxRate * 100, 1);
    expect(inflation).toBeGreaterThan(0);
    expect(new Intl.DisplayNames(["en"], { type: "currency" }).of(currency)).not.toBe(currency);
  });

  it("lists each country once, in order", () => {
    const names = COUNTRIES.map((c) => c.name);
    expect(names).toEqual([...new Set(names)].sort((a, b) => a.localeCompare(b)));
  });

  it("asks a safe loan to pay more where prices rise faster", () => {
    expect(findCountry("United States")?.safe).toBeCloseTo(3.95);
    expect(findCountry("India")?.safe).toBeCloseTo(5.71);
    expect(findCountry("Switzerland")?.safe).toBeCloseTo(2.39);
    expect(findCountry("Atlantis")).toBeNull();
  });

  it("reads right inside a sentence", () => {
    expect(["India", "Netherlands", "United Kingdom"].map(inWords)).toEqual(["India", "the Netherlands", "the United Kingdom"]);
  });
});
