import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TEST_COPY } from "@/copy/glass/assessment";
import { BRAND, NAV } from "@/copy/glass/strings";
import { SHORT_TEST as T } from "@/copy/shortTest";
import { BffError } from "@/lib/bff";
import { readSignIn, signedIn } from "@/lib/signIn";
import { assertNoJargon } from "@/test/assertNoJargon";
import { takeTime } from "@/test/takeTime";
import { ShortTestPage } from "./ShortTestPage";
import { handOver, startTest } from "./start";
import { finished, LESSON, openTest, TEST_ID, type Mark } from "./testFixtures";

const net = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), push: vi.fn(), id: "asmt.first" }));
vi.mock("@/lib/bff", async (original) => ({ ...(await original<typeof import("@/lib/bff")>()), bffGet: net.get, bffPost: net.post }));
vi.mock("next/navigation", () => ({ useParams: () => ({ assessmentId: net.id }), useRouter: () => ({ push: net.push, prefetch: vi.fn() }) }));
vi.mock("@/components/auth/AuthOrThemeSlot", () => ({ AuthOrThemeSlot: () => null }));

const PATH = `/api/assessment/${TEST_ID}`;
const questions = LESSON.test;
const prompt = (n: number) => screen.findByRole("heading", { level: 2, name: questions[n].prompt });
const answer = (n: number, i: number) => screen.getByRole("button", { name: questions[n].choices[i].text });
const button = (name: string) => screen.getByRole("button", { name });
const press = (key: string) => fireEvent.keyDown(document.activeElement ?? window, { key });
const saved = (n: number, i: number) => [`${PATH}/save`, { item_id: `item.1_02_income_statements_t${n + 1}`, answer: { selected_option_id: `opt_${i + 1}` } }, { keepalive: true }];
const down = (status: number, detail: unknown = null) => new BffError(status ? "server" : "unreachable", status, detail);
const kept = () => JSON.parse(window.localStorage.getItem(`diversified:test:${TEST_ID}`) ?? "null") as { unsaved: Record<string, string>; at: number } | null;
/** Everything on screen that isn't part of a question. */
const chrome = (root: HTMLElement) => {
  const copy = root.cloneNode(true) as HTMLElement;
  copy.querySelectorAll("[data-course-content]").forEach((node) => node.remove());
  return copy.textContent ?? "";
};

