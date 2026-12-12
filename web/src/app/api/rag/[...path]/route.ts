// Browser-facing proxy for the ragbot FastAPI backend.
//
// /api/rag/<path>?<query> -> ${RAGBOT_API_URL || http://127.0.0.1:8000}/<path>?<query>
//
// - Only content-type, accept and last-event-id are forwarded. Cookie and
//   Authorization never leave the browser.
// - The learner identity is the BFF's own, never the browser's (v2 SPEC 6.1):
//   x-learner-id is the WorkOS user id, signed in x-learner-sig (hex
//   HMAC-SHA256) when RAGBOT_BFF_HMAC_SECRET is set; offline it is
//   "offline-learner". A browser's own x-learner-id / x-learner-sig are dropped.
// - text/event-stream is relayed as a live stream with no buffering.
// - image/png is relayed as bytes with a one-day cache.
// - Other responses pass through with their status and content-type.
// - An unreachable backend returns 502 JSON with a start-up hint.

// No route segment config here: cacheComponents forbids `runtime` and `dynamic`.
// The handler reads request.url, so it is dynamic and runs on the Node runtime.

import { createHmac } from "node:crypto";
import { getWorkOS, withAuth } from "@workos-inc/authkit-nextjs";
import { isAuthEnforced, isWorkosAuthConfigured } from "@/lib/auth/config";

const DEFAULT_BACKEND_URL = "http://127.0.0.1:8000";
const FORWARDED_REQUEST_HEADERS = [
  "content-type",
  "accept",
  "last-event-id",
] as const;
const LEARNER_ID_HEADER = "x-learner-id";
const LEARNER_SIG_HEADER = "x-learner-sig";
const LEARNER_PROFILE_HEADER = "x-learner-profile";
const LEARNER_PROFILE_SIG_HEADER = "x-learner-profile-sig";
const EXPECTED_OWNER_HEADER = "x-progress-owner";
const OFFLINE_LEARNER_ID = "offline-learner";
const UNREACHABLE_MESSAGE =
  "The RAG backend is not reachable. Start it with: uv run ragbot serve";

type ProxyContext = { params: Promise<{ path: string[] }> };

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

function relay(upstream: Response, privateData: boolean): Response {
  const contentType = upstream.headers.get("content-type") ?? "";

  if (contentType.startsWith("text/event-stream")) {
    return new Response(upstream.body, {
      status: upstream.status,
      headers: {
        "content-type": "text/event-stream",
        "cache-control": "no-cache, no-transform",
        connection: "keep-alive",
        "x-accel-buffering": "no",
      },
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

type SessionUser = NonNullable<Awaited<ReturnType<typeof withAuth>>["user"]>;

async function setLearnerProfile(headers: Headers, user: SessionUser): Promise<void> {
  const secret = process.env.RAGBOT_BFF_HMAC_SECRET?.trim();
  if (!secret) return;
  const profile = user.email ? user : await getWorkOS().userManagement.getUser(user.id);
  const encoded = Buffer.from(JSON.stringify({
    email: profile.email,
    first_name: profile.firstName ?? null,
    last_name: profile.lastName ?? null,
  })).toString("base64url");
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

async function proxy(request: Request, context: ProxyContext): Promise<Response> {
  let sessionUser: SessionUser | null = null;
  if (isAuthEnforced()) {
    if (!isWorkosAuthConfigured()) {
      return jsonResponse(503, { message: "Authentication is not configured." });
    }
    const { user } = await withAuth();
    if (!user) {
      return jsonResponse(401, { message: "Authentication required." });
    }
    sessionUser = user;
  }

  const { path } = await context.params;
  const target = targetUrl(path, new URL(request.url).search);
  if (target === null) {
    return jsonResponse(400, { message: "Invalid path." });
  }
  const courseRoute = path[0] === "api" && path[1] === "course" ? path.slice(2).join("/") : null;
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
  if (courseRoute && sessionUser && body && carriesOtherLearner(body, courseRoute === "progress", sessionUser.id)) {
    return jsonResponse(409, { message: "Your session changed. Refresh and try again." });
  }
  const progressRead = method === "GET" && (
    courseRoute === "progress" || courseRoute === "journey" || courseRoute === "history"
  );
  if (sessionUser && (progressRead || courseRoute === "assessment/grade")) {
    try {
      await setLearnerProfile(headers, sessionUser);
    } catch {
      return jsonResponse(502, { message: "Your account profile could not be loaded." });
    }
  }

  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method,
      headers,
      body,
      cache: "no-store",
      signal: request.signal,
    });
  } catch {
    return jsonResponse(502, { message: UNREACHABLE_MESSAGE });
  }
  return relay(upstream, progressRead || courseRoute === "progress" || courseRoute === "assessment/grade");
}

export async function GET(request: Request, context: ProxyContext) {
  return proxy(request, context);
}

export async function POST(request: Request, context: ProxyContext) {
  return proxy(request, context);
}
