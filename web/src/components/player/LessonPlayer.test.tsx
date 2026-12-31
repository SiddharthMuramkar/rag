import { readFileSync } from "node:fs";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Activity } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ClassroomView } from "@/generated/classroom";
import type { Scene, StepLesson } from "@/generated/lesson-steps";
import { PLAYER } from "@/copy/player";
import { BffError } from "@/lib/bff";
import { readStored } from "@/lib/lessonMemory";
import { assertNoJargon } from "@/test/assertNoJargon";
import { flipped, saidAt } from "@/test/pictureWords";
import { takeTime } from "@/test/takeTime";
import { LessonPlayer } from "./LessonPlayer";

const net = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn(), patch: vi.fn(), stream: vi.fn() }));
vi.mock("@/lib/bff", async (original) => ({ ...(await original<typeof import("@/lib/bff")>()), bffGet: net.get, bffPut: net.put, bffPost: net.post, bffPatch: net.patch, bffPostStream: net.stream }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }) }));
vi.mock("@/components/auth/AuthOrThemeSlot", () => ({ AuthOrThemeSlot: () => null }));

const lesson = JSON.parse(readFileSync("src/generated/lessons/1_01_financial_statements_overview.json", "utf8")) as StepLesson;
const incomeLesson = JSON.parse(readFileSync("src/generated/lessons/1_02_income_statements.json", "utf8")) as StepLesson;
const cashflowLesson = JSON.parse(readFileSync("src/generated/lessons/1_04_cashflow_statements.json", "utf8")) as StepLesson;
const SAMPLE_BREAKDOWN: Scene = {
  title: "Paid vs billed cash",
  controls: [{ type: "slider", id: "months", label: "Months", min: 1, max: 6, step: 1, start: 2, fmt: "n", stops: null }],
  values: [],
  view: {
    kind: "bars",
    items: [
      { label: "Cash in", value: "months * 1000", tone: "green", note: null },
      { label: "Billed", value: "6000", tone: "blue", note: null },
    ],
    fmt: "$",
    line: null,
    groups: [],
  },
  say: [{ when: null, text: "Cash collected so far is {months * 1000|$}." }],
  task: null,
};
const saved = (over: Partial<ClassroomView> = {}): ClassroomView => ({ session_id: lesson.session_id, learner: "me", step: 1, answers: {}, positions: {}, turns: [], finished: false, has_test: true, next_session_id: null, next_session_title: null, warmup: null, ...over });
const show = () => render(<LessonPlayer lesson={lesson} title="Financial statements" next={{ id: "session.1_02_income_statements", title: "Income statements" }} />);
const heading = (name: string) => screen.getByRole("heading", { level: 2, name });
const [one, two, three] = lesson.steps;
const right = (s: typeof one) => s.question.choices.find((c) => c.correct)!;
const wrong = (s: typeof one) => s.question.choices.find((c) => !c.correct)!;
const question = () => within(screen.getByRole("region", { name: PLAYER.question }));
const talk = () => within(screen.getByRole("region", { name: PLAYER.talk }));
/** What someone who listens to the page hears. */
const aloud = () => screen.getAllByRole("status").at(-1)!;

beforeEach(() => {
  takeTime();
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollTo = vi.fn() as never;
  net.get.mockResolvedValue(saved());
  net.put.mockResolvedValue(saved());
  net.post.mockResolvedValue(saved({ finished: true }));
});
afterEach(() => vi.clearAllMocks());

