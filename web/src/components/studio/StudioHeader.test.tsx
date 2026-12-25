import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DiversifiedAuthContext, type DiversifiedAuthState } from "@/components/auth/authContext";
import { RoomHeader, type RoomHeaderPage } from "@/components/player/RoomHeader";
import { LABS } from "@/copy/labs";
import { PLAYER } from "@/copy/player";
import { assertNoJargon } from "@/test/assertNoJargon";
import { fakeBackend, lessonAt } from "@/test/learner";
import { StudioHeader } from "./StudioHeader";

const FIRST_LESSON = lessonAt(0);
const SESSION_ID = lessonAt(1);

const LESSON_PAGES: readonly RoomHeaderPage[] = [
  {
    place: 1,
    label: PLAYER.goToStep(1, "Revenue vs. earnings"),
    title: "Revenue vs. earnings",
    done: true,
  },
  {
    place: 2,
    label: PLAYER.goToStep(2, "Operating margins"),
    title: "Operating margins",
    done: false,
  },
  {
    place: 3,
    label: PLAYER.goToStep(3, "From operating to net income"),
    title: "From operating to net income",
    done: false,
  },
];

const PRACTICE_PAGES: readonly RoomHeaderPage[] = [
  { place: 1, label: LABS.goTo(1, "Cash from sales"), title: "Cash from sales", done: true },
  { place: 2, label: LABS.goTo(2, "Working capital"), title: "Working capital", done: false },
  { place: 3, label: LABS.goTo(3, "Reinvestment"), title: "Reinvestment", done: false },
  { place: 4, label: LABS.goTo(4, "Your call"), title: "Your call", done: false },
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

const SIGNED_OUT_AUTH: DiversifiedAuthState = {
  enabled: true,
  loading: false,
  user: null,
};

const routerMock = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => routerMock,
}));

