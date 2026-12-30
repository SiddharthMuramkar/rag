import { readFileSync } from "node:fs";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Activity } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WRAP_UP } from "@/copy/glass/lesson";
import { PLAYER } from "@/copy/player";
import type { StepLesson } from "@/generated/lesson-steps";
import { BffError } from "@/lib/bff";
import { readSignIn, signedIn } from "@/lib/signIn";
import { assertNoJargon } from "@/test/assertNoJargon";
import type { Classroom } from "./useClassroom";
import { WrapUp, type NextLesson, type PracticeOffer } from "./WrapUp";

const net = vi.hoisted(() => ({ put: vi.fn(), post: vi.fn(), push: vi.fn() }));
vi.mock("@/lib/bff", async (original) => ({ ...(await original<typeof import("@/lib/bff")>()), bffPut: net.put, bffPost: net.post }));
const router = vi.hoisted(() => ({ push: (...a: unknown[]) => net.push(...a), prefetch: () => {} }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const lesson = JSON.parse(readFileSync("src/generated/lessons/1_01_financial_statements_overview.json", "utf8")) as StepLesson;

interface ShowOptions {
  room?: Partial<Classroom>;
  next?: NextLesson | null;
  practice?: PracticeOffer | null;
  lessonOverride?: StepLesson;
}

const show = ({ room = {}, next = null, practice = null, lessonOverride = lesson }: ShowOptions = {}) =>
  render(
    <WrapUp
      lesson={lessonOverride}
      room={{ view: null, finished: true, ...room } as Classroom}
      next={next}
      practice={practice}
      onSay={() => {}}
    />,
  );

const take = () => screen.getByRole("button", { name: PLAYER.takeTest });

beforeEach(() => {
  net.put.mockResolvedValue({});
  net.post.mockResolvedValue({ assessment_id: "asmt.new" });
});
afterEach(() => vi.clearAllMocks());

describe("the Liquid Glass wrap-up card", () => {
  it("lists every step goal inside a Liquid Glass card with plain words and no h2 conflict", () => {
    const { container } = show({ next: { id: "session.1_02_income_statements", title: "Income statements" } });
    const card = screen.getByTestId("wrap-up-card");
    expect(card).toHaveClass("lg-glass-card");
    expect(screen.getByRole("heading", { level: 3, name: WRAP_UP.readyTitle })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2 })).not.toBeInTheDocument();

    const goals = screen.getAllByRole("listitem").map((el) => el.textContent);
    expect(goals).toEqual(lesson.steps.map((s) => s.goal));

    expect(take()).toHaveClass("lg-btn-primary");
    const nextLink = screen.getByRole("link", { name: PLAYER.nextLesson });
    expect(nextLink).toHaveClass("lg-btn-glass");
    expect(nextLink).toHaveAttribute("href", "/learn/session.1_02_income_statements");

    expect(container.innerHTML).not.toMatch(/readiness/i);
    assertNoJargon(container);
  });

  it("promotes Next lesson to primary when the server says this lesson has no test", () => {
    const { container } = show({
      room: { view: { has_test: false } as Classroom["view"] },
      next: { id: "session.1_02_income_statements", title: "Income statements" },
    });
    expect(screen.getByRole("heading", { level: 3, name: WRAP_UP.finished })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: PLAYER.takeTest })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: PLAYER.nextLesson })).toHaveClass("lg-btn-primary");
    assertNoJargon(container);
  });

  it("shows the all-done note on the final lesson when there is no test", () => {
    const { container } = show({ room: { view: { has_test: false } as Classroom["view"] }, next: null });
    expect(screen.getByText(PLAYER.allDone)).toBeInTheDocument();
    assertNoJargon(container);
  });

  it("renders zero video clip buttons or legacy extras accordions on the wrap-up page", () => {
    const { container } = show();
    expect(container.querySelector("iframe")).toBeNull();
    expect(container.querySelector("details")).toBeNull();
    expect(screen.queryByText(/Also in this lecture/i)).not.toBeInTheDocument();
    assertNoJargon(container);
  });
});

