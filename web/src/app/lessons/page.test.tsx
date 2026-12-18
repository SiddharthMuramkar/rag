import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DiversifiedAuthContext, type DiversifiedAuthState } from "@/components/auth/authContext";
import { COURSE_TOTALS } from "@/generated/courseOutline";
import { assertNoJargon } from "@/test/assertNoJargon";
import PublicLessonsPage, { metadata } from "./page";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const GUEST: DiversifiedAuthState = { enabled: true, loading: false, user: null };
const fetchSpy = vi.fn(async () => new Response("{}", { status: 200 }));

beforeEach(() => {
  fetchSpy.mockClear();
  vi.stubGlobal("fetch", fetchSpy);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("PublicLessonsPage (/lessons)", () => {
  it("exports indexable public metadata with canonical /lessons", () => {
    expect(metadata.title).toBe(`All ${COURSE_TOTALS.lessons} Lessons — Diversified`);
    expect(metadata.alternates?.canonical).toBe("/lessons");
    expect(metadata.robots).toEqual({ index: true, follow: true });
  });

  it("renders public header with active Lessons link, main catalog, all 7 classes, footer, and zero jargon or fetch", () => {
    const { container } = render(
      <DiversifiedAuthContext.Provider value={GUEST}>
        <PublicLessonsPage />
      </DiversifiedAuthContext.Provider>,
    );

    const header = container.querySelector('header[data-variant="public"]');
    expect(header).not.toBeNull();
    const mainNav = within(header as HTMLElement).getByRole("navigation", { name: "Main" });
    expect(within(mainNav).getByRole("link", { name: "Lessons" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    const main = container.querySelector("main#main-content");
    expect(main).not.toBeNull();
    expect(
      within(main as HTMLElement).getByRole("heading", {
        level: 1,
        name: `All ${COURSE_TOTALS.lessons} lessons, in order`,
      }),
    ).toBeInTheDocument();
    expect(within(main as HTMLElement).getAllByTestId("catalog-class")).toHaveLength(
      COURSE_TOTALS.tracks,
    );

    expect(screen.getByRole("contentinfo")).toBeInTheDocument();

    const hrefs = Array.from(container.querySelectorAll("a")).map(
      (a) => a.getAttribute("href") ?? "",
    );
    expect(hrefs.some((href) => href.startsWith("/dev") || href.startsWith("/map"))).toBe(false);

    const ours = container.cloneNode(true) as HTMLElement;
    ours.querySelectorAll("[data-course-content]").forEach((node) => node.remove());
    const text = (ours.textContent ?? "").toLowerCase();
    expect(text).not.toMatch(/\bfree\b/);
    expect(text).not.toMatch(/[$€£]\s?\d/);

    assertNoJargon(container);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
