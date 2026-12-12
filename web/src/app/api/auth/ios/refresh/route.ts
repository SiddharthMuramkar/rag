import { getWorkOS, saveSession } from "@workos-inc/authkit-nextjs";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { parseJwtExpiryEpoch } from "@/lib/auth/bearer";
import {
  isAuthEnforced,
  isWorkosAuthConfigured,
  OFFLINE_MOCK_USER,
} from "@/lib/auth/config";
import { FRIENDLY_LOGIN_ERRORS } from "@/lib/auth/googleOAuth";
import { extractRequestClientContext } from "@/lib/auth/magicAuthErrors";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

const IosRefreshBodySchema = z.object({
  refreshToken: z.string().trim().min(1).max(4096),
});

function isInvalidRefreshError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const rec = error as { status?: unknown; name?: unknown };
  return (
    rec.status === 400 ||
    rec.status === 401 ||
    rec.name === "OauthException" ||
    rec.name === "AuthenticationException"
  );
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

  const parsed = IosRefreshBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, code: "invalid_request", message: "Refresh token is required." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  if (!isAuthEnforced()) {
    return NextResponse.json(
      {
        ok: true,
        offlineBypass: true,
        user: { ...OFFLINE_MOCK_USER },
        accessToken: "offline-access-token",
        refreshToken: "offline-refresh-token",
        expiresAt: Math.floor(Date.now() / 1000) + 3600,
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  }

  const clientId = process.env.WORKOS_CLIENT_ID?.trim();
  if (!isWorkosAuthConfigured() || !clientId) {
    return NextResponse.json(
      {
        ok: false,
        code: "auth_unconfigured",
        message: FRIENDLY_LOGIN_ERRORS.auth_unconfigured,
      },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const clientContext = extractRequestClientContext(request);
    const authResponse = await getWorkOS().userManagement.authenticateWithRefreshToken({
      clientId,
      refreshToken: parsed.data.refreshToken,
      ...clientContext,
    });

    await saveSession(authResponse, request);

    return NextResponse.json(
      {
        ok: true,
        user: {
          id: authResponse.user.id,
          email: authResponse.user.email,
          firstName: authResponse.user.firstName ?? null,
          lastName: authResponse.user.lastName ?? null,
        },
        accessToken: authResponse.accessToken,
        refreshToken: authResponse.refreshToken,
        expiresAt: parseJwtExpiryEpoch(authResponse.accessToken),
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    const rejected = isInvalidRefreshError(error);
    return NextResponse.json(
      {
        ok: false,
        code: rejected ? "invalid_refresh_token" : "refresh_failed",
        message: rejected
          ? "Your session has expired. Please sign in again."
          : "We couldn’t refresh your session right now. Please try again in a moment.",
      },
      { status: rejected ? 401 : 502, headers: NO_STORE_HEADERS },
    );
  }
}
