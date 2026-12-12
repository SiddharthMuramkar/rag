import { describe, expect, it } from "vitest";
import {
  ADAPTIVE_WIDGET_EVENT,
  ANSWER_DELTA_EVENT,
  parseSse,
  readAdaptiveWidget,
  readAnswerDelta,
  readAnswerDeltaFrame,
  SseTimeoutError,
  type SseEvent,
} from "@/lib/a2ui/sse";
import fixtures from "@/test/fixtures/course-api-responses.json";

const encoder = new TextEncoder();

/** A stream that yields each string as its own chunk, so frames can be split anywhere. */
function streamOf(chunks: string[]): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}

async function collect(stream: ReadableStream<Uint8Array>): Promise<SseEvent[]> {
  const events: SseEvent[] = [];
  for await (const event of parseSse(stream)) events.push(event);
  return events;
}

describe("parseSse", () => {
  it("parses a multi-frame stream with named and default events", async () => {
    const events = await collect(
      streamOf([
        'event: phase\ndata: {"phase":"retrieving"}\n\n',
        'event: answer\ndata: {"text":"hi"}\n\n',
        'data: {"x":1}\n\n',
      ]),
    );
    expect(events).toEqual([
      { event: "phase", data: { phase: "retrieving" } },
      { event: "answer", data: { text: "hi" } },
      { event: "message", data: { x: 1 } },
    ]);
  });

  it("reassembles frames split across chunks, including mid-field and mid-UTF-8", async () => {
    const full = 'event: answer\ndata: {"text":"café → ok"}\n\n';
    const bytes = encoder.encode(full);
    // Split inside the event name, the JSON and a multi-byte character.
    const cut = [5, 30, bytes.indexOf(0xe2) + 1];
    const parts: Uint8Array[] = [];
    let start = 0;
    for (const at of cut) {
      parts.push(bytes.slice(start, at));
      start = at;
    }
    parts.push(bytes.slice(start));
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const part of parts) controller.enqueue(part);
        controller.close();
      },
    });
    expect(await collect(stream)).toEqual([
      { event: "answer", data: { text: "café → ok" } },
    ]);
  });

  it("accepts CRLF line endings, including a CRLF split across chunks", async () => {
    const events = await collect(
      streamOf([
        'event: phase\r\ndata: {"phase":"generating"}\r',
        "\n\r\nevent: done\r\ndata: {}\r\n\r\n",
      ]),
    );
    expect(events).toEqual([
      { event: "phase", data: { phase: "generating" } },
      { event: "done", data: {} },
    ]);
  });

  it("joins multiple data lines with a newline before parsing", async () => {
    const events = await collect(
      streamOf(['event: answer\ndata: {"text":\ndata: "hi"}\n\n']),
    );
    expect(events).toEqual([{ event: "answer", data: { text: "hi" } }]);
  });

  it("ignores comment lines and comment-only frames", async () => {
    const events = await collect(
      streamOf([
        ": keep-alive\n\n",
        ": heartbeat\nevent: phase\ndata: {\"phase\":\"reranking\"}\n\n",
      ]),
    );
    expect(events).toEqual([{ event: "phase", data: { phase: "reranking" } }]);
  });

  it("yields parse_error with the raw text when data is not JSON", async () => {
    const events = await collect(
      streamOf(["event: answer\ndata: not json at all\n\n", 'data: {"ok":true}\n\n']),
    );
    expect(events).toEqual([
      { event: "parse_error", data: "not json at all" },
      { event: "message", data: { ok: true } },
    ]);
  });

  it("drops a final frame that never receives its blank line", async () => {
    const events = await collect(
      streamOf(['event: done\ndata: {}\n\nevent: error\ndata: {"kind":"x"}\n']),
    );
    expect(events).toEqual([{ event: "done", data: {} }]);
  });

  it("parses id: lines into SseEvent.id, ignores null-containing ids and : ping frames", async () => {
    const events = await collect(
      streamOf([
        ": ping\n\n",
        'id: turn-1:1\nevent: phase\ndata: {"phase":"generating"}\n\n',
        'id: bad\0id\nevent: answer_delta\ndata: {"delta":"hi"}\n\n',
        'id: turn-1:3\nevent: done\ndata: {}\n\n',
      ]),
    );
    expect(events).toEqual([
      { event: "phase", data: { phase: "generating" }, id: "turn-1:1" },
      { event: "answer_delta", data: { delta: "hi" } },
      { event: "done", data: {}, id: "turn-1:3" },
    ]);
  });

  it("fails with SseTimeoutError when a stalled socket exceeds readTimeoutMs", async () => {
    let cancelCalled = false;
    const stalled = new ReadableStream<Uint8Array>({
      start() {
        // Never enqueues or closes.
      },
      cancel() {
        cancelCalled = true;
      },
    });
    const iter = parseSse(stalled, { readTimeoutMs: 25 });
    await expect(iter.next()).rejects.toBeInstanceOf(SseTimeoutError);
    expect(cancelCalled).toBe(true);
  });

  it("resets the read watchdog when : ping comments arrive between events", async () => {
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        await new Promise((r) => setTimeout(r, 20));
        controller.enqueue(encoder.encode(": ping\n\n"));
        await new Promise((r) => setTimeout(r, 20));
        controller.enqueue(encoder.encode('id: evt-1\nevent: done\ndata: {}\n\n'));
        controller.close();
      },
    });
    const events: SseEvent[] = [];
    for await (const ev of parseSse(stream, { readTimeoutMs: 60 })) events.push(ev);
    expect(events).toEqual([{ event: "done", data: {}, id: "evt-1" }]);
  });
});

