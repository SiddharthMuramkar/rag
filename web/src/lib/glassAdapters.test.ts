import { describe, expect, it } from "vitest";
import { LAB_TITLES } from "@/copy/lessons";
import type {
  CurriculumOverviewResponse,
  LabMilestoneOverview,
  LegacyHistory,
  MasteryOverviewResponse,
  SessionOverview,
} from "@/generated/api";
import type { DecisionBrief } from "@/generated/domain";
import { COURSE_CATALOG } from "@/lib/curriculum/courseCatalog";
import { OWN_VALUATION_INPUTS, type GuidedValuationInputs } from "@/lib/finance/guidedValuation";
import type { Outline } from "@/lib/findLessons";
import { lessonSlug } from "@/lib/links";
import {
  STEPS_PER_LESSON,
  buildProgressViewModel,
  isBoolean,
  isForecastAssumptions,
  isGuidedValuationInputs,
  isLabOptional,
  isLegacyAttempt,
  isLegacyHistory,
  isLegacyLesson,
  isNonNegativeInt,
  isNumber,
  isRecord,
  isString,
  keptStepFromWork,
  labTitleFor,
  parseGuidedValuationDraft,
  parseLegacyHistory,
  parseStoredJson,
  parseStoredJsonOrDefault,
  sessionProgressSummary,
  stepFromBeatId,
  toOptionalLabPresentation,
} from "./glassAdapters";

function makeSessionOverview(overrides: Partial<SessionOverview> = {}): SessionOverview {
  return {
    session: {
      session_id: "session.1_01_financial_statements_overview",
      track_id: "track.1_accounting",
      module_id: "module.1_01",
      order: 1,
      name: "The Three Statements",
      title: "The Three Financial Statements",
      summary: "How the income statement, balance sheet, and cash flow statement fit together.",
      lesson_id: "1_01_financial_statements_overview",
      objective_ids: ["obj.1"],
      has_test: true,
    },
    unlocked: true,
    started: false,
    completed: false,
    completed_at: null,
    locked_reason: null,
    current_beat_id: null,
    in_progress_assessment_id: null,
    assessment_passed: null,
    ...overrides,
  };
}

function makeLabMilestone(overrides: Partial<LabMilestoneOverview> = {}): LabMilestoneOverview {
  return {
    lab_id: "lab.1_1",
    track_id: "track.1_accounting",
    class_number: 1,
    after_session_id: "session.1_11_ratios",
    title: "Fallback Lab Title",
    summary: "Check real company statements.",
    enabled: true,
    unlocked: true,
    completed: false,
    locked_reason: null,
    ...overrides,
  };
}

function makeBrief(overrides: Partial<DecisionBrief> = {}): DecisionBrief {
  return {
    brief_id: "brief.1",
    user_id: "user.1",
    lab_id: "lab.1_1",
    class_number: 1,
    ticker: "COST",
    peer_ticker: "WMT",
    verdict: {
      primary_call: "Strong cash conversion",
      secondary_call: "Thin but steady margins",
      is_baseline_snapshot: false,
    },
    evidence_pills: [
      {
        label: "Operating margin",
        computed_path: "/computed/operating_margin",
        formatted_value: "3.6%",
      },
    ],
    falsifier: "Membership renewal drops below 85%.",
    trap_outcomes: [],
    revision_count: 1,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-02T00:00:00Z",
    ...overrides,
  };
}

