import { describe, expect, it } from "vitest";
import type { ClassroomTurn } from "@/generated/classroom";
import type { SourceRef } from "@/generated/domain";
import {
  collectCitedSources,
  normalizeSourceRefs,
  sanitizeClientText,
} from "./citations";

function makeRef(over: Partial<SourceRef> = {}): SourceRef {
  return {
    chunk_id: "chunk.t1_lec_01",
    source_id: "src.t1_lec_01",
    source_kind: "lecture",
    title: "Accounting Foundations",
    locator: "Accounting 101 · Session 1",
    excerpt: null,
    ...over,
  };
}

function makeTurn(sources: SourceRef[]): Pick<ClassroomTurn, "sources"> {
  return { sources };
}

describe("sanitizeClientText", () => {
  it("strips YouTube URLs, repo paths, and video timestamps while keeping clean locators and prose", () => {
    expect(
      sanitizeClientText(
        "Session 13: Financing Weights · ~02:10-03:00 · https://youtu.be/Q8wKr1QDSwg?t=130",
      ),
    ).toBe("Session 13: Financing Weights");
    expect(
      sanitizeClientText(
        "prepared/text/04-Corporate-Finance-Online/slides/session13.md · Slide 6",
      ),
    ).toBe("Slide 6");
    expect(sanitizeClientText("Accounting 101 · 08:40")).toBe("Accounting 101");
    expect(sanitizeClientText("08:40")).toBe("");
    expect(sanitizeClientText("Watch [04:15] on https://www.youtube.com/watch?v=abc for details.")).toBe(
      "Watch on for details.",
    );
    expect(sanitizeClientText("Corporate Finance · Session 13")).toBe(
      "Corporate Finance · Session 13",
    );
  });
});

describe("normalizeSourceRefs and collectCitedSources", () => {
  it("produces deterministic non-index keys that match across turn and lesson lists without leaking chunk IDs", () => {
    const refA = makeRef({
      chunk_id: "chunk.t4_13_lec_01",
      source_id: "src.t4_13_lec",
      title: "Financing Weights & Cost of Capital",
      locator: "Corporate Finance · Session 13",
      excerpt: "Market values reflect what it costs to raise capital today.",
    });
    const refB = makeRef({
      chunk_id: "chunk.t4_13_sld_07",
      source_id: "src.t4_13_sld",
      source_kind: "slide",
      title: "Current Cost of Capital: Disney",
      locator: "Corporate Finance · Slide 7",
      excerpt: "Disney's cost of capital combines 8.52% equity and 2.40% after-tax debt.",
    });

    const fromSingleTurn = normalizeSourceRefs([refA]);
    const fromLesson = collectCitedSources([makeTurn([refA]), makeTurn([refB])]);
    const reNormalized = normalizeSourceRefs(fromLesson);

    expect(fromLesson.map((item) => item.title)).toEqual([
      "Current Cost of Capital: Disney",
      "Financing Weights & Cost of Capital",
    ]);
    expect(fromSingleTurn[0]?.key).toBe(fromLesson[1]?.key);
    expect(reNormalized[1]?.key).toBe(fromSingleTurn[0]?.key);

    const serialized = JSON.stringify(fromLesson);
    expect(serialized).not.toContain("chunk.t4_13");
    expect(serialized).not.toContain("src.t4_13");
  });

  it("drops excerpts on lab_guide sources and strips dirty text from legacy excerpts", () => {
    const normalized = normalizeSourceRefs([
      makeRef({
        chunk_id: "chunk.lg_pdf_01",
        source_kind: "lab_guide",
        title: "Valuation Tools Guide",
        locator: "Practice Guide · Page 1",
        excerpt: "Should never render for lab_guide.",
      }),
      makeRef({
        chunk_id: "chunk.t1_sht_01",
        source_kind: "sheet",
        title: "Coca-Cola Income Statement",
        locator: "Accounting 101 · Company financial statement",
        excerpt: "Operating income is $11.3B (~01:20).",
      }),
    ]);

    expect(normalized[0]?.excerpt).toBeNull();
    expect(normalized[1]?.excerpt).toBe("Operating income is $11.3B.");
  });

  it("deduplicates mixed raw SourceRef and pre-normalized entries when chunk_id is absent", () => {
    const normalized = normalizeSourceRefs([
      makeRef({
        chunk_id: "",
        source_id: "src.1",
        source_kind: "lecture",
        title: "Riskless Rates",
        locator: "Finance Foundations · Session 2",
      }),
      {
        key: "manual-1",
        sourceKind: "lecture",
        title: "Riskless Rates",
        locator: "Finance Foundations · Session 2",
      },
    ]);

    expect(normalized).toHaveLength(1);
    expect(normalized[0]?.key).toBe("lecture::Riskless Rates::Finance Foundations · Session 2");
  });
});
