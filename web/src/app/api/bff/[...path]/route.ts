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
  parseCookieValues,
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

const ENCODED_UNSAFE_QUERY_RE = /%(?:00|0a|0d)/i;
const ENCODED_UNSAFE_PATH_RE = /%(?:00|0a|0d|2f|5c|40)/i;
const SCHEME_PREFIX_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;
const BFF_PATH_PREFIX = "/api/bff/";

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

function isSafePathSegment(segment: string): boolean {
  if (!segment) return false;
  let current = segment;
  for (let depth = 0; depth < 4; depth += 1) {
    if (
      !current ||
      current === "." ||
      current === ".." ||
      current.includes("..") ||
      hasControlChar(current) ||
      /[/\\@?#]/.test(current) ||
      SCHEME_PREFIX_RE.test(current)
    ) {
      return false;
    }
    if (!current.includes("%")) return true;
    let decoded: string;
    try {
      decoded = decodeURIComponent(current);
    } catch {
      return false;
    }
    if (decoded === current) return true;
    current = decoded;
  }
  // Reject excessively nested percent-encoding (e.g. >3 encoding layers).
  return !current.includes("%");
}

function hasUnsafeRawPathname(pathname: string): boolean {
  if (!pathname.startsWith(BFF_PATH_PREFIX)) return false;
  const suffix = pathname.slice(BFF_PATH_PREFIX.length);
  if (
    !suffix ||
    suffix.startsWith("/") ||
    suffix.includes("//") ||
    /[\\@]/.test(suffix) ||
    hasControlChar(suffix) ||
    ENCODED_UNSAFE_PATH_RE.test(suffix)
  ) {
    return true;
  }
  return suffix.split("/").some((segment) => !isSafePathSegment(segment));
}

function extractRawPathname(requestUrlString: string): string | null {
  const schemeEnd = requestUrlString.indexOf("://");
  if (schemeEnd === -1) return null;
  const pathStart = requestUrlString.indexOf("/", schemeEnd + 3);
  if (pathStart === -1) return "/";
  const queryStart = requestUrlString.indexOf("?", pathStart);
  const hashStart = requestUrlString.indexOf("#", pathStart);
  let pathEnd = requestUrlString.length;
  if (queryStart !== -1 && queryStart < pathEnd) pathEnd = queryStart;
  if (hashStart !== -1 && hashStart < pathEnd) pathEnd = hashStart;
  return requestUrlString.slice(pathStart, pathEnd);
}

function targetUrl(path: string[], requestUrlString: string): string | null {
  if (path.length === 0 || path.some((segment) => !isSafePathSegment(segment))) {
    return null;
  }
  if (hasControlChar(requestUrlString)) {
    return null;
  }
  const rawPathname = extractRawPathname(requestUrlString);
  if (rawPathname !== null && hasUnsafeRawPathname(rawPathname)) {
    return null;
  }
  let parsedRequestUrl: URL;
  try {
    parsedRequestUrl = new URL(requestUrlString);
  } catch {
    return null;
  }
  if (hasUnsafeRawPathname(parsedRequestUrl.pathname)) {
    return null;
  }
  const { search } = parsedRequestUrl;
  if (hasControlChar(search) || ENCODED_UNSAFE_QUERY_RE.test(search)) {
    return null;
  }

  let base: URL;
  let candidate: URL;
  const joined = path.map((segment) => encodeURIComponent(segment)).join("/");
  try {
    base = new URL(`${backendBaseUrl()}/`);
    if (base.protocol !== "http:" && base.protocol !== "https:") {
      return null;
    }
    candidate = new URL(`${joined}${search}`, base);
  } catch {
    return null;
  }
  if (
    candidate.origin !== base.origin ||
    candidate.username !== "" ||
    candidate.password !== "" ||
    !candidate.pathname.startsWith(base.pathname) ||
    candidate.pathname.startsWith("//")
  ) {
    return null;
  }
  return candidate.href;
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

  if (upstream.status === 200 && contentType.startsWith("image/png")) {
    return new Response(upstream.body, {
      status: upstream.status,
      headers: {
        "content-type": "image/png",
        "cache-control": "private, max-age=86400",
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

function setLearnerIdentity(
  headers: Headers,
  request: Request,
  userId: string | null,
  secret: string,
): void {
  if (userId === null) {
    const mockCookies = parseCookieValues(
      request.headers.get("cookie"),
      OFFLINE_MOCK_COOKIE_NAME,
    );
    headers.set(
      LEARNER_ID_HEADER,
      resolveOfflineLearnerId(mockCookies.length > 0 ? mockCookies : undefined),
    );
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
  const target = targetUrl(path, request.url);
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
      redirect: "manual",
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