beforeEach(() => {
  takeTime();
  net.id = TEST_ID;
  window.localStorage.clear();
  window.scrollTo = vi.fn();
  net.get.mockResolvedValue(openTest());
  net.post.mockResolvedValue({});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

describe("taking the test", () => {
  it("renders the Liquid Glass header, question pills, glass card, and choice cards with no answers leaked", async () => {
    const { container } = render(<ShortTestPage />);
    await prompt(0);

    const header = screen.getByRole("banner");
    expect(header).toHaveClass("lg-glass-bar");
    expect(within(header).getByRole("navigation", { name: NAV.mainLabel })).toBeInTheDocument();
    expect(within(header).getByRole("link", { name: T.back })).toHaveAttribute("href", `/learn/${LESSON.session_id}`);
    expect(within(header).getByRole("link", { name: BRAND.homeLabel })).toHaveAttribute("href", "/");

    const title = screen.getByRole("heading", { level: 1 });
    expect(title).toHaveTextContent(`${TEST_COPY.headingPrefix}When a sale counts, and what it cost`);
    expect(screen.getByText(T.question(1, questions.length))).toBeInTheDocument();
    expect(screen.getByText(TEST_COPY.calmLine)).toBeInTheDocument();
    expect(screen.getByText(`0 of ${questions.length} ${TEST_COPY.answered}`)).toBeInTheDocument();

    const card = container.querySelector(".lg-glass-card");
    const bar = container.querySelector(".st-bar");
    expect(card).toBeInTheDocument();
    expect(bar).toBeInTheDocument();
    // Keep .st-bar outside .lg-glass-card so backdrop-filter never traps mobile position: fixed.
    expect(card?.contains(bar)).toBe(false);
    const navButtons = within(screen.getByRole("navigation", { name: T.dots })).getAllByRole("button");
    expect(navButtons).toHaveLength(questions.length);
    expect(navButtons[0]).toHaveAttribute("aria-current", "step");

    expect(answer(0, 1)).toHaveClass("fin-option-card");
    expect(answer(0, 1)).not.toHaveClass("fin-option-card-selected");
    expect(button(T.next)).toHaveClass("lg-btn-glass");

    fireEvent.click(answer(0, 1));
    expect(answer(0, 1)).toHaveClass("fin-option-card-selected");
    expect(button(T.next)).toHaveClass("lg-btn-primary");
    expect(screen.getByText(`1 of ${questions.length} ${TEST_COPY.answered}`)).toBeInTheDocument();

    expect(container.textContent ?? "").not.toMatch(/isolated|frozen|post-class|certified|\bStudio\b|\b\d{1,2}:\d{2}\b/i);
    assertNoJargon(container);
  });

  it("shows one question and saves an answer the moment it's tapped", async () => {
    const { container } = render(<ShortTestPage />);
    await prompt(0);
    expect(screen.queryByText(questions[1].prompt)).not.toBeInTheDocument();
    expect(button(T.next)).toHaveAttribute("data-ready", "false");
    fireEvent.click(answer(0, 1));
    expect(answer(0, 1)).toHaveAttribute("aria-pressed", "true");
    expect(button(T.next)).toHaveAttribute("data-ready", "true");
    await waitFor(() => expect(net.post).toHaveBeenCalledWith(...saved(0, 1)));
    await waitFor(() => expect(kept()?.unsaved).toEqual({}));
    for (const { reply } of questions[0].choices) expect(container).not.toHaveTextContent(reply);
    assertNoJargon(container);
  });

  it("goes on without an answer, back, and anywhere by its dot", async () => {
    render(<ShortTestPage />);
    await prompt(0);
    fireEvent.click(button(T.next));
    expect(await prompt(1)).toHaveFocus();
    expect(screen.getByText(T.hisOwn)).toBeInTheDocument();
    fireEvent.click(button(T.previous));
    await prompt(0);
    fireEvent.click(button(T.dot(5, false)));
    await prompt(4);
    expect(screen.queryByRole("button", { name: T.next })).not.toBeInTheDocument();
  });

  it("works from the keyboard: numbers pick, arrows and Enter move", async () => {
    render(<ShortTestPage />);
    await prompt(0);
    press("2");
    expect(answer(0, 1)).toHaveAttribute("aria-pressed", "true");
    press("Enter");
    await prompt(1);
    press("ArrowLeft");
    await prompt(0);
    press("ArrowDown");
    press("ArrowDown");
    press("ArrowDown");
    expect(answer(0, 2)).toHaveFocus();
    press("ArrowRight");
    await prompt(1);
    press("9");
    expect(screen.queryByRole("button", { pressed: true })).not.toBeInTheDocument();
    button(T.previous).focus();
    press("1"); // the focus is on another button, so the key isn't for an answer
    expect(screen.queryByRole("button", { pressed: true })).not.toBeInTheDocument();
  });

  it("comes back to the first blank question with the saved answers in place", async () => {
    net.get.mockResolvedValue(openTest({ 0: 2, 1: 0 }));
    render(<ShortTestPage />);
    await prompt(2);
    fireEvent.click(button(T.dot(1, true)));
    await prompt(0);
    expect(answer(0, 2)).toHaveAttribute("aria-pressed", "true");
  });

  it("always says which questions are blank first, then lets them finish anyway", async () => {
    net.get.mockResolvedValue(openTest({ 0: 0, 2: 0, 4: 0 }));
    render(<ShortTestPage />);
    await prompt(1);
    fireEvent.click(button(T.dot(5, true)));
    await prompt(4);
    fireEvent.click(button(T.finish));
    expect(screen.getByRole("alert")).toHaveTextContent("Questions 2 and 4 are still blank.");
    fireEvent.click(button(T.goTo(2)));
    await prompt(1);
    fireEvent.click(button(T.dot(5, true)));
    await prompt(4);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    fireEvent.click(button(T.finish));
    expect(screen.getByRole("alert")).toHaveTextContent("Questions 2 and 4 are still blank.");
    expect(net.post).not.toHaveBeenCalled();
    net.post.mockResolvedValue(finished(["right", "blank", "right", "blank", "right"]));
    fireEvent.click(button(T.finish));
    expect(button(T.finishing)).toBeDisabled();
    expect(await screen.findByRole("heading", { name: T.headline(3, 5, false) })).toHaveFocus();
    expect(net.post).toHaveBeenLastCalledWith(`${PATH}/submit`);
  });
});

describe("a press that comes too soon", () => {
  it("doesn't skip a question, and never hands in blanks nobody was told about", async () => {
    net.get.mockResolvedValue(openTest({ 0: 0, 1: 0, 2: 0 }));
    render(<ShortTestPage />);
    await prompt(3);
    let now = performance.now();
    vi.spyOn(performance, "now").mockImplementation(() => now);
    fireEvent.click(button(T.next));
    now += 180;
    fireEvent.click(button(T.finish));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    now += 1000;
    fireEvent.click(button(T.finish));
    fireEvent.click(button(T.finish));
    expect(screen.getByRole("alert")).toHaveTextContent("Questions 4 and 5 are still blank.");
    expect(net.post).not.toHaveBeenCalled();
  });
});

describe("when someone is signed out in the middle", () => {
  afterEach(() => signedIn());

  it("stays on the question, keeps the answers, and saves them once they're back", async () => {
    net.post.mockRejectedValueOnce(new BffError("auth_required", 401, null)).mockRejectedValueOnce(new BffError("auth_required", 401, null));
    render(<ShortTestPage />);
    await prompt(0);
    fireEvent.click(answer(0, 1));
    fireEvent.click(button(T.dot(5, false)));
    await prompt(4);
    fireEvent.click(button(T.finish)); // says what's blank
    fireEvent.click(button(T.finish));
    await waitFor(() => expect(readSignIn()).toBe("out"));
    expect(button(T.finish)).toBeEnabled();
    expect(screen.queryByText(T.notSaved)).not.toBeInTheDocument();
    expect(Object.values(kept()?.unsaved ?? {})).toEqual(["opt_2"]);
    net.post.mockResolvedValue(finished(["missed", "blank", "blank", "blank", "blank"]));
    fireEvent.click(button(T.finish));
    expect(await screen.findByTestId("test-result")).toBeInTheDocument();
  });
});

describe("when the connection comes and goes", () => {
  it("keeps answers on the device while offline and saves them once it's back", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    net.post.mockRejectedValue(down(0));
    render(<ShortTestPage />);
    await prompt(0);
    fireEvent.click(answer(0, 1));
    expect(await screen.findByText(T.offline)).toBeInTheDocument();
    fireEvent.click(button(T.next));
    await prompt(1);
    fireEvent.click(answer(1, 0));
    expect(Object.values(kept()?.unsaved ?? {})).toEqual(["opt_2", "opt_1"]);

    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    net.post.mockReset();
    net.post.mockResolvedValue({});
    await act(async () => {}); // the send that couldn't leave has given up
    act(() => void window.dispatchEvent(new Event("online")));
    await waitFor(() => expect(kept()?.unsaved).toEqual({}));
    expect(net.post.mock.calls).toEqual([saved(0, 1), saved(1, 0)]);
    expect(screen.queryByText(T.offline)).not.toBeInTheDocument();
  });

  it("puts back an answer that never reached the server, on the question it belongs to", async () => {
    window.localStorage.setItem(`diversified:test:${TEST_ID}`, JSON.stringify({ unsaved: { "item.1_02_income_statements_t4": "opt_3", "item.gone": "opt_1" }, at: 3 }));
    render(<ShortTestPage />);
    await prompt(3);
    expect(answer(3, 2)).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(net.post.mock.calls).toEqual([saved(3, 2)]));
  });

  it("never hands in before every answer has been saved", async () => {
    net.get.mockResolvedValue(openTest({ 0: 0, 1: 0, 2: 0, 3: 0 }));
    net.post.mockRejectedValue(down(503));
    render(<ShortTestPage />);
    await prompt(4);
    fireEvent.click(answer(4, 0));
    fireEvent.click(button(T.finish));
    expect(await screen.findByRole("alert")).toHaveTextContent(T.noResultYet);
    expect(net.post.mock.calls.every(([path]) => path === `${PATH}/save`)).toBe(true);
    net.post.mockImplementation((path: string) => Promise.resolve(path.endsWith("/submit") ? finished(["right", "right", "right", "right", "right"]) : {}));
    fireEvent.click(button(T.tryAgain));
    expect(await screen.findByRole("heading", { name: T.headline(5, 5, true) })).toBeInTheDocument();
    expect(kept()).toBeNull();
  });

  it("shows the result when another tab has already handed the test in", async () => {
    render(<ShortTestPage />);
    await prompt(0);
    net.post.mockRejectedValue(down(409));
    net.get.mockResolvedValue(finished(["right", "missed", "missed", "missed", "right"]));
    fireEvent.click(answer(0, 0));
    expect(await screen.findByRole("heading", { name: T.headline(2, 5, false) })).toBeInTheDocument();
    expect(net.get).toHaveBeenLastCalledWith(`${PATH}/result`, expect.anything());
  });
});

