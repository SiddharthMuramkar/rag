// Browser-facing BFF proxy for the Diversified FastAPI backend.
//
// /api/bff/<path>?<query> -> ${RAGBOT_API_URL || http://127.0.0.1:8000}/<path>?<query>
//
// - Only content-type, accept, and last-event-id are forwarded. Cookie and
//   Authorization never leave the browser.
// - Learner identity is always set by the BFF (never trusted from the browser):
//   x-learner-id is the WorkOS user id, signed via x-learner-sig (hex HMAC-SHA256).
//   Local offline mode sends an unsigned id: the signed-in offline mock learner's id,
//   otherwise "offline-learner" (resolveOfflineLearnerId).
// - text/event-stream is relayed live with no buffering.
// - Unreachable backend returns 502 JSON {message} with plain learner copy
//   (ERRORS.unreachable); no startup commands or product internals.

// No route segment config: Next.js 16 cacheComponents forbids `runtime` and `dynamic`.

import { createHmac } from "node:crypto";
import { withAuth } from "@workos-inc/authkit-nextjs";
import { ERRORS } from "@/copy/strings";
import {
  isAuthEnforced,
  isWorkosAuthConfigured,
  OFFLINE_MOCK_COOKIE_NAME,
  resolveOfflineLearnerId,
} from "@/lib/auth/config";

const DEFAULT_BACKEND_URL = "http://127.0.0.1:8000";
const FORWARDED_REQUEST_HEADERS = [
  "content-type",
  "accept",
  "last-event-id",
] as const;
const LEARNER_ID_HEADER = "x-learner-id";
const LEARNER_SIG_HEADER = "x-learner-sig";
const UNREACHABLE_MESSAGE: string = ERRORS.unreachable;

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

  const headers = new Headers();
  if (contentType) headers.set("content-type", contentType);
  headers.set("cache-control", "private, no-store");
  return new Response(upstream.body, {
    status: upstream.status,
    headers,
  });
}

function cookieValue(request: Request, name: string): string | undefined {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const separator = part.indexOf("=");
    if (separator !== -1 && part.slice(0, separator).trim() === name) {
      return part.slice(separator + 1).trim();
    }
  }
  return undefined;
}

function setLearnerIdentity(
  headers: Headers,
  request: Request,
  userId: string | null,
  secret: string,
): void {
  if (userId === null) {
    const mockCookie = cookieValue(request, OFFLINE_MOCK_COOKIE_NAME);
    headers.set(LEARNER_ID_HEADER, resolveOfflineLearnerId(mockCookie));
    return;
  }
  headers.set(LEARNER_ID_HEADER, userId);
  headers.set(
    LEARNER_SIG_HEADER,
    createHmac("sha256", secret).update(userId).digest("hex"),
  );
}

async function proxyRequest(request: Request, context: ProxyContext): Promise<Response> {
  let userId: string | null = null;
  const secret = process.env.RAGBOT_BFF_HMAC_SECRET?.trim() ?? "";
  if (isAuthEnforced()) {
    if (!isWorkosAuthConfigured()) {
      return jsonResponse(503, { message: "Authentication is not configured." });
    }
    const { user } = await withAuth();
    if (!user) {
      return jsonResponse(401, { message: "Authentication required." });
    }
    if (!secret) {
      return jsonResponse(503, { message: "Backend authentication is not configured." });
    }
    userId = user.id;
  }

  const { path } = await context.params;
  const target = targetUrl(path, new URL(request.url).search);
  if (target === null) {
    return jsonResponse(400, { message: "Invalid path." });
  }

  const headers = new Headers();
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  setLearnerIdentity(headers, request, userId, secret);

  const method = request.method;
  const hasBody = method === "POST" || method === "PUT" || method === "PATCH";
  const body = hasBody ? await request.text() : undefined;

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
  return proxyRequest(request, context);
}

export async function POST(request: Request, context: ProxyContext) {
  return proxyRequest(request, context);
}

export async function PUT(request: Request, context: ProxyContext) {
  return proxyRequest(request, context);
}

export async function PATCH(request: Request, context: ProxyContext) {
  return proxyRequest(request, context);
}

export async function DELETE(request: Request, context: ProxyContext) {
  return proxyRequest(request, context);
}
