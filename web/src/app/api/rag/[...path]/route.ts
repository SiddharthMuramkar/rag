// Browser-facing proxy for the ragbot FastAPI backend.
//
// /api/rag/<path>?<query> -> ${RAGBOT_API_URL || http://127.0.0.1:8000}/<path>?<query>
//
// - Only content-type, accept, last-event-id, x-turn-id, x-turn-resumable, and
//   x-client-platform are forwarded. Cookie and Authorization never leave the BFF.
// - The learner identity is the BFF's own, never the browser's (v2 SPEC 6.1):
//   x-learner-id is the WorkOS user id (from wos-session cookie OR verified Bearer JWT),
//   signed in x-learner-sig (hex HMAC-SHA256) when RAGBOT_BFF_HMAC_SECRET is set;
//   offline it is "offline-learner". Browser-sent x-learner-id / x-learner-sig are dropped.
// - text/event-stream is relayed as a live stream with no buffering; when
//   x-turn-resumable: 1 is set, the upstream fetch is decoupled from request.signal
//   and drained inside Next.js 16 after() if the client disconnects mid-stream.
// - image/png is relayed as bytes with a one-day cache.
// - Other responses pass through with their status and content-type.
// - An unreachable backend returns 502 JSON with a start-up hint.

// No `runtime` or `dynamic` export: cacheComponents forbids them.
// `maxDuration` IS permitted for long-running Fluid Compute SSE turns.
export const maxDuration = 300;

import { createHmac } from "node:crypto";
import { getWorkOS, withAuth } from "@workos-inc/authkit-nextjs";
import { after } from "next/server";
import { verifyWorkosBearerToken } from "@/lib/auth/bearer";
import { isAuthEnforced, isWorkosAuthConfigured } from "@/lib/auth/config";

const DEFAULT_BACKEND_URL = "http://127.0.0.1:8000";
const RESUMABLE_UPSTREAM_TIMEOUT_MS = 180_000;
const FORWARDED_REQUEST_HEADERS = [
  "content-type",
  "accept",
  "last-event-id",
  "x-turn-id",
  "x-turn-resumable",
  "x-client-platform",
] as const;
const LEARNER_ID_HEADER = "x-learner-id";
const LEARNER_SIG_HEADER = "x-learner-sig";
const LEARNER_PROFILE_HEADER = "x-learner-profile";
const LEARNER_PROFILE_SIG_HEADER = "x-learner-profile-sig";
const EXPECTED_OWNER_HEADER = "x-progress-owner";
const TURN_RESUMABLE_HEADER = "x-turn-resumable";
const OFFLINE_LEARNER_ID = "offline-learner";
const UNREACHABLE_MESSAGE =
  "The RAG backend is not reachable. Start it with: uv run ragbot serve";

type ProxyContext = { params: Promise<{ path: string[] }> };

interface AuthenticatedLearner {
  id: string;
  email?: string | null;
  firstName?: string | null;
  lastName?: string | null;
}

