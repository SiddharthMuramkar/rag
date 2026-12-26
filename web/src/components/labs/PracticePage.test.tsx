import { readFileSync } from "node:fs";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LABS } from "@/copy/labs";
import { PLAYER } from "@/copy/player";
import { PROGRESS } from "@/copy/progress";
import type { DecisionUpdate, LabView, Practice } from "@/generated/labs";
import { BffError } from "@/lib/bff";
import { keepPractice, NOTHING_YET, readPractice } from "@/lib/practiceMemory";
import { assertNoJargon } from "@/test/assertNoJargon";
import { takeTime } from "@/test/takeTime";
import { PracticePage } from "./PracticePage";

const net = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), stream: vi.fn() }));
vi.mock("@/lib/bff", async (original) => ({ ...(await original<typeof import("@/lib/bff")>()), bffGet: net.get, bffPut: net.put, bffPostStream: net.stream }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }) }));
vi.mock("@/components/auth/AuthOrThemeSlot", () => ({ AuthOrThemeSlot: () => null }));

const read = (lab: string, slug: string) => JSON.parse(readFileSync(`src/generated/labs/${lab}/${slug}.json`, "utf8")) as Practice;
const cash = read("lab.1_1", "costco");
const lend = read("lab.1_2", "delta");
const saved = (over: Partial<LabView> = {}): LabView => ({ lab_id: cash.lab_id, learner: "me", finished: false, company: null, decisions: [], talk: null, ...over });
const decidedOn = (p: Practice, change_mind = "", calls = p.decision.questions.map((q) => q.calls[0].value)) =>
  saved({ lab_id: p.lab_id, finished: true, company: p.ticker, decisions: [{ ticker: p.ticker, calls, change_mind, decided_at: "2026-12-01T00:00:00Z" }] });

const show = (practice = cash) => render(<PracticePage practice={practice} next={{ id: "session.1_05_accounting_inconsistencies", title: "Accounting inconsistencies" }} />);
const heading = (name: string) => screen.getByRole("heading", { level: 2, name });
const choice = (text: string) => screen.getByRole("button", { name: (name) => name.startsWith(text) });
const tap = (text: string) => fireEvent.click(choice(text));
const toTheEnd = () => { for (let i = 0; i < 3; i++) fireEvent.click(screen.getByRole("button", { name: PLAYER.next })); };
const lastSaved = () => net.put.mock.lastCall?.[1] as DecisionUpdate;
const nextLesson = () => screen.getByRole("link", { name: LABS.nextLesson });

beforeEach(() => {
  takeTime();
  window.localStorage.clear();
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollTo = vi.fn() as never;
  net.get.mockResolvedValue(saved());
  net.put.mockResolvedValue(saved());
});
afterEach(() => vi.clearAllMocks());

