import { createHmac } from "node:crypto";
import { getWorkOS, withAuth } from "@workos-inc/authkit-nextjs";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  AppleRevokeError,
  exchangeAppleAuthorizationCode,
  revokeAppleToken,
} from "@/lib/auth/appleRevoke";
import { verifyWorkosBearerToken } from "@/lib/auth/bearer";
import {
  hasWorkosApiKey,
  isAuthEnforced,
  isWorkosAuthConfigured,
  OFFLINE_MOCK_COOKIE_NAME,
} from "@/lib/auth/config";
import { APPLE_OAUTH_PROVIDER } from "@/lib/auth/googleOAuth";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;
const DEFAULT_BACKEND_URL = "http://127.0.0.1:8000";
const OFFLINE_LEARNER_ID = "offline-learner";

const AccountDeleteBodySchema = z.object({
  confirm: z.literal("DELETE"),
  appleAuthorizationCode: z.string().trim().min(1).max(4096).optional(),
});

function backendBaseUrl(): string {
  return (process.env.RAGBOT_API_URL || DEFAULT_BACKEND_URL).replace(/\/+$/, "");
}

function buildBackendIdentityHeaders(userId: string, live: boolean): Record<string, string> {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-learner-id": userId,
  };
  if (live) {
    const secret = process.env.RAGBOT_BFF_HMAC_SECRET?.trim();
    if (secret) {
      headers["x-learner-sig"] = createHmac("sha256", secret).update(userId).digest("hex");
    }
  }
  return headers;
}

function isNotFoundError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const rec = error as { status?: unknown; name?: unknown };
  return rec.status === 404 || rec.name === "NotFoundException";
}

function isSecureRequest(request: NextRequest): boolean {
  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  if (forwardedProto === "https") return true;
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return true;
  }
}

function expireAuthCookies(request: NextRequest, response: NextResponse): void {
  const secure = isSecureRequest(request);
  const sessionCookieName = process.env.WORKOS_COOKIE_NAME?.trim() || "wos-session";
  const namesToExpire = new Set<string>([sessionCookieName, "wos-auth-verifier"]);

  for (const cookie of request.cookies.getAll()) {
    if (cookie.name.startsWith("wos-auth-verifier")) {
      namesToExpire.add(cookie.name);
    }
  }

  for (const name of namesToExpire) {
    response.cookies.set(name, "", {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure,
      maxAge: 0,
    });
  }

  response.cookies.set(OFFLINE_MOCK_COOKIE_NAME, "", {
    path: "/",
    httpOnly: false,
    sameSite: "lax",
    maxAge: 0,
  });
}

async function resolveAuthenticatedUserId(request: NextRequest): Promise<string | null> {
  try {
    const { user } = await withAuth();
    if (user?.id) return user.id;
  } catch {
    // Direct native Bearer requests may bypass AuthKit cookie headers.
  }

  const bearer = await verifyWorkosBearerToken(request);
  return bearer?.userId ?? null;
}

