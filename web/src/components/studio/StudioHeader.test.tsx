import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DiversifiedAuthContext, type DiversifiedAuthState } from "@/components/auth/authContext";
import { BEATS, FIXTURE_SESSION_ID } from "@/components/lesson/lessonFixtures";
import { buildCurriculum } from "@/components/lessons/lessonsFixtures";
import { assertNoJargon } from "@/test/assertNoJargon";
import { StudioHeader } from "./StudioHeader";

const routerRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}));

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

const SIGNED_OUT_AUTH: DiversifiedAuthState = {
  enabled: true,
  loading: false,
  user: null,
};

function stubPreferencesApi(initialUnlockAll = false) {
  let unlockAll = initialUnlockAll;
  const calls: Array<{ url: string; method: string; body?: unknown }> = [];

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method ?? "GET").toUpperCase();
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : undefined;
    calls.push({ url, method, body });

    if (url.endsWith("/api/curriculum/preferences") && method === "PUT") {
      unlockAll = Boolean((body as { unlock_all?: boolean } | undefined)?.unlock_all);
      return new Response(JSON.stringify({ unlock_all: unlockAll }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (url.endsWith("/api/curriculum") && method === "GET") {
      return new Response(JSON.stringify(buildCurriculum(undefined, { unlockAll })), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ detail: "Not found" }), { status: 404 });
  });

  vi.stubGlobal("fetch", fetchMock);
  return { fetchMock, calls };
}

