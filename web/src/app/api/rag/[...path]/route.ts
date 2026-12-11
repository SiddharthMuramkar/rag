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
import { withAuth } from "@workos-inc/authkit-nextjs";
import { isAuthEnforced, isWorkosAuthConfigured } from "@/lib/auth/config";

const DEFAULT_BACKEND_URL = "http://127.0.0.1:8000";
const FORWARDED_REQUEST_HEADERS = [
  "content-type",
  "accept",
  "last-event-id",
] as const;
const LEARNER_ID_HEADER = "x-learner-id";
const LEARNER_SIG_HEADER = "x-learner-sig";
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

function relay(upstream: Response): Response {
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

  return new Response(upstream.body, {
    status: upstream.status,
    headers: contentType ? { "content-type": contentType } : undefined,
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

async function proxy(request: Request, context: ProxyContext): Promise<Response> {
  let userId: string | null = null;
  if (isAuthEnforced()) {
    if (!isWorkosAuthConfigured()) {
      return jsonResponse(503, { message: "Authentication is not configured." });
    }
    const { user } = await withAuth();
    if (!user) {
      return jsonResponse(401, { message: "Authentication required." });
    }
    userId = user.id;
  }

  const { path } = await context.params;
  const target = targetUrl(path, new URL(request.url).search);
  if (target === null) {
    return jsonResponse(400, { message: "Invalid path." });
  }

  // Built from the allowlist only, so no identity header the browser sent is copied.
  const headers = new Headers();
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  setLearnerIdentity(headers, userId);

  const method = request.method;
  const body = method === "POST" ? await request.text() : undefined;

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
  return relay(upstream);
}

export async function GET(request: Request, context: ProxyContext) {
  return proxy(request, context);
}

export async function POST(request: Request, context: ProxyContext) {
  return proxy(request, context);
}
