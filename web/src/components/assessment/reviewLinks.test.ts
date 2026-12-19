import { describe, expect, it } from "vitest";
import {
  buildReviewLinks,
  dedupeReviewHandoffs,
  lessonHref,
  reviewHandoffHref,
  stepHref,
} from "./reviewLinks";
import { FAILED_RESULT, PASSED_RESULT } from "./testFixtures";

describe("reviewLinks", () => {
  it("builds lesson and step links with encoded ids", () => {
    expect(lessonHref("session.1 a")).toBe("/learn/session.1%20a");
    expect(stepHref("session.1", "beat.1&2")).toBe("/learn/session.1?beat=beat.1%262");
  });

  it("returns one link per gap, using the first step the grader picked", () => {
    const links = buildReviewLinks({
      session_id: "session.3_3_wacc",
      concept_breakdown: [
        { concept_id: "concept.a", status: "solid", summary: "You have A.", remediation_beat_ids: [] },
        { concept_id: "concept.b", status: "gap", summary: "Not yet B.", remediation_beat_ids: ["beat.b1", "beat.b2"] },
        { concept_id: "concept.c", status: "gap", summary: "Not yet C.", remediation_beat_ids: [] },
      ],
    });
    expect(links).toEqual([
      { key: "concept.b", summary: "Not yet B.", href: "/learn/session.3_3_wacc?beat=beat.b1", toStep: true },
      { key: "concept.c", summary: "Not yet C.", href: "/learn/session.3_3_wacc", toStep: false },
    ]);
  });

  it("returns nothing when every topic is solid", () => {
    expect(buildReviewLinks(PASSED_RESULT)).toEqual([]);
    expect(buildReviewLinks(FAILED_RESULT)).toHaveLength(1);
  });

  it("deduplicates repeated summaries across concepts", () => {
    const links = buildReviewLinks({
      session_id: "session.1_01",
      concept_breakdown: [
        { concept_id: "concept.a", status: "gap", summary: "Revisit Balance Sheet.", remediation_beat_ids: ["beat.1"] },
        { concept_id: "concept.b", status: "gap", summary: "  revisit balance sheet. ", remediation_beat_ids: ["beat.2"] },
      ],
    });
    expect(links).toEqual([
      { key: "concept.a", summary: "Revisit Balance Sheet.", href: "/learn/session.1_01?beat=beat.1", toStep: true },
    ]);
  });

  it("builds answer-key-free tutor handoff links with concept, rung, and optional step", () => {
    const v2Href = reviewHandoffHref({
      item_id: "item.1",
      concept_id: "concept.income_statement_basics",
      concept_title: "Income Statement Basics",
      target_session_id: "session.1_02_income_statements",
      target_session_title: "Income Statements",
      target_rung: 2,
      target_beat_id: null,
      is_earlier_lesson: true,
      summary: "Revisit operating expenses.",
    });
    expect(v2Href).toBe(
      "/learn/session.1_02_income_statements?concept=concept.income_statement_basics&rung=2",
    );

    const v1Href = reviewHandoffHref({
      item_id: "item.2",
      concept_id: "concept.wacc",
      concept_title: "WACC",
      target_session_id: "session.3_3_wacc",
      target_session_title: "WACC",
      target_rung: 2,
      target_beat_id: "beat.3_3_03_wacc",
      is_earlier_lesson: false,
      summary: "Revisit WACC weights.",
    });
    expect(v1Href).toBe(
      "/learn/session.3_3_wacc?concept=concept.wacc&rung=2&beat=beat.3_3_03_wacc",
    );
  });

  it("deduplicates tutor handoffs by target lesson and concept", () => {
    const base = {
      concept_id: "concept.wacc",
      concept_title: "WACC",
      target_session_id: "session.3_3_wacc",
      target_session_title: "WACC",
      target_rung: 2 as const,
      target_beat_id: null,
      is_earlier_lesson: false,
      summary: "Revisit WACC weights.",
    };
    const deduped = dedupeReviewHandoffs([
      { ...base, item_id: "item.1" },
      { ...base, item_id: "item.2" },
    ]);
    expect(deduped).toHaveLength(1);
    expect(deduped[0].item_id).toBe("item.1");
  });
});
