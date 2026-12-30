import { createElement } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PROGRESS_COPY } from "@/copy/glass/progress";
import { LAB_TITLES, LESSONS } from "@/copy/lessons";
import { PROGRESS } from "@/copy/progress";
import type {
  CurriculumOverviewResponse,
  MasteryOverviewResponse,
  TrackOverview,
} from "@/generated/api";
import type { DecisionBrief } from "@/generated/domain";
import { COURSE_CATALOG, courseJourneyHref } from "@/lib/curriculum/courseCatalog";
import type { Outline } from "@/lib/findLessons";
import { lessonHref, lessonSlug, stepHref } from "@/lib/links";
import { LESSON_ORDER, readProgress } from "@/lib/progress";
import { assertNoJargon } from "@/test/assertNoJargon";
import { answerFor, firstLessons, lessonAt } from "@/test/learner";
import { ClassProgress } from "./ClassProgress";
import { DecisionBriefTimeline } from "./DecisionBriefTimeline";
import {
  buildProgressDashboardModel,
  classBars,
  classBarsFromProgress,
  decisionBriefRows,
  firstLessonPreview,
  hasStarted,
  refreshRows,
  refreshRowsFromAbilities,
} from "./progressModel";
import { RefreshList } from "./RefreshList";
import { WhatYouKnow } from "./WhatYouKnow";

const goalText = (id: string, step: number) => `You can explain ${lessonSlug(id)} step ${step}.`;

const FULL_OUTLINE: Outline = Object.fromEntries(
  LESSON_ORDER.map((id) => [
    lessonSlug(id),
    [1, 2, 3].map((step) => ({ title: `Step ${step}`, goal: goalText(id, step) })),
  ]),
);

function makeTrack(
  number: 1 | 2 | 3 | 4 | 5 | 6 | 7,
  trackId: string,
  title: string,
  completedCount: number,
  totalCount: number,
): TrackOverview {
  return {
    track: {
      track_id: trackId,
      number,
      title,
      purpose: "",
      module_ids: [],
    },
    modules: [],
    labs: [],
    completed_count: completedCount,
    total_count: totalCount,
    unlocked: true,
  };
}

function makeBrief(overrides: Partial<DecisionBrief> = {}): DecisionBrief {
  return {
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
    ...overrides,
  };
}

