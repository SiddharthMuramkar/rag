import { describe, expect, it } from "vitest";
import { parseSse, type SseEvent } from "@/lib/a2ui/sse";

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
});