beforeEach(() => {
  routerMock.push.mockReset();
  routerMock.refresh.mockReset();
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("RoomHeader & StudioHeader", () => {
  it("renders the 52px Liquid Glass bar, Lessons back link, course/lesson breadcrumb, step nav, step pill, and 2px progress hairline with zero jargon", () => {
    const onGo = vi.fn();

    const { container } = render(
      <DiversifiedAuthContext.Provider value={SIGNED_IN_AUTH}>
        <RoomHeader
          back={{ href: "/learn", text: PLAYER.back, label: PLAYER.backLabel }}
          courseTitle="Accounting"
          title="Income Statements"
          pagesLabel={PLAYER.steps}
          pages={LESSON_PAGES}
          at={2}
          onGo={onGo}
          returnTo={`/learn/${SESSION_ID}`}
        />
      </DiversifiedAuthContext.Provider>,
    );

    const header = screen.getByRole("banner");
    expect(header).toHaveAttribute("data-variant", "lesson");
    expect(header.className).toContain("lg-glass-bar");
    expect(header.className).toContain("pl-head");
    expect(header.style.height).toBe("52px");

    const backLink = screen.getByRole("link", { name: PLAYER.backLabel });
    expect(backLink).toHaveAttribute("href", "/learn");
    expect(backLink.className).toContain("lg-btn-ghost");
    expect(backLink.className).toContain("lg-pill");
    expect(backLink).toHaveTextContent("Lessons");

    const breadcrumb = screen.getByTestId("lesson-breadcrumb-trigger");
    expect(breadcrumb.className).toContain("lg-glass-pill");
    expect(breadcrumb).toHaveTextContent("Accounting");
    expect(breadcrumb).toHaveTextContent("/");
    expect(breadcrumb).toHaveTextContent("Income Statements");
    expect(breadcrumb).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("heading", { level: 1 })).toContainElement(breadcrumb);

    // The three bars are a look only: one pill is the control for moving between steps.
    expect(screen.queryByRole("navigation", { name: PLAYER.steps })).not.toBeInTheDocument();
    const bars = container.querySelectorAll(".pl-steps > span");
    expect(bars).toHaveLength(3);
    expect(bars[0]).toHaveAttribute("data-done", "true");
    expect(container.querySelector(".pl-steps")).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelectorAll(".pl-steps button")).toHaveLength(0);

    const stepPill = screen.getByTestId("step-pill");
    expect(stepPill.className).toContain("lg-pill");
    expect(stepPill).toHaveTextContent("Step 2 of 3");
    expect(stepPill).toHaveAttribute("aria-expanded", "false");

    const hairline = screen.getByTestId("lesson-progress-hairline");
    const fill = hairline.firstElementChild as HTMLElement;
    expect(fill.className).toContain("lg-glass-progress-fill");
    expect(fill.style.width).toBe("33%");

    // Neither overlay is mounted before first tap.
    expect(screen.queryByTestId("step-popover")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Course syllabus" })).not.toBeInTheDocument();

    expect(container.textContent).not.toMatch(/\bstudio\b/i);
    assertNoJargon(container);
  });

  it("lazily loads StepPopover on first tap of the step pill and shows Wrap-up with 100% hairline on step 4", async () => {
    const onGo = vi.fn();

    const { rerender } = render(
      <DiversifiedAuthContext.Provider value={SIGNED_IN_AUTH}>
        <RoomHeader
          back={{ href: "/learn", text: PLAYER.back, label: PLAYER.backLabel }}
          courseTitle="Accounting"
          title="Income Statements"
          pagesLabel={PLAYER.steps}
          pages={LESSON_PAGES}
          at={1}
          onGo={onGo}
          returnTo={`/learn/${SESSION_ID}`}
        />
      </DiversifiedAuthContext.Provider>,
    );

    const stepPill = screen.getByTestId("step-pill");
    expect(stepPill).toHaveTextContent("Step 1 of 3");
    expect(screen.queryByTestId("step-popover")).not.toBeInTheDocument();

    fireEvent.click(stepPill);
    const popover = await screen.findByTestId("step-popover");
    expect(stepPill).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(within(popover).getByRole("button", { name: /Operating margins/i }));
    expect(onGo).toHaveBeenCalledWith(2);
    await waitFor(() => {
      expect(screen.queryByTestId("step-popover")).not.toBeInTheDocument();
    });

    // Step 4 on a 3-step lesson renders "Wrap-up" pill and fills the 2px hairline completely.
    rerender(
      <DiversifiedAuthContext.Provider value={SIGNED_IN_AUTH}>
        <RoomHeader
          back={{ href: "/learn", text: PLAYER.back, label: PLAYER.backLabel }}
          courseTitle="Accounting"
          title="Income Statements"
          pagesLabel={PLAYER.steps}
          pages={LESSON_PAGES.map((p) => ({ ...p, done: true }))}
          at={4}
          onGo={onGo}
          returnTo={`/learn/${SESSION_ID}`}
        />
      </DiversifiedAuthContext.Provider>,
    );

    expect(screen.getByTestId("step-pill")).toHaveTextContent("Wrap-up");
    const fill = screen.getByTestId("lesson-progress-hairline").firstElementChild as HTMLElement;
    expect(fill.style.width).toBe("100%");
  });

  it("lazily loads SyllabusDrawer on first tap of the breadcrumb pill and restores clean state on close", async () => {
    const backend = fakeBackend({ finished: [FIRST_LESSON], begun: { [SESSION_ID]: 2 } });
    const onGo = vi.fn();

    render(
      <DiversifiedAuthContext.Provider value={SIGNED_IN_AUTH}>
        <RoomHeader
          back={{ href: "/learn", text: PLAYER.back, label: PLAYER.backLabel }}
          title="Income Statements"
          pagesLabel={PLAYER.steps}
          pages={LESSON_PAGES}
          at={2}
          onGo={onGo}
          returnTo={`/learn/${SESSION_ID}`}
        />
      </DiversifiedAuthContext.Provider>,
    );

    // SyllabusDrawer is never loaded before first click.
    expect(screen.queryByRole("dialog", { name: "Course syllabus" })).not.toBeInTheDocument();
    expect(backend.calls).toHaveLength(0);

    const trigger = screen.getByTestId("lesson-breadcrumb-trigger");
    fireEvent.click(trigger);

    const drawer = await screen.findByRole("dialog", { name: "Course syllabus" });
    expect(drawer).toBeInTheDocument();
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    await waitFor(() => {
      expect(backend.calls).toEqual(["GET /api/curriculum"]);
    });

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Course syllabus" })).not.toBeInTheDocument();
    });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("enforces mutual exclusion across breadcrumb, StepPopover, and signed-in account menu without pointer events", async () => {
    fakeBackend({ finished: [FIRST_LESSON], begun: { [SESSION_ID]: 2 } });
    render(
      <DiversifiedAuthContext.Provider value={SIGNED_IN_AUTH}>
        <RoomHeader
          back={{ href: "/learn", text: PLAYER.back, label: PLAYER.backLabel }}
          courseTitle="Accounting"
          title="Income Statements"
          pagesLabel={PLAYER.steps}
          pages={LESSON_PAGES}
          at={2}
          onGo={vi.fn()}
          returnTo={`/learn/${SESSION_ID}`}
        />
      </DiversifiedAuthContext.Provider>,
    );

    // Open StepPopover first.
    fireEvent.click(screen.getByTestId("step-pill"));
    expect(await screen.findByTestId("step-popover")).toBeInTheDocument();

    // Opening the signed-in account menu closes StepPopover.
    const accountBtn = screen.getByRole("button", { name: "Account menu" });
    fireEvent.click(accountBtn);
    expect(screen.queryByTestId("step-popover")).not.toBeInTheDocument();
    expect(screen.getByRole("menu")).toBeInTheDocument();

    // Re-opening StepPopover closes the account menu.
    fireEvent.click(screen.getByTestId("step-pill"));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(await screen.findByTestId("step-popover")).toBeInTheDocument();

    // Opening the syllabus breadcrumb closes StepPopover.
    fireEvent.click(screen.getByTestId("lesson-breadcrumb-trigger"));
    expect(screen.queryByTestId("step-popover")).not.toBeInTheDocument();
    expect(await screen.findByRole("dialog", { name: "Course syllabus" })).toBeInTheDocument();
  });

  it("preserves PracticePage compatibility without courseTitle or sessionId", async () => {
    const onGo = vi.fn();

    const { container } = render(
      <DiversifiedAuthContext.Provider value={SIGNED_OUT_AUTH}>
        <RoomHeader
          back={{ href: "/learn/lab/1_1", text: LABS.back, label: LABS.backLabel }}
          title={
            <span className="inline-flex items-center gap-2">
              <span>Costco</span>
              <span data-testid="practice-header-year">2025</span>
            </span>
          }
          pagesLabel={LABS.steps}
          pages={PRACTICE_PAGES}
          at={4}
          onGo={onGo}
          returnTo="/learn/lab/1_1/cost"
        />
      </DiversifiedAuthContext.Provider>,
    );

    expect(screen.getByRole("link", { name: LABS.backLabel })).toHaveAttribute(
      "href",
      "/learn/lab/1_1",
    );
    expect(screen.queryByTestId("lesson-breadcrumb-trigger")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Costco2025");
    expect(screen.getByTestId("practice-header-year")).toHaveTextContent("2025");

    // Four-page practices show "Step 4 of 4" on step 4 and draw 4 bars (a look only).
    expect(container.querySelectorAll(".pl-steps > span")).toHaveLength(4);
    expect(screen.getByTestId("step-pill")).toHaveTextContent("Step 4 of 4");

    // Signed-out slot shows Sign in link.
    expect(screen.getByRole("link", { name: /Sign in/i })).toBeInTheDocument();

    // Clicking step pill still opens StepPopover lazily on practices.
    fireEvent.click(screen.getByTestId("step-pill"));
    expect(await screen.findByTestId("step-popover")).toBeInTheDocument();

    assertNoJargon(container);
  });

  it("hides step controls and bottom hairline while locked and supports the StudioHeader compatibility alias", () => {
    const onToggleSyllabus = vi.fn();

    const { container } = render(
      <DiversifiedAuthContext.Provider value={SIGNED_OUT_AUTH}>
        <StudioHeader
          courseTitle="Valuation"
          lessonTitle="Intrinsic Value"
          syllabusOpen={true}
          onToggleSyllabus={onToggleSyllabus}
          returnTo="/learn/session.5_01_intro"
        />
      </DiversifiedAuthContext.Provider>,
    );

    expect(screen.getByRole("link", { name: PLAYER.backLabel })).toHaveAttribute("href", "/learn");
    expect(screen.queryByTestId("step-pill")).not.toBeInTheDocument();
    expect(screen.queryByTestId("lesson-progress-hairline")).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: PLAYER.steps })).not.toBeInTheDocument();

    const trigger = screen.getByTestId("lesson-breadcrumb-trigger");
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(trigger).toHaveTextContent("Valuation");
    expect(trigger).toHaveTextContent("Intrinsic Value");

    // Controlled mode delegates to onToggleSyllabus without mounting an internal drawer.
    fireEvent.click(trigger);
    expect(onToggleSyllabus).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog", { name: "Course syllabus" })).not.toBeInTheDocument();

    expect(container.textContent).not.toMatch(/\bstudio\b/i);
    assertNoJargon(container);
  });
});
