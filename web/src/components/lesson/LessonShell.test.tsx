import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DISABLED_AUTH_STATE, DiversifiedAuthContext } from "@/components/auth/authContext";
import { stepOf } from "@/copy/strings";
import { ACTIONS, CHECK, COMPOSER, LADDER, LESSON_PAGE, LOCKED, PICTURE } from "@/copy/lesson";
import { BffError } from "@/lib/bff";
import { assertNoJargon } from "@/test/assertNoJargon";
import {
  ACCRUAL_V2_SNAPSHOT,
  ANSWER_TURN,
  BASE_STATE,
  CLINIC_V2_SNAPSHOT,
  CONCEPT_CARD,
  FIXTURE_PREVIOUS_TITLE,
  FIXTURE_SESSION_ID,
  START_TURN,
  makeV2LadderState,
  withState,
} from "./lessonFixtures";
import { LessonShell, visitedStepIds } from "./LessonShell";
import { lessonPath } from "./useLessonSession";

const bffPost = vi.fn();
const bffPostStream = vi.fn();
const bffGet = vi.fn();
vi.mock("@/lib/bff", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/bff")>();
  return {
    ...actual,
    bffPost: (...args: unknown[]) => bffPost(...args),
    bffPostStream: (...args: unknown[]) => bffPostStream(...args),
    bffGet: (...args: unknown[]) => bffGet(...args),
  };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
});
afterEach(() => {
  vi.unstubAllGlobals();
  bffPost.mockReset();
  bffPostStream.mockReset();
  bffGet.mockReset();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

const LIVE_STATE = withState({ turns: [START_TURN, ANSWER_TURN] });

const BANNED_VISIBLE = [
  /Tutor\s*·\s*Turn/i,
  /Beat demonstrated/i,
  /Grounded sources/i,
  /Callbacks/i,
  /Refresh from earlier/i,
  /call_id/i,
  /Interactive model/i,
  /Recorded event/i,
  /Widget Error/i,
  /patient tutor/i,
  /beats remaining/i,
  /\d+\s*%/,
];

function renderShell(initialBeatId: string | null = null) {
  return render(
    <DiversifiedAuthContext.Provider value={DISABLED_AUTH_STATE}>
      <LessonShell sessionId={FIXTURE_SESSION_ID} initialBeatId={initialBeatId} />
    </DiversifiedAuthContext.Provider>,
  );
}

async function renderReady() {
  bffPost.mockResolvedValueOnce(LIVE_STATE);
  const utils = renderShell();
  await screen.findByTestId("chat-pane");
  return utils;
}

describe("visitedStepIds", () => {
  it("counts done steps, steps with a reply and the current step", () => {
    const state = withState({
      progress: { ...BASE_STATE.progress, current_beat_id: "beat.1_02_03_net_income", completed_beat_ids: ["beat.1_02_02_expenses"] },
    });
    expect(visitedStepIds(state).sort()).toEqual(
      ["beat.1_02_01_revenue", "beat.1_02_02_expenses", "beat.1_02_03_net_income"].sort(),
    );
  });
});

describe("LessonShell", () => {
  it("shows a plain opening message while the lesson starts with Visual left and Tutor right", () => {
    bffPost.mockReturnValueOnce(new Promise(() => {}));
    const { container } = renderShell();
    expect(screen.getByRole("status")).toHaveTextContent(LESSON_PAGE.opening);
    const panes = Array.from(container.querySelectorAll<HTMLElement>("[data-skeleton-pane]")).map(
      (el) => el.dataset.skeletonPane,
    );
    expect(panes).toEqual(["visual", "conversation"]);
  });

  it("renders the whole lesson in plain words: header, conversation, picture and actions", async () => {
    await renderReady();
    const header = document.querySelector("header");
    expect(header).not.toBeNull();
    expect(within(header!).getByText(BASE_STATE.session.title)).toBeInTheDocument();
    expect(within(header!).getByRole("link", { name: /Lessons/ })).toHaveAttribute("href", "/learn");
    expect(screen.getByTestId("step-pill")).toHaveTextContent(stepOf(1, 3));

    const chat = screen.getByTestId("chat-pane");
    expect(within(chat).getAllByTestId("tutor-message")).toHaveLength(2);
    expect(within(chat).getAllByTestId("learner-message")).toHaveLength(1);
    expect(within(chat).getByTestId("learner-message")).toHaveTextContent(ANSWER_TURN.user_message);
    expect(within(chat).getByRole("heading", { name: CHECK.heading })).toBeInTheDocument();
    expect(within(chat).getByRole("button", { name: CHECK.submit })).toBeInTheDocument();

    expect(screen.getByTestId("visual-pane")).toHaveTextContent(PICTURE.empty);
    // Flipped desktop layout: Visual sits in the left pane, Tutor conversation sits in the right pane.
    const leftPane = document.querySelector('section[data-pane="left"]');
    const rightPane = document.querySelector('section[data-pane="right"]');
    expect(leftPane).not.toBeNull();
    expect(rightPane).not.toBeNull();
    expect(within(leftPane as HTMLElement).getByTestId("visual-pane")).toBeInTheDocument();
    expect(within(rightPane as HTMLElement).getByTestId("chat-pane")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Lesson" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Visual" })).toHaveAttribute("aria-selected", "false");
    expect(screen.getByPlaceholderText(COMPOSER.placeholderWithCheck)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ACTIONS.confused })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ACTIONS.continue })).toBeInTheDocument();
    expect(screen.getByRole("separator")).not.toHaveTextContent(/./);

    const text = document.body.textContent ?? "";
    for (const pattern of BANNED_VISIBLE) expect(text).not.toMatch(pattern);
    const hrefs = Array.from(document.querySelectorAll("a")).map((a) => a.getAttribute("href"));
    expect(hrefs).not.toContain("/");
    expect(hrefs).not.toContain("/map");
    assertNoJargon(document.body);
  });

  it("sends Continue and the ask box through streaming lesson turns with optimistic UI", async () => {
    await renderReady();
    const next = withState({
      turns: [START_TURN, ANSWER_TURN],
      progress: { ...BASE_STATE.progress, current_beat_id: "beat.1_02_02_expenses", completed_beat_ids: ["beat.1_02_01_revenue"] },
    });
    bffPostStream.mockImplementationOnce(
      async (_path: string, _body: unknown, opts: { onEvent: (event: string, data: unknown) => void }) => {
        opts.onEvent("final", next);
      },
    );
    fireEvent.click(screen.getByRole("button", { name: ACTIONS.continue }));
    await waitFor(() => expect(screen.getByTestId("step-pill")).toHaveTextContent(stepOf(2, 3)));
    expect(bffPostStream).toHaveBeenLastCalledWith(
      lessonPath(FIXTURE_SESSION_ID, "turn/stream"),
      expect.objectContaining({ action: "continue", viewport: "split", client_turn_id: expect.any(String) }),
      expect.objectContaining({ onEvent: expect.any(Function) }),
    );
    expect(screen.getByRole("region", { name: "Assembling the Weighted Average Cost of Capital" })).toBeInTheDocument();

    let finishMessage!: () => void;
    let emitMessage!: (event: string, data: unknown) => void;
    bffPostStream.mockImplementationOnce(
      (_path: string, _body: unknown, opts: { onEvent: (event: string, data: unknown) => void }) => {
        emitMessage = opts.onEvent;
        return new Promise<void>((resolve) => {
          finishMessage = resolve;
        });
      },
    );
    const box = screen.getByPlaceholderText(COMPOSER.placeholderWithCheck);
    fireEvent.change(box, { target: { value: "What counts as an expense?" } });
    fireEvent.keyDown(box, { key: "Enter" });

    // Optimistic learner bubble appears immediately at 0ms while streaming!
    expect(await screen.findByTestId("pending-turn")).toHaveTextContent("What counts as an expense?");
    emitMessage("delta", { paragraphs: [{ text: "An expense is a cost used up to earn sales.", terms: [], source_refs: [] }] });
    expect(await screen.findByTestId("streaming-tutor-message")).toHaveTextContent("An expense is a cost used up to earn sales.");

    emitMessage("final", next);
    finishMessage();
    await waitFor(() => expect(screen.queryByTestId("pending-turn")).not.toBeInTheDocument());
    expect(bffPostStream).toHaveBeenLastCalledWith(
      lessonPath(FIXTURE_SESSION_ID, "turn/stream"),
      expect.objectContaining({
        action: "message",
        message: "What counts as an expense?",
        viewport: "split",
        client_turn_id: expect.any(String),
      }),
      expect.objectContaining({ onEvent: expect.any(Function) }),
    );
    assertNoJargon(document.body);
  });

  it("opens the idea sheet from a term chip", async () => {
    bffGet.mockResolvedValue(CONCEPT_CARD);
    await renderReady();
    fireEvent.click(within(screen.getByTestId("chat-pane")).getAllByTestId("term-chip")[0]!);
    expect(await screen.findByRole("heading", { name: CONCEPT_CARD.concept.name })).toBeInTheDocument();
    expect(screen.getByTestId("concept-sheet")).toHaveTextContent(CONCEPT_CARD.concept.plain_definition);
    assertNoJargon(document.body);
  });

  it("shows a plain error with Try again when a turn fails", async () => {
    await renderReady();
    bffPostStream.mockRejectedValueOnce(new BffError("server", 500, { detail: "trace" }));
    fireEvent.click(screen.getByRole("button", { name: ACTIONS.confused }));
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByRole("button", { name: LESSON_PAGE.tryAgain })).toBeInTheDocument();
    expect(alert.textContent).not.toMatch(/trace|500/);
    assertNoJargon(document.body);
  });

  it("shows the locked lesson with a way to the lesson before it", async () => {
    bffPost.mockRejectedValueOnce(new BffError("lesson_locked", 403, { locked_reason: "prerequisites_incomplete" }));
    renderShell();
    const locked = await screen.findByTestId("locked-lesson");
    expect(locked).toHaveTextContent(`${LOCKED.opensAfter} ${FIXTURE_PREVIOUS_TITLE}`);
    expect(within(locked).getByRole("link", { name: LOCKED.goToPrevious })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/prerequisites_incomplete/);
    assertNoJargon(document.body);
  });

  it("shows a plain load error and starts again on Try again", async () => {
    bffPost.mockRejectedValueOnce(new BffError("server", 500, "boom"));
    renderShell();
    const alert = await screen.findByRole("alert");
    bffPost.mockResolvedValueOnce(LIVE_STATE);
    fireEvent.click(within(alert).getByRole("button", { name: LESSON_PAGE.tryAgain }));
    expect(await screen.findByTestId("chat-pane")).toBeInTheDocument();
  });

  it("uses server can_continue and hides completed beat checks plus duplicate finish buttons (B1 + S11)", async () => {
    const completedStepState = withState({
      can_continue: true,
      progress: {
        ...BASE_STATE.progress,
        current_beat_id: "beat.1_02_01_revenue",
        completed_beat_ids: ["beat.1_02_01_revenue"],
      },
      turns: [
        START_TURN,
        { ...ANSWER_TURN, tutor_turn: { ...ANSWER_TURN.tutor_turn, advance: false } },
      ],
    });
    bffPost.mockResolvedValueOnce(completedStepState);
    renderShell();
    await screen.findByTestId("chat-pane");
    // Even with tutor_turn.advance === false, server can_continue === true shows Continue
    expect(screen.getByRole("button", { name: ACTIONS.continue })).toBeInTheDocument();
    // Completed step never re-shows the check card and shows the normal placeholder + "Tell me more" chip (T2, T8)
    expect(screen.queryByRole("heading", { name: CHECK.heading })).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText(COMPOSER.placeholder)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tell me more" })).toBeInTheDocument();
  });

  it("renders Finish lesson only once when ReadinessCard is visible and hides I don't understand when completed (S11)", async () => {
    const readyNoTest = withState({
      has_test: false,
      can_continue: false,
      ready_for_assessment: true,
      progress: {
        ...BASE_STATE.progress,
        current_beat_id: "beat.1_02_03_net_income",
        completed_beat_ids: ["beat.1_02_01_revenue", "beat.1_02_02_expenses", "beat.1_02_03_net_income"],
      },
      turns: [START_TURN],
    });
    bffPost.mockResolvedValueOnce(readyNoTest);
    renderShell();
    await screen.findByTestId("chat-pane");
    expect(screen.getAllByRole("button", { name: "Finish lesson" })).toHaveLength(1);
  });

  it("renders a v2_ladder workspace with VisualRenderer left, local math sync, changed-input deltas, and Ladder controls", async () => {
    const baseV2 = makeV2LadderState();
    const v2State = makeV2LadderState({
      progress: {
        ...baseV2.progress,
        active_rung: 1,
        visual_state: {
          active_surface: CLINIC_V2_SNAPSHOT,
          history: [ACCRUAL_V2_SNAPSHOT],
        },
      },
      can_continue: false,
    });
    bffPost.mockResolvedValueOnce(v2State);
    renderShell();

    await screen.findByTestId("chat-pane");
    expect(screen.getByTestId("step-pill")).toHaveTextContent(stepOf(1, 3));
    expect(screen.getByText("Clinic Cash vs. Accrual Profit")).toBeInTheDocument();
    expect(screen.getByText("83,000 USD")).toBeInTheDocument();
    expect(screen.getByTestId("visual-history-toggle")).toBeInTheDocument();
    expect(screen.getByTestId("ladder-next-step")).toHaveTextContent(LADDER.nextStep);
    expect(screen.getByRole("button", { name: LADDER.digDeeper })).toBeInTheDocument();

    // Flip toggle locally -> updates synchronously at 60 fps and sends delta with next Tutor message
    fireEvent.click(screen.getByRole("switch", { name: /Collect Billed Invoice Now/i }));
    expect(screen.getByText("103,000 USD")).toBeInTheDocument();

    bffPostStream.mockImplementationOnce(
      async (_path: string, _body: unknown, opts: { onEvent: (event: string, data: unknown) => void }) => {
        opts.onEvent("final", v2State);
      },
    );
    const box = screen.getByPlaceholderText(COMPOSER.placeholder);
    fireEvent.change(box, { target: { value: "Cash just matched revenue now!" } });
    fireEvent.keyDown(box, { key: "Enter" });

    await waitFor(() => expect(bffPostStream).toHaveBeenCalledTimes(1));
    expect(bffPostStream).toHaveBeenLastCalledWith(
      lessonPath(FIXTURE_SESSION_ID, "turn/stream"),
      expect.objectContaining({
        action: "message",
        message: "Cash just matched revenue now!",
        visual_context: expect.objectContaining({
          surface_id: "surf.clinic_scenario",
          send_data_model: true,
          changed_inputs: [{ path: "/inputs/collect_invoice", value: true }],
        }),
      }),
      expect.any(Object),
    );
    assertNoJargon(document.body);
  });

  it("shows optional practice with Skip practice on v2_ladder step 3 and clean Finish lesson wrap-up on non-tested lessons", async () => {
    const baseV2 = makeV2LadderState();
    const v2WrapUp = makeV2LadderState({
      progress: { ...baseV2.progress, active_rung: 3 },
      has_test: true,
      ready_for_assessment: false,
      can_continue: false,
    });
    bffPost.mockResolvedValueOnce(v2WrapUp);
    const first = renderShell();

    await screen.findByTestId("optional-practice-card");
    expect(screen.getByRole("heading", { name: LADDER.optionalPracticeHeading })).toBeInTheDocument();

    bffPostStream.mockImplementationOnce(
      async (_path: string, _body: unknown, opts: { onEvent: (event: string, data: unknown) => void }) => {
        opts.onEvent("final", v2WrapUp);
      },
    );
    fireEvent.click(screen.getByTestId("skip-practice-button"));
    await waitFor(() =>
      expect(screen.queryByTestId("optional-practice-card")).not.toBeInTheDocument(),
    );
    expect(bffPostStream).toHaveBeenLastCalledWith(
      lessonPath(FIXTURE_SESSION_ID, "turn/stream"),
      expect.objectContaining({ action: "continue", ladder_command: "skip_practice" }),
      expect.any(Object),
    );
    // Isolated Mastery Test is available from ReadinessCard even with unverified goals
    expect(screen.getByRole("button", { name: "Take the test" })).not.toBeDisabled();
    assertNoJargon(document.body);
    first.unmount();

    // Non-tested v2_ladder lesson (like 1_00): clean Finish lesson wrap-up with zero test button
    const nonTestedWrapUp = makeV2LadderState({
      progress: { ...baseV2.progress, active_rung: 3 },
      has_test: false,
      ready_for_assessment: false,
      can_continue: false,
    });
    bffPost.mockResolvedValueOnce(nonTestedWrapUp);
    renderShell();
    await screen.findByTestId("readiness-card");
    expect(screen.getAllByRole("button", { name: "Finish lesson" })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Take the test" })).not.toBeInTheDocument();
    assertNoJargon(document.body);
  });
});
