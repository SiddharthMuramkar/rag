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

// RagSurface needs the A2UI runtime. The stand-in renders one chunk chip per sources surface
// so the inspect scroll has a target.
vi.mock("@/lib/a2ui/catalog", async () => {
  const React = await import("react");
  return {
    RagSurface: ({ surfaceId }: { surfaceId: string }) =>
      React.createElement(
        "div",
        { "data-testid": `surface-${surfaceId}` },
        surfaceId === SOURCES_SURFACE_ID
          ? React.createElement("span", { title: "Chunk id" }, "chunk-42")
          : React.createElement("span", null, "Mock A2UI Widget"),
      ),
  };
});

const mockedUseRagChat = vi.mocked(useRagChat);
const SOURCED_TURN = makeTurn({
  id: "turn-src",
  sources: SOURCES,
  surfaceIds: [SOURCES_SURFACE_ID],
});
const WIDGET_AND_SOURCE_TURN = makeTurn({
  id: "turn-both",
  sources: SOURCES,
  surfaceIds: [WIDGETS_SURFACE_ID, SOURCES_SURFACE_ID],
});

function setChat(overrides: Partial<RagChat> = {}): RagChat {
  const chat = makeChat(overrides);
  mockedUseRagChat.mockReturnValue(chat);
  return chat;
}

