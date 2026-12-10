import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OPEN_QA_HREF } from "@/lib/course/routes";
import { LearnStudioClient, showsJourney, studioModeParam } from "./LearnStudioClient";

const push = vi.fn();
/** The address bar, as Next's navigation hooks report it to every mounted page, in view or hidden. */
let pathname = "/learn";
let query = "";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => pathname,
  useSearchParams: () => new URLSearchParams(query),
}));

vi.mock("@/components/studio/CourseJourneyView", () => ({
  CourseJourneyView: () => <div data-testid="journey-map" />,
}));

type StudioProps = {
  initialModule: string | null;
  initialPrompt: string | null;
  initialLessonId: string | null;
  initialMode: string | null;
  onNavigateCourse: (slug: string | null, mode: "course" | "qa") => void;
};

vi.mock("@/components/workspace/RagWorkspace", () => ({
  RagWorkspace: (props: StudioProps) => (
    <div
      data-testid="studio"
      data-module={props.initialModule ?? ""}
      data-lesson={props.initialLessonId ?? ""}
      data-prompt={props.initialPrompt ?? ""}
      data-mode={props.initialMode ?? ""}
    >
      <button type="button" onClick={() => props.onNavigateCourse(null, "qa")}>
        all courses
      </button>
      <button type="button" onClick={() => props.onNavigateCourse("valuation", "qa")}>
        valuation Q&amp;A
      </button>
      <button type="button" onClick={() => props.onNavigateCourse("valuation", "course")}>
        valuation course
      </button>
    </div>
  ),
}));

afterEach(() => {
  pathname = "/learn";
  query = "";
  push.mockReset();
});

describe("which page /learn is", () => {
  it("is the journey map only when nothing asks for the studio", () => {
    expect(showsJourney(undefined, new URLSearchParams(""))).toBe(true);
    for (const asked of ["module=valuation", "lesson=acc-01-financial-statements-overview", "prompt=Explain+WACC", "mode=qa"]) {
      expect(showsJourney(undefined, new URLSearchParams(asked))).toBe(false);
    }
    // A course page is always the studio, and an unrelated query parameter changes nothing.
    expect(showsJourney("accounting", new URLSearchParams(""))).toBe(false);
    expect(showsJourney(undefined, new URLSearchParams("utm_source=mail"))).toBe(true);
  });

  it("reads only the two studio modes from ?mode=", () => {
    expect(studioModeParam("qa")).toBe("qa");
    expect(studioModeParam("course")).toBe("course");
    expect(studioModeParam("exam")).toBeNull();
    expect(studioModeParam(null)).toBeNull();
  });
});

describe("LearnStudioClient", () => {
  it("renders the 7-class journey map at the bare /learn", () => {
    render(<LearnStudioClient />);
    expect(screen.getByTestId("journey-map")).toBeInTheDocument();
    expect(screen.queryByTestId("studio")).toBeNull();
  });

  it("opens the studio for Open Q&A, a prompt, a lesson or a course page", () => {
    query = "mode=qa";
    const { unmount } = render(<LearnStudioClient />);
    expect(screen.getByTestId("studio")).toHaveAttribute("data-mode", "qa");
    expect(screen.queryByTestId("journey-map")).toBeNull();
    unmount();

    pathname = "/learn/accounting";
    query = "lesson=acc-02-income-statement";
    render(<LearnStudioClient fixedModule="accounting" />);
    const studio = screen.getByTestId("studio");
    expect(studio).toHaveAttribute("data-module", "accounting");
    expect(studio).toHaveAttribute("data-lesson", "acc-02-income-statement");
  });

  it("stays the journey map while a lesson's page is in view, and follows its own address again afterwards", () => {
    const { rerender } = render(<LearnStudioClient />);
    expect(screen.getByTestId("journey-map")).toBeInTheDocument();

    // The learner opens a lesson: Next keeps this page mounted, hidden, and its hooks report the lesson's URL.
    pathname = "/learn/foundations-of-finance";
    query = "lesson=fin-05-equity-and-option-basics";
    rerender(<LearnStudioClient />);
    expect(screen.getByTestId("journey-map")).toBeInTheDocument();
    expect(screen.queryByTestId("studio")).toBeNull();

    // Back at /learn it is the journey map still; a query of its own (Open Q&A) then opens the studio.
    pathname = "/learn";
    query = "";
    rerender(<LearnStudioClient />);
    expect(screen.getByTestId("journey-map")).toBeInTheDocument();
    query = "mode=qa";
    rerender(<LearnStudioClient />);
    expect(screen.getByTestId("studio")).toHaveAttribute("data-mode", "qa");
    expect(screen.queryByTestId("journey-map")).toBeNull();
  });

  it("keeps a course page's lesson while another page is in view, and follows a lesson change on its own page", () => {
    pathname = "/learn/accounting";
    query = "lesson=acc-02-income-statement";
    const { rerender } = render(<LearnStudioClient fixedModule="accounting" />);
    expect(screen.getByTestId("studio")).toHaveAttribute("data-lesson", "acc-02-income-statement");

    pathname = "/learn";
    query = "";
    rerender(<LearnStudioClient fixedModule="accounting" />);
    expect(screen.getByTestId("studio")).toHaveAttribute("data-lesson", "acc-02-income-statement");

    pathname = "/learn/accounting";
    query = "lesson=acc-03-balance-sheet";
    rerender(<LearnStudioClient fixedModule="accounting" />);
    expect(screen.getByTestId("studio")).toHaveAttribute("data-lesson", "acc-03-balance-sheet");
  });

  it("navigates to a course page, and to all-courses Open Q&A rather than back to the journey map", () => {
    render(<LearnStudioClient fixedModule="accounting" />);
    screen.getByRole("button", { name: "all courses" }).click();
    expect(push).toHaveBeenLastCalledWith(OPEN_QA_HREF);
    screen.getByRole("button", { name: "valuation Q&A" }).click();
    expect(push).toHaveBeenLastCalledWith("/learn/valuation?mode=qa");
    screen.getByRole("button", { name: "valuation course" }).click();
    expect(push).toHaveBeenLastCalledWith("/learn/valuation");
  });
});
