import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { useRagChat } from "@/lib/a2ui/useRagChat";
import type { RagChat } from "@/lib/a2ui/useRagChat";
import { SOURCES_SURFACE_ID, WIDGETS_SURFACE_ID, type CourseJourneySummary } from "@/lib/a2ui/schemas";
import { resetSplitRatioMemoryCache } from "@/components/studio/ResizableSplitPane";
import { resetProgressMemoryCache } from "@/lib/curriculum/useCourseProgress";
import fixtures from "@/test/fixtures/course-api-responses.json";
import { RagWorkspace, journeyLessonOf } from "./RagWorkspace";
import { STARTER_PROMPTS } from "./prompts";
import { makeChat, makeTurn, SOURCES } from "./test-fixtures";

// The hook owns network and SSE work, so tests drive it through a mock.
vi.mock("@/lib/a2ui/useRagChat", () => ({
  useRagChat: vi.fn(),
}));

// RagSurface needs the A2UI runtime. The stand-in renders one chunk element per sources surface
// so the inspect scroll has a target.
vi.mock("@/lib/a2ui/catalog", async () => {
  const React = await import("react");
  return {
    RagSurface: ({ surfaceId }: { surfaceId: string }) =>
      React.createElement(
        "div",
        { "data-testid": `surface-${surfaceId}` },
        surfaceId === SOURCES_SURFACE_ID
          ? React.createElement("span", { "data-chunk-id": "chunk-42" }, "Source note")
          : React.createElement("span", null, "Mock Interactive Visual"),
      ),
  };
});

const RICH_SOURCES = {
  ...SOURCES,
  chunks: [
    {
      id: "chunk-42",
      source: "slides",
      source_kind: "slide" as const,
      module: "accounting",
      module_label: "Accounting",
      doc_type: "slides",
      title: "Accounting Basics",
      heading: "Balance Sheet",
      session: "Session 01",
      file: "session01.pdf",
      source_url: "https://example.com/slides",
      page_start: 1,
      page_end: 2,
      page: 1,
      video_id: "",
      channel: "",
      duration: "",
      chunk_no: 1,
      chunk_count: 1,
      courses: ["accounting"],
      image_path: "",
      asset_url: null,
      text: "Assets equal liabilities plus equity.",
      used_by_answer: true,
      rank: 1,
    },
  ],
};

const mockedUseRagChat = vi.mocked(useRagChat);
const SOURCED_TURN = makeTurn({
  id: "turn-src",
  sources: RICH_SOURCES,
  surfaceIds: [SOURCES_SURFACE_ID],
});
const WIDGET_AND_SOURCE_TURN = makeTurn({
  id: "turn-both",
  sources: RICH_SOURCES,
  surfaceIds: [WIDGETS_SURFACE_ID, SOURCES_SURFACE_ID],
});

function setChat(overrides: Partial<RagChat> = {}): RagChat {
  const chat = makeChat(overrides);
  mockedUseRagChat.mockReturnValue(chat);
  return chat;
}

/** The quiet sources sheet element (`id="evidence-drawer"`). */
function drawerEl(): HTMLElement {
  const element = document.getElementById("evidence-drawer");
  if (!element) throw new Error("evidence drawer is not rendered");
  return element;
}

