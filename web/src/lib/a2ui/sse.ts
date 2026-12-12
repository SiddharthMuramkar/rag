/**
 * Minimal Server-Sent Events (SSE) parser for the ragbot chat stream.
 *
 * Follows the WHATWG event-stream rules that matter here:
 * - Lines end in CRLF, LF or a lone CR. A CR at the end of a chunk waits for
 *   the next chunk, since it may be the first half of CRLF.
 * - Frames can be split across chunks at any byte. UTF-8 is decoded in
 *   streaming mode, so multi-byte characters split across chunks survive.
 * - `data:` lines in one frame are joined with "\n".
 * - A frame with no `event:` line is named "message".
 * - Lines starting with ":" are comments and are ignored (keep-alives).
 * - A frame is dispatched only by a blank line. Data still pending when the
 *   stream ends is discarded, as the spec requires.
 *
 * Payload handling: the `data` text is parsed as JSON. When it is not valid
 * JSON, the parser yields `{ event: "parse_error", data: <raw text> }` in
 * place of the frame's own event name, so the caller can surface it.
 *
 * Cancellation: if the consumer stops early (break, return or throw), the
 * underlying stream is cancelled. Aborting the fetch also makes `read()`
 * reject, and that rejection propagates to the caller.
 *
 * The parser stays generic: it knows no event names. The two frames a lesson
 * turn adds to the chat stream (v2 SPEC 7.2) have their names and
 * schema-checked readers at the end of this file.
 */

import {
  AdaptiveWidgetEventSchema,
  AnswerDeltaEventSchema,
  type AdaptiveWidgetEvent,
  type AnswerDeltaEvent,
} from "@/lib/a2ui/schemas";

export type SseEvent = { event: string; data: unknown; id?: string };

export const DEFAULT_SSE_READ_TIMEOUT_MS = 45_000;

export type ParseSseOptions = {
  /** Maximum idle wait per chunk before failing a half-open socket (0 disables). Defaults to 45s. */
  readTimeoutMs?: number;
};

/** Thrown when an open SSE stream receives neither data nor `: ping` keep-alives within the watchdog window. */
export class SseTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`Stream read timed out after ${timeoutMs}ms.`);
    this.name = "SseTimeoutError";
  }
}

const DEFAULT_EVENT = "message";
const PARSE_ERROR_EVENT = "parse_error";

/** Fields of the frame being assembled. Reset after every dispatch. */
type PendingFrame = { eventName: string; dataLines: string[]; id?: string };

/**
 * Splits complete lines off the front of `buffer`.
 * Returns the complete lines and the unconsumed remainder. When `final` is
 * false, a trailing CR is held back; when `final` is true, it ends a line.
 */
function splitLines(
  buffer: string,
  final: boolean,
): { lines: string[]; rest: string } {
  const lines: string[] = [];
  let start = 0;
  let index = 0;
  while (index < buffer.length) {
    const char = buffer[index];
    if (char === "\n") {
      lines.push(buffer.slice(start, index));
      index += 1;
      start = index;
      continue;
    }
    if (char === "\r") {
      if (index + 1 < buffer.length) {
        lines.push(buffer.slice(start, index));
        index += buffer[index + 1] === "\n" ? 2 : 1;
        start = index;
        continue;
      }
      if (final) {
        lines.push(buffer.slice(start, index));
        start = buffer.length;
      }
      break;
    }
    index += 1;
  }
  return { lines, rest: buffer.slice(start) };
}

/** Applies one line to the pending frame. Returns a dispatched event on a blank line. */
function consumeLine(line: string, frame: PendingFrame): SseEvent | null {
  if (line === "") {
    if (frame.dataLines.length === 0) {
      frame.eventName = "";
      frame.id = undefined;
      return null;
    }
    const event = frame.eventName || DEFAULT_EVENT;
    const raw = frame.dataLines.join("\n");
    const id = frame.id;
    frame.eventName = "";
    frame.dataLines = [];
    frame.id = undefined;
    return decodeFrame(event, raw, id);
  }
  if (line.startsWith(":")) return null;

  const colon = line.indexOf(":");
  const field = colon === -1 ? line : line.slice(0, colon);
  let value = colon === -1 ? "" : line.slice(colon + 1);
  if (value.startsWith(" ")) value = value.slice(1);

  if (field === "event") {
    frame.eventName = value;
  } else if (field === "data") {
    frame.dataLines.push(value);
  } else if (field === "id" && !value.includes("\0")) {
    frame.id = value;
  }
  return null;
}