describe("progressModel", () => {
  it("builds one course bar per track in course order, clamped, with /learn?course=<slug> hrefs", () => {
    const curriculum: Pick<CurriculumOverviewResponse, "tracks"> = {
      tracks: [
        makeTrack(2, "track.2_statistics", "Statistics", 9, 4),
        makeTrack(1, "track.1_accounting", "Accounting", 1, 4),
        makeTrack(3, "track.3_foundations", "Foundations of Finance", 0, 0),
      ],
    };

    const bars = classBars(curriculum);
    expect(bars.map((b) => [b.number, b.slug, b.href, b.done, b.total, b.percent])).toEqual([
      [1, "accounting", courseJourneyHref("accounting"), 1, 4, 25],
      [2, "statistics", courseJourneyHref("statistics"), 4, 4, 100],
      [3, "foundations-of-finance", courseJourneyHref("foundations-of-finance"), 0, 0, 0],
    ]);
  });

  it("builds all 7 course bars directly from Progress", () => {
    const progress = readProgress(answerFor({ finished: firstLessons(3) }));
    const bars = classBars(progress);
    expect(bars).toHaveLength(7);
    expect(bars[0]).toMatchObject({
      number: 1,
      slug: "accounting",
      href: "/learn?course=accounting",
      done: 3,
      total: COURSE_CATALOG[0]!.lessons.length,
    });
    expect(classBarsFromProgress(progress)).toEqual(bars);
  });

  it("prioritizes shaky short tests then non-fresh faded lessons via worthAnotherLook and links to ?step=1", () => {
    const curriculum = answerFor({
      finished: firstLessons(5),
      tests: { [lessonAt(2)]: false },
    });
    const progress = readProgress(curriculum);
    const idea = (
      concept_id: string,
      name: string,
      introduced_in_session_id: string | null,
    ) => ({
      concept_id,
      name,
      introduced_in_session_id,
      action_kind: "step_check" as const,
      formula_id: null,
      formula_symbol: null,
      due_stage: null,
      step: null,
      step_question: null,
      has_active_misconception: false,
      misconception_summary: null,
      last_seen_at: null,
    });
    const mastery: MasteryOverviewResponse = {
      evaluated_at: "2026-03-10T12:00:00Z",
      due_for_refresh: [
        idea("c.0", "Idea 0", lessonAt(0)),
        idea("c.9", "Unreached", lessonAt(9)),
        idea("c.2", "Duplicate shaky", lessonAt(2)),
        idea("c.1", "Idea 1", lessonAt(1)),
        idea("c.3", "Over cap", lessonAt(3)),
      ],
    };

    const rows = refreshRows(mastery, { progress, curriculum, outline: FULL_OUTLINE });
    expect(rows).toHaveLength(3);
    expect(rows.map((r) => [r.lessonId, r.href, r.classNumber])).toEqual([
      [lessonAt(2), stepHref(lessonAt(2), 1), 1],
      [lessonAt(0), stepHref(lessonAt(0), 1), 1],
      [lessonAt(1), stepHref(lessonAt(1), 1), 1],
    ]);
    expect(rows[0]!.name).toBe(PROGRESS.stillAsk(`explain ${lessonSlug(lessonAt(2))} step 1.`));
    expect(refreshRowsFromAbilities(progress, mastery, FULL_OUTLINE, curriculum)).toEqual(rows);
  });

  it("omits freshly finished lessons from refresh unless their short test had a gap", () => {
    const curriculum = answerFor({ finished: firstLessons(2), justNow: true });
    const progress = readProgress(curriculum);
    const due = [
      {
        concept_id: "c.1",
        name: "Fresh",
        introduced_in_session_id: lessonAt(1),
        action_kind: "step_check" as const,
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
        concept_id: "c.0",
        name: "Older",
        introduced_in_session_id: lessonAt(0),
        action_kind: "step_check" as const,
        formula_id: null,
        formula_symbol: null,
        due_stage: null,
        step: null,
        step_question: null,
        has_active_misconception: false,
        misconception_summary: null,
        last_seen_at: null,
      },
    ];

    expect(refreshRows(due, { progress, outline: FULL_OUTLINE }).map((r) => r.lessonId)).toEqual([
      lessonAt(0),
    ]);
  });

  it("maps raw mastery due_for_refresh with ?step=1 links and handles sparse fake payloads", () => {
    const mastery: MasteryOverviewResponse = {
      evaluated_at: "2026-03-10T12:00:00Z",
      due_for_refresh: [
        {
          concept_id: "concept.income",
          name: "The income statement",
          introduced_in_session_id: lessonAt(1),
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
          concept_id: "",
          name: "",
          introduced_in_session_id: lessonAt(60),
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

    const rows = refreshRows(mastery);
    expect(rows).toEqual([
      {
        key: "concept.income",
        name: "The income statement",
        lessonTitle: COURSE_CATALOG[0]!.lessons[1]!.name,
        classNumber: 1,
        lessonId: lessonAt(1),
        href: stepHref(lessonAt(1), 1),
      },
      {
        key: lessonAt(60),
        name: COURSE_CATALOG[3]!.lessons.find((l) => l.id === lessonAt(60))!.name,
        lessonTitle: COURSE_CATALOG[3]!.lessons.find((l) => l.id === lessonAt(60))!.name,
        classNumber: 4,
        lessonId: lessonAt(60),
        href: stepHref(lessonAt(60), 1),
      },
    ]);
  });

  it("shapes DecisionBriefs newest-first, skips baseline snapshots by default, and strips raw fields", () => {
    const first = makeBrief({
      brief_id: "brief.cmg_1_1",
      lab_id: "lab.1_1",
      ticker: "CMG",
      peer_ticker: "COST",
      verdict: {
        primary_call: "Mixed — Watch Closely",
        secondary_call: null,
        is_baseline_snapshot: false,
      },
      falsifier: "Cash falls below profit two years running.",
      revision_count: 0,
    });
    const skipped = makeBrief({
      brief_id: "brief.skip_1_2",
      lab_id: "lab.1_2",
      ticker: "XOM",
      verdict: {
        primary_call: "Safe Cushion",
        secondary_call: null,
        is_baseline_snapshot: true,
      },
    });
    const second = makeBrief({
      brief_id: "brief.dal_1_2",
      lab_id: "lab.1_2",
      ticker: "DAL",
      peer_ticker: "",
      verdict: {
        primary_call: "Fragile Credit",
        secondary_call: "Pass",
        is_baseline_snapshot: false,
      },
      evidence_pills: [
        { label: "Adjusted ROIC", computed_path: "/computed/roic", formatted_value: "11.4%" },
      ],
      falsifier: "Fuel gets cheaper.",
      revision_count: 2,
    });

    const rows = decisionBriefRows({ briefs: [first, skipped, second] });
    expect(rows).toEqual([
      {
        key: "brief.dal_1_2",
        labId: "lab.1_2",
        classNumber: 1,
        labTitle: LAB_TITLES["lab.1_2"],
        ticker: "DAL",
        companyName: "Delta",
        peerTicker: null,
        peerCompanyName: null,
        primaryCall: "Fragile Credit",
        secondaryCall: "Pass",
        evidencePills: [{ label: "Adjusted ROIC", value: "11.4%" }],
        falsifier: "Fuel gets cheaper.",
        isBaselineSnapshot: false,
        revisionCount: 2,
        href: "/learn/lab/lab.1_2/delta",
        decisionSummary:
          "You looked at Delta and decided it's risky to lend to, and you wouldn't own it.",
      },
      {
        key: "brief.cmg_1_1",
        labId: "lab.1_1",
        classNumber: 1,
        labTitle: LAB_TITLES["lab.1_1"],
        ticker: "CMG",
        companyName: "Chipotle",
        peerTicker: "COST",
        peerCompanyName: "Costco",
        primaryCall: "Mixed — Watch Closely",
        secondaryCall: null,
        evidencePills: [{ label: "Operating Cash Flow", value: "$11.3B" }],
        falsifier: "Cash falls below profit two years running.",
        isBaselineSnapshot: false,
        revisionCount: 0,
        href: "/learn/lab/lab.1_1/chipotle",
        decisionSummary:
          "You looked at Chipotle and decided its profit is only partly backed by cash.",
      },
    ]);

    const allChronological = decisionBriefRows([first, skipped, second], {
      includeBaselines: true,
      newestFirst: false,
    });
    expect(allChronological.map((r) => [r.key, r.isBaselineSnapshot])).toEqual([
      ["brief.cmg_1_1", false],
      ["brief.skip_1_2", true],
      ["brief.dal_1_2", false],
    ]);
  });

  it("handles sparse DecisionBrief objects returned by test helpers without crashing", () => {
    const sparse = {
      brief_id: "lab.1_1.CMG",
      lab_id: "lab.1_1",
      ticker: "CMG",
      verdict: { primary_call: "Cash-Backed", secondary_call: null, is_baseline_snapshot: false },
      falsifier: "",
    } as unknown as DecisionBrief;

    const [row] = decisionBriefRows([sparse]);
    expect(row).toMatchObject({
      classNumber: 1,
      companyName: "Chipotle",
      peerTicker: null,
      evidencePills: [],
      revisionCount: 0,
      href: "/learn/lab/lab.1_1/chipotle",
    });
  });

  it("builds the full dashboard view model with zero ConceptMapSummary or /map fields", () => {
    const curriculum = answerFor({
      finished: firstLessons(2),
      begun: { [lessonAt(2)]: 2 },
      tests: { [lessonAt(0)]: true, [lessonAt(1)]: false },
    });
    const mastery: MasteryOverviewResponse = {
      evaluated_at: "2026-03-10T00:00:00Z",
      due_for_refresh: [
        {
          concept_id: "c.0",
          name: "Basics",
          introduced_in_session_id: lessonAt(0),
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
    const briefs = [makeBrief()];

    const vm = buildProgressDashboardModel({
      curriculum,
      mastery,
      briefs,
      outline: FULL_OUTLINE,
    });

    expect(vm.started).toBe(true);
    expect(vm.completedLessons).toBe(2);
    expect(vm.testsTaken).toBe(2);
    expect(vm.classBars).toHaveLength(7);
    expect(vm.learnedCourses).toHaveLength(1);
    expect(vm.learnedCourses[0]!.lessons.map((l) => l.id)).toEqual([lessonAt(1), lessonAt(0)]);
    expect(vm.refreshRows.map((r) => r.lessonId)).toEqual([lessonAt(1), lessonAt(0)]);
    expect(vm.anchorTicker).toBe("COST");
    expect(vm.decisionBriefRows).toHaveLength(1);
    expect("conceptMapSummary" in vm).toBe(false);

    const freshProgress = readProgress(answerFor({ begun: { [lessonAt(0)]: 3 } }));
    expect(hasStarted(freshProgress)).toBe(true);
    expect(firstLessonPreview(freshProgress, FULL_OUTLINE)).toEqual({
      lessonId: lessonAt(0),
      goals: [1, 2, 3].map((step) => goalText(lessonAt(0), step)),
      currentStep: 3,
    });
    expect(hasStarted(readProgress(answerFor({})))).toBe(false);
  });
});

describe("Liquid Glass progress cards", () => {
  it("renders ClassProgress with per-course progress bars and /learn?course=<slug> links", () => {
    const bars = classBars(answerFor({ finished: firstLessons(3) }));
    const { container } = render(createElement(ClassProgress, { bars }));

    const section = screen.getByTestId("progress-classes");
    expect(within(section).getByRole("heading", { name: PROGRESS_COPY.classesHeading })).toBeInTheDocument();
    const firstLink = within(section).getByRole("link", { name: /Course 1.*Accounting/ });
    expect(firstLink).toHaveAttribute("href", "/learn?course=accounting");
    expect(within(section).getAllByRole("progressbar")).toHaveLength(7);
    expect(section).toHaveTextContent(`3 of ${COURSE_CATALOG[0]!.lessons.length} lessons done`);
    assertNoJargon(container);
  });

  it("renders WhatYouKnow with step links, Show more expansion, and empty-state 3-line preview", () => {
    const progress = readProgress(answerFor({ finished: firstLessons(6) }));
    const vm = buildProgressDashboardModel({ progress, outline: FULL_OUTLINE });

    const { container, unmount } = render(
      createElement(WhatYouKnow, { courses: vm.learnedCourses, firstLesson: vm.firstLesson }),
    );
    const know = screen.getByTestId("progress-know");
    const accounting = within(know).getByRole("region", { name: COURSE_CATALOG[0]!.title });

    // Shows first 4 lessons (12 ability links), then expands to 6 lessons (18 links) with focus management
    expect(within(accounting).getAllByRole("link")).toHaveLength(12);
    expect(within(accounting).getByRole("link", { name: goalText(lessonAt(5), 2) })).toHaveAttribute(
      "href",
      stepHref(lessonAt(5), 2),
    );
    fireEvent.click(within(accounting).getByRole("button", { name: PROGRESS.more(2) }));
    expect(within(accounting).getAllByRole("link")).toHaveLength(18);
    expect(within(accounting).getByRole("link", { name: goalText(lessonAt(1), 1) })).toHaveFocus();
    assertNoJargon(container);
    unmount();

    // Empty state: shows the 3 lines of lesson 1 with earned checkmarks when partway through
    const begunProgress = readProgress(answerFor({ begun: { [lessonAt(0)]: 3 } }));
    const emptyVm = buildProgressDashboardModel({ progress: begunProgress, outline: FULL_OUTLINE });
    const emptyRender = render(
      createElement(WhatYouKnow, { courses: emptyVm.learnedCourses, firstLesson: emptyVm.firstLesson }),
    );
    expect(screen.getByText(PROGRESS.halfwayText)).toBeInTheDocument();
    expect(screen.getAllByRole("img", { name: PROGRESS.earned })).toHaveLength(2);
    expect(screen.getByRole("link", { name: LESSONS.carryOn })).toHaveAttribute(
      "href",
      lessonHref(lessonAt(0)),
    );
    assertNoJargon(emptyRender.container);
  });

  it("renders RefreshList linking to ?step=1 with no dates or countdowns, and a calm empty state", () => {
    const curriculum = answerFor({ finished: firstLessons(2), tests: { [lessonAt(0)]: false } });
    const progress = readProgress(curriculum);
    const rows = refreshRows(null, { progress, curriculum, outline: FULL_OUTLINE });

    const { container, rerender } = render(createElement(RefreshList, { rows }));
    const section = screen.getByTestId("progress-refresh");
    expect(within(section).getByRole("link", { name: PROGRESS_COPY.revisit })).toHaveAttribute(
      "href",
      stepHref(lessonAt(0), 1),
    );
    expect(section.querySelector("time")).toBeNull();
    assertNoJargon(container);

    rerender(createElement(RefreshList, { rows: [] }));
    expect(screen.getByText(PROGRESS_COPY.refreshEmpty)).toBeInTheDocument();
    assertNoJargon(container);
  });

  it("renders DecisionBriefTimeline with companyName, LAB_TITLES, labHref, PROGRESS.decision, and falsifier", () => {
    const briefs = [
      makeBrief({
        brief_id: "brief.cmg_1_1",
        lab_id: "lab.1_1",
        ticker: "CMG",
        peer_ticker: "COST",
        verdict: {
          primary_call: "Mixed — Watch Closely",
          secondary_call: null,
          is_baseline_snapshot: false,
        },
        falsifier: "Cash falls below profit two years running.",
      }),
      makeBrief({
        brief_id: "brief.skip",
        lab_id: "lab.1_2",
        ticker: "DAL",
        verdict: {
          primary_call: "Safe Cushion",
          secondary_call: null,
          is_baseline_snapshot: true,
        },
      }),
    ];

    const { container, rerender } = render(createElement(DecisionBriefTimeline, { briefs }));
    const timeline = screen.getByTestId("progress-decision-briefs");
    const cards = within(timeline).getAllByTestId("decision-brief-card");
    expect(cards).toHaveLength(1);
    expect(cards[0]).toHaveTextContent(LAB_TITLES["lab.1_1"]);
    expect(cards[0]).toHaveTextContent(
      "You looked at Chipotle and decided its profit is only partly backed by cash.",
    );
    expect(cards[0]).toHaveTextContent("“Cash falls below profit two years running.”");
    expect(within(cards[0]!).getByRole("link", { name: LAB_TITLES["lab.1_1"] })).toHaveAttribute(
      "href",
      "/learn/lab/lab.1_1/chipotle",
    );
    expect(timeline.textContent).not.toMatch(/2026|brief\.|lab\.1_/);
    expect(timeline.querySelector("time")).toBeNull();
    assertNoJargon(container);

    rerender(createElement(DecisionBriefTimeline, { briefs: [] }));
    expect(screen.getByText(PROGRESS_COPY.briefsEmpty)).toBeInTheDocument();
    assertNoJargon(container);
  });
});
