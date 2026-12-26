import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PROGRESS_COPY } from "@/copy/glass/progress";
import { forgetProgress } from "@/lib/keptProgress";
import { LESSON_ORDER } from "@/lib/progress";
import { lessonSlug } from "@/lib/links";
import { assertNoJargon } from "@/test/assertNoJargon";
import { fakeBackend, firstLessons } from "@/test/learner";
import { renderSignedIn } from "@/test/signedIn";
import * as page from "./page";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/lib/lessons", async (original) => ({
  ...(await original<typeof import("@/lib/lessons")>()),
  loadOutline: async () =>
    Object.fromEntries(
      LESSON_ORDER.map((id) => [
        lessonSlug(id),
        [1, 2, 3].map((step) => ({
          title: `Step ${step}`,
          goal: `You can explain ${lessonSlug(id)} step ${step}.`,
        })),
      ]),
    ),
}));

beforeEach(() => {
  window.localStorage.clear();
  forgetProgress();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("/progress", () => {
  it("is a static page with Liquid Glass metadata kept out of search engines", () => {
    fakeBackend({}, "silent");
    const { container } = renderSignedIn(<page.default />);
    expect(
      screen.getByRole("heading", { level: 1, name: PROGRESS_COPY.title }),
    ).toBeInTheDocument();
    expect(page.metadata).toMatchObject({
      title: `${PROGRESS_COPY.title} · Diversified`,
      description: PROGRESS_COPY.intro,
      robots: { index: false, follow: false },
    });
    expect(Object.keys(page).sort()).toEqual(["default", "metadata"]);
    expect(container.querySelector("main#main-content")).not.toBeNull();
    assertNoJargon(container);
  });

  it("renders LearnerHeader with Progress active, dashboard sections, and zero /map or /dev links", async () => {
    fakeBackend({ finished: firstLessons(2) });
    const { container } = renderSignedIn(<page.default />);

    const header = screen.getByRole("banner");
    expect(header).toHaveClass("lg-glass-bar");
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getByRole("link", { name: "Progress" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(nav).getByRole("link", { name: "Lessons" })).not.toHaveAttribute("aria-current");
    expect(within(nav).queryByRole("link", { name: /map/i })).toBeNull();
    expect(container.querySelector('a[href^="/map"]')).toBeNull();
    expect(container.querySelector('a[href^="/dev"]')).toBeNull();

    expect(await screen.findByTestId("progress-classes")).toBeInTheDocument();
    expect(await screen.findByTestId("progress-know")).toBeInTheDocument();
    expect(await screen.findByTestId("progress-refresh")).toBeInTheDocument();
    expect(await screen.findByTestId("progress-decision-briefs")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\bStudio\b/);
    assertNoJargon(container);
  });
});