async function loadStoredAppleRefreshToken(userId: string): Promise<string | null> {
  const secret = process.env.RAGBOT_BFF_HMAC_SECRET?.trim();
  if (!secret) return null;

  try {
    const res = await fetch(`${backendBaseUrl()}/api/mobile/oauth-token`, {
      method: "POST",
      headers: buildBackendIdentityHeaders(userId, true),
      body: JSON.stringify({ action: "get", provider: APPLE_OAUTH_PROVIDER }),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const payload = (await res.json()) as { found?: boolean; refresh_token?: unknown };
    return payload.found && typeof payload.refresh_token === "string" && payload.refresh_token.trim()
      ? payload.refresh_token.trim()
      : null;
  } catch {
    return null;
  }
}

async function deleteBackendLearnerData(userId: string, live: boolean): Promise<boolean> {
  try {
    const res = await fetch(`${backendBaseUrl()}/api/account/delete`, {
      method: "POST",
      headers: buildBackendIdentityHeaders(userId, live),
      body: JSON.stringify({}),
      cache: "no-store",
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, code: "invalid_json", message: "Invalid request payload." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const parsed = AccountDeleteBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        code: "confirmation_required",
        message: 'Confirm permanent deletion by sending { "confirm": "DELETE" }.',
      },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  // Offline mode deletes offline-learner data cleanly without WorkOS network calls.
  if (!isAuthEnforced()) {
    const backendDeleted = await deleteBackendLearnerData(OFFLINE_LEARNER_ID, false);
    if (!backendDeleted) {
      return NextResponse.json(
        {
          ok: false,
          code: "backend_delete_failed",
          message: "We couldn’t erase your learning data right now. Please try again.",
        },
        { status: 503, headers: NO_STORE_HEADERS },
      );
    }
    const offlineResponse = NextResponse.json(
      { ok: true, deleted: true, offlineBypass: true },
      { status: 200, headers: NO_STORE_HEADERS },
    );
    expireAuthCookies(request, offlineResponse);
    return offlineResponse;
  }

  if (!isWorkosAuthConfigured() || !hasWorkosApiKey()) {
    return NextResponse.json(
      {
        ok: false,
        code: "auth_unconfigured",
        message: "Account deletion is temporarily unavailable.",
      },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }

  const userId = await resolveAuthenticatedUserId(request);
  if (!userId) {
    return NextResponse.json(
      { ok: false, code: "unauthorized", message: "Authentication required." },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  const userManagement = getWorkOS().userManagement;

  // Step 1: Check Apple identity & revoke Apple token (App Store Guideline 5.1.1(v)).
  let identities: Array<{ provider?: string }> = [];
  try {
    identities = await userManagement.getUserIdentities(userId);
  } catch (error) {
    if (!isNotFoundError(error)) {
      return NextResponse.json(
        {
          ok: false,
          code: "identity_lookup_failed",
          message: "We couldn’t verify your connected sign-in methods right now. Please try again.",
        },
        { status: 502, headers: NO_STORE_HEADERS },
      );
    }
  }

  const hasAppleIdentity = identities.some((identity) => identity.provider === APPLE_OAUTH_PROVIDER);
  if (hasAppleIdentity) {
    const storedRefreshToken = await loadStoredAppleRefreshToken(userId);
    const appleCode = parsed.data.appleAuthorizationCode;

    if (!storedRefreshToken && !appleCode) {
      return NextResponse.json(
        {
          ok: false,
          code: "apple_reauth_required",
          message: "Please confirm with Apple to revoke your Sign in with Apple connection.",
        },
        { status: 409, headers: NO_STORE_HEADERS },
      );
    }

    try {
      let tokenToRevoke = storedRefreshToken;
      let tokenTypeHint: "refresh_token" | "access_token" = "refresh_token";
      if (!tokenToRevoke && appleCode) {
        const exchanged = await exchangeAppleAuthorizationCode(appleCode);
        if (exchanged.refreshToken) {
          tokenToRevoke = exchanged.refreshToken;
          tokenTypeHint = "refresh_token";
        } else {
          tokenToRevoke = exchanged.accessToken;
          tokenTypeHint = "access_token";
        }
      }
      await revokeAppleToken(tokenToRevoke!, { tokenTypeHint });
    } catch (error) {
      const code = error instanceof AppleRevokeError ? error.code : "apple_revoke_failed";
      return NextResponse.json(
        {
          ok: false,
          code,
          message:
            "We couldn’t revoke your Sign in with Apple connection right now. Your account was not deleted. Please try again.",
        },
        { status: 503, headers: NO_STORE_HEADERS },
      );
    }
  }

  // Step 2: Erase FastAPI / Postgres learner data FIRST (abort on 502/503 — zero orphaned PII!).
  const backendDeleted = await deleteBackendLearnerData(userId, true);
  if (!backendDeleted) {
    return NextResponse.json(
      {
        ok: false,
        code: "backend_delete_failed",
        message:
          "We couldn’t erase your learning data right now. Your account was not deleted. Please try again.",
      },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }

  // Step 3: Revoke all active WorkOS sessions (best-effort).
  try {
    const sessionsResponse = await userManagement.listSessions(userId);
    const sessions = Array.isArray(sessionsResponse)
      ? sessionsResponse
      : Array.isArray(sessionsResponse?.data)
        ? sessionsResponse.data
        : [];
    for (const session of sessions) {
      if (session && typeof session.id === "string" && session.id) {
        try {
          await userManagement.revokeSession({ sessionId: session.id });
        } catch {
          // Session may already be expired/revoked.
        }
      }
    }
  } catch {
    // Best-effort; deleting the user below also terminates remaining sessions.
  }

  // Step 4: Permanently delete WorkOS user (404 treated as idempotent success).
  try {
    await userManagement.deleteUser(userId);
  } catch (error) {
    if (!isNotFoundError(error)) {
      return NextResponse.json(
        {
          ok: false,
          code: "delete_failed",
          message: "We couldn’t finish deleting your account right now. Please try again.",
        },
        { status: 502, headers: NO_STORE_HEADERS },
      );
    }
  }

  // Step 5: Expire session & PKCE cookies and return 200.
  const response = NextResponse.json(
    { ok: true, deleted: true },
    { status: 200, headers: NO_STORE_HEADERS },
  );
  expireAuthCookies(request, response);
  return response;
}
