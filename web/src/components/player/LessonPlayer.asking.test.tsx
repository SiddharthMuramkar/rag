// The talk with the tutor when things don't go smoothly: a reload, a lost connection, a sign-in that has run out.

import { readFileSync } from "node:fs";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PLAYER } from "@/copy/player";
import type { ClassroomTurn, ClassroomView } from "@/generated/classroom";
import type { Scene, StepLesson } from "@/generated/lesson-steps";
import { BffError } from "@/lib/bff";
import { readSignIn, signedIn } from "@/lib/signIn";
import { assertNoJargon } from "@/test/assertNoJargon";
import { takeTime } from "@/test/takeTime";
import { LessonPlayer } from "./LessonPlayer";

const net = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn(), stream: vi.fn() }));
vi.mock("@/lib/bff", async (original) => ({ ...(await original<typeof import("@/lib/bff")>()), bffGet: net.get, bffPut: net.put, bffPost: net.post, bffPostStream: net.stream }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }) }));
vi.mock("@/components/auth/AuthOrThemeSlot", () => ({ AuthOrThemeSlot: () => null }));

type Sent = {
  client_turn_id: string;
  step: 1 | 2 | 3;
  kind?: string;
  message: string;
  active_breakdown_turn_id?: string;
  breakdown_positions?: Record<string, unknown>;
};
type Options = { onEvent: (event: string, data: unknown) => void };
const BREAKDOWN_SCENE: Scene = {
  title: "Cash vs profit bridge",
  controls: [{ type: "slider", id: "months", label: "Months waited", min: 1, max: 6, step: 1, start: 2, fmt: "n", stops: null }],
  values: [],
  view: {
    kind: "bars",
    items: [
      { label: "Cash", value: "months * 100", tone: "green", note: null },
      { label: "Profit", value: "600", tone: "blue", note: null },
    ],
    fmt: "$",
    line: null,
    groups: [],
  },
  say: [{ when: null, text: "Cash arrives after {months|n} months." }],
  task: null,
};
const lesson = JSON.parse(readFileSync("src/generated/lessons/1_01_financial_statements_overview.json", "utf8")) as StepLesson;
const saved = (over: Partial<ClassroomView> = {}): ClassroomView => ({ session_id: lesson.session_id, learner: "me", step: 1, answers: {}, positions: {}, turns: [], finished: false, has_test: true, next_session_id: null, next_session_title: null, warmup: null, ...over });
const turn = (sent: Sent, say: string): ClassroomTurn => ({ turn_id: `cturn.${sent.client_turn_id}`, client_turn_id: sent.client_turn_id, step: sent.step, kind: "ask", question: sent.message, answer: { say: [say], moves: [], picture: null, next_questions: [], cited_chunk_ids: [], breakdown: null }, sources: [], created_at: "2026-12-22T00:00:00Z" });
const reply = (say: string) => async (_path: string, sent: Sent, { onEvent }: Options) => onEvent("final", { turn: turn(sent, say) });
const silence = () => new Promise<void>(() => {});
const lost = () => Promise.reject(new BffError("unreachable", 0, null));

const show = () => render(<LessonPlayer lesson={lesson} title="Financial statements" next={null} />);
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const box = () => screen.getByRole<HTMLTextAreaElement>("textbox");
const type = (value: string) => fireEvent.change(box(), { target: { value } });
const ask = (words: string) => { type(words); press(PLAYER.send); };
const talk = () => screen.findByRole("region", { name: PLAYER.talk });
const sentIds = () => net.stream.mock.calls.map(([, sent]) => (sent as Sent).client_turn_id);

beforeEach(() => {
  takeTime();
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  Element.prototype.scrollIntoView = vi.fn();
  net.get.mockResolvedValue(saved());
  net.put.mockResolvedValue(saved());
  net.post.mockResolvedValue(saved({ finished: true }));
});
afterEach(() => {
  signedIn();
  vi.clearAllMocks();
});

