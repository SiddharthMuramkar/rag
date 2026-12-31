// Typed browser client for the BFF proxy (/api/bff/<backend path>).
//
// Every failure becomes a BffError whose .message is plain learner-safe copy
// from src/copy/strings.ts. The raw backend body stays on .detail for logic
// (e.g. missing_prerequisites) and must never be shown to learners.
// An aborted request rejects with the original AbortError, untouched.
//
// Every call except DELETE can safely be made twice, so one that gets lost is quietly made again before anyone hears about it.

import { ERRORS } from "@/copy/strings";
import { patience, type Patience } from "./patience";
import { signedIn, signedOut } from "./signIn";

export const BFF_PREFIX = "/api/bff";

export type BffErrorCode =
  | "auth_required"
  | "lesson_locked"
  | "not_found"
  | "unreachable"
  | "server"
  | "bad_request";

const MESSAGES: Readonly<Record<BffErrorCode, string>> = {
  auth_required: ERRORS.signInRequired,
  lesson_locked: ERRORS.lessonLocked,
  not_found: ERRORS.notFound,
  unreachable: ERRORS.unreachable,
  server: ERRORS.generic,
  bad_request: ERRORS.generic,
};

export class BffError extends Error {
  /** HTTP status, or 0 when the request never got a response. */
  readonly status: number;
  readonly code: BffErrorCode;
  /** Backend `detail` (or the whole body / thrown error). Never learner-facing. */
  readonly detail: unknown;

  constructor(code: BffErrorCode, status: number, detail: unknown) {
    super(MESSAGES[code]);
    this.name = "BffError";
    this.code = code;
    this.status = status;
    this.detail = detail;
  }
}

/** Fetch options; method and body are set by the helper. */
export type BffInit = Omit<RequestInit, "method" | "body">;

export function isBffError(error: unknown): error is BffError {
  return error instanceof BffError;
}

/** The backend wants a sign-in. That is said in one place for every page (lib/signIn.ts). */
export const isSignedOut = (error: unknown): boolean => isBffError(error) && error.code === "auth_required";

/** Learner-safe copy for any thrown value. */
export function bffErrorMessage(error: unknown): string {
  return isBffError(error) ? error.message : ERRORS.generic;
}

/** "/api/curriculum" -> "/api/bff/api/curriculum". The path must be the backend path. */
export function bffUrl(path: string): string {
  if (!path.startsWith("/") || path.startsWith("//")) {
    throw new TypeError(`BFF path must start with a single "/": ${path}`);
  }
  if (path === BFF_PREFIX || path.startsWith(`${BFF_PREFIX}/`)) {
    throw new TypeError(`Pass the backend path, not the BFF URL: ${path}`);
  }
  return `${BFF_PREFIX}${path}`;
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name: unknown }).name === "AbortError"
  );
}

type ParsedBody = { json: true; value: unknown } | { json: false; value: string };

function parseBody(text: string): ParsedBody {
  if (!text) return { json: true, value: null };
  try {
    return { json: true, value: JSON.parse(text) as unknown };
  } catch {
    return { json: false, value: text };
  }
}

function hasKey<K extends string>(value: unknown, key: K): value is Record<K, unknown> {
  return typeof value === "object" && value !== null && key in value;
}

function isSessionLocked(detail: unknown): boolean {
  return hasKey(detail, "error") && detail.error === "session_locked";
}

/** BFF-originated errors are `{message}` with no backend `detail`. */
function isBffUnreachableBody(body: unknown): boolean {
  return hasKey(body, "message") && !hasKey(body, "detail");
}

export function classifyStatus(status: number, body: unknown): BffErrorCode {
  const detail = hasKey(body, "detail") ? body.detail : body;
  if (status === 401) return "auth_required";
  if (status === 403 && isSessionLocked(detail)) return "lesson_locked";
  if (status === 404) return "not_found";
  if (status === 502 && isBffUnreachableBody(body)) return "unreachable";
  if (status === 504) return "unreachable";
  if (status >= 500) return "server";
  return "bad_request";
}

/** How long a request may take before it counts as lost. */
export const PATIENCE_MS = 15_000;
/** How long a reply that has begun may pause: the most careful tutor thinks for up to 90 seconds (classroom/stream.py). */
export const LONGEST_PAUSE_MS = 95_000;

const LOST = "nothing came back in time";
const isLost = (error: unknown): boolean => isBffError(error) && error.detail === LOST;

/** Runs one try, and gives up on it when nothing comes back. */
async function inTime<T>(page: AbortSignal | null | undefined, run: (wait: Patience) => Promise<T>): Promise<T> {
  const wait = patience(PATIENCE_MS, page);
  try {
    return await run(wait);
  } catch (error) {
    if (isBffError(error)) throw error;
    if (wait.isOver()) throw new BffError("unreachable", 0, LOST);
    if (isAbortError(error)) throw error;
    throw new BffError("unreachable", 0, error);
  } finally {
    wait.stop();
  }
}