describe("when something is in the way", () => {
  it.each([
    [503, "unreachable", "button", T.tryAgain],
    [401, "signed_out", "link", T.signIn],
    [404, "missing", "link", T.lessons],
    [410, "replaced", "button", T.startNew],
  ] as const)("a %i says what happened and gives one thing to press", async (status, trouble, role, main) => {
    net.get.mockRejectedValue(down(status, { error: "test_replaced", session_id: LESSON.session_id }));
    const { container } = render(<ShortTestPage />);
    expect(await screen.findByRole("heading", { name: T.trouble[trouble].title })).toBeInTheDocument();
    expect(container.querySelector(".lg-glass-card")).toBeInTheDocument();
    const ways = container.querySelectorAll('.lg-btn-primary[data-ready="true"]');
    expect(ways).toHaveLength(1);
    expect(within(container).getByRole(role, { name: main })).toBe(ways[0]);
    assertNoJargon(container);
  });

  it("tries again without leaving the page", async () => {
    net.get.mockRejectedValueOnce(down(0));
    render(<ShortTestPage />);
    fireEvent.click(await screen.findByRole("button", { name: T.tryAgain }));
    await prompt(0);
  });

  it("comes back to the same test after signing in, with the answer kept", async () => {
    render(<ShortTestPage />);
    await prompt(0);
    net.post.mockRejectedValue(down(401));
    fireEvent.click(answer(0, 1));
    expect(await screen.findByRole("link", { name: T.signIn })).toHaveAttribute("href", `/login?returnTo=${encodeURIComponent(`/test/${TEST_ID}`)}`);
    expect(Object.values(kept()?.unsaved ?? {})).toEqual(["opt_2"]);
  });

  it("starts a new test where an old one can't be opened any more", async () => {
    net.get.mockRejectedValue(down(410, { error: "test_replaced", session_id: LESSON.session_id }));
    render(<ShortTestPage />);
    const start = await screen.findByRole("button", { name: T.startNew });
    net.post.mockResolvedValue(openTest({}, { assessment_id: "asmt.second" }));
    fireEvent.click(start);
    expect(button(T.opening)).toBeDisabled();
    await waitFor(() => expect(net.push).toHaveBeenCalledWith("/test/asmt.second"));
    expect(net.post).toHaveBeenCalledWith("/api/assessment/create", { session_id: LESSON.session_id, resume_existing: true });
  });
});

