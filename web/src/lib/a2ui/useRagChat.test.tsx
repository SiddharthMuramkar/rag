import { act, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RagSurface } from "@/lib/a2ui/catalog";
import { useRagChat, type RagChat } from "@/lib/a2ui/useRagChat";
import { CUSTOM_CATALOG_ID } from "@/lib/a2ui/schemas";

const WIDGETS_SURFACE_ID = "widgets-surface";

const FACETS = {
  modules: [
    {
      slug: "accounting",
      label: "Accounting 101",
      slide_chunks: 1,
      transcript_chunks: 0,
      image_chunks: 0,
      total_chunks: 1,
      raw_modules: ["accounting"],
    },
  ],
  source_kinds: ["slide", "transcript", "image"],
};

const ANSWER = {
  text: "Assets equal liabilities plus equity.",
  refusal: false,
  model: "test-model",
  prompt_version: "v1",
  used_indices: [0],
  usage: {
    input_tokens: 10,
    cached_input_tokens: 0,
    output_tokens: 5,
    reasoning_tokens: 0,
    cost_usd: null,
  },
};

const CHUNK = {
  id: "slide-7",
  source: "src-1",
  source_kind: "slide",
  module: "accounting",
  module_label: "Accounting 101",
  doc_type: "slide",
  title: "Session 3",
  heading: "Balance sheet",
  session: "session3",
  file: "session3.pdf",
  source_url: "https://example.com/session3.pdf",
  page_start: 12,
  page_end: 12,
  page: 12,
  video_id: "",
  channel: "",
  duration: "",
  chunk_no: null,
  chunk_count: null,
  courses: [],
  image_path: "",
  asset_url: null,
  text: "Assets equal liabilities plus equity.",
  used_by_answer: true,
  rank: 1,
};

const SOURCES = { used_indices: [0], chunks: [CHUNK], images: [] };

/** A basic Card, Text and Button on the widgets surface. The Button emits apply_module_filter. */
const WIDGET_MESSAGES = [
  {
    version: "1.0",
    createSurface: { surfaceId: WIDGETS_SURFACE_ID, catalogId: CUSTOM_CATALOG_ID },
  },
  {
    version: "1.0",
    updateComponents: {
      surfaceId: WIDGETS_SURFACE_ID,
      components: [
        { id: "root", component: "Card", child: "col" },
        { id: "col", component: "Column", children: ["t", "go"] },
        { id: "t", component: "Text", text: "Widgets text" },
        {
          id: "go",
          component: "Button",
          child: "go_label",
          variant: "primary",
          action: {
            event: {
              name: "apply_module_filter",
              context: { module: "accounting", question: "What is WACC?" },
            },
          },
        },
        { id: "go_label", component: "Text", text: "Accounting 101" },
      ],
    },
  },
];

function sse(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

function turnFrames(): string[] {
  return [
    sse("phase", { phase: "retrieving" }),
    sse("phase", { phase: "reranking" }),
    sse("phase", { phase: "generating" }),
    sse("answer", ANSWER),
    sse("sources", SOURCES),
    sse("a2ui", { surfaceId: WIDGETS_SURFACE_ID, messages: WIDGET_MESSAGES }),
    sse("phase", { phase: "composing_ui" }),
    sse("done", {}),
  ];
}

function sseResponse(frames: string[]): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const frame of frames) controller.enqueue(encoder.encode(frame));
      controller.close();
    },
  });
  return new Response(body, {
    status: 200,
    headers: { "content-type": "text/event-stream" },
  });
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

type FetchCall = { url: string; body: unknown };