function backendBaseUrl(): string {
  const configured = process.env.RAGBOT_API_URL || DEFAULT_BACKEND_URL;
  return configured.replace(/\/+$/, "");
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/** Joins the catch-all segments onto the backend base. Null for dot segments. */
function targetUrl(path: string[], search: string): string | null {
  if (path.length === 0 || path.some((segment) => segment === "." || segment === "..")) {
    return null;
  }
  const joined = path.map((segment) => encodeURIComponent(segment)).join("/");
  return `${backendBaseUrl()}/${joined}${search}`;
}

function scheduleBackgroundDrain(drainPromise: Promise<void>): void {
  try {
    after(() => drainPromise);
  } catch {
    // Outside a Next.js request scope (e.g. unit tests), let the detached promise finish quietly.
    void drainPromise.catch(() => undefined);
  }
}

/**
 * Relays an SSE stream to the client while keeping the upstream reader alive inside
 * Next.js 16 `after()` if the client socket disconnects mid-turn.
 */
function createDetachedSseStream(upstreamBody: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  const reader = upstreamBody.getReader();
  const state: {
    clientClosed: boolean;
    drainScheduled: boolean;
    controller: ReadableStreamDefaultController<Uint8Array> | null;
  } = {
    clientClosed: false,
    drainScheduled: false,
    controller: null,
  };

  let pumpPromise: Promise<void> = Promise.resolve();
  const ensureDrainScheduled = () => {
    if (!state.drainScheduled) {
      state.drainScheduled = true;
      scheduleBackgroundDrain(pumpPromise);
    }
  };

  pumpPromise = (async () => {
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          const ctrl = state.controller;
          if (!state.clientClosed && ctrl) {
            try {
              ctrl.close();
            } catch {
              // Client already closed concurrently.
            }
          }
          break;
        }
        const ctrl = state.controller;
        if (!state.clientClosed && ctrl) {
          try {
            ctrl.enqueue(value);
          } catch {
            state.clientClosed = true;
            state.controller = null;
            ensureDrainScheduled();
          }
        }
      }
    } catch (error) {
      const ctrl = state.controller;
      if (!state.clientClosed && ctrl) {
        try {
          ctrl.error(error);
        } catch {
          // Ignore if already closed.
        }
      }
    } finally {
      reader.releaseLock();
    }
  })();

  return new ReadableStream<Uint8Array>({
    start(controller) {
      state.controller = controller;
    },
    cancel() {
      state.clientClosed = true;
      state.controller = null;
      ensureDrainScheduled();
    },
  });
}

function relay(upstream: Response, privateData: boolean, detachOnDisconnect: boolean): Response {
  const contentType = upstream.headers.get("content-type") ?? "";

  if (contentType.startsWith("text/event-stream")) {
    const sseHeaders: Record<string, string> = {
      "content-type": "text/event-stream",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    };
    const upstreamTurnId = upstream.headers.get("x-turn-id");
    if (upstreamTurnId) {
      sseHeaders["x-turn-id"] = upstreamTurnId;
    }

    const body =
      detachOnDisconnect && upstream.body
        ? createDetachedSseStream(upstream.body)
        : upstream.body;

    return new Response(body, {
      status: upstream.status,
      headers: sseHeaders,
    });
  }

  if (contentType.startsWith("image/png")) {
    return new Response(upstream.body, {
      status: upstream.status,
      headers: {
        "content-type": "image/png",
        "cache-control": "public, max-age=86400",
      },
    });
  }

  const headers = new Headers();
  if (contentType) headers.set("content-type", contentType);
  if (privateData) headers.set("cache-control", "private, no-store");
  return new Response(upstream.body, {
    status: upstream.status,
    headers,
  });
}

/** Sets who the backend acts for: the signed-in user (signed when a secret is set), else the offline learner. */
function setLearnerIdentity(headers: Headers, userId: string | null): void {
  if (userId === null) {
    headers.set(LEARNER_ID_HEADER, OFFLINE_LEARNER_ID);
    return;
  }
  headers.set(LEARNER_ID_HEADER, userId);
  // Trimmed, as the backend reads it: a secret pasted with a trailing newline must not sign with another key.
  const secret = process.env.RAGBOT_BFF_HMAC_SECRET?.trim();
  if (secret) {
    headers.set(LEARNER_SIG_HEADER, createHmac("sha256", secret).update(userId).digest("hex"));
  }
}

async function setLearnerProfile(headers: Headers, user: AuthenticatedLearner): Promise<void> {
  const secret = process.env.RAGBOT_BFF_HMAC_SECRET?.trim();
  if (!secret) return;
  const profile = user.email ? user : await getWorkOS().userManagement.getUser(user.id);
  const encoded = Buffer.from(
    JSON.stringify({
      email: profile.email,
      first_name: profile.firstName ?? null,
      last_name: profile.lastName ?? null,
    }),
  ).toString("base64url");
  const signature = createHmac("sha256", secret)
    .update(`learner-profile\0${user.id}\0${encoded}`)
    .digest("hex");
  headers.set(LEARNER_PROFILE_HEADER, encoded);
  headers.set(LEARNER_PROFILE_SIG_HEADER, signature);
}

