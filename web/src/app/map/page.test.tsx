import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DiversifiedAuthContext, type DiversifiedAuthState } from "@/components/auth/authContext";
import { buildMastery } from "@/components/progress/progressFixtures";
import { ERRORS } from "@/copy/strings";
import { assertNoJargon } from "@/test/assertNoJargon";
import * as MapPageModule from "./page";
import MapPage, { metadata } from "./page";

const searchParamsMock = vi.fn(() => new URLSearchParams());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  useSearchParams: () => searchParamsMock(),
}));

const SIGNED_IN: DiversifiedAuthState = {
  enabled: true,
  loading: false,
  user: { id: "u1", email: "learner@example.com", firstName: "Pat", lastName: "Learner" },
  signOutAction: async () => {},
};

beforeEach(() => {
  searchParamsMock.mockReturnValue(new URLSearchParams());
  vi.unstubAllGlobals();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("/map page", () => {
  it("exports static Next.js 16 metadata without runtime or dynamic flags", () => {
    expect(metadata.title).toBe("Concept Map · Diversified");
    expect(metadata.robots).toEqual({ index: false, follow: false });
    expect("runtime" in MapPageModule).toBe(false);
    expect("dynamic" in MapPageModule).toBe(false);
  });

  it("renders the live Concept Map backed by /api/mastery with quiet chrome and zero jargon", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/bff/api/mastery") return Response.json(buildMastery());
      return Response.json({ detail: "unexpected" }, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const { container } = render(
      <DiversifiedAuthContext.Provider value={SIGNED_IN}>
        <MapPage />
      </DiversifiedAuthContext.Provider>,
    );

    expect(screen.getByRole("heading", { level: 1, name: "Concept Map" })).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getByRole("link", { name: "Map" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "Progress" })).toHaveAttribute("href", "/progress");
    expect(within(nav).getByRole("link", { name: "Lessons" })).toHaveAttribute("href", "/learn");

    expect(await screen.findByTestId("map-summary")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Your Concept Map/i })).toBeInTheDocument();
    expect(screen.getAllByText("The balance sheet").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Standard deviation").length).toBeGreaterThanOrEqual(1);

    // Clicking a node updates selection locally without trying to POST lesson widget events.
    fireEvent.click(screen.getAllByRole("button", { name: /Standard deviation/i })[0]);
    expect(
      fetchMock.mock.calls.some(([url]) => String(url).includes("/api/widgets/events")),
    ).toBe(false);

    // Zero banned jargon or gamification copy.
    expect(container.textContent).not.toMatch(/streak|badge|leaderboard|xp|countdown/i);
    assertNoJargon(container);
  });

  it("forwards ?concept= query parameter to /api/mastery?current_concept_id=", async () => {
    searchParamsMock.mockReturnValue(new URLSearchParams("concept=concept.income_statement"));
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/bff/api/mastery?current_concept_id=concept.income_statement") {
        return Response.json(buildMastery());
      }
      return Response.json({ detail: "unexpected" }, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <DiversifiedAuthContext.Provider value={SIGNED_IN}>
        <MapPage />
      </DiversifiedAuthContext.Provider>,
    );

    expect(await screen.findByTestId("map-summary")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/bff/api/mastery?current_concept_id=concept.income_statement",
      expect.any(Object),
    );
  });

  it("shows a calm error with Try again and recovers on retry", async () => {
    let fail = true;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        fail
          ? Response.json({ detail: "boom" }, { status: 500 })
          : Response.json(buildMastery()),
      ),
    );

    const { container } = render(
      <DiversifiedAuthContext.Provider value={SIGNED_IN}>
        <MapPage />
      </DiversifiedAuthContext.Provider>,
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("We couldn't load your concept map.");
    expect(alert).toHaveTextContent(ERRORS.generic);
    assertNoJargon(container);

    fail = false;
    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("map-summary")).toBeInTheDocument();
  });
});