describe("a practice", () => {
  it("can be read, played and answered before anything has loaded, and never blocks the way on", () => {
    net.get.mockReturnValue(new Promise(() => {}));
    show();
    for (const step of cash.steps) {
      expect(heading(step.title)).toBeInTheDocument();
      expect(screen.getByRole("figure", { name: step.scene.title })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: PLAYER.next }));
    }
    expect(heading(cash.decision.title)).toBeInTheDocument();
    expect(nextLesson()).toHaveAttribute("data-ready", "false");
  });

  it("answers what they decided, saves it at once with their answers, and then points to the next lesson", async () => {
    show();
    const [step] = cash.steps;
    const right = step.question.choices.findIndex((c) => c.correct);
    tap(step.question.choices[right].text);
    toTheEnd();
    expect(screen.queryByRole("heading", { name: LABS.mind })).toBeNull();

    const [call, other] = cash.decision.questions[0].calls;
    tap(call.text);
    expect(screen.getByText(call.reply, { selector: ".pl-reply *, .pl-reply" })).toBeInTheDocument();
    expect(screen.getByText(cash.can_do)).toBeInTheDocument();
    expect(nextLesson()).toHaveAttribute("data-ready", "true");
    // The report itself is one tap away, with the words to look for in it.
    const report = screen.getByRole("region", { name: LABS.report(cash.company) });
    expect(within(report).getByRole("link")).toHaveAttribute("href", cash.report_url);
    for (const { says, means } of cash.find_it) expect(within(report).getByText(says).nextElementSibling).toHaveTextContent(means);
    await waitFor(() => expect(lastSaved()).toEqual({ ticker: cash.ticker, calls: [call.value], change_mind: "", answers: { "1": right } }));
    expect(net.put.mock.lastCall?.[0]).toBe("/api/labs/lab.1_1/decision");

    // They can change it, and add what would change their mind.
    tap(other.text);
    const [idea] = cash.decision.ideas;
    tap(idea.text);
    expect(screen.getByText(idea.reply, { selector: ".pl-reply *, .pl-reply" })).toBeInTheDocument();
    expect(screen.queryByText(call.reply)).toBeNull();
    await waitFor(() => expect(lastSaved()).toMatchObject({ calls: [other.value], change_mind: idea.text }));
  });

  it("saves the newest decision last, even when they go to the next lesson straight away", async () => {
    const { unmount } = show();
    await waitFor(() => expect(readPractice(cash.lab_id, cash.ticker)?.learner).toBe("me"));
    toTheEnd();
    let arrive: (v: LabView) => void = () => {};
    net.put.mockReturnValueOnce(new Promise<LabView>((r) => { arrive = r; }));
    tap(cash.decision.questions[0].calls[0].text);
    tap(cash.decision.ideas[0].text);
    unmount();
    expect(net.put).toHaveBeenCalledTimes(1); // the first one is still on its way
    await act(async () => arrive(saved()));
    await waitFor(() => expect(lastSaved().change_mind).toBe(cash.decision.ideas[0].text));
    await waitFor(() => expect(readPractice(cash.lab_id, cash.ticker)?.decision).toBe("sent"));
    expect(net.put).toHaveBeenCalledTimes(2);
  });

  it("asks one thing at a time, and saves only once both are decided", async () => {
    net.get.mockResolvedValue(saved({ lab_id: lend.lab_id }));
    show(lend);
    await waitFor(() => expect(net.get).toHaveBeenCalled());
    toTheEnd();
    const [first, second] = lend.decision.questions;
    expect(screen.queryByRole("heading", { name: second.prompt })).toBeNull();
    tap(first.calls[2].text);
    expect(screen.getByRole("heading", { name: second.prompt })).toBeInTheDocument();
    expect(nextLesson()).toHaveAttribute("data-ready", "false");
    expect(net.put).not.toHaveBeenCalled();
    tap(second.calls[1].text);
    await waitFor(() => expect(lastSaved().calls).toEqual([first.calls[2].value, second.calls[1].value]));
  });

  it("sends their own words to the tutor and keeps the first ones as what would change their mind", async () => {
    net.stream.mockImplementation(async (_path: string, body: { client_turn_id: string; message: string }, { onEvent }: { onEvent: (e: string, d: unknown) => void }) => {
      onEvent("final", { turn: { turn_id: body.client_turn_id, step: 3, kind: "ask", question: body.message, answer: { say: [`About: ${body.message}`], moves: [], picture: null, next_questions: [], cited_chunk_ids: [] }, sources: [], clip: null, created_at: "2026-12-22T00:00:00Z" } });
    });
    show();
    toTheEnd();
    tap(cash.decision.questions[0].calls[0].text);
    const say = async (text: string) => {
      fireEvent.change(screen.getByRole("textbox"), { target: { value: text } });
      fireEvent.click(screen.getByRole("button", { name: LABS.send }));
      expect(await screen.findByText(`About: ${text}`)).toBeInTheDocument();
    };
    await say("If members stop renewing.");
    await say("How would I see that?");
    expect(net.stream.mock.calls[0][0]).toBe("/api/labs/lab.1_1/ask");
    expect(net.stream.mock.calls[0][1]).toMatchObject({ ticker: "COST", step: 3, calls: [cash.decision.questions[0].calls[0].value], message: "If members stop renewing." });
    await waitFor(() => expect(lastSaved().change_mind).toBe("If members stop renewing."));
    expect(screen.getAllByText("If members stop renewing.")).toHaveLength(1);
  });

  it("answers their own words with something written in advance when the tutor is away", async () => {
    net.stream.mockRejectedValue(new Error("offline"));
    show();
    toTheEnd();
    tap(cash.decision.questions[0].calls[0].text);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "If sales fall." } });
    fireEvent.click(screen.getByRole("button", { name: LABS.send }));
    expect(await screen.findByText(cash.decision.away)).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(LABS.tutorAwayDecided);
    await waitFor(() => expect(lastSaved().change_mind).toBe("If sales fall."));
  });

  it("tells the tutor what is on the page when they ask about a step", async () => {
    net.stream.mockReturnValue(new Promise(() => {}));
    show();
    const [step] = cash.steps;
    const wrong = step.question.choices.findIndex((c) => !c.correct);
    tap(step.question.choices[wrong].text);
    fireEvent.click(within(screen.getByRole("figure")).getByRole("radio", { name: "Where cash moved" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Why?" } });
    fireEvent.click(screen.getByRole("button", { name: PLAYER.send }));
    expect(net.stream.mock.calls[0][1]).toMatchObject({ ticker: "COST", step: 1, picks: [wrong], positions: { page: "cash" }, message: "Why?" });
  });
});

describe("coming back to a practice", () => {
  it("opens at the decision they made before, on this device or another, with the talk they had", async () => {
    const [call] = cash.decision.questions[0].calls;
    const turn = { turn_id: "t1", step: 3 as const, kind: "ask" as const, question: "If the cash dries up.", answer: { say: ["A good thing to watch."], moves: [], picture: null, next_questions: [], cited_chunk_ids: [] }, sources: [], clip: null, created_at: "2026-12-01T00:00:00Z" };
    net.get.mockResolvedValue({ ...decidedOn(cash, "If the cash dries up."), talk: { ticker: cash.ticker, steps: [], decision: [turn] } });
    show();
    expect(await screen.findByText(call.reply)).toBeInTheDocument();
    expect(choice(call.text)).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("A good thing to watch.")).toBeInTheDocument();
    expect(screen.getAllByText("If the cash dries up.")).toHaveLength(1);
    expect(net.put).not.toHaveBeenCalled();
  });

  it("shows their own words from before the practices were rewritten, when nobody answered them here", async () => {
    net.get.mockResolvedValue(decidedOn(lend, "Fuel gets cheaper."));
    show(lend);
    expect(await screen.findByText("Fuel gets cheaper.")).toBeInTheDocument();
    expect(heading(lend.decision.title)).toBeInTheDocument();
  });

  it("lets them go through it again without jumping back to the end", async () => {
    keepPractice(cash.lab_id, cash.ticker, { ...NOTHING_YET, learner: "me", place: 1, calls: ["Cash-Backed"], decision: "sent" });
    net.get.mockResolvedValue(decidedOn(cash));
    show();
    await waitFor(() => expect(net.get).toHaveBeenCalled());
    await act(async () => {});
    expect(heading(cash.steps[0].title)).toBeInTheDocument();
  });

  it("doesn't move someone who has already started when an old decision arrives late", async () => {
    let arrive: (v: LabView) => void = () => {};
    net.get.mockReturnValue(new Promise<LabView>((r) => { arrive = r; }));
    show();
    tap(cash.steps[0].question.choices[0].text);
    await act(async () => arrive(decidedOn(cash)));
    expect(heading(cash.steps[0].title)).toBeInTheDocument();
  });

  it("sends a decision the backend hasn't got yet, and says so only when it keeps failing", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      keepPractice(cash.lab_id, cash.ticker, { ...NOTHING_YET, learner: "me", place: 4, calls: ["Cash Mirage"], decision: "unsent" });
      net.get.mockResolvedValue(decidedOn(cash));
      net.put.mockRejectedValue(new BffError("server", 503, null));
      show();
      await waitFor(() => expect(lastSaved()?.calls).toEqual(["Cash Mirage"])); // the newer one, not the backend's
      expect(screen.queryByText(LABS.notSaved)).toBeNull();
      await act(async () => vi.advanceTimersByTimeAsync(60_000));
      expect(screen.getByText(LABS.notSaved)).toBeInTheDocument();
      net.put.mockResolvedValue(saved());
      await act(async () => vi.advanceTimersByTimeAsync(60_000));
      expect(screen.queryByText(LABS.notSaved)).toBeNull();
      expect(readPractice(cash.lab_id, cash.ticker)?.decision).toBe("sent");
    } finally {
      vi.useRealTimers();
    }
  });

  it("tries once more when they leave while a decision waits, and then leaves it to their next visit", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      net.put.mockRejectedValue(new BffError("server", 503, null));
      keepPractice(cash.lab_id, cash.ticker, { ...NOTHING_YET, learner: "me", place: 4, calls: ["Cash Mirage"], decision: "unsent" });
      const { unmount } = show();
      await waitFor(() => expect(net.put).toHaveBeenCalledTimes(1));
      await act(async () => {});
      unmount();
      expect(net.put).toHaveBeenCalledTimes(2);
      await act(async () => vi.advanceTimersByTimeAsync(120_000));
      expect(net.put).toHaveBeenCalledTimes(2);
      expect(readPractice(cash.lab_id, cash.ticker)?.decision).toBe("unsent");
    } finally {
      vi.useRealTimers();
    }
  });

  it("never shows one person's work to another who shares the computer", async () => {
    keepPractice(cash.lab_id, cash.ticker, { ...NOTHING_YET, learner: "someone else", place: 4, calls: ["Cash Mirage"], decision: "unsent" });
    show();
    expect(await screen.findByRole("heading", { level: 2, name: cash.steps[0].title })).toBeInTheDocument();
    expect(net.put).not.toHaveBeenCalled();
  });

  it("says which lesson comes first when it isn't open yet", async () => {
    net.get.mockRejectedValue(new BffError("lesson_locked", 403, { error: "session_locked", session_id: "lab.1_1", missing_prerequisites: [], finish_first: { id: "session.1_04a_cashflow_statements_illustrations", title: "Cash flow statements" }, locked_reason: "", message: "" }));
    const { container } = show();
    expect(await screen.findByRole("heading", { name: LABS.lockedTitle })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: PLAYER.goThere })).toHaveAttribute("href", "/learn/session.1_04a_cashflow_statements_illustrations");
    assertNoJargon(container);
  });
});

