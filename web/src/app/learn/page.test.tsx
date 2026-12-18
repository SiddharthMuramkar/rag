import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DiversifiedAuthContext,
  type DiversifiedAuthState,
} from "@/components/auth/authContext";
import { buildCurriculum } from "@/components/lessons/lessonsFixtures";
import { assertNoJargon } from "@/test/assertNoJargon";
import * as pageModule from "./page";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const SIGNED_IN: DiversifiedAuthState = {
  enabled: true,
  loading: false,
  user: { id: "u1", email: "learner@example.com", firstName: "Pat", lastName: "Learner" },
  signOutAction: async () => {},
};

let unlockAll = false;
const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (url === "/api/bff/api/curriculum/preferences" && init?.method === "PUT") {
    unlockAll = (JSON.parse(String(init.body)) as { unlock_all: boolean }).unlock_all;
    return Response.json({ unlock_all: unlockAll });
  }
  if (url === "/api/bff/api/curriculum") {
    return Response.json(buildCurriculum(undefined, { unlockAll }));
  }
  return Response.json({ detail: "unexpected" }, { status: 404 });
});

beforeEach(() => {
  unlockAll = false;
  fetchMock.mockClear();
  refresh.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

function renderPage() {
  const LessonsPage = pageModule.default;
  return render(
    <DiversifiedAuthContext.Provider value={SIGNED_IN}>
      <LessonsPage />
    </DiversifiedAuthContext.Provider>,
  );
}

function curriculumGets(): number {
  return fetchMock.mock.calls.filter(([url, init]) => String(url) === "/api/bff/api/curriculum" && init?.method === "GET").length;
}

describe("/learn page", () => {
  it("renders the app header, the Lessons heading and the lessons", async () => {
    const { container } = renderPage();
    expect(screen.getByRole("heading", { level: 1, name: "Lessons" })).toBeInTheDocument();
    expect(container.querySelector("main#main-content")).not.toBeNull();
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getByRole("link", { name: "Lessons" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "Progress" })).not.toHaveAttribute("aria-current");
    expect(await screen.findByTestId("resume-card")).toBeInTheDocument();
    assertNoJargon(container);
  });

  it("sets a plain page title and exports no segment config", () => {
    expect(pageModule.metadata.title).toBe("Lessons · Diversified");
    expect(Object.keys(pageModule).sort()).toEqual(["default", "metadata"]);
  });

  it("reloads the list after Unlock all lessons in the account menu", async () => {
    renderPage();
    await screen.findByTestId("resume-card");
    expect(screen.getAllByTestId("lesson-row").map((row) => row.dataset.status)).toEqual(["next", "locked"]);

    fireEvent.click(screen.getByRole("button", { name: "Account" }));
    const unlock = await screen.findByRole("menuitemcheckbox", { name: "Unlock all lessons" });
    await waitFor(() => expect(unlock).not.toHaveAttribute("aria-disabled"));
    fireEvent.click(unlock);

    await waitFor(() =>
      expect(screen.getAllByTestId("lesson-row").map((row) => row.dataset.status)).toEqual(["next", "next"]),
    );
    expect(refresh).toHaveBeenCalled();
    expect(curriculumGets()).toBe(3); // page load, menu load, reload after the change
  });
});