/** Sends a request. An answer that says no becomes a BffError. */
async function send(method: string, url: string, body: unknown, accept: string, init: BffInit): Promise<Response> {
  const headers = new Headers(init.headers);
  if (!headers.has("accept")) headers.set("accept", accept);
  const hasBody = body !== undefined;
  if (hasBody && !headers.has("content-type")) headers.set("content-type", "application/json");
  const response = await fetch(url, {
    cache: "no-store",
    credentials: "same-origin",
    ...init,
    method,
    headers,
    body: hasBody ? JSON.stringify(body) : undefined,
  });
  if (response.ok) {
    signedIn();
    return response;
  }
  const said = parseBody(await response.text()).value;
  const code = classifyStatus(response.status, said);
  if (code === "auth_required") signedOut();
  throw new BffError(code, response.status, hasKey(said, "detail") ? said.detail : said);
}

async function readJson<T>(response: Response): Promise<T> {
  const parsed = parseBody(await response.text());
  if (!parsed.json) throw new BffError("server", response.status, parsed.value);
  if (response.status === 204 || parsed.value === null) return undefined as T;
  return parsed.value as T;
}

type BffMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

function toInit(initOrSignal?: BffInit | AbortSignal): BffInit {
  if (!initOrSignal) return {};
  return initOrSignal instanceof AbortSignal ? { signal: initOrSignal } : initOrSignal;
}

async function bffRequest<T>(
  method: BffMethod,
  path: string,
  body: unknown,
  init: BffInit = {},
  retryOnLost = true,
): Promise<T> {
  const url = bffUrl(path);
  const once = () =>
    inTime(init.signal, async ({ signal }) =>
      readJson<T>(await send(method, url, body, "application/json", { ...init, signal })),
    );
  try {
    return await once();
  } catch (error) {
    if (!retryOnLost || !isLost(error)) throw error;
    return once();
  }
}

export function bffGet<T>(path: string, init?: BffInit): Promise<T> {
  return bffRequest<T>("GET", path, undefined, init);
}

/** POST; `body` is JSON-encoded when given, and no body is sent when omitted. */
export function bffPost<T>(path: string, body?: unknown, init?: BffInit): Promise<T> {
  return bffRequest<T>("POST", path, body, init);
}

export function bffPut<T>(path: string, body?: unknown, init?: BffInit): Promise<T> {
  return bffRequest<T>("PUT", path, body, init);
}

export function bffPatch<T>(path: string, body?: unknown, initOrSignal?: BffInit | AbortSignal): Promise<T> {
  return bffRequest<T>("PATCH", path, body, toInit(initOrSignal));
}

/** DELETE; never retries a lost request so a timeout after server commit cannot cause a false 404. */
export function bffDelete<T>(path: string, initOrSignal?: BffInit | AbortSignal): Promise<T> {
  return bffRequest<T>("DELETE", path, undefined, toInit(initOrSignal), false);
}

export interface BffStreamOptions {
  signal?: AbortSignal;
  headers?: HeadersInit;
  onEvent: (event: string, data: unknown) => void;
}

function dispatchSseBlock(block: string, onEvent: (event: string, data: unknown) => void): void {
  const trimmed = block.trim();
  if (!trimmed) return;
  let eventName = "message";
  const dataLines: string[] = [];
  for (const rawLine of trimmed.split(/\r?\n/)) {
    if (rawLine.startsWith("event:")) {
      eventName = rawLine.slice(6).trim() || "message";
    } else if (rawLine.startsWith("data:")) {
      dataLines.push(rawLine.slice(5).trim());
    }
  }
  if (dataLines.length === 0) return;
  const parsed = parseBody(dataLines.join("\n"));
  onEvent(eventName, parsed.value);
}

/** POST to a streaming SSE endpoint through the BFF, invoking onEvent per SSE frame. */
export async function bffPostStream(path: string, body: unknown, { signal: page, headers, onEvent }: BffStreamOptions): Promise<void> {
  const url = bffUrl(path);
  return inTime(page, async ({ signal, extend }) => {
    const response = await send("POST", url, body, "text/event-stream, application/json", { headers, signal });
    if (!response.headers.get("content-type")?.startsWith("text/event-stream") || !response.body) {
      onEvent("final", await readJson(response));
      return;
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    for (;;) {
      const { done, value } = await reader.read();
      extend(LONGEST_PAUSE_MS);
      buffer += decoder.decode(value, { stream: !done });
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = done ? "" : (blocks.pop() ?? "");
      for (const block of blocks) dispatchSseBlock(block, onEvent);
      if (done) return;
    }
  });
}
