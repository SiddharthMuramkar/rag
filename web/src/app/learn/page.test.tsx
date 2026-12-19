import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DiversifiedAuthContext, type DiversifiedAuthState } from "@/components/auth/authContext";
import { dispatchPreferencesChanged } from "@/components/chrome/preferencesEvent";
import {
  buildCurriculum,
  SAMPLE_TRACKS,
  withProgress,
  type TrackSpec,
} from "@/components/lessons/lessonsFixtures";
import type { CurriculumOverviewResponse } from "@/generated/api";
import { assertNoJargon } from "@/test/assertNoJargon";
import * as learnPageModule from "./page";
import LearnPage from "./page";

let currentSearchParams = new URLSearchParams();
const routerRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useSearchParams: () => currentSearchParams,
  useRouter: () => ({ refresh: routerRefresh }),
}));

const THREE_TRACK_SAMPLE: readonly TrackSpec[] = [
  ...SAMPLE_TRACKS,
  {
    id: "track.5_valuation",
    number: 5,
    title: "Valuation",
    modules: [
      {
        id: "module.5_valuation",
        title: "Valuation",
        lessons: [
          {
            id: "session.5_01_intro_to_valuation",
            title: "1. Introduction to Valuation",
            hasTest: true,
            beats: 5,
          },
        ],
      },
    ],
  },
];

const SIGNED_IN_AUTH: DiversifiedAuthState = {
  enabled: true,
  loading: false,
  user: {
    id: "user_1",
    email: "learner@example.com",
    firstName: "Asha",
    lastName: "Patel",
  },
  signOutAction: async () => undefined,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function stubCurriculumApi(
  initial: CurriculumOverviewResponse,
  options?: { nextOnUnlock?: CurriculumOverviewResponse },
) {
  let current = initial;
  const calls: Array<{ url: string; method: string; body?: unknown }> = [];

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method ?? "GET").toUpperCase();
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : undefined;
    calls.push({ url, method, body });

    if (url.endsWith("/api/curriculum/preferences") && method === "PUT") {
      const unlockAll = Boolean((body as { unlock_all?: boolean } | undefined)?.unlock_all);
      current =
        options?.nextOnUnlock && unlockAll
          ? options.nextOnUnlock
          : buildCurriculum(THREE_TRACK_SAMPLE, { unlockAll });
      return jsonResponse({ unlock_all: unlockAll });
    }

    if (url.endsWith("/api/curriculum") && method === "GET") {
      return jsonResponse(current);
    }

    return jsonResponse({ detail: "Not found" }, 404);
  });

  vi.stubGlobal("fetch", fetchMock);
  return {
    fetchMock,
    calls,
    setCurriculum(next: CurriculumOverviewResponse) {
      current = next;
    },
  };
}

function renderLearnPage(auth: DiversifiedAuthState = SIGNED_IN_AUTH) {
  return render(
    <DiversifiedAuthContext.Provider value={auth}>
      <LearnPage />
    </DiversifiedAuthContext.Provider>,
  );
}