describe("primitive guards and parseStoredJson", () => {
  it("validates primitives strictly without accepting NaN, Infinity, or arrays as records", () => {
    expect(isRecord({ a: 1 })).toBe(true);
    expect(isRecord(null)).toBe(false);
    expect(isRecord([])).toBe(false);
    expect(isRecord("x")).toBe(false);

    expect(isString("ok")).toBe(true);
    expect(isString(1)).toBe(false);

    expect(isNumber(0)).toBe(true);
    expect(isNumber(-3.14)).toBe(true);
    expect(isNumber(Number.NaN)).toBe(false);
    expect(isNumber(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isNumber("42")).toBe(false);

    expect(isBoolean(true)).toBe(true);
    expect(isBoolean(false)).toBe(true);
    expect(isBoolean(0)).toBe(false);

    expect(isNonNegativeInt(0)).toBe(true);
    expect(isNonNegativeInt(5)).toBe(true);
    expect(isNonNegativeInt(-1)).toBe(false);
    expect(isNonNegativeInt(1.5)).toBe(false);
  });

  it("parses and validates stored JSON safely with null or fallback on failure", () => {
    const isCount = (v: unknown): v is { count: number } =>
      isRecord(v) && isNonNegativeInt(v.count);

    expect(parseStoredJson('{"count":3}', isCount)).toEqual({ count: 3 });
    expect(parseStoredJson('{"count":-1}', isCount)).toBeNull();
    expect(parseStoredJson("{bad json", isCount)).toBeNull();
    expect(parseStoredJson(null, isCount)).toBeNull();
    expect(parseStoredJson(undefined, isCount)).toBeNull();

    expect(parseStoredJsonOrDefault("{bad", isCount, { count: 0 })).toEqual({ count: 0 });
    expect(parseStoredJsonOrDefault('{"count":7}', isCount, { count: 0 })).toEqual({ count: 7 });
  });
});

describe("HistoryView zero-zod validators", () => {
  const validHistory: LegacyHistory = {
    lessons: [
      {
        lesson_id: "lesson-1",
        title: "Accounting Basics",
        started: true,
        finished: true,
        mastered: true,
        attempts: 2,
        best_score: 0.9,
        last_score: 0.9,
      },
    ],
    attempts: [
      {
        lesson_id: "lesson-1",
        title: "Accounting Basics",
        assessment_id: "asmt-1",
        submitted_at: "2026-01-10T12:00:00Z",
        score: 4,
        max_score: 5,
        passed: true,
      },
    ],
    next_offset: 20,
  };

  it("accepts valid LegacyHistory payloads and rejects malformed ones", () => {
    expect(isLegacyLesson(validHistory.lessons[0])).toBe(true);
    expect(isLegacyAttempt(validHistory.attempts[0])).toBe(true);
    expect(isLegacyHistory(validHistory)).toBe(true);
    expect(parseLegacyHistory(validHistory)).toEqual(validHistory);

    const nullFieldsHistory: LegacyHistory = {
      lessons: [{ ...validHistory.lessons[0]!, last_score: null }],
      attempts: [{ ...validHistory.attempts[0]!, score: null, max_score: null, passed: null }],
      next_offset: null,
    };
    expect(parseLegacyHistory(nullFieldsHistory)).toEqual(nullFieldsHistory);

    expect(() =>
      parseLegacyHistory({
        ...validHistory,
        lessons: [{ ...validHistory.lessons[0]!, attempts: -1 }],
      }),
    ).toThrow("Invalid history response payload.");

    expect(() =>
      parseLegacyHistory({
        ...validHistory,
        attempts: [{ ...validHistory.attempts[0]!, submitted_at: "not-a-date" }],
      }),
    ).toThrow("Invalid history response payload.");

    expect(() => parseLegacyHistory({ ...validHistory, next_offset: -5 })).toThrow();
  });
});

describe("GuidedValuator zero-zod validators", () => {
  it("validates GuidedValuationInputs and migrates legacy drafts without country", () => {
    expect(isForecastAssumptions(OWN_VALUATION_INPUTS.laterYears[0])).toBe(true);
    expect(isGuidedValuationInputs(OWN_VALUATION_INPUTS)).toBe(true);

    const custom: GuidedValuationInputs = {
      ...OWN_VALUATION_INPUTS,
      country: "India",
      currency: "INR",
      revenue: 500,
    };
    expect(parseGuidedValuationDraft(JSON.stringify(custom))).toEqual(custom);

    // Legacy draft missing `country` gets fallback.country
    const { country: _omitted, ...legacyWithoutCountry } = custom;
    void _omitted;
    expect(isGuidedValuationInputs(legacyWithoutCountry)).toBe(false);
    const migrated = parseGuidedValuationDraft(
      JSON.stringify(legacyWithoutCountry),
      OWN_VALUATION_INPUTS,
    );
    expect(migrated.country).toBe(OWN_VALUATION_INPUTS.country);
    expect(migrated.currency).toBe("INR");
    expect(migrated.revenue).toBe(500);
  });

  it("falls back cleanly on invalid JSON, currency, laterYears shape, or non-finite values", () => {
    expect(parseGuidedValuationDraft(null)).toBe(OWN_VALUATION_INPUTS);
    expect(parseGuidedValuationDraft("{broken")).toBe(OWN_VALUATION_INPUTS);
    expect(
      parseGuidedValuationDraft(JSON.stringify({ ...OWN_VALUATION_INPUTS, currency: "us dollars" })),
    ).toBe(OWN_VALUATION_INPUTS);
    expect(
      parseGuidedValuationDraft(
        JSON.stringify({
          ...OWN_VALUATION_INPUTS,
          laterYears: [OWN_VALUATION_INPUTS.laterYears[0]],
        }),
      ),
    ).toBe(OWN_VALUATION_INPUTS);
    expect(
      parseGuidedValuationDraft(JSON.stringify({ ...OWN_VALUATION_INPUTS, revenue: "100" })),
    ).toBe(OWN_VALUATION_INPUTS);
  });
});

describe("sessionProgressSummary and step helpers", () => {
  it("exposes STEPS_PER_LESSON = 3 and parses rung_1..3 beat ids", () => {
    expect(STEPS_PER_LESSON).toBe(3);
    expect(stepFromBeatId("beat.1_01.rung_1")).toBe(1);
    expect(stepFromBeatId("beat.1_01.rung_2")).toBe(2);
    expect(stepFromBeatId("beat.1_01.rung_3")).toBe(3);
    expect(stepFromBeatId("beat.1_01.rung_4")).toBeNull();
    expect(stepFromBeatId("beat.legacy_intro")).toBeNull();
    expect(stepFromBeatId(null)).toBeNull();
  });

  it("extracts keptStepFromWork for active and locally finished lessons", () => {
    expect(keptStepFromWork(null)).toBeUndefined();
    expect(keptStepFromWork({ place: 2, furthest: 2 })).toBe(2);
    expect(keptStepFromWork({ place: 1, furthest: 3 })).toBe(3);
    expect(keptStepFromWork({ place: 4, furthest: 3 })).toBe(4);
  });

  it("summarizes not-started, in-progress, locally-advanced, and completed lessons with hasTest: true", () => {
    const notStarted = sessionProgressSummary(makeSessionOverview());
    expect(notStarted).toEqual({
      totalSteps: 3,
      completedSteps: 0,
      currentStep: null,
      completed: false,
      inProgress: false,
      unlocked: true,
      hasTest: true,
      inProgressAssessmentId: null,
      assessmentPassed: null,
    });

    const backendStep2 = sessionProgressSummary(
      makeSessionOverview({
        started: true,
        current_beat_id: "beat.1_01.rung_2",
        in_progress_assessment_id: "asmt.1",
      }),
    );
    expect(backendStep2).toMatchObject({
      completedSteps: 1,
      currentStep: 2,
      completed: false,
      inProgress: true,
      hasTest: true,
      inProgressAssessmentId: "asmt.1",
    });

    // Local keptStep advances past backend step
    const locallyAhead = sessionProgressSummary(
      makeSessionOverview({ started: true, current_beat_id: "beat.1_01.rung_1" }),
      3,
    );
    expect(locallyAhead).toMatchObject({
      completedSteps: 2,
      currentStep: 3,
      completed: false,
      inProgress: true,
    });

    // Locally finished (keptStep = 4) marks lesson completed
    const locallyDone = sessionProgressSummary(makeSessionOverview({ started: false }), 4);
    expect(locallyDone).toMatchObject({
      completedSteps: 3,
      currentStep: null,
      completed: true,
      inProgress: false,
      hasTest: true,
    });

    // Backend completed wins even if keptStep is lower or invalid
    const backendDone = sessionProgressSummary(
      makeSessionOverview({ started: true, completed: true, assessment_passed: true }),
      1,
    );
    expect(backendDone).toMatchObject({
      completedSteps: 3,
      currentStep: null,
      completed: true,
      inProgress: false,
      assessmentPassed: true,
    });

    // Invalid keptStep values are safely ignored
    expect(sessionProgressSummary(makeSessionOverview(), 99)).toMatchObject({
      completedSteps: 0,
      currentStep: null,
      inProgress: false,
    });
  });
});

describe("optional lab adapters", () => {
  it("always marks labs as optional and never as a class gate, using LAB_TITLES", () => {
    const lab = makeLabMilestone({ lab_id: "lab.1_1", title: "Raw Title" });
    const expectedTitle = LAB_TITLES["lab.1_1"];
    expect(expectedTitle).toBe("Follow the cash: is this profit real?");
    expect(isLabOptional(lab)).toBe(true);
    expect(labTitleFor("lab.1_1")).toBe(expectedTitle);
    expect(labTitleFor(lab)).toBe(expectedTitle);
    expect(labTitleFor({ lab_id: "lab.99_custom", title: "Custom Lab" })).toBe("Custom Lab");
    expect(labTitleFor("lab.99_unknown")).toBe("Real-World Lab");

    expect(toOptionalLabPresentation(lab)).toEqual({
      labId: "lab.1_1",
      trackId: "track.1_accounting",
      classNumber: 1,
      afterSessionId: "session.1_11_ratios",
      title: expectedTitle,
      summary: "Check real company statements.",
      enabled: true,
      unlocked: true,
      completed: false,
      lockedReason: null,
      isOptional: true,
      isClassGate: false,
    });
  });
});

describe("buildProgressViewModel", () => {
  const c1Lessons = COURSE_CATALOG[0]!.lessons;
  const c2Lessons = COURSE_CATALOG[1]!.lessons;
  const l1 = c1Lessons[0]!;
  const l2 = c1Lessons[1]!;
  const l3 = c1Lessons[2]!;
  const s1 = c2Lessons[0]!;

  const curriculum: CurriculumOverviewResponse = {
    tracks: [
      {
        track: {
          track_id: "track.2_statistics",
          number: 2,
          title: "Statistics",
          purpose: "Data and probability",
          module_ids: ["module.2_01"],
        },
        labs: [],
        completed_count: 0,
        total_count: 1,
        unlocked: true,
        modules: [
          {
            module: {
              module_id: "module.2_01",
              track_id: "track.2_statistics",
              order: 1,
              title: "Averages",
              summary: "Describing data",
              session_ids: [s1.id],
            },
            sessions: [
              makeSessionOverview({
                session: {
                  session_id: s1.id,
                  track_id: "track.2_statistics",
                  module_id: "module.2_01",
                  order: 1,
                  name: s1.name,
                  title: s1.title,
                  summary: "Statistics summary",
                  lesson_id: lessonSlug(s1.id),
                  objective_ids: [],
                  has_test: true,
                },
                started: true,
                completed: false,
              }),
            ],
          },
        ],
      },
      {
        track: {
          track_id: "track.1_accounting",
          number: 1,
          title: "Accounting",
          purpose: "Statements",
          module_ids: ["module.1_01"],
        },
        labs: [makeLabMilestone()],
        completed_count: 2,
        total_count: 3,
        unlocked: true,
        modules: [
          {
            module: {
              module_id: "module.1_01",
              track_id: "track.1_accounting",
              order: 1,
              title: "Basics",
              summary: "Statements basics",
              session_ids: [l1.id, l2.id, l3.id],
            },
            sessions: [
              // Deliberately out of order to test order sorting
              makeSessionOverview({
                session: {
                  session_id: l2.id,
                  track_id: "track.1_accounting",
                  module_id: "module.1_01",
                  order: 2,
                  name: l2.name,
                  title: l2.title,
                  summary: "Income statement summary",
                  lesson_id: lessonSlug(l2.id),
                  objective_ids: [],
                  has_test: true,
                },
                started: true,
                completed: true,
                completed_at: "2026-01-05T10:00:00Z",
                assessment_passed: false,
              }),
              makeSessionOverview({
                session: {
                  session_id: l1.id,
                  track_id: "track.1_accounting",
                  module_id: "module.1_01",
                  order: 1,
                  name: l1.name,
                  title: l1.title,
                  summary: "Overview summary",
                  lesson_id: lessonSlug(l1.id),
                  objective_ids: [],
                  has_test: true,
                },
                started: true,
                completed: true,
                completed_at: "2026-01-04T10:00:00Z",
                assessment_passed: true,
              }),
              makeSessionOverview({
                session: {
                  session_id: l3.id,
                  track_id: "track.1_accounting",
                  module_id: "module.1_01",
                  order: 3,
                  name: l3.name,
                  title: l3.title,
                  summary: "Balance sheet summary",
                  lesson_id: lessonSlug(l3.id),
                  objective_ids: [],
                  has_test: true,
                },
                started: false,
                completed: false,
              }),
            ],
          },
        ],
      },
    ],
    unlock_all: false,
    resume_session_id: s1.id,
  };

  const mastery: MasteryOverviewResponse = {
    evaluated_at: "2026-03-01T10:00:00Z",
    due_for_refresh: [
      {
        concept_id: "concept.revenue",
        name: "Revenue vs Cash",
        introduced_in_session_id: l2.id,
        action_kind: "step_check",
        formula_id: null,
        formula_symbol: null,
        due_stage: null,
        step: null,
        step_question: null,
        has_active_misconception: false,
        misconception_summary: null,
        last_seen_at: null,
      },
      {
        concept_id: "concept.discount",
        name: "Discounting",
        introduced_in_session_id: "session.3_01_tvm",
        action_kind: "step_check",
        formula_id: null,
        formula_symbol: null,
        due_stage: null,
        step: null,
        step_question: null,
        has_active_misconception: false,
        misconception_summary: null,
        last_seen_at: null,
      },
    ],
  };

  const outline: Outline = {
    [lessonSlug(l1.id)]: [
      { title: "Overview", goal: "You can explain what each financial statement measures" },
    ],
    [lessonSlug(l2.id)]: [
      { title: "Profit", goal: "You can separate accrual profit from bank cash" },
    ],
  };

  it("sorts courses/lessons, classifies progress buckets, maps refresh items, abilities, and briefs", () => {
    const baseline = makeBrief({
      brief_id: "brief.base",
      verdict: {
        primary_call: "Initial take",
        secondary_call: null,
        is_baseline_snapshot: true,
      },
    });
    const submitted = makeBrief({ brief_id: "brief.submitted" });

    const vm = buildProgressViewModel(curriculum, mastery, [baseline, submitted], outline);

    expect(vm.evaluatedAt).toBe("2026-03-01T10:00:00Z");
    expect(vm.totalLessons).toBe(4);
    expect(vm.completedLessons).toBe(2);
    expect(vm.overallPercent).toBe(50);
    expect(vm.testsTaken).toBe(2);
    expect(vm.started).toBe(true);

    // Tracks sorted 1 then 2
    expect(vm.classBars.map((b) => [b.number, b.done, b.total, b.percent])).toEqual([
      [1, 2, 3, 67],
      [2, 0, 1, 0],
    ]);

    // Course 1 ideas sorted by session order: l1 (solid), l2 (working - failed/due), l3 (unseen)
    expect(vm.classIdeas[0]?.ideas.map((i) => [i.lessonId, i.level])).toEqual([
      [l1.id, "solid"],
      [l2.id, "working"],
      [l3.id, "unseen"],
    ]);
    expect(vm.classIdeas[0]?.ideas[0]?.goals).toEqual([
      "You can explain what each financial statement measures",
    ]);
    expect(vm.classIdeas[1]?.ideas.map((i) => [i.lessonId, i.level])).toEqual([
      [s1.id, "introduced"],
    ]);

    expect(vm.levelCounts).toEqual([
      { level: "solid", count: 1 },
      { level: "working", count: 1 },
      { level: "introduced", count: 1 },
      { level: "unseen", count: 1 },
    ]);

    // Refresh rows resolve classNumber from curriculum map and from session id regex fallback
    expect(vm.refreshRows).toEqual([
      {
        key: "concept.revenue",
        name: "Revenue vs Cash",
        classNumber: 1,
        lessonId: l2.id,
      },
      {
        key: "concept.discount",
        name: "Discounting",
        classNumber: 3,
        lessonId: "session.3_01_tvm",
      },
    ]);

    expect(vm.worthAnotherLookIds).toEqual([l2.id]);
    expect(vm.learnedCourses.map((c) => c.course.trackId)).toEqual(["track.1_accounting"]);
    expect(vm.learnedCourses[0]?.lessons.map((l) => l.id)).toEqual([l2.id, l1.id]);

    // Decision briefs mapped with LAB_TITLES & company names; submittedBriefRows filters baselines
    expect(vm.briefRows).toHaveLength(2);
    expect(vm.submittedBriefRows).toHaveLength(1);
    expect(vm.submittedBriefRows[0]).toMatchObject({
      key: "brief.submitted",
      labTitle: LAB_TITLES["lab.1_1"],
      ticker: "COST",
      companyName: "Costco",
      peerTicker: "WMT",
      peerCompanyName: "WMT",
      evidencePills: [{ label: "Operating margin", value: "3.6%" }],
      revisionCount: 1,
    });
    expect(vm.anchorTicker).toBe("COST");
  });

  it("handles DecisionBriefsResponse wrapper, null mastery/briefs, and omitted outline gracefully", () => {
    const emptyCurriculum: CurriculumOverviewResponse = {
      tracks: [],
      unlock_all: false,
      resume_session_id: null,
    };
    const vm = buildProgressViewModel(emptyCurriculum, null, { briefs: [makeBrief()] });
    expect(vm.evaluatedAt).toBeNull();
    expect(vm.totalLessons).toBe(0);
    expect(vm.overallPercent).toBe(0);
    expect(vm.started).toBe(true);
    expect(vm.learnedCourses).toEqual([]);
    expect(vm.worthAnotherLookIds).toEqual([]);
    expect(vm.submittedBriefRows).toHaveLength(1);
    expect(vm.anchorTicker).toBe("COST");
  });
});
