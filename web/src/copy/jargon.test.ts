import { describe, expect, it } from "vitest";
import bannedJargon from "./bannedJargon.json";
import * as glassAssessment from "./glass/assessment";
import * as glassLabels from "./glass/labels";
import * as glassLanding from "./glass/landing";
import * as glassLesson from "./glass/lesson";
import * as glassLessons from "./glass/lessons";
import * as glassProgress from "./glass/progress";
import * as glassStrings from "./glass/strings";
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
    ["Calling look_up now", "tool-names"],
    ["work_out failed", "tool-names"],
    ["Reranking results", "rerank"],
    ["This scene shows WACC", "scene"],
    ["Open the sub-widget", "sub-widget"],
    ["Two subwidgets appear", "sub-widget"],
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
    ["Formula formula.wacc is unlocked", "raw-content-id"],
    ["Attempt fra.0123456789abcdef failed", "raw-content-id"],
    ["Saved widget sw.0123456789abcdef", "raw-content-id"],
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
    expect(ids("SCENES", COURSE_CONTENT_TIERS)).toEqual(["scene"]);
    expect(ids("SUB-WIDGET", COURSE_CONTENT_TIERS)).toEqual(["sub-widget"]);
  });

  it("respects word boundaries", () => {
    expect(ids("average, drag, storage, ragged", COURSE_CONTENT_TIERS)).toEqual([]);
    expect(ids("corporate bonds and corporations", COURSE_CONTENT_TIERS)).toEqual([]);
    expect(ids("scenario, scenery", COURSE_CONTENT_TIERS)).toEqual([]);
  });

  it("does not flag normal finance prose or canonical widget copy", () => {
    const prose = [
      "The project beat the hurdle rate by 2%.",
      "Free cash flow to the firm is $2.529 million this year.",
      "The ratio is 10/50, or 20%.",
      "Each session of class ends with a short review.",
      "The tax rate is 25.5% and the price is $12.50.",
      "Use the income statement and the balance sheet.",
      "Move the slider in this widget or try live widgets.",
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
      "Open every lesson",
      "Something went wrong. Please try again.",
      "We couldn't reach the lesson service. Please try again in a moment.",
      "Ends with a short test",
      "You passed",
      "Not yet",
      "Widget",
      "Saved widgets",
      "Move the numbers in this live widget.",
    ];
    for (const text of copy) {
      expect(findJargon(text, CHROME_TIERS), text).toEqual([]);
    }
  });
});

describe("hits", () => {
  it("returns every match with its tier, exact text and a one-line snippet", () => {
    const text = `${"x".repeat(50)}\n  the SCENE and   two sessions  ${"y".repeat(50)}`;
    const hits = findJargon(text, CHROME_TIERS);
    expect(hits.map((hit) => [hit.tier, hit.id, hit.match])).toEqual([
      ["system", "scene", "SCENE"],
      ["chrome", "session", "sessions"],
    ]);
    expect(hits[0].text.startsWith("…")).toBe(true);
    expect(hits[0].text.endsWith("…")).toBe(true);
    expect(hits[0].text).not.toMatch(/\s{2,}|\n/);
  });

  it("returns nothing for empty text or no tiers", () => {
    expect(findJargon("", CHROME_TIERS)).toEqual([]);
    expect(findJargon("scene", [])).toEqual([]);
    expect(hasJargon("scene", COURSE_CONTENT_TIERS)).toBe(true);
    expect(hasJargon("widget", CHROME_TIERS)).toBe(false);
    expect(hasJargon("cash flow", CHROME_TIERS)).toBe(false);
  });

  it("is stable across calls (global regex state is not leaked)", () => {
    expect(ids("scene scene")).toEqual(["scene", "scene"]);
    expect(ids("scene scene")).toEqual(["scene", "scene"]);
  });

  it("formats a hit for error messages", () => {
    const [hit] = findJargon("Next session", CHROME_TIERS);
    expect(formatJargonHit(hit)).toBe('[chrome:session] "session": "Next session"');
    expect(formatJargonHit(hit, "<button>")).toBe(
      '[chrome:session] "session" in <button>: "Next session"',
    );
  });
});