beforeEach(() => {
  currentSearchParams = new URLSearchParams();
  routerRefresh.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("/learn page (CourseJourneyView)", () => {
  it("exports page metadata and default component only", () => {
    expect(learnPageModule.metadata.title).toBe("Lessons · Diversified");
    expect(Object.keys(learnPageModule).sort()).toEqual(["default", "metadata"]);
  });

  it("renders header links, hero progress card, 3-track course list, and zero jargon", async () => {
    const tracks = withProgress(THREE_TRACK_SAMPLE, {
      "session.1_00_preview": { completed: true },
      "session.1_01_overview": { started: true, doneBeats: 2 },
    });
    stubCurriculumApi(buildCurriculum(tracks));

    const { container } = renderLearnPage();

    await screen.findByRole("heading", { level: 1, name: "Your course journey" });

    // Header navigation links: Curriculum, Valuation, Progress (History lives in Account menu)
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getByRole("link", { name: "Curriculum" })).toHaveAttribute(
      "href",
      "/curriculum",
    );
    const valuationLink = within(nav).getByRole("link", { name: "Valuation Workbench" });
    expect(valuationLink).toHaveAttribute("href", "/learn/beta");
    expect(valuationLink).toHaveTextContent("Valuation");
    expect(within(nav).getByRole("link", { name: "Progress" })).toHaveAttribute(
      "href",
      "/progress",
    );
    expect(within(nav).getByRole("link", { name: "Map" })).toHaveAttribute("href", "/map");
    expect(within(nav).queryByRole("link", { name: "History" })).toBeNull();

    // Signed-in Account menu contains journey shortcuts and Unlock all lessons checkbox
    const accountTrigger = screen.getByRole("button", { name: "Account menu" });
    fireEvent.click(accountTrigger);
    const menu = screen.getByRole("menu");
    expect(within(menu).getByRole("menuitem", { name: /Browse Curriculum/i })).toHaveAttribute(
      "href",
      "/curriculum",
    );
    expect(within(menu).getByRole("menuitem", { name: /Valuation Workbench/i })).toHaveAttribute(
      "href",
      "/learn/beta",
    );
    expect(within(menu).getByRole("menuitem", { name: /History/i })).toHaveAttribute(
      "href",
      "/history",
    );
    expect(within(menu).getByRole("menuitemcheckbox", { name: /Unlock all lessons/i })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    assertNoJargon(container);
    fireEvent.keyDown(document, { key: "Escape" });

    // Main landmark & hero progress card
    expect(screen.getByRole("main")).toHaveAttribute("id", "main-content");
    expect(screen.getByTestId("journey-summary")).toHaveTextContent(
      "1 of 7 lessons complete · 0 of 4 courses complete",
    );
    expect(
      screen.getByRole("progressbar", { name: "Overall course journey progress" }),
    ).toHaveAttribute("aria-valuetext", "14% complete");
    const primaryCta = screen.getByTestId("journey-primary-cta");
    expect(primaryCta).toHaveTextContent("Continue");
    expect(primaryCta).toHaveAttribute("href", "/learn/session.1_01_overview");

    // 3-track course list dividers + course cards
    const courseList = screen.getByRole("list", { name: "Courses in order" });
    expect(within(courseList).getByText("Foundations")).toBeInTheDocument();
    expect(within(courseList).getAllByText("Corporate Finance").length).toBeGreaterThanOrEqual(2);
    expect(within(courseList).getByText("Valuation & Investing")).toBeInTheDocument();
    expect(screen.getByTestId("journey-course-accounting")).toHaveAttribute("data-locked", "false");
    expect(screen.getByTestId("journey-course-valuation")).toHaveAttribute("data-locked", "true");

    assertNoJargon(container);
  });

  it("filters courses with All, In progress, and Completed tabs and recovers from empty state", async () => {
    const tracks = withProgress(THREE_TRACK_SAMPLE, {
      "session.1_00_preview": { started: true, doneBeats: 1 },
    });
    stubCurriculumApi(buildCurriculum(tracks));

    const { container } = renderLearnPage();
    await screen.findByRole("list", { name: "Courses in order" });

    const filterGroup = screen.getByRole("group", { name: "Filter courses" });
    const allTab = within(filterGroup).getByRole("button", { name: /^All/i });
    const inProgressTab = within(filterGroup).getByRole("button", { name: /^In progress/i });
    const completedTab = within(filterGroup).getByRole("button", { name: /^Completed/i });

    expect(allTab).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("journey-course-accounting")).toBeInTheDocument();
    expect(screen.getByTestId("journey-course-statistics")).toBeInTheDocument();

    fireEvent.click(inProgressTab);
    expect(inProgressTab).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("journey-course-accounting")).toBeInTheDocument();
    expect(screen.queryByTestId("journey-course-statistics")).not.toBeInTheDocument();

    fireEvent.click(completedTab);
    expect(completedTab).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("status")).toHaveTextContent("No completed courses yet.");
    assertNoJargon(container);

    fireEvent.click(screen.getByRole("button", { name: "Show all courses" }));
    expect(allTab).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("journey-course-valuation")).toBeInTheDocument();
  });

  it("toggles UnlockAllToggle via PUT preferences and reloads on external PREFERENCES_CHANGED_EVENT", async () => {
    const lockedCurriculum = buildCurriculum(THREE_TRACK_SAMPLE, { unlockAll: false });
    const unlockedCurriculum = buildCurriculum(THREE_TRACK_SAMPLE, { unlockAll: true });
    const api = stubCurriculumApi(lockedCurriculum, { nextOnUnlock: unlockedCurriculum });

    const { container } = renderLearnPage();
    const toggle = await screen.findByTestId("unlock-all-toggle");
    expect(toggle).toHaveAttribute("role", "switch");
    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(screen.getByTestId("journey-course-valuation")).toHaveAttribute("data-locked", "true");

    // 1. Toggle UnlockAllToggle directly
    fireEvent.click(toggle);

    await waitFor(() => {
      expect(toggle).toHaveAttribute("aria-checked", "true");
    });
    expect(
      api.calls.some(
        (call) =>
          call.url.endsWith("/api/curriculum/preferences") &&
          call.method === "PUT" &&
          (call.body as { unlock_all?: boolean } | undefined)?.unlock_all === true,
      ),
    ).toBe(true);
    expect(screen.getByTestId("journey-course-valuation")).toHaveAttribute("data-locked", "false");
    expect(screen.getByText(/Free-explore mode/i)).toBeInTheDocument();
    assertNoJargon(container);

    // 2. External PREFERENCES_CHANGED_EVENT triggers fresh GET /api/curriculum
    const getCountBefore = api.calls.filter(
      (call) => call.url.endsWith("/api/curriculum") && call.method === "GET",
    ).length;
    api.setCurriculum(lockedCurriculum);

    act(() => {
      dispatchPreferencesChanged({ unlock_all: false });
    });

    await waitFor(() => {
      const getCountAfter = api.calls.filter(
        (call) => call.url.endsWith("/api/curriculum") && call.method === "GET",
      ).length;
      expect(getCountAfter).toBeGreaterThan(getCountBefore);
    });
    await waitFor(() => {
      expect(toggle).toHaveAttribute("aria-checked", "false");
    });
    expect(screen.getByTestId("journey-course-valuation")).toHaveAttribute("data-locked", "true");
  });

  it("expands the matching course when ?course=<slug> query param is present", async () => {
    currentSearchParams = new URLSearchParams("course=valuation");
    stubCurriculumApi(buildCurriculum(THREE_TRACK_SAMPLE));

    const { container } = renderLearnPage();
    await screen.findByRole("list", { name: "Courses in order" });

    expect(screen.getByTestId("journey-toggle-valuation")).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByTestId("journey-toggle-accounting")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    assertNoJargon(container);
  });

  it("surfaces mid-Class recommended Labs and Class-end Lab milestones without jargon or raw ids", async () => {
    const tracksWithLabs: TrackSpec[] = THREE_TRACK_SAMPLE.map((t) =>
      t.id === "track.1_accounting"
        ? {
            ...t,
            labs: [
              {
                lab_id: "lab.1_1",
                class_number: 1,
                track_id: "track.1_accounting",
                code: "Lab 1.1",
                title: "Lab 1.1: Follow the Cash — Profit vs. Bank Cash",
                summary: "Compare reported net income with real operating cash flow.",
                after_session_id: "session.1_00_preview",
                is_class_gate: false,
                enabled: false,
                unlocked: false,
                completed: false,
                locked_reason: "Finish the earlier lesson to unlock this lab.",
              },
              {
                lab_id: "lab.1_2",
                class_number: 1,
                track_id: "track.1_accounting",
                code: "Lab 1.2",
                title: "Lab 1.2: The Reality Check — Adjusted ROIC & Debt Safety",
                summary: "Adjust statements and stress-test debt coverage.",
                after_session_id: "session.1_01_overview",
                is_class_gate: true,
                enabled: true,
                unlocked: true,
                completed: false,
                locked_reason: null,
              },
            ],
          }
        : t,
    );
    stubCurriculumApi(buildCurriculum(tracksWithLabs));

    const { container } = renderLearnPage();
    await screen.findByRole("list", { name: "Courses in order" });

    const midLab = screen.getByTestId("journey-lab-lab.1_1");
    expect(midLab).toHaveAttribute("data-gate", "false");
    expect(midLab).toHaveTextContent("Lab 1.1: Follow the Cash");
    expect(midLab).toHaveTextContent("Recommended");
    expect(midLab).toHaveTextContent("Coming soon");

    const endLab = screen.getByTestId("journey-lab-lab.1_2");
    expect(endLab).toHaveAttribute("data-gate", "true");
    expect(endLab).toHaveTextContent("Lab 1.2: The Reality Check");
    expect(endLab).toHaveTextContent("Course milestone");
    expect(within(endLab).getByRole("link", { name: /Lab 1\.2/i })).toHaveAttribute(
      "href",
      "/learn/lab/lab.1_2",
    );

    expect(container.textContent).not.toMatch(/\blab\.1_[12]\b/);
    assertNoJargon(container);
  });
});
