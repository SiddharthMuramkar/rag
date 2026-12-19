import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DiversifiedAuthContext, type DiversifiedAuthState } from "@/components/auth/authContext";
import { buildBriefs, buildCurriculum, buildMastery } from "@/components/progress/progressFixtures";
import { assertNoJargon } from "@/test/assertNoJargon";
import ProgressPage, { metadata } from "./page";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

const SIGNED_IN: DiversifiedAuthState = {
  enabled: true,
  loading: false,
  user: { id: "u1", email: "learner@example.com", firstName: "Pat", lastName: "Learner" },
  signOutAction: async () => {},
};

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/bff/api/curriculum") return Response.json(buildCurriculum());
      if (url === "/api/bff/api/mastery") return Response.json(buildMastery());
      if (url === "/api/bff/api/labs/briefs") return Response.json(buildBriefs());
      return Response.json({ detail: "unexpected" }, { status: 404 });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("/progress page", () => {
  it("renders the app header with Progress active and the heading", async () => {
    const { container } = render(
      <DiversifiedAuthContext.Provider value={SIGNED_IN}>
        <ProgressPage />
      </DiversifiedAuthContext.Provider>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Your progress" })).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getByRole("link", { name: "Progress" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "Map" })).toHaveAttribute("href", "/map");
    expect(within(nav).getByRole("link", { name: "Lessons" })).not.toHaveAttribute("aria-current");
    expect(within(nav).queryByRole("link", { name: "History" })).toBeNull();
    const main = container.querySelector("main#main-content");
    expect(main).not.toBeNull();
    expect(within(main as HTMLElement).getByRole("link", { name: "View History" })).toHaveAttribute(
      "href",
      "/history",
    );
    expect(await screen.findByTestId("progress-know")).toBeInTheDocument();
    expect(metadata.title).toBe("Your progress · Diversified");
    assertNoJargon(container);
  });
});