describe("LessonPlayer", () => {
  it("is readable and playable before anything has loaded", () => {
    net.get.mockReturnValue(new Promise(() => {}));
    show();
    expect(heading(one.title)).toBeInTheDocument();
    const picture = screen.getByRole("figure", { name: one.scene.title });
    expect(picture).toHaveTextContent(saidAt(one.scene));
    fireEvent.click(screen.getByRole("switch"));
    expect(picture).toHaveTextContent(saidAt(one.scene, flipped(one.scene)));
    expect(screen.getByText("Done")).toBeInTheDocument();
  });

  it("explains a wrong answer, keeps the others open, then accepts the right one", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: wrong(one).text }));
    expect(question().getByText(wrong(one).reply)).toBeInTheDocument();
    expect(aloud()).toHaveTextContent(`${PLAYER.notQuite} ${wrong(one).reply}`);
    fireEvent.click(screen.getByRole("button", { name: right(one).text }));
    expect(question().getByText(right(one).reply)).toBeInTheDocument();
    expect(aloud()).toHaveTextContent(right(one).reply);
    expect(question().queryByText(wrong(one).reply)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: wrong(one).text })).toHaveAttribute("aria-disabled", "true");
  });

  it("never blocks Continue, and reaching the end finishes the lesson", async () => {
    show();
    await waitFor(() => expect(net.get).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(heading(two.title)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(heading(three.title)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(heading("That's the lesson")).toBeInTheDocument();
    for (const s of lesson.steps) expect(screen.getByText(s.goal)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Next lesson" })).toHaveAttribute("href", "/learn/session.1_02_income_statements");
    await waitFor(() => expect(net.post).toHaveBeenCalledWith(`/api/classroom/${encodeURIComponent(lesson.session_id)}/finish`));
  });

  it("takes a double tap on Continue as one", () => {
    vi.spyOn(performance, "now").mockReturnValue(1000);
    show();
    fireEvent.click(screen.getByRole("button", { name: PLAYER.next }));
    fireEvent.click(screen.getByRole("button", { name: PLAYER.next }));
    expect(heading(two.title)).toBeInTheDocument();
  });

  it("keeps what couldn't be saved until some page passes it on", async () => {
    net.put.mockRejectedValue(new BffError("unreachable", 0, null));
    const { unmount } = show();
    fireEvent.click(screen.getByRole("button", { name: right(one).text }));
    await waitFor(() => expect(net.put).toHaveBeenCalled());
    expect(readStored(lesson.session_id)).toMatchObject({ unsent: true, answers: { "1": { correct: true } } });
    unmount();
    net.put.mockResolvedValue(saved());
    show();
    await waitFor(() => expect(readStored(lesson.session_id)?.unsent).toBeFalsy());
  });

  it("flushes a lesson finished offline as soon as the browser comes back online", async () => {
    show();
    await waitFor(() => expect(net.get).toHaveBeenCalled());
    net.put.mockRejectedValue(new BffError("unreachable", 0, null));
    for (let i = 0; i < 3; i += 1) fireEvent.click(screen.getByRole("button", { name: PLAYER.next }));
    expect(heading(PLAYER.wrapTitle)).toBeInTheDocument();
    await waitFor(() => expect(net.put).toHaveBeenCalled());
    expect(net.post).not.toHaveBeenCalled();

    net.put.mockResolvedValue(saved());
    net.post.mockResolvedValue(saved({ finished: true }));
    fireEvent(window, new Event("online"));
    await waitFor(() => expect(net.post).toHaveBeenCalledWith(`/api/classroom/${encodeURIComponent(lesson.session_id)}/finish`));
    expect(readStored(lesson.session_id)?.unsent).toBeFalsy();
  });

  it("goes down to the question before it goes on, when that's still below the row of actions", () => {
    show();
    const prompt = question().getByRole("heading");
    const at = (el: Element, top: () => number) => vi.spyOn(el, "getBoundingClientRect").mockImplementation(() => ({ top: top() }) as DOMRect);
    let scrolled = 0;
    at(prompt, () => 900 - scrolled);
    at(screen.getByRole("region", { name: PLAYER.words }), () => 700 - scrolled);
    at(screen.getByRole("button", { name: PLAYER.next }).closest(".pl-bar")!, () => 600);
    fireEvent.click(screen.getByRole("button", { name: PLAYER.next }));
    expect(screen.getByRole("region", { name: PLAYER.words })).toHaveFocus();
    scrolled = 640;
    fireEvent.click(screen.getByRole("button", { name: PLAYER.next }));
    expect(heading(two.title)).toBeInTheDocument();
  });

  it("answers to 1, 2 and 3 only while someone is in the question", () => {
    show();
    fireEvent.keyDown(document.body, { key: "2" });
    expect(question().queryByRole("button", { pressed: true })).not.toBeInTheDocument();
    fireEvent.keyDown(question().getAllByRole("button")[0], { key: "2" });
    expect(question().getAllByRole("button")[1]).toHaveAttribute("aria-pressed", "true");
  });

  it("comes back to the step and answers saved on the server", async () => {
    const choice = two.question.choices.indexOf(right(two));
    net.get.mockResolvedValue(saved({ step: 2, answers: { "2": { choice, correct: true, tries: 1 } } }));
    show();
    await waitFor(() => expect(heading(two.title)).toBeInTheDocument());
    expect(question().getByText(right(two).reply)).toBeInTheDocument();
  });

  it("opens the step a link asks for, also when the lesson is still open behind another page", async () => {
    window.history.replaceState(null, "", "/learn/x?step=2");
    const page = render(<Activity mode="visible"><LessonPlayer lesson={lesson} title="Financial statements" next={null} /></Activity>);
    await waitFor(() => expect(heading(two.title)).toBeInTheDocument());
    expect(window.location.search).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(heading("That's the lesson")).toBeInTheDocument();
    const goAwayAndReturn = async (address: string) => {
      page.rerender(<Activity mode="hidden"><LessonPlayer lesson={lesson} title="Financial statements" next={null} /></Activity>);
      window.history.replaceState(null, "", address);
      page.rerender(<Activity mode="visible"><LessonPlayer lesson={lesson} title="Financial statements" next={null} /></Activity>);
      await act(async () => {});
    };
    await goAwayAndReturn("/learn/x");
    expect(heading("That's the lesson")).toBeInTheDocument();
    await goAwayAndReturn("/learn/x?step=1");
    expect(heading(one.title)).toBeInTheDocument();
  });

  it("does not move someone who has already started when their saved progress arrives late", async () => {
    let arrive: (v: ClassroomView) => void = () => {};
    net.get.mockReturnValue(new Promise<ClassroomView>((r) => { arrive = r; }));
    show();
    fireEvent.click(screen.getByRole("button", { name: wrong(one).text }));
    await act(async () => arrive(saved({ step: 3 })));
    expect(heading(one.title)).toBeInTheDocument();
    expect(question().getByText(wrong(one).reply)).toBeInTheDocument();
  });

  it("shows the written simpler explanation at once, without asking the server", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Explain it simpler" }));
    expect(talk().getByText(one.simpler.slice(0, 40), { exact: false })).toBeInTheDocument();
    expect(aloud()).toHaveTextContent(one.simpler.slice(0, 40));
    expect(net.stream).not.toHaveBeenCalled();
  });

  it("streams a reply, lets the tutor move the widget, and opens a focused non-video source quote", async () => {
    net.stream.mockImplementation(async (_p: string, body: { client_turn_id: string }, { onEvent }: { onEvent: (e: string, d: unknown) => void }) => {
      onEvent("delta", { say: ["Watch the last bar."] });
      onEvent("final", {
        turn: {
          turn_id: "cturn.1",
          client_turn_id: body.client_turn_id,
          step: 1,
          kind: "ask",
          question: "What if they all pay?",
          answer: {
            say: ["Watch the last bar."],
            moves: [{ control: "paid", value: "on" }],
            picture: null,
            next_questions: ["Why isn't that profit?"],
            cited_chunk_ids: ["chunk.t1_lec_01"],
          },
          sources: [
            {
              chunk_id: "chunk.t1_lec_01",
              source_id: "src.t1_lec_01",
              source_kind: "lecture",
              title: "Balance sheets",
              locator: "Accounting 101 · Session 1",
              excerpt: "Cash moves when customers actually pay, not when the invoice goes out.",
            },
            {
              chunk_id: "chunk.t1_sld_02",
              source_id: "src.t1_sld_02",
              source_kind: "slide",
              title: "Income Statement Deck",
              locator: "Accounting 101 · Slide 4",
              excerpt: null,
            },
          ],
          created_at: "2026-12-22T00:00:00Z",
        },
      });
    });
    const { container } = show();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "What if they all pay?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(talk().getByText("Watch the last bar.")).toBeInTheDocument());
    expect(talk().getByRole("button", { name: PLAYER.seePicture })).toBeInTheDocument();
    expect(talk().getByRole("button", { name: "Why isn't that profit?" })).toBeInTheDocument();
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true");
    expect(container.querySelector("iframe")).toBeNull();

    // Clicking the inline source pill opens SourcesSheet lazily at .pl-room root scoped to that source.
    fireEvent.click(talk().getByTestId("turn-source-trigger"));
    const dialog = await screen.findByRole("dialog", { name: "Lesson sources" });
    expect(dialog.closest(".pl-picture")).toBeNull();
    expect(within(dialog).getAllByRole("listitem")).toHaveLength(1);
    expect(within(dialog).getByText("Balance sheets")).toBeInTheDocument();
    expect(within(dialog).getByText("Accounting 101 · Session 1")).toBeInTheDocument();
    expect(
      within(dialog).getByText("Cash moves when customers actually pay, not when the invoice goes out."),
    ).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Show all lesson sources (2)" }));
    expect(within(dialog).getAllByRole("listitem")).toHaveLength(2);
  });

  it("says what the tutor is doing while a reply is on its way", async () => {
    net.stream.mockImplementation((_p: string, _b: unknown, { onEvent }: { onEvent: (e: string, d: unknown) => void }) => {
      onEvent("status", { message: "Checking what the professor said…" });
      return new Promise(() => {});
    });
    show();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Who gets paid first?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(talk().getByText("Checking what the professor said…")).toBeInTheDocument());
  });

  it("never mixes the work of two people who share a computer", async () => {
    const first = show();
    await waitFor(() => expect(net.get).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: right(one).text }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(heading(two.title)).toBeInTheDocument();
    first.unmount();
    net.put.mockClear();

    net.get.mockResolvedValue(saved({ learner: "someone else" }));
    show();
    await waitFor(() => expect(heading(one.title)).toBeInTheDocument());
    expect(screen.queryByText(right(one).reply)).not.toBeInTheDocument();
    expect(net.put).not.toHaveBeenCalled();
  });

  it("falls back to the simpler explanation and offers another go when the tutor can't be reached", async () => {
    net.stream.mockRejectedValue(new Error("offline"));
    show();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Why?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Your lesson still works");
    expect(talk().getByText(one.simpler)).toBeInTheDocument();
    net.stream.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(net.stream).toHaveBeenCalledTimes(1));
  });

  it("swaps in the locked page when the lesson isn't open yet", async () => {
    net.get.mockRejectedValue(new BffError("lesson_locked", 403, { error: "session_locked", session_id: lesson.session_id, missing_prerequisites: [], finish_first: { id: "session.1_00_preview", title: "Preview: Why Accounting Matters" }, locked_reason: "", message: "" }));
    show();
    expect(await screen.findByRole("link", { name: "Go to that lesson" })).toHaveAttribute("href", "/learn/session.1_00_preview");
    expect(screen.queryByRole("heading", { level: 2, name: one.title })).not.toBeInTheDocument();
    net.put.mockResolvedValue({ unlock_all: true });
    net.get.mockResolvedValue(saved());
    fireEvent.click(screen.getByRole("button", { name: "Open every lesson" }));
    await waitFor(() => expect(heading(one.title)).toBeInTheDocument());
  });

  it("renders the two-pane Liquid Glass room with courseTitle, VisualPane, draggable separator, and zero mobile tabs", () => {
    const { container } = render(
      <LessonPlayer
        lesson={lesson}
        title="Financial statements"
        courseTitle="Accounting"
        trackId="track.accounting"
        next={{ id: "session.1_02_income_statements", title: "Income statements" }}
      />,
    );

    const breadcrumb = screen.getByTestId("lesson-breadcrumb-trigger");
    expect(breadcrumb).toHaveTextContent("Accounting");
    expect(breadcrumb).toHaveTextContent("Financial statements");

    const visualPane = screen.getByTestId("visual-pane");
    expect(visualPane).toHaveClass("lg-glass-card");

    const separator = screen.getByRole("separator");
    expect(separator).toHaveAttribute("aria-valuenow", "50");
    expect(separator.textContent).toBe("");

    // Single-column phone flow without Lesson/Visual tablist.
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.queryByTestId("sources-trigger")).toBeNull();

    // Maximize toggle expands the visual stage and hides the right pane on desktop.
    const maxToggle = screen.getByTestId("stage-maximize-toggle");
    expect(maxToggle).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(maxToggle);
    expect(maxToggle).toHaveAttribute("aria-pressed", "true");
    expect(container.querySelector('section[data-pane="right"]')?.className).toContain("min-[900px]:hidden!");
    expect(container.querySelector('section[data-pane="left"]')?.className).toContain("min-[900px]:flex-1");

    fireEvent.click(maxToggle);
    expect(maxToggle).toHaveAttribute("aria-pressed", "false");
    expect(container.querySelector('section[data-pane="right"]')?.className).not.toContain("min-[900px]:hidden!");

    assertNoJargon(container);
  });

  it("surfaces cited tutor sources in VisualPane once turns include sources", async () => {
    net.get.mockResolvedValue(
      saved({
        turns: [
          {
            turn_id: "cturn.src1",
            client_turn_id: "c1",
            step: 1,
            kind: "ask",
            question: "Where is this in the lecture?",
            answer: {
              say: ["Prof. Damodaran introduces the balance sheet here."],
              moves: [],
              picture: null,
              next_questions: [],
              cited_chunk_ids: ["chunk.1"],
              breakdown: null,
            },
            sources: [
              {
                chunk_id: "chunk.1",
                source_id: "src.1",
                source_kind: "lecture",
                title: "Accounting Session 1",
                locator: "Accounting 101 · Session 1",
                excerpt: null,
              },
            ],
            created_at: "2026-12-22T00:00:00Z",
          },
        ],
      }),
    );

    show();
    const sourcesPill = await screen.findByTestId("sources-trigger");
    expect(sourcesPill).toHaveTextContent("Sources (1)");
  });

  it("keeps Step 1 FormulaCard collapsed until answered, then auto-expands with expandable variable drawer", () => {
    net.get.mockResolvedValue(saved({ session_id: cashflowLesson.session_id }));
    const { container } = render(
      <LessonPlayer lesson={cashflowLesson} title="Cash flow statements" next={null} />,
    );

    // Step 1 formula has reveal_mode="collapsed_until_answered".
    const revealBtn = screen.getByTestId("formula-reveal-button");
    expect(revealBtn).toHaveTextContent(PLAYER.seeFormula);
    expect(revealBtn.className).toContain("min-h-[44px]");
    expect(screen.queryByTestId("formula-card")).not.toBeInTheDocument();

    // Answering Step 1 auto-expands the FormulaCard cleanly.
    fireEvent.click(screen.getByRole("button", { name: right(cashflowLesson.steps[0]).text }));
    const card = screen.getByTestId("formula-card");
    expect(card).toHaveTextContent("Cash flow identity");
    expect(card).toHaveTextContent("Change in Cash = CFO + CFI + CFF");
    expect(screen.getByTestId("formula-vault-status")).toHaveTextContent(PLAYER.addedToVault);
    expect(card.textContent?.toLowerCase()).not.toContain("unlock");

    const toggle = screen.getByTestId("formula-details-toggle");
    expect(toggle.className).toContain("min-h-[44px]");
    fireEvent.click(toggle);
    const drawer = screen.getByTestId("formula-details-drawer");
    expect(drawer).toHaveTextContent("CFO");
    expect(drawer).toHaveTextContent(cashflowLesson.steps[0].formula!.when_to_use);
    expect(drawer).toHaveTextContent(cashflowLesson.steps[0].formula!.common_trap);
    assertNoJargon(container);
  });

  it("renders Step 2 inline FormulaCard with live sync pill that switches to muted Lesson widget label on Breakdown", async () => {
    net.get.mockResolvedValue(
      saved({
        session_id: incomeLesson.session_id,
        step: 2,
        turns: [
          {
            turn_id: "cturn.bd2",
            client_turn_id: "c-bd2",
            step: 2,
            kind: "breakdown",
            question: PLAYER.breakDown,
            answer: {
              say: ["Each year carries an equal share."],
              moves: [],
              picture: null,
              next_questions: [],
              cited_chunk_ids: [],
              breakdown: SAMPLE_BREAKDOWN,
            },
            sources: [],
            created_at: "2026-12-30T00:00:00Z",
          },
        ],
      }),
    );

    const { container } = render(
      <LessonPlayer lesson={incomeLesson} title="Income statements" next={null} />,
    );

    await waitFor(() => expect(heading(incomeLesson.steps[1].title)).toBeInTheDocument());
    const livePill = screen.getByTestId("formula-live-sync");
    expect(livePill).toHaveTextContent("Right now: $3,000");
    expect(livePill).toHaveAttribute("data-muted", "false");

    // Moving the Lesson Widget slider updates the live sync pill immediately.
    const slider = screen.getByRole("slider");
    fireEvent.change(slider, { target: { value: "10" } });
    expect(screen.getByTestId("formula-live-sync")).toHaveTextContent("Right now: $1,500");

    // Switching to Breakdown keeps the Lesson Widget's figure and switches to muted "Lesson widget: $1,500".
    fireEvent.click(screen.getByTestId("stage-tab-breakdown"));
    expect(screen.getByTestId("formula-live-sync")).toHaveTextContent("Lesson widget: $1,500");
    expect(screen.getByTestId("formula-live-sync")).toHaveAttribute("data-muted", "true");
    assertNoJargon(container);
  });

  it("enforces progressive Save visibility across untouched lesson, moved control, 0-control hover, Step 4 lesson, and Step 4 breakdown", async () => {
    net.post.mockResolvedValue({
      widget: {
        saved_widget_id: "sw.s4",
        learner_id: "me",
        source_kind: "breakdown_widget",
        lesson_id: lesson.session_id,
        step_index: 3,
        turn_id: "cturn.s3bd",
        title: SAMPLE_BREAKDOWN.title,
        view_kind: "bars",
        widget_spec: SAMPLE_BREAKDOWN,
        control_positions: { months: 2 },
        computed_outputs: { takeaway: "Cash collected so far is $2,000.", metrics: [] },
        note: null,
        created_at: "2026-12-30T00:00:00Z",
        updated_at: "2026-12-30T00:00:00Z",
      },
      deduped: false,
    });
    net.get.mockResolvedValue(
      saved({
        turns: [
          {
            turn_id: "cturn.s3bd",
            client_turn_id: "c-s3bd",
            step: 3,
            kind: "breakdown",
            question: PLAYER.breakDown,
            answer: {
              say: ["Here is the cash view."],
              moves: [],
              picture: null,
              next_questions: [],
              cited_chunk_ids: [],
              breakdown: SAMPLE_BREAKDOWN,
            },
            sources: [],
            created_at: "2026-12-30T00:00:00Z",
          },
        ],
      }),
    );

    const { container, unmount } = show();
    await waitFor(() => expect(net.get).toHaveBeenCalled());

    // 1. Untouched Step 1 Lesson Widget hides Save and mobile footer.
    expect(screen.queryByTestId("save-widget-button")).not.toBeInTheDocument();
    expect(screen.queryByTestId("visual-stage-footer")).not.toBeInTheDocument();

    // 2. Moving a control reveals Save.
    fireEvent.click(screen.getByRole("switch"));
    expect(screen.getByTestId("save-widget-button")).toBeInTheDocument();

    // 3. Navigate to Step 4 (WrapUp): Save is omitted on lesson layer and room has no data-breakdown.
    fireEvent.click(screen.getByRole("button", { name: PLAYER.next }));
    fireEvent.click(screen.getByRole("button", { name: PLAYER.next }));
    fireEvent.click(screen.getByRole("button", { name: PLAYER.next }));
    expect(heading(PLAYER.wrapTitle)).toBeInTheDocument();
    const roomEl = container.querySelector(".pl-room")!;
    expect(roomEl).toHaveAttribute("data-step", "4");
    expect(roomEl).not.toHaveAttribute("data-breakdown");
    expect(screen.queryByTestId("save-widget-button")).not.toBeInTheDocument();

    // 4. Thread turn with breakdown renders "Open breakdown" (zero dual live widgets inside thread).
    const threadRegion = talk();
    expect(threadRegion.queryAllByRole("figure")).toHaveLength(0);
    fireEvent.click(threadRegion.getByTestId("open-breakdown-button"));

    // Step 4 breakdown reveals .pl-picture via data-breakdown="true", exposes Save, and saves with step_index: 3.
    expect(roomEl).toHaveAttribute("data-breakdown", "true");
    const step4Save = screen.getByTestId("save-widget-button");
    fireEvent.click(step4Save);
    await waitFor(() =>
      expect(net.post).toHaveBeenCalledWith(
        "/api/saved-widgets",
        expect.objectContaining({
          source_kind: "breakdown_widget",
          lesson_id: lesson.session_id,
          step_index: 3,
          turn_id: "cturn.s3bd",
        }),
      ),
    );
    expect(await screen.findByTestId("save-widget-confirmation")).toBeInTheDocument();
    assertNoJargon(container);
    unmount();

    // 5. 0-control lesson widget reveals Save on hover/focus.
    window.localStorage.clear();
    const zeroControlScene: Scene = {
      title: "Static clinic balance",
      controls: [],
      values: [],
      view: {
        kind: "bars",
        items: [
          { label: "Cash", value: "60", tone: "green", note: null },
          { label: "Debt", value: "40", tone: "amber", note: null },
        ],
        fmt: "$",
        line: null,
        groups: [],
      },
      say: [{ when: null, text: "Cash covers debt cleanly." }],
      task: null,
    };
    const zeroControlLesson: StepLesson = {
      ...lesson,
      steps: lesson.steps.map((s, idx) =>
        idx === 0 ? { ...s, scene: zeroControlScene } : s,
      ),
    };
    net.get.mockResolvedValue(saved());
    render(<LessonPlayer lesson={zeroControlLesson} title="Financial statements" next={null} />);
    expect(screen.queryByTestId("save-widget-button")).not.toBeInTheDocument();
    fireEvent.mouseEnter(screen.getByRole("figure", { name: zeroControlScene.title }));
    expect(screen.getByTestId("save-widget-button")).toBeInTheDocument();
  });
});