function decodeFrame(event: string, raw: string, id?: string): SseEvent {
  const idPart = id !== undefined ? { id } : {};
  try {
    return { event, data: JSON.parse(raw) as unknown, ...idPart };
  } catch {
    return { event: PARSE_ERROR_EVENT, data: raw, ...idPart };
  }
}

async function readChunkWithWatchdog(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  timeoutMs: number,
): Promise<ReadableStreamReadResult<Uint8Array>> {
  if (timeoutMs <= 0) return reader.read();
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new SseTimeoutError(timeoutMs)), timeoutMs);
  });
  try {
    return await Promise.race([reader.read(), timeoutPromise]);
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

export async function* parseSse(
  stream: ReadableStream<Uint8Array>,
  options: ParseSseOptions = {},
): AsyncGenerator<SseEvent> {
  const readTimeoutMs = options.readTimeoutMs ?? DEFAULT_SSE_READ_TIMEOUT_MS;
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  const frame: PendingFrame = { eventName: "", dataLines: [] };
  let buffer = "";
  let ended = false;

  try {
    for (;;) {
      const chunk = await readChunkWithWatchdog(reader, readTimeoutMs);
      if (chunk.done) {
        ended = true;
        break;
      }
      buffer += decoder.decode(chunk.value, { stream: true });
      const split = splitLines(buffer, false);
      buffer = split.rest;
      for (const line of split.lines) {
        const event = consumeLine(line, frame);
        if (event) yield event;
      }
    }

    // Flush the decoder, then let a CR at the very end close its line. An
    // unterminated last line is dropped, as are frames without a blank line.
    buffer += decoder.decode();
    const tail = splitLines(buffer, true);
    for (const line of tail.lines) {
      const event = consumeLine(line, frame);
      if (event) yield event;
    }
  } finally {
    if (!ended) {
      await reader.cancel().catch(() => undefined);
    }
  }
}

// ---------------------------------------------------------------------------
// Lesson-turn frames (v2 SPEC 7.2)
// ---------------------------------------------------------------------------

/** One or more per turn, before `answer`: the next piece of the answer's text. */
export const ANSWER_DELTA_EVENT = "answer_delta";
/** Before the widgets surface of a turn that swaps the step's widget for a simpler one. */
export const ADAPTIVE_WIDGET_EVENT = "adaptive_widget";

/**
 * The text an `answer_delta` frame adds, or null when `event` is another frame
 * or its data is not `{ delta: string }`. The pieces of one turn, joined in
 * order, are the text of its `answer` frame, so a caller may skip a null: the
 * whole text still arrives.
 */
export function readAnswerDelta(event: SseEvent): string | null {
  return readAnswerDeltaFrame(event)?.delta ?? null;
}

/**
 * An `answer_delta` frame's data (`delta`, and `reset` when the frame voids the text streamed so far), or null
 * when `event` is another frame or its data does not match the schema. A caller that joins the pieces must
 * start again from `delta` on a frame with `reset: true`.
 */
export function readAnswerDeltaFrame(event: SseEvent): AnswerDeltaEvent | null {
  if (event.event !== ANSWER_DELTA_EVENT) return null;
  const parsed = AnswerDeltaEventSchema.safeParse(event.data);
  return parsed.success ? parsed.data : null;
}

/**
 * The `adaptive_widget` frame's data, or null when `event` is another frame or
 * its data does not match the schema. The frame only describes the swap (which
 * widget, why); the widgets surface that follows it carries the widget itself.
 */
export function readAdaptiveWidget(event: SseEvent): AdaptiveWidgetEvent | null {
  if (event.event !== ADAPTIVE_WIDGET_EVENT) return null;
  const parsed = AdaptiveWidgetEventSchema.safeParse(event.data);
  return parsed.success ? parsed.data : null;
}