describe("RagWorkspace", () => {
  let scrollSpy: ReturnType<typeof vi.fn>;
  let fetchSpy: MockInstance<typeof fetch>;
  const originalScrollIntoView = Element.prototype.scrollIntoView;

  beforeEach(() => {
    scrollSpy = vi.fn();
    Element.prototype.scrollIntoView = scrollSpy as unknown as typeof originalScrollIntoView;
    resetProgressMemoryCache();
    fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise<Response>(() => undefined));
  });

  afterEach(() => {
    Element.prototype.scrollIntoView = originalScrollIntoView;
    document.documentElement.classList.remove("dark");
    window.history.replaceState({}, "", "/");
    window.localStorage.clear();
    resetSplitRatioMemoryCache();
    resetProgressMemoryCache();
    fetchSpy.mockRestore();
    vi.clearAllMocks();
  });

  it("starter gallery sends the clicked prompt", () => {
    const chat = setChat({ turns: [] });
    render(<RagWorkspace />);
    expect(document.getElementById("main-content")).toHaveAttribute("tabindex", "-1");
    const starter = STARTER_PROMPTS.find((item) => item.id === "wacc-dcf");
    if (!starter) throw new Error("missing starter prompt");
    fireEvent.click(screen.getByText(starter.prompt).closest("button") as HTMLButtonElement);
    expect(chat.send).toHaveBeenCalledWith(starter.prompt);
  });

  it("composer sends the trimmed question and clears the input", () => {
    const chat = setChat({ turns: [] });
    render(<RagWorkspace />);
    const input = screen.getByRole("textbox", { name: "Ask a question" }) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: "  What is beta?  " } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(chat.send).toHaveBeenCalledWith("What is beta?");
    expect(input.value).toBe("");
  });

  it("shows a sanitized index_not_ready banner without leaking CLI commands", () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    setChat({
      turns: [
        makeTurn({
          status: "error",
          answer: null,
          error: { kind: "index_not_ready", message: "missing index", retryable: false },
        }),
      ],
    });
    render(<RagWorkspace />);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Course notes are temporarily unavailable");
    expect(alert.textContent).not.toMatch(/uv run|ragbot ingest/i);
    errSpy.mockRestore();
  });

  it("shows the provider_unavailable banner and retries the turn on Try again", () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const chat = setChat({
      turns: [
        makeTurn({
          status: "error",
          answer: null,
          error: { kind: "provider_unavailable", message: "down", retryable: true },
        }),
      ],
    });
    render(<RagWorkspace />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(chat.retry).toHaveBeenCalledWith("turn-1");
    errSpy.mockRestore();
  });

  it("shows a sanitized missing_key banner without leaking env var names or offering retry", () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    setChat({
      turns: [
        makeTurn({
          status: "error",
          answer: null,
          error: {
            kind: "missing_key",
            message: "LITHOSAI_API_KEY is not set.",
            retryable: false,
          },
        }),
      ],
    });
    render(<RagWorkspace />);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("The tutor is temporarily unavailable");
    expect(alert.textContent).not.toContain("LITHOSAI_API_KEY");
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    errSpy.mockRestore();
  });

  it("toggles inline Open Q&A FilterStrip (closed by default) and calls setFilters", () => {
    const chat = setChat({ turns: [] });
    render(<RagWorkspace />);

    // FilterStrip defaults to closed in Open Q&A
    const filtersToggle = screen.getByRole("button", { name: /^Filters$/ });
    expect(filtersToggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("region", { name: "Topic filters" })).toBeNull();

    fireEvent.click(filtersToggle);
    expect(filtersToggle).toHaveAttribute("aria-expanded", "true");

    const courses = within(screen.getByRole("group", { name: "Courses" }));
    fireEvent.click(courses.getByRole("button", { name: "Accounting" }));
    expect(chat.setFilters).toHaveBeenCalledWith({ module: "accounting" });
    fireEvent.click(screen.getByRole("button", { name: "Visuals" }));
    expect(chat.setFilters).toHaveBeenLastCalledWith({ sourceKind: "image" });
  });

  it("clears the conversation via the overflow menu with Liquid Glass confirmation", () => {
    const chat = setChat({ turns: [SOURCED_TURN] });
    render(<RagWorkspace />);

    fireEvent.click(screen.getByTestId("lesson-more-menu"));
    fireEvent.click(screen.getByRole("menuitem", { name: /Clear conversation/i }));
    const confirmDialog = screen.getByRole("alertdialog");
    fireEvent.click(within(confirmDialog).getByRole("button", { name: "Clear conversation" }));
    expect(chat.reset).toHaveBeenCalledTimes(1);
  });

  it("renders interactive visual on the right pane and opens quiet SourcesSheet on Sources (N) click", () => {
    setChat({ turns: [WIDGET_AND_SOURCE_TURN] });
    render(<RagWorkspace />);

    expect(screen.getByTestId(`surface-${WIDGETS_SURFACE_ID}`)).toBeInTheDocument();
    expect(drawerEl().hidden).toBe(true);

    const sourcesBtn = screen.getByTestId("sources-trigger");
    expect(sourcesBtn).toHaveTextContent("Sources (1)");
    expect(sourcesBtn).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(sourcesBtn);
    expect(sourcesBtn).toHaveAttribute("aria-expanded", "true");
    expect(drawerEl().hidden).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Close sources" }));
    expect(drawerEl().hidden).toBe(true);
  });

  it("opens SourcesSheet and scrolls to the cited chunk when an inspect event fires", () => {
    setChat({ turns: [WIDGET_AND_SOURCE_TURN] });
    const { rerender } = render(<RagWorkspace />);
    expect(drawerEl().hidden).toBe(true);

    setChat({
      turns: [WIDGET_AND_SOURCE_TURN],
      inspect: { chunkId: "chunk-42", nonce: 1 },
    });
    rerender(<RagWorkspace />);

    expect(drawerEl().hidden).toBe(false);
    expect(scrollSpy).toHaveBeenCalledWith(expect.objectContaining({ block: "center" }));
  });

  it("renders the plain refusal note instead of an answer", () => {
    setChat({
      turns: [
        makeTurn({
          answer: {
            text: "REFUSAL",
            refusal: true,
            model: "test-model",
            prompt_version: "v1",
            used_indices: [],
            usage: {
              input_tokens: 10,
              cached_input_tokens: 0,
              output_tokens: 2,
              reasoning_tokens: 0,
              cost_usd: null,
            },
          },
        }),
      ],
    });
    render(<RagWorkspace />);
    expect(screen.getByRole("note")).toHaveTextContent("isn't covered in Prof. Damodaran's course notes");
    expect(screen.queryByRole("region", { name: "Answer" })).toBeNull();
  });

  it("hides token and cost telemetry by default and reveals UsageChip only when ?debug=1 is present", () => {
    setChat({ turns: [SOURCED_TURN] });
    const { unmount } = render(<RagWorkspace />);
    expect(screen.queryByLabelText("Token usage")).toBeNull();
    expect(screen.queryByText(/\$0\.0012/)).toBeNull();
    unmount();

    window.history.replaceState({}, "", "/learn?debug=1");
    render(<RagWorkspace />);
    const usage = screen.getByLabelText("Token usage");
    expect(usage).toHaveTextContent("1,200 in");
    expect(usage).toHaveTextContent("180 out");
    expect(usage).toHaveTextContent("$0.0012");
  });

  it("resizes split panes via draggable divider keyboard controls and opens SyllabusDrawer from breadcrumb", () => {
    setChat({ turns: [], filters: { module: "valuation", sourceKind: null } });
    render(<RagWorkspace initialModule="valuation" />);

    const sep = screen.getByRole("separator", { name: /Resize tutor and visual panes/i });
    fireEvent.keyDown(sep, { key: "ArrowRight", shiftKey: true });
    expect(sep).toHaveAttribute("aria-valuenow", "58");
    fireEvent.doubleClick(sep);
    expect(sep).toHaveAttribute("aria-valuenow", "50");

    // Zero split preset buttons in header
    expect(screen.queryByRole("button", { name: "60/40" })).toBeNull();

    fireEvent.click(screen.getByTestId("lesson-breadcrumb-trigger"));
    expect(screen.getByRole("complementary", { name: "Course syllabus" })).toBeInTheDocument();
  });

  it("starts nothing in a lesson while the journey is on its way: suppresses LessonIntro flash, marks busy, and disables controls", () => {
    setChat({ turns: [], filters: { module: "valuation", sourceKind: null } });
    render(<RagWorkspace initialModule="valuation" />);

    const requested = fetchSpy.mock.calls.map(([input]) => String(input));
    expect(requested).toContain("/api/rag/api/course/journey");
    expect(requested.some((url) => url.endsWith("/turn"))).toBe(false);

    const conversation = screen.getByRole("main", { name: "Conversation" });
    expect(conversation).toHaveAttribute("data-busy", "true");
    // Suppresses the single-tick LessonIntro flash while auto-welcome is pending
    expect(screen.queryByRole("region", { name: "Lesson overview" })).toBeNull();
    const openingStatus = screen.getByRole("status", { name: "Opening lesson" });
    expect(openingStatus).toHaveTextContent("Opening your lesson…");

    // Step popover controls (including fallback start button) stay disabled while opening
    fireEvent.click(screen.getByTestId("lesson-step-trigger"));
    const stepDialog = screen.getByRole("dialog");
    expect(
      within(stepDialog).getByRole("button", { name: "Start this lesson" }),
    ).toBeDisabled();
    for (const stepBtn of within(
      within(stepDialog).getByRole("navigation", { name: "Lesson steps" }),
    ).getAllByRole("button")) {
      expect(stepBtn).toBeDisabled();
    }

    expect(screen.queryByTestId("lesson-locked")).toBeNull();
    // A question typed now is kept, not sent: the lesson's lock state is not known yet.
    const textbox = screen.getByRole("textbox", { name: "Ask a question" });
    fireEvent.change(textbox, { target: { value: "What is value?" } });
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
    expect(textbox).toHaveAccessibleDescription("Opening the lesson…");
    expect(screen.queryByTestId("still-confused-btn")).toBeNull();
  });
});

describe("journeyLessonOf", () => {
  const journey = fixtures.journey_get.journey as CourseJourneySummary;

  it("finds what the server's journey says of a lesson, in whichever course lists it", () => {
    expect(journeyLessonOf(journey, "acc-01-financial-statements-overview")).toMatchObject({
      unlocked: true,
      lock_reason: null,
    });
    const locked = journeyLessonOf(journey, "stat-01-data-and-sampling");
    expect(locked?.unlocked).toBe(false);
    expect(locked?.lock_reason).toMatch(/Unlock All/);
  });

  it("knows nothing of a lesson the journey does not list, or before the journey arrives", () => {
    expect(journeyLessonOf(journey, "no-such-lesson")).toBeNull();
    expect(journeyLessonOf(null, "acc-01-financial-statements-overview")).toBeNull();
  });
});