/** A course tab can outlive its session. Refuse its state when the cookie now belongs to someone else. */
function carriesOtherLearner(body: string, isProgressSave: boolean, userId: string): boolean {
  try {
    const parsed = JSON.parse(body);
    const state = isProgressSave ? parsed?.state : parsed?.session_state;
    return typeof state?.learner_id === "string" && state.learner_id !== userId;
  } catch {
    return false; // The backend reports malformed JSON.
  }
}

async function resolveAuthenticatedLearner(request: Request): Promise<AuthenticatedLearner | null> {
  try {
    const { user } = await withAuth();
    if (user) {
      return {
        id: user.id,
        email: user.email,
        firstName: user.firstName ?? null,
        lastName: user.lastName ?? null,
      };
    }
  } catch {
    // Direct native Bearer calls may bypass AuthKit cookie headers; fall through to Bearer check.
  }

  const bearer = await verifyWorkosBearerToken(request);
  if (!bearer) return null;
  return { id: bearer.userId };
}

async function proxy(request: Request, context: ProxyContext): Promise<Response> {
  let sessionUser: AuthenticatedLearner | null = null;
  if (isAuthEnforced()) {
    if (!isWorkosAuthConfigured()) {
      return jsonResponse(503, { message: "Authentication is not configured." });
    }
    const resolved = await resolveAuthenticatedLearner(request);
    if (!resolved) {
      return jsonResponse(401, { message: "Authentication required." });
    }
    sessionUser = resolved;
  }

  const { path } = await context.params;
  const target = targetUrl(path, new URL(request.url).search);
  if (target === null) {
    return jsonResponse(400, { message: "Invalid path." });
  }
  const courseRoute = path[0] === "api" && path[1] === "course" ? path.slice(2).join("/") : null;
  const mobilePrivate = path[0] === "api" && path[1] === "mobile";
  if (courseRoute === "history" && !sessionUser) {
    return jsonResponse(401, { message: "Authentication required." });
  }
  const expectedOwner = request.headers.get(EXPECTED_OWNER_HEADER);
  if (courseRoute && sessionUser && expectedOwner !== null && expectedOwner !== sessionUser.id) {
    return jsonResponse(409, { message: "Your session changed. Refresh and try again." });
  }

  // Built from the allowlist only, so no identity header the browser sent is copied.
  const headers = new Headers();
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  setLearnerIdentity(headers, sessionUser?.id ?? null);

  const method = request.method;
  const body = method === "POST" ? await request.text() : undefined;
  if (
    courseRoute &&
    sessionUser &&
    body &&
    carriesOtherLearner(body, courseRoute === "progress", sessionUser.id)
  ) {
    return jsonResponse(409, { message: "Your session changed. Refresh and try again." });
  }
  const progressRead =
    method === "GET" &&
    (courseRoute === "progress" || courseRoute === "journey" || courseRoute === "history");
  if (sessionUser && (progressRead || courseRoute === "assessment/grade")) {
    try {
      await setLearnerProfile(headers, sessionUser);
    } catch {
      return jsonResponse(502, { message: "Your account profile could not be loaded." });
    }
  }

  const isResumable = request.headers.get(TURN_RESUMABLE_HEADER)?.trim() === "1";

  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method,
      headers,
      body,
      cache: "no-store",
      signal: isResumable
        ? AbortSignal.timeout(RESUMABLE_UPSTREAM_TIMEOUT_MS)
        : request.signal,
    });
  } catch {
    return jsonResponse(502, { message: UNREACHABLE_MESSAGE });
  }
  return relay(
    upstream,
    progressRead || courseRoute === "progress" || courseRoute === "assessment/grade" || mobilePrivate,
    isResumable,
  );
}

export async function GET(request: Request, context: ProxyContext) {
  return proxy(request, context);
}

export async function POST(request: Request, context: ProxyContext) {
  return proxy(request, context);
}
