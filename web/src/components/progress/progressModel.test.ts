import { describe, expect, it } from "vitest";
import { buildBriefs, buildCurriculum, buildMastery, CONCEPTS, concept, track } from "./progressFixtures";
import {
  classBars,
  conceptMapSummary,
  decisionBriefRows,
  hasStarted,
  ideasByClass,
  levelCounts,
  refreshRows,
} from "./progressModel";

describe("progressModel", () => {
  it("builds one bar per class in course order, clamped", () => {
    const bars = classBars(buildCurriculum([track(2, "Two", 9, 4), track(1, "One", 1, 4), track(3, "Three", 0, 0)]));
    expect(bars.map((bar) => [bar.number, bar.done, bar.total, bar.percent])).toEqual([
      [1, 1, 4, 25],
      [2, 4, 4, 100],
      [3, 0, 0, 0],
    ]);
  });

  it("groups ideas by class and marks classes with any progress as started", () => {
    const groups = ideasByClass([...CONCEPTS].reverse());
    expect(groups.map((group) => [group.number, group.ideas.length, group.started])).toEqual([
      [1, 3, true],
      [2, 1, false],
    ]);
    expect(groups[0].ideas[0]).toEqual({ key: "concept.cash_flow", name: "Cash flow", level: "introduced" });
  });

  it("counts each level, Mastered first", () => {
    expect(levelCounts(CONCEPTS)).toEqual([
      { level: "solid", count: 1 },
      { level: "working", count: 1 },
      { level: "introduced", count: 1 },
      { level: "unseen", count: 1 },
    ]);
  });

  it("knows when nothing has started", () => {
    expect(hasStarted(CONCEPTS)).toBe(true);
    expect(hasStarted([concept("concept.x", "X", 1, "One", "unseen")])).toBe(false);
  });

  it("keeps only plain fields for the refresh list", () => {
    expect(refreshRows(buildMastery())).toEqual([
      { key: "concept.income_statement", name: "The income statement", classNumber: 1, lessonId: "session.1_1_intro" },
    ]);
  });

  it("summarizes live Concept Map mastery counts without raw scores or dates", () => {
    expect(conceptMapSummary(buildMastery())).toEqual({
      totalIdeas: 4,
      mastered: 1,
      practicing: 1,
      newIdeas: 1,
      refreshCount: 1,
    });
  });

  it("shapes saved Decision Briefs in chronological order with plain fields only", () => {
    const briefs = buildBriefs({
      anchor_company: {
        user_id: "u1",
        ticker: "COST",
        selected_at: "2026-03-01T10:00:00Z",
        updated_at: "2026-03-01T10:00:00Z",
      },
      briefs: [
        {
          brief_id: "brief.cost_1_1",
          user_id: "u1",
          lab_id: "lab.1_1",
          class_number: 1,
          ticker: "COST",
          peer_ticker: "NVDA",
          verdict: {
            primary_call: "Cash-Backed",
            secondary_call: null,
            is_baseline_snapshot: false,
          },
          evidence_pills: [
            { label: "Operating Cash Flow", computed_path: "/computed/ocf", formatted_value: "$11.3B" },
          ],
          falsifier: "Cash flow falling below net income for a year.",
          trap_outcomes: [],
          revision_count: 0,
          created_at: "2026-03-01T10:00:00Z",
          updated_at: "2026-03-01T10:00:00Z",
        },
        {
          brief_id: "brief.cost_1_2",
          user_id: "u1",
          lab_id: "lab.1_2",
          class_number: 1,
          ticker: "COST",
          peer_ticker: "XOM",
          verdict: {
            primary_call: "Safe Cushion",
            secondary_call: "Watchlist",
            is_baseline_snapshot: true,
          },
          evidence_pills: [
            { label: "Adjusted ROIC", computed_path: "/computed/adjusted_roic", formatted_value: "24.1%" },
          ],
          falsifier: "Operating margin dropping under 2.5%.",
          trap_outcomes: [],
          revision_count: 1,
          created_at: "2026-03-15T10:00:00Z",
          updated_at: "2026-03-15T10:00:00Z",
        },
      ],
    });
    expect(decisionBriefRows(briefs)).toEqual([
      {
        key: "brief.cost_1_1",
        classNumber: 1,
        labTitle: "Lab 1.1: Follow the Cash — Profit vs. Bank Cash",
        ticker: "COST",
        peerTicker: "NVDA",
        primaryCall: "Cash-Backed",
        secondaryCall: null,
        evidencePills: [{ label: "Operating Cash Flow", value: "$11.3B" }],
        falsifier: "Cash flow falling below net income for a year.",
        isBaselineSnapshot: false,
        revisionCount: 0,
      },
      {
        key: "brief.cost_1_2",
        classNumber: 1,
        labTitle: "Lab 1.2: The Reality Check — Adjusted ROIC & Debt Safety",
        ticker: "COST",
        peerTicker: "XOM",
        primaryCall: "Safe Cushion",
        secondaryCall: "Watchlist",
        evidencePills: [{ label: "Adjusted ROIC", value: "24.1%" }],
        falsifier: "Operating margin dropping under 2.5%.",
        isBaselineSnapshot: true,
        revisionCount: 1,
      },
    ]);
  });
});