/** The sources panel element (`id="evidence-drawer"`). Checked by id and hidden property. */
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
    // The studio asks the course API for the learner's journey when it mounts, and starts a lesson not started
    // yet once that answers. These tests are about the workspace's own controls: the course API never answers
    // here, so no lesson starts and nothing reaches for a network. (src/test/course-flow.test.tsx covers both.)
    resetProgressMemoryCache();
    fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise<Response>(() => undefined));
  });

  afterEach(() => {
    Element.prototype.scrollIntoView = originalScrollIntoView;
    document.documentElement.classList.remove("dark");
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
    const input = screen.getByLabelText("Ask the course") as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: "  What is beta?  " } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(chat.send).toHaveBeenCalledWith("What is beta?");
    expect(input.value).toBe("");
  });

  it("shows the index_not_ready banner", () => {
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
    expect(screen.getByRole("alert")).toHaveTextContent("uv run ragbot ingest");
  });

  it("shows the provider_unavailable banner and retries the turn", () => {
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
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(chat.retry).toHaveBeenCalledWith("turn-1");
  });

  it("shows the missing_key banner with the env var name only", () => {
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
    expect(screen.getByRole("alert")).toHaveTextContent("LITHOSAI_API_KEY");
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });

  it("filter strip calls setFilters", () => {
    const chat = setChat({ turns: [] });
    render(<RagWorkspace />);
    const modules = within(screen.getByRole("group", { name: "Modules" }));
    fireEvent.click(modules.getByRole("button", { name: /Accounting 101/ }));
    expect(chat.setFilters).toHaveBeenCalledWith({ module: "accounting" });
    fireEvent.click(screen.getByRole("button", { name: "Image" }));
    expect(chat.setFilters).toHaveBeenLastCalledWith({ sourceKind: "image" });
  });

  it("New Session calls reset", () => {
    const chat = setChat({ turns: [SOURCED_TURN] });
    render(<RagWorkspace />);
    fireEvent.click(screen.getByRole("button", { name: "New Session" }));
    expect(chat.reset).toHaveBeenCalledTimes(1);
  });

  it("renders widgets-surface in the right pane and lets the user toggle to Sources", () => {
    setChat({ turns: [WIDGET_AND_SOURCE_TURN] });
    render(<RagWorkspace />);

    expect(screen.getByTestId(`surface-${WIDGETS_SURFACE_ID}`)).toBeInTheDocument();
    expect(drawerEl().hidden).toBe(true);

    const sourcesToggle = screen.getByRole("tab", { name: "Evidence drawer" });
    fireEvent.click(sourcesToggle);
    expect(sourcesToggle).toHaveAttribute("aria-expanded", "true");
    expect(drawerEl().hidden).toBe(false);
  });

  it("opens the evidence drawer for a sources-only turn and lets the user toggle it", () => {
    setChat({ turns: [SOURCED_TURN] });
    render(<RagWorkspace />);
    const toggle = screen.getByRole("tab", { name: "Evidence drawer" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(drawerEl().hidden).toBe(false);

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(drawerEl().hidden).toBe(true);
  });

  it("an inspect event switches the right pane to Sources and scrolls to the chunk", () => {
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
    expect(screen.getByRole("note")).toHaveTextContent("does not answer this question");
    expect(screen.queryByRole("region", { name: "Answer" })).toBeNull();
  });

  it("shows token and cost usage for a completed answer", () => {
    setChat({ turns: [SOURCED_TURN] });
    render(<RagWorkspace />);
    const usage = screen.getByLabelText("Token usage");
    expect(usage).toHaveTextContent("1,200 in");
    expect(usage).toHaveTextContent("180 out");
    expect(usage).toHaveTextContent("$0.0012");
  });

  it("updates split ratio when preset buttons are clicked and opens syllabus drawer", () => {
    setChat({ turns: [], filters: { module: "valuation", sourceKind: null } });
    render(<RagWorkspace initialModule="valuation" />);

    const sep = screen.getByRole("separator", { name: /Resize tutor and widget panes/i });
    fireEvent.click(screen.getByRole("button", { name: "60/40" }));
    expect(sep).toHaveAttribute("aria-valuenow", "60");

    fireEvent.click(screen.getByRole("button", { name: "Course syllabus" }));
    expect(screen.getByRole("complementary", { name: "Course syllabus" })).toBeInTheDocument();
  });

  it("starts nothing in a lesson while the journey is on its way: the overview waits, and so does the composer", () => {
    setChat({ turns: [], filters: { module: "valuation", sourceKind: null } });
    render(<RagWorkspace initialModule="valuation" />);

    const requested = fetchSpy.mock.calls.map(([input]) => String(input));
    expect(requested).toContain("/api/rag/api/course/journey");
    expect(requested.some((url) => url.endsWith("/turn"))).toBe(false);

    const overview = screen.getByRole("region", { name: "Lesson overview" });
    expect(within(overview).getByRole("button", { name: "Opening your lesson…" })).toBeDisabled();
    expect(within(screen.getByRole("navigation", { name: "Lesson steps" })).getByRole("button", { name: "Start Lesson" })).toBeDisabled();
    expect(screen.queryByTestId("lesson-locked")).toBeNull();
    // A question typed now is kept, not sent: the lesson's lock state is not known yet.
    fireEvent.change(screen.getByLabelText("Ask the course"), { target: { value: "What is value?" } });
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
    expect(screen.getByLabelText("Ask the course")).toHaveAccessibleDescription("Opening the lesson…");
    expect(screen.queryByTestId("composer-still-confused-btn")).toBeNull();
    expect(screen.queryByTestId("still-confused-btn")).toBeNull();
  });
});

describe("journeyLessonOf", () => {
  const journey = fixtures.journey_get.journey as CourseJourneySummary;

  it("finds what the server's journey says of a lesson, in whichever course lists it", () => {
    expect(journeyLessonOf(journey, "acc-01-financial-statements-overview")).toMatchObject({ unlocked: true, lock_reason: null });
    const locked = journeyLessonOf(journey, "stat-01-data-and-sampling");
    expect(locked?.unlocked).toBe(false);
    expect(locked?.lock_reason).toMatch(/Unlock All/);
  });

  it("knows nothing of a lesson the journey does not list, or before the journey arrives", () => {
    expect(journeyLessonOf(journey, "no-such-lesson")).toBeNull();
    expect(journeyLessonOf(null, "acc-01-financial-statements-overview")).toBeNull();
  });
});