describe("copy/glass/ zero-jargon audit", () => {
  const GLASS_MODULES = {
    landing: glassLanding,
    lessons: glassLessons,
    lesson: glassLesson,
    progress: glassProgress,
    assessment: glassAssessment,
    labels: glassLabels,
    strings: glassStrings,
  } as const;

  const SAMPLE_ARGS: Readonly<Record<string, readonly (readonly unknown[])[]>> = {
    "landing.HERO.browseCta": [[163]],
    "landing.HERO.scopeParts": [[{ tracks: 7, lessons: 163, tests: 163 }]],
    "landing.HERO.scope": [[{ tracks: 7, lessons: 163, tests: 163 }]],
    "landing.COURSE.intro": [[7, 163]],
    "landing.COURSE.exploreAll": [[163]],
    "landing.COURSE.viewClass": [[1], [24]],
    "landing.COURSE.counts": [
      [1, 0],
      [1, 1],
      [24, 24],
    ],
    "landing.faqItems": [[{ tracks: 7, lessons: 163, tests: 163 }]],
    "lessons.classDescription": [["track.1_accounting"], ["track.unknown"]],
    "lessons.lessonsDone": [
      [1, 1],
      [4, 12],
    ],
    "lessons.opensAfter": [["Income Statements"]],
    "lesson.VISUAL_HISTORY.toggleLabel": [[3]],
    "lesson.nextLessonLabel": [["Balance Sheets"]],
    "lesson.lockedAfter": [["Income Statements"]],
    "progress.classLabel": [[3]],
    "progress.lessonsDone": [
      [1, 1],
      [4, 12],
    ],
    "progress.bestScore": [["80%"]],
    "progress.lastScore": [["65%"]],
    "progress.scoreOf": [
      [7, 10],
      [7, null],
    ],
    "progress.triesLabel": [[1], [2]],
    "progress.revisionsLabel": [[0], [1], [2]],
    "assessment.questionOf": [[2, 5]],
    "assessment.questionNavLabel": [
      [2, true, false],
      [3, false, true],
    ],
    "assessment.unitPlaceholder": [["%"], [null]],
    "assessment.classLabUnlockBadge": [[4]],
    "assessment.classLabUnlockNote": [[4]],
    "labels.masteryLabel": [["unseen"], ["introduced"], ["working"], ["solid"]],
    "labels.lessonStatusLabel": [["done"], ["next"], ["locked"]],
    "labels.lessonStatusOf": [
      [{ completed: true, unlocked: true }],
      [{ completed: false, unlocked: true }],
      [{ completed: false, unlocked: false }],
    ],
    "labels.testOutcomeLabel": [[true], [false]],
    "strings.stepOf": [[2, 3]],
  };

  function collectStrings(
    value: unknown,
    path: string,
    out: Array<{ path: string; text: string }>,
    missingFns: string[],
  ): void {
    if (typeof value === "string") {
      out.push({ path, text: value });
      return;
    }
    if (typeof value === "function") {
      const argSets = SAMPLE_ARGS[path];
      if (!argSets) {
        missingFns.push(path);
        return;
      }
      argSets.forEach((args, index) => {
        const result = (value as (...a: unknown[]) => unknown)(...args);
        collectStrings(result, `${path}(#${index})`, out, missingFns);
      });
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((item, index) => collectStrings(item, `${path}[${index}]`, out, missingFns));
      return;
    }
    if (value !== null && typeof value === "object") {
      for (const [key, nested] of Object.entries(value)) {
        collectStrings(nested, `${path}.${key}`, out, missingFns);
      }
    }
  }

  it("audits every exported string and function output across web/src/copy/glass/*", () => {
    const collected: Array<{ path: string; text: string }> = [];
    const missingFns: string[] = [];

    for (const [moduleName, mod] of Object.entries(GLASS_MODULES)) {
      collectStrings(mod, moduleName, collected, missingFns);
    }

    expect(missingFns, `Add SAMPLE_ARGS for: ${missingFns.join(", ")}`).toEqual([]);
    expect(collected.length).toBeGreaterThan(150);

    for (const { path, text } of collected) {
      const hits = findJargon(text, CHROME_TIERS);
      expect(
        hits.map((hit) => formatJargonHit(hit, path)),
        `${path}: ${text}`,
      ).toEqual([]);
      expect(/\bStudio\b/.test(text), `capitalized Studio in ${path}: ${text}`).toBe(false);
      expect(/\b(136|681)\b/.test(text), `stale count in ${path}: ${text}`).toBe(false);
      expect(/\/map\b|concept map/i.test(text), `map reference in ${path}: ${text}`).toBe(false);
      expect(
        /\b(streaks?|badges?|leaderboards?|countdown)\b/i.test(text),
        `anti-requirement term in ${path}: ${text}`,
      ).toBe(false);
    }
  });

  it("preserves restored iconic copy, true curriculum counts, and omits Concept Map nav", () => {
    expect(glassLanding.HERO.title).toBe("Understand money, business, and value.");
    expect(glassLessons.LESSONS_PAGE.heroHeading).toBe("Your course journey");
    expect(glassLessons.JOURNEY_COPY.heading).toBe("Your course journey");
    expect(glassProgress.PROGRESS_COPY.title).toBe("Your progress");
    expect(glassProgress.PROGRESS_COPY.classesHeading).toBe("Your courses");
    expect("map" in glassStrings.NAV).toBe(false);

    expect(glassLanding.HERO.fullScope).toContain("7 courses");
    expect(glassLanding.HERO.fullScope).toContain("163 lessons of 3 steps");
    expect(glassLanding.HERO.fullScope).toContain("489 widgets of 16 kinds");
    expect(glassLanding.HERO.fullScope).toContain("163 short tests");
    expect(glassLanding.HERO.fullScope).toContain("815 questions");
    expect(glassLanding.HERO.fullScope).toContain("271");
  });
});