describe("the button that opens the short test", () => {
  it("says so the moment it's tapped, then goes to the test", async () => {
    show();
    fireEvent.click(take());
    expect(screen.getByRole("button", { name: PLAYER.openingTest })).toBeDisabled();
    await waitFor(() => expect(net.push).toHaveBeenCalledWith("/test/asmt.new"));
    expect(net.post).toHaveBeenCalledWith("/api/assessment/create", { session_id: lesson.session_id, resume_existing: true });
    expect(net.put).not.toHaveBeenCalled();
  });

  it("saves the last step first when the lesson's own save hasn't landed yet", async () => {
    show({ room: { finished: false } });
    fireEvent.click(take());
    await waitFor(() => expect(net.push).toHaveBeenCalled());
    expect(net.put).toHaveBeenCalledWith(`/api/classroom/${encodeURIComponent(lesson.session_id)}/progress`, { step: 3 });
    expect(net.put.mock.invocationCallOrder[0]).toBeLessThan(net.post.mock.invocationCallOrder[0]);
  });

  it("can be tried again when it didn't open", async () => {
    net.post.mockRejectedValueOnce(new Error("offline"));
    show();
    fireEvent.click(take());
    expect(await screen.findByRole("alert")).toHaveTextContent(PLAYER.testError);
    fireEvent.click(take());
    await waitFor(() => expect(net.push).toHaveBeenCalledWith("/test/asmt.new"));
  });

  it("never pulls back someone who left before the test opened", async () => {
    let arrive: (test: object) => void = () => {};
    net.post.mockReturnValue(new Promise((r) => { arrive = r; }));
    const page = (mode: "visible" | "hidden") => <Activity mode={mode}><WrapUp lesson={lesson} room={{ view: null, finished: true } as Classroom} next={null} onSay={() => {}} /></Activity>;
    const { rerender } = render(page("visible"));
    fireEvent.click(take());
    rerender(page("hidden"));
    rerender(page("visible"));
    expect(take()).toBeEnabled();
    await act(async () => arrive({ assessment_id: "asmt.late" }));
    expect(net.push).not.toHaveBeenCalled();
  });

  it("leaves it to the notice about signing in when that's what is missing", async () => {
    net.post.mockRejectedValueOnce(new BffError("auth_required", 401, null));
    show();
    fireEvent.click(take());
    await waitFor(() => expect(readSignIn()).toBe("out"));
    expect(take()).toBeEnabled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    signedIn();
  });

  it("isn't there when the server says this lesson has no test", () => {
    show({ room: { view: { has_test: false } as Classroom["view"] } });
    expect(screen.queryByRole("button", { name: PLAYER.takeTest })).not.toBeInTheDocument();
  });
});

describe("the end of a lesson a practice follows", () => {
  it("offers the practice in a Liquid Glass card without putting it in the way of the next lesson", () => {
    const { container } = show({
      next: { id: "session.next", title: "Next" },
      practice: { id: "lab.1_1", title: "Is this profit real?", minutes: 5 },
    });
    const offer = screen.getByTestId("practice-offer");
    expect(offer).toHaveClass("lg-glass-card");
    expect(screen.getByText(PLAYER.practice(5))).toBeInTheDocument();
    const practiceLink = screen.getByRole("link", { name: "Is this profit real?" });
    expect(practiceLink).toHaveAttribute("href", "/learn/lab/lab.1_1");
    expect(practiceLink).toHaveClass("lg-btn-glass");
    expect(screen.getByRole("link", { name: PLAYER.nextLesson })).toHaveAttribute("href", "/learn/session.next");
    assertNoJargon(container);
  });

  it("says nothing of the kind anywhere else", () => {
    const { container } = show();
    expect(screen.queryByTestId("practice-offer")).not.toBeInTheDocument();
    expect(container.querySelector('[href^="/learn/lab/"]')).toBeNull();
  });

  it("renders a calm Formula Vault link to /notebook?tab=formulas when the lesson has formulas and omits it otherwise", () => {
    const { container, unmount } = show();
    const formulaLink = screen.getByTestId("wrap-up-formulas-link");
    expect(formulaLink).toHaveAttribute("href", "/notebook?tab=formulas");
    expect(formulaLink).toHaveTextContent(PLAYER.viewFormulasInNotebook);
    expect(container.querySelector('a[href^="/progress"]')).toBeNull();
    assertNoJargon(container);
    unmount();

    const noFormulaLesson: StepLesson = {
      ...lesson,
      steps: lesson.steps.map((s) => ({ ...s, formula: null })),
    };
    show({ lessonOverride: noFormulaLesson });
    expect(screen.queryByTestId("wrap-up-formulas")).not.toBeInTheDocument();
  });
});
