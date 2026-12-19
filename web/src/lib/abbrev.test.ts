import { describe, expect, it } from "vitest";
import { CHROME_TIERS, findJargon } from "@/copy/jargon";
import {
  PLAIN_ENGLISH_GLOSSARY,
  expandAbbreviation,
  humanizePathLabel,
  tokenizeTextWithAbbrevs,
} from "./abbrev";

describe("plain-English abbreviation helper (abbrev.ts)", () => {
  it("expands core Class 1 and corporate finance abbreviations in plain English", () => {
    expect(expandAbbreviation("EBIT")).toContain("Operating");
    expect(expandAbbreviation("EBITDA")).toContain("Depreciation");
    expect(expandAbbreviation("WACC")).toContain("Cost of Capital");
    expect(expandAbbreviation("ROIC")).toContain("Invested Capital");
    expect(expandAbbreviation("OCF")).toContain("Operating Cash Flow");
    expect(expandAbbreviation("FCF")).toContain("Free Cash Flow");
    expect(expandAbbreviation("SBC")).toContain("Stock-Based Compensation");
    expect(expandAbbreviation("10-K")).toContain("Annual");
    expect(expandAbbreviation("ASC 842")).toContain("lease");
    expect(expandAbbreviation("NONEXISTENT")).toBeNull();
  });

  it("tokenizes text with whole-token boundaries without matching inside ordinary words", () => {
    const segments = tokenizeTextWithAbbrevs(
      "Revenue grew while EBIT and EV/EBITDA improved vs previous EV levels.",
    );

    const abbrevs = segments
      .filter((s) => s.kind === "abbrev")
      .map((s) => s.term);

    expect(abbrevs).toEqual(["EBIT", "EV/EBITDA", "EV"]);

    // Confirm 'EV' did not match inside 'Revenue' or 'previous'
    expect(segments[0]).toEqual({ kind: "text", text: "Revenue grew while " });
  });

  it("handles multi-word and punctuation-bearing acronyms like ASC 842, D&A, PP&E, and 10-K", () => {
    const segments = tokenizeTextWithAbbrevs("Per ASC 842 in the 10-K, PP&E and D&A shift.");
    const terms = segments.filter((s) => s.kind === "abbrev").map((s) => s.term);
    expect(terms).toEqual(["ASC 842", "10-K", "PP&E", "D&A"]);
  });

  it("returns an empty array for empty text and a single text token when no acronyms appear", () => {
    expect(tokenizeTextWithAbbrevs("")).toEqual([]);
    expect(tokenizeTextWithAbbrevs("Cash collected from patients")).toEqual([
      { kind: "text", text: "Cash collected from patients" },
    ]);
  });

  it("humanizes RFC 6901 data paths into plain-English labels without snake_case", () => {
    expect(humanizePathLabel("/computed/operating_cash_flow")).toBe("Operating Cash Flow");
    expect(humanizePathLabel("/computed/roic_pct")).toBe("ROIC (%)");
    expect(humanizePathLabel("/computed/ebitda_margin_pct")).toBe("EBITDA Margin (%)");
    expect(humanizePathLabel("/computed/net_debt_to_ebitda")).toBe("Net Debt to EBITDA");
    expect(humanizePathLabel("/computed/fcff_usd")).toBe("FCFF ($)");
    expect(humanizePathLabel("/computed/d~1e_ratio")).toBe("D/E Ratio");
  });

  it("keeps every glossary expansion free of banned system and chrome jargon", () => {
    for (const [term, expansion] of Object.entries(PLAIN_ENGLISH_GLOSSARY)) {
      const hits = findJargon(expansion, CHROME_TIERS);
      expect(hits, `Banned jargon in expansion for ${term}: ${expansion}`).toEqual([]);
    }
  });
});
