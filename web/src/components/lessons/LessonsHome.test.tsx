import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CurriculumOverviewResponse } from "@/generated/api";
import { dispatchPreferencesChanged } from "@/components/chrome/preferencesEvent";
import { assertNoJargon } from "@/test/assertNoJargon";
import { LessonsHome } from "./LessonsHome";
import { allLessonIds, buildCurriculum, SAMPLE_TRACKS, withProgress } from "./lessonsFixtures";

type Reply = { status: number; body: unknown } | "network-error";

const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();

function queue(...replies: Reply[]) {
  for (const reply of replies) {
    fetchMock.mockImplementationOnce(async () => {
      if (reply === "network-error") throw new TypeError("Failed to fetch");
      return new Response(JSON.stringify(reply.body), {
        status: reply.status,
        headers: { "content-type": "application/json" },
      });
    });
  }
}

const ok = (data: CurriculumOverviewResponse): Reply => ({ status: 200, body: data });

const IN_STATISTICS = withProgress(SAMPLE_TRACKS, {
  "session.1_00_preview": { completed: true },
  "session.1_01_overview": { completed: true },
  "session.2_01_data": { started: true, doneBeats: 2 },
});

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function classSection(name: string): HTMLElement {
  const section = screen
    .getAllByTestId("class-section")
    .find((el) => within(el).queryByRole("button", { name }) !== null);
  if (!section) throw new Error(`no class ${name}`);
  return section;
}

