import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRagChat } from "@/lib/a2ui/useRagChat";
import type { RagChat } from "@/lib/a2ui/useRagChat";
import { RagWorkspace } from "./RagWorkspace";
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
        surfaceId === "sources-surface"
          ? React.createElement("span", { title: "Chunk id" }, "chunk-42")
          : null,
      ),
  };
});

const mockedUseRagChat = vi.mocked(useRagChat);
const SOURCED_TURN = makeTurn({ id: "turn-src", sources: SOURCES });

function setChat(overrides: Partial<RagChat> = {}): RagChat {
  const chat = makeChat(overrides);
  mockedUseRagChat.mockReturnValue(chat);
  return chat;
}

/** The drawer element. Checked by id and its hidden property, since it is hidden when closed. */
function drawerEl(): HTMLElement {
  const element = document.getElementById("evidence-drawer");
  if (!element) throw new Error("evidence drawer is not rendered");
  return element;
}

describe("RagWorkspace", () => {
  let scrollSpy: ReturnType<typeof vi.fn>;
  const originalScrollIntoView = Element.prototype.scrollIntoView;

  beforeEach(() => {
    scrollSpy = vi.fn();
    Element.prototype.scrollIntoView = scrollSpy as unknown as typeof originalScrollIntoView;
  });

  afterEach(() => {
    Element.prototype.scrollIntoView = originalScrollIntoView;
    document.documentElement.classList.remove("dark");
    vi.clearAllMocks();
  });

  it("starter gallery sends the clicked prompt", () => {
    const chat = setChat({ turns: [] });
    render(<RagWorkspace />);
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

  it("opens the evidence drawer for a turn with sources and lets the user toggle it", () => {
    setChat({ turns: [SOURCED_TURN] });
    render(<RagWorkspace />);
    const toggle = screen.getByRole("button", { name: "Evidence drawer" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(drawerEl().hidden).toBe(false);

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(drawerEl().hidden).toBe(true);
  });

  it("an inspect event opens a closed drawer and scrolls to the chunk", () => {
    setChat({ turns: [SOURCED_TURN] });
    const { rerender } = render(<RagWorkspace />);
    fireEvent.click(screen.getByRole("button", { name: "Evidence drawer" }));
    expect(drawerEl().hidden).toBe(true);

    setChat({
      turns: [SOURCED_TURN],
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
});