describe("a question that gets cut off", () => {
  it("comes back after a reload with its reply, without being asked twice", async () => {
    net.stream.mockImplementation(silence);
    const { unmount } = show();
    ask("Is the loan mine?");
    expect(within(await talk()).getByText("Is the loan mine?")).toBeInTheDocument();
    unmount();

    net.stream.mockImplementation(reply("No, it's owed back."));
    show();
    expect(await within(await talk()).findByText("No, it's owed back.")).toBeInTheDocument();
    expect(sentIds()).toHaveLength(2);
    expect(new Set(sentIds()).size).toBe(1);
  });

  it("isn't sent again when the reply was finished in the meantime", async () => {
    net.stream.mockImplementation(silence);
    const { unmount } = show();
    ask("Is the loan mine?");
    unmount();

    net.get.mockResolvedValue(saved({ turns: [turn(net.stream.mock.calls[0][1] as Sent, "No, it's owed back.")] }));
    show();
    expect(within(await talk()).getByText("No, it's owed back.")).toBeInTheDocument();
    expect(within(await talk()).getAllByText("Is the loan mine?")).toHaveLength(1);
    expect(net.stream).toHaveBeenCalledTimes(1);
  });

  it("gets one quiet second try when the connection breaks, under the same id", async () => {
    net.stream.mockImplementationOnce(lost).mockImplementationOnce(reply("Here it is."));
    show();
    ask("Why?");
    expect(await within(await talk()).findByText("Here it is.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(new Set(sentIds()).size).toBe(1);
  });

  it("can be tried again under the same id, so a reply that was written anyway still arrives", async () => {
    net.stream.mockImplementation(lost);
    show();
    ask("Why?");
    expect(await screen.findByRole("alert")).toHaveTextContent(PLAYER.trouble);
    net.stream.mockImplementation(reply("Here it is."));
    press(PLAYER.retry);
    expect(await within(await talk()).findByText("Here it is.")).toBeInTheDocument();
    expect(new Set(sentIds()).size).toBe(1);
  });

  it("offers no second try when they've asked more than the tutor can answer", async () => {
    net.stream.mockImplementation(async (_p: string, _s: Sent, { onEvent }: Options) => onEvent("error", { code: "asked_a_lot", message: "Ask me again in 20 minutes.", simpler: "In short." }));
    show();
    ask("And now?");
    expect(await screen.findByRole("alert")).toHaveTextContent("Ask me again in 20 minutes.");
    expect(screen.queryByRole("button", { name: PLAYER.retry })).not.toBeInTheDocument();
  });
});

describe("what the page does while someone waits", () => {
  it("says on the next step that the last one's question is still being answered, and keeps the next question in the box", async () => {
    net.stream.mockImplementation(silence);
    show();
    ask("Is the loan mine?");
    press(PLAYER.next);
    expect(screen.getByText(PLAYER.answeringOn(1))).toBeInTheDocument();
    ask("And this one?");
    expect(box()).toHaveValue("And this one?");
    expect(net.stream).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("step-pill"));
    fireEvent.click(await waitFor(() => {
      const row = document.querySelector<HTMLButtonElement>('[data-step-place="1"]');
      if (!row) throw new Error("the step list has not opened");
      return row;
    }));
    expect(screen.queryByText(PLAYER.answeringOn(1))).not.toBeInTheDocument();
  });

  it("moves only to what was asked on this visit", async () => {
    net.get.mockResolvedValue(saved({ turns: [turn({ client_turn_id: "old", step: 1, message: "An older one?" }, "An older reply.")] }));
    show();
    expect(await screen.findByText("An older reply.")).toBeInTheDocument();
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
    net.stream.mockImplementation(reply("A new reply."));
    ask("A new one?");
    expect(await within(await talk()).findByText("A new reply.")).toBeInTheDocument();
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
  });

  it("answers on the last page too, and it's still there next time", async () => {
    net.stream.mockImplementation(reply("Because it's owed."));
    show();
    await waitFor(() => expect(net.get).toHaveBeenCalled());
    for (let i = 0; i < 3; i += 1) press(PLAYER.next);
    expect(screen.getByRole("heading", { level: 2, name: PLAYER.wrapTitle })).toBeInTheDocument();
    ask("Why is it owed?");
    expect(await within(await talk()).findByText("Because it's owed.")).toBeInTheDocument();
    expect(net.stream.mock.calls[0][1]).toMatchObject({ step: 3 });
  });

  it("keeps half a question through a reload", () => {
    const { unmount } = show();
    type("What if the bank");
    unmount();
    show();
    expect(box()).toHaveValue("What if the bank");
  });
});

describe("a sign-in that has run out", () => {
  const refused = () => Promise.reject(new BffError("auth_required", 401, null));

  it("keeps the question, says what it waits for, and answers it once they're back", async () => {
    net.stream.mockImplementation(refused);
    const { unmount } = show();
    ask("Is the loan mine?");
    expect(await within(await talk()).findByText(PLAYER.waitsForSignIn)).toBeInTheDocument();
    expect(readSignIn()).toBe("out");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    ask("And another?");
    expect(box()).toHaveValue("And another?");
    await act(async () => {});
    unmount();

    signedIn();
    net.stream.mockImplementation(reply("No, it's owed back."));
    show();
    expect(await within(await talk()).findByText("No, it's owed back.")).toBeInTheDocument();
    expect(new Set(sentIds()).size).toBe(1);
    expect(box()).toHaveValue("And another?");
  });
});

describe("breakdown streaming and active breakdown context", () => {
  it("streams the 5-frame breakdown lifecycle, shows secondary pulse, auto-switches to Breakdown, announces readiness, and sends active breakdown context on follow-up", async () => {
    let emit: (event: string, data: unknown) => void = () => {};
    let finishStream: () => void = () => {};
    let sentBody: Sent | null = null;
    net.stream.mockImplementation((_p: string, sent: Sent, { onEvent }: Options) => {
      sentBody = sent;
      emit = onEvent;
      return new Promise<void>((resolve) => {
        finishStream = resolve;
      });
    });

    const { container } = show();

    // Example pill is hidden on <640px while Break this down is shown on all viewports.
    const exampleBtn = screen.getByRole("button", { name: PLAYER.example });
    expect(exampleBtn.className).toContain("hidden");
    expect(exampleBtn.className).toContain("sm:inline-flex");

    // Change Lesson Widget switch first so we can prove Escape preserves it.
    fireEvent.click(screen.getByRole("switch"));
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true");

    // Click "Break this down".
    fireEvent.click(screen.getByTestId("breakdown-action-button"));
    expect(sentBody).toMatchObject({ kind: "breakdown", message: "" });
    expect(within(await talk()).getByTestId("learner-message")).toHaveTextContent(PLAYER.breakDown);
    expect(screen.getByTestId("tutor-thinking")).toHaveTextContent(PLAYER.thinking);

    // Delta clears initial status and renders live prose.
    act(() => emit("delta", { say: ["Cash waits until patients pay."] }));
    expect(screen.getByTestId("streaming-tutor-message")).toHaveTextContent("Cash waits until patients pay.");
    expect(screen.queryByTestId("tutor-secondary-status")).not.toBeInTheDocument();

    // Post-delta status shows quiet secondary pulse row below streaming prose.
    act(() => emit("status", { message: "Building a breakdown widget…" }));
    expect(screen.getByTestId("tutor-secondary-status")).toHaveTextContent("Building a breakdown widget…");

    // Retry empty delta resets streaming prose and shows refining status.
    act(() => {
      emit("delta", { say: [] });
      emit("status", { message: "Refining the breakdown widget…" });
    });
    expect(screen.getByTestId("tutor-thinking")).toHaveTextContent("Refining the breakdown widget…");

    // Final breakdown turn auto-switches VisualPane to Breakdown and announces readiness.
    const finalTurn: ClassroomTurn = {
      turn_id: "cturn.bd-live",
      client_turn_id: sentBody!.client_turn_id,
      step: 1,
      kind: "breakdown",
      question: PLAYER.breakDown,
      answer: {
        say: ["Watch how waiting months delays cash."],
        moves: [],
        picture: null,
        next_questions: [],
        cited_chunk_ids: [],
        breakdown: BREAKDOWN_SCENE,
      },
      sources: [],
      created_at: "2026-12-30T00:00:00Z",
    };
    await act(async () => {
      emit("final", { turn: finalTurn });
      finishStream();
    });

    expect(screen.getByTestId("stage-tab-breakdown")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("figure", { name: BREAKDOWN_SCENE.title })).toBeInTheDocument();
    expect(screen.getAllByRole("status").at(-1)).toHaveTextContent(PLAYER.breakdownReady);

    // Adjust the breakdown slider, then ask a follow-up while on Breakdown -> forwards active_breakdown_turn_id & breakdown_positions.
    fireEvent.change(screen.getByRole("slider"), { target: { value: "5" } });
    net.stream.mockImplementation(reply("Waiting five months leaves less cash today."));
    ask("What if they pay in 5 months?");
    await waitFor(() => expect(net.stream).toHaveBeenCalledTimes(2));
    expect(net.stream.mock.calls[1][1]).toMatchObject({
      active_breakdown_turn_id: "cturn.bd-live",
      breakdown_positions: { months: 5 },
    });

    // Escape returns to Lesson Widget and preserves the earlier switch position.
    fireEvent.keyDown(screen.getByRole("tablist"), { key: "Escape" });
    expect(screen.getByTestId("stage-tab-lesson")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true");

    // Asking on Lesson Widget omits active_breakdown_turn_id.
    ask("Back on the main chart?");
    await waitFor(() => expect(net.stream).toHaveBeenCalledTimes(3));
    expect((net.stream.mock.calls[2][1] as Sent).active_breakdown_turn_id).toBeUndefined();
    assertNoJargon(container);
  });

  it("marks a breakdown finished on another step as unseen with .vp-fresh-dot until opened, and resumes cut-off breakdowns after reload", async () => {
    let emit: (event: string, data: unknown) => void = () => {};
    let finishStream: () => void = () => {};
    let sentBody: Sent | null = null;
    net.stream.mockImplementation((_p: string, sent: Sent, { onEvent }: Options) => {
      sentBody = sent;
      emit = onEvent;
      return new Promise<void>((resolve) => {
        finishStream = resolve;
      });
    });

    const { unmount } = show();
    fireEvent.click(screen.getByTestId("breakdown-action-button"));
    const firstId = sentBody!.client_turn_id;

    // Move to Step 2 while Step 1 breakdown finishes.
    press(PLAYER.next);
    await act(async () => {
      emit("final", {
        turn: {
          turn_id: "cturn.bd-step1",
          client_turn_id: firstId,
          step: 1,
          kind: "breakdown",
          question: PLAYER.breakDown,
          answer: {
            say: ["Here is the step 1 breakdown."],
            moves: [],
            picture: null,
            next_questions: [],
            cited_chunk_ids: [],
            breakdown: BREAKDOWN_SCENE,
          },
          sources: [],
          created_at: "2026-12-30T00:00:00Z",
        },
      });
      finishStream();
    });

    // Return to Step 1 -> unseen breakdown indicator (.vp-fresh-dot) appears until clicked.
    fireEvent.click(screen.getByTestId("step-pill"));
    fireEvent.click(
      await waitFor(() => {
        const row = document.querySelector<HTMLButtonElement>('[data-step-place="1"]');
        if (!row) throw new Error("step list closed");
        return row;
      }),
    );
    expect(screen.getByTestId("breakdown-unseen-dot")).toHaveClass("vp-fresh-dot");
    fireEvent.click(screen.getByTestId("stage-tab-breakdown"));
    expect(screen.queryByTestId("breakdown-unseen-dot")).not.toBeInTheDocument();

    // Cut-off breakdown request resumes cleanly across reload with kind: "breakdown".
    net.stream.mockImplementation(silence);
    fireEvent.click(screen.getByTestId("breakdown-action-button"));
    unmount();

    net.stream.mockImplementation(reply("Breakdown resumed."));
    show();
    expect(await within(await talk()).findByText("Breakdown resumed.")).toBeInTheDocument();
    expect((net.stream.mock.calls.at(-1)?.[1] as Sent).kind).toBe("breakdown");
  });
});