describe("Liquid Glass practice framing and decision surfaces", () => {
  it("renders year badges and interactive Liquid Glass step pills on practice steps", () => {
    const { container } = show();
    const headerYear = screen.getByTestId("practice-header-year");
    expect(headerYear).toHaveClass("practice-year", "fin-pill-glass");
    expect(headerYear).toHaveTextContent(cash.year);

    const yearBadge = screen.getByTestId("practice-year-badge");
    expect(yearBadge).toHaveClass("fin-pill-glass");
    expect(yearBadge).toHaveTextContent(cash.ticker);
    expect(yearBadge).toHaveTextContent(cash.year);

    const pills = screen.getByTestId("practice-step-pills");
    expect(pills).toHaveClass("lg-glass-segment");
    const stepButtons = within(pills).getAllByRole("button");
    expect(stepButtons).toHaveLength(4);
    expect(stepButtons[0]).toHaveClass("lg-glass-segment-active");
    expect(stepButtons[0]).toHaveAttribute("aria-current", "step");

    fireEvent.click(stepButtons[3]);
    expect(heading(cash.decision.title)).toBeInTheDocument();
    expect(within(screen.getByTestId("practice-step-pills")).getAllByRole("button")[3]).toHaveClass("lg-glass-segment-active");
    assertNoJargon(container);
  });

  it("styles verdict option cards, falsifier input, saved decision brief card, and Next lesson CTA in Liquid Glass", () => {
    const { container } = show();
    toTheEnd();

    // Before deciding: Next lesson CTA is quiet glass, no saved brief yet.
    expect(nextLesson()).toHaveClass("lg-btn-glass");
    expect(nextLesson()).toHaveAttribute("data-ready", "false");
    expect(screen.queryByTestId("saved-decision-brief")).toBeNull();
    assertNoJargon(container);

    const [call] = cash.decision.questions[0].calls;
    const callBtn = choice(call.text);
    expect(callBtn).toHaveClass("pl-choice", "fin-option-card");
    expect(callBtn).not.toHaveClass("fin-option-card-selected");

    fireEvent.click(callBtn);
    expect(callBtn).toHaveClass("fin-option-card-selected");
    expect(callBtn).toHaveAttribute("aria-pressed", "true");

    // Falsifier textarea & submit button use Liquid Glass input + primary button classes.
    const falsifierInput = screen.getByRole("textbox", { name: LABS.ownWordsLabel });
    expect(falsifierInput).toHaveClass("lg-glass-input");
    const submitBtn = screen.getByRole("button", { name: LABS.send });
    expect(submitBtn).toHaveClass("lg-btn-primary");

    // Saved decision brief card appears with plain-English summary, verdict pill, can_do, and primary CTA.
    const brief = screen.getByTestId("saved-decision-brief");
    expect(brief).toHaveClass("lg-glass-card");
    expect(brief).toHaveTextContent(PROGRESS.decision(cash.company, call.value, null));
    expect(brief).toHaveTextContent(call.value);
    expect(brief).toHaveTextContent(cash.can_do);
    expect(nextLesson()).toHaveClass("lg-btn-primary");
    expect(nextLesson()).toHaveAttribute("data-ready", "true");

    // Report & find-it disclosure sits in its own Liquid Glass card.
    const reportCard = screen.getByTestId("decision-report-card");
    expect(reportCard).toHaveClass("lg-glass-card");
    assertNoJargon(container);
  });

  it("shows both verdict pills in the saved decision brief card for two-question practices with zero jargon", async () => {
    net.get.mockResolvedValue(saved({ lab_id: lend.lab_id }));
    const { container } = show(lend);
    await waitFor(() => expect(net.get).toHaveBeenCalled());
    toTheEnd();

    const [first, second] = lend.decision.questions;
    tap(first.calls[1].text);
    expect(screen.queryByTestId("saved-decision-brief")).toBeNull();
    expect(nextLesson()).toHaveClass("lg-btn-glass");

    tap(second.calls[0].text);
    const brief = screen.getByTestId("saved-decision-brief");
    expect(brief).toHaveClass("lg-glass-card");
    expect(brief).toHaveTextContent(PROGRESS.decision(lend.company, first.calls[1].value, second.calls[0].value));
    expect(brief).toHaveTextContent(first.calls[1].value);
    expect(brief).toHaveTextContent(second.calls[0].value);
    expect(nextLesson()).toHaveClass("lg-btn-primary");
    assertNoJargon(container);
  });
});