/** Serves facets, the chat stream (one stream per call, in order) and the action endpoint. */
function installFetch(options: {
  streams: string[][];
  actionResponse?: unknown;
  facetsStatus?: number;
}): FetchCall[] {
  const calls: FetchCall[] = [];
  let streamIndex = 0;
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({ url, body });
    if (url.endsWith("/corpus/facets")) {
      return options.facetsStatus && options.facetsStatus !== 200
        ? jsonResponse({ message: "down" }, options.facetsStatus)
        : jsonResponse(FACETS);
    }
    if (url.endsWith("/a2ui/action")) {
      return jsonResponse(options.actionResponse ?? { messages: [], follow_up_question: null, filter: null });
    }
    if (url.endsWith("/chat/stream")) {
      const frames = options.streams[streamIndex];
      streamIndex += 1;
      return sseResponse(frames ?? []);
    }
    throw new Error(`Unexpected fetch: ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  return calls;
}

/** Mounts the hook. Each turn's widgets surface renders through RagSurface. */
function mountChat(): { current: RagChat | null } {
  const handle: { current: RagChat | null } = { current: null };
  function Harness() {
    const chat = useRagChat();
    handle.current = chat;
    return (
      <div>
        {chat.turns.map((turn) => (
          <div key={turn.id} data-testid="turn">
            {turn.surfaceIds.includes(WIDGETS_SURFACE_ID) ? (
              <RagSurface
                processor={turn.processor}
                surfaceId={WIDGETS_SURFACE_ID}
              />
            ) : null}
          </div>
        ))}
      </div>
    );
  }
  render(<Harness />);
  return handle;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useRagChat", () => {
  it("streams a turn through phase, answer, sources, a2ui and done", async () => {
    const calls = installFetch({ streams: [turnFrames()] });
    const handle = mountChat();

    await waitFor(() => expect(handle.current?.facets).not.toBeNull());
    expect(handle.current?.facetsError).toBeNull();

    act(() => handle.current?.send("What is WACC?"));
    expect(handle.current?.turns[0]?.status).toBe("streaming");
    expect(handle.current?.busy).toBe(true);

    await waitFor(() => expect(handle.current?.turns[0]?.status).toBe("done"));
    const turn = handle.current?.turns[0];
    expect(turn?.question).toBe("What is WACC?");
    expect(turn?.phase).toBe("composing_ui");
    expect(turn?.answer?.text).toBe(ANSWER.text);
    expect(turn?.sources?.used_indices).toEqual([0]);
    expect(turn?.sources?.chunks[0]?.id).toBe("slide-7");
    expect(turn?.error).toBeNull();
    expect(turn?.surfaceIds).toEqual([WIDGETS_SURFACE_ID]);
    expect(turn?.processor.getSurfaces().has(WIDGETS_SURFACE_ID)).toBe(true);
    expect(handle.current?.busy).toBe(false);

    const chatCall = calls.find((call) => call.url.endsWith("/chat/stream"));
    expect(chatCall?.url).toBe("/api/rag/api/chat/stream");
    expect(chatCall?.body).toEqual({ question: "What is WACC?", history: [] });
  });

  it("applies an apply_module_filter action, then sends the follow-up as a second turn", async () => {
    const calls = installFetch({
      streams: [
        turnFrames(),
        [
          sse("phase", { phase: "retrieving" }),
          sse("answer", { ...ANSWER, text: "Second answer." }),
          sse("done", {}),
        ],
      ],
      actionResponse: {
        messages: [],
        follow_up_question: "q2",
        filter: { module: "accounting" },
      },
    });
    const handle = mountChat();

    act(() => handle.current?.send("What is WACC?"));
    await waitFor(() => expect(handle.current?.turns[0]?.status).toBe("done"));

    // The basic Button handles clicks on its <button> element.
    const button = await waitFor(() => {
      const found = document.querySelector("button");
      if (!found) throw new Error("Button not rendered yet");
      return found;
    }, { timeout: 5000 });
    fireEvent.click(button);

    await waitFor(() => expect(handle.current?.turns).toHaveLength(2));
    await waitFor(() => expect(handle.current?.turns[1]?.status).toBe("done"));

    expect(handle.current?.filters.module).toBe("accounting");
    expect(handle.current?.turns[1]?.question).toBe("q2");

    const actionCall = calls.find((call) => call.url.endsWith("/a2ui/action"));
    expect(actionCall?.body).toMatchObject({
      version: "1.0",
      action: {
        name: "apply_module_filter",
        surfaceId: WIDGETS_SURFACE_ID,
        sourceComponentId: "go",
        context: { module: "accounting", question: "What is WACC?" },
      },
    });

    const streamCalls = calls.filter((call) => call.url.endsWith("/chat/stream"));
    expect(streamCalls).toHaveLength(2);
    expect(streamCalls[1]?.body).toEqual({
      question: "q2",
      session_filters: { module: "accounting" },
      history: [{ question: "What is WACC?", answer: ANSWER.text }],
    });
  });

  it("reports facets failure without breaking the chat", async () => {
    installFetch({ streams: [], facetsStatus: 500 });
    const handle = mountChat();

    await waitFor(() => expect(handle.current?.facetsError).not.toBeNull());
    expect(handle.current?.facets).toBeNull();
    expect(handle.current?.turns).toEqual([]);
  });

  it("replaces failed turns in-place on retry without appending duplicates", async () => {
    let attempt = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/corpus/facets")) return jsonResponse(FACETS);
        if (url.endsWith("/chat/stream")) {
          attempt += 1;
          if (attempt === 1) return jsonResponse({ message: "Service busy" }, 503);
          return sseResponse(turnFrames());
        }
        throw new Error(`Unexpected fetch: ${url}`);
      }),
    );

    const handle = mountChat();
    act(() => handle.current?.send("Explain beta"));
    await waitFor(() => expect(handle.current?.turns[0]?.status).toBe("error"));
    expect(handle.current?.turns).toHaveLength(1);

    const failedId = handle.current?.turns[0]?.id ?? "";
    act(() => handle.current?.retry(failedId));
    await waitFor(() => expect(handle.current?.turns[0]?.status).toBe("done"));
    expect(handle.current?.turns).toHaveLength(1);
    expect(handle.current?.turns[0]?.answer?.text).toBe(ANSWER.text);
  });

  it("surfaces handleAction failures in actionError and supports stop()", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/corpus/facets")) return jsonResponse(FACETS);
        if (url.endsWith("/chat/stream")) return sseResponse(turnFrames());
        if (url.endsWith("/a2ui/action")) throw new TypeError("offline");
        throw new Error(`Unexpected fetch: ${url}`);
      }),
    );

    const handle = mountChat();
    act(() => handle.current?.send("What is WACC?"));
    await waitFor(() => expect(handle.current?.turns[0]?.status).toBe("done"));

    const button = await waitFor(() => {
      const found = document.querySelector("button");
      if (!found) throw new Error("Button not rendered");
      return found;
    });
    fireEvent.click(button);

    await waitFor(() => expect(handle.current?.actionError).not.toBeNull());
    expect(handle.current?.actionError?.kind).toBe("provider_unavailable");
    expect(handle.current?.actionError?.message).toBe("Connection interrupted. Reconnecting…");

    act(() => handle.current?.reset());
    expect(handle.current?.actionError).toBeNull();
  });

  it("marks background-interrupted streams as resuming and recovers on visibilitychange", async () => {
    let streamCount = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/corpus/facets")) return jsonResponse(FACETS);
        if (url.endsWith("/chat/stream")) {
          streamCount += 1;
          if (streamCount === 1) {
            throw new TypeError("network dropped in background");
          }
          return sseResponse(turnFrames());
        }
        throw new Error(`Unexpected fetch: ${url}`);
      }),
    );

    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    const handle = mountChat();
    act(() => handle.current?.send("What is CAPM?"));
    await waitFor(() => expect(handle.current?.turns[0]?.status).toBe("resuming"));

    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await waitFor(() => expect(handle.current?.turns[0]?.status).toBe("done"));
    expect(handle.current?.turns).toHaveLength(1);
  });

  it("handles stop(), empty questions, initialModule changes, sourceKind filters, and native bridge hooks", async () => {
    const postMessage = vi.fn().mockResolvedValue({ ok: true, data: {} });
    (window as unknown as { webkit?: unknown }).webkit = {
      messageHandlers: { diversifiedBridge: { postMessage } },
    };

    try {
      const gate: { release: (() => void) | null } = { release: null };
      const encoder = new TextEncoder();
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: RequestInfo | URL) => {
          const url = String(input);
          if (url.endsWith("/corpus/facets")) return jsonResponse(FACETS);
          if (url.endsWith("/chat/stream")) {
            const body = new ReadableStream<Uint8Array>({
              start(controller) {
                controller.enqueue(encoder.encode(sse("phase", { phase: "retrieving" })));
                gate.release = () => {
                  controller.enqueue(encoder.encode(sse("answer", ANSWER)));
                  controller.close();
                };
              },
            });
            return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
          }
          throw new Error(`Unexpected fetch: ${url}`);
        }),
      );

      const handle: { current: RagChat | null } = { current: null };
      function Harness({ initialModule }: { initialModule: string | null }) {
        const chat = useRagChat({ initialModule });
        handle.current = chat;
        return null;
      }

      const { rerender, unmount } = render(<Harness initialModule="accounting" />);
      expect(handle.current?.filters.module).toBe("accounting");

      rerender(<Harness initialModule="valuation" />);
      expect(handle.current?.filters.module).toBe("valuation");

      act(() => handle.current?.setFilters({ sourceKind: "slide" }));
      expect(handle.current?.filters.sourceKind).toBe("slide");

      // Empty question is ignored; idle stop() is a no-op
      act(() => handle.current?.send("   "));
      act(() => handle.current?.stop?.());
      expect(handle.current?.turns).toHaveLength(0);

      // Start a streaming turn, then stop() before answer arrives -> removes incomplete turn
      act(() => handle.current?.send("Explain beta"));
      await waitFor(() => expect(handle.current?.busy).toBe(true));
      await waitFor(() =>
        expect(postMessage).toHaveBeenCalledWith(
          expect.objectContaining({ method: "viewport.setTurnActive" }),
        ),
      );

      act(() => handle.current?.stop?.());
      expect(handle.current?.busy).toBe(false);
      expect(handle.current?.turns).toHaveLength(0);
      gate.release?.();

      unmount();
    } finally {
      delete (window as unknown as { webkit?: unknown }).webkit;
    }
  });

  it("handles HTTP 422/500, malformed SSE frames, early EOF, inspect_chunk, applyMessages, and native lifecycle recovery", async () => {
    let streamIndex = 0;
    const streams: Array<() => Response> = [
      // 0: 422 ask_error
      () => jsonResponse({ message: "Bad query" }, 422),
      // 1: 500 non-JSON internal error
      () => new Response("boom", { status: 500 }),
      // 2: malformed SSE frames + parse_error + error event + unknown event
      () =>
        sseResponse([
          sse("phase", { bad: true }),
          sse("answer", { bad: true }),
          sse("sources", { bad: true }),
          sse("a2ui", { bad: true }),
          sse("error", { bad: true }),
          sse("error", { kind: "ask_error", message: "Server refused", retryable: false }),
          "event: custom_noop\ndata: {}\n\n",
          "event: phase\ndata: {broken-json\n\n",
          sse("done", {}),
        ]),
      // 3: visible early EOF without done
      () => sseResponse([sse("phase", { phase: "retrieving" })]),
      // 4: hidden early EOF -> resuming -> native:lifecycleChanged recovers -> 5: done
      () => {
        Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
        return sseResponse([sse("phase", { phase: "retrieving" })]);
      },
      // 5: full turn with widget surface for inspect_chunk & action message update
      () => sseResponse(turnFrames()),
    ];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/corpus/facets")) return jsonResponse({ bad: "facets" });
        if (url.endsWith("/chat/stream")) {
          const factory = streams[streamIndex];
          streamIndex += 1;
          return factory ? factory() : sseResponse(turnFrames());
        }
        if (url.endsWith("/a2ui/action")) {
          return jsonResponse({
            messages: WIDGET_MESSAGES,
            follow_up_question: null,
            filter: { source_kind: "transcript" },
          });
        }
        throw new Error(`Unexpected fetch: ${url}`);
      }),
    );

    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    const handle = mountChat();
    await waitFor(() => expect(handle.current?.facetsError).toBe("Facets response was malformed."));

    // 422
    act(() => handle.current?.send("q1"));
    await waitFor(() => expect(handle.current?.turns[0]?.error?.kind).toBe("ask_error"));

    // 500
    act(() => handle.current?.send("q2"));
    await waitFor(() => expect(handle.current?.turns[1]?.error?.kind).toBe("internal"));

    // Malformed events
    act(() => handle.current?.send("q3"));
    await waitFor(() => expect(handle.current?.turns[2]?.status).toBe("error"));

    // Early EOF while visible
    act(() => handle.current?.send("q4"));
    await waitFor(() =>
      expect(handle.current?.turns[3]?.error?.message).toBe("The answer stream ended before it finished."),
    );

    // Hidden early EOF -> resuming -> recover via native:lifecycleChanged
    act(() => handle.current?.send("q5"));
    await waitFor(() => expect(handle.current?.turns[4]?.status).toBe("resuming"));
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    act(() => {
      (
        window as unknown as {
          __diversifiedNativeEmit?: (payload: { event: string; detail: unknown }) => void;
        }
      ).__diversifiedNativeEmit?.({
        event: "native:lifecycleChanged",
        detail: { state: "active" },
      });
    });
    await waitFor(() => expect(handle.current?.turns[4]?.status).toBe("done"));

    // Click widget button to exercise applyMessages + filter.source_kind
    const button = await waitFor(() => {
      const found = document.querySelector("button");
      if (!found) throw new Error("Button not rendered");
      return found;
    });
    fireEvent.click(button);
    await waitFor(() => expect(handle.current?.filters.sourceKind).toBe("transcript"));

    // Dispatch inspect_chunk through the surface processor's onAction callback
    const turn = handle.current?.turns[4];
    expect(turn).toBeDefined();
    await act(async () => {
      const surface = turn?.processor.getSurfaces().get(WIDGETS_SURFACE_ID);
      if (surface) {
        await surface.dispatchAction(
          { event: { name: "inspect_chunk", context: { chunkId: "slide-7" } } },
          "go",
        );
      }
    });
    await waitFor(() => expect(handle.current?.inspect?.chunkId).toBe("slide-7"));
  });
});