describe("afterwards", () => {
  const show = async (...[marks, over]: Parameters<typeof finished>) => {
    net.get.mockImplementation((path: string) => Promise.resolve(path.endsWith("/result") ? finished(marks, over) : openTest({}, { status: "submitted" })));
    const page = render(<ShortTestPage />);
    await screen.findByTestId("test-result");
    return page;
  };
  const twoOfFive: Mark[] = ["missed", "missed", "right", "right", "blank"];

  it("explains what was missed first and open, each with the way back to its step", async () => {
    await show(twoOfFive);
    const missed = within(screen.getByRole("region", { name: T.toLookAt(3) })).getAllByRole("article");
    expect(missed).toHaveLength(3);
    [0, 1, 4].forEach((n, i) => {
      const { prompt: asked, choices, step } = questions[n];
      const article = within(missed[i]);
      expect(article.getByRole("heading", { name: asked })).toBeInTheDocument();
      const text = missed[i].textContent ?? "";
      if (n === 4) expect(text).toContain(T.leftBlank);
      else expect(text).toContain(choices.find((c) => !c.correct)!.reply);
      expect(text).toContain(choices.find((c) => c.correct)!.text);
      expect(article.getByRole("link")).toHaveAttribute("href", `/learn/${LESSON.session_id}?step=${step}`);
    });
    const right = within(screen.getByRole("region", { name: T.gotRight })).getAllByRole("group");
    expect(right).toHaveLength(2);
    for (const row of right) expect(row).not.toHaveAttribute("open");
    expect(screen.getByRole("link", { name: T.goBack(1) })).toHaveAttribute("href", `/learn/${LESSON.session_id}?step=1`);
    expect(screen.getByRole("link", { name: T.onward })).toHaveAttribute("href", "/learn/session.1_03_balance_sheets");
  });

  it("leads on after a good result, and always has one main button and a quiet second go", async () => {
    const { container } = await show(["right", "right", "right", "missed", "right"]);
    expect(screen.getByRole("link", { name: T.nextLesson })).toHaveAttribute("href", "/learn/session.1_03_balance_sheets");
    expect(screen.getByText(/Next comes “What a business owns, and what it owes”\./)).toBeInTheDocument();
    expect(container.querySelectorAll(".pl-go")).toHaveLength(1);
    expect(button(T.again)).toBeEnabled();
  });

  it("takes it again: says so at once, then shows the new test without asking for it twice", async () => {
    const { unmount } = await show(twoOfFive);
    net.post.mockResolvedValue(openTest({}, { assessment_id: "asmt.second" }));
    fireEvent.click(button(T.again));
    expect(button(T.opening)).toBeDisabled();
    await waitFor(() => expect(net.push).toHaveBeenCalledWith("/test/asmt.second"));
    unmount();
    net.id = "asmt.second";
    net.get.mockClear();
    render(<ShortTestPage />);
    await prompt(0);
    expect(net.get).not.toHaveBeenCalled();
  });

  it("says so when another go can't be opened", async () => {
    await show(twoOfFive);
    net.post.mockRejectedValue(down(0));
    fireEvent.click(button(T.again));
    expect(await screen.findByRole("alert")).toHaveTextContent(T.didNotOpen);
    expect(button(T.again)).toBeEnabled();
  });

  it("keeps the practice in reach, and never in the way of the next lesson", async () => {
    const lab = { lab_id: "lab_1_1", title: "Take a company apart", summary: "Read its three statements side by side.", href: "/learn/lab/lab_1_1" };
    const { unmount } = await show(twoOfFive, { next_lab_milestone: lab });
    expect(screen.getByRole("link", { name: T.lab.open })).toHaveAttribute("href", lab.href);
    unmount();
    const { container } = await show(["right", "right", "right", "right", "right"], { next_lab_milestone: lab });
    expect(screen.getByRole("link", { name: T.lab.open })).not.toBe(container.querySelector(".pl-go"));
    expect(screen.getByRole("link", { name: T.nextLesson })).toBe(container.querySelector(".pl-go"));
  });

  it("never judges, however it went", async () => {
    for (let right = 0; right <= 5; right += 1) {
      const { container, unmount } = await show([0, 1, 2, 3, 4].map((n) => (n < right ? "right" : n === 4 ? "blank" : "missed")));
      expect(chrome(container)).not.toMatch(/\b(fail\w*|wrong|incorrect|score\w*|pass\w*|percent|great|awesome|well done|congrat\w*|simply|just)\b|%|!/i);
      assertNoJargon(container);
      unmount();
    }
  });
});

describe("opening a test", () => {
  it("carries on with one that's already open", async () => {
    net.post.mockResolvedValue(openTest());
    expect(handOver(await startTest(LESSON.session_id))).toBe(`/test/${TEST_ID}`);
    expect(net.post).toHaveBeenCalledWith("/api/assessment/create", { session_id: LESSON.session_id, resume_existing: true });
  });
});