describe("lesson-turn frames", () => {
  function frame(event: string, data: unknown): string {
    return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  }

  it("reads the answer's text piece by piece from answer_delta frames", async () => {
    const pieces = ["### Step 1 of 4 · ", "Dividend ", "Discount Intuition"];
    const events = await collect(
      streamOf([
        frame("phase", { phase: "generating" }),
        ...pieces.map((delta) => frame(ANSWER_DELTA_EVENT, { delta })),
        frame("answer", { text: pieces.join("") }),
      ]),
    );
    expect(events.map((event) => event.event)).toEqual([
      "phase",
      "answer_delta",
      "answer_delta",
      "answer_delta",
      "answer",
    ]);
    const read = events.map(readAnswerDelta);
    expect(read).toEqual([null, ...pieces, null]);
    expect(read.join("")).toBe(pieces.join(""));
    // The frame the server was captured sending.
    expect(readAnswerDelta({ event: ANSWER_DELTA_EVENT, data: fixtures.answer_delta })).toBe(fixtures.answer_delta.delta);
  });

  it("reads the reset flag of a frame that takes back the text streamed so far", () => {
    const reset = { event: ANSWER_DELTA_EVENT, data: { delta: "", reset: true } };
    expect(readAnswerDeltaFrame(reset)).toEqual({ delta: "", reset: true });
    expect(readAnswerDelta(reset)).toBe("");
    // An ordinary frame has no flag, and the captured one reads as before.
    expect(readAnswerDeltaFrame({ event: ANSWER_DELTA_EVENT, data: { delta: "word " } })).toEqual({ delta: "word " });
    expect(readAnswerDeltaFrame({ event: ANSWER_DELTA_EVENT, data: fixtures.answer_delta })).toEqual(fixtures.answer_delta);
    expect(readAnswerDeltaFrame({ event: ANSWER_DELTA_EVENT, data: { delta: "x", reset: "yes" } })).toBeNull();
    expect(readAnswerDeltaFrame({ event: "answer", data: { delta: "x" } })).toBeNull();
  });

  it("keeps an empty piece and refuses a delta that is not text", () => {
    expect(readAnswerDelta({ event: ANSWER_DELTA_EVENT, data: { delta: "" } })).toBe("");
    expect(readAnswerDelta({ event: ANSWER_DELTA_EVENT, data: { delta: 7 } })).toBeNull();
    expect(readAnswerDelta({ event: ANSWER_DELTA_EVENT, data: {} })).toBeNull();
    expect(readAnswerDelta({ event: ANSWER_DELTA_EVENT, data: "text" })).toBeNull();
    expect(readAnswerDelta({ event: "parse_error", data: "{" })).toBeNull();
  });

  it("reads the adaptive_widget frame the server sends for a simpler widget", async () => {
    const [event] = await collect(streamOf([frame(ADAPTIVE_WIDGET_EVENT, fixtures.adaptive_widget)]));
    if (!event) throw new Error("the frame was not parsed");
    expect(readAdaptiveWidget(event)).toEqual(fixtures.adaptive_widget);
    expect(readAdaptiveWidget(event)).toMatchObject({
      triggered: true,
      previous_widget: "CashFlowTimelineChart",
      widget: "CompoundGrowthVisualizer",
      simplification_angle: "growth_curve",
    });
  });

  it("refuses an adaptive_widget frame of another shape, and every other frame", () => {
    const withoutReason: Record<string, unknown> = { ...fixtures.adaptive_widget };
    delete withoutReason.reason;
    expect(readAdaptiveWidget({ event: ADAPTIVE_WIDGET_EVENT, data: withoutReason })).toBeNull();
    expect(
      readAdaptiveWidget({ event: ADAPTIVE_WIDGET_EVENT, data: { ...fixtures.adaptive_widget, widget: "NoSuchWidget" } }),
    ).toBeNull();
    expect(
      readAdaptiveWidget({
        event: ADAPTIVE_WIDGET_EVENT,
        data: { ...fixtures.adaptive_widget, simplification_angle: "louder" },
      }),
    ).toBeNull();
    expect(readAdaptiveWidget({ event: "answer", data: fixtures.adaptive_widget })).toBeNull();
    expect(readAnswerDelta({ event: ADAPTIVE_WIDGET_EVENT, data: fixtures.adaptive_widget })).toBeNull();
  });
});
