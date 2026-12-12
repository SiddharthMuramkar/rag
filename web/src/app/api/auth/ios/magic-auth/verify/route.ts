import { getWorkOS, saveSession } from "@workos-inc/authkit-nextjs";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { parseJwtExpiryEpoch } from "@/lib/auth/bearer";
import {
  isAuthEnforced,
  isInlineMagicAuthConfigured,
  OFFLINE_MOCK_USER,
  sanitizeReturnTo,
} from "@/lib/auth/config";
import {
  extractRequestClientContext,
  mapMagicAuthError,
} from "@/lib/auth/magicAuthErrors";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

const IosVerifyMagicAuthSchema = z.object({
  email: z
    .string()
    .trim()
    .email("Enter a valid email address.")
    .max(254, "Email address is too long.")
    .transform((value) => value.toLowerCase()),
  code: z
    .string()
    .transform((value) => value.replace(/\D/g, ""))
    .refine((value) => /^\d{6}$/.test(value), {
      message: "Enter the 6-digit code from your email.",
    }),
  returnTo: z.string().optional().nullable(),
});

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

  const parsed = IosVerifyMagicAuthSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message;
    return NextResponse.json(
      {
        ok: false,
        code: "invalid_request",
        message: firstIssue || "Enter your email and the 6-digit code from your inbox.",
      },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const { email, code, returnTo } = parsed.data;
  const safeReturnTo = sanitizeReturnTo(returnTo);

  if (!isAuthEnforced()) {
    return NextResponse.json(
      {
        ok: true,
        offlineBypass: true,
        redirectTo: safeReturnTo,
        user: { ...OFFLINE_MOCK_USER },
        authenticationMethod: "MagicAuth",
        accessToken: "offline-access-token",
        refreshToken: "offline-refresh-token",
        expiresAt: Math.floor(Date.now() / 1000) + 3600,
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  }

  const clientId = process.env.WORKOS_CLIENT_ID?.trim();
  if (!isInlineMagicAuthConfigured() || !clientId) {
    return NextResponse.json(
      {
        ok: false,
        code: "auth_unconfigured",
        message: "Email sign-in is temporarily unavailable.",
      },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const clientContext = extractRequestClientContext(request);
    const authResponse = await getWorkOS().userManagement.authenticateWithMagicAuth({
      clientId,
      email,
      code,
      ...clientContext,
    });

    await saveSession(authResponse, request);

    return NextResponse.json(
      {
        ok: true,
        redirectTo: safeReturnTo,
        user: {
          id: authResponse.user.id,
          email: authResponse.user.email,
          firstName: authResponse.user.firstName ?? null,
          lastName: authResponse.user.lastName ?? null,
        },
        authenticationMethod: authResponse.authenticationMethod ?? "MagicAuth",
        accessToken: authResponse.accessToken,
        refreshToken: authResponse.refreshToken,
        expiresAt: parseJwtExpiryEpoch(authResponse.accessToken),
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    const mapped = mapMagicAuthError(error, "verify");
    return NextResponse.json(
      { ok: false, code: mapped.code, message: mapped.message },
      { status: mapped.status, headers: NO_STORE_HEADERS },
    );
  }
}
