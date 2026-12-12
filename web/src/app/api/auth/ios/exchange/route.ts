import { createHmac } from "node:crypto";
import { getWorkOS, saveSession } from "@workos-inc/authkit-nextjs";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { parseJwtExpiryEpoch } from "@/lib/auth/bearer";
import {
  isAuthEnforced,
  isWorkosAuthConfigured,
  OFFLINE_MOCK_USER,
  sanitizeReturnTo,
} from "@/lib/auth/config";
import { APPLE_OAUTH_PROVIDER, FRIENDLY_LOGIN_ERRORS } from "@/lib/auth/googleOAuth";
import { extractRequestClientContext } from "@/lib/auth/magicAuthErrors";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;
const DEFAULT_BACKEND_URL = "http://127.0.0.1:8000";

const IosExchangeBodySchema = z.object({
  code: z.string().trim().min(1).max(2048),
  codeVerifier: z.string().trim().min(43).max(128),
  returnTo: z.string().optional().nullable(),
});

function backendBaseUrl(): string {
  return (process.env.RAGBOT_API_URL || DEFAULT_BACKEND_URL).replace(/\/+$/, "");
}

function isAuthRejection(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const rec = error as { status?: unknown; name?: unknown };
  return (
    rec.status === 400 ||
    rec.status === 401 ||
    rec.name === "OauthException" ||
    rec.name === "AuthenticationException"
  );
}

async function persistAppleRefreshToken(userId: string, refreshToken: string): Promise<void> {
  const secret = process.env.RAGBOT_BFF_HMAC_SECRET?.trim();
  if (!secret) return;
  const sig = createHmac("sha256", secret).update(userId).digest("hex");
  try {
    await fetch(`${backendBaseUrl()}/api/mobile/oauth-token`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-learner-id": userId,
        "x-learner-sig": sig,
      },
      body: JSON.stringify({
        action: "save",
        provider: APPLE_OAUTH_PROVIDER,
        refresh_token: refreshToken,
      }),
      cache: "no-store",
    });
  } catch {
    // Non-fatal during sign-in; account deletion falls back to 409 apple_reauth_required if unstored.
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

  const parsed = IosExchangeBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, code: "invalid_request", message: "Missing or invalid authorization code." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const { code, codeVerifier } = parsed.data;
  const redirectTo = sanitizeReturnTo(parsed.data.returnTo);

  if (!isAuthEnforced()) {
    return NextResponse.json(
      {
        ok: true,
        offlineBypass: true,
        redirectTo,
        user: { ...OFFLINE_MOCK_USER },
        authenticationMethod: "Offline",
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
    const authResponse = await getWorkOS().userManagement.authenticateWithCode({
      clientId,
      code,
      codeVerifier,
      ...clientContext,
    });

    if (
      authResponse.authenticationMethod === APPLE_OAUTH_PROVIDER &&
      authResponse.oauthTokens?.refreshToken
    ) {
      await persistAppleRefreshToken(authResponse.user.id, authResponse.oauthTokens.refreshToken);
    }

    await saveSession(authResponse, request);

    return NextResponse.json(
      {
        ok: true,
        redirectTo,
        user: {
          id: authResponse.user.id,
          email: authResponse.user.email,
          firstName: authResponse.user.firstName ?? null,
          lastName: authResponse.user.lastName ?? null,
        },
        authenticationMethod: authResponse.authenticationMethod ?? null,
        accessToken: authResponse.accessToken,
        refreshToken: authResponse.refreshToken,
        expiresAt: parseJwtExpiryEpoch(authResponse.accessToken),
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    const rejected = isAuthRejection(error);
    return NextResponse.json(
      {
        ok: false,
        code: rejected ? "invalid_code" : "exchange_failed",
        message: rejected
          ? "Your sign-in code expired or is invalid. Please try signing in again."
          : FRIENDLY_LOGIN_ERRORS.auth_failed,
      },
      { status: rejected ? 401 : 502, headers: NO_STORE_HEADERS },
    );
  }
}