beforeEach(() => {
  routerRefresh.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("StudioHeader", () => {
  it("renders 2px progress bar, back to Lessons link, breadcrumb trigger, and StepPopover slot", async () => {
    const api = stubPreferencesApi(false);
    const onToggleSyllabus = vi.fn();
    const onJump = vi.fn();

    const { container, rerender } = render(
      <DiversifiedAuthContext.Provider value={SIGNED_IN_AUTH}>
        <StudioHeader
          courseTitle="Accounting"
          lessonTitle="2. Income Statements: Measuring Profits"
          syllabusOpen={false}
          onToggleSyllabus={onToggleSyllabus}
          completedSteps={1}
          totalSteps={4}
          completed={false}
          returnTo={`/learn/${FIXTURE_SESSION_ID}`}
          stepPopover={{
            beats: BEATS,
            currentBeatId: BEATS[1].beat_id,
            completedBeatIds: [BEATS[0].beat_id],
            visitedBeatIds: [BEATS[0].beat_id, BEATS[1].beat_id],
            onJump,
            lessonTitle: "2. Income Statements: Measuring Profits",
          }}
        />
      </DiversifiedAuthContext.Provider>,
    );

    await waitFor(() => {
      expect(api.fetchMock).toHaveBeenCalledTimes(1);
    });

    // ← Lessons link
    const backLink = screen.getByRole("link", { name: "Back to Lessons" });
    expect(backLink).toHaveAttribute("href", "/learn");
    expect(backLink).toHaveTextContent("Lessons");

    // Breadcrumb pill opens syllabus and exposes expanded state
    const breadcrumb = screen.getByTestId("lesson-breadcrumb-trigger");
    expect(breadcrumb).toHaveAttribute(
      "aria-label",
      "Course syllabus: Accounting · 2. Income Statements: Measuring Profits",
    );
    expect(breadcrumb).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(breadcrumb);
    expect(onToggleSyllabus).toHaveBeenCalledTimes(1);

    // StepPopover slot renders step pill
    const stepPill = screen.getByTestId("step-pill");
    expect(stepPill).toHaveTextContent("Step 2 of 3");

    // Continuous 2px bottom progress hairline
    const fill = container.querySelector<HTMLElement>(".lg-glass-progress-fill");
    expect(fill).not.toBeNull();
    expect(fill?.parentElement?.className).toContain("h-[2px]");
    expect(fill?.style.width).toBe("25%");
    expect(fill?.className).toContain("opacity-85");

    assertNoJargon(container);

    // Completed lesson fills hairline to 100% and reflects syllabusOpen=true
    rerender(
      <DiversifiedAuthContext.Provider value={SIGNED_IN_AUTH}>
        <StudioHeader
          courseTitle="Accounting"
          lessonTitle="2. Income Statements: Measuring Profits"
          syllabusOpen={true}
          onToggleSyllabus={onToggleSyllabus}
          completedSteps={1}
          totalSteps={4}
          completed={true}
          stepPopover={null}
        />
      </DiversifiedAuthContext.Provider>,
    );

    expect(screen.getByTestId("lesson-breadcrumb-trigger")).toHaveAttribute("aria-expanded", "true");
    expect(screen.queryByTestId("step-pill")).not.toBeInTheDocument();
    expect(container.querySelector<HTMLElement>(".lg-glass-progress-fill")?.style.width).toBe(
      "100%",
    );

    // Zero totalSteps omits progress bar
    rerender(
      <DiversifiedAuthContext.Provider value={SIGNED_IN_AUTH}>
        <StudioHeader
          courseTitle="Accounting"
          lessonTitle="2. Income Statements: Measuring Profits"
          syllabusOpen={false}
          onToggleSyllabus={onToggleSyllabus}
          completedSteps={0}
          totalSteps={0}
        />
      </DiversifiedAuthContext.Provider>,
    );
    expect(container.querySelector(".lg-glass-progress-fill")).toBeNull();
  });

  it("opens the signed-in AuthNavControl menu with studio navigation and Unlock all lessons", async () => {
    const api = stubPreferencesApi(false);

    const { container } = render(
      <DiversifiedAuthContext.Provider value={SIGNED_IN_AUTH}>
        <StudioHeader
          courseTitle="Accounting"
          lessonTitle="2. Income Statements: Measuring Profits"
          syllabusOpen={false}
          onToggleSyllabus={vi.fn()}
          completedSteps={1}
          totalSteps={3}
          returnTo={`/learn/${FIXTURE_SESSION_ID}`}
        />
      </DiversifiedAuthContext.Provider>,
    );

    await waitFor(() => {
      expect(api.calls.some((call) => call.url.endsWith("/api/curriculum"))).toBe(true);
    });

    const accountButton = screen.getByRole("button", { name: "Account menu" });
    fireEvent.click(accountButton);

    const menu = screen.getByRole("menu");
    expect(within(menu).getByRole("menuitem", { name: /Progress/i })).toHaveAttribute(
      "href",
      "/progress",
    );
    expect(within(menu).getByRole("menuitem", { name: /History/i })).toHaveAttribute(
      "href",
      "/history",
    );
    expect(within(menu).getByRole("menuitem", { name: /Valuation Workbench/i })).toHaveAttribute(
      "href",
      "/learn/beta",
    );

    const unlockItem = within(menu).getByRole("menuitemcheckbox", {
      name: /Unlock all lessons/i,
    });
    await waitFor(() => {
      expect(unlockItem).not.toBeDisabled();
    });
    expect(unlockItem).toHaveAttribute("aria-checked", "false");
    assertNoJargon(container);

    fireEvent.click(unlockItem);
    await waitFor(() => {
      expect(
        api.calls.some(
          (call) =>
            call.url.endsWith("/api/curriculum/preferences") &&
            call.method === "PUT" &&
            (call.body as { unlock_all?: boolean } | undefined)?.unlock_all === true,
        ),
      ).toBe(true);
      expect(routerRefresh).toHaveBeenCalledTimes(1);
    });
  });

  it("renders signed-out Sign in control and Lesson options menu cleanly", async () => {
    stubPreferencesApi(false);

    const { container } = render(
      <DiversifiedAuthContext.Provider value={SIGNED_OUT_AUTH}>
        <StudioHeader
          courseTitle="Accounting"
          lessonTitle="2. Income Statements: Measuring Profits"
          syllabusOpen={false}
          onToggleSyllabus={vi.fn()}
          completedSteps={0}
          totalSteps={3}
          returnTo={`/learn/${FIXTURE_SESSION_ID}`}
        />
      </DiversifiedAuthContext.Provider>,
    );

    expect(screen.getByRole("link", { name: /Sign in/i })).toBeInTheDocument();

    const moreTrigger = screen.getByTestId("lesson-more-menu");
    fireEvent.click(moreTrigger);
    const menu = screen.getByRole("menu", { name: "Lesson options" });
    expect(within(menu).getByRole("menuitem", { name: /Valuation Workbench/i })).toHaveAttribute(
      "href",
      "/learn/beta",
    );
    expect(within(menu).getByRole("menuitem", { name: /Progress/i })).toHaveAttribute(
      "href",
      "/progress",
    );
    await waitFor(() => {
      expect(
        within(menu).getByRole("menuitemcheckbox", { name: /Unlock all lessons/i }),
      ).not.toBeDisabled();
    });

    assertNoJargon(container);

    fireEvent.keyDown(menu, { key: "Escape" });
    expect(screen.queryByRole("menu", { name: "Lesson options" })).not.toBeInTheDocument();
  });

  it("fits 320px mobile when signed out by tucking theme toggle into Lesson options and enforces non-pointer popover mutual exclusion", async () => {
    stubPreferencesApi(false);

    const { rerender } = render(
      <DiversifiedAuthContext.Provider value={SIGNED_OUT_AUTH}>
        <StudioHeader
          courseTitle="Accounting"
          lessonTitle="2. Income Statements: Measuring Profits"
          syllabusOpen={false}
          onToggleSyllabus={vi.fn()}
          completedSteps={1}
          totalSteps={3}
          returnTo={`/learn/${FIXTURE_SESSION_ID}`}
          stepPopover={{
            beats: BEATS,
            currentBeatId: BEATS[1].beat_id,
            completedBeatIds: [BEATS[0].beat_id],
            visitedBeatIds: [BEATS[0].beat_id, BEATS[1].beat_id],
            onJump: vi.fn(),
            lessonTitle: "2. Income Statements: Measuring Profits",
          }}
        />
      </DiversifiedAuthContext.Provider>,
    );

    // Standalone theme toggle is hidden below sm so 320px header never overflows
    const themeBtn = screen.getByRole("button", { name: "Dark mode" });
    expect(themeBtn.className).toContain("hidden");
    expect(themeBtn.className).toContain("sm:inline-flex");

    // Non-pointer click() on StepPopover then Lesson options closes StepPopover
    const stepPill = screen.getByTestId("step-pill");
    const moreTrigger = screen.getByTestId("lesson-more-menu");
    fireEvent.click(stepPill);
    expect(screen.getByTestId("step-popover")).toBeInTheDocument();

    fireEvent.click(moreTrigger);
    expect(screen.queryByTestId("step-popover")).not.toBeInTheDocument();
    const moreMenu = screen.getByRole("menu", { name: "Lesson options" });
    const lightRadio = within(moreMenu).getByRole("menuitemradio", { name: "Light" });
    const darkRadio = within(moreMenu).getByRole("menuitemradio", { name: "Dark" });
    expect(lightRadio).toBeInTheDocument();
    expect(darkRadio).toBeInTheDocument();
    expect(lightRadio).toHaveFocus();
    fireEvent.keyDown(moreMenu, { key: "ArrowDown" });
    expect(darkRadio).toHaveFocus();

    // Reverse: clicking StepPopover closes Lesson options without pointerdown
    fireEvent.click(stepPill);
    expect(screen.queryByRole("menu", { name: "Lesson options" })).not.toBeInTheDocument();
    expect(screen.getByTestId("step-popover")).toBeInTheDocument();

    // Clicking syllabus breadcrumb closes open StepPopover without pointerdown
    fireEvent.click(screen.getByTestId("lesson-breadcrumb-trigger"));
    expect(screen.queryByTestId("step-popover")).not.toBeInTheDocument();

    // Signed-in mutual exclusion between StepPopover and AuthNavControl via non-pointer click()
    rerender(
      <DiversifiedAuthContext.Provider value={SIGNED_IN_AUTH}>
        <StudioHeader
          courseTitle="Accounting"
          lessonTitle="2. Income Statements: Measuring Profits"
          syllabusOpen={false}
          onToggleSyllabus={vi.fn()}
          completedSteps={1}
          totalSteps={3}
          returnTo={`/learn/${FIXTURE_SESSION_ID}`}
          stepPopover={{
            beats: BEATS,
            currentBeatId: BEATS[1].beat_id,
            completedBeatIds: [BEATS[0].beat_id],
            visitedBeatIds: [BEATS[0].beat_id, BEATS[1].beat_id],
            onJump: vi.fn(),
            lessonTitle: "2. Income Statements: Measuring Profits",
          }}
        />
      </DiversifiedAuthContext.Provider>,
    );

    const accountBtn = screen.getByRole("button", { name: "Account menu" });
    fireEvent.click(accountBtn);
    expect(screen.queryByTestId("step-popover")).not.toBeInTheDocument();
    expect(screen.getByRole("menu", { name: "Account menu" })).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("step-pill"));
    expect(screen.queryByRole("menu", { name: "Account menu" })).not.toBeInTheDocument();
    expect(screen.getByTestId("step-popover")).toBeInTheDocument();
  });
});
