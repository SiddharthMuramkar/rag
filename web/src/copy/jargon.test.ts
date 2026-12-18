import { describe, expect, it } from "vitest";
import bannedJargon from "./bannedJargon.json";
import {
  CHROME_TIERS,
  COURSE_CONTENT_TIERS,
  compileJargonPattern,
  findJargon,
  formatJargonHit,
  hasJargon,
  jargonRules,
  JARGON_LIST_VERSION,
  type JargonTier,
} from "./jargon";

function ids(text: string, tiers: readonly JargonTier[] = CHROME_TIERS): string[] {
  return findJargon(text, tiers).map((hit) => hit.id);
}

describe("bannedJargon.json", () => {
  it("has a version and both tiers with unique ids", () => {
    expect(JARGON_LIST_VERSION).toBe(1);
    const all = [...bannedJargon.tiers.system, ...bannedJargon.tiers.chrome];
    expect(bannedJargon.tiers.system.length).toBeGreaterThan(0);
    expect(bannedJargon.tiers.chrome.length).toBeGreaterThan(0);
    expect(new Set(all.map((rule) => rule.id)).size).toBe(all.length);
  });

  it("only uses regex syntax that Python re compiles the same way", () => {
    const forbidden = [/\(\?<[=!]/, /\(\?<[a-zA-Z]/, /\(\?P/, /\(\?[imsx]/, /\\p\{/, /\\k</];
    for (const rule of jargonRules(CHROME_TIERS)) {
      for (const pattern of forbidden) {
        expect(pattern.test(rule.pattern), `${rule.id}: ${rule.pattern}`).toBe(false);
      }
      expect(() => compileJargonPattern(rule.pattern, rule.caseSensitive)).not.toThrow();
      expect(rule.why.trim().length).toBeGreaterThan(0);
    }
  });

  it("lists system rules before chrome rules and filters by tier", () => {
    const rules = jargonRules(["chrome", "system"]);
    expect(rules[0].tier).toBe("system");
    expect(rules.at(-1)?.tier).toBe("chrome");
    expect(jargonRules(COURSE_CONTENT_TIERS).every((rule) => rule.tier === "system")).toBe(true);
    expect(jargonRules().length).toBe(rules.length);
  });
});

describe("findJargon — system tier", () => {
  const banned: Array<[string, string]> = [
    ["Ask the patient tutor", "patient-tutor"],
    ["Validated by Pydantic", "pydantic"],
    ["Rendered with A2UI", "a2ui"],
    ["Answers come from the corpus", "corpus"],
    ["Showing 3 grounded chunks", "chunks"],
    ["chunk_id: 42", "chunk-id"],
    ["Embeddings are ready", "embedding"],
    ["Powered by RAG", "rag"],
    ["Two LLMs disagree", "llm"],
    ["Install the SDK", "sdk"],
    ["Calling retrieve_source now", "tool-names"],
    ["mount_widget failed", "tool-names"],
    ["TutorTurn received", "tutor-turn"],
    ["Reranking results", "rerank"],
    ["Open the live widget", "live-widgets"],
    ["This widget shows WACC", "widget"],
    ["The WACC engine says", "wacc-engine"],
    ["Confusion breaker armed", "confusion-breaker"],
    ["Start uvicorn first", "uvicorn"],
    ["ragbot backend", "ragbot"],
    ["Sign in with WorkOS", "workos"],
    ["Set WORKOS_CLIENT_ID", "workos-env"],
    ["call_id abc", "call-id"],
    ["Below the relevance floor", "relevance-floor"],
    ["Enter to send", "enter-to-send"],
    ["Split 40%", "split-percent"],
    ["Cost $0.0012", "cost-telemetry"],
    ["Total $12.34567", "cost-telemetry"],
    ["Open session.1_02_income_statements", "raw-content-id"],
    ["track.1_accounting is done", "raw-content-id"],
    ["Attempt asmt.0123456789abcdef", "raw-content-id"],
    ["Concept concept.wacc", "raw-content-id"],
  ];

  it.each(banned)("flags %j as %s", (text, id) => {
    expect(ids(text, COURSE_CONTENT_TIERS)).toContain(id);
  });

  it("is case-sensitive for RAG, LLM, SDK and WORKOS_ env names", () => {
    expect(ids("rag rug and rag-tag", COURSE_CONTENT_TIERS)).not.toContain("rag");
    expect(ids("an llm", COURSE_CONTENT_TIERS)).not.toContain("llm");
    expect(ids("the sdk", COURSE_CONTENT_TIERS)).not.toContain("sdk");
    expect(ids("workos_client_id", COURSE_CONTENT_TIERS)).not.toContain("workos-env");
  });

  it("is case-insensitive for ordinary terms", () => {
    expect(ids("PYDANTIC", COURSE_CONTENT_TIERS)).toEqual(["pydantic"]);
    expect(ids("WIDGETS", COURSE_CONTENT_TIERS)).toEqual(["widget"]);
  });

  it("respects word boundaries", () => {
    expect(ids("average, drag, storage, ragged", COURSE_CONTENT_TIERS)).toEqual([]);
    expect(ids("corporate bonds and corporations", COURSE_CONTENT_TIERS)).toEqual([]);
    expect(ids("gadgetry, widgetry", COURSE_CONTENT_TIERS)).toEqual([]);
  });

  it("does not flag normal finance prose", () => {
    const prose = [
      "The project beat the hurdle rate by 2%.",
      "Free cash flow to the firm is $2.529 million this year.",
      "The ratio is 10/50, or 20%.",
      "Each session of class ends with a short review.",
      "The tax rate is 25.5% and the price is $12.50.",
      "Use the income statement and the balance sheet.",
    ];
    for (const text of prose) {
      expect(findJargon(text, COURSE_CONTENT_TIERS), text).toEqual([]);
    }
  });
});

describe("findJargon — chrome tier", () => {
  const chromeOnly: Array<[string, string]> = [
    ["Valuation Studio", "studio"],
    ["Beat 3", "beat"],
    ["Next session", "session"],
    ["Certified", "certified"],
    ["Remediation plan", "remediation"],
    ["Isolated test", "isolated"],
    ["Frozen record", "frozen"],
    ["Attempt ledger", "ledger"],
    ["Mastery decays", "decay"],
    ["Telemetry", "telemetry"],
    ["Mastery gate", "mastery-gate"],
    ["This lesson is gated", "mastery-gate"],
    ["Evidence-backed progress", "evidence-backed"],
    ["income_statement", "snake-case"],
    ["Turn 4", "turn-n"],
    ["Raw JSON", "json"],
    ["API error", "api"],
    ["Post-class test", "post-class"],
    ["40/60", "ratio-readout"],
    ["Readiness check", "readiness"],
  ];

  it.each(chromeOnly)("flags %j as %s in chrome but not in course content", (text, id) => {
    expect(ids(text, CHROME_TIERS)).toContain(id);
    expect(ids(text, COURSE_CONTENT_TIERS)).not.toContain(id);
  });

  it("keeps API case-sensitive and snake_case lowercase-only", () => {
    expect(ids("rapid apis", CHROME_TIERS)).not.toContain("api");
    expect(ids("Income_Statement", CHROME_TIERS)).not.toContain("snake-case");
    expect(ids("a_b", CHROME_TIERS)).not.toContain("snake-case");
  });

  it("allows plain chrome copy", () => {
    const copy = [
      "Lessons",
      "Progress",
      "Sign in",
      "Step 3 of 8",
      "Unlock all lessons",
      "Something went wrong. Please try again.",
      "We couldn't reach the lesson service. Please try again in a moment.",
      "Ends with a short test",
      "You passed",
      "Not yet",
    ];
    for (const text of copy) {
      expect(findJargon(text, CHROME_TIERS), text).toEqual([]);
    }
  });
});

describe("hits", () => {
  it("returns every match with its tier, exact text and a one-line snippet", () => {
    const text = `${"x".repeat(50)}\n  the WIDGET and   two sessions  ${"y".repeat(50)}`;
    const hits = findJargon(text, CHROME_TIERS);
    expect(hits.map((hit) => [hit.tier, hit.id, hit.match])).toEqual([
      ["system", "widget", "WIDGET"],
      ["chrome", "session", "sessions"],
    ]);
    expect(hits[0].text.startsWith("…")).toBe(true);
    expect(hits[0].text.endsWith("…")).toBe(true);
    expect(hits[0].text).not.toMatch(/\s{2,}|\n/);
  });

  it("returns nothing for empty text or no tiers", () => {
    expect(findJargon("", CHROME_TIERS)).toEqual([]);
    expect(findJargon("widget", [])).toEqual([]);
    expect(hasJargon("widget", COURSE_CONTENT_TIERS)).toBe(true);
    expect(hasJargon("cash flow", CHROME_TIERS)).toBe(false);
  });

  it("is stable across calls (global regex state is not leaked)", () => {
    expect(ids("widget widget")).toEqual(["widget", "widget"]);
    expect(ids("widget widget")).toEqual(["widget", "widget"]);
  });

  it("formats a hit for error messages", () => {
    const [hit] = findJargon("Next session", CHROME_TIERS);
    expect(formatJargonHit(hit)).toBe('[chrome:session] "session": "Next session"');
    expect(formatJargonHit(hit, "<button>")).toBe(
      '[chrome:session] "session" in <button>: "Next session"',
    );
  });
});