describe("LessonsHome", () => {
  it("shows a skeleton, then calls the curriculum through the BFF", async () => {
    queue(ok(buildCurriculum()));
    const { container } = render(<LessonsHome />);
    expect(screen.getByTestId("lessons-loading")).toHaveAttribute("role", "status");
    expect(await screen.findByTestId("resume-card")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toBe("/api/bff/api/curriculum");
    assertNoJargon(container);
  });

  it("continues where the learner left off", async () => {
    queue(ok(buildCurriculum(IN_STATISTICS)));
    const { container } = render(<LessonsHome />);
    const card = await screen.findByTestId("resume-card");
    expect(card).toHaveAttribute("data-kind", "continue");
    expect(within(card).getByRole("heading", { name: "Continue where you left off" })).toBeInTheDocument();
    expect(within(card).getByText("Statistics")).toBeInTheDocument();
    expect(within(card).getByText("1. Data: Types and Sources")).toBeInTheDocument();
    expect(within(card).getByText("Step 3 of 5")).toBeInTheDocument();
    expect(within(card).getByRole("link", { name: "Continue" })).toHaveAttribute(
      "href",
      "/learn/session.2_01_data",
    );
    assertNoJargon(container);
  });

  it("starts a new learner on the first lesson", async () => {
    queue(ok(buildCurriculum()));
    const { container } = render(<LessonsHome />);
    const card = await screen.findByTestId("resume-card");
    expect(card).toHaveAttribute("data-kind", "first");
    expect(within(card).getByRole("heading", { name: "Start your first lesson" })).toBeInTheDocument();
    expect(within(card).getByText("Preview: Introduction to sessions")).toBeInTheDocument();
    expect(within(card).queryByText(/^Step /)).toBeNull();
    expect(within(card).getByRole("link", { name: "Start" })).toHaveAttribute(
      "href",
      "/learn/session.1_00_preview",
    );
    assertNoJargon(container);
  });

  it("shows a calm line once every lesson is done", async () => {
    const done = Object.fromEntries(allLessonIds(SAMPLE_TRACKS).map((id) => [id, { completed: true }]));
    queue(ok(buildCurriculum(withProgress(SAMPLE_TRACKS, done))));
    const { container } = render(<LessonsHome />);
    const card = await screen.findByTestId("resume-card");
    expect(card).toHaveAttribute("data-kind", "done");
    expect(card).toHaveTextContent("You've finished every lesson");
    expect(within(card).queryByRole("link")).toBeNull();
    assertNoJargon(container);
  });

  it("opens only the class holding the resume lesson, and lets the learner open others", async () => {
    queue(ok(buildCurriculum(IN_STATISTICS)));
    const { container } = render(<LessonsHome />);
    await screen.findByTestId("resume-card");

    const buttons = screen.getAllByRole("button", { expanded: true });
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toHaveAccessibleName("Statistics");
    expect(buttons[0]).toHaveAccessibleDescription(/0 of 2 lessons done$/);
    expect(within(classSection("Statistics")).getAllByTestId("lesson-row")).toHaveLength(2);
    expect(within(classSection("Accounting")).queryAllByTestId("lesson-row")).toHaveLength(0);
    expect(classSection("Accounting")).toHaveTextContent("2 of 2 lessons done");

    const accounting = within(classSection("Accounting")).getByRole("button", { name: "Accounting" });
    fireEvent.click(accounting);
    expect(accounting).toHaveAttribute("aria-expanded", "true");
    const panelId = accounting.getAttribute("aria-controls");
    expect(panelId && document.getElementById(panelId)).toBeTruthy();
    expect(within(classSection("Accounting")).getAllByTestId("lesson-row")).toHaveLength(2);

    fireEvent.click(within(classSection("Statistics")).getByRole("button", { name: "Statistics" }));
    expect(within(classSection("Statistics")).queryAllByTestId("lesson-row")).toHaveLength(0);
    assertNoJargon(container);
  });

  it("shows group titles and never the backend's locked reason", async () => {
    const data = buildCurriculum();
    queue(ok(data));
    const { container } = render(<LessonsHome />);
    await screen.findByTestId("resume-card");
    fireEvent.click(screen.getByRole("button", { name: "Corporate Finance" }));
    const section = classSection("Corporate Finance");
    expect(within(section).getByRole("heading", { name: "Hurdle Rates" })).toBeInTheDocument();
    expect(section).toHaveTextContent("Opens after you finish 2. Describing Data");
    expect(container).not.toHaveTextContent(/post-class/);
    assertNoJargon(container);
  });

  it("reloads when the learner unlocks all lessons, keeping the list on screen", async () => {
    queue(ok(buildCurriculum()), ok(buildCurriculum(SAMPLE_TRACKS, { unlockAll: true })));
    render(<LessonsHome />);
    await screen.findByTestId("resume-card");
    expect(screen.getAllByTestId("lesson-row").map((row) => row.dataset.status)).toEqual(["next", "locked"]);

    act(() => dispatchPreferencesChanged({ unlock_all: true }));
    expect(screen.queryByTestId("lessons-loading")).toBeNull();
    await vi.waitFor(() =>
      expect(screen.getAllByTestId("lesson-row").map((row) => row.dataset.status)).toEqual(["next", "next"]),
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("shows a plain error with Try again, and retries", async () => {
    queue({ status: 504, body: { detail: "upstream timeout" } }, ok(buildCurriculum()));
    const { container } = render(<LessonsHome />);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("We couldn't reach the lesson service. Please try again in a moment.");
    expect(alert).not.toHaveTextContent(/timeout|504/);
    assertNoJargon(container);

    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(screen.getByTestId("lessons-loading")).toBeInTheDocument();
    expect(await screen.findByTestId("resume-card")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("says the lesson service is out of reach when the network fails", async () => {
    queue("network-error");
    render(<LessonsHome />);
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't reach the lesson service.");
  });

  it("asks the learner to sign in when the session has ended", async () => {
    queue({ status: 401, body: { detail: "Not authenticated" } });
    const { container } = render(<LessonsHome />);
    const prompt = await screen.findByTestId("lessons-sign-in");
    expect(prompt).toHaveTextContent("Please sign in to continue.");
    expect(within(prompt).getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login?returnTo=%2Flearn",
    );
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    assertNoJargon(container);
  });

  it("ignores a reply that arrives after the page has gone", async () => {
    let resolve: (response: Response) => void = () => undefined;
    fetchMock.mockImplementationOnce(() => new Promise<Response>((r) => (resolve = r)));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { unmount } = render(<LessonsHome />);
    unmount();
    await act(async () => resolve(new Response(JSON.stringify(buildCurriculum()), { status: 200 })));
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});
